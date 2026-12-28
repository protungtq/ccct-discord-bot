'use strict';
// /xoachat (0.1.19): xóa sạch tin nhắn của MỘT thành viên, admin-only.
// Luồng 2 bước: quét trước (chỉ đếm + gom ID, chưa xóa) -> admin bấm nút
// xác nhận mới xóa. Tin ghim mặc định GIỮ, tin hệ thống không đụng.
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits } = require('discord.js');
const { embed, respond, findModChannel } = require('../utils');

const BULK_MAX_AGE_MS = 14 * 24 * 3600 * 1000 - 60 * 1000; // bulkDelete chỉ nhận tin < 14 ngày
const OLD_DELETE_DELAY_MS = 400; // throttle xóa từng tin cũ, tránh rate limit
const JOB_TTL_MS = 5 * 60 * 1000; // nút xác nhận hết hạn sau 5 phút
const MAX_COLLECT = 10000; // trần an toàn số tin gom trong 1 lần chạy
const pending = new Map(); // jobId -> job
let jobSeq = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Tin được phép xóa: đúng tác giả, không phải tin hệ thống, giữ tin ghim
// (trừ khi admin tắt giughim). type 0 = Default, 19 = Reply.
function isDeletable(msg, targetId, keepPinned) {
  if (!msg || !msg.author || msg.author.id !== targetId) return false;
  if (msg.system) return false;
  if (msg.type !== 0 && msg.type !== 19) return false;
  if (keepPinned && msg.pinned) return false;
  return true;
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Tách tin xóa hàng loạt được (<14 ngày) và tin phải xóa từng cái.
function splitRecentOld(refs, now) {
  const recent = [];
  const old = [];
  for (const r of refs) (now - r.ts < BULK_MAX_AGE_MS ? recent : old).push(r);
  return { recent, old };
}

function summarize(job) {
  const lines = [...job.byChannel.values()]
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count)
    .map((c) => '• <#' + c.id + '>: **' + c.count + '** tin');
  return lines;
}

function botCanClean(channel, me) {
  if (!channel || typeof channel.isTextBased !== 'function' || !channel.isTextBased()) return false;
  if (!channel.messages || typeof channel.messages.fetch !== 'function') return false;
  const perms = me && channel.permissionsFor ? channel.permissionsFor(me) : null;
  if (!perms) return false;
  return perms.has(PermissionFlagsBits.ViewChannel) &&
    perms.has(PermissionFlagsBits.ReadMessageHistory) &&
    perms.has(PermissionFlagsBits.ManageMessages);
}

// Gom mọi kênh text/thread bot xem được, gồm thread đã lưu trữ của
// kênh text/forum (best-effort: lỗi quyền thì bỏ qua, không sập lệnh).
async function collectChannels(guild, onlyChannel) {
  if (onlyChannel) return [onlyChannel];
  const map = new Map();
  for (const ch of guild.channels.cache.values()) {
    if (ch.isTextBased && ch.isTextBased() && ch.messages) map.set(ch.id, ch);
  }
  for (const ch of [...guild.channels.cache.values()]) {
    if (!ch.threads) continue;
    for (const kind of ['fetchActive', 'fetchArchived']) {
      try {
        const res = await ch.threads[kind]();
        const threads = res && res.threads ? res.threads : res;
        if (threads && typeof threads.values === 'function') {
          for (const t of threads.values()) map.set(t.id, t);
        }
      } catch (e) { /* thiếu quyền đọc thread lưu trữ: bỏ qua */ }
    }
  }
  return [...map.values()];
}

