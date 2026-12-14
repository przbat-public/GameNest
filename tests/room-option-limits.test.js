'use strict';
// Room options come from the host's client and are copied into every game state and room_update.
// set_option must refuse values that freeze the server (bot search depth), flood every client
// (huge values) or break timers (setTimeout overflows at 2^31-1 ms), while the options the room
// UI sends keep working. create_room must not store an unknown or oversized lang on the room.
const test = require('node:test');
const assert = require('node:assert/strict');

const { startServer, connect } = require('./helpers/server');
const en = require('../lang/server-en');

const BIG = 900 * 1024;

async function hostRoom(srv, game, lang) {
  const host = await connect(srv);
  host.send('create_room', { game, lang: lang === undefined ? 'en' : lang });
  const created = await host.waitFor('room_created');
  return { host, created };
}

function preview(value) {
  const s = typeof value === 'string' ? JSON.stringify(value) : String(value);
  return s.length > 40 ? s.slice(0, 40) + '... (' + s.length + ' chars)' : s;
}

// Sends a set_option the server must refuse, then a harmless difficulty change whose room_update
// shows the room options right after the refused request.
let probes = 0;
async function expectRefused(host, key, value, messageKey, { prev, raw } = {}) {
  const from = host.msgs.length;
  if (raw) host.raw(raw);
  else host.send('set_option', { key, value });
  const difficulty = probes++ % 2 ? 'easy' : 'hard';
  host.send('set_option', { key: 'difficulty', value: difficulty });
  const update = await host.waitFor('room_update', { where: m => !!m.options && m.options.difficulty === difficulty });
  const replies = host.msgs.slice(from);
  const what = `set_option ${key}=${raw ? raw.slice(0, 80) : preview(value)}`;
  assert.ok(replies.some(m => m.type === 'error' && m.message === en[messageKey]),
    `${what} was not refused with "${messageKey}"; got ${replies.map(m => m.type).join(', ')}`);
  assert.ok(update.options[key] === prev, `${what} changed the room option to ${preview(update.options[key])}`);
  for (const m of replies) {
    assert.ok(JSON.stringify(m).length < 64 * 1024, `${what} broadcast a ${JSON.stringify(m).length} byte ${m.type}`);
  }
  return update;
}

async function expectAccepted(host, options) {
  const from = host.msgs.length;
  for (const [key, value] of Object.entries(options)) host.send('set_option', { key, value });
  const keys = Object.keys(options);
  const update = await host.waitFor('room_update', {
    where: m => !!m.options && keys.every(k => JSON.stringify(m.options[k]) === JSON.stringify(options[k])),
  });
  const errors = host.msgs.slice(from).filter(m => m.type === 'error');
  assert.deepEqual(errors, [], `options ${JSON.stringify(options).slice(0, 200)} were refused`);
  return update;
}

// The server is still responsive: /api/rooms answers within `ms`.
async function apiRoomsWithin(srv, ms) {
  const res = await fetch(srv.url + '/api/rooms', { signal: AbortSignal.timeout(ms) });
  assert.equal(res.status, 200);
  await res.json();
}

test('set_option refuses bot search overrides and the bot keeps its preset speed', async () => {
  const srv = await startServer();
  try {
    const { host } = await hostRoom(srv, 'connect4');
    await expectRefused(host, 'botDepth', 16, 'invalid_option');
    await expectRefused(host, 'botNodes', 50000000, 'invalid_option');

    host.send('add_bot');
    await host.waitFor('room_update', { where: m => (m.players || []).some(p => p.isBot) });
    host.send('player_ready');
    await host.waitFor('room_update', { where: m => m.phase === 'ready' });
    host.send('start_game');
    await host.waitFor('game_started');
    host.send('game_move', { col: 3 });
    // The bot answers with its preset depth, and HTTP stays responsive.
    await host.waitFor('game_state', { where: m => m.yourTurn === true, timeoutMs: 8000 });
    await apiRoomsWithin(srv, 2000);
    await host.close();
  } finally {
    await srv.stop();
  }
});

test('set_option refuses huge values and caps the total size of a room\'s options', async () => {
  const srv = await startServer();
  try {
    const { host, created } = await hostRoom(srv, 'drawguess');
    const guest = await connect(srv);
    guest.send('join_room', { roomId: created.roomId });
    await guest.waitFor('room_joined');

    await expectAccepted(host, { customWords: 'kot, pies, dom' });
    await expectRefused(host, 'customWords', 'x'.repeat(BIG), 'options_too_large', { prev: 'kot, pies, dom' });
    await expectRefused(host, 'notes', 'x'.repeat(BIG), 'options_too_large');
    assert.ok(guest.msgs.every(m => JSON.stringify(m).length < 64 * 1024), 'the guest received a huge message');
    await apiRoomsWithin(srv, 2000);

    // The cap is on all options together (~8 KB), not per value.
    const { host: tdHost } = await hostRoom(srv, 'truthdare');
    const truths = 'Czy kiedykolwiek...?\n'.repeat(250);
    await expectAccepted(tdHost, { customTruths: truths });
    await expectRefused(tdHost, 'customDares', 'Zatańcz!\n'.repeat(600), 'options_too_large');
    await expectAccepted(tdHost, { customDares: 'Zatańcz!\n'.repeat(100) });
    // Many small keys hit the same cap (150 messages stay inside the per-socket rate limit).
    for (let i = 0; i < 150; i++) tdHost.send('set_option', { key: 'k' + i, value: 'x'.repeat(30) });
    const update = await expectRefused(tdHost, 'k150', 'x'.repeat(30), 'options_too_large');
    assert.ok(JSON.stringify(update.options).length <= 8 * 1024, 'options grew past 8 KB');
    assert.equal(update.options.customTruths, truths);

    await Promise.all([host.close(), guest.close(), tdHost.close()]);
  } finally {
    await srv.stop();
  }
});

