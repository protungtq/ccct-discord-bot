'use strict';
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const service = require('../services/giftcode');
const { embed, isAdmin, respond } = require('../utils');

module.exports = {
  deferEphemeral: true,
  data: new SlashCommandBuilder()
    .setName('giftcode')
    .setDescription('Giftcode cộng đồng')
    .addSubcommand((s) =>
      s
        .setName('nhan')
        .setDescription('Nhận giftcode của bạn (mỗi người 1 mã)')
        .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)'))
    )
    .addSubcommand((s) =>
      s
        .setName('them')
        .setDescription('(Admin) Nạp thêm giftcode vào kho')
        .addStringOption((o) =>
          o.setName('codes').setDescription('Các mã, cách nhau bằng dấu phẩy').setRequired(true)
        )
        .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)'))
    )
    .addSubcommand((s) =>
      s.setName('conlai').setDescription('Xem số giftcode còn lại')
        .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)'))
    )
    .addSubcommand((s) =>
      s.setName('panel').setDescription('(Admin) Đăng bảng nút nhận giftcode vào kênh này')
        .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)'))
    )
    .addSubcommand((s) =>
      s
        .setName('khoa')
        .setDescription('(Admin) Khóa chiến dịch theo role: chỉ role này mới nhận được')
        .addRoleOption((o) => o.setName('role').setDescription('Role được nhận').setRequired(true))
        .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)'))
        .addRoleOption((o) => o.setName('role2').setDescription('Role được nhận thêm (không bắt buộc)'))
        .addRoleOption((o) => o.setName('role3').setDescription('Role được nhận thêm (không bắt buộc)'))
    )
    .addSubcommand((s) =>
      s.setName('mokhoa').setDescription('(Admin) Mở khóa chiến dịch: mọi người đều nhận được')
        .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)'))
    )
    .addSubcommandGroup((g) =>
      g.setName('chung').setDescription('(Admin) Code chung dùng chung cả chiến dịch')
        .addSubcommand((s) => s.setName('tao').setDescription('(Admin) Tạo/cập nhật code chung (giới hạn 0 = vô hạn)')
          .addStringOption((o) => o.setName('ma').setDescription('Mã dùng chung').setRequired(true))
          .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)'))
          .addStringOption((o) => o.setName('han').setDescription('Hạn phát: 30m, 2h, 7d (bỏ trống = không hạn)'))
          .addIntegerOption((o) => o.setName('gioihan').setDescription('Tổng số lượt, 0 = vô hạn (mặc định 0)').setMinValue(0))
          .addRoleOption((o) => o.setName('role').setDescription('Chỉ role này nhận được (không bắt buộc)')))
        .addSubcommand((s) => s.setName('tat').setDescription('(Admin) Tắt phát code chung ngay')
          .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)')))
        .addSubcommand((s) => s.setName('xem').setDescription('(Admin) Xem trạng thái code chung')
          .addStringOption((o) => o.setName('chiendich').setDescription('Tên chiến dịch (mặc định: OB)')))
    ),
  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const group = interaction.options.getSubcommandGroup(false);
    const campaign = interaction.options.getString('chiendich') || 'OB';
    const memberRoleIds = interaction.member
      ? [...interaction.member.roles.cache.keys()]
      : [];
    const gateText = () => {
      const gate = service.gateRoles(campaign);
      return gate.length ? ' — chỉ dành cho role: ' + gate.map((r) => r.name).join(', ') : '';
    };

    if (sub === 'nhan') {
      const res = service.claim(interaction.user.id, campaign, memberRoleIds);
      if (res.ok) return service.deliver(interaction, res.code, campaign, false);
      if (res.reason === 'da-nhan') return service.deliver(interaction, res.code, campaign, true);
      const msg = res.reason === 'thieu-role'
        ? 'Chiến dịch ' + campaign + gateText() + '. Bạn chưa có role này nên chưa nhận được.'
        : res.reason === 'chung-tat' ? 'Đợt giftcode ' + campaign + ' đã tắt phát rồi.'
        : res.reason === 'chung-het-han' ? 'Đợt giftcode ' + campaign + ' đã hết hạn phát.'
        : res.reason === 'chung-het-luot' ? 'Đợt giftcode ' + campaign + ' đã phát đủ số lượt.'
        : 'Đã phát hết giftcode chiến dịch ' + campaign + '. Chờ đợi đợt tiếp theo nhé!';
      return respond(interaction, { content: msg, ephemeral: true });
    }

    if (sub === 'conlai') {
      const info = service.commonInfo(campaign);
      const text = info
        ? 'Giftcode chung chiến dịch **' + campaign + '**: đã phát **' + info.claimed + '** lượt, còn lại **' +
          (info.remaining === Infinity ? 'vô hạn' : info.remaining) + '**' +
          (!info.active ? ' (đã tắt)' : info.expired ? ' (đã hết hạn)' : '') + '.' + gateText()
        : 'Giftcode chiến dịch **' + campaign + '** còn lại: **' + service.remaining(campaign) + '** mã.' + gateText();
      return respond(interaction, { content: text, ephemeral: !isAdmin(interaction.member) });
    }

    if (!isAdmin(interaction.member)) {
      return respond(interaction, { content: 'Lệnh này chỉ dành cho Admin/Mod.', ephemeral: true });
    }
    if (group === 'chung') {
      if (sub === 'tao') {
        const hanText = interaction.options.getString('han');
        const hanMs = hanText ? service.parseHan(hanText) : 0;
        if (hanText && !hanMs) return respond(interaction, { content: 'Hạn chưa đúng định dạng. Ghi kiểu `30m`, `2h` hoặc `7d`, bỏ trống là không hạn.', ephemeral: true });
        const res = service.createCommon({ code: interaction.options.getString('ma'), campaign, hanMs,
          limit: interaction.options.getInteger('gioihan') || 0,
          role: interaction.options.getRole('role'), createdBy: interaction.user.id });
        if (!res.ok) return respond(interaction, { content: res.reason === 'co-kho-rieng'
          ? 'Chiến dịch **' + campaign + '** đang có kho mã riêng nên không tạo code chung lẫn vào được. Dùng tên chiến dịch khác nhé.'
          : 'Thiếu mã dùng chung.', ephemeral: true });
        const i = res.info;
        return respond(interaction, { content: (res.updated ? 'Đã cập nhật' : 'Đã tạo') + ' code chung chiến dịch **' + campaign + '**: **' + i.code + '**' +
          ', giới hạn ' + (i.limit > 0 ? i.limit + ' lượt' : 'vô hạn') +
          (i.expiresAt ? ', hết hạn <t:' + Math.floor(i.expiresAt / 1000) + ':R>' : ', không hạn') +
          ', đã phát ' + i.claimed + ' lượt.' + gateText(), ephemeral: true });
      }
      if (sub === 'tat') {
        const info = service.disableCommon(campaign);
        return respond(interaction, { content: info ? 'Đã tắt phát code chung chiến dịch **' + campaign + '**. Người đã nhận vẫn giữ mã.' : 'Chiến dịch **' + campaign + '** chưa có code chung.', ephemeral: true });
      }
      if (sub === 'xem') {
        const i = service.commonInfo(campaign);
        return respond(interaction, { content: i ? 'Code chung **' + campaign + '**: **' + i.code + '** — ' +
          (!i.active ? 'đã tắt' : i.expired ? 'đã hết hạn' : 'đang phát') +
          ', đã phát ' + i.claimed + ' lượt, còn lại ' + (i.remaining === Infinity ? 'vô hạn' : i.remaining) +
          (i.expiresAt ? ', hết hạn <t:' + Math.floor(i.expiresAt / 1000) + ':R>' : ', không hạn') + '.' + gateText()
          : 'Chiến dịch **' + campaign + '** chưa có code chung.', ephemeral: true });
      }
    }
    if (sub === 'them') {
      const codes = interaction.options.getString('codes').split(/[\s,]+/);
      const added = service.addCodes(codes, campaign);
      if (added === -1) return respond(interaction, { content: 'Chiến dịch **' + campaign + '** đang dùng code chung nên không nạp kho mã riêng lẫn vào được. Dùng tên chiến dịch khác nhé.', ephemeral: true });
      return respond(interaction, {
        content: 'Đã nạp **' + added + '** mã vào chiến dịch ' + campaign + '. Kho hiện còn: ' + service.remaining(campaign) + ' mã.',
        ephemeral: true,
      });
    }
    if (sub === 'panel') {
      const customId = campaign === 'OB' ? 'gc_claim' : 'gc_claim:' + campaign;
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(customId).setLabel('Nhận giftcode').setStyle(ButtonStyle.Success)
      );
      await interaction.channel.send({
        embeds: [
          embed('Nhận giftcode tại đây', 'Nhấn nút bên dưới để nhận giftcode (chiến dịch ' + campaign + '). Mỗi tài khoản nhận 1 mã, mã sẽ gửi riêng cho bạn.' + gateText(), 0x57f287),
        ],
        components: [row],
      });
      return respond(interaction, { content: 'Đã đăng panel giftcode.', ephemeral: true });
    }
    if (sub === 'khoa') {
      const roles = ['role', 'role2', 'role3']
        .map((n) => interaction.options.getRole(n))
        .filter(Boolean);
      const gate = service.setGate(campaign, roles);
      return respond(interaction, {
        content: 'Đã khóa chiến dịch **' + campaign + '**: chỉ role ' + gate.map((r) => r.name).join(', ') + ' mới nhận được. Kho hiện còn: ' + service.remaining(campaign) + ' mã.',
        ephemeral: true,
      });
    }
    if (sub === 'mokhoa') {
      service.clearGate(campaign);
      return respond(interaction, {
        content: 'Đã mở khóa chiến dịch **' + campaign + '**: mọi người đều nhận được. Kho hiện còn: ' + service.remaining(campaign) + ' mã.',
        ephemeral: true,
      });
    }
  },
};
