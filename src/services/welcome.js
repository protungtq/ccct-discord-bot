'use strict';
// Chào mừng riêng tư (0.1.12, bố chốt 26/12/2026):
// Chuỗi đảm bảo gửi được nội dung chào Tân binh, không làm phiền mem khác:
//   1) Nhắn riêng (DM) cho thành viên mới — chỉ người đó thấy.
//   2) DM bị khóa (mã 50007, rất thường gặp) -> tự tạo KÊNH RIÊNG
//      "chao-<tên>" chỉ thành viên mới + admin/Mưu sĩ + bot thấy,
//      gửi nguyên văn tin chào vào đó. Kênh tự xóa khi bấm ✅ lên
//      Quân sĩ, hoặc quét dọn khi quá 48 giờ lúc bot khởi động.
//   3) Cả hai đều hỏng (thiếu quyền Manage Channels...) -> ghi nhật ký
//      im lặng ở kênh riêng admin để BQT hỗ trợ tay.
// Tuyệt đối không đăng ở kênh chat chung, không ping/noti cả server.
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const config = require('../config');
const { findModChannel } = require('../utils');
const channels = require('../channels');

const WELCOME_TOPIC_PREFIX = 'dieuthuyen-welcome:';
const WELCOME_CHANNEL_TTL_MS = 48 * 60 * 60 * 1000;

function findChannelByName(guild, names) {
  return channels.findByNames(guild, names);
}

// 0.1.22: mention kênh LUÔN ghi dạng <#channelId> để bấm nhảy thẳng tới
// kênh (cả trong DM lẫn kênh riêng chao-). Không dùng channel.toString()
// phòng kênh chưa nạp đủ dữ liệu hiện "#unknown"; không tìm thấy kênh
// mới ghi tên chữ thường, tuyệt đối không "#unknown".
function channelMention(channel, fallbackName) {
  return channel && channel.id ? '<#' + channel.id + '>' : fallbackName;
}
function resolveWelcomeChannels(guild) {
  const noiQuy =
    channels.findById(guild, config.verifyChannelId) ||
    findChannelByName(guild, channels.VERIFY_NAMES);
  const hoiDap =
    channels.findById(guild, config.ticketChannelId) ||
    channels.findTicketChannel(guild) ||
    channels.findSupportChannel(guild);
  return { noiQuy, hoiDap };
}
function buildWelcomeText(member) {
  const { noiQuy, hoiDap } = resolveWelcomeChannels(member.guild);
  return (
    '🏯 Chào mừng ' + member.toString() + ' đến với Chủ Công Cứu Thành VTC!!\n' +
    'Bạn đang là **Tân binh** — ghé ' +
    channelMention(noiQuy, '#quy-tắc-kênh') +
    ' đọc luật và thả biểu tượng ✅ vào tin nhắn quy tắc để được phong **Quân sĩ**, mở toàn bộ kênh nhé.\n' +
    'Thắc mắc gì cứ qua ' +
    channelMention(hoiDap, '#báo-cáo-sự-cố') +
    ', đội Mưu sĩ trực hỗ trợ mỗi ngày. Chúc bạn cứu thành vui vẻ! 🔥'
  );
}
// Cache kênh có thể chưa nạp đủ lúc mem vừa vào (DM chào ghi chữ thường,
// không bấm được): thiếu kênh quy tắc/báo cáo thì fetch lại danh sách
// kênh của guild rồi mới soạn tin chào.
async function buildWelcomeTextFresh(member) {
  const guild = member.guild;
  let found = resolveWelcomeChannels(guild);
  if ((!found.noiQuy || !found.hoiDap) &&
      guild.channels && typeof guild.channels.fetch === 'function') {
    try { await guild.channels.fetch(); } catch (e) {
      console.warn('[welcome] Fetch danh sách kênh lỗi: ' + e.message);
    }
    found = resolveWelcomeChannels(guild);
  }
  if (!found.noiQuy || !found.hoiDap) {
    console.warn('[welcome] Chưa tìm thấy kênh ' +
      [!found.noiQuy && 'quy-tắc-kênh', !found.hoiDap && 'báo-cáo-sự-cố']
        .filter(Boolean).join(', ') + ' — tin chào ghi tên chữ thường');
  }
  return buildWelcomeText(member);
}

