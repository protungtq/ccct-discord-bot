'use strict';
const { Events } = require('discord.js');
const { isVerifyEmoji, isVerifyChannel, isVerifyReaction, applyVerify } = require('../services/verify');
const { modLog } = require('../utils');
const { cleanupWelcomeChannel } = require('../services/welcome');

// Cổng xác minh: bấm tick xanh trong kênh quy tắc -> Quân sĩ.
// Đại Kiều/Carl-bot đã gỡ (26/12/2026) nên đây là cổng duy nhất:
// log rõ mọi tick để nhìn log Botkeep biết kẹt ở kênh/emoji/quyền nào.
module.exports = {
  name: Events.MessageReactionAdd,
  async execute(reaction, user) {
    try {
      if (user.partial) await user.fetch().catch(() => null);
      if (user.bot) return;
      if (reaction.partial) await reaction.fetch();
      const message = reaction.message;
      if (message.partial) await message.fetch();
      if (!message.guild) return;
      const emojiName = reaction.emoji && reaction.emoji.name;
      if (isVerifyEmoji(emojiName) && !isVerifyChannel(message.channel)) {
        console.log('[verify] Tick ' + emojiName + ' ở kênh #' + (message.channel.name || message.channel.id) +
          ' — không phải kênh quy tắc nên không phong Quân sĩ');
        return;
      }
      if (!isVerifyReaction(reaction, message.channel)) return;
      console.log('[verify] ' + user.id + ' tick ' + emojiName + ' ở #' + message.channel.name + ', đang phong Quân sĩ...');
      const member = await message.guild.members.fetch({ user: user.id, force: true }).catch(() => null);
      if (!member) {
        console.warn('[verify] Không tìm thấy thành viên ' + user.id + ' trong server');
        return;
      }
      const changed = await applyVerify(member);
      if (changed) {
        modLog(message.guild, '✅ Điêu Thuyền đã phong Quân sĩ cho <@' + user.id + '>');
        await cleanupWelcomeChannel(message.guild, user.id);
      } else {
        console.log('[verify] ' + user.id + ' chưa đổi role (đã là Quân sĩ, hoặc xem cảnh báo quyền/thứ bậc ở trên)');
      }
    } catch (e) {
      console.warn('[verify] Lỗi xử lý reaction (mã ' + (e.code || '?') + '): ' + e.message);
    }
  },
};
