// PORT=0 must give each test server its own free port (tests can run in parallel,
// and `npm test` must not care whether a real GameNest already holds port 3000).
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, connect } = require('./helpers/server');

test('two servers started with PORT=0 get distinct real ports and both answer', async () => {
  const [a, b] = await Promise.all([startServer(), startServer()]);
  try {
    assert.ok(a.port > 0 && b.port > 0, 'real ports are reported, not 0');
    assert.notEqual(a.port, b.port);
    for (const s of [a, b]) {
      const res = await fetch(s.url + '/api/rooms');
      assert.equal(res.status, 200);
      assert.match(s.stdout, new RegExp(':' + s.port), 'banner shows the real port');
    }
    const c = await connect(a);
    c.send('create_room', { game: 'uno', lang: 'en' });
    const created = await c.waitFor('room_created');
    assert.ok(created.roomId, 'room created over the helper client');
    await c.close();
  } finally {
    await Promise.all([a.stop(), b.stop()]);
  }
});