// Kênh riêng tư = @everyone bị cấm xem. Không xác minh được thì coi
// như công khai (an toàn hơn: thà không ghi còn hơn lộ ra chat chung).
function isPrivateChannel(channel, guild) {
  if (!channel || !guild) return false;
  try {
    const everyoneId = guild.roles && guild.roles.everyone && guild.roles.everyone.id;
    const overwrites = channel.permissionOverwrites && channel.permissionOverwrites.cache;
    if (!everyoneId || !overwrites || typeof overwrites.get !== 'function') return false;
    const ow = overwrites.get(everyoneId);
    if (!ow || !ow.deny) return false;
    return ow.deny.has(PermissionFlagsBits.ViewChannel);
  } catch (e) {
    return false;
  }
}

function findWelcomeLogChannel(guild) {
  if (config.welcomeLogChannelId) {
    const ch = guild.channels.cache.get(config.welcomeLogChannelId);
    if (ch && ch.isTextBased()) return ch;
  }
  return findModChannel(guild);
}

function staffOverwrites(guild) {
  const list = [];
  if (!guild.roles || !guild.roles.cache || typeof guild.roles.cache.find !== 'function') {
    return list;
  }
  for (const name of config.adminRoles) {
    const role = guild.roles.cache.find((r) => r.name === name);
    if (role) {
      list.push({
        id: role.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }
  }
  return list;
}

function welcomeChannelName(member) {
  const base = String((member.user && member.user.username) || member.id)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return 'chao-' + (base || member.id);
}

function findWelcomeChannel(guild, memberId) {
  const topic = WELCOME_TOPIC_PREFIX + memberId;
  return (
    guild.channels.cache.find(
      (c) => c.isTextBased && c.isTextBased() && c.topic === topic
    ) || null
  );
}

// Tạo (hoặc dùng lại) kênh riêng cho thành viên mới và gửi tin chào vào đó.
// Chỉ thành viên đó + admin/Mưu sĩ + bot thấy; @everyone bị cấm xem.
async function deliverWelcomeViaPrivateChannel(member, text) {
  const guild = member.guild;
  let channel = findWelcomeChannel(guild, member.id);
  if (!channel) {
    const noiQuy = findChannelByName(guild, channels.VERIFY_NAMES);
    const parentId =
      config.welcomeCategoryId || (noiQuy && noiQuy.parentId) || undefined;
    const overwrites = [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: member.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      },
      ...staffOverwrites(guild),
    ];
    const meId = guild.members && guild.members.me && guild.members.me.id;
    if (meId) {
      overwrites.push({
        id: meId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
        ],
      });
    }
    channel = await guild.channels.create({
      name: welcomeChannelName(member),
      type: ChannelType.GuildText,
      parent: parentId,
      topic: WELCOME_TOPIC_PREFIX + member.id,
      permissionOverwrites: overwrites,
      reason: 'Điêu Thuyền: kênh chào riêng cho thành viên mới (DM bị khóa)',
    });
  }
  await channel.send({
    content: text,
    allowedMentions: { users: [member.id] },
  });
  return channel;
}

// Xóa kênh chào riêng của 1 thành viên (khi đã lên Quân sĩ).
async function cleanupWelcomeChannel(guild, memberId) {
  try {
    const channel = findWelcomeChannel(guild, memberId);
    if (!channel) return false;
    await channel.delete('Điêu Thuyền: thành viên đã xác minh Quân sĩ');
    return true;
  } catch (e) {
    console.warn('[welcome] Không xóa được kênh chào của ' + memberId + ': ' + e.message);
    return false;
  }
}

