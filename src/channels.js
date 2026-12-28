'use strict';
// Mapping kênh Discord CCCT (0.1.21, cấu trúc bố chỉnh 28/12/2026).
// Nhận diện linh hoạt theo tên chuẩn hóa bỏ dấu/emoji, giữ tên cũ làm
// fallback để đổi tên kênh không gãy bot. Env *_CHANNEL_ID vẫn thắng.
function normalizeName(s) {
  return String(s || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function nameMatches(channel, names) {
  if (!channel) return false;
  const n = normalizeName(channel.name);
  return names.some((x) => n === x || n.startsWith(x + '-') || n.endsWith('-' + x) || n.includes('-' + x + '-'));
}
function textChannels(guild) {
  if (!guild || !guild.channels || !guild.channels.cache) return [];
  const cache = guild.channels.cache;
  let all = [];
  if (typeof cache.values === 'function') all = [...cache.values()];
  else if (typeof cache.forEach === 'function') cache.forEach((c) => all.push(c));
  return all.filter((c) => c && (!c.isTextBased || c.isTextBased()));
}
function findByNames(guild, names) {
  const list = textChannels(guild);
  if (!list.length && guild && guild.channels && guild.channels.cache &&
      typeof guild.channels.cache.find === 'function') {
    for (const name of names) {
      const hit = guild.channels.cache.find((c) => nameMatches(c, [name]));
      if (hit) return hit;
    }
    return null;
  }
  for (const name of names) {
    const hit = list.find((c) => nameMatches(c, [name]));
    if (hit) return hit;
  }
  return null;
}
function findById(guild, id) {
  if (!id || !guild || !guild.channels || !guild.channels.cache) return null;
  const c = guild.channels.cache.get(id);
  return c && (!c.isTextBased || c.isTextBased()) ? c : null;
}
// Cổng ✅: #quy-tắc-kênh (mới), fallback #noi-quy cũ.
const VERIFY_NAMES = ['quy-tac-kenh', 'noi-quy', 'quy-tac'];
const isVerifyChannelName = (c) => nameMatches(c, VERIFY_NAMES);
// Nhật ký mod/invite/sao lưu/ticket: #quản-trị (ADMINISTRATION), fallback mod-chat.
const MOD_NAMES = ['quan-tri', 'mod-chat', 'mod-log', 'admin-log'];
const findModChannelByName = (g) => findByNames(g, MOD_NAMES);
// Hỗ trợ chung (chào DM trỏ tới): #báo-cáo-sự-cố (HELP), fallback ho-tro/hoi-dap.
const SUPPORT_NAMES = ['bao-cao-su-co', 'ho-tro', 'hoi-dap', 'van-de-thuong-gap'];
const findSupportChannel = (g) => findByNames(g, SUPPORT_NAMES);
// Ticket 0.1.21: CHỈ #🙋báo-cáo-sự-cố (emoji/dấu tùy ý, chuẩn hóa bỏ dấu).
// Không fallback ho-tro/hoi-dap: panel + nút mở ticket ở kênh khác bị chặn.
const TICKET_NAMES = ['bao-cao-su-co'];
const isTicketChannel = (c) => Boolean(c) && normalizeName(c.name) === 'bao-cao-su-co';
const findTicketChannel = (g) => findByNames(g, TICKET_NAMES);
// Sự kiện/giveaway: kênh tên sự kiện/giveaway, hoặc kênh text đầu tiên
// trong danh mục SỰ KIỆN VÀ PHÚC LỢI; không có thì null (dùng kênh hiện tại).
function findEventChannel(guild) {
  const byName = findByNames(guild, ['su-kien', 'giveaway', 'phuc-loi', 'event']);
  if (byName) return byName;
  const list = textChannels(guild);
  const cats = list.filter((c) => c.type === 4 || (c.parent && c.parent.name));
  const inCat = list.find((c) => c.parent && /su-kien|phuc-loi/.test(normalizeName(c.parent.name)));
  if (inCat) return inCat;
  // parentId + danh mục trong cache (mock/real đều có thể)
  const cat = cats.find((c) => /su-kien|phuc-loi/.test(normalizeName(c.name)));
  if (cat) return list.find((c) => c.parentId === cat.id) || null;
  return null;
}
// Thông báo công khai: #tin-mới (MAIN), fallback #thông-báo/#thong-bao.
const findNewsChannel = (g) => findByNames(g, ['tin-moi', 'thong-bao']);
module.exports = { normalizeName, nameMatches, findByNames, findById,
  VERIFY_NAMES, isVerifyChannelName, MOD_NAMES, findModChannelByName,
  SUPPORT_NAMES, findSupportChannel, TICKET_NAMES, isTicketChannel, findTicketChannel, findEventChannel, findNewsChannel };
