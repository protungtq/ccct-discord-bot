'use strict';
const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const config = require('./config');
const channels = require('./channels');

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
// Kênh riêng tư = @everyone bị cấm Xem kênh trong overwrites của kênh.
function isPrivateChannel(guild, ch) {
  if (!guild || !ch || !ch.permissionOverwrites || !ch.permissionOverwrites.cache) return false;
  const everyoneId = (guild.roles && guild.roles.everyone && guild.roles.everyone.id) || guild.id;
  const ow = ch.permissionOverwrites.cache.get(everyoneId) ||
    (everyoneId !== guild.id ? ch.permissionOverwrites.cache.get(guild.id) : undefined);
  return Boolean(ow && ow.deny && typeof ow.deny.has === 'function' &&
    ow.deny.has(PermissionFlagsBits.ViewChannel));
}
function modLog(guild, text) {
  const ch = findModChannel(guild);
  // Nhật ký chỉ vào #quản-trị riêng tư, không ping ai (0.1.21 siết thật:
  // trước đây chỉ ghi chú, code vẫn gửi cả khi kênh công khai).
  if (!ch || !isPrivateChannel(guild, ch)) return false;
  ch.send({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
  return true;
}
// Tìm kênh nhật ký admin: ưu tiên MOD_LOG_CHANNEL_ID, rồi #quản-trị
// (ADMINISTRATION, 0.1.20), fallback #mod-chat cũ.
function findModChannel(guild) {
  return channels.findById(guild, config.modLogChannelId) ||
    channels.findModChannelByName(guild);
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

module.exports = { todayVN, dateVN, levelFromXp, xpForNextLevel, isAdmin, embed, modLog, findModChannel, isPrivateChannel, respond };
