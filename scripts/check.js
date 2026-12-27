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
      !text.includes('Bạn đang là **Tân binh**') || !text.includes('#noi-quy') ||
      !text.includes('bấm ✅ xác nhận để được phong **Quân sĩ**') ||
      !text.includes('#hoi-dap') || !text.includes('đội Mưu sĩ trực hỗ trợ mỗi ngày'))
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
  ok('chào mừng riêng tư (DM -> kênh riêng khi DM khóa -> nhật ký admin, không chat chung)');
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
  // lần 1 defer công khai -> editReply; lần 2 cùng ngày deferEphemeral()
  // phải chọn ephemeral ngay từ đầu -> editReply riêng, TUYỆT ĐỐI không
  // followUp/deleteReply (đường làm tin biến mất ở 0.1.15), XP cộng 1 lần.
  const ddDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccct-dd-'));
  db.file = path.join(ddDir, 'db.json');
  db.data = { users: {}, giftcodes: [], claims: {}, games: {}, tickets: {}, giftcodeRoles: {} };
  const diemdanh = require('../src/commands/diemdanh');
  if (typeof diemdanh.deferEphemeral !== 'function')
    throw new Error('/diemdanh phải khai deferEphemeral dạng hàm chọn theo trạng thái');
  const ddClient = { commands: new Map([['diemdanh', diemdanh]]) };
  it = fakeInteraction({});
  if (diemdanh.deferEphemeral(it) !== false)
    throw new Error('chưa điểm danh hôm nay phải defer công khai');
  await interactionCreate.execute(it, ddClient);
  const xp1 = db.data.users['u-diemdanh'].xp;
  if (kinds(it) !== 'deferReply,editReply' || it.ephemeral || !(xp1 > 0))
    throw new Error('/diemdanh lần 1 sai: ' + kinds(it) + ' ephemeral=' + it.ephemeral);
  it = fakeInteraction({});
  if (diemdanh.deferEphemeral(it) !== true)
    throw new Error('đã điểm danh hôm nay phải defer ephemeral ngay từ đầu');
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
  console.log('\nTẤT CẢ ' + pass + ' MỤC KIỂM TRA ĐỀU QUA');
})().catch((e) => { console.error(e); process.exit(1); });