// Quét dọn kênh chào quá hạn (thành viên không xác minh), gọi lúc bot sẵn sàng.
async function sweepStaleWelcomeChannels(guild, now) {
  let removed = 0;
  try {
    const cutoff = (now || Date.now()) - WELCOME_CHANNEL_TTL_MS;
    const stale = [];
    guild.channels.cache.forEach((c) => {
      if (
        c.topic &&
        c.topic.indexOf(WELCOME_TOPIC_PREFIX) === 0 &&
        c.createdTimestamp &&
        c.createdTimestamp < cutoff
      ) {
        stale.push(c);
      }
    });
    for (const c of stale) {
      try {
        await c.delete('Điêu Thuyền: kênh chào riêng quá 48 giờ');
        removed++;
      } catch (e) {
        console.warn('[welcome] Không dọn được kênh chào cũ ' + c.id + ': ' + e.message);
      }
    }
  } catch (e) {
    console.warn('[welcome] Quét kênh chào cũ lỗi: ' + e.message);
  }
  return removed;
}


// 0.1.26: mention trần <@id> khi client chưa cache user sẽ hiện
// "@người-dùng-không-xác-định". Fetch member/user trước, kèm tag chữ
// thường sau mention; fetch hỏng thì ghi tên + ID chữ thường, không mention.
async function formatUserRef(guild, id, fallbackName) {
  const sid = String(id || '');
  if (!sid) return fallbackName || 'thành viên';
  try {
    const m = guild && guild.members && guild.members.fetch
      ? await guild.members.fetch(sid) : null;
    if (m && m.user) return '<@' + sid + '> (' + (m.user.tag || m.user.username || sid) + ')';
  } catch (e) {}
  try {
    const u = guild && guild.client && guild.client.users && guild.client.users.fetch
      ? await guild.client.users.fetch(sid) : null;
    if (u) return '<@' + sid + '> (' + (u.tag || u.username || sid) + ')';
  } catch (e) {}
  return (fallbackName || 'thành viên') + ' (' + sid + ')';
}

// Trả về { dm, channel, logged } để test/log.
async function deliverWelcome(member) {
  const result = { dm: false, channel: null, logged: false };
  const text = await buildWelcomeTextFresh(member);
  try {
    await member.send({ content: text });
    result.dm = true;
  } catch (err) {
    console.warn(
      '[welcome] DM thất bại cho ' + member.id + ' mã ' + (err.code || '?') +
        ': ' + err.message + ' -> tạo kênh chào riêng'
    );
  }
  if (!result.dm) {
    try {
      result.channel = await deliverWelcomeViaPrivateChannel(member, text);
    } catch (err) {
      console.warn(
        '[welcome] Tạo kênh chào riêng thất bại mã ' + (err.code || '?') +
          ': ' + err.message +
          ' (kiểm tra quyền Manage Channels của bot)'
      );
      result.channel = null;
    }
  }
  try {
    const logChannel = findWelcomeLogChannel(member.guild);
    if (logChannel && isPrivateChannel(logChannel, member.guild)) {
      const how = result.dm
        ? ' — đã gửi tin chào qua DM riêng.'
        : result.channel
          ? ' — DM bị khóa, đã tạo kênh chào riêng ' + '<#' + result.channel.id + '>' + '.'
          : ' — DM bị khóa và tạo kênh riêng cũng hỏng, admin hỗ trợ tay giúp.';
      await logChannel.send({
        content: '👋 Thành viên mới: ' + await formatUserRef(member.guild, member.id, member.user && member.user.tag) + how,
        allowedMentions: { parse: [] },
      });
      result.logged = true;
    }
  } catch (err) {
    console.warn('[welcome] Ghi nhật ký thất bại mã ' + (err.code || '?') + ': ' + err.message);
    result.logged = false;
  }
  console.log(
    '[welcome] ' + (member.user.tag || member.id) +
      ' dm=' + result.dm +
      ' channel=' + (result.channel ? result.channel.id : '-') +
      ' logged=' + result.logged
  );
  return result;
}

module.exports = {
  buildWelcomeText,
  formatUserRef,
  buildWelcomeTextFresh,
  channelMention,
  resolveWelcomeChannels,
  isPrivateChannel,
  findWelcomeLogChannel,
  findWelcomeChannel,
  deliverWelcome,
  deliverWelcomeViaPrivateChannel,
  cleanupWelcomeChannel,
  sweepStaleWelcomeChannels,
  WELCOME_TOPIC_PREFIX,
};
