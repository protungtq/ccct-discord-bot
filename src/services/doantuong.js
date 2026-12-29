'use strict';
// Mini game Đoán tướng Tam Quốc: danh sách tướng (tên tiếng Việt chuẩn)
// + chuẩn hóa đáp án (hoa/thường, có dấu/không dấu, khoảng trắng) để so
// khớp. Vẫn phải đúng chính tả: sau chuẩn hóa phải trùng khít từng chữ.

const GENERALS = [
  // Thục Hán
  'Lưu Bị', 'Lưu Thiện', 'Quan Vũ', 'Trương Phi', 'Triệu Vân', 'Mã Siêu',
  'Hoàng Trung', 'Gia Cát Lượng', 'Bàng Thống', 'Pháp Chính', 'Từ Thứ',
  'Mã Lương', 'Mã Tắc', 'Liêu Hóa', 'Ngụy Diên', 'Khương Duy', 'Quan Hưng',
  'Trương Bào', 'Quan Bình', 'Châu Thương', 'Mi Trúc', 'Mi Phương', 'Tôn Càn',
  'Giản Ung', 'Lưu Phong', 'Mạnh Đạt', 'Lý Nghiêm', 'Ngô Ý', 'Vương Bình',
  'Mã Đại', 'Trương Dực', 'Hướng Sủng', 'Phí Y', 'Tưởng Uyển', 'Đổng Doãn',
  'Trần Chấn', 'Y Tịch', 'Lưu Ba', 'Hoàng Quyền', 'Tần Mật', 'Trương Nhiệm',
  'Nghiêm Nhan', 'Lôi Đồng', 'Ngô Lan', 'Trần Đáo', 'Phó Thiêm', 'La Hiến',
  'Hoắc Tuấn', 'Đặng Chi', 'Dương Nghi', 'Hứa Tĩnh', 'Bành Dạng', 'Liêu Lập',
  'Trương Tùng', 'Mạnh Hoạch', 'Chúc Dung', 'Hoàng Nguyệt Anh', 'Cam Phu Nhân',
  // Tào Ngụy
  'Tào Tháo', 'Tào Phi', 'Tào Duệ', 'Tào Thực', 'Tào Chương', 'Tào Nhân',
  'Tào Hồng', 'Tào Thuần', 'Tào Hưu', 'Tào Chân', 'Tào Sảng', 'Hạ Hầu Đôn',
  'Hạ Hầu Uyên', 'Hạ Hầu Bá', 'Hạ Hầu Huyền', 'Trương Liêu', 'Trương Cáp',
  'Từ Hoảng', 'Nhạc Tiến', 'Vu Cấm', 'Lý Điển', 'Điển Vi', 'Hứa Chử',
  'Bàng Đức', 'Văn Sính', 'Tàng Bá', 'Chu Linh', 'Quách Gia', 'Tuân Úc',
  'Tuân Du', 'Giả Hủ', 'Trình Dục', 'Mãn Sủng', 'Mao Giới', 'Lưu Diệp',
  'Tưởng Tế', 'Trần Quần', 'Hoa Hâm', 'Vương Lãng', 'Chung Diêu', 'Tư Mã Ý',
  'Tư Mã Sư', 'Tư Mã Chiêu', 'Tư Mã Viêm', 'Đặng Ngải', 'Chung Hội',
  'Trần Thái', 'Quách Hoài', 'Tôn Lễ', 'Vương Cơ', 'Cổ Quỳ', 'Hác Chiêu',
  'Trương Hổ', 'Nhạc Lâm', 'Văn Ương', 'Khiên Chiêu', 'Điền Dự', 'Lữ Kiền',
  'Lý Thông', 'Ngưu Kim', 'Văn Khâm', 'Gia Cát Đản', 'Chân Cơ',
  'Thái Văn Cơ', 'Vương Nguyên Cơ', 'Trương Xuân Hoa', 'Biện Thị',
  // Đông Ngô
  'Tôn Kiên', 'Tôn Sách', 'Tôn Quyền', 'Tôn Hạo', 'Tôn Hưu', 'Tôn Lượng',
  'Tôn Đăng', 'Tôn Hòa', 'Tôn Bá', 'Chu Du', 'Lỗ Túc', 'Lã Mông', 'Lục Tốn',
  'Lục Kháng', 'Trình Phổ', 'Hoàng Cái', 'Hàn Đương', 'Tổ Mậu', 'Chu Thái',
  'Tưởng Khâm', 'Chu Nhiên', 'Lăng Thống', 'Cam Ninh', 'Thái Sử Từ',
  'Đinh Phụng', 'Từ Thịnh', 'Phan Chương', 'Chu Hoàn', 'Toàn Tông', 'Chu Trị',
  'Bộ Chất', 'Trương Chiêu', 'Trương Hoành', 'Cố Ung', 'Gia Cát Cẩn',
  'Gia Cát Khác', 'Ngu Phiên', 'Lạc Thống', 'Trương Ôn', 'Tôn Thiệu',
  'Thi Tích', 'Lục Khải', 'Tôn Tuấn', 'Tôn Lâm', 'Tôn Thượng Hương',
  'Đại Kiều', 'Tiểu Kiều', 'Bộ Luyện Sư', 'Ngô Quốc Thái',
  // Quần hùng / cuối Hán
  'Đổng Trác', 'Lữ Bố', 'Điêu Thuyền', 'Lý Giác', 'Phàn Trù', 'Trương Tế',
  'Hoa Hùng', 'Viên Thiệu', 'Viên Thuật', 'Viên Đàm', 'Viên Hi', 'Viên Thượng',
  'Nhan Lương', 'Văn Xú', 'Điền Phong', 'Thẩm Phối', 'Phùng Kỷ',
  'Quách Đồ', 'Hứa Du', 'Tân Bình', 'Tân Bì', 'Cao Lãm', 'Thuần Vu Quỳnh',
  'Lưu Biểu', 'Thái Mạo', 'Trương Doãn', 'Hoàng Tổ', 'Khoái Lương',
  'Khoái Việt', 'Công Tôn Toản', 'Công Tôn Khang', 'Công Tôn Uyên',
  'Lưu Ngu', 'Mã Đằng', 'Hàn Toại', 'Mã Hưu', 'Mã Thiết', 'Trương Lỗ',
  'Trương Vệ', 'Dương Tùng', 'Diêm Phố', 'Lưu Chương', 'Lưu Yên', 'Sĩ Nhiếp',
  'Trương Mạc', 'Trương Siêu', 'Trần Cung', 'Cao Thuận', 'Hầu Thành',
  'Tống Hiến', 'Ngụy Tục', 'Tôn Quan', 'Doãn Lễ', 'Khổng Dung', 'Đào Khiêm',
  'Vương Doãn', 'Lư Thực', 'Hoàng Phủ Tung', 'Chu Tuấn', 'Hà Tiến', 'Hà Miêu',
  'Đinh Nguyên', 'Bảo Tín', 'Kiều Mạo', 'Viên Di', 'Hàn Phức', 'Lưu Đại',
  'Trương Dương', 'Dương Phụng', 'Hàn Tiêm', 'Lý Nhạc', 'Quách Thái',
  'Trương Giác', 'Trương Lương', 'Trình Viễn Chí', 'Đặng Mậu',
  'Quản Hợi', 'Bùi Nguyên Thiệu',
];

