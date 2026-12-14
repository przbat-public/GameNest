// game_state 里每个客户端的 yourTurn 标记，以及 /api/share-url。
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const WebSocket = require('ws');

const { startServer: startTestServer } = require('./helpers/server');

let PORT = 0; // assigned per server by tests/helpers/server.js (PORT=0, free port)
const delay = ms => new Promise(r => setTimeout(r, ms));

function getJson(path) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, res => {
      let body = '';
      res.on('data', d => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
}

test('yourTurn in game_started and /api/share-url', async () => {
  const testServer = await startTestServer();
  PORT = testServer.port;
  const srv = testServer.child;
  try {

    const msgs = [];
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    ws.on('message', raw => msgs.push(JSON.parse(raw.toString())));
    await new Promise(r => ws.on('open', r));
    const send = o => ws.send(JSON.stringify(o));

    send({ type: 'create_room', data: { game: 'flightchess', lang: 'zh' } });
    await delay(150);
    send({ type: 'add_bot' });
    await delay(100);
    send({ type: 'player_ready' });
    await delay(100);
    send({ type: 'start_game' });
    await delay(300);

    const started = msgs.find(m => m.type === 'game_started');
    assert.ok(started, 'game_started received');
    assert.equal(typeof started.yourTurn, 'boolean');
    const created = msgs.find(m => m.roomId || m.room);
    const roomId = created && (created.roomId || created.room);
    assert.ok(roomId, 'room id known');
    ws.close();

    const ok = await getJson('/api/share-url?room=' + encodeURIComponent(roomId));
    assert.equal(ok.status, 200);
    const url = JSON.parse(ok.body).url;
    const parsed = new URL(url);
    assert.equal(parsed.protocol, 'http:');
    assert.equal(parsed.pathname, '/');
    assert.equal(parsed.searchParams.get('room'), roomId);
    const bad = await getJson('/api/share-url?room=' + encodeURIComponent('a/b'));
    assert.equal(bad.status, 400);
  } finally {
    srv.kill();
  }
});
