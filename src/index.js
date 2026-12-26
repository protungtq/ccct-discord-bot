'use strict';
const fs = require('fs');
const path = require('path');
const { Client, Collection, GatewayIntentBits, Partials } = require('discord.js');
const config = require('./config');

if (!config.token) {
  console.error('[bot] Chưa có DISCORD_TOKEN trong .env - xem README.md để setup.');
  process.exit(1);
}

// 0.1.14: nếu Developer Portal chưa bật intent đặc quyền (Server Members /
// Message Content) thì Discord TỪ CHỐI đăng nhập (DisallowedIntents) và bot
// offline hoàn toàn: không chào mem mới, không phong Quân sĩ. Bản này tự
// hạ intent để bot vẫn online (cổng tick chạy qua quét định kỳ), đồng thời
// log rõ cần bật công tắc nào trong Developer Portal > Bot.
const INTENT_SETS = [
  {
    label: 'đầy đủ',
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildInvites,
      GatewayIntentBits.GuildMessageReactions,
    ],
  },
  {
    label: 'bỏ MessageContent (bật "Message Content Intent" trong Developer Portal > Bot để khôi phục)',
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildInvites,
      GatewayIntentBits.GuildMessageReactions,
    ],
  },
  {
    label: 'bỏ cả GuildMembers (bật "Server Members Intent" + "Message Content Intent" trong Developer Portal > Bot; chào mem mới sẽ chậm theo vòng quét)',
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildInvites,
      GatewayIntentBits.GuildMessageReactions,
    ],
  },
];

function buildClient(intents) {
  const client = new Client({
    intents,
    partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.User, Partials.GuildMember],
  });
  client.commands = new Collection();
  const cmdDir = path.join(__dirname, 'commands');
  for (const file of fs.readdirSync(cmdDir).filter((f) => f.endsWith('.js'))) {
    const cmd = require(path.join(cmdDir, file));
    if (cmd.data && cmd.execute) client.commands.set(cmd.data.name, cmd);
  }
  const evDir = path.join(__dirname, 'events');
  for (const file of fs.readdirSync(evDir).filter((f) => f.endsWith('.js'))) {
    const ev = require(path.join(evDir, file));
    if (ev.once) client.once(ev.name, (...args) => ev.execute(...args, client));
    else client.on(ev.name, (...args) => ev.execute(...args, client));
  }
  return client;
}

async function login() {
  for (let i = 0; i < INTENT_SETS.length; i++) {
    const set = INTENT_SETS[i];
    const client = buildClient(set.intents);
    try {
      await client.login(config.token);
      console.log('[bot] Đăng nhập với intent: ' + set.label);
      return client;
    } catch (e) {
      const msg = String((e && e.message) || e);
      console.error('[bot] Đăng nhập thất bại (' + set.label + '): ' + msg);
      try { client.destroy(); } catch (_) {}
      if (/invalid token|token.*invalid/i.test(msg)) {
        console.error('[bot] ⚠️ TOKEN SAI/ĐÃ BỊ RESET: cập nhật DISCORD_TOKEN mới trên Botkeep (token lấy ở Developer Portal > Bot). Bot sẽ offline cho tới khi token đúng.');
        process.exit(1);
      }
      if (!/disallowed intent/i.test(msg)) throw e;
      console.error('[bot] ⚠️ Developer Portal chưa bật intent đặc quyền, thử bộ intent thấp hơn...');
    }
  }
  console.error('[bot] Không đăng nhập được với bất kỳ bộ intent nào.');
  process.exit(1);
}

login().catch((e) => {
  console.error('[bot] Lỗi đăng nhập không cứu được: ' + ((e && e.message) || e));
  process.exit(1);
});
