'use strict';
const { SlashCommandBuilder } = require('discord.js');
const { embed, respond } = require('../utils');

module.exports = {
  deferEphemeral: true,
  data: new SlashCommandBuilder().setName('trogiup').setDescription('Danh sách lệnh của bot'),
  async execute(interaction) {
    const e = embed('Lệnh của bot CCCT', 'Bot trả lời riêng tư (chỉ bạn thấy) để không spam chat chung; giveaway/thông báo sự kiện vẫn đăng công khai ở kênh chỉ định.', 0x5865f2).addFields(
      { name: '/diemdanh', value: 'Điểm danh mỗi ngày, giữ chuỗi nhận XP' },
      { name: '/rank', value: 'Xem level, XP, chuỗi điểm danh, lượt mời của bạn' },
      { name: '/top', value: 'Bảng xếp hạng XP / mời bạn / điểm danh' },
      { name: '/giftcode nhan', value: 'Nhận giftcode (mỗi người 1 mã)' },
      { name: '/moiban cuatoi', value: 'Xem bạn đã mời được bao nhiêu thành viên (mốc 5/10/20 thưởng XP)' },
      { name: '/vongquay', value: 'Vòng quay may mắn 1 lần/ngày: XP hoặc giftcode' },
      { name: '/xoachat (Admin)', value: 'Xóa sạch tin nhắn của một thành viên (quét trước, bấm xác nhận mới xóa, mặc định giữ tin ghim)' },
      { name: 'Giveaway', value: 'Bấm nút Tham gia ở bài giveaway (Quân sĩ trở lên) để ghi danh quay thưởng' },
      { name: 'Ticket', value: 'Nhấn nút Mở ticket ở #báo-cáo-sự-cố để liên hệ BQT / hợp tác' },
      { name: 'Game đoán số', value: 'Khi Admin mở ván, chat con số để đoán - trúng nhận 100 XP; 2 người khác nhau "chịu thua" thì đóng ván' },
      { name: 'Game đoán tướng', value: 'Khi Admin mở ván, chat tên tướng Tam Quốc để đoán (không dấu cũng được, đúng chính tả) - trúng nhận 100 XP' }
    );
    return respond(interaction, { embeds: [e], ephemeral: true });
  },
};
