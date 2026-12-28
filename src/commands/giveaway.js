'use strict';
const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { respond } = require('../utils');
const { isAdmin } = require('../utils');
const ga = require('../services/giveaway');
const db = require('../database');
const channels = require('../channels');

module.exports = {
  deferEphemeral: true, // trả lời admin riêng tư; bài giveaway đăng riêng ở kênh chọn
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('(Admin) Tạo và quản lý giveaway')
    .addSubcommand((s) => s
      .setName('tao')
      .setDescription('Tạo giveaway mới')
      .addStringOption((o) => o.setName('phanthuong').setDescription('Phần thưởng, VD: 500.000 Xu').setRequired(true))
      .addStringOption((o) => o.setName('thoigian').setDescription('Thời gian: 30m, 2h, 1d (30 phút / 2 giờ / 1 ngày)').setRequired(true))
      .addIntegerOption((o) => o.setName('songuoi').setDescription('Số người trúng (mặc định 1)').setMinValue(1).setMaxValue(20))
      .addChannelOption((o) => o.setName('kenh').setDescription('Kênh đăng giveaway (mặc định: kênh Sự kiện, không có thì kênh hiện tại)').addChannelTypes(ChannelType.GuildText))
      .addRoleOption((o) => o.setName('role').setDescription('Role được tham gia (mặc định: Quân sĩ trở lên)')))
    .addSubcommand((s) => s
      .setName('ketthuc')
      .setDescription('Kết thúc sớm và quay ngay')
      .addStringOption((o) => o.setName('ma').setDescription('Mã giveaway (bỏ trống = cái mới nhất đang chạy)')))
    .addSubcommand((s) => s
      .setName('quaylai')
      .setDescription('Quay lại giveaway đã kết thúc (người trúng cũ bị loại nếu còn người khác)')
      .addStringOption((o) => o.setName('ma').setDescription('Mã giveaway (bỏ trống = cái vừa kết thúc gần nhất)')))
    .addSubcommand((s) => s
      .setName('danhsach')
      .setDescription('Xem các giveaway đang chạy')),
  async execute(interaction, client) {
    if (!isAdmin(interaction.member)) {
      return respond(interaction, { content: 'Lệnh này chỉ dành cho Admin/Mod.', ephemeral: true });
    }
    const sub = interaction.options.getSubcommand();

    if (sub === 'tao') {
      const prize = interaction.options.getString('phanthuong').trim();
      const ms = ga.parseDuration(interaction.options.getString('thoigian'));
      if (!ms) {
        return respond(interaction, {
          content: 'Thời gian chưa đúng định dạng. Ghi kiểu `30m` (30 phút), `2h` (2 giờ) hoặc `1d` (1 ngày), tối thiểu 1 phút, tối đa 30 ngày.',
          ephemeral: true,
        });
      }
      const channel = interaction.options.getChannel('kenh') || channels.findEventChannel(interaction.guild) || interaction.channel;
      const role = interaction.options.getRole('role');
      const giveaway = ga.createGiveaway({
        guildId: interaction.guild.id,
        channelId: channel.id,
        prize,
        winnerCount: interaction.options.getInteger('songuoi') || 1,
        roleId: role ? role.id : '',
        roleName: role ? role.name : '',
        createdBy: interaction.user.id,
        endsAt: Date.now() + ms,
      });
      let msg;
      try {
        msg = await channel.send(ga.buildMessage(giveaway));
      } catch (e) {
        delete db.data.giveaways[giveaway.id];
        db.save();
        return respond(interaction, {
          content: 'Bot không đăng được vào <#' + channel.id + '> (mã lỗi ' + (e.code || '?') +
            '). Kiểm tra bot có quyền Xem kênh + Gửi tin nhắn ở kênh đó rồi thử lại.',
          ephemeral: true,
        });
      }
      giveaway.messageId = msg.id;
      db.save();
      ga.scheduleGiveaway(client, giveaway);
      return respond(interaction, {
        content: 'Đã tạo giveaway **' + prize + '** ở <#' + channel.id + '>, mã `' + giveaway.id +
          '`, kết thúc <t:' + Math.floor(giveaway.endsAt / 1000) + ':R>. Hết giờ bot tự quay, tag + DM người trúng.',
        ephemeral: true,
      });
    }

    if (sub === 'ketthuc') {
      const found = ga.findGiveaway(interaction.guild.id, interaction.options.getString('ma'), 'active');
      if (!found) return respond(interaction, { content: 'Không tìm thấy giveaway đang chạy nào khớp mã đó.', ephemeral: true });
      const ended = await ga.endGiveaway(client, found.id);
      return respond(interaction, {
        content: 'Đã kết thúc giveaway `' + ended.id + '` (**' + ended.prize + '**): ' +
          ended.entries.length + ' người tham gia, trúng: ' +
          (ended.winners.length ? ended.winners.map((id) => '<@' + id + '>').join(', ') : 'không có ai'),
        ephemeral: true,
      });
    }

    if (sub === 'quaylai') {
      const found = ga.findGiveaway(interaction.guild.id, interaction.options.getString('ma'), 'ended');
      if (!found) return respond(interaction, { content: 'Không tìm thấy giveaway đã kết thúc nào khớp mã đó.', ephemeral: true });
      if (!found.entries.length) return respond(interaction, { content: 'Giveaway đó không có ai tham gia nên không quay lại được.', ephemeral: true });
      const rerolled = await ga.rerollGiveaway(client, found.id);
      return respond(interaction, {
        content: 'Đã quay lại giveaway `' + rerolled.id + '` (**' + rerolled.prize + '**), trúng mới: ' +
          rerolled.winners.map((id) => '<@' + id + '>').join(', '),
        ephemeral: true,
      });
    }

    // danhsach
    const active = Object.values(db.data.giveaways || {})
      .filter((g) => g.guildId === interaction.guild.id && g.status === 'active')
      .sort((a, b) => a.endsAt - b.endsAt);
    if (!active.length) return respond(interaction, { content: 'Hiện không có giveaway nào đang chạy.', ephemeral: true });
    return respond(interaction, {
      content: active.map((g) => '`' + g.id + '` **' + g.prize + '** ở <#' + g.channelId + '> — ' +
        g.entries.length + ' người tham gia, kết thúc <t:' + Math.floor(g.endsAt / 1000) + ':R>').join('\n'),
      ephemeral: true,
    });
  },
};
