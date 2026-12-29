'use strict';
const { SlashCommandBuilder } = require('discord.js');
const db = require('../database');
const config = require('../config');
const { todayVN, dateVN, embed, respond } = require('../utils');
const levels = require('../services/levels');

module.exports = {
  // 0.1.19: trả lời riêng tư luôn (không spam chat chung), defer ephemeral
  // ngay từ đầu để respond() đi thẳng editReply, tránh lệch hiển thị 0.1.15.
  deferEphemeral: true,
  data: new SlashCommandBuilder()
    .setName('diemdanh')
    .setDescription('Điểm danh hàng ngày, giữ chuỗi để nhận thêm XP'),
  async execute(interaction) {
    const rec = db.user(interaction.user.id);
    const today = todayVN();
    if (rec.checkin.lastDate === today) {
      return respond(interaction, {
        embeds: [
          embed(
            'Đã điểm danh hôm nay rồi',
            'Chuỗi hiện tại: **' + rec.checkin.streak + ' ngày** - tổng ' + rec.checkin.total + ' lần điểm danh.\nQuay lại vào ngày mai nhé!',
            0xf59e0b
          ),
        ],
        ephemeral: true,
      });
    }
    const yesterday = dateVN(-1);
    rec.checkin.streak = rec.checkin.lastDate === yesterday ? rec.checkin.streak + 1 : 1;
    rec.checkin.lastDate = today;
    rec.checkin.total += 1;
    const bonus = Math.min(rec.checkin.streak * 5, 50);
    db.save();
    await levels.awardXp(interaction.member, interaction.user.id, config.checkinXp + bonus, 'điểm danh');
    return respond(interaction, {
      embeds: [
        embed(
          'Điểm danh thành công!',
          interaction.user.toString() +
            ' nhận **' + (config.checkinXp + bonus) + ' XP** (cơ bản ' + config.checkinXp +
            ' + thưởng chuỗi ' + bonus + ').\nChuỗi: **' + rec.checkin.streak +
            ' ngày** liên tiếp - tổng ' + rec.checkin.total + ' lần.',
          0x57f287
        ),
      ],
      ephemeral: true,
    });
  },
};
