'use strict';
const { Events } = require('discord.js');

// Link bị xóa tay: KHÔNG chụp lại ngay — giữ bản chụp cũ để nếu đây là
// link dùng 1 lần vừa bị dùng hết, detectUsedInvite còn nhận ra mã đã
// biến mất mà ghi credit. Bản chụp sẽ tự làm mới ở lần member vào sau.
module.exports = {
  name: Events.InviteDelete,
  execute() {},
};
