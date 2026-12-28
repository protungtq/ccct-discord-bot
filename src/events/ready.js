'use strict';
const { Events, ActivityType } = require('discord.js');
const db = require('../database');
const { startAutoBackup } = require('../services/autobackup');
const { syncAvatar } = require('../services/avatarsync');
const { sweepStaleWelcomeChannels } = require('../services/welcome');
const { diagnoseVerify, sweepVerifyReactions } = require('../services/verify');
const { startGiveawayScheduler } = require('../services/giveaway');
const invitesService = require('../services/invites');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log('[bot] Đăng nhập thành công: ' + client.user.tag);
    console.log('[bot] Đang phục vụ ' + client.guilds.cache.size + ' server');
    client.user.setActivity('CCCT | /trogiup', { type: ActivityType.Playing });
    // Đồng bộ avatar bot từ file assets/ trong repo (chỉ khi ảnh thay đổi)
    await syncAvatar(client);
    // Sao lưu dữ liệu theo ngày: 1 bản lúc khởi động + kiểm tra mỗi giờ
    // (để qua ngày mới khi bot đang chạy vẫn có bản mới). Chỉ giữ 14 bản.
    const daily = db.backup();
    if (daily) console.log('[bot] Đã lưu bản sao lưu: ' + daily);
    setInterval(() => {
      try {
        db.backup();
      } catch (e) {}
    }, 60 * 60 * 1000);
    // Sao lưu tự động 23h: gửi file qua DM chủ server (fallback #quản-trị)
    startAutoBackup(client);
    // Giveaway: hẹn lại các giveaway đang chạy sau Restart + quét 30s
    startGiveawayScheduler(client);
    // Tự đăng ký slash command cho từng server (lệnh mới như /giveaway,
    // /moiban hiện ngay sau Restart, không cần chạy deploy tay)
    for (const guild of client.guilds.cache.values()) {
      try {
        const cmds = [...client.commands.values()].map((c) => c.data.toJSON());
        await guild.commands.set(cmds);
        console.log('[bot] Đã đăng ký ' + cmds.length + ' lệnh cho server ' + guild.name);
      } catch (e) {
        console.warn('[bot] Đăng ký lệnh cho ' + guild.name + ' lỗi: ' + e.message);
      }
    }
    // Cache lời mời để đối chiếu khi có member mới (invite tracking)
    client.inviteCache = new Map();
    for (const guild of client.guilds.cache.values()) {
      // Chẩn đoán: bot tự báo role và quyền thật của nó trong server
      const me = guild.members.me;
      if (me) {
        console.log(
          '[bot] Quyền tại ' + guild.name + ': Admin=' + me.permissions.has('Administrator') +
          ', ManageGuild=' + me.permissions.has('ManageGuild') +
          ', ManageChannels=' + me.permissions.has('ManageChannels') +
          ', ManageRoles=' + me.permissions.has('ManageRoles') +
          ', Roles=[' + me.roles.cache.map((r) => r.name).join(', ') + ']'
        );
      }
      // Cổng xác minh: chẩn đoán kênh/role/quyền/thứ bậc + phong bổ sung
      // cho người đã tick nội quy từ trước mà chưa lên Quân sĩ
      try {
        diagnoseVerify(guild);
        await sweepVerifyReactions(guild);
      } catch (e) {
        console.warn('[verify] Chẩn đoán/quét tick cũ lỗi: ' + e.message);
      }
      await sweepStaleWelcomeChannels(guild);
      // 0.1.14: quét tick nội quy mỗi 60 giây — cổng Quân sĩ vẫn chạy kể cả
      // khi sự kiện reaction không tới (bot vừa restart, intent bị hạ...).
      if (!guild._verifySweepTimer) {
        let sweeping = false;
        guild._verifySweepTimer = setInterval(async () => {
          if (sweeping) return;
          sweeping = true;
          try { await sweepVerifyReactions(guild); } catch (e) {} finally { sweeping = false; }
        }, 60 * 1000);
      }
      try {
        client.inviteCache.set(guild.id, await invitesService.snapshotInvites(guild));
        console.log('[invite] Đã chụp ' + client.inviteCache.get(guild.id).size + ' link mời của ' + guild.name + ' để tracklog');
      } catch (e) {
        console.warn('[invite] Không đọc được invites của ' + guild.name + ' (mã lỗi ' + e.code + ': ' + e.message +
          ') — cấp quyền Manage Guild (Quản lý máy chủ) cho role Điêu Thuyền để tracklog mời mem chạy');
      }
    }
  },
};
