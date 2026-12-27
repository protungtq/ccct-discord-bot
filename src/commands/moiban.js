'use strict';
const { SlashCommandBuilder } = require('discord.js');
const { embed, isAdmin, respond } = require('../utils');
const invites = require('../services/invites');

module.exports = {
  deferEphemeral: true,
  data: new SlashCommandBuilder()
    .setName('moiban')
    .setDescription('Xem lượt mời thành viên của bạn (sự kiện mời mem)')
    .addSubcommand((s) => s
      .setName('cuatoi')
      .setDescription('Xem bạn đã mời được bao nhiêu người'))
    .addSubcommand((s) => s
      .setName('xephang')
      .setDescription('(Admin) Bảng xếp hạng mời thành viên'))
    .addSubcommand((s) => s
      .setName('chitiet')
      .setDescription('(Admin) Xem chi tiết lượt mời của một thành viên')
      .addUserOption((o) => o.setName('thanhvien').setDescription('Thành viên muốn xem').setRequired(true))),
  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'cuatoi') {
      const mine = invites.myInvites(interaction.user.id);
      const recent = mine.members
        .sort((a, b) => b.firstJoinedAt - a.firstJoinedAt)
        .slice(0, 10)
        .map((m) => '• <@' + m.memberId + '>' + (m.counted ? '' : ' (đã rời server)'));
      return respond(interaction, {
        embeds: [embed('Lượt mời của bạn',
          'Đang còn trong server: **' + mine.active + '** người\n' +
          'Tổng đã mời (mỗi người tính 1 lần): **' + mine.total + '** người' +
          (recent.length ? '\n\nGần đây:\n' + recent.join('\n') : '\n\nChưa có ai vào bằng link mời của bạn. Tạo link mời rồi chia sẻ cho bạn bè nhé!'),
          0x57f287)],
        ephemeral: true,
      });
    }

    if (!isAdmin(interaction.member)) {
      return respond(interaction, { content: 'Mục này chỉ dành cho Admin/Mod. Xem lượt mời của mình bằng /moiban cuatoi nhé.', ephemeral: true });
    }

    if (sub === 'xephang') {
      const rows = invites.leaderboard().slice(0, 15);
      if (!rows.length) {
        return respond(interaction, { content: 'Chưa ghi nhận lượt mời nào. Bot cần quyền Manage Guild để đọc link mời — kiểm tra log lúc khởi động.', ephemeral: true });
      }
      const lines = rows.map((r, i) =>
        (i + 1) + '. <@' + r.inviterId + '> — đang còn **' + r.active + '** / tổng unique **' + r.total + '**');
      return respond(interaction, {
        embeds: [embed('Bảng xếp hạng mời thành viên', lines.join('\n'), 0xf59e0b)],
        ephemeral: true,
      });
    }

    // chitiet
    const target = interaction.options.getUser('thanhvien');
    const row = invites.myInvites(target.id);
    const lines = row.members
      .sort((a, b) => b.firstJoinedAt - a.firstJoinedAt)
      .slice(0, 20)
      .map((m) => '• <@' + m.memberId + '>' +
        (m.firstJoinedAt ? ' vào <t:' + Math.floor(m.firstJoinedAt / 1000) + ':d>' : '') +
        (m.counted ? '' : ' (đã rời)'));
    return respond(interaction, {
      embeds: [embed('Lượt mời của ' + target.username,
        'Đang còn: **' + row.active + '** / tổng unique: **' + row.total + '**' +
        (lines.length ? '\n\n' + lines.join('\n') : '\n\nChưa mời được ai.'),
        0x5865f2)],
      ephemeral: true,
    });
  },
};
