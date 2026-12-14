'use strict';
// A bot is built for one seat (createBot(index)) and plays that seat's hand / colour.
// The seat swap button (⇅) in the waiting room (swap_seat) moves bots to other seats, so a
// moved bot must play for its new seat. A bot still bound to its old seat picks moves for the
// wrong seat: its move and the fallback are refused and the game hangs on its first turn.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, connect } = require('./helpers/server');

// A bot moves 0.8-3 s after the previous move; a refused move is retried only after 15 s.
const BOT_MOVE_MS = 6000;

async function openRoom(srv, game, botCount) {
  const host = await connect(srv);
  host.send('create_room', { game, lang: 'en' });
  host.roomId = (await host.waitFor('room_created')).roomId;
  for (let n = 1; n <= botCount; n++) {
    host.send('add_bot');
    await host.waitFor('room_update', { where: m => m.players.filter(p => p.isBot).length === n });
  }
  return host;
}

// What the seat swap button (⇅) on seat `fromIndex` sends (it swaps with the next seat).
async function swapSeats(host, fromIndex, toIndex) {
  host.send('swap_seat', { fromIndex, toIndex });
  return (await host.waitFor('room_update')).players;
}

// Starts the game and lets the bots play until the host has to make a move.
// Fails when a bot stalls (no new state within BOT_MOVE_MS of the previous one).
async function playBotsUntilHostTurn(srv, host, game) {
  host.send('player_ready');
  await host.waitFor('room_update', { where: m => m.players.some(p => !p.isBot && p.ready) });
  host.send('start_game');
  let msg = await host.waitFor('game_started');
  for (;;) {
    if (msg.yourTurn) {
      // Da Vinci first places the jokers dealt at the start: the host puts its own on the left.
      if (!msg.state || msg.state.phase !== 'init_place') break;
      host.send('game_move', { placeIndex: 0 });
    }
    try {
      msg = await host.waitFor('game_state', { timeoutMs: BOT_MOVE_MS });
    } catch (e) {
      const log = srv.stderr.split('\n').filter(l => l.includes('room=' + host.roomId)).join('\n');
      assert.fail(game + ': a bot stopped moving (no new state for ' + BOT_MOVE_MS + ' ms)\n' + log);
    }
  }
  // The bots open the game, so the host's turn only comes after at least one bot move.
  assert.equal(msg.type, 'game_state', game + ': the host must not open the game');
}

for (const game of ['uno', 'davinci', 'monopoly', 'reversi']) {
  test(game + ': a bot swapped into seat 0 plays for seat 0', async () => {
    const srv = await startServer();
    let host;
    try {
      host = await openRoom(srv, game, 1);
      const players = await swapSeats(host, 0, 1);
      assert.deepEqual(players.map(p => [p.index, p.isBot]), [[0, true], [1, false]]);
      await playBotsUntilHostTurn(srv, host, game);
    } finally {
      if (host) await host.close();
      await srv.stop();
    }
  });
}

// uno is the common case; monopoly makes the check deterministic (a stale uno bot gets
// through its turn when the real seat's hand has nothing playable, ~4% of deals).
for (const game of ['uno', 'monopoly']) test(game + ': two bots swapped with each other play their new seats', async () => {
  const srv = await startServer();
  let host;
  try {
    host = await openRoom(srv, game, 2);
    // Host, Bot 2, Bot 3 -> Bot 2, Host, Bot 3 -> Bot 2, Bot 3, Host -> Bot 3, Bot 2, Host
    await swapSeats(host, 0, 1);
    await swapSeats(host, 1, 2);
    const players = await swapSeats(host, 0, 1);
    assert.deepEqual(players.map(p => [p.index, p.isBot ? p.name : 'host']),
      [[0, 'Bot 3'], [1, 'Bot 2'], [2, 'host']]);
    await playBotsUntilHostTurn(srv, host, game);
  } finally {
    if (host) await host.close();
    await srv.stop();
  }
});

test('uno: a bot moved by start_game closing a seat gap plays its new seat', async () => {
  const srv = await startServer();
  let host;
  try {
    host = await openRoom(srv, 'uno', 2);
    // Host, Bot 2, Bot 3 -> Bot 2, Host, Bot 3 -> Bot 2, Bot 3, Host -> (empty), Bot 3, Host;
    // start_game then moves Bot 3 to seat 0 and the host to seat 1.
    await swapSeats(host, 0, 1);
    await swapSeats(host, 1, 2);
    host.send('remove_bot', { botIndex: 0 });
    const players = (await host.waitFor('room_update')).players;
    assert.deepEqual(players.map(p => [p.index, p.isBot]), [[1, true], [2, false]]);
    await playBotsUntilHostTurn(srv, host, 'uno');
  } finally {
    if (host) await host.close();
    await srv.stop();
  }
});
