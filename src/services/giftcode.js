'use strict';
const db = require('../database');
const { embed, respond } = require('../utils');

// Khóa role theo chiến dịch: { campaign: [{ id, name }] }.
// Chiến dịch không có khóa = mở cho mọi người (giữ nguyên hành vi cũ).
function gates() {
  if (!db.data.giftcodeRoles) db.data.giftcodeRoles = {};
  return db.data.giftcodeRoles;
}

function gateRoles(campaign) {
  return gates()[campaign || 'OB'] || [];
}

// Đặt lại toàn bộ khóa của chiến dịch thành đúng các role cho trước.
function setGate(campaign, roles) {
  campaign = campaign || 'OB';
  gates()[campaign] = roles.map((r) => ({ id: String(r.id), name: String(r.name) }));
  db.save();
  return gates()[campaign];
}

function clearGate(campaign) {
  campaign = campaign || 'OB';
  delete gates()[campaign];
  db.save();
}

// Code chung (0.1.18): 1 mã dùng chung cho cả chiến dịch, giới hạn 0 = vô hạn.
// { campaign: { code, expiresAt, limit, active, createdAt, createdBy, recipients:{userId:at} } }
function commons() {
  if (!db.data.giftcodeCommon || typeof db.data.giftcodeCommon !== 'object') db.data.giftcodeCommon = {};
  return db.data.giftcodeCommon;
}
function getCommon(campaign) { return commons()[campaign || 'OB'] || null; }
function parseHan(text) {
  const m = String(text || '').trim().toLowerCase().match(/^(\d+)\s*(m|phut|phút|h|gio|giờ|d|ngay|ngày)$/);
  if (!m) return null;
  const mult = ['m','phut','phút'].includes(m[2]) ? 60000 : ['h','gio','giờ'].includes(m[2]) ? 3600000 : 86400000;
  const ms = Number(m[1]) * mult;
  return ms >= 60000 && ms <= 365 * 86400000 ? ms : null;
}
function commonInfo(campaign) {
  const c = getCommon(campaign);
  if (!c) return null;
  const claimed = Object.keys(c.recipients || {}).length;
  return { ...c, campaign: campaign || 'OB', claimed,
    remaining: c.limit > 0 ? Math.max(0, c.limit - claimed) : Infinity,
    expired: Boolean(c.expiresAt && Date.now() >= c.expiresAt) };
}
// Tạo/cập nhật code chung. Chiến dịch đã có kho mã riêng thì chặn (không lẫn 2 kiểu).
// Tạo lại trên chiến dịch code chung = gia hạn/đổi mã/giới hạn, giữ nguyên người đã nhận.
function createCommon({ code, campaign, hanMs, limit, role, createdBy }) {
  campaign = campaign || 'OB';
  code = String(code || '').trim();
  if (!code) return { ok: false, reason: 'thieu-ma' };
  if (db.data.giftcodes.some((g) => g.campaign === campaign)) return { ok: false, reason: 'co-kho-rieng' };
  const old = getCommon(campaign);
  const entry = {
    code,
    expiresAt: hanMs ? Date.now() + hanMs : 0,
    limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0,
    active: true,
    createdAt: old ? old.createdAt : Date.now(),
    createdBy: createdBy || (old ? old.createdBy : ''),
    recipients: old ? (old.recipients || {}) : {},
  };
  commons()[campaign] = entry;
  if (role) gates()[campaign] = [{ id: String(role.id), name: String(role.name) }];
  db.save();
  return { ok: true, info: commonInfo(campaign), updated: Boolean(old) };
}
function disableCommon(campaign) {
  const c = getCommon(campaign);
  if (!c) return null;
  c.active = false; db.save(); return commonInfo(campaign);
}
// Gửi mã qua DM riêng; khóa DM thì hiện ephemeral để không mất lượt.
async function deliver(interaction, code, campaign, already) {
  const title = already ? 'Giftcode bạn đã nhận' : 'Giftcode của bạn';
  try {
    await interaction.user.send({ embeds: [embed(title, 'Mã: **' + code + '** (chiến dịch ' + campaign + ')\nGiữ kín mã này nhé!', 0x57f287)] });
    return respond(interaction, { content: 'Đã gửi giftcode qua tin nhắn riêng (DM) cho bạn rồi nhé!', ephemeral: true });
  } catch (e) {
    return respond(interaction, { embeds: [embed(title, 'Mã: **' + code + '** (chiến dịch ' + campaign + ')\nDM của bạn đang khóa nên bot hiện riêng tại đây. Giữ kín mã này nhé!', 0x57f287)], ephemeral: true });
  }
}

function addCodes(codes, campaign) {
  if (getCommon(campaign)) return -1; // đã là chiến dịch code chung, không nạp kho riêng lẫn vào
  let added = 0;
  for (const raw of codes) {
    const code = String(raw).trim();
    if (!code) continue;
    if (db.data.giftcodes.some((g) => g.code === code)) continue;
    db.data.giftcodes.push({ code, campaign: campaign || 'OB', claimedBy: '', claimedAt: 0 });
    added++;
  }
  if (added) db.save();
  return added;
}

function remaining(campaign) {
  const info = campaign ? commonInfo(campaign) : null;
  if (info) return info.remaining;
  return db.data.giftcodes.filter(
    (g) => (!campaign || g.campaign === campaign) && !g.claimedBy
  ).length;
}

// Trả về { ok:true, code } hoặc { ok:false, reason }.
// reason: 'da-nhan' | 'thieu-role' | 'het-code'.
// memberRoleIds: mảng role ID của người nhận (lấy từ interaction.member).
// Không truyền memberRoleIds = bỏ qua kiểm tra khóa (dùng cho test/back-compat).
function claim(userId, campaign, memberRoleIds) {
  campaign = campaign || 'OB';
  const claims = db.data.claims[userId] || (db.data.claims[userId] = {});
  if (claims[campaign]) return { ok: false, reason: 'da-nhan', code: claims[campaign] };
  const gate = gateRoles(campaign);
  if (gate.length && Array.isArray(memberRoleIds)) {
    const hasRole = gate.some((r) => memberRoleIds.includes(r.id));
    if (!hasRole) return { ok: false, reason: 'thieu-role', roles: gate };
  }
  const common = getCommon(campaign);
  if (common) {
    if (!common.active) return { ok: false, reason: 'chung-tat' };
    if (common.expiresAt && Date.now() >= common.expiresAt) return { ok: false, reason: 'chung-het-han' };
    if (!common.recipients) common.recipients = {};
    if (common.limit > 0 && Object.keys(common.recipients).length >= common.limit)
      return { ok: false, reason: 'chung-het-luot' };
    common.recipients[userId] = Date.now();
    claims[campaign] = common.code;
    db.save();
    return { ok: true, code: common.code, common: true };
  }
  const slot = db.data.giftcodes.find((g) => g.campaign === campaign && !g.claimedBy);
  if (!slot) return { ok: false, reason: 'het-code' };
  slot.claimedBy = userId;
  slot.claimedAt = Date.now();
  claims[campaign] = slot.code;
  db.save();
  return { ok: true, code: slot.code };
}

module.exports = { addCodes, remaining, claim, gateRoles, setGate, clearGate, getCommon, commonInfo, createCommon, disableCommon, parseHan, deliver };
