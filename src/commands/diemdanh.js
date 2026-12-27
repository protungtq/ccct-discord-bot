'use strict';
const { SlashCommandBuilder } = require('discord.js');
const db = require('../database');
const config = require('../config');
const { todayVN, dateVN, embed, respond } = require('../utils');

module.exports = {
  // Chọn độ hiển thị defer NGAY từ đầu theo kết quả sắp trả: đã điểm danh
  // hôm nay thì câu trả lời là ephemeral, nên defer ephemeral luôn để
  // respond() đi thẳng editReply. Bản 0.1.15 defer công khai rồi mới trả
  // ephemeral bằng followUp + deleteReply, tin riêng mất theo tin defer
  // ("đang suy nghĩ" rồi biến mất, không phản hồi). Điểm danh thành công
  // thì defer công khai như cũ. Chỉ đọc db, không ghi ở bước này.
  deferEphemeral(interaction) {
    const rec = db.data.users[interaction.user.id];
    return Boolean(rec && rec.checkin && rec.checkin.lastDate === todayVN());
  },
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
    rec.xp += config.checkinXp + bonus;
    db.save();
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
    });
  },
};
