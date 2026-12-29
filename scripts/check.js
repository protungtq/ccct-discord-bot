'use strict';
// Smoke test: nạp tất cả module, chạy thử logic giftcode + utils (không cần token)
const fs = require('fs');
const os = require('os');
const path = require('path');

let pass = 0;
function ok(name) {
  pass++;
  console.log('  OK - ' + name);
}

// 1) Nạp commands + events
const cmdDir = path.join(__dirname, '..', 'src', 'commands');
const commands = fs.readdirSync(cmdDir).filter((f) => f.endsWith('.js'));
for (const f of commands) {
  const cmd = require(path.join(cmdDir, f));
  if (!cmd.data || typeof cmd.execute !== 'function') throw new Error('Command lỗi: ' + f);
  ok('command ' + cmd.data.name);
}
const evDir = path.join(__dirname, '..', 'src', 'events');
for (const f of fs.readdirSync(evDir).filter((x) => x.endsWith('.js'))) {
  const ev = require(path.join(evDir, f));
  if (!ev.name || typeof ev.execute !== 'function') throw new Error('Event lỗi: ' + f);
  ok('event ' + f);
}

// 2) Utils
const utils = require('../src/utils');
if (!/^\d{4}-\d{2}-\d{2}$/.test(utils.todayVN())) throw new Error('todayVN sai định dạng');
if (utils.levelFromXp(0) !== 0 || utils.levelFromXp(100) !== 1 || utils.levelFromXp(400) !== 2)
  throw new Error('levelFromXp sai');
ok('utils (todayVN, levelFromXp)');

// 3) Database + giftcode trên file tạm
const db = require('../src/database');
const tmp = path.join(os.tmpdir(), 'ccct-bot-check-' + Date.now() + '.json');
db.file = tmp;
db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {} };
db.save();
const gc = require('../src/services/giftcode');
if (gc.addCodes(['CODE1', 'CODE2', 'CODE1'], 'OB') !== 2) throw new Error('addCodes sai');
if (gc.remaining('OB') !== 2) throw new Error('remaining sai');
const c1 = gc.claim('userA', 'OB');
if (!c1.ok) throw new Error('claim lần 1 thất bại');
const c2 = gc.claim('userA', 'OB');
if (c2.ok || c2.reason !== 'da-nhan') throw new Error('claim trùng không bị chặn');
const c3 = gc.claim('userB', 'OB');
if (!c3.ok || c3.code === c1.code) throw new Error('2 người nhận trùng mã');
const c4 = gc.claim('userC', 'OB');
if (c4.ok || c4.reason !== 'het-code') throw new Error('hết code không báo đúng');
ok('giftcode service (nạp/nhận/chặn trùng/hết kho)');
// 4) Khóa role giftcode: chưa có role thì bị chặn, có role thì nhận được, mở khóa thì lại mở
gc.addCodes(['G1', 'G2', 'G3'], 'VIP');
gc.setGate('VIP', [{ id: 'role-tuong-quan', name: 'Tướng quân' }]);
const g1 = gc.claim('userX', 'VIP', ['role-quan-si']);
if (g1.ok || g1.reason !== 'thieu-role') throw new Error('khóa role không chặn người lạ');
const g2 = gc.claim('userX', 'VIP', ['role-tuong-quan']);
if (!g2.ok) throw new Error('người có role không nhận được code');
const g3 = gc.claim('userY', 'VIP');
if (!g3.ok) throw new Error('claim không truyền roles phải giữ hành vi cũ (mở)');
gc.clearGate('VIP');
const g4 = gc.claim('userZ', 'VIP', ['role-quan-si']);
if (!g4.ok) throw new Error('mở khóa xong phải nhận được');
ok('giftcode khóa role (chặn/thông/mở khóa)');
fs.unlinkSync(tmp);
// 5) Backup theo ngày: lưu vào thư mục tạm, backup phải tạo được bản copy đúng ngày
const tmpDir = path.join(os.tmpdir(), 'ccct-bot-check-' + Date.now());
db.file = path.join(tmpDir, 'db.json');
db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {} };
db.save();
const backupPath = db.backup();
const expectBackup = path.join(tmpDir, 'backups', 'db-' + utils.todayVN() + '.json');
if (backupPath !== expectBackup || !fs.existsSync(expectBackup)) throw new Error('backup không tạo đúng file ngày');
if (fs.readFileSync(expectBackup, 'utf8') !== fs.readFileSync(db.file, 'utf8')) throw new Error('backup lệch nội dung');
// Giữ tối đa 14 bản: tạo thêm 15 bản cũ rồi backup lại, bản cũ nhất phải bị xóa
for (let i = 1; i <= 15; i++) {
  fs.writeFileSync(path.join(tmpDir, 'backups', 'db-2025-01-' + String(i).padStart(2, '0') + '.json'), '{}');
}
db.backup();
const kept = fs.readdirSync(path.join(tmpDir, 'backups')).filter((f) => f.startsWith('db-'));
if (kept.length > 14 || fs.existsSync(path.join(tmpDir, 'backups', 'db-2025-01-01.json')))
  throw new Error('backup không dọn bản cũ');
fs.rmSync(tmpDir, { recursive: true, force: true });
ok('backup theo ngày (tạo bản copy + dọn bản cũ quá 14)');
// 6) Sao lưu tự động: chỉ gửi đúng giờ 23h và khi hôm nay chưa gửi
const ab = require('../src/services/autobackup');
const today = utils.todayVN();
if (!ab.shouldAutoBackup(today, 23, '')) throw new Error('23h chưa gửi phải cho gửi');
if (ab.shouldAutoBackup(today, 23, today)) throw new Error('23h đã gửi rồi phải chặn');
if (ab.shouldAutoBackup(today, 22, '')) throw new Error('22h không được gửi');
if (ab.shouldAutoBackup(today, 10, '')) throw new Error('10h sáng không được gửi');
ok('sao lưu tự động (đúng giờ + chống gửi trùng)');


