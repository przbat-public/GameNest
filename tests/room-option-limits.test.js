'use strict';
// Room options come from the host's client and are copied into every game state and room_update.
// set_option must refuse values that freeze the server (bot search depth), flood every client
// (huge values) or break timers (setTimeout overflows at 2^31-1 ms), while the options the room
// screen sends keep working. No option may push a bot into a runaway search. create_room must not
// store an unknown or oversized lang on the room.
const test = require('node:test');
const assert = require('node:assert/strict');

const { startServer, connect } = require('./helpers/server');
const en = require('../lang/server-en');
const zh = require('../lang/server-zh');

const BIG = 900 * 1024;

// Every room starts with a difficulty, so the probes in expectRefused() never change the size of its options.
async function hostRoom(srv, game, lang) {
  const host = await connect(srv);
  host.send('create_room', { game, lang: lang === undefined ? 'en' : lang });
  const created = await host.waitFor('room_created');
  host.send('set_option', { key: 'difficulty', value: 'easy' });
  await host.waitFor('room_update', { where: m => !!m.options && m.options.difficulty === 'easy' });
  host.difficulty = 'easy';
  return { host, created };
}

function preview(value) {
  const s = typeof value === 'string' ? JSON.stringify(value) : String(value);
  return s.length > 40 ? s.slice(0, 40) + '... (' + s.length + ' chars)' : s;
}

