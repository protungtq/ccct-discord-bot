'use strict';
const { SlashCommandBuilder } = require('discord.js');
const db = require('../database');
const { embed, isAdmin, respond } = require('../utils');
const doantuong = require('../services/doantuong');

module.exports = {
  // Mở/hủy ván là thông báo công khai của kênh; lỗi quyền, kênh đã có
  // ván hoặc không có ván để hủy thì trả riêng tư. Chọn defer đúng từ đầu.
  deferEphemeral(interaction) {
    if (!isAdmin(interaction.member)) return true;
    const game = db.data.games[interaction.channelId];
    const sub = interaction.options.getSubcommand();
    if (sub === 'batdau') return !!game;
    return !game || game.type !== 'doantuong';
  },
  data: new SlashCommandBuilder()
    .setName('doantuong')
    .setDescription('Mini game đoán tướng Tam Quốc (Admin)')
    .addSubcommand((s) =>
      s.setName('batdau').setDescription('Bắt đầu ván đoán tướng tại kênh này')
    )
    .addSubcommand((s) => s.setName('ketthuc').setDescription('Hủy ván đoán tướng đang chơi tại kênh này')),
  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      return respond(interaction, { content: 'Lệnh này chỉ dành cho Admin/Mod.', ephemeral: true });
    }
    const sub = interaction.options.getSubcommand();
    const game = db.data.games[interaction.channelId];
    if (sub === 'batdau') {
      if (game) {
        return respond(interaction, {
          content: 'Kênh này đang có ván ' + (game.type === 'doantuong' ? 'đoán tướng' : 'đoán số') +
            ' chưa kết thúc. Hủy ván cũ trước đã nhé.',
          ephemeral: true,
        });
      }
      const answer = doantuong.pickRandom();
      db.data.games[interaction.channelId] = {
        type: 'doantuong',
        answer,
        wrongCount: 0,
        guesses: [],
        surrenderedBy: [],
        startedBy: interaction.user.id,
        startedAt: Date.now(),
      };
      db.save();
      return respond(interaction, {
        embeds: [
          embed(
            'Game đoán tướng Tam Quốc bắt đầu!',
            'Bot đã chọn ngẫu nhiên **1 vị tướng Tam Quốc**. Chat **tên tướng** vào kênh này để đoán ' +
              '(chấp nhận chữ hoa/thường, có dấu hoặc không dấu, tên nằm trong câu như "… thì sao?" ' +
              'vẫn tính, nhưng phải đúng chính tả).\n' +
              'Gợi ý: tên tướng bắt đầu bằng chữ **' + doantuong.firstLetter(answer) + '**, gồm **' + doantuong.wordCount(answer) + ' từ**. Đoán sai bot chỉ thả ❌, không rep từng comment. Mỗi ván tối đa **10 lượt đoán sai**, ' +
              'hết lượt ván tự kết thúc và công bố đáp án. Có **2 người khác nhau** bình luận "chịu thua" ván cũng tự đóng. Đoán đúng nhận **100 XP**!',
            0xf59e0b
          ),
        ],
      });
    }
    if (sub === 'ketthuc') {
      if (!game || game.type !== 'doantuong') {
        return respond(interaction, { content: 'Kênh này không có ván đoán tướng nào.', ephemeral: true });
      }
      const answer = game.answer;
      delete db.data.games[interaction.channelId];
      db.save();
      return respond(interaction, 'Đã hủy ván đoán tướng. Đáp án là **' + answer + '**.');
    }
  },
};
