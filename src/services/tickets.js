'use strict';
// Ticket Dieu Thuyen 0.1.21: CHI hoat dong trong #bao-cao-su-co.
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const db = require('../database');
const config = require('../config');
const { embed, isAdmin, modLog, respond } = require('../utils');
const channels = require('../channels');

const STAFF_ROLE_NAMES = ['thua-tuong', 'muu-si'];

function ticketChannel(guild) {
  return channels.findById(guild, config.ticketChannelId) ||
    channels.findTicketChannel(guild);
}
function isTicketChannel(interaction) {
  const ch = interaction && interaction.channel;
  if (!ch) return false;
  if (config.ticketChannelId) return ch.id === config.ticketChannelId;
  return channels.isTicketChannel(ch);
}
function guideText(guild) {
  const target = ticketChannel(guild);
  return 'Ticket chỉ mở ở ' + (target ? '<#' + target.id + '>' : '#🙋báo-cáo-sự-cố') +
    ' thôi bạn nhé. Qua kênh đó bấm nút **Mở ticket hỗ trợ** giúp mình.';
}
async function rejectWrongChannel(interaction) {
  return respond(interaction, { content: guideText(interaction.guild), ephemeral: true });
}
function staffRoles(guild) {
  const cache = guild && guild.roles && guild.roles.cache;
  if (!cache) return [];
  const all = typeof cache.values === 'function' ? [...cache.values()] : [];
  return all.filter((r) => STAFF_ROLE_NAMES.some((n) => {
    const name = channels.normalizeName(r.name);
    return name === n || name.endsWith('-' + n);
  }));
}
function staffOverwrites(guild) {
  return staffRoles(guild).map((role) => ({
    id: role.id,
    allow: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
    ],
  }));
}
function isStaff(member) {
  if (!member) return false;
  if (isAdmin(member)) return true;
  const cache = member.roles && member.roles.cache;
  if (!cache) return false;
  const roles = typeof cache.values === 'function' ? [...cache.values()] : [];
  return roles.some((r) => STAFF_ROLE_NAMES.includes(channels.normalizeName(r.name)));
}
function findHelpCategory(guild) {
  const cache = guild.channels.cache;
  const all = typeof cache.values === 'function' ? [...cache.values()] : [];
  if (config.ticketCategoryId) {
    const byId = cache.get(config.ticketCategoryId);
    if (byId) return byId;
  }
  const help = all.find((c) => c.type === ChannelType.GuildCategory &&
    channels.normalizeName(c.name) === 'help');
  if (help) return help;
  const support = ticketChannel(guild);
  if (support && support.parentId) {
    const parent = cache.get(support.parentId);
    if (parent) return parent;
  }
  if (support && support.parent) return support.parent;
  return all.find((c) => c.type === ChannelType.GuildCategory &&
    /ticket|help|ho-tro/.test(channels.normalizeName(c.name))) || null;
}
async function openTicket(interaction) {
  if (!isTicketChannel(interaction)) return rejectWrongChannel(interaction);
  const existing = Object.entries(db.data.tickets).find(
    ([, t]) => t.userId === interaction.user.id
  );
  if (existing) {
    return respond(interaction, {
      content: 'Bạn đang có ticket mở: <#' + existing[0] + '>',
      ephemeral: true,
    });
  }
  const guild = interaction.guild;
  let category = findHelpCategory(guild);
  if (!category) {
    category = await guild.channels.create({
      name: 'HELP',
      type: ChannelType.GuildCategory,
    });
  }
  const channel = await guild.channels.create({
    name: 'ticket-' + interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, ''),
    type: ChannelType.GuildText,
    parent: category.id,
    permissionOverwrites: [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: interaction.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
        ],
      },
      {
        id: guild.members.me.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ManageMessages,
        ],
      },
      ...staffOverwrites(guild),
    ],
  });
  db.data.tickets[channel.id] = { userId: interaction.user.id, openedAt: Date.now() };
  db.save();
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket_close')
      .setLabel('Đóng ticket')
      .setStyle(ButtonStyle.Danger)
  );
  await channel.send({
    content: '<@' + interaction.user.id + '>',
    embeds: [
      embed(
        'Ticket hỗ trợ',
        'Cảm ơn bạn đã liên hệ. Đội ngũ hỗ trợ sẽ phản hồi tại đây.\nNhấn nút bên dưới để đóng ticket khi xong việc.',
        0x57f287
      ),
    ],
    components: [row],
  });
  modLog(guild, 'Ticket mới: ' + channel.toString() + ' bởi <@' + interaction.user.id + '>');
  return respond(interaction, {
    content: 'Đã tạo ticket: ' + channel.toString(),
    ephemeral: true,
  });
}
async function closeTicket(interaction) {
  const info = db.data.tickets[interaction.channelId];
  if (!info) {
    return respond(interaction, { content: 'Đây không phải kênh ticket.', ephemeral: true });
  }
  if (interaction.user.id !== info.userId && !isStaff(interaction.member)) {
    return respond(interaction, {
      content: 'Chỉ người mở ticket hoặc Thừa tướng/Mưu sĩ mới đóng được ticket này.',
      ephemeral: true,
    });
  }
  delete db.data.tickets[interaction.channelId];
  db.save();
  modLog(
    interaction.guild,
    'Ticket ' + interaction.channel.name + ' đã đóng bởi ' + interaction.user.tag
  );
  await respond(interaction, 'Ticket sẽ đóng sau 5 giây. Cảm ơn bạn!');
  setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
}
function panel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket_open')
      .setLabel('Mở ticket hỗ trợ')
      .setStyle(ButtonStyle.Primary)
  );
  return {
    embeds: [
      embed(
        'Hỗ trợ & hợp tác',
        'Cần hỗ trợ, báo cáo sự cố hoặc muốn liên hệ hợp tác (partner), nhấn nút bên dưới để mở ticket riêng với đội ngũ quản trị.',
        0x5865f2
      ),
    ],
    components: [row],
  };
}
module.exports = {
  openTicket, closeTicket, panel,
  isTicketChannel, ticketChannel, guideText, rejectWrongChannel, staffRoles, findHelpCategory,
};
