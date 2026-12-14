// Errors on the join_room path are sent before the socket has a room, so they must use the
// language the joining client sends (or the target room's language), not always Chinese (zh).
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, connect } = require('./helpers/server');

const en = require('../lang/server-en.js');
const zh = require('../lang/server-zh.js');

test('join_room errors are in the joining client\'s language', async () => {
  const srv = await startServer();
  const clients = [];
  const open = async () => { const c = await connect(srv); clients.push(c); return c; };
  try {
    // Unknown room: nothing to fall back on but the client's own language
    const lost = await open();
    lost.send('join_room', { roomId: 'NOPE', lang: 'en' });
    const notFound = await lost.waitFor('error');
    assert.equal(notFound.code, 'ROOM_NOT_FOUND');
    assert.equal(notFound.message, en.room_not_found);

    lost.send('join_room', { roomId: 'NOPE', lang: 'zh' });
    assert.equal((await lost.waitFor('error')).message, zh.room_not_found);

    // Full room created in Chinese (zh): a client that sends English (en) is told in English
    const host = await open();
    host.send('create_room', { game: 'tictactoe', lang: 'zh' });
    const created = await host.waitFor('room_created');
    const guest = await open();
    guest.send('join_room', { roomId: created.roomId, lang: 'en' });
    await guest.waitFor('room_joined');

    const late = await open();
    late.send('join_room', { roomId: created.roomId, lang: 'en' });
    assert.equal((await late.waitFor('error')).message, en.room_full);

    // Full room created in English, client sends no lang: use the room's language
    const host2 = await open();
    host2.send('create_room', { game: 'tictactoe', lang: 'en' });
    const created2 = await host2.waitFor('room_created');
    const guest2 = await open();
    guest2.send('join_room', { roomId: created2.roomId, lang: 'en' });
    await guest2.waitFor('room_joined');

    const noLang = await open();
    noLang.send('join_room', { roomId: created2.roomId });
    assert.equal((await noLang.waitFor('error')).message, en.room_full);
  } finally {
    await Promise.all(clients.map(c => c.close()));
    await srv.stop();
  }
});

test('create_room errors are in the creator\'s language', async () => {
  const srv = await startServer();
  let c;
  try {
    c = await connect(srv);
    c.send('create_room', { game: 'no-such-game', lang: 'en' });
    assert.equal((await c.waitFor('error')).message, en.invalid_game_type);
    c.send('create_room', { game: 'no-such-game', lang: 'zh' });
    assert.equal((await c.waitFor('error')).message, zh.invalid_game_type);
  } finally {
    if (c) await c.close();
    await srv.stop();
  }
});
