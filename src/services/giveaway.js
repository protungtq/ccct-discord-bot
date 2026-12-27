'use strict';
// Giveaway (0.1.17): admin tạo bài đăng, thành viên bấm nút Tham gia
// (mỗi người 1 lần, mặc định chỉ Quân sĩ trở lên), hết giờ bot tự quay,
// tag người trúng trong kênh + DM riêng. Toàn bộ trạng thái lưu trong
// db.json nên Restart giữa chừng vẫn giữ danh sách và giờ kết thúc;
// ready.js gọi startGiveawayScheduler() để hẹn lại + quét mỗi 30 giây.
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const db = require('../database');
const config = require('../config');
const { embed, isAdmin } = require('../utils');
const { findRole } = require('./verify');

function store() {
  if (!db.data.giveaways || typeof db.data.giveaways !== 'object') db.data.giveaways = {};
  return db.data.giveaways;
}

// "30m" / "2h" / "1d" / "30 phút" / "2 giờ" / "1 ngày" -> mili giây.
// Tối thiểu 1 phút, tối đa 30 ngày. Sai định dạng trả null.
function parseDuration(text) {
  const m = String(text || '').trim().toLowerCase()
    .match(/^(\d+)\s*(m|phut|phút|h|gio|giờ|d|ngay|ngày)$/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2];
  const mult = (unit === 'm' || unit === 'phut' || unit === 'phút') ? 60000
    : (unit === 'h' || unit === 'gio' || unit === 'giờ') ? 3600000
    : 86400000;
  const ms = n * mult;
  if (ms < 60000 || ms > 30 * 86400000) return null;
  return ms;
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function roleList(member) {
  if (!member || !member.roles || !member.roles.cache) return [];
  const cache = member.roles.cache;
  if (typeof cache.values === 'function') return [...cache.values()];
  return [];
}

// Mặc định: Quân sĩ trở lên = có role Quân sĩ, hoặc role cao nhất
// (không tính @everyone) nằm từ bậc Quân sĩ trở lên, hoặc Admin/Mod.
// Nếu admin chỉ định role riêng khi tạo thì phải có đúng role đó.
function isEligible(member, ga) {
  if (!member || (member.user && member.user.bot)) return false;
  const roles = roleList(member);
  if (ga && ga.roleId) return roles.some((r) => r.id === ga.roleId);
  if (isAdmin(member)) return true;
  const verified = findRole(member.guild, config.verifiedRoleId, config.verifiedRoleName);
  if (!verified) return false;
  if (roles.some((r) => r.id === verified.id)) return true;
  if (typeof verified.position !== 'number') return false;
  return roles.some((r) => r.id !== (member.guild && member.guild.id) &&
    typeof r.position === 'number' && r.position >= verified.position);
}

function eligibilityText(ga) {
  return ga.roleId ? ('Chỉ role <@&' + ga.roleId + '>') : 'Quân sĩ trở lên';
}

function buildMessage(ga) {
  const ended = ga.status === 'ended';
  const lines = [
    '🎁 Phần thưởng: **' + ga.prize + '**',
    '🏆 Số người trúng: **' + ga.winnerCount + '**',
    '👥 Đang tham gia: **' + ga.entries.length + '** người',
    '🔐 Điều kiện: ' + eligibilityText(ga),
  ];
  if (ended) {
    lines.push(ga.winners && ga.winners.length
      ? '🎉 Người trúng: ' + ga.winners.map((id) => '<@' + id + '>').join(', ')
      : '😢 Đã kết thúc, không có ai tham gia.');
  } else {
    lines.push('⏰ Kết thúc: <t:' + Math.floor(ga.endsAt / 1000) + ':F> (<t:' + Math.floor(ga.endsAt / 1000) + ':R>)');
    lines.push('Bấm nút **Tham gia** bên dưới để ghi danh, mỗi người 1 lần nhé!');
  }
  const e = embed(ended ? '🎁 Giveaway đã kết thúc' : '🎁 GIVEAWAY', lines.join('\n'), ended ? 0x95a5a6 : 0xf59e0b)
    .setFooter({ text: 'Mã giveaway: ' + ga.id });
  const btn = new ButtonBuilder()
    .setCustomId('ga_join:' + ga.id)
    .setLabel(ended ? 'Đã kết thúc' : '🎉 Tham gia')
    .setStyle(ended ? ButtonStyle.Secondary : ButtonStyle.Success)
    .setDisabled(ended);
  return { embeds: [e], components: [new ActionRowBuilder().addComponents(btn)] };
}

function createGiveaway(fields) {
  const ga = {
    id: newId(),
    guildId: fields.guildId,
    channelId: fields.channelId,
    messageId: '',
    prize: fields.prize,
    winnerCount: fields.winnerCount,
    roleId: fields.roleId || '',
    roleName: fields.roleName || '',
    createdBy: fields.createdBy,
    createdAt: Date.now(),
    endsAt: fields.endsAt,
    entries: [],
    status: 'active',
    winners: [],
    endedAt: 0,
    rerolls: 0,
  };
  store()[ga.id] = ga;
  db.save();
  return ga;
}

// Trả {ok} hoặc {ok:false, reason}. Không tự lưu khi bị chặn.
function joinGiveaway(ga, member) {
  if (!ga) return { ok: false, reason: 'khong-ton-tai' };
  if (ga.status !== 'active' || Date.now() >= ga.endsAt) return { ok: false, reason: 'da-ket-thuc' };
  if (ga.entries.includes(member.id)) return { ok: false, reason: 'da-tham-gia' };
  if (!isEligible(member, ga)) return { ok: false, reason: 'thieu-role' };
  ga.entries.push(member.id);
  db.save();
  return { ok: true, count: ga.entries.length };
}

function pickWinners(entries, count, exclude) {
  let pool = [...entries];
  if (exclude && exclude.length) {
    const rest = pool.filter((id) => !exclude.includes(id));
    if (rest.length) pool = rest; // còn người chưa trúng thì quay lại không trùng người cũ
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

async function fetchChannel(client, ga) {
  const guild = client.guilds.cache.get(ga.guildId);
  if (!guild) return null;
  return guild.channels.cache.get(ga.channelId) ||
    await guild.channels.fetch(ga.channelId).catch(() => null);
}

async function refreshMessage(client, ga) {
  const ch = await fetchChannel(client, ga);
  if (!ch || !ga.messageId) return false;
  const msg = await ch.messages.fetch(ga.messageId).catch(() => null);
  if (!msg) return false;
  await msg.edit(buildMessage(ga)).catch(() => {});
  return true;
}

async function announceWinners(client, ga, reroll) {
  const ch = await fetchChannel(client, ga);
  const text = ga.winners.length
    ? '🎉 ' + (reroll ? 'Quay lại giveaway' : 'Giveaway kết thúc') + '! Chúc mừng ' +
      ga.winners.map((id) => '<@' + id + '>').join(', ') +
      ' đã trúng **' + ga.prize + '**! BQT sẽ liên hệ trao quà nhé.'
    : '😢 Giveaway **' + ga.prize + '** đã kết thúc nhưng không có ai tham gia.';
  if (ch) {
    await ch.send({ content: text, allowedMentions: { users: ga.winners } }).catch((e) =>
      console.warn('[giveaway] Không đăng được kết quả ' + ga.id + ': ' + e.message));
  }
  for (const id of ga.winners) {
    const user = await client.users.fetch(id).catch(() => null);
    if (user) {
      await user.send('🎉 Chúc mừng bạn đã trúng giveaway **' + ga.prize +
        '** ở server Chủ Công Cứu Thành VTC! BQT sẽ liên hệ trao quà, bạn cứ giữ tin nhắn này nhé.')
        .catch(() => {}); // DM khóa thì thôi, đã tag trong kênh
    }
  }
}

// Kết thúc (hết giờ hoặc admin bấm kết thúc sớm). Idempotent: đã ended
// thì không quay lại lần nữa.
async function endGiveaway(client, id) {
  const ga = store()[id];
  if (!ga || ga.status !== 'active') return null;
  ga.status = 'ended';
  ga.endedAt = Date.now();
  ga.winners = pickWinners(ga.entries, ga.winnerCount, []);
  db.save();
  console.log('[giveaway] Kết thúc ' + ga.id + ' "' + ga.prize + '": ' +
    ga.entries.length + ' người tham gia, trúng [' + ga.winners.join(', ') + ']');
  await refreshMessage(client, ga);
  await announceWinners(client, ga, false);
  return ga;
}

async function rerollGiveaway(client, id) {
  const ga = store()[id];
  if (!ga || ga.status !== 'ended' || !ga.entries.length) return null;
  ga.winners = pickWinners(ga.entries, ga.winnerCount, ga.winners);
  ga.rerolls = (ga.rerolls || 0) + 1;
  db.save();
  console.log('[giveaway] Quay lại ' + ga.id + ': trúng [' + ga.winners.join(', ') + ']');
  await refreshMessage(client, ga);
  await announceWinners(client, ga, true);
  return ga;
}

// Tìm giveaway theo mã; không truyền mã thì lấy cái mới nhất đúng trạng
// thái trong server (admin khỏi nhớ mã).
function findGiveaway(guildId, id, status) {
  const all = Object.values(store()).filter((g) => g.guildId === guildId);
  if (id) return all.find((g) => g.id === id.trim()) || null;
  const list = all.filter((g) => !status || g.status === status)
    .sort((a, b) => b.createdAt - a.createdAt);
  return list[0] || null;
}

const timers = new Map();
function scheduleGiveaway(client, ga) {
  if (timers.has(ga.id)) { clearTimeout(timers.get(ga.id)); timers.delete(ga.id); }
  if (ga.status !== 'active') return;
  const delay = ga.endsAt - Date.now();
  if (delay <= 0) { endGiveaway(client, ga.id).catch(() => {}); return; }
  // setTimeout tràn số nếu > ~24,8 ngày: hẹn tối đa 1 giờ rồi hẹn lại,
  // vòng quét 30 giây bên dưới là lưới an toàn cuối.
  timers.set(ga.id, setTimeout(() => scheduleGiveaway(client, ga), Math.min(delay, 3600000)));
}

function startGiveawayScheduler(client) {
  const active = Object.values(store()).filter((g) => g.status === 'active');
  for (const ga of active) scheduleGiveaway(client, ga);
  if (active.length) console.log('[giveaway] Đang theo dõi ' + active.length + ' giveaway chưa kết thúc');
  if (!client._giveawaySweepTimer) {
    client._giveawaySweepTimer = setInterval(() => {
      for (const ga of Object.values(store())) {
        if (ga.status === 'active' && Date.now() >= ga.endsAt) {
          endGiveaway(client, ga.id).catch((e) =>
            console.warn('[giveaway] Tự kết thúc ' + ga.id + ' lỗi: ' + e.message));
        }
      }
    }, 30 * 1000);
  }
}

module.exports = {
  parseDuration, isEligible, buildMessage, createGiveaway, joinGiveaway,
  pickWinners, refreshMessage, endGiveaway, rerollGiveaway, findGiveaway,
  scheduleGiveaway, startGiveawayScheduler,
};
