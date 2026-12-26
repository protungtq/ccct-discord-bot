'use strict';
// Chào mừng riêng tư (0.1.10, bố chốt 26/12/2026):
// - Gửi DM riêng cho thành viên mới (chỉ người đó thấy).
// - Ghi nhật ký im lặng vào kênh riêng của admin (mod-chat /
//   WELCOME_LOG_CHANNEL_ID) với allowedMentions rỗng: không ping ai,
//   không noti cả server, tuyệt đối không đăng ở kênh chat chung.
// - Chỉ ghi nhật ký khi kênh đích thật sự riêng tư (@everyone bị
//   cấm ViewChannel); kênh công khai thì bỏ qua để không lộ tin chào.
const { PermissionFlagsBits } = require('discord.js');
const config = require('../config');
const { embed, findModChannel } = require('../utils');

function findChannelByName(guild, re) {
  return (
    guild.channels.cache.find((c) => c.isTextBased() && re.test(c.name || '')) || null
  );
}

function buildWelcomeEmbed(member) {
  const guild = member.guild;
  const noiQuy = findChannelByName(guild, /(^|-)noi-quy$/);
  const hoTro = findChannelByName(guild, /(^|-)(ho-tro|hoi-dap)$/);
  return embed(
    'Chào mừng bạn đến với Chủ Công Cứu Thành! 🏯',
    'Chào ' +
      member.toString() +
      ', mừng bạn gia nhập Chủ Công Cứu Thành!\n' +
      'Bạn đang là **Tân binh** — ghé ' +
      (noiQuy ? noiQuy.toString() : 'kênh nội quy') +
      ' đọc luật và bấm ✅ xác nhận để được phong **Quân sĩ**, mở toàn bộ kênh nhé.\n' +
      'Lên Quân sĩ rồi thì nhớ /diemdanh mỗi ngày để tích XP lên cấp, đua top mời bạn và săn giftcode. ' +
      'Thắc mắc gì cứ qua ' +
      (hoTro ? hoTro.toString() : 'kênh hỗ trợ') +
      ' hoặc mở ticket, đội Mưu sĩ trực hỗ trợ mỗi ngày. Chúc bạn cứu thành vui vẻ! 🔥',
    0x57f287
  ).setThumbnail(member.user.displayAvatarURL());
}

// Kênh riêng tư = @everyone bị cấm xem. Không xác minh được thì coi
// như công khai (an toàn hơn: thà không ghi còn hơn lộ ra chat chung).
function isPrivateChannel(channel, guild) {
  if (!channel || !guild) return false;
  try {
    const everyoneId = guild.roles && guild.roles.everyone && guild.roles.everyone.id;
    const overwrites = channel.permissionOverwrites && channel.permissionOverwrites.cache;
    if (!everyoneId || !overwrites || typeof overwrites.get !== 'function') return false;
    const ow = overwrites.get(everyoneId);
    if (!ow || !ow.deny) return false;
    return ow.deny.has(PermissionFlagsBits.ViewChannel);
  } catch (e) {
    return false;
  }
}

function findWelcomeLogChannel(guild) {
  if (config.welcomeLogChannelId) {
    const ch = guild.channels.cache.get(config.welcomeLogChannelId);
    if (ch && ch.isTextBased()) return ch;
  }
  return findModChannel(guild);
}

// Trả về { dm: bool, logged: bool } để test/log.
async function deliverWelcome(member) {
  const result = { dm: false, logged: false };
  const e = buildWelcomeEmbed(member);
  try {
    await member.send({ embeds: [e] });
    result.dm = true;
  } catch (err) {
    console.warn('[welcome] DM thất bại cho ' + member.id + ' mã ' + (err.code||'?') + ': ' + err.message);
    result.dm = false;
  }
  try {
    const logChannel = findWelcomeLogChannel(member.guild);
    if (logChannel && isPrivateChannel(logChannel, member.guild)) {
      await logChannel.send({
        content:
          '👋 Thành viên mới: ' +
          member.toString() +
          (result.dm
            ? ' — đã gửi tin chào qua DM riêng.'
            : ' — DM bị khóa, chưa gửi được tin chào (admin hỗ trợ tay nếu cần).'),
        allowedMentions: { parse: [] },
      });
      result.logged = true;
    }
  } catch (err) {
    console.warn('[welcome] Ghi nhật ký thất bại mã ' + (err.code||'?') + ': ' + err.message);
    result.logged = false;
  }
  console.log('[welcome] ' + member.user.tag + ' dm=' + result.dm + ' logged=' + result.logged);
  return result;
}

module.exports = { buildWelcomeEmbed, isPrivateChannel, findWelcomeLogChannel, deliverWelcome };
