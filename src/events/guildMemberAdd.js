'use strict';
const { Events } = require('discord.js');
const invitesService = require('../services/invites');
const { assignNewbieRole } = require('../services/verify');
const { deliverWelcome } = require('../services/welcome');
const levels = require('../services/levels');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member, client) {
    console.log('[welcome] Thành viên mới vào: ' + member.user.tag + ' (' + member.id + ')');
    // --- Tracklog invite (0.1.17): đối chiếu uses trước/sau để biết
    // ai mời ai; chống farm join-leave-join (chỉ người mời đầu tiên,
    // tối đa 1 điểm đang còn); nhật ký chỉ vào kênh admin riêng tư,
    // allowedMentions rỗng nên không noti chat chung. ---
    try {
      const cached = client.inviteCache && client.inviteCache.get(member.guild.id);
      const nowMap = await invitesService.snapshotInvites(member.guild);
      const used = invitesService.detectUsedInvite(cached, nowMap);
      const res = invitesService.creditJoin(member, used);
      if (client.inviteCache) client.inviteCache.set(member.guild.id, nowMap);
      const who = member.user.tag + ' (' + member.id + ')';
      const inviterRef = res.inviterId ? await invitesService.formatUserRef(member.guild, res.inviterId) : '';
      if (res.milestones && res.milestones.length && res.inviterId) {
        let inviterMember = null;
        try { inviterMember = await member.guild.members.fetch(res.inviterId); } catch (e) {}
        for (const m of res.milestones) {
          await levels.awardXp(inviterMember, res.inviterId, m.xp, 'mời đủ ' + m.count + ' thành viên');
          invitesService.logAdmin(member.guild, '🏆 [invite] ' + inviterRef + ' đạt mốc mời ' + m.count + ' thành viên, thưởng ' + m.xp + ' XP');
        }
      }
      if (res.type === 'new') {
        invitesService.logAdmin(member.guild,
          '📨 [invite] ' + who + ' vào server qua link của ' + inviterRef +
          (used && used.code ? ' (mã ' + used.code + ')' : ''));
      } else if (res.type === 'rejoin') {
        invitesService.logAdmin(member.guild,
          '📨 [invite] ' + who + ' vào lại server' +
          (res.inviterId ? ', credit giữ cho người mời đầu tiên ' + inviterRef + ' (không tính thêm)' : ''));
      } else {
        invitesService.logAdmin(member.guild,
          '📨 [invite] ' + who + ' vào server, không xác định được link mời (link vanity/khám phá hoặc bot thiếu quyền Manage Guild)');
      }
    } catch (e) {
      console.warn('[invite] Không đọc được danh sách invite: ' + e.message +
        ' — bot cần quyền Manage Guild (Quản lý máy chủ) để tracklog mời mem');
    }

    // --- Autorole Tân binh (thay Carl-bot/Đại Kiều) ---
    await assignNewbieRole(member);

    // --- Chào mừng riêng tư (0.1.10): DM riêng cho thành viên mới +
    // nhật ký im lặng ở kênh riêng admin. Không đăng kênh chat chung,
    // không ping/noti cả server. ---
    await deliverWelcome(member);
  },
};
