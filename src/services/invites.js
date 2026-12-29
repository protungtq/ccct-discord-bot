'use strict';
// Tracklog invite (0.1.17) cho sự kiện mời thành viên:
// - Đối chiếu số lượt dùng (uses) của từng link mời trước/sau khi có
//   thành viên mới vào để biết ai mời ai, kể cả link dùng 1 lần rồi
//   tự biến mất (mã có trong bản chụp cũ, không còn trong bản mới).
// - Chống farm join-leave-join: mỗi thành viên chỉ tính credit cho
//   NGƯỜI MỜI ĐẦU TIÊN, tối đa 1 điểm đang còn trong server. Rời
//   server thì trừ điểm đang còn, vào lại thì cộng lại cho người mời
//   đầu tiên (kể cả vào bằng link người khác) — không bao giờ thành 2.
// - Nhật ký chỉ ghi vào kênh admin riêng tư (#quản-trị riêng), kèm
//   allowedMentions rỗng: không noti chat chung, không ping ai.
// Cần: quyền Manage Guild (Quản lý máy chủ) để đọc danh sách invite
// + intent GuildInvites (đã có trong bộ intent đầy đủ ở index.js).
const db = require('../database');
const { findWelcomeLogChannel, isPrivateChannel, formatUserRef } = require('./welcome');
const levels = require('./levels');
// 0.1.26: đua top mời bạn, thưởng XP 1 lần ở mốc đang còn 5/10/20.
const INVITE_MILESTONES = [{count:5,xp:200},{count:10,xp:500},{count:20,xp:1000}];
function checkMilestones(inviterId){const rec=db.user(inviterId);rec.inviteMilestones=Array.isArray(rec.inviteMilestones)?rec.inviteMilestones:[];const awarded=[];for(const m of INVITE_MILESTONES){if((rec.invites||0)>=m.count&&!rec.inviteMilestones.includes(m.count)){rec.inviteMilestones.push(m.count);awarded.push(m);}}return awarded;}

function store() {
  if (!db.data.inviteLog || typeof db.data.inviteLog !== 'object') db.data.inviteLog = {};
  return db.data.inviteLog;
}

// Chụp trạng thái invite: code -> { uses, inviterId }
async function snapshotInvites(guild) {
  const invites = await guild.invites.fetch();
  const map = new Map();
  for (const inv of invites.values()) {
    map.set(inv.code, { uses: inv.uses || 0, inviterId: inv.inviter ? inv.inviter.id : '' });
  }
  return map;
}

// Tìm link vừa được dùng: uses tăng so với bản chụp cũ; nếu không có
// link nào tăng mà đúng 1 link biến mất thì đó là link dùng 1 lần.
function detectUsedInvite(cached, nowMap) {
  if (!cached) return null;
  for (const [code, cur] of nowMap) {
    const before = cached.get(code);
    if (before && cur.uses > before.uses) return { code, inviterId: cur.inviterId || before.inviterId };
    if (!before && cur.uses > 0) return { code, inviterId: cur.inviterId };
  }
  const gone = [...cached.entries()].filter(([code]) => !nowMap.has(code));
  if (gone.length === 1 && gone[0][1].inviterId) {
    return { code: gone[0][0], inviterId: gone[0][1].inviterId };
  }
  return null;
}

function logAdmin(guild, text) {
  try {
    const ch = findWelcomeLogChannel(guild);
    if (ch && isPrivateChannel(ch, guild)) {
      ch.send({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
      return true;
    }
  } catch (e) {}
  return false;
}

// Ghi credit khi thành viên vào. used = {code, inviterId} hoặc null.
// Trả {type:'new'|'rejoin'|'unknown', inviterId} để ghi log.
function creditJoin(member, used) {
  const log = store();
  const existing = log[member.id];
  if (existing) {
    existing.joins = (existing.joins || 1) + 1;
    existing.lastJoinedAt = Date.now();
    existing.leftAt = 0;
    if (!existing.counted && existing.inviterId) {
      const inviter = db.user(existing.inviterId);
      inviter.invites = (inviter.invites || 0) + 1;
      existing.counted = true;
    }
    db.user(member.id).invitedBy = existing.inviterId || '';
    db.save();
    return { type: 'rejoin', inviterId: existing.inviterId || '', milestones: existing.inviterId ? checkMilestones(existing.inviterId) : [] };
  }
  const inviterId = used && used.inviterId && used.inviterId !== member.id ? used.inviterId : '';
  log[member.id] = {
    inviterId,
    code: used ? used.code : '',
    firstJoinedAt: Date.now(),
    lastJoinedAt: Date.now(),
    joins: 1,
    leftAt: 0,
    counted: Boolean(inviterId),
  };
  if (inviterId) {
    const inviter = db.user(inviterId);
    inviter.invites = (inviter.invites || 0) + 1;
    db.user(member.id).invitedBy = inviterId;
  }
  db.save();
  const milestones = inviterId ? checkMilestones(inviterId) : [];
  if (milestones.length) db.save();
  return { type: inviterId ? 'new' : 'unknown', inviterId, milestones };
}

// Rời server: trừ điểm đang còn của người mời đầu tiên, giữ lịch sử
// để vào lại không tính thành người mới.
function handleLeave(member) {
  const entry = store()[member.id];
  if (!entry) {
    // Dữ liệu cũ trước 0.1.17: chỉ có invitedBy trong users
    const rec = db.data.users[member.id];
    if (rec && rec.invitedBy) {
      store()[member.id] = {
        inviterId: rec.invitedBy, code: '', firstJoinedAt: 0,
        lastJoinedAt: 0, joins: 1, leftAt: Date.now(), counted: false,
      };
      const inviter = db.data.users[rec.invitedBy];
      if (inviter && inviter.invites > 0) inviter.invites -= 1;
      db.save();
      return { inviterId: rec.invitedBy };
    }
    return null;
  }
  entry.leftAt = Date.now();
  if (entry.counted && entry.inviterId) {
    const inviter = db.data.users[entry.inviterId];
    if (inviter && inviter.invites > 0) inviter.invites -= 1;
    entry.counted = false;
  }
  db.save();
  return { inviterId: entry.inviterId || '' };
}

// Bảng xếp hạng sự kiện mời mem: đang còn trong server / tổng unique.
function leaderboard() {
  const byInviter = new Map();
  for (const [memberId, e] of Object.entries(store())) {
    if (!e.inviterId) continue;
    if (!byInviter.has(e.inviterId)) byInviter.set(e.inviterId, { inviterId: e.inviterId, active: 0, total: 0, members: [] });
    const row = byInviter.get(e.inviterId);
    row.total += 1;
    if (e.counted) row.active += 1;
    row.members.push({ memberId, counted: Boolean(e.counted), firstJoinedAt: e.firstJoinedAt || 0 });
  }
  return [...byInviter.values()].sort((a, b) => b.active - a.active || b.total - a.total);
}

function myInvites(userId) {
  const row = leaderboard().find((r) => r.inviterId === userId);
  return row || { inviterId: userId, active: 0, total: 0, members: [] };
}

module.exports = {
  snapshotInvites, detectUsedInvite, creditJoin, handleLeave,
  leaderboard, myInvites, logAdmin, formatUserRef, INVITE_MILESTONES, checkMilestones,
};
