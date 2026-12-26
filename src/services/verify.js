'use strict';
const config = require('../config');

// Cổng xác minh (0.1.13): Đại Kiều/Carl-bot đã gỡ nên Điêu Thuyền là
// bot duy nhất phong Quân sĩ khi bấm tick ở kênh nội quy.
// Bản cũ chỉ khớp đúng tên kênh "noi-quy" không dấu và đúng emoji ✅:
// kênh thật có dấu (nội-quy), tiền tố emoji (📜-nội-quy) hoặc tick dạng
// ☑️/✔️ là bot im lặng bỏ qua. Bản này chuẩn hóa tên (bỏ dấu/emoji)
// và nhận mọi dạng tick xanh, đồng thời quét lại lúc khởi động những
// người đã tick từ trước (tick lúc bot offline/khi còn Đại Kiều thì
// không có sự kiện reaction nào để bot xử lý).

function normalizeName(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function findRole(guild, id, name) {
  if (!guild || !guild.roles || !guild.roles.cache) return null;
  if (id) {
    const byId = guild.roles.cache.get(id);
    if (byId) return byId;
  }
  const exact = guild.roles.cache.find((r) => r.name === name);
  if (exact) return exact;
  const want = normalizeName(name);
  return guild.roles.cache.find((r) => normalizeName(r.name) === want) || null;
}

function findVerifyChannel(guild) {
  if (!guild || !guild.channels || !guild.channels.cache) return null;
  if (config.verifyChannelId) {
    const byId = guild.channels.cache.get(config.verifyChannelId);
    if (byId) return byId;
  }
  return guild.channels.cache.find((c) => isVerifyChannel(c)) || null;
}

function isVerifyChannel(channel) {
  if (!channel) return false;
  if (config.verifyChannelId) return channel.id === config.verifyChannelId;
  const n = normalizeName(channel.name);
  return n === 'noi-quy' || n.startsWith('noi-quy-') || n.endsWith('-noi-quy') || n.includes('-noi-quy-');
}

// Mọi dạng "tick xanh" người dùng hay thả; bỏ variation selector khi so.
const VERIFY_EMOJIS = ['✅', '☑️', '☑', '✔️', '✔', '🆗'];
function isVerifyEmoji(name) {
  if (!name) return false;
  const clean = (s) => String(s).replace(/️/g, '');
  if (config.verifyEmoji && clean(name) === clean(config.verifyEmoji)) return true;
  return VERIFY_EMOJIS.some((e) => clean(e) === clean(name));
}

function isVerifyReaction(reaction, channel) {
  const emoji = reaction && reaction.emoji ? reaction.emoji.name : null;
  return isVerifyEmoji(emoji) && isVerifyChannel(channel);
}

// Kiểm quyền + thứ bậc role trước khi gán, log rõ nguyên nhân nếu kẹt:
// thiếu Manage Roles hoặc role bot nằm dưới/ngang role cần gán thì
// Discord trả 50013 và mem tick mãi không lên Quân sĩ được.
function roleBlockReason(guild, role) {
  const me = guild && guild.members ? guild.members.me : null;
  if (!me || !role) return null;
  try {
    if (me.permissions.has('Administrator')) return null;
    if (!me.permissions.has('ManageRoles')) return 'bot thiếu quyền Manage Roles (Quản lý vai trò)';
  } catch (e) { /* mock/test không có permissions */ return null; }
  const top = me.roles && me.roles.highest ? me.roles.highest : null;
  if (top && typeof role.position === 'number' && typeof top.position === 'number' && role.position >= top.position) {
    return 'role "' + role.name + '" (bậc ' + role.position + ') nằm trên/ngang role cao nhất của bot "' +
      top.name + '" (bậc ' + top.position + ') — kéo role Điêu Thuyền lên trên "' + role.name + '" trong Cài đặt máy chủ > Vai trò';
  }
  return null;
}

async function assignNewbieRole(member) {
  if (!member || (member.user && member.user.bot)) return false;
  const role = findRole(member.guild, config.newbieRoleId, config.newbieRoleName);
  if (!role) {
    console.warn('[verify] Không tìm thấy role ' + config.newbieRoleName);
    return false;
  }
  if (member.roles.cache.has(role.id)) return false;
  const blocked = roleBlockReason(member.guild, role);
  if (blocked) console.warn('[verify] Gán Tân binh có thể kẹt: ' + blocked);
  try {
    await member.roles.add(role, 'Điêu Thuyền: thành viên mới là Tân binh');
    console.log('[verify] Đã gán Tân binh cho ' + member.id);
    return true;
  } catch (e) {
    console.warn('[verify] Không gán được Tân binh cho ' + member.id + ' (mã ' + (e.code || '?') + '): ' + e.message);
    return false;
  }
}

// Bấm tick ở kênh nội quy -> phong Quân sĩ, gỡ Tân binh.
async function applyVerify(member) {
  if (!member || (member.user && member.user.bot)) return false;
  const verified = findRole(member.guild, config.verifiedRoleId, config.verifiedRoleName);
  if (!verified) {
    console.warn('[verify] Không tìm thấy role ' + config.verifiedRoleName + ' — kiểm tra tên role/VERIFIED_ROLE_ID');
    return false;
  }
  if (member.roles.cache.has(verified.id)) return false;
  const blocked = roleBlockReason(member.guild, verified);
  if (blocked) console.warn('[verify] Phong Quân sĩ có thể kẹt: ' + blocked);
  try {
    await member.roles.add(verified, 'Điêu Thuyền: đã bấm tick ở nội quy');
  } catch (e) {
    console.warn('[verify] Không phong được Quân sĩ cho ' + member.id + ' (mã ' + (e.code || '?') + '): ' + e.message +
      (e.code === 50013 ? ' — thiếu Manage Roles hoặc role bot nằm dưới Quân sĩ' : ''));
    return false;
  }
  console.log('[verify] Đã phong Quân sĩ cho ' + member.id);
  const newbie = findRole(member.guild, config.newbieRoleId, config.newbieRoleName);
  if (newbie && member.roles.cache.has(newbie.id)) {
    await member.roles
      .remove(newbie, 'Điêu Thuyền: đã lên Quân sĩ')
      .catch((e) => console.warn('[verify] Không gỡ được Tân binh (mã ' + (e.code || '?') + '): ' + e.message));
  }
  return true;
}

// Chẩn đoán lúc khởi động: in rõ kênh/role/quyền/thứ bậc để nhìn log
// Botkeep là biết kẹt ở đâu, không phải đoán.
function diagnoseVerify(guild) {
  const channel = findVerifyChannel(guild);
  const newbie = findRole(guild, config.newbieRoleId, config.newbieRoleName);
  const verified = findRole(guild, config.verifiedRoleId, config.verifiedRoleName);
  const me = guild && guild.members ? guild.members.me : null;
  let manageRoles = '?';
  let top = null;
  if (me) {
    try { manageRoles = me.permissions.has('Administrator') || me.permissions.has('ManageRoles'); } catch (e) {}
    top = me.roles && me.roles.highest ? me.roles.highest : null;
  }
  console.log('[verify] Kênh nội quy: ' + (channel ? '#' + channel.name + ' (' + channel.id + ')' : 'KHÔNG TÌM THẤY — đặt VERIFY_CHANNEL_ID'));
  console.log('[verify] Role Tân binh: ' + (newbie ? newbie.name + ' bậc ' + newbie.position : 'KHÔNG TÌM THẤY') +
    ' | Quân sĩ: ' + (verified ? verified.name + ' bậc ' + verified.position : 'KHÔNG TÌM THẤY') +
    ' | ManageRoles=' + manageRoles +
    ' | Role cao nhất của bot: ' + (top ? top.name + ' bậc ' + top.position : '?'));
  for (const role of [newbie, verified]) {
    const blocked = roleBlockReason(guild, role);
    if (blocked) console.warn('[verify] ⚠️ ' + blocked);
  }
  return { channel, newbie, verified };
}

// Quét lại lúc khởi động: ai đã tick ở kênh nội quy từ trước (lúc bot
// offline hoặc khi Đại Kiều còn giữ cổng) mà chưa có Quân sĩ thì phong
// luôn, không bắt họ gỡ tick thả lại. Chỉ đọc tin ghim + 20 tin gần nhất.
async function sweepVerifyReactions(guild) {
  const channel = findVerifyChannel(guild);
  if (!channel || !channel.messages) return 0;
  let messages = [];
  try {
    const pinned = await channel.messages.fetchPinned().catch(() => null);
    if (pinned) messages.push(...pinned.values());
    const recent = await channel.messages.fetch({ limit: 20 }).catch(() => null);
    if (recent) messages.push(...recent.values());
  } catch (e) {
    console.warn('[verify] Không đọc được kênh nội quy để quét tick cũ (mã ' + (e.code || '?') + '): ' + e.message +
      ' — bot cần quyền Xem kênh + Đọc lịch sử tin nhắn ở kênh nội quy');
    return 0;
  }
  const seenMsg = new Set();
  let promoted = 0;
  for (const message of messages) {
    if (!message || seenMsg.has(message.id)) continue;
    seenMsg.add(message.id);
    const reactions = message.reactions && message.reactions.cache ? [...message.reactions.cache.values()] : [];
    for (const reaction of reactions) {
      if (!isVerifyEmoji(reaction.emoji && reaction.emoji.name)) continue;
      let users;
      try {
        users = await reaction.users.fetch();
      } catch (e) {
        console.warn('[verify] Không đọc được danh sách tick (mã ' + (e.code || '?') + '): ' + e.message);
        continue;
      }
      for (const user of users.values()) {
        if (user.bot) continue;
        const member = await guild.members.fetch(user.id).catch(() => null);
        if (member && (await applyVerify(member))) promoted++;
      }
    }
  }
  console.log('[verify] Quét tick cũ ở #' + channel.name + ': đã phong Quân sĩ bổ sung cho ' + promoted + ' thành viên');
  return promoted;
}

module.exports = {
  normalizeName, findRole, findVerifyChannel, isVerifyChannel, isVerifyEmoji,
  isVerifyReaction, roleBlockReason, assignNewbieRole, applyVerify,
  diagnoseVerify, sweepVerifyReactions,
};
