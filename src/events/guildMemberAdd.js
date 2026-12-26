'use strict';
const { Events } = require('discord.js');
const db = require('../database');
const { assignNewbieRole } = require('../services/verify');
const { deliverWelcome } = require('../services/welcome');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member, client) {
    console.log('[welcome] Thành viên mới vào: ' + member.user.tag + ' (' + member.id + ')');
    // --- Gán credit mời bạn: đối chiếu invites trước/sau ---
    try {
      const cached = client.inviteCache && client.inviteCache.get(member.guild.id);
      const now = await member.guild.invites.fetch();
      if (cached) {
        const used = now.find((inv) => (cached.get(inv.code) || 0) < inv.uses);
        if (used && used.inviter && !used.inviter.bot) {
          const rec = db.user(member.id);
          rec.invitedBy = used.inviter.id;
          db.user(used.inviter.id).invites += 1;
          db.save();
        }
      }
      if (client.inviteCache) {
        client.inviteCache.set(member.guild.id, new Map(now.map((i) => [i.code, i.uses])));
      }
    } catch (e) {
      // Không có quyền đọc invites thì bỏ qua, không chặn welcome
    }

    // --- Autorole Tân binh (thay Carl-bot/Đại Kiều) ---
    await assignNewbieRole(member);

    // --- Chào mừng riêng tư (0.1.10): DM riêng cho thành viên mới +
    // nhật ký im lặng ở kênh riêng admin. Không đăng kênh chat chung,
    // không ping/noti cả server. ---
    await deliverWelcome(member);
  },
};