// Quét lịch sử từng kênh (mới -> cũ), chỉ gom ID tin của target.
// Chưa xóa gì ở bước này.
async function scan(guild, targetId, opts) {
  const me = guild.members.me;
  const channels = await collectChannels(guild, opts.onlyChannel || null);
  const limit = Math.min(opts.limit || MAX_COLLECT, MAX_COLLECT);
  const job = {
    id: 'xc' + (++jobSeq) + Date.now().toString(36),
    guildId: guild.id,
    targetId,
    targetTag: opts.targetTag || targetId,
    requesterId: opts.requesterId,
    keepPinned: opts.keepPinned !== false,
    refs: [], // {id, channelId, ts}
    byChannel: new Map(), // channelId -> {id, count}
    skipped: [], // tên kênh bot thiếu quyền
    scannedChannels: 0,
    capped: false,
    createdAt: Date.now(),
  };
  for (const ch of channels) {
    if (job.refs.length >= limit) { job.capped = true; break; }
    if (!botCanClean(ch, me)) {
      if (opts.onlyChannel || (ch.isTextBased && ch.isTextBased())) {
        job.skipped.push('#' + (ch.name || ch.id));
      }
      continue;
    }
    job.scannedChannels++;
    let before;
    for (;;) {
      let batch;
      try {
        batch = await ch.messages.fetch({ limit: 100, before });
      } catch (e) {
        job.skipped.push('#' + (ch.name || ch.id) + ' (lỗi đọc: ' + ((e && e.message) || e) + ')');
        break;
      }
      if (!batch || batch.size === 0) break;
      const msgs = [...batch.values()];
      for (const m of msgs) {
        if (job.refs.length >= limit) { job.capped = true; break; }
        if (isDeletable(m, targetId, job.keepPinned)) {
          job.refs.push({ id: m.id, channelId: ch.id, ts: m.createdTimestamp });
          const row = job.byChannel.get(ch.id) || { id: ch.id, count: 0 };
          row.count++;
          job.byChannel.set(ch.id, row);
        }
      }
      if (job.capped || msgs.length < 100) break;
      before = msgs[msgs.length - 1].id;
    }
  }
  return job;
}

function confirmPayload(job) {
  const lines = summarize(job);
  const shown = lines.slice(0, 15);
  if (lines.length > 15) shown.push('• …và ' + (lines.length - 15) + ' kênh nữa');
  const desc =
    'Sẽ xóa **' + job.refs.length + '** tin của <@' + job.targetId + '> (' + job.targetTag + ')' +
    ' trong **' + lines.length + '** kênh' +
    (job.capped ? ' (đã chạm giới hạn ' + job.refs.length + ' tin/lần — chạy lại để xóa tiếp)' : '') + '.\n' +
    (shown.length ? shown.join('\n') + '\n' : '') +
    (job.skipped.length ? 'Bỏ qua ' + job.skipped.length + ' kênh bot thiếu quyền Quản lý tin nhắn/Đọc lịch sử.\n' : '') +
    (job.keepPinned ? 'Tin ghim được GIỮ lại. ' : 'Tin ghim cũng bị xóa. ') +
    'Tin hệ thống không đụng tới. Tin phát sinh sau lúc quét không nằm trong đợt này.\n' +
    '⚠️ **Không hoàn tác được.** Nút xác nhận hết hạn sau 5 phút.';
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('xoachat_confirm:' + job.id)
      .setLabel('Xóa ' + job.refs.length + ' tin').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('xoachat_cancel:' + job.id)
      .setLabel('Hủy').setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed('Xác nhận xóa sạch chat', desc, 0xed4245)], components: [row], ephemeral: true };
}

