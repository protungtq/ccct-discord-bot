'use strict';
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { isAdmin, respond } = require('../utils');
const xoachat = require('../services/xoachat');

module.exports = {
  deferEphemeral: true,
  data: new SlashCommandBuilder()
    .setName('xoachat')
    .setDescription('(Admin) Xóa sạch tin nhắn của một thành viên')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addUserOption((o) => o.setName('thanhvien')
      .setDescription('Thành viên cần xóa sạch chat').setRequired(true))
    .addChannelOption((o) => o.setName('kenh')
      .setDescription('Chỉ xóa trong kênh này (bỏ trống = quét toàn server)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement,
        ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread))
    .addIntegerOption((o) => o.setName('gioihan')
      .setDescription('Giới hạn số tin xóa trong 1 lần (bỏ trống = tối đa 10000)')
      .setMinValue(1).setMaxValue(10000))
    .addBooleanOption((o) => o.setName('giughim')
      .setDescription('Giữ lại tin ghim (mặc định: có)')),
  async execute(interaction) {
    if (!interaction.guild) {
      return respond(interaction, { content: 'Lệnh này chỉ dùng trong server.', ephemeral: true });
    }
    if (!isAdmin(interaction.member)) {
      return respond(interaction, { content: 'Lệnh này chỉ dành cho Admin/Mod.', ephemeral: true });
    }
    const target = interaction.options.getUser('thanhvien');
    if (target.id === interaction.client.user.id) {
      return respond(interaction, { content: 'Không xóa tin của chính Điêu Thuyền bằng lệnh này.', ephemeral: true });
    }
    const onlyChannel = interaction.options.getChannel('kenh');
    const limit = interaction.options.getInteger('gioihan') || undefined;
    const giughim = interaction.options.getBoolean('giughim');
    await respond(interaction, {
      content: 'Đang quét ' + (onlyChannel ? 'kênh <#' + onlyChannel.id + '>' : 'toàn server') +
        ' tìm tin của <@' + target.id + '>… chưa xóa gì đâu, quét xong sẽ hiện nút xác nhận.',
      ephemeral: true,
    });
    return xoachat.startScan(interaction, {
      target,
      onlyChannel,
      limit,
      keepPinned: giughim !== false,
    });
  },
};
