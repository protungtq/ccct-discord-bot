'use strict';
const fs = require('fs');
const { SlashCommandBuilder, AttachmentBuilder } = require('discord.js');
const db = require('../database');
const { isAdmin, todayVN, findModChannel, respond } = require('../utils');

module.exports = {
  deferEphemeral: true,
  data: new SlashCommandBuilder()
    .setName('sao-luu')
    .setDescription('(Admin) Gửi bản sao lưu dữ liệu bot vào #quản-trị'),
  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      return respond(interaction, { content: 'Chỉ admin mới dùng được lệnh này.', ephemeral: true });
    }
    // Đã deferReply ở interactionCreate (ephemeral), không defer lại.
    // Lưu dữ liệu mới nhất rồi mới gửi, để file gửi đi không bị cũ
    try {
      db.save();
    } catch (e) {}
    db.backup();
    if (!fs.existsSync(db.file)) {
      return respond(interaction, { content: 'Chưa có file dữ liệu để sao lưu.', ephemeral: true });
    }
    const file = new AttachmentBuilder(db.file, { name: 'db-' + todayVN() + '.json' });
    const modCh = interaction.guild ? findModChannel(interaction.guild) : null;
    if (modCh) {
      await modCh.send({
        content:
          'Bản sao lưu dữ liệu bot ngày ' +
          todayVN() +
          ' (lệnh /sao-luu của ' +
          interaction.user.toString() +
          '). File này chứa cả mã giftcode chưa phát — chỉ để trong #quản-trị, đừng chuyển ra kênh công khai.',
        files: [file],
      });
      return respond(interaction, {
        content: 'Đã gửi bản sao lưu ngày ' + todayVN() + ' vào #quản-trị. Tải file đính kèm trong đó về máy để cất giữ.',
        ephemeral: true,
      });
    }
    // Không tìm thấy #quản-trị: gửi thẳng file cho admin qua tin ephemeral
    await respond(interaction, {
      content: 'Không tìm thấy kênh #quản-trị nên gửi thẳng file tại đây (ngày ' + todayVN() + '):',
      files: [file],
      ephemeral: true,
    });
  },
};