async function runDelete(interaction, job) {
  const guild = interaction.guild;
  const byChannel = new Map();
  for (const r of job.refs) {
    if (!byChannel.has(r.channelId)) byChannel.set(r.channelId, []);
    byChannel.get(r.channelId).push(r);
  }
  let deleted = 0;
  let failed = 0;
  const perChannel = [];
  let lastProgress = Date.now();

  for (const [channelId, refs] of byChannel) {
    const ch = guild.channels.cache.get(channelId);
    let okCount = 0;
    if (!ch) { failed += refs.length; continue; }
    const { recent, old } = splitRecentOld(refs, Date.now());
    // Tin mới: bulkDelete theo lô 100 (lô 1 tin thì xóa lẻ, API bulk cần >=2)
    for (const part of chunk(recent, 100)) {
      try {
        if (part.length === 1) {
          await ch.messages.delete(part[0].id);
          okCount += 1;
        } else {
          const res = await ch.bulkDelete(part.map((r) => r.id), true);
          okCount += res ? res.size : part.length;
        }
      } catch (e) {
        // Lô lỗi (vd tin vừa bị xóa tay): thử xóa lẻ từng tin trong lô
        for (const r of part) {
          try { await ch.messages.delete(r.id); okCount++; } catch (e2) { failed++; }
          await sleep(OLD_DELETE_DELAY_MS);
        }
      }
    }
    // Tin cũ >=14 ngày: xóa từng tin, throttle tránh rate limit
    for (const r of old) {
      try { await ch.messages.delete(r.id); okCount++; } catch (e) { failed++; }
      await sleep(OLD_DELETE_DELAY_MS);
      if (Date.now() - lastProgress > 10000) {
        lastProgress = Date.now();
        await respond(interaction, {
          content: 'Đang xóa… đã xong **' + (deleted + okCount) + '/' + job.refs.length + '** tin.',
          ephemeral: true,
        }).catch(() => {});
      }
    }
    deleted += okCount;
    perChannel.push('• <#' + channelId + '>: đã xóa **' + okCount + '/' + refs.length + '**');
  }

  const summary =
    'Đã xóa **' + deleted + '/' + job.refs.length + '** tin của <@' + job.targetId + '> (' + job.targetTag + ')' +
    (failed ? ', lỗi **' + failed + '** tin (đã bị xóa trước hoặc thiếu quyền)' : '') + '.' +
    (job.capped ? '\nĐợt này chạm giới hạn số tin — chạy /xoachat lại để xóa tiếp phần còn lại.' : '') +
    (perChannel.length ? '\n' + perChannel.slice(0, 20).join('\n') : '');
  await respond(interaction, {
    embeds: [embed('Xóa sạch chat — hoàn tất', summary, 0x57f287)],
    components: [],
    ephemeral: true,
  }).catch(async () => {
    // Token interaction hết hạn (xóa lâu >15 phút): báo qua DM cho admin
    try { await interaction.user.send('Điêu Thuyền: ' + summary); } catch (e) {}
  });
  // Nhật ký #mod-chat chỉ khi kênh đó thật sự riêng tư (@everyone không xem được)
  try {
    const mod = findModChannel(guild);
    const everyone = guild.roles && guild.roles.everyone;
    const pub = mod && everyone && mod.permissionsFor(everyone) &&
      mod.permissionsFor(everyone).has(PermissionFlagsBits.ViewChannel);
    if (mod && !pub) {
      await mod.send('🧹 <@' + job.requesterId + '> đã dùng /xoachat xóa ' + deleted + '/' + job.refs.length +
        ' tin của <@' + job.targetId + '> (' + job.targetTag + ')' + (failed ? ', lỗi ' + failed : '') + '.');
    }
  } catch (e) {}
  return { deleted, failed };
}

async function startScan(interaction, opts) {
  const job = await scan(interaction.guild, opts.target.id, {
    onlyChannel: opts.onlyChannel,
    limit: opts.limit,
    keepPinned: opts.keepPinned,
    requesterId: interaction.user.id,
    targetTag: opts.target.tag || opts.target.username,
  });
  if (!job.refs.length) {
    return respond(interaction, {
      content: 'Không tìm thấy tin nào của <@' + job.targetId + '> để xóa' +
        (job.skipped.length ? ' (bỏ qua ' + job.skipped.length + ' kênh bot thiếu quyền)' : '') +
        (job.keepPinned ? '. Tin ghim (nếu có) đang được giữ — tắt tùy chọn giughim nếu muốn xóa cả tin ghim.' : '.'),
      ephemeral: true,
    });
  }
  pending.set(job.id, job);
  setTimeout(() => pending.delete(job.id), JOB_TTL_MS).unref?.();
  return respond(interaction, confirmPayload(job));
}

// Nút xác nhận/hủy: chỉ đúng admin đã ra lệnh mới bấm được.
async function handleButton(interaction) {
  const [action, jobId] = interaction.customId.split(':');
  const job = pending.get(jobId);
  if (!job) {
    return respond(interaction, { content: 'Đợt xóa này đã hết hạn hoặc đã xử lý rồi. Chạy /xoachat lại nhé.', ephemeral: true });
  }
  if (interaction.user.id !== job.requesterId) {
    return respond(interaction, { content: 'Chỉ admin đã ra lệnh /xoachat mới xác nhận được đợt xóa này.', ephemeral: true });
  }
  pending.delete(jobId);
  if (action === 'xoachat_cancel') {
    return respond(interaction, { content: 'Đã hủy, chưa xóa tin nào.', components: [], ephemeral: true });
  }
  await respond(interaction, {
    content: 'Đang xóa **' + job.refs.length + '** tin của <@' + job.targetId + '>… tin cũ hơn 14 ngày phải xóa từng tin nên có thể lâu.',
    components: [],
    ephemeral: true,
  });
  return runDelete(interaction, job);
}

module.exports = {
  isDeletable, chunk, splitRecentOld, botCanClean, scan, startScan, handleButton,
  BULK_MAX_AGE_MS, MAX_COLLECT, _pending: pending,
};
