'use strict';
const { EmbedBuilder } = require('discord.js');
const config = require('./config');

// Ngày hiện tại theo giờ Việt Nam, định dạng YYYY-MM-DD
function todayVN() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(new Date());
}
function dateVN(offsetDays) {
  const d = new Date(Date.now() + (offsetDays || 0) * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(d);
}
function levelFromXp(xp) {
  // Level n cần tổng XP = 100 * n^2
  return Math.floor(Math.sqrt(xp / 100));
}
function xpForNextLevel(xp) {
  const lv = levelFromXp(xp);
  return 100 * (lv + 1) * (lv + 1);
}
function isAdmin(member) {
  if (!member) return false;
  if (member.permissions && member.permissions.has('Administrator')) return true;
  const cache = member.roles && member.roles.cache;
  if (!cache) return false;
  const roles = typeof cache.values === 'function' ? [...cache.values()] : [];
  return roles.some((r) => config.adminRoles.includes(r.name));
}
function embed(title, description, color) {
  const e = new EmbedBuilder()
    .setTitle(title)
    .setColor(color || 0x5865f2)
    .setTimestamp();
  if (description) e.setDescription(description);
  return e;
}
function modLog(guild, text) {
  const ch = findModChannel(guild);
  if (ch) ch.send(text).catch(() => {});
}
// Tìm kênh mod: ưu tiên MOD_LOG_CHANNEL_ID, nếu chưa đặt thì tìm kênh tên mod-chat
function findModChannel(guild) {
  if (config.modLogChannelId) {
    const ch = guild.channels.cache.get(config.modLogChannelId);
    if (ch && ch.isTextBased()) return ch;
  }
  return guild.channels.cache.find((c) => c.isTextBased() && c.name === 'mod-chat') || null;
}

// Trả lời interaction an toàn sau khi đã deferReply ở interactionCreate.
// - Chưa ack: reply như cũ.
// - Đã defer, chưa reply, cùng độ hiển thị: editReply (bỏ cờ ephemeral
//   vì editReply không nhận) — tin "đang suy nghĩ" biến thành câu trả lời.
// - Payload muốn ephemeral/công khai KHÁC trạng thái defer: XÓA tin defer
//   TRƯỚC rồi mới followUp đúng độ hiển thị. Bản 0.1.15 làm ngược lại
//   (followUp ephemeral rồi deleteReply) và trên Discord thật tin riêng
//   biến mất theo tin defer: người dùng thấy "đang suy nghĩ" rồi mất luôn,
//   không phản hồi, không lỗi (báo cáo /diemdanh trùng ngày 27/12).
//   Xóa trước thì followUp sinh sau, không còn gì xóa nó nữa; token
//   interaction vẫn còn hạn 15 phút nên followUp sau deleteReply vẫn hợp lệ.
// - Đã reply rồi: followUp, tuyệt đối không ack lần hai.
// Cờ ephemeral đổi sang flags MessageFlags.Ephemeral (64) cho reply/followUp:
// discord.js mới đã deprecated trường ephemeral.
const EPHEMERAL_FLAG = 64; // MessageFlags.Ephemeral
function withEphemeralFlag(data, wantEphemeral) {
  const out = { ...data };
  delete out.ephemeral;
  const flags = typeof out.flags === 'number' ? out.flags : 0;
  out.flags = wantEphemeral ? flags | EPHEMERAL_FLAG : flags & ~EPHEMERAL_FLAG;
  if (!out.flags) delete out.flags;
  return out;
}
async function respond(interaction, payload) {
  const data = typeof payload === 'string' ? { content: payload } : { ...payload };
  const wantEphemeral = Boolean(data.ephemeral) || Boolean(data.flags & EPHEMERAL_FLAG);
  if (interaction.deferred && !interaction.replied) {
    const deferredEphemeral = Boolean(interaction.ephemeral);
    if (wantEphemeral !== deferredEphemeral) {
      await interaction.deleteReply().catch(() => {});
      return interaction.followUp(withEphemeralFlag(data, wantEphemeral));
    }
    delete data.ephemeral;
    if (typeof data.flags === 'number') {
      data.flags &= ~EPHEMERAL_FLAG;
      if (!data.flags) delete data.flags;
    }
    return interaction.editReply(data);
  }
  if (interaction.replied || interaction.deferred) {
    return interaction.followUp(withEphemeralFlag(data, wantEphemeral));
  }
  return interaction.reply(withEphemeralFlag(data, wantEphemeral));
}

module.exports = { todayVN, dateVN, levelFromXp, xpForNextLevel, isAdmin, embed, modLog, findModChannel, respond };