// 7) Cổng xác minh gom bot: ✅ ở noi-quy mới phong Quân sĩ, gỡ Tân binh
(async () => {
  const verify = require('../src/services/verify');
  const roles = new Map([
    ['r-new', { id: 'r-new', name: 'Tân binh' }],
    ['r-ver', { id: 'r-ver', name: 'Quân sĩ' }],
  ]);
  const guild = { roles: { cache: Object.assign(roles, { find: (fn) => [...roles.values()].find(fn) }) } };
  const held = new Set();
  const member = {
    id: 'u1', guild, user: { bot: false },
    roles: {
      cache: { has: (id) => held.has(id) },
      add: async (r) => held.add(r.id),
      remove: async (r) => held.delete(r.id),
    },
  };
  if (!verify.isVerifyReaction({ emoji: { name: '✅' } }, { id: 'c1', name: 'noi-quy' }))
    throw new Error('✅ ở noi-quy phải là reaction xác minh');
  if (verify.isVerifyReaction({ emoji: { name: '✅' } }, { id: 'c2', name: 'chem-gio' }))
    throw new Error('✅ ở chem-gio không được phong role');
  if (verify.isVerifyReaction({ emoji: { name: '❤️' } }, { id: 'c1', name: 'noi-quy' }))
    throw new Error('emoji khác không được phong role');
  if (!(await verify.assignNewbieRole(member)) || !held.has('r-new'))
    throw new Error('autorole Tân binh sai');
  if (!(await verify.applyVerify(member)) || !held.has('r-ver') || held.has('r-new'))
    throw new Error('phong Quân sĩ/gỡ Tân binh sai');
  if (await verify.applyVerify(member)) throw new Error('đã Quân sĩ thì không phong lại');
  // 0.1.13: kênh có dấu/tiền tố emoji + tick ☑️/✔️ vẫn phải nhận
  if (!verify.isVerifyReaction({ emoji: { name: '☑️' } }, { id: 'c3', name: '📜-nội-quy' }))
    throw new Error('☑️ ở 📜-nội-quy phải là reaction xác minh');
  if (!verify.isVerifyReaction({ emoji: { name: '✔️' } }, { id: 'c4', name: 'noi-quy-ccct' }))
    throw new Error('✔️ ở noi-quy-ccct phải là reaction xác minh');
  if (verify.normalizeName('📜 Nội Quy') !== 'noi-quy') throw new Error('normalizeName sai');
  ok('cổng xác minh (Tân binh -> tick noi-quy/nội-quy -> Quân sĩ)');

  // 8) Chào mừng riêng tư 0.1.12: DM riêng -> DM khóa thì kênh riêng -> nhật ký admin
  const welcome = require('../src/services/welcome');
  const { PermissionFlagsBits } = require('discord.js');
  function fakeChannel(name, isPrivate, extra) {
    const sent = [];
    return Object.assign({
      id: 'ch-' + name, name, sent, topic: null, parentId: 'cat-1',
      createdTimestamp: Date.now(),
      isTextBased: () => true,
      toString: () => '#' + name,
      send: async (msg) => { sent.push(msg); },
      delete: async () => { sent.push('__deleted__'); },
      permissionOverwrites: { cache: { get: (id) => id === 'everyone'
        ? { deny: { has: (flag) => isPrivate && flag === PermissionFlagsBits.ViewChannel } }
        : undefined } },
    }, extra || {});
  }
  function fakeGuild(logPrivate, createOk) {
    const channels = [fakeChannel('noi-quy', false), fakeChannel('hoi-dap', false),
      fakeChannel('chem-gio', false), fakeChannel('mod-chat', logPrivate)];
    const cache = {
      find: (fn) => channels.filter(fn)[0],
      get: (id) => channels.filter((c) => c.id === id)[0],
      forEach: (fn) => channels.forEach(fn),
    };
    const guild = {
      id: 'guild1',
      channels: { cache, create: async (opts) => {
        if (!createOk) { const e = new Error('Missing Permissions'); e.code = 50013; throw e; }
        const ch = fakeChannel(opts.name, true, { topic: opts.topic, _opts: opts });
        channels.push(ch); return ch;
      } },
      roles: { everyone: { id: 'everyone' },
        cache: { find: (fn) => [{ id: 'r-staff', name: 'Mưu sĩ' }].filter(fn)[0] } },
      members: { me: { id: 'bot1' } },
      _channels: channels,
    };
    return guild;
  }
  function fakeMember(guild, dmOk, dmBox) {
    return { id: 'u9', guild, toString: () => '<@u9>',
      user: { username: 'tunglv', tag: 'tunglv#1',
        displayAvatarURL: () => 'https://example.com/a.png' },
      send: async (msg) => { if (!dmOk) { const e = new Error('DM closed'); e.code = 50007; throw e; } dmBox.push(msg); } };
  }
  // Nội dung nguyên văn bố chốt + mention kênh thật
  let g = fakeGuild(true, true); const dmBox = [];
  const text = welcome.buildWelcomeText(fakeMember(g, true, []));
  if (!text.includes('🏯 Chào mừng <@u9> đến với Chủ Công Cứu Thành VTC!!') ||
      !text.includes('Bạn đang là **Tân binh**') || !text.includes('<#ch-noi-quy>') ||
      !text.includes('thả biểu tượng ✅ vào tin nhắn quy tắc để được phong **Quân sĩ**') ||
      !text.includes('<#ch-hoi-dap>') || text.includes('#unknown') || !text.includes('đội Mưu sĩ trực hỗ trợ mỗi ngày'))
    throw new Error('nội dung chào lệch bản bố chốt: ' + text);
  // DM mở: DM nhận tin, không tạo kênh, mod-chat ghi im lặng, chem-gio trống
  let r = await welcome.deliverWelcome(fakeMember(g, true, dmBox));
  if (!r.dm || r.channel || !r.logged || dmBox.length !== 1) throw new Error('DM chào mừng sai');
  if (g._channels.find((c) => c.name === 'chem-gio').sent.length !== 0)
    throw new Error('không được đăng chào ở chat chung');
  const modChat = g._channels.find((c) => c.name === 'mod-chat');
  if (modChat.sent.length !== 1 || JSON.stringify(modChat.sent[0].allowedMentions) !== '{"parse":[]}')
    throw new Error('nhật ký admin phải im lặng, không ping');
  // DM khóa: tự tạo kênh riêng chao-tunglv, @everyone cấm xem, member được xem, tin chào vào đó
  g = fakeGuild(true, true);
  r = await welcome.deliverWelcome(fakeMember(g, false, []));
  if (r.dm || !r.channel || !r.logged) throw new Error('DM khóa phải tạo kênh chào riêng');
  const priv = r.channel;
  if (priv.name !== 'chao-tunglv' || priv.topic !== 'dieuthuyen-welcome:u9')
    throw new Error('kênh chào riêng sai tên/topic');
  const ow = priv._opts.permissionOverwrites;
  const everyoneOw = ow.find((o) => o.id === 'guild1');
  const memberOw = ow.find((o) => o.id === 'u9');
  if (!everyoneOw || !everyoneOw.deny.includes(PermissionFlagsBits.ViewChannel))
    throw new Error('kênh chào riêng phải cấm @everyone xem');
  if (!memberOw || !memberOw.allow.includes(PermissionFlagsBits.ViewChannel))
    throw new Error('thành viên mới phải xem được kênh chào riêng');
  if (priv.sent.length !== 1 || !priv.sent[0].content.includes('Chủ Công Cứu Thành VTC'))
    throw new Error('tin chào phải vào kênh riêng');
  if (g._channels.find((c) => c.name === 'chem-gio').sent.length !== 0)
    throw new Error('DM khóa không được đăng bù chat chung');
  // Lên Quân sĩ -> dọn kênh chào riêng
  if (!(await welcome.cleanupWelcomeChannel(g, 'u9')) ||
      !priv.sent.includes('__deleted__'))
    throw new Error('cleanup kênh chào sau xác minh sai');
  // DM khóa + tạo kênh cũng hỏng: chỉ nhật ký admin, không chat chung
  g = fakeGuild(true, false);
  r = await welcome.deliverWelcome(fakeMember(g, false, []));
  if (r.dm || r.channel || !r.logged) throw new Error('hỏng cả hai phải ghi nhật ký admin');
  if (g._channels.find((c) => c.name === 'chem-gio').sent.length !== 0)
    throw new Error('hỏng cả hai không được đăng chat chung');
  // Kênh nhật ký không riêng tư: bỏ qua, DM vẫn gửi
  g = fakeGuild(false, true);
  r = await welcome.deliverWelcome(fakeMember(g, true, []));
  if (!r.dm || r.logged) throw new Error('kênh công khai không được ghi nhật ký chào');
  // 0.1.22: tên kênh có emoji/dấu -> mention <#id> bấm được; cache thiếu
  // kênh thì fetch lại; không tìm thấy ghi tên chữ thường, không #unknown.
  const gEmoji = fakeGuild(true, true);
  gEmoji._channels[0].name = '📜-quy-tắc-kênh'; gEmoji._channels[0].id = '111';
  gEmoji._channels[1].name = '🙋báo-cáo-sự-cố'; gEmoji._channels[1].id = '222';
  const tEmoji = welcome.buildWelcomeText(fakeMember(gEmoji, true, []));
  if (!tEmoji.includes('<#111>') || !tEmoji.includes('<#222>') || tEmoji.includes('#unknown'))
    throw new Error('mention kênh emoji/dấu phải là <#id>: ' + tEmoji);
  const gFetch = fakeGuild(true, true);
  const heldChans = gFetch._channels.splice(0, 2);
  heldChans[0].name = 'quy-tắc-kênh'; heldChans[0].id = '333';
  heldChans[1].name = 'báo-cáo-sự-cố'; heldChans[1].id = '444';
  gFetch.channels.fetch = async () => { gFetch._channels.unshift(...heldChans); };
  const tFetch = await welcome.buildWelcomeTextFresh(fakeMember(gFetch, true, []));
  if (!tFetch.includes('<#333>') || !tFetch.includes('<#444>'))
    throw new Error('cache thiếu kênh phải fetch lại rồi mention <#id>: ' + tFetch);
  const gNone = fakeGuild(true, true); gNone._channels.splice(0, 2);
  const tNone = await welcome.buildWelcomeTextFresh(fakeMember(gNone, true, []));
  if (!tNone.includes('#quy-tắc-kênh') || !tNone.includes('#báo-cáo-sự-cố') || tNone.includes('#unknown'))
    throw new Error('không tìm thấy kênh phải ghi tên chữ thường: ' + tNone);
  if (!priv.sent[0].content.includes('<#ch-noi-quy>'))
    throw new Error('kênh riêng chao- cũng phải mention <#id>');
  ok('chào mừng riêng tư 0.1.22 (mention <#id> bấm được DM + chao-, fetch cache, không #unknown)');
  // 8b) Mapping kênh 0.1.20: quy-tắc-kênh/quản-trị/báo-cáo-sự-cố/sự kiện/tin-mới
  const channels = require('../src/channels');
  if (!verify.isVerifyReaction({ emoji: { name: '✅' } }, { id: 'c5', name: '📜-quy-tắc-kênh' }))
    throw new Error('✅ ở quy-tắc-kênh phải phong Quân sĩ');
  if (!verify.isVerifyReaction({ emoji: { name: '✅' } }, { id: 'c6', name: 'quy-tac-kenh' }))
    throw new Error('✅ ở quy-tac-kenh không dấu phải phong Quân sĩ');
  if (verify.isVerifyReaction({ emoji: { name: '✅' } }, { id: 'c7', name: 'chào-đón' }))
    throw new Error('✅ ở chào-đón không được phong role');
  const mk = (id, name, extra) => Object.assign({ id, name, isTextBased: () => true, toString: () => '#' + name }, extra || {});
  const chans = [mk('1','quy-tắc-kênh'), mk('2','quản-trị'), mk('3','báo-cáo-sự-cố'),
    mk('4','tin-mới'), mk('5','giveaway-su-kien'), mk('6','đại-sảnh-giao-lưu')];
  const gmap = { channels: { cache: Object.assign(new Map(chans.map(c=>[c.id,c])),
    { find: (fn) => chans.find(fn) }) } };
  if (channels.findModChannelByName(gmap).name !== 'quản-trị') throw new Error('mod channel phải là quản-trị');
  if (channels.findSupportChannel(gmap).name !== 'báo-cáo-sự-cố') throw new Error('support phải là báo-cáo-sự-cố');
  if (channels.findNewsChannel(gmap).name !== 'tin-mới') throw new Error('news phải là tin-mới');
  if (!channels.findEventChannel(gmap)) throw new Error('event channel phải tìm thấy');
  if (channels.normalizeName('📜 Quy Tắc Kênh') !== 'quy-tac-kenh') throw new Error('normalize quy-tac sai');
  ok('mapping kênh 0.1.20 (quy-tắc-kênh/quản-trị/báo-cáo-sự-cố/tin-mới/sự kiện)');
  // 9) Ack interaction 0.1.15: deferReply ngay đầu, respond -> editReply/followUp,
  // không double-ack, 10062 thì bỏ qua không reply chồng (lỗi /diemdanh 27/12)
  const interactionCreate = require('../src/events/interactionCreate');
  function fakeInteraction(opts) {
    const calls = [];
    const it = Object.assign({
      commandName: 'diemdanh', customId: undefined, deferred: false, replied: false,
      ephemeral: false, calls,
      user: { id: 'u-diemdanh', username: 'tungtq', toString: () => '<@u-diemdanh>' },
      member: null,
      isChatInputCommand: () => !opts.button,
      isButton: () => Boolean(opts.button),
      deferReply: async (o) => {
        calls.push(['deferReply', o || {}]);
        if (opts.deferCode) { const e = new Error('Unknown interaction'); e.code = opts.deferCode; throw e; }
        if (it.deferred || it.replied) throw new Error('double ack defer');
        it.deferred = true; it.ephemeral = Boolean(o && (o.ephemeral || (o.flags & 64)));
      },
      reply: async (p) => {
        calls.push(['reply', p]);
        if (it.deferred || it.replied) throw new Error('double ack reply');
        it.replied = true; it.ephemeral = Boolean(p && (p.ephemeral || (p.flags & 64))); return p;
      },
      editReply: async (p) => {
        calls.push(['editReply', p]);
        if (!it.deferred) throw new Error('editReply khi chưa defer');
        if (p && (p.ephemeral || (p.flags & 64))) throw new Error('editReply không được mang cờ ephemeral');
        it.replied = true; return p;
      },
      followUp: async (p) => { calls.push(['followUp', p]); return p; },
      deleteReply: async () => { calls.push(['deleteReply']); },
    }, opts.extra || {});
    return it;
  }
  const kinds = (it) => it.calls.map((c) => c[0]).join(',');
  // Lệnh công khai: defer trước khi execute, trả lời bằng editReply, không reply
  let order = [];
  let it = fakeInteraction({});
  const origDefer = it.deferReply;
  it.deferReply = async (o) => { order.push('defer'); return origDefer(o); };
  await interactionCreate.execute(it, { commands: new Map([['diemdanh', {
    deferEphemeral: false,
    execute: async (i) => { order.push('execute'); return utils.respond(i, { content: 'ok' }); },
  }]]) });
  if (order.join(',') !== 'defer,execute' || kinds(it) !== 'deferReply,editReply')
    throw new Error('phải defer trước execute rồi editReply: ' + order + ' / ' + kinds(it));
  // 0.1.16: payload ephemeral sau defer công khai phải XÓA tin defer TRƯỚC
  // rồi mới followUp riêng (flags 64). Thứ tự cũ followUp -> deleteReply làm
  // tin riêng biến mất theo tin defer trên Discord thật ("đang suy nghĩ"
  // rồi mất luôn, /diemdanh trùng ngày 27/12).
  it = fakeInteraction({}); it.deferred = true; it.ephemeral = false;
  await utils.respond(it, { content: 'rieng', ephemeral: true });
  if (kinds(it) !== 'deleteReply,followUp' || !(it.calls[1][1].flags & 64) || it.calls[1][1].ephemeral)
    throw new Error('ephemeral sau defer công khai phải deleteReply rồi followUp flags 64: ' + kinds(it));
  // Payload công khai sau defer ephemeral: cũng xóa trước, followUp không flags 64
  it = fakeInteraction({}); it.deferred = true; it.ephemeral = true;
  await utils.respond(it, { content: 'chung' });
  if (kinds(it) !== 'deleteReply,followUp' || (it.calls[1][1].flags & 64))
    throw new Error('công khai sau defer ephemeral phải deleteReply rồi followUp chung: ' + kinds(it));
  // Đã reply rồi: chỉ followUp, không ack lại
  it = fakeInteraction({}); it.replied = true;
  await utils.respond(it, { content: 'them', ephemeral: true });
  if (kinds(it) !== 'followUp') throw new Error('đã reply thì chỉ followUp: ' + kinds(it));
  // Defer dính 10062: execute không chạy, không reply chồng lên interaction chết
  let ran = false;
  it = fakeInteraction({ deferCode: 10062 });
  await interactionCreate.execute(it, { commands: new Map([['diemdanh', {
    deferEphemeral: false, execute: async () => { ran = true; },
  }]]) });
  if (ran || kinds(it) !== 'deferReply')
    throw new Error('10062 phải bỏ qua hẳn: ran=' + ran + ' calls=' + kinds(it));
  // Lệnh lạ + nút lạ: vẫn ack rồi báo riêng, không im lặng
  it = fakeInteraction({}); it.commandName = 'lenh-cu';
  await interactionCreate.execute(it, { commands: new Map() });
  if (kinds(it) !== 'deferReply,editReply' || !it.ephemeral)
    throw new Error('lệnh lạ phải defer ephemeral + editReply: ' + kinds(it));
  it = fakeInteraction({ button: true }); it.customId = 'nut-cu';
  await interactionCreate.execute(it, { commands: new Map() });
  if (kinds(it) !== 'deferReply,editReply' || !it.ephemeral)
    throw new Error('nút lạ phải defer ephemeral + editReply: ' + kinds(it));
  // /diemdanh thật trên db tạm, đi qua interactionCreate như Discord thật:
  // 0.1.19: cả 2 lần đều defer ephemeral ngay từ đầu -> editReply riêng,
  // TUYỆT ĐỐI không
  // followUp/deleteReply (đường làm tin biến mất ở 0.1.15), XP cộng 1 lần.
  const ddDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccct-dd-'));
  db.file = path.join(ddDir, 'db.json');
  db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {} };
  const diemdanh = require('../src/commands/diemdanh');
  if (diemdanh.deferEphemeral !== true)
    throw new Error('/diemdanh phải deferEphemeral=true (trả lời riêng tư 0.1.19)');
  const ddClient = { commands: new Map([['diemdanh', diemdanh]]) };
  it = fakeInteraction({});
  await interactionCreate.execute(it, ddClient);
  const xp1 = db.data.users['u-diemdanh'].xp;
  if (kinds(it) !== 'deferReply,editReply' || !it.ephemeral || !(xp1 > 0))
    throw new Error('/diemdanh lần 1 sai: ' + kinds(it) + ' ephemeral=' + it.ephemeral);
  it = fakeInteraction({});
  await interactionCreate.execute(it, ddClient);
  if (kinds(it) !== 'deferReply,editReply' || !it.ephemeral ||
      !(it.calls[0][1].flags & 64) || db.data.users['u-diemdanh'].xp !== xp1)
    throw new Error('/diemdanh trùng ngày phải defer ephemeral + editReply, không followUp/deleteReply: ' + kinds(it));
  const ddEmbed = it.calls[1][1].embeds[0];
  const ddTitle = ddEmbed.data ? ddEmbed.data.title : ddEmbed.title;
  if (ddTitle !== 'Đã điểm danh hôm nay rồi')
    throw new Error('/diemdanh trùng ngày sai nội dung: ' + ddTitle);
  fs.rmSync(ddDir, { recursive: true, force: true });
  ok('ack interaction (defer đúng độ hiển thị -> editReply, lệch defer xóa trước followUp, 10062 bỏ qua, /diemdanh trùng ngày)');

  // 10) Giveaway 0.1.17: tạo -> nút tham gia 1 lần, Quân sĩ+ mới vào,
  // hết giờ/kết thúc sớm tự quay tag+DM, quay lại loại người trúng cũ,
  // dữ liệu nằm trong db.json nên Restart không mất.
  const gaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccct-ga-'));
  db.file = path.join(gaDir, 'db.json');
  db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {}, giveaways: {}, inviteLog: {} };
  const giveaway = require('../src/services/giveaway');
  if (giveaway.parseDuration('30m') !== 1800000 || giveaway.parseDuration('2h') !== 7200000 ||
      giveaway.parseDuration('1 ngày') !== 86400000 || giveaway.parseDuration('abc') !== null ||
      giveaway.parseDuration('0m') !== null || giveaway.parseDuration('31d') !== null)
    throw new Error('parseDuration sai');
  const gaRoles = new Map([
    ['guild1', { id: 'guild1', name: '@everyone', position: 0 }],
    ['r-new', { id: 'r-new', name: '🌱 Tân binh', position: 5 }],
    ['r-ver', { id: 'r-ver', name: '🏳️ Quân sĩ', position: 6 }],
    ['r-vip', { id: 'r-vip', name: 'VIP', position: 7 }],
  ]);
  const gaGuild = { id: 'guild1', roles: { everyone: { id: 'guild1' },
    cache: { find: (fn) => [...gaRoles.values()].find(fn), get: (id) => gaRoles.get(id),
      values: () => gaRoles.values() } } };
  const gaMember = (id, roleIds) => ({ id, guild: gaGuild, user: { bot: false },
    roles: { cache: new Map(roleIds.map((r) => [r, gaRoles.get(r)])) } });
  const ga = giveaway.createGiveaway({ guildId: 'guild1', channelId: 'ch-ga', prize: '500 Xu',
    winnerCount: 1, createdBy: 'admin1', endsAt: Date.now() + 3600000 });
  if (!giveaway.joinGiveaway(ga, gaMember('u-a', ['guild1', 'r-ver'])).ok)
    throw new Error('Quân sĩ phải tham gia được');
  if (giveaway.joinGiveaway(ga, gaMember('u-a', ['guild1', 'r-ver'])).reason !== 'da-tham-gia')
    throw new Error('tham gia 2 lần phải bị chặn');
  if (giveaway.joinGiveaway(ga, gaMember('u-b', ['guild1', 'r-new'])).reason !== 'thieu-role')
    throw new Error('Tân binh phải bị chặn khỏi giveaway');
  if (!giveaway.joinGiveaway(ga, gaMember('u-c', ['guild1', 'r-vip'])).ok)
    throw new Error('role trên Quân sĩ phải tham gia được');
  if (!giveaway.joinGiveaway(ga, gaMember('u-d', ['guild1', 'r-ver'])).ok)
    throw new Error('Quân sĩ thứ hai phải tham gia được');
  // Role riêng: chỉ đúng role đó
  const gaVip = giveaway.createGiveaway({ guildId: 'guild1', channelId: 'ch-ga', prize: 'VIP',
    winnerCount: 1, roleId: 'r-vip', roleName: 'VIP', createdBy: 'admin1', endsAt: Date.now() + 3600000 });
  if (giveaway.joinGiveaway(gaVip, gaMember('u-e', ['guild1', 'r-ver'])).reason !== 'thieu-role')
    throw new Error('giveaway khóa VIP phải chặn Quân sĩ thường');
  if (!giveaway.joinGiveaway(gaVip, gaMember('u-f', ['guild1', 'r-vip'])).ok)
    throw new Error('VIP phải vào được giveaway VIP');
  // Lưu xuống đĩa: đọc lại file phải thấy giveaway + entries (Restart không mất)
  const onDisk = JSON.parse(fs.readFileSync(db.file, 'utf8'));
  if (!onDisk.giveaways[ga.id] || onDisk.giveaways[ga.id].entries.length !== 3)
    throw new Error('giveaway không lưu vào db.json');
  // Kết thúc: sửa bài đăng (nút tắt), tag người trúng trong kênh, DM riêng
  const gaSent = [], gaDms = [], gaEdits = [];
  ga.messageId = 'msg-ga'; db.save();
  const gaChannel = { id: 'ch-ga', isTextBased: () => true,
    send: async (m) => { gaSent.push(m); },
    messages: { fetch: async () => ({ edit: async (m) => { gaEdits.push(m); } }) } };
  const gaClient = {
    guilds: { cache: new Map([['guild1', { id: 'guild1',
      channels: { cache: new Map([['ch-ga', gaChannel]]), fetch: async () => gaChannel } }]]) },
    users: { fetch: async (id) => ({ id, send: async (m) => { gaDms.push([id, m]); } }) },
  };
  const endedGa = await giveaway.endGiveaway(gaClient, ga.id);
  if (!endedGa || endedGa.status !== 'ended' || endedGa.winners.length !== 1 ||
      !endedGa.entries.includes(endedGa.winners[0]))
    throw new Error('kết thúc giveaway quay sai');
  if (gaSent.length !== 1 || !gaSent[0].content.includes('<@' + endedGa.winners[0] + '>') ||
      gaDms.length !== 1 || gaDms[0][0] !== endedGa.winners[0] || gaEdits.length !== 1)
    throw new Error('kết thúc phải tag trong kênh + DM người trúng + sửa bài đăng');
  const btn = gaEdits[0].components[0].components[0];
  if (!(btn.data ? btn.data.disabled : btn.disabled)) throw new Error('nút Tham gia phải tắt sau khi kết thúc');
  if (await giveaway.endGiveaway(gaClient, ga.id)) throw new Error('kết thúc 2 lần phải bị chặn');
  if (giveaway.joinGiveaway(ga, gaMember('u-z', ['guild1', 'r-ver'])).reason !== 'da-ket-thuc')
    throw new Error('hết giveaway không được tham gia nữa');
  // Quay lại: loại người trúng cũ khi còn người khác
  const firstWinner = endedGa.winners[0];
  const rerolled = await giveaway.rerollGiveaway(gaClient, ga.id);
  if (!rerolled || rerolled.winners[0] === firstWinner || rerolled.rerolls !== 1)
    throw new Error('quay lại phải ra người khác người trúng cũ');
  ok('giveaway (Quân sĩ+/role riêng, 1 lần/người, lưu db, tự quay tag+DM, quay lại)');
  fs.rmSync(gaDir, { recursive: true, force: true });

  // 11) Tracklog invite 0.1.17: uses diff, link 1 lần biến mất,
  // join-leave-join chỉ tính 1, log chỉ kênh admin riêng không ping.
  const invDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccct-inv-'));
  db.file = path.join(invDir, 'db.json');
  db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {}, giveaways: {}, inviteLog: {} };
  const invitesSvc = require('../src/services/invites');
  const cached = new Map([['abc', { uses: 2, inviterId: 'inv1' }], ['xyz', { uses: 0, inviterId: 'inv2' }]]);
  const nowMap = new Map([['abc', { uses: 3, inviterId: 'inv1' }], ['xyz', { uses: 0, inviterId: 'inv2' }]]);
  const used1 = invitesSvc.detectUsedInvite(cached, nowMap);
  if (!used1 || used1.code !== 'abc' || used1.inviterId !== 'inv1') throw new Error('uses diff sai');
  const used2 = invitesSvc.detectUsedInvite(cached, new Map([['abc', { uses: 2, inviterId: 'inv1' }]]));
  if (!used2 || used2.code !== 'xyz' || used2.inviterId !== 'inv2')
    throw new Error('link dùng 1 lần biến mất phải ghi credit cho inv2');
  if (invitesSvc.detectUsedInvite(cached, cached)) throw new Error('không ai dùng thì không được ghi credit');
  const invMember = (id) => ({ id, guild: gaGuild, user: { bot: false, tag: id + '#1' } });
  let rInv = invitesSvc.creditJoin(invMember('mem1'), used1);
  if (rInv.type !== 'new' || db.data.users.inv1.invites !== 1) throw new Error('credit lần đầu sai');
  invitesSvc.handleLeave(invMember('mem1'));
  if (db.data.users.inv1.invites !== 0 || invitesSvc.myInvites('inv1').total !== 1)
    throw new Error('rời server phải trừ điểm đang còn, giữ tổng unique');
  // Vào lại bằng link người khác: credit vẫn của người mời đầu tiên, tổng vẫn 1
  rInv = invitesSvc.creditJoin(invMember('mem1'), { code: 'xyz', inviterId: 'inv2' });
  if (rInv.type !== 'rejoin' || rInv.inviterId !== 'inv1' ||
      db.data.users.inv1.invites !== 1 || (db.data.users.inv2 ? db.data.users.inv2.invites : 0) !== 0 ||
      invitesSvc.myInvites('inv1').total !== 1 || invitesSvc.myInvites('inv1').active !== 1)
    throw new Error('join-leave-join phải tính đúng 1 lần cho người mời đầu tiên');
  // Farm vòng nữa vẫn không lên 2
  invitesSvc.handleLeave(invMember('mem1'));
  invitesSvc.creditJoin(invMember('mem1'), used1);
  if (db.data.users.inv1.invites !== 1 || invitesSvc.leaderboard()[0].total !== 1)
    throw new Error('farm join-leave-join vòng 2 vẫn phải là 1');
  // Tự mời chính mình / không rõ link: không credit
  rInv = invitesSvc.creditJoin(invMember('mem2'), { code: 'self', inviterId: 'mem2' });
  if (rInv.type !== 'unknown' || invitesSvc.myInvites('mem2').total !== 0)
    throw new Error('tự mời chính mình không được tính');
  // Log admin: kênh riêng mới ghi, allowedMentions rỗng; kênh công khai thì không
  const logGuild = (isPrivate) => {
    const sent = [];
    const ch = { id: 'ch-mod', name: 'mod-chat', isTextBased: () => true, sent,
      send: async (m) => { sent.push(m); },
      permissionOverwrites: { cache: { get: () => ({ deny: { has: () => isPrivate } }) } } };
    return { id: 'guild1', _sent: sent,
      roles: { everyone: { id: 'guild1' }, cache: { find: () => null } },
      channels: { cache: { get: () => undefined, find: (fn) => [ch].find(fn) } } };
  };
  let lg = logGuild(true);
  if (!invitesSvc.logAdmin(lg, 'test') || lg._sent.length !== 1 ||
      JSON.stringify(lg._sent[0].allowedMentions) !== '{"parse":[]}')
    throw new Error('log invite phải vào kênh admin riêng, không ping');
  lg = logGuild(false);
  if (invitesSvc.logAdmin(lg, 'test') || lg._sent.length !== 0)
    throw new Error('kênh công khai tuyệt đối không ghi log invite');
  // 0.1.26: fetch trước mention, kèm tag; fetch hỏng ghi tên + ID chữ thường
  const refOk = await invitesSvc.formatUserRef({ members: { fetch: async (id) => ({ user: { tag: 'inviter#1' } }) } }, 'inv1');
  if (refOk !== '<@inv1> (inviter#1)') throw new Error('formatUserRef fetch ok sai: ' + refOk);
  const refFail = await invitesSvc.formatUserRef({ members: { fetch: async () => { throw new Error('x'); } }, client: { users: { fetch: async () => { throw new Error('y'); } } } }, 'inv9', 'nguoi-moi');
  if (refFail !== 'nguoi-moi (inv9)') throw new Error('formatUserRef fallback sai: ' + refFail);
  ok('tracklog invite 0.1.26 (uses diff/link 1 lần, chống farm, log admin riêng, fetch trước mention + fallback tên/ID không unknown)');
  fs.rmSync(invDir, { recursive: true, force: true });


  // 12) Code chung vô hạn 0.1.18
  const ccDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccct-cc-'));
  db.file = path.join(ccDir, 'db.json');
  db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {}, giveaways: {}, inviteLog: {} };
  let cc = gc.createCommon({ code: 'CHUNG1', campaign: 'OB', hanMs: 0, limit: 0, createdBy: 'admin' });
  if (!cc.ok || cc.info.remaining !== Infinity) throw new Error('tạo code chung vô hạn sai');
  for (let i = 0; i < 50; i++) { const r = gc.claim('cc' + i, 'OB', []); if (!r.ok || r.code !== 'CHUNG1') throw new Error('code chung vô hạn phải phát cho mọi người'); }
  if (gc.claim('cc0', 'OB', []).reason !== 'da-nhan' || gc.commonInfo('OB').claimed !== 50)
    throw new Error('mỗi account chỉ 1 lần/chiến dịch, bấm lại không tăng lượt');
  if (gc.addCodes(['RIENG1'], 'OB') !== -1) throw new Error('không được nạp kho riêng lẫn code chung');
  gc.addCodes(['R1'], 'RIENG');
  if (gc.createCommon({ code: 'X', campaign: 'RIENG' }).reason !== 'co-kho-rieng')
    throw new Error('chiến dịch kho riêng không được tạo code chung lẫn');
  // Giới hạn + role + tắt
  gc.createCommon({ code: 'VIPCHUNG', campaign: 'VIP2', hanMs: gc.parseHan('7d'), limit: 2, role: { id: 'r-qs', name: 'Quân sĩ' } });
  if (gc.claim('v0', 'VIP2', []).reason !== 'thieu-role') throw new Error('code chung phải chặn thiếu role');
  if (!gc.claim('v1', 'VIP2', ['r-qs']).ok || !gc.claim('v2', 'VIP2', ['r-qs']).ok) throw new Error('code chung giới hạn 2 phải phát đủ 2');
  if (gc.claim('v3', 'VIP2', ['r-qs']).reason !== 'chung-het-luot') throw new Error('hết lượt phải báo đúng');
  gc.createCommon({ code: 'VIPCHUNG', campaign: 'VIP2', hanMs: 0, limit: 0 }); // gia hạn/bỏ giới hạn, giữ người đã nhận
  if (gc.commonInfo('VIP2').claimed !== 2 || !gc.claim('v3', 'VIP2', ['r-qs']).ok) throw new Error('cập nhật code chung phải giữ lượt cũ + phát tiếp');
  gc.disableCommon('VIP2');
  if (gc.claim('v4', 'VIP2', ['r-qs']).reason !== 'chung-tat') throw new Error('tắt code chung phải chặn phát mới');
  if (gc.claim('v1', 'VIP2', ['r-qs']).code !== 'VIPCHUNG') throw new Error('đã nhận vẫn xem lại được mã sau khi tắt');
  // Hết hạn
  gc.createCommon({ code: 'HETHAN', campaign: 'HH', hanMs: 60000, limit: 0 });
  db.data.giftcodeCommon.HH.expiresAt = Date.now() - 1;
  if (gc.claim('h1', 'HH', []).reason !== 'chung-het-han') throw new Error('hết hạn phải chặn');
  if (gc.parseHan('7d') !== 7 * 86400000 || gc.parseHan('abc') !== null) throw new Error('parseHan sai');
  // DM riêng + fallback ephemeral khi khóa DM
  const mockIx = (dmOk) => ({ deferred: true, replied: false, ephemeral: true, sent: [], edits: [],
    user: { id: 'u', send: async (m) => { if (!dmOk) throw new Error('DM locked'); mockIx.lastDm = m; } },
    editReply: async function (m) { this.edits.push(m); return m; },
    followUp: async function (m) { this.sent.push(m); return m; } });
  let ix = mockIx(true); await gc.deliver(ix, 'CHUNG1', 'OB', false);
  if (!JSON.stringify(mockIx.lastDm).includes('CHUNG1') || JSON.stringify(ix.edits).includes('CHUNG1'))
    throw new Error('DM thành công thì mã chỉ trong DM, không lộ ở kênh');
  ix = mockIx(false); await gc.deliver(ix, 'CHUNG1', 'OB', false);
  if (!JSON.stringify(ix.edits).includes('CHUNG1')) throw new Error('khóa DM phải hiện mã ephemeral fallback');
  ok('code chung vô hạn (1 lần/người, hạn/giới hạn/role/tắt, không lẫn kho riêng, DM+fallback)');
  fs.rmSync(ccDir, { recursive: true, force: true });


  // /xoachat: lọc tin, tách bulk/từng tin, quét + xác nhận 2 bước (mock)
  const xc = require('../src/services/xoachat');
  const mkMsg = (id, authorId, extra) => Object.assign(
    { id, author: { id: authorId }, system: false, type: 0, pinned: false, createdTimestamp: Date.now() }, extra || {});
  if (!xc.isDeletable(mkMsg('1', 'u1'), 'u1', true)) throw new Error('xoachat: tin thường phải xóa được');
  if (xc.isDeletable(mkMsg('2', 'u2'), 'u1', true)) throw new Error('xoachat: tin người khác không được xóa');
  if (xc.isDeletable(mkMsg('3', 'u1', { system: true, type: 7 }), 'u1', true)) throw new Error('xoachat: tin hệ thống phải giữ');
  if (xc.isDeletable(mkMsg('4', 'u1', { pinned: true }), 'u1', true)) throw new Error('xoachat: tin ghim mặc định giữ');
  if (!xc.isDeletable(mkMsg('4', 'u1', { pinned: true }), 'u1', false)) throw new Error('xoachat: tắt giughim phải xóa cả tin ghim');
  const now = Date.now();
  const split = xc.splitRecentOld(
    [{ id: 'a', ts: now - 1000 }, { id: 'b', ts: now - 20 * 86400000 }], now);
  if (split.recent.length !== 1 || split.old.length !== 1) throw new Error('xoachat: tách bulk/cũ sai');
  if (xc.chunk([1, 2, 3], 2).length !== 2) throw new Error('xoachat: chunk sai');
  // Mock kênh: 3 tin của u1 (1 ghim), 1 tin người khác; bulkDelete + delete lẻ
  const deletedIds = [];
  const mockChannel = {
    id: 'c1', name: 'chem-gio',
    isTextBased: () => true,
    permissionsFor: () => ({ has: () => true }),
    messages: {
      fetch: async ({ before }) => {
        if (before) return new Map();
        const arr = [mkMsg('m1', 'u1'), mkMsg('m2', 'u1', { pinned: true }),
          mkMsg('m3', 'u2'), mkMsg('m4', 'u1', { createdTimestamp: now - 30 * 86400000 })];
        return new Map(arr.map((x) => [x.id, x]));
      },
      delete: async (id) => { deletedIds.push(id); },
    },
    bulkDelete: async (ids) => { ids.forEach((i) => deletedIds.push(i)); return { size: ids.length }; },
  };
  const mockGuild = {
    id: 'g1', members: { me: {} }, roles: { everyone: {} },
    channels: { cache: new Map([['c1', mockChannel]]) },
  };
  const job = await xc.scan(mockGuild, 'u1', { requesterId: 'admin1', targetTag: 'u1#1' });
  if (job.refs.length !== 2) throw new Error('xoachat: quét phải gom đúng 2 tin (giữ ghim + tin người khác), got ' + job.refs.length);
  xc._pending.set(job.id, job);
  const btnIx = {
    customId: 'xoachat_confirm:' + job.id, user: { id: 'admin1', send: async () => {} },
    guild: mockGuild, deferred: true, replied: false, ephemeral: true,
    editReply: async function (m) { this.last = m; return m; },
    followUp: async function (m) { this.last = m; return m; },
  };
  await xc.handleButton(btnIx);
  if (deletedIds.sort().join(',') !== 'm1,m4') throw new Error('xoachat: xóa sai tập tin: ' + deletedIds.join(','));
  if (xc._pending.has(job.id)) throw new Error('xoachat: job phải bị gỡ sau xác nhận');
  ok('/xoachat (lọc đúng người, giữ ghim/hệ thống, bulk + xóa lẻ tin cũ, xác nhận 2 bước)');



  // Ticket 0.1.21: chi #bao-cao-su-co, kenh rieng HELP, dong + nhat ky quan-tri
  const tkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccct-tk-'));
  db.file = path.join(tkDir, 'db.json');
  db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {}, giveaways: {}, inviteLog: {} };
  const ticketsSvc = require('../src/services/tickets');
  const { ChannelType } = require('discord.js');
  if (!channels.isTicketChannel({ name: '🙋báo-cáo-sự-cố' })) throw new Error('ticket: emoji+dau phai nhan');
  if (!channels.isTicketChannel({ name: 'bao-cao-su-co' })) throw new Error('ticket: khong dau phai nhan');
  if (channels.isTicketChannel({ name: 'ho-tro' })) throw new Error('ticket: ho-tro khong duoc la kenh ticket');
  if (channels.isTicketChannel({ name: 'đại-sảnh-giao-lưu' })) throw new Error('ticket: chat chung khong duoc mo');
  const tkCreated = [];
  const tkSent = { panel: [], mod: [] };
  const mkTkCh = (id, name, extra) => Object.assign({
    id, name, type: ChannelType.GuildText, isTextBased: () => true,
    toString: () => '<#' + id + '>',
    send: async (m) => { tkSent.panel.push(m); },
  }, extra || {});
  const helpCat = { id: 'cat-help', name: 'HELP', type: ChannelType.GuildCategory, isTextBased: () => false };
  const supportCh = mkTkCh('ch-support', '🙋báo-cáo-sự-cố', { parentId: 'cat-help' });
  const generalCh = mkTkCh('ch-general', 'đại-sảnh-giao-lưu', {});
  const modCh = mkTkCh('ch-mod', 'quản-trị', {
    send: async (m) => { tkSent.mod.push(m); },
    permissionOverwrites: { cache: { get: (id) => id === 'guild1'
      ? { deny: { has: (f) => f === PermissionFlagsBits.ViewChannel } } : undefined } },
  });
  const tkRoles = new Map([
    ['guild1', { id: 'guild1', name: '@everyone' }],
    ['r-tt', { id: 'r-tt', name: 'Thừa tướng' }],
    ['r-ms', { id: 'r-ms', name: '🛡️ Mưu sĩ' }],
    ['r-qs', { id: 'r-qs', name: 'Quân sĩ' }],
  ]);
  const tkChans = [helpCat, supportCh, generalCh, modCh];
  const tkGuild = {
    id: 'guild1',
    roles: { everyone: { id: 'guild1' }, cache: Object.assign(tkRoles, { find: (fn) => [...tkRoles.values()].find(fn) }) },
    members: { me: { id: 'bot1' } },
    channels: {
      cache: Object.assign(new Map(tkChans.map((c) => [c.id, c])), { find: (fn) => tkChans.find(fn) }),
      create: async (opts) => {
        const ch = mkTkCh('ch-ticket-1', opts.name, { parentId: opts.parent, _opts: opts,
          delete: async () => { ch.deleted = true; } });
        tkCreated.push(ch); tkChans.push(ch);
        tkGuild.channels.cache.set(ch.id, ch);
        return ch;
      },
    },
  };
  const mkTkIx = (channel, userId) => ({
    guild: tkGuild, channel, channelId: channel.id,
    user: { id: userId, username: 'mem' + userId, tag: 'mem' + userId + '#1' },
    member: { permissions: { has: () => false }, roles: { cache: new Map() } },
    deferred: true, replied: false, ephemeral: true, edits: [],
    editReply: async function (m) { this.edits.push(m); return m; },
    followUp: async function (m) { this.edits.push(m); return m; },
  });
  // Panel o kenh khac: bi chan ephemeral, khong dang gi
  const ticketCmd = require('../src/commands/ticket');
  let tix = mkTkIx(generalCh, 'admin1');
  tix.member = { permissions: { has: () => true }, roles: { cache: new Map() } };
  await ticketCmd.execute(tix);
  if (tkSent.panel.length !== 0 || !JSON.stringify(tix.edits).includes('ch-support'))
    throw new Error('ticket panel o kenh khac phai bi chan + huong dan sang bao-cao-su-co');
  // Nut mo ticket o kenh khac (panel cu): bi chan, khong tao kenh
  tix = mkTkIx(generalCh, 'u-tk');
  await ticketsSvc.openTicket(tix);
  if (tkCreated.length !== 0 || !JSON.stringify(tix.edits).includes('ch-support'))
    throw new Error('nut ticket o kenh khac phai bi chan ephemeral');
  // Panel dung kenh: dang duoc
  tix = mkTkIx(supportCh, 'admin1');
  tix.member = { permissions: { has: () => true }, roles: { cache: new Map() } };
  await ticketCmd.execute(tix);
  if (tkSent.panel.length !== 1) throw new Error('panel o bao-cao-su-co phai dang duoc');
  // Mo ticket dung kenh: kenh rieng trong HELP, chi nguoi mo + Thua tuong/Muu si + bot
  tix = mkTkIx(supportCh, 'u-tk');
  await ticketsSvc.openTicket(tix);
  if (tkCreated.length !== 1) throw new Error('mo ticket dung kenh phai tao 1 kenh');
  const tkCh = tkCreated[0];
  if (tkCh._opts.parent !== 'cat-help') throw new Error('kenh ticket phai nam trong HELP');
  const owIds = tkCh._opts.permissionOverwrites.map((o) => o.id).sort().join(',');
  if (owIds !== 'bot1,guild1,r-ms,r-tt,u-tk')
    throw new Error('quyen kenh ticket sai (chi nguoi mo+TT/MS+bot, everyone deny): ' + owIds);
  const everyoneOw2 = tkCh._opts.permissionOverwrites.find((o) => o.id === 'guild1');
  if (!everyoneOw2.deny.includes(PermissionFlagsBits.ViewChannel))
    throw new Error('kenh ticket phai cam @everyone xem');
  if (!db.data.tickets[tkCh.id]) throw new Error('ticket phai luu db');
  if (tkSent.mod.length !== 1 || !JSON.stringify(tkSent.mod[0]).includes('Ticket mới'))
    throw new Error('mo ticket phai ghi nhat ky quan-tri rieng tu');
  // Nguoi la khong dong duoc; nguoi mo dong duoc + nhat ky
  let cix = mkTkIx(tkCh, 'u-la');
  cix.deferred = true; cix.ephemeral = true;
  await ticketsSvc.closeTicket(cix);
  if (!db.data.tickets[tkCh.id]) throw new Error('nguoi la khong duoc dong ticket');
  cix = mkTkIx(tkCh, 'u-tk');
  cix.deferred = true; cix.ephemeral = false;
  await ticketsSvc.closeTicket(cix);
  if (db.data.tickets[tkCh.id]) throw new Error('nguoi mo dong ticket phai xoa db');
  if (tkSent.mod.length !== 2 || !JSON.stringify(tkSent.mod[1]).includes('đã đóng'))
    throw new Error('dong ticket phai ghi nhat ky quan-tri');
  ok('ticket 0.1.21 (chi bao-cao-su-co, panel/nut kenh khac bi chan ephemeral, kenh rieng HELP TT/MS, dong+nhat ky quan-tri)');
  fs.rmSync(tkDir, { recursive: true, force: true });

  // 0.1.19: lệnh cá nhân/admin trả lời riêng tư, defer ephemeral ngay từ đầu
  const privCmds = ['diemdanh', 'rank', 'top', 'moiban', 'giftcode', 'trogiup',
    'xoachat', 'giveaway', 'ticket', 'thongbao', 'saoluu'];
  for (const name of privCmds) {
    const cmd = require('../src/commands/' + name + '.js');
    if (cmd.deferEphemeral !== true) throw new Error(name + ' phải deferEphemeral=true');
  }
  const doanso = require('../src/commands/doanso.js');
  const adminMember = { permissions: { has: () => true }, roles: { cache: new Map() } };
  const mkIx = (sub) => ({ member: adminMember, channelId: 'c-test',
    options: { getSubcommand: () => sub, getString: () => null } });
  if (doanso.deferEphemeral(mkIx('batdau')) !== false) throw new Error('doanso batdau: thông báo ván công khai');
  if (doanso.deferEphemeral(mkIx('ketthuc')) !== true) throw new Error('doanso ketthuc không có ván: riêng tư');
  if (doanso.deferEphemeral({ member: null, channelId: 'c', options: { getSubcommand: () => 'batdau' } }) !== true)
    throw new Error('doanso không phải admin: riêng tư');
  const quay = require('../src/commands/quaythuong.js');
  if (quay.deferEphemeral({ member: null, options: { getString: () => null } }) !== true)
    throw new Error('quay không phải admin: riêng tư');
  ok('trả lời riêng tư 0.1.19 (defer ephemeral đúng từ đầu, giveaway/quay/doanso giữ công khai)');

  // 0.1.23: mini game đoán tướng Tam Quốc
  const dt = require('../src/services/doantuong');
  if (dt.GENERALS.length < 200) throw new Error('danh sach tuong qua it: ' + dt.GENERALS.length);
  const seenNames = new Set();
  for (const g of dt.GENERALS) {
    const n = dt.normalizeName(g);
    if (seenNames.has(n)) throw new Error('tuong trung sau chuan hoa: ' + g);
    seenNames.add(n);
    if (!dt.looksLikeGuess(g)) throw new Error('ten tuong phai doan duoc: ' + g);
  }
  if (!dt.isCorrectGuess('gia cat luong', 'Gia Cát Lượng')) throw new Error('khong dau phai dung');
  if (!dt.isCorrectGuess('GIA CÁT LƯỢNG', 'Gia Cát Lượng')) throw new Error('hoa thuong phai dung');
  if (!dt.isCorrectGuess('giacatluong', 'Gia Cát Lượng')) throw new Error('viet dinh phai dung');
  if (dt.isCorrectGuess('Gia Cat Luongg', 'Gia Cát Lượng')) throw new Error('sai chinh ta phai sai');
  if (dt.isCorrectGuess('Gia Cat Luon', 'Gia Cát Lượng')) throw new Error('thieu chu phai sai');
  if (dt.looksLikeGuess('anh em oi hom nay vui qua')) throw new Error('cau dai khong phai luot doan');
  if (dt.looksLikeGuess('https://example.com')) throw new Error('link khong phai luot doan');
  // 0.1.24: tên tướng nằm trong câu vẫn tính đúng, ranh giới từ rõ ràng
  if (!dt.containsCorrectGuess('Phan Chương thì sao', 'Phan Chương')) throw new Error('ten trong cau phai dung');
  if (!dt.containsCorrectGuess('Phan Chương đúng không?', 'Phan Chương')) throw new Error('ten + dau hoi phai dung');
  if (!dt.containsCorrectGuess('phan chuong dung khong', 'Phan Chương')) throw new Error('trong cau khong dau phai dung');
  if (!dt.containsCorrectGuess('co phai PHAN CHƯƠNG khong anh em', 'Phan Chương')) throw new Error('trong cau hoa phai dung');
  if (!dt.containsCorrectGuess('(Phan Chương)', 'Phan Chương')) throw new Error('ten trong ngoac phai dung');
  if (!dt.containsCorrectGuess('phanchuong thi sao', 'Phan Chương')) throw new Error('viet dinh trong cau phai dung');
  if (dt.containsCorrectGuess('Phan Chuongg thi sao', 'Phan Chương')) throw new Error('sai chinh ta trong cau phai sai');
  if (dt.containsCorrectGuess('xphan chuong thi sao', 'Phan Chương')) throw new Error('dinh chu truoc ten phai sai');
  if (dt.containsCorrectGuess('Phan thi Chuong sao', 'Phan Chương')) throw new Error('ten bi chen tu giua phai sai');
  if (dt.containsCorrectGuess('anh em oi hom nay vui qua', 'Phan Chương')) throw new Error('cau dai khong dap an phai sai');
  if (dt.containsCorrectGuess('https://example.com/abc', 'Phan Chương')) throw new Error('link khong dap an phai sai');
  const h1 = dt.hintForWrongCount('Gia Cát Lượng', 1);
  const h2 = dt.hintForWrongCount('Gia Cát Lượng', 2);
  const h3 = dt.hintForWrongCount('Gia Cát Lượng', 3);
  if (!h1.includes('chữ **G**') || h1.includes('từ**')) throw new Error('goi y 1 chi chu cai dau: ' + h1);
  if (!h2.includes('**3 từ**') || h2.includes('chữ **G**')) throw new Error('goi y 2 chi so tu: ' + h2);
  if (!h3.includes('chữ **G**') || !h3.includes('**3 từ**')) throw new Error('goi y 3+ nhac lai ca hai: ' + h3);

  const dtDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccct-dt-'));
  db.file = path.join(dtDir, 'db.json');
  db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {}, giftcodeCommon: {}, giveaways: {}, inviteLog: {} };
  db.data.games['c-dt'] = { type: 'doantuong', answer: 'Gia Cát Lượng', wrongCount: 0, guesses: [], startedBy: 'admin', startedAt: Date.now() };
  db.save();
  const msgCreate = require('../src/events/messageCreate');
  const replies = [];
  const sent = [];
  const mkDtMsg = (uid, content) => ({
    author: { bot: false, id: uid, tag: uid + '#1', toString: () => '<@' + uid + '>' },
    guild: { id: 'g-dt' }, channelId: 'c-dt', content, member: null,
    channel: { send: async (x) => { sent.push(x); } },
    reply: async (x) => { replies.push(x); },
  });
  await msgCreate.execute(mkDtMsg('u1', 'Tào Tháo'));
  if (replies.length !== 1 || !replies[0].includes('chữ **G**')) throw new Error('sai lan 1 phai goi y chu cai dau');
  await msgCreate.execute(mkDtMsg('u2', 'tao thao')); // đoán trùng (không dấu) -> bỏ qua
  if (replies.length !== 1 || db.data.games['c-dt'].wrongCount !== 1) throw new Error('doan trung khong duoc tinh luot sai');
  await msgCreate.execute(mkDtMsg('u2', 'Lưu Bị'));
  if (replies.length !== 2 || !replies[1].includes('**3 từ**')) throw new Error('sai lan 2 phai goi y so tu');
  await msgCreate.execute(mkDtMsg('u3', 'Quan Vũ'));
  if (replies.length !== 3 || !replies[2].includes('chữ **G**') || !replies[2].includes('**3 từ**'))
    throw new Error('sai lan 3 phai nhac lai ca hai goi y');
  await msgCreate.execute(mkDtMsg('u4', 'gia cat luong')); // đúng, không dấu
  if (db.data.games['c-dt']) throw new Error('doan dung phai tu dong van');
  if (!db.data.users.u4 || db.data.users.u4.xp !== 100) throw new Error('doan dung phai +100 XP');
  if (sent.length !== 1 || !JSON.stringify(sent[0]).includes('Gia Cát Lượng')) throw new Error('thang phai cong bo dap an cong khai');

  // 0.1.24: ván Phan Chương — câu dài/link không chứa đáp án bỏ qua,
  // "Phan Chương đúng không?" tính đúng, đóng ván +100 XP.
  db.data.games['c-dt'] = { type: 'doantuong', answer: 'Phan Chương', wrongCount: 0, guesses: [], startedBy: 'admin', startedAt: Date.now() };
  db.save();
  await msgCreate.execute(mkDtMsg('u5', 'anh em oi van nay kho qua nhi'));
  await msgCreate.execute(mkDtMsg('u6', 'https://example.com/abc'));
  if (replies.length !== 3 || !db.data.games['c-dt'] || db.data.games['c-dt'].wrongCount !== 0)
    throw new Error('cau dai/link khong dap an phai bo qua, khong tinh luot sai');
  await msgCreate.execute(mkDtMsg('u7', 'Phan Chương đúng không?'));
  if (db.data.games['c-dt']) throw new Error('ten trong cau dung phai tu dong van');
  if (!db.data.users.u7 || db.data.users.u7.xp !== 100) throw new Error('ten trong cau dung phai +100 XP');
  if (sent.length !== 2 || !JSON.stringify(sent[1]).includes('Phan Chương'))
    throw new Error('thang bang cau phai cong bo dap an cong khai');

  // 0.1.25: tối đa 10 lượt đoán sai, hiện lượt còn lại, hết lượt tự đóng + công bố đáp án
  if (dt.MAX_WRONG !== 10) throw new Error('MAX_WRONG phai la 10');
  db.data.games['c-dt'] = { type: 'doantuong', answer: 'Gia Cát Lượng', wrongCount: 0, guesses: [], startedBy: 'admin', startedAt: Date.now() };
  db.save();
  const wrongNames = ['Tào Tháo','Lưu Bị','Quan Vũ','Trương Phi','Triệu Vân','Mã Siêu','Hoàng Trung','Bàng Thống','Pháp Chính','Từ Thứ'];
  const repliesBefore = replies.length, sentBefore = sent.length;
  for (let i = 0; i < 9; i++) await msgCreate.execute(mkDtMsg('w' + i, wrongNames[i]));
  if (!db.data.games['c-dt'] || db.data.games['c-dt'].wrongCount !== 9)
    throw new Error('9 luot sai van phai con choi');
  if (!replies[replies.length - 1].includes('Còn **1 lượt đoán**'))
    throw new Error('phai hien so luot con lai: ' + replies[replies.length - 1]);
  if (!replies[repliesBefore].includes('Còn **9 lượt đoán**') || !replies[repliesBefore].includes('chữ **G**'))
    throw new Error('sai lan 1 phai goi y + con 9 luot: ' + replies[repliesBefore]);
  await msgCreate.execute(mkDtMsg('w9', wrongNames[9]));
  if (db.data.games['c-dt']) throw new Error('het 10 luot sai phai tu ket thuc van');
  if (sent.length !== sentBefore + 1 || !JSON.stringify(sent[sent.length - 1]).includes('hết lượt') ||
      !JSON.stringify(sent[sent.length - 1]).includes('Gia Cát Lượng'))
    throw new Error('het luot phai cong bo dap an cong khai');
  if (replies.length !== repliesBefore + 9) throw new Error('luot sai thu 10 khong reply goi y nua');

  const doantuongCmd = require('../src/commands/doantuong.js');
  if (doantuongCmd.deferEphemeral({ member: adminMember, channelId: 'c-trong', options: { getSubcommand: () => 'batdau' } }) !== false)
    throw new Error('doantuong batdau: thong bao van cong khai');
  if (doantuongCmd.deferEphemeral({ member: adminMember, channelId: 'c-trong', options: { getSubcommand: () => 'ketthuc' } }) !== true)
    throw new Error('doantuong ketthuc khong co van: rieng tu');
  if (doantuongCmd.deferEphemeral({ member: null, channelId: 'c', options: { getSubcommand: () => 'batdau' } }) !== true)
    throw new Error('doantuong khong phai admin: rieng tu');
  fs.rmSync(dtDir, { recursive: true, force: true });
  ok('đoán tướng 0.1.25 (tối đa 10 lượt sai, hiện lượt còn lại, hết lượt tự kết thúc + công bố đáp án; ' + dt.GENERALS.length + ' tướng, không dấu/hoa thường/dính chữ, tên trong câu vẫn tính đúng, sai chính tả/dính chữ bị loại, câu dài/link không đáp án bỏ qua, gợi ý chữ cái đầu -> số từ -> nhắc lại cả hai, đoán trùng bỏ qua, đúng đóng ván +100 XP)');


  // 0.1.26: chịu thua 2 người khác nhau + vòng quay + mốc mời + thăng cấp/danh hiệu + mention invite
  if (!dt.isSurrender('Chịu Thua') || !dt.isSurrender('chiu thua!') || dt.isSurrender('chịu thua rồi') || dt.isSurrender('thua'))
    throw new Error('isSurrender chuan hoa sai');
  db.data.games['c-dt'] = { type: 'doantuong', answer: 'Quan Vũ', wrongCount: 0, guesses: [], surrenderedBy: [] };
  db.save();
  const sentS = sent.length, repliesS = replies.length;
  await msgCreate.execute(mkDtMsg('s1', 'chịu thua'));
  await msgCreate.execute(mkDtMsg('s1', 'CHIU THUA')); // cùng người: không đóng
  if (!db.data.games['c-dt'] || db.data.games['c-dt'].wrongCount !== 0) throw new Error('1 nguoi chiu thua khong duoc dong/tinh luot');
  await msgCreate.execute(mkDtMsg('s2', 'Chiu Thua'));
  if (db.data.games['c-dt']) throw new Error('2 nguoi khac nhau chiu thua phai dong van');
  if (sent.length !== sentS + 1 || !JSON.stringify(sent[sent.length-1]).includes('Quan Vũ')) throw new Error('chiu thua phai cong bo dap an');
  if (replies.length < repliesS + 1) throw new Error('nguoi dau chiu thua phai duoc ghi nhan');

  const spin = require('../src/services/vongquay');
  db.data.users.spin1 = { xp:0, checkin:{lastDate:'',streak:0,total:0} };
  const sp1 = spin.spin('spin1', [], 0.01);
  if (!sp1.ok || sp1.type !== 'xp' || sp1.amount !== 10) throw new Error('vong quay XP sai');
  if (spin.spin('spin1', [], 0.01).ok) throw new Error('vong quay phai 1 lan/ngay');
  const gcSvc = require('../src/services/giftcode');
  gcSvc.addCodes(['SPINCODE1'], 'VONGQUAY');
  const sp2 = spin.spin('spin2', [], 0.99);
  if (!sp2.ok || sp2.type !== 'giftcode' || sp2.code !== 'SPINCODE1') throw new Error('vong quay giftcode sai');
  const sp3 = spin.spin('spin3', [], 0.99);
  if (!sp3.ok || sp3.type !== 'xp' || sp3.amount !== 50) throw new Error('het giftcode vong quay phai doi XP');

  const invitesSvcNew = require('../src/services/invites');
  db.data.users.inv1 = { xp:0, invites:5, checkin:{lastDate:'',streak:0,total:0} };
  const ms = invitesSvcNew.checkMilestones('inv1');
  if (ms.length !== 1 || ms[0].count !== 5 || ms[0].xp !== 200) throw new Error('moc moi 5 sai');
  if (invitesSvcNew.checkMilestones('inv1').length !== 0) throw new Error('moc moi khong duoc thuong lai');
  db.data.users.inv1.invites = 20;
  const ms2 = invitesSvcNew.checkMilestones('inv1');
  if (ms2.length !== 2 || ms2[0].xp !== 500 || ms2[1].xp !== 1000) throw new Error('moc moi 10/20 sai');

  const levels = require('../src/services/levels');
  if (levels.titleForLevel(2) !== null || levels.titleForLevel(3).name !== 'Cao Thủ' || levels.titleForLevel(15).name !== 'Huyền Thoại')
    throw new Error('danh hieu theo cap sai');
  const titleRoles = new Map();
  const heldRoles = new Set();
  const dmLevel = [];
  const fakeLevelMember = { id:'lv1', guild:{ roles:{ cache:{ find:(fn)=>[...titleRoles.values()].find(fn) },
      create: async ({name})=>{ const r={id:'role-'+name,name}; titleRoles.set(r.id,r); return r; } } },
    roles:{ cache:{ has:(id)=>heldRoles.has(id) }, add:async(r)=>heldRoles.add(r.id), remove:async(r)=>heldRoles.delete(r.id) },
    send: async (t)=>dmLevel.push(t) };
  db.data.users.lv1 = { xp:800, checkin:{lastDate:'',streak:0,total:0} }; // cấp 2
  const lvRes = await levels.awardXp(fakeLevelMember, 'lv1', 100, 'test'); // 900 -> cấp 3
  if (!lvRes.leveled || lvRes.after !== 3 || !heldRoles.has('role-Cao Thủ') || dmLevel.length !== 1 || !dmLevel[0].includes('Cao Thủ'))
    throw new Error('thang cap DM + danh hieu sai');

  const welcomeSvc = require('../src/services/welcome');
  const refOk126 = await welcomeSvc.formatUserRef({ members:{ fetch: async (id)=>({ user:{ tag:'nick#1' } }) } }, '123');
  if (!refOk126.includes('<@123>') || !refOk126.includes('nick#1')) throw new Error('formatUserRef fetch duoc sai');
  const refBad126 = await welcomeSvc.formatUserRef({ members:{ fetch: async ()=>{ throw new Error('Unknown Member'); } },
    client:{ users:{ fetch: async ()=>{ throw new Error('Unknown User'); } } } }, '456', 'nick-cu');
  if (refBad126 !== 'nick-cu (456)' || refBad126.includes('<@')) throw new Error('formatUserRef hong phai chu thuong: ' + refBad126);
  ok('0.1.26 (chịu thua 2 người khác nhau đóng ván không tính lượt, vòng quay 1 lần/ngày XP/giftcode, mốc mời 5/10/20 thưởng 1 lần, thăng cấp DM + danh hiệu, mention invite fetch/tag/chữ thường)');

  console.log('\nTẤT CẢ ' + pass + ' MỤC KIỂM TRA ĐỀU QUA');
})().catch((e) => { console.error(e); process.exit(1); });