// Sends a set_option the server must refuse, then a harmless difficulty change (same length, so it
// never hits the size cap) whose room_update marks the end of the server's replies. The host must get
// the error and then a room_update with the unchanged options, so its options sheet drops the value.
async function expectRefused(host, key, value, messageKey, { prev, raw } = {}) {
  assert.equal(typeof en[messageKey], 'string', `lang/server-en.js has no "${messageKey}"`);
  assert.equal(typeof zh[messageKey], 'string', `lang/server-zh.js has no "${messageKey}"`);
  const from = host.msgs.length;
  if (raw) host.raw(raw);
  else host.send('set_option', { key, value });
  const difficulty = host.difficulty === 'hard' ? 'easy' : 'hard';
  host.difficulty = difficulty;
  host.send('set_option', { key: 'difficulty', value: difficulty });
  const update = await host.waitFor('room_update', { where: m => !!m.options && m.options.difficulty === difficulty });
  const replies = host.msgs.slice(from);
  const what = `set_option ${key}=${raw ? raw.slice(0, 80) : preview(value)}`;
  const errorAt = replies.findIndex(m => m.type === 'error' && m.message === en[messageKey]);
  assert.ok(errorAt !== -1, `${what} was not refused with "${messageKey}"; got ${replies.map(m => m.type).join(', ')}`);
  const resync = replies.slice(errorAt + 1).find(m => m.type === 'room_update');
  assert.ok(resync && resync !== update,
    `${what} was refused without resending the room options to the host; got ${replies.map(m => m.type).join(', ')}`);
  assert.ok(resync.options[key] === prev, `${what}: the resent options have ${preview(resync.options[key])}`);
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
  // A refused option is answered with an error and then a room_update, so stop at that one too.
  const update = await host.waitFor('room_update', {
    where: m => (!!m.options && keys.every(k => JSON.stringify(m.options[k]) === JSON.stringify(options[k])))
      || host.msgs.slice(from).some(e => e.type === 'error'),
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

// Starts `game` against one bot with `options` set, plays `firstMove(view)`, and checks that the bot
// answers within a few seconds and the web server (HTTP) stays responsive.
async function expectBotAnswers(srv, game, options, firstMove) {
  const { host } = await hostRoom(srv, game);
  await expectAccepted(host, options);
  host.send('add_bot');
  await host.waitFor('room_update', { where: m => (m.players || []).some(p => p.isBot) });
  host.send('player_ready');
  await host.waitFor('room_update', { where: m => m.phase === 'ready' });
  host.send('start_game');
  const started = await host.waitFor('game_started');
  host.send('game_move', firstMove(started.state));
  try {
    await host.waitFor('game_state', { where: m => m.yourTurn === true, timeoutMs: 8000 });
  } catch (e) {
    assert.fail(`the ${game} bot with options ${preview(JSON.stringify(options))} did not answer: ${e.message}`);
  }
  await apiRoomsWithin(srv, 2000);
  await host.close();
}

test('set_option refuses bot search overrides and the bot keeps its preset speed', async () => {
  const srv = await startServer();
  try {
    const { host } = await hostRoom(srv, 'connect4');
    await expectRefused(host, 'botDepth', 16, 'invalid_option');
    await expectRefused(host, 'botNodes', 50000000, 'invalid_option');
    await host.close();
    // The bot answers with its preset depth, and the web server (HTTP) stays responsive.
    await expectBotAnswers(srv, 'connect4', { difficulty: 'hard' }, () => ({ col: 3 }));
  } finally {
    await srv.stop();
  }
});

test('a difficulty that names an inherited property does not start a runaway bot search', async () => {
  // depthMap['constructor'] is a function, so connect4's minimax got a NaN depth and never stopped.
  const srv = await startServer();
  try {
    await expectBotAnswers(srv, 'connect4', { difficulty: 'constructor' }, () => ({ col: 3 }));
  } finally {
    await srv.stop();
  }
});

test('the reversi bot ignores a board size the game does not use', async () => {
  // The game clamps boardSize to 8/10/12, but the bot used the raw option and built a 1e5 x 1e5 table.
  // A small heap makes a regression fail fast instead of taking the machine's memory.
  const heap = '--max-old-space-size=256';
  const srv = await startServer({ env: { NODE_OPTIONS: ((process.env.NODE_OPTIONS || '') + ' ' + heap).trim() } });
  try {
    await expectBotAnswers(srv, 'reversi', { boardSize: 100000 }, view => {
      assert.equal(view.boardSize, 8);
      return { row: view.legalMoves[0].row, col: view.legalMoves[0].col };
    });
    await expectBotAnswers(srv, 'reversi', { boardSize: '100000' }, view => {
      return { row: view.legalMoves[0].row, col: view.legalMoves[0].col };
    });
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
    await guest.waitFor('room_update', { seen: true, where: m => !!m.options && m.options.customWords === 'kot, pies, dom' });
    const guestFrom = guest.msgs.length;
    await expectRefused(host, 'customWords', 'x'.repeat(BIG), 'options_too_large', { prev: 'kot, pies, dom' });
    const last = await expectRefused(host, 'notes', 'x'.repeat(BIG), 'options_too_large');
    await apiRoomsWithin(srv, 2000);
    // The guest gets the two accepted difficulty changes, but not the host's resyncs.
    const isLast = m => m.type === 'room_update' && !!m.options && m.options.difficulty === last.options.difficulty;
    if (!guest.msgs.slice(guestFrom).some(isLast)) await guest.waitFor('room_update', { where: isLast });
    assert.equal(guest.msgs.slice(guestFrom).filter(m => m.type === 'room_update').length, 2,
      'the guest received the host\'s refused-option resync');
    assert.ok(guest.msgs.every(m => JSON.stringify(m).length < 64 * 1024), 'the guest received a huge message');

    // The cap is on all options together (16 KB of JSON), not per value. It leaves room for
    // the 80 truths and 80 dares the game uses, at about 95 characters each.
    const { host: tdHost } = await hostRoom(srv, 'truthdare');
    const cards = word => Array.from({ length: 80 }, (_, i) => `${word} ${i + 1}: `.padEnd(95, 'ż')).join('\n');
    const truths = cards('Prawda');
    const dares = cards('Wyzwanie');
    await expectAccepted(tdHost, { customTruths: truths, customDares: dares });
    await expectRefused(tdHost, 'customDares', 'Zatańcz!\n'.repeat(1000), 'options_too_large', { prev: dares });
    await expectAccepted(tdHost, { customDares: 'Zatańcz!' });
    // Many small keys hit the same cap (100 messages stay inside the per-socket rate limit).
    for (let i = 0; i < 100; i++) tdHost.send('set_option', { key: 'k' + i, value: 'x'.repeat(120) });
    const update = await expectRefused(tdHost, 'k100', 'x'.repeat(120), 'options_too_large');
    assert.ok(JSON.stringify(update.options).length <= 16 * 1024, 'options grew past 16 KB');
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

    // Time options are seconds, up to a day (the room screen offers at most 300 s). drawguess adds a 2 s
    // grace to its deadline, so values just under setTimeout's 2^31-1 ms limit still overflowed.
    const { host: dgHost, created } = await hostRoom(srv, 'drawguess');
    await expectAccepted(dgHost, { drawTime: 86400 });
    await expectRefused(dgHost, 'drawTime', 86401, 'invalid_option', { prev: 86400 });
    await expectRefused(dgHost, 'drawTime', 2147483, 'invalid_option', { prev: 86400 });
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

    // The longest accepted drawing time does not end the round at once.
    const guest = await connect(srv);
    guest.send('join_room', { roomId: created.roomId });
    await guest.waitFor('room_joined');
    dgHost.send('player_ready');
    guest.send('player_ready');
    await dgHost.waitFor('room_update', { where: m => m.phase === 'ready' });
    dgHost.send('start_game');
    const dgStarted = await dgHost.waitFor('game_started');
    assert.equal(dgStarted.state.drawerIndex, 0);
    dgHost.send('game_move', { type: 'choose_word', index: 0 });
    await dgHost.waitFor('game_state', { where: m => m.state && m.state.phase === 'playing' });
    const ended = await dgHost.waitFor('game_state', { where: m => m.state && m.state.phase !== 'playing', timeoutMs: 1500 })
      .then(m => m.state.phase, () => null);
    assert.equal(ended, null, `a ${86400} s drawing round ended at once`);
    assert.doesNotMatch(srv.stderr, /TimeoutOverflowWarning/);

    await apiRoomsWithin(srv, 2000);
    await Promise.all([host.close(), dgHost.close(), guest.close()]);
  } finally {
    await srv.stop();
  }
});

test('options the room screen sends are still accepted', async () => {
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

test('create_room keeps an unknown or oversized lang off the room (falls back to Chinese, zh)', async () => {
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
