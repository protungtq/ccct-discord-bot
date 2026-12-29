'use strict';
const { Events } = require('discord.js');
const invitesService = require('../services/invites');

module.exports = {
  name: Events.GuildMemberRemove,
  async execute(member) {
    // Rời server: trừ điểm đang còn của người mời đầu tiên nhưng GIỮ
    // lịch sử trong inviteLog — vào lại không tính thành lượt mời mới
    // (chống farm join-leave-join cho sự kiện mời mem).
    const res = invitesService.handleLeave(member);
    if (res && res.inviterId) {
      invitesService.logAdmin(member.guild,
        '📨 [invite] ' + member.user.tag + ' (' + member.id + ') rời server, trừ 1 điểm đang còn của ' + await invitesService.formatUserRef(member.guild, res.inviterId));
    }
  },
};
