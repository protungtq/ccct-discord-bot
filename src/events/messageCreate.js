'use strict';
const { Events } = require('discord.js');
const db = require('../database');
const config = require('../config');
const { embed, isAdmin, modLog } = require('../utils');
const doantuong = require('../services/doantuong');
const levels = require('../services/levels');

const flood = new Map(); // userId -> [timestamps]
const guessCooldown = new Map(); // channelId:userId -> timestamp đoán tướng gần nhất

module.exports = {
  name: Events.MessageCreate,
  async execute(message) {
    if (message.author.bot || !message.guild) return;

    // --- Mini game đoán số: tin nhắn là một số nguyên trong kênh đang chơi ---
    const game = db.data.games[message.channelId];
    if (game && game.type === 'doanso' && /^\d+$/.test(message.content.trim())) {
      const guess = parseInt(message.content.trim(), 10);
      if (guess >= 1 && guess <= game.max) {
        if (guess === game.secret) {
          delete db.data.games[message.channelId];
          db.save();
          await levels.awardXp(message.member, message.author.id, 100, 'đoán số');
          await message.channel.send({
            embeds: [
              embed(
                'Đoán số: có người thắng!',
                message.author.toString() +
                  ' đã đoán đúng số bí mật **' +
                  game.secret +
                  '** và nhận 100 XP!',
                0xf59e0b
              ),
            ],
          });
        } else {
          await message
            .reply(guess < game.secret ? 'Số bí mật LỚN hơn ' + guess : 'Số bí mật NHỎ hơn ' + guess)
            .catch(() => {});
        }
        return;
      }
    }

    // --- Mini game đoán tướng Tam Quốc: chat tên tướng trong kênh đang chơi ---
    // 0.1.24: tên tướng nằm trong câu ("Phan Chương thì sao", "Phan Chương
    // đúng không?") vẫn tính đoán đúng. Câu dài/link không chứa đáp án thì
    // bỏ qua như chat thường, chỉ tin dạng tên tướng mới tính lượt đoán sai.
    // 0.1.26: 2 người KHÁC NHAU bình luận "chịu thua" -> tự đóng ván,
    // công bố đáp án, không tính lượt đoán sai.
    if (game && game.type === 'doantuong' && doantuong.isSurrender(message.content)) {
      game.surrenderedBy = Array.isArray(game.surrenderedBy) ? game.surrenderedBy : [];
      if (!game.surrenderedBy.includes(message.author.id)) game.surrenderedBy.push(message.author.id);
      if (game.surrenderedBy.length >= 2) {
        const answer = game.answer;
        delete db.data.games[message.channelId];
        db.save();
        await message.channel.send({ embeds: [embed('Đoán tướng: chịu thua!', 'Đã có **2 người chịu thua**. Đáp án là vị tướng **' + answer + '**. Ván chơi kết thúc.', 0xef4444)] });
      } else {
        // 0.1.27: người chịu thua đầu tiên chỉ thả reaction, không rep gây rác.
        db.save();
        await message.react('🏳️').catch(() => {});
      }
      return;
    }

    if (
      game &&
      game.type === 'doantuong' &&
      (doantuong.containsCorrectGuess(message.content, game.answer) ||
        doantuong.looksLikeGuess(message.content))
    ) {
      const correct = doantuong.containsCorrectGuess(message.content, game.answer);
      if (!correct) {
        const normalized = doantuong.normalizeName(message.content);
        game.guesses = Array.isArray(game.guesses) ? game.guesses : [];
        // Đoán trùng tên đã đoán trong ván: bỏ qua lặng lẽ, không tính lượt sai.
        if (game.guesses.includes(normalized)) return;
        // Chống spam đoán: mỗi người 1 lượt đoán mỗi 3 giây trong 1 kênh.
        const cdKey = message.channelId + ':' + message.author.id;
        const nowGuess = Date.now();
        if (nowGuess - (guessCooldown.get(cdKey) || 0) < 3000) return;
        guessCooldown.set(cdKey, nowGuess);
        game.guesses.push(normalized);
      }
      if (correct) {
        const answer = game.answer;
        delete db.data.games[message.channelId];
        db.save();
        await levels.awardXp(message.member, message.author.id, 100, 'đoán tướng');
        await message.channel.send({
          embeds: [
            embed(
              'Đoán tướng: có người thắng!',
              message.author.toString() +
                ' đã đoán đúng vị tướng **' +
                answer +
                '** và nhận 100 XP! Ván chơi kết thúc.',
              0xf59e0b
            ),
          ],
        });
      } else {
        game.wrongCount = (game.wrongCount || 0) + 1;
        const remaining = doantuong.MAX_WRONG - game.wrongCount;
        if (remaining <= 0) {
          // 0.1.25: hết 10 lượt đoán sai -> tự kết thúc ván, công bố đáp án.
          const answer = game.answer;
          delete db.data.games[message.channelId];
          db.save();
          await message.channel.send({
            embeds: [
              embed(
                'Đoán tướng: hết lượt!',
                'Đã hết **' + doantuong.MAX_WRONG + ' lượt đoán** mà chưa ai đoán đúng. ' +
                  'Đáp án là vị tướng **' + answer + '**. Ván chơi kết thúc.',
                0xef4444
              ),
            ],
          });
        } else {
          // 0.1.27: chỉ rep 2 đợt gợi ý đầu (sai lần 1: chữ cái đầu,
          // sai lần 2: số từ); các lượt sai sau chỉ thả ❌, không rep rác.
          db.save();
          if (game.wrongCount <= 2) {
            await message.reply('Chưa đúng rồi! ' + doantuong.hintForWrongCount(game.answer, game.wrongCount) + ' Còn **' + remaining + ' lượt đoán**.').catch(() => {});
          } else {
            await message.react('❌').catch(() => {});
          }
        }
      }
      return;
    }

    // --- Lọc link (khi bật) ---
    if (config.linkFilter && /https?:\/\//i.test(message.content) && !isAdmin(message.member)) {
      await message.delete().catch(() => {});
      modLog(message.guild, 'Đã xóa tin chứa link của ' + message.author.tag);
      return;
    }

    // --- Chống spam: >5 tin trong 5 giây -> timeout 60 giây ---
    const key = message.guild.id + ':' + message.author.id;
    const now = Date.now();
    const arr = (flood.get(key) || []).filter((t) => now - t < 5000);
    arr.push(now);
    flood.set(key, arr);
    if (arr.length > 5) {
      flood.delete(key);
      if (message.member && message.member.moderatable) {
        await message.member.timeout(60 * 1000, 'Spam tin nhắn').catch(() => {});
        modLog(message.guild, 'Timeout 60s ' + message.author.tag + ' vì spam');
      }
      return;
    }

    // --- XP theo tin nhắn (cooldown) ---
    const rec = db.user(message.author.id);
    if (now - rec.lastXpAt >= config.xpCooldownMs) {
      const [min, max] = config.xpPerMessage;
      const gained = Math.floor(min + Math.random() * (max - min + 1));
      rec.lastXpAt = now;
      await levels.awardXp(message.member, message.author.id, gained, 'chat');
    }
  },
};
