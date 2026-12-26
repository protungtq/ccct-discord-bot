'use strict';
const config = require('../config');

// Gom bot (0.1.9): Điêu Thuyền đảm nhận cổng xác minh thay Carl-bot/Đại Kiều.
// Mặc định khớp server CCCT hiện tại, vẫn ghi đè được bằng biến môi trường
// trên Botkeep mà không cần sửa code.
function findRole(guild, id, name) {
  if (!guild || !guild.roles || !guild.roles.cache) return null;
  if (id) {
    const byId = guild.roles.cache.get(id);
    if (byId) return byId;
  }
  return guild.roles.cache.find((r) => r.name === name) || null;
}

function isVerifyChannel(channel) {
  if (!channel) return false;
  if (config.verifyChannelId) return channel.id === config.verifyChannelId;
  return /(^|-)noi-quy$/.test(channel.name || '');
}

function isVerifyReaction(reaction, channel) {
  const emoji = reaction && reaction.emoji ? reaction.emoji.name : null;
  return emoji === config.verifyEmoji && isVerifyChannel(channel);
}

// Gán Tân binh khi mới vào. Không ném lỗi ra ngoài: thiếu quyền/thứ bậc
// role thì ghi log để BQT thấy, không chặn tin chào mừng.
async function assignNewbieRole(member) {
  if (member.user && member.user.bot) return false;
  const role = findRole(member.guild, config.newbieRoleId, config.newbieRoleName);
  if (!role || member.roles.cache.has(role.id)) return false;
  try {
    await member.roles.add(role, 'Điêu Thuyền: thành viên mới là Tân binh');
    return true;
  } catch (e) {
    console.warn('[verify] Không gán được Tân binh cho ' + member.id + ': ' + e.message);
    return false;
  }
}

// Bấm ✅ ở #noi-quy -> phong Quân sĩ, gỡ Tân binh.
// Trả về true nếu lần bấm này thực sự đổi role (để test/log), false nếu
// đã là Quân sĩ từ trước hoặc không đủ quyền.
async function applyVerify(member) {
  if (!member || (member.user && member.user.bot)) return false;
  const verified = findRole(member.guild, config.verifiedRoleId, config.verifiedRoleName);
  if (!verified) {
    console.warn('[verify] Không tìm thấy role ' + config.verifiedRoleName);
    return false;
  }
  if (member.roles.cache.has(verified.id)) return false;
  try {
    await member.roles.add(verified, 'Điêu Thuyền: đã bấm ✅ ở nội quy');
  } catch (e) {
    console.warn('[verify] Không phong được Quân sĩ cho ' + member.id + ': ' + e.message);
    return false;
  }
  const newbie = findRole(member.guild, config.newbieRoleId, config.newbieRoleName);
  if (newbie && member.roles.cache.has(newbie.id)) {
    await member.roles
      .remove(newbie, 'Điêu Thuyền: đã lên Quân sĩ')
      .catch((e) => console.warn('[verify] Không gỡ được Tân binh: ' + e.message));
  }
  return true;
}

module.exports = { findRole, isVerifyChannel, isVerifyReaction, assignNewbieRole, applyVerify };
