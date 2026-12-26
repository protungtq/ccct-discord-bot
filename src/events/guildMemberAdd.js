'use strict';
const { Events } = require('discord.js');
const db = require('../database');
const config = require('../config');
const { embed } = require('../utils');
const { assignNewbieRole } = require('../services/verify');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member, client) {
    // --- Gán credit mời bạn: đối chiếu invites trước/sau ---
    try {
      const cached = client.inviteCache && client.inviteCache.get(member.guild.id);
      const now = await member.guild.invites.fetch();
      if (cached) {
        const used = now.find((inv) => (cached.get(inv.code) || 0) < inv.uses);
        if (used && used.inviter && !used.inviter.bot) {
          const rec = db.user(member.id);
          rec.invitedBy = used.inviter.id;
          db.user(used.inviter.id).invites += 1;
          db.save();
        }
      }
      if (client.inviteCache) {
        client.inviteCache.set(member.guild.id, new Map(now.map((i) => [i.code, i.uses])));
      }
    } catch (e) {
      // Không có quyền đọc invites thì bỏ qua, không chặn welcome
    }

    // --- Autorole Tân binh (thay Carl-bot/Đại Kiều) ---
    await assignNewbieRole(member);

    // --- Tin nhắn chào mừng: MỘT tin duy nhất, gộp phần cổng xác minh
    // của Đại Kiều với phần giới thiệu của Điêu Thuyền (gom bot 0.1.9) ---
    let channel = null;
    if (config.welcomeChannelId) channel = member.guild.channels.cache.get(config.welcomeChannelId);
    if (!channel) {
      channel =
        member.guild.systemChannel ||
        member.guild.channels.cache.find(
          (c) => c.isTextBased() && /(chao-mung|welcome|chem-gio|thong-bao)/i.test(c.name)
        );
    }
    if (channel && channel.isTextBased()) {
      const noiQuy = member.guild.channels.cache.find(
        (c) => c.isTextBased() && /(^|-)noi-quy$/.test(c.name)
      );
      const hoTro = member.guild.channels.cache.find(
        (c) => c.isTextBased() && /(^|-)(ho-tro|hoi-dap)$/.test(c.name)
      );
      const e = embed(
        'Chào mừng thành viên mới!',
        'Chào mừng ' +
          member.toString() +
          ' đến với Chủ Công Cứu Thành!! 🏯\n' +
          'Bạn đang là **Tân binh** — ghé ' +
          (noiQuy ? noiQuy.toString() : 'kênh nội quy') +
          ' đọc luật và bấm ✅ xác nhận để được phong **Quân sĩ**, mở toàn bộ kênh nhé.\n' +
          'Lên Quân sĩ rồi thì nhớ /diemdanh mỗi ngày để tích XP lên cấp, đua top mời bạn và săn giftcode. ' +
          'Thắc mắc gì cứ qua ' +
          (hoTro ? hoTro.toString() : 'kênh hỗ trợ') +
          ' hoặc mở ticket, đội Mưu sĩ trực hỗ trợ mỗi ngày. Chúc bạn cứu thành vui vẻ! 🔥',
        0x57f287
      ).setThumbnail(member.user.displayAvatarURL());
      channel.send({ embeds: [e] }).catch(() => {});
    }
  },
};
