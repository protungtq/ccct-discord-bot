'use strict';
const { SlashCommandBuilder } = require('discord.js');
const tickets = require('../services/tickets');
const { isAdmin, respond } = require('../utils');

module.exports = {
  deferEphemeral: true,
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Hệ thống ticket hỗ trợ')
    .addSubcommand((s) => s.setName('panel').setDescription('(Admin) Đăng bảng mở ticket — chỉ ở #🙋báo-cáo-sự-cố')),
  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      return respond(interaction, { content: 'Lệnh này chỉ dành cho Admin/Mod.', ephemeral: true });
    }
    if (!tickets.isTicketChannel(interaction)) {
      return tickets.rejectWrongChannel(interaction);
    }
    await interaction.channel.send(tickets.panel());
    return respond(interaction, { content: 'Đã đăng panel ticket ở #🙋báo-cáo-sự-cố.', ephemeral: true });
  },
};
