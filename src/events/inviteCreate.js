'use strict';
const { Events } = require('discord.js');
const invitesService = require('../services/invites');

// Link mời mới tạo giữa chừng: cập nhật bản chụp để lần vào sau đối
// chiếu đúng (không thì link mới dùng lần đầu bị coi là không rõ nguồn).
module.exports = {
  name: Events.InviteCreate,
  async execute(invite, client) {
    try {
      if (!client.inviteCache) client.inviteCache = new Map();
      client.inviteCache.set(invite.guild.id, await invitesService.snapshotInvites(invite.guild));
    } catch (e) {}
  },
};
