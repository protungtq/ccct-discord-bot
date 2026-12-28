'use strict';
const { Events } = require('discord.js');
const tickets = require('../services/tickets');
const giftcodeService = require('../services/giftcode');
const giveawayService = require('../services/giveaway');
const xoachatService = require('../services/xoachat');
const db = require('../database');
const { embed, respond } = require('../utils');

// Discord chỉ cho bot 3 giây để ack interaction; quá hạn là lỗi
// 10062 Unknown interaction và người dùng thấy "Ứng dụng không phản hồi"
// (log 27/12: bot online, welcome/tick chạy, riêng /diemdanh reply 404).
// Vì vậy deferReply NGAY khi interaction tới, trước mọi xử lý/db/gửi kênh,
// rồi mọi câu trả lời đi qua respond() -> editReply/followUp.
async function deferFirst(interaction, ephemeral) {
  if (interaction.deferred || interaction.replied) return true; // đã ack, không ack lại
  try {
    // flags MessageFlags.Ephemeral (64): discord.js mới deprecated ephemeral.
    await interaction.deferReply(ephemeral ? { flags: 64 } : {});
    return true;
  } catch (err) {
    if (err && err.code === 10062) {
      // Interaction đã hết hạn trước khi tới bot: không reply nữa,
      // reply tiếp chỉ sinh thêm một lỗi 10062 trong log.
      console.error('[bot] Interaction đã hết hạn (10062), bỏ qua:', interaction.commandName || interaction.customId || '');
      return false;
    }
    throw err;
  }
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction, client) {
    try {
      if (interaction.isChatInputCommand()) {
        const cmd = client.commands.get(interaction.commandName);
        // deferEphemeral do từng lệnh khai: lệnh chứa nội dung riêng
        // (giftcode, sao lưu...) defer ephemeral để không lộ ra kênh.
        // Lệnh có kết quả lúc riêng lúc công khai (/diemdanh) khai dạng
        // hàm deferEphemeral(interaction) để chọn đúng ngay từ đầu,
        // tránh lệch defer phải followUp + deleteReply (tin riêng mất
        // theo tin defer, lỗi 0.1.15). Hàm lỗi thì defer ephemeral cho an toàn.
        let deferEphemeral = !cmd;
        if (cmd) {
          try {
            deferEphemeral = typeof cmd.deferEphemeral === 'function'
              ? Boolean(cmd.deferEphemeral(interaction))
              : Boolean(cmd.deferEphemeral);
          } catch (e) {
            console.error('[bot] deferEphemeral lỗi, defer ephemeral:', interaction.commandName, e);
            deferEphemeral = true;
          }
        }
        if (!(await deferFirst(interaction, deferEphemeral))) return;
        if (!cmd) {
          return respond(interaction, {
            content: 'Lệnh này không còn dùng được nữa, thử lại sau nhé.',
            ephemeral: true,
          });
        }
        await cmd.execute(interaction, client);
        return;
      }
      if (interaction.isButton()) {
        // ticket_close trả lời công khai trong kênh ticket, còn lại riêng tư.
        if (!(await deferFirst(interaction, interaction.customId !== 'ticket_close'))) return;
        if (interaction.customId.startsWith('xoachat_confirm:') || interaction.customId.startsWith('xoachat_cancel:')) return xoachatService.handleButton(interaction);
        if (interaction.customId === 'ticket_open') return tickets.openTicket(interaction);
        if (interaction.customId === 'ticket_close') return tickets.closeTicket(interaction);
        if (interaction.customId === 'gc_claim' || interaction.customId.startsWith('gc_claim:')) {
          const campaign = interaction.customId === 'gc_claim' ? 'OB' : interaction.customId.slice('gc_claim:'.length);
          const memberRoleIds = interaction.member ? [...interaction.member.roles.cache.keys()] : [];
          const res = giftcodeService.claim(interaction.user.id, campaign, memberRoleIds);
          if (res.ok) return giftcodeService.deliver(interaction, res.code, campaign, false);
          if (res.reason === 'da-nhan') return giftcodeService.deliver(interaction, res.code, campaign, true);
          const gate = giftcodeService.gateRoles(campaign);
          const msg = res.reason === 'thieu-role'
            ? 'Chiến dịch ' + campaign + ' chỉ dành cho role: ' + gate.map((r) => r.name).join(', ') + '. Bạn chưa có role này nên chưa nhận được.'
            : res.reason === 'chung-tat' ? 'Đợt giftcode này đã tắt phát rồi.'
            : res.reason === 'chung-het-han' ? 'Đợt giftcode này đã hết hạn phát.'
            : res.reason === 'chung-het-luot' ? 'Đợt giftcode này đã phát đủ số lượt.'
            : 'Đã phát hết giftcode đợt này. Chờ đợi đợt tiếp theo nhé!';
          return respond(interaction, { content: msg, ephemeral: true });
        }
        if (interaction.customId.startsWith('ga_join:')) {
          const gaId = interaction.customId.slice('ga_join:'.length);
          const ga = (db.data.giveaways || {})[gaId];
          const res = giveawayService.joinGiveaway(ga, interaction.member);
          if (res.ok) {
            await giveawayService.refreshMessage(client, ga).catch(() => {});
            return respond(interaction, {
              content: '🎉 Đã ghi danh giveaway **' + ga.prize + '**! Hiện có ' + res.count +
                ' người tham gia, kết thúc <t:' + Math.floor(ga.endsAt / 1000) + ':R>. Chúc bạn may mắn!',
              ephemeral: true,
            });
          }
          const msg = res.reason === 'da-tham-gia'
            ? 'Bạn đã tham gia giveaway này rồi, mỗi người chỉ ghi danh 1 lần nhé.'
            : res.reason === 'thieu-role'
              ? 'Giveaway này chỉ dành cho ' + (ga && ga.roleId ? 'role <@&' + ga.roleId + '>' : 'Quân sĩ trở lên') +
                '. Ghé #quy-tắc-kênh bấm ✅ lên Quân sĩ rồi quay lại nhé!'
              : 'Giveaway này đã kết thúc rồi.';
          return respond(interaction, { content: msg, ephemeral: true });
        }
        return respond(interaction, {
          content: 'Nút này không còn dùng được nữa, thử lại sau nhé.',
          ephemeral: true,
        });
      }
    } catch (err) {
      if (err && err.code === 10062) {
        console.error('[bot] Interaction đã hết hạn (10062) khi xử lý:', interaction.commandName || interaction.customId || '');
        return;
      }
      console.error('[bot] Lỗi xử lý interaction:', err);
      // respond() tự chọn editReply/followUp/reply theo trạng thái ack,
      // không double-ack. Lỗi ở bước báo lỗi thì nuốt để không sập handler.
      await respond(interaction, { content: 'Có lỗi xảy ra, thử lại sau nhé.', ephemeral: true }).catch(() => {});
    }
  },
};
