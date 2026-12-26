'use strict';
const { Events } = require('discord.js');
const { isVerifyReaction, applyVerify } = require('../services/verify');
const { modLog } = require('../utils');
const { cleanupWelcomeChannel } = require('../services/welcome');

// Cổng xác minh: bấm ✅ trong #noi-quy -> Quân sĩ (thay Carl-bot/Đại Kiều).
// Chạy song song với Carl-bot trong giai đoạn test: ai phong trước thì
// người kia thấy đã có role và bỏ qua, không xung đột.
module.exports = {
  name: Events.MessageReactionAdd,
  async execute(reaction, user) {
    try {
      if (user.bot) return;
      if (reaction.partial) await reaction.fetch();
      const message = reaction.message;
      if (message.partial) await message.fetch();
      if (!message.guild) return;
      if (!isVerifyReaction(reaction, message.channel)) return;
      const member = await message.guild.members.fetch(user.id).catch(() => null);
      if (!member) return;
      const changed = await applyVerify(member);
      if (changed) {
        modLog(message.guild, '✅ Điêu Thuyền đã phong Quân sĩ cho <@' + user.id + '>');
        // Đã xác minh xong thì dọn kênh chào riêng (nếu có) cho gọn server
        await cleanupWelcomeChannel(message.guild, user.id);
      }
    } catch (e) {
      console.warn('[verify] Lỗi xử lý reaction: ' + e.message);
    }
  },
};