// Chuẩn hóa để so đáp án: bỏ dấu tiếng Việt, đ -> d, chữ thường,
// gộp khoảng trắng thừa. KHÔNG sửa chính tả: sai 1 chữ là sai.
function normalizeName(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Đúng khi trùng khít sau chuẩn hóa; chấp nhận thêm dạng viết dính
// (không khoảng trắng) cho tiện gõ, vẫn phải đủ và đúng từng chữ.
function isCorrectGuess(guess, answer) {
  const g = normalizeName(guess);
  const a = normalizeName(answer);
  if (!g || !a) return false;
  return g === a || g.replace(/ /g, '') === a.replace(/ /g, '');
}

// Tin nhắn có CHỨA đúng tên tướng trong câu không (0.1.24): VD đáp án
// "Phan Chương", mem chat "Phan Chương thì sao" hay "phan chuong dung
// khong?" vẫn tính đoán đúng. So theo TỪ nguyên vẹn liên tiếp sau chuẩn
// hóa (hoa/thường, có dấu/không dấu) nên ranh giới từ rõ ràng: sai chính
// tả, dính thêm chữ ("Phan Chuongg", "xphan chuong") đều không tính.
// Dấu câu quanh tên ("Phan Chương?", "(Phan Chương)") được bỏ khi tách từ.
// Viết dính cả tên trong câu ("phanchuong thi sao") cũng tính.
function containsCorrectGuess(content, answer) {
  const words = normalizeName(content)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean);
  const answerWords = normalizeName(answer).split(' ').filter(Boolean);
  if (!words.length || !answerWords.length) return false;
  if (words.includes(answerWords.join(''))) return true;
  for (let i = 0; i + answerWords.length <= words.length; i++) {
    if (answerWords.every((w, j) => words[i + j] === w)) return true;
  }
  return false;
}

// Tin nhắn có phải một lượt đoán tên tướng không: 2-4 từ, chỉ chữ cái
// và khoảng trắng (chat câu dài, link, emoji, số... không tính là đoán).
function looksLikeGuess(content) {
  const t = String(content || '').trim();
  if (!t || t.length > 40) return false;
  if (!/^[\p{L}]+(?:\s+[\p{L}]+){1,3}$/u.test(t)) return false;
  return true;
}

function firstLetter(name) {
  return String(name || '').trim().charAt(0).toUpperCase();
}

function wordCount(name) {
  return String(name || '').trim().split(/\s+/).filter(Boolean).length;
}

// Gợi ý theo số lượt đoán sai của ván: sai lần 1 -> chữ cái đầu,
// sai lần 2 -> số từ, sai các lần sau -> nhắc lại cả 2 gợi ý.
function hintForWrongCount(name, wrongCount) {
  const letter = 'Gợi ý 1: tên tướng bắt đầu bằng chữ **' + firstLetter(name) + '**';
  const words = 'Gợi ý 2: tên tướng gồm **' + wordCount(name) + ' từ**';
  if (wrongCount <= 1) return letter + '.';
  if (wrongCount === 2) return words + '.';
  return letter + '. ' + words + '.';
}

// 0.1.26: bình luận đúng "chịu thua" (hoa/thường, có/không dấu, dấu câu quanh) để xin đóng ván.
function isSurrender(content){return normalizeName(content).replace(/[^a-z0-9]+/g,' ').trim()==='chiu thua';}

// 0.1.25: mỗi ván tối đa 10 lượt đoán sai, hết lượt tự kết thúc.
const MAX_WRONG = 10;

function pickRandom(exclude) {
  const pool = exclude ? GENERALS.filter((g) => g !== exclude) : GENERALS;
  return pool[Math.floor(Math.random() * pool.length)];
}

module.exports = {
  GENERALS,
  MAX_WRONG,
  normalizeName,
  isCorrectGuess,
  containsCorrectGuess,
  isSurrender,
  looksLikeGuess,
  firstLetter,
  wordCount,
  hintForWrongCount,
  pickRandom,
};