test('set_option refuses non-finite and out-of-range time values', async () => {
  const srv = await startServer();
  try {
    const { host } = await hostRoom(srv, 'doudizhu');
    await expectAccepted(host, { playTimeLimit: 20 });
    await expectRefused(host, 'playTimeLimit', 1e12, 'invalid_option', { prev: 20 });
    await expectRefused(host, 'playTimeLimit', -5, 'invalid_option', { prev: 20 });
    await expectRefused(host, 'playTimeLimit', '1e12', 'invalid_option', { prev: 20 });
    await expectRefused(host, 'playTimeLimit', [1e12], 'invalid_option', { prev: 20 });
    // 1e400 parses to Infinity
    await expectRefused(host, 'playTimeLimit', Infinity, 'invalid_option',
      { prev: 20, raw: '{"type":"set_option","data":{"key":"playTimeLimit","value":1e400}}' });
    await expectRefused(host, 'totalRounds', Infinity, 'invalid_option',
      { raw: '{"type":"set_option","data":{"key":"totalRounds","value":-1e400}}' });

    // Time options are seconds; setTimeout overflows at 2^31-1 ms.
    const { host: dgHost } = await hostRoom(srv, 'drawguess');
    await expectAccepted(dgHost, { drawTime: 2147483 });
    await expectRefused(dgHost, 'drawTime', 2147484, 'invalid_option', { prev: 2147483 });
    await expectRefused(dgHost, 'guessTime', 1e12, 'invalid_option');

    // A normal limit still reaches the game.
    host.send('add_bot');
    host.send('add_bot');
    await host.waitFor('room_update', { where: m => (m.players || []).filter(p => p.isBot).length === 2 });
    host.send('player_ready');
    await host.waitFor('room_update', { where: m => m.phase === 'ready' });
    host.send('start_game');
    const started = await host.waitFor('game_started');
    assert.equal(started.state.playTimeLimit, 20);
    await apiRoomsWithin(srv, 2000);
    await Promise.all([host.close(), dgHost.close()]);
  } finally {
    await srv.stop();
  }
});

test('options the room UI sends are still accepted', async () => {
  const srv = await startServer();
  const cases = [
    ['chess', { bestOf: 3, difficulty: 'hard' }],
    ['reversi', { boardSize: 8, difficulty: 'easy' }],
    ['doudizhu', { playTimeLimit: 300, totalRounds: 12, bidMode: 'score', firstCaller: 'winner' }],
    ['twentyfour', { roundTime: 120, maxRounds: 10 }],
    ['drawguess', { drawTime: 0, guessTime: 90, rounds: 4, wordChoices: 3, mode: 'whisper',
      categories: ['animal', 'food'], customWords: 'kot, pies, żółw' }],
    ['werewolf', { speechTime: 180, discussTime: 0, sheriff: true }],
    ['undercover', { speechTime: 60, talkMode: 'chat', ucCount: 'auto', blank: true, wordDiff: 'hard' }],
    ['quizrace', { timePerQuestion: 20, questionCount: 10, category: 'all', questionDiff: 'mixed' }],
    ['guandan', { gdTurnTime: 30, gdLength: 8 }],
    ['paodekuai', { turnTime: 15, rounds: 8 }],
    ['liarsdice', { turnTime: 30, startDice: 5, onesWild: false }],
    ['blackjack', { turnTime: 0, rounds: 15, decks: 4 }],
    ['monopoly', { roundLimit: 0 }],
    ['uno', { unoStack: true, unoSevenZero: true }],
    ['truthdare', { enabledDecks: ['icebreaker', 'custom'], customTruths: 'Co lubisz?\nKto?', customDares: '' }],
    ['pool', { requireBreak: false, isPrivate: true }],
  ];
  try {
    const host = await connect(srv);
    for (const [game, options] of cases) {
      host.send('create_room', { game, lang: 'en' });
      await host.waitFor('room_created', { where: m => m.game === game });
      await expectAccepted(host, options);
    }
    await host.close();
  } finally {
    await srv.stop();
  }
});

test('create_room keeps an unknown or oversized lang off the room (zh fallback)', async () => {
  const srv = await startServer();
  try {
    for (const lang of ['pl', 'x'.repeat(BIG), 42]) {
      const { host } = await hostRoom(srv, 'uno', lang);
      host.send('add_bot');
      const update = await host.waitFor('room_update', { where: m => (m.players || []).some(p => p.isBot) });
      assert.deepEqual(update.players.filter(p => p.isBot).map(p => p.name), ['电脑2'], `lang ${preview(lang)}`);
      host.send('player_ready');
      await host.waitFor('room_update', { where: m => m.phase === 'ready' });
      host.send('start_game');
      const started = await host.waitFor('game_started');
      assert.equal(started.state._lang, 'zh', `lang ${preview(lang)}`);
      assert.ok(host.msgs.every(m => JSON.stringify(m).length < 64 * 1024), 'a huge lang was echoed to the client');
      await host.close();
    }
  } finally {
    await srv.stop();
  }
});
