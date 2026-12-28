'use strict';
require('dotenv').config();

function idList(v) {
  return (v || '').split(',').map((s) => s.trim()).filter(Boolean);
}

module.exports = {
  token: process.env.DISCORD_TOKEN || '',
  clientId: process.env.CLIENT_ID || '',
  guildId: process.env.GUILD_ID || '',
  // Chào mừng riêng tư (0.1.10): DM riêng + nhật ký kênh admin riêng.
  // WELCOME_CHANNEL_ID cũ không còn dùng (không đăng chat chung nữa).
  welcomeLogChannelId: process.env.WELCOME_LOG_CHANNEL_ID || '',
  // Danh mục chứa kênh chào riêng khi DM bị khóa (trống = cùng danh mục kênh quy tắc)
  welcomeCategoryId: process.env.WELCOME_CATEGORY_ID || '',
  modLogChannelId: process.env.MOD_LOG_CHANNEL_ID || '',
  ticketCategoryId: process.env.TICKET_CATEGORY_ID || '',
  // Kênh ticket duy nhất (0.1.21): trống = tự nhận #🙋báo-cáo-sự-cố theo tên.
  ticketChannelId: process.env.TICKET_CHANNEL_ID || '',
  // Cổng xác minh (gom bot 0.1.9): mặc định khớp server CCCT, ghi đè bằng env khi cần
  verifyChannelId: process.env.VERIFY_CHANNEL_ID || '',
  verifyEmoji: process.env.VERIFY_EMOJI || '✅',
  newbieRoleId: process.env.NEWBIE_ROLE_ID || '',
  newbieRoleName: process.env.NEWBIE_ROLE_NAME || 'Tân binh',
  verifiedRoleId: process.env.VERIFIED_ROLE_ID || '',
  verifiedRoleName: process.env.VERIFIED_ROLE_NAME || 'Quân sĩ',
  linkFilter: (process.env.LINK_FILTER || 'off').toLowerCase() === 'on',
  adminRoles: idList(process.env.ADMIN_ROLES || 'Admin,Mod,Thừa tướng,Mưu sĩ'),
  autoBackupHour: Number(process.env.AUTO_BACKUP_HOUR || 23), // giờ VN gửi sao lưu tự động
  timezone: 'Asia/Ho_Chi_Minh',
  // XP: mỗi tin nhắn hợp lệ nhận ngẫu nhiên trong khoảng này, cooldown 60s
  xpPerMessage: [15, 25],
  xpCooldownMs: 60 * 1000,
  checkinXp: 50, // XP thưởng điểm danh + streak * 5 (tối đa +50)
  dataFile: require('path').join(__dirname, '..', 'data', 'db.json'),
};
