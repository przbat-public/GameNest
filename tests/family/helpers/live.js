'use strict';
// Live-protocol helpers for tests/family. Ported from verify-games/harness.js, the shared helper of
// the scripts that reproduced bugs during the December 2026 code review of GameNest (the review
// scripts are kept outside this repository).
//
//   const srv = await startSeededServer(7);            // server.js on a free port, Math.random seeded
//   const players = await openTable(srv, 'texas', 3);  // humans join, ready up, host starts
//   await leaver.move({ draw: true });                 // { ok } or { ok: false, code }
//   await settle(players);                             // everyone has the latest state
//   await expireSeat(srv, leaver, remaining[0]);       // what the lobby does when a player backs out
//   const run = await drive(remaining, { act, done }); // remaining seats play; departed seat is awaited
//
// Every player tracks its seat index, resume token, latest view (`view`), whether the last state
// said it is its turn (`yourTurn`), every view it received (`views`) and every error code (`errors`).
const path = require('node:path');
const { startServer, connect } = require('../../helpers/server');

const SEED_PRELOAD = path.join(__dirname, 'seed-random.js');

// How long the driver waits for a seat that no remaining test player controls (the departed seat)
// to move. Today nothing plays a departed seat. Once a bot takes it over (planned in the "Nothing
// hangs" stage of the fork's development plan), server bots move 0.8-2 s after the previous move
// (server.js scheduleBotMove), so 4 s is enough.
const SEAT_MOVE_WAIT_MS = 4000;
// After a move, how long to wait for every player to receive the resulting state.
const STATE_WAIT_MS = 2000;

function startSeededServer(seed, env = {}) {
  const nodeOptions = [process.env.NODE_OPTIONS, '--require ' + JSON.stringify(SEED_PRELOAD)]
    .filter(Boolean).join(' ');
  return startServer({ env: { ...env, NODE_OPTIONS: nodeOptions, GN_TEST_SEED: String(seed) } });
}

async function joinPlayer(srv, name) {
  const c = await connect(srv);
  Object.assign(c, { name, index: null, roomId: null, resumeToken: null, view: null, yourTurn: false, views: [], errors: [] });
  const listeners = new Set();
  c.ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch (e) { return; }
    if (m.type === 'room_created' || m.type === 'room_joined') {
      c.index = m.playerIndex;
      c.roomId = m.roomId;
      c.resumeToken = m.resumeToken;
    }
    if (m.type === 'player_index_updated') c.index = m.playerIndex;
    if ((m.type === 'game_state' || m.type === 'game_started') && m.state) {
      c.view = m.state;
      c.yourTurn = !!m.yourTurn;
      c.views.push(m.state);
    }
    if (m.type === 'error') c.errors.push(m.code || m.message);
    for (const l of [...listeners]) l(m);
  });
  // Resolves with the next message of one of `types` (matching `where`), or null after timeoutMs.
  c.next = (types, { where = () => true, timeoutMs = STATE_WAIT_MS } = {}) => new Promise((resolve) => {
    const list = Array.isArray(types) ? types : [types];
    const timer = setTimeout(() => finish(null), timeoutMs);
    const l = (m) => { if (list.includes(m.type) && where(m)) finish(m); };
    function finish(v) { clearTimeout(timer); listeners.delete(l); resolve(v); }
    listeners.add(l);
  });
  // Sends a game move and resolves with { ok, code }: ok when the next state arrives, the error code otherwise.
  c.move = async (data) => {
    const reply = c.next(['game_state', 'error']);
    c.send('game_move', data);
    const m = await reply;
    if (!m) return { ok: false, code: 'no reply within ' + STATE_WAIT_MS + ' ms' };
    return m.type === 'error' ? { ok: false, code: m.code || m.message } : { ok: true };
  };
  return c;
}

// Host creates the room, the others join, the host sets options, everyone is ready, host starts.
async function openTable(srv, game, humans, { options = {} } = {}) {
  const players = [];
  for (let i = 0; i < humans; i++) players.push(await joinPlayer(srv, 'P' + i));
  const [host] = players;
  host.send('create_room', { game, lang: 'en' });
  if (!(await host.next('room_created'))) throw new Error(game + ': room_created did not arrive');
  for (const p of players.slice(1)) {
    p.send('join_room', { roomId: host.roomId, lang: 'en' });
    if (!(await p.next('room_joined'))) throw new Error(game + ': ' + p.name + ' could not join');
  }
  for (const [key, value] of Object.entries(options)) {
    host.send('set_option', { key, value });
    const upd = await host.next(['room_update', 'error'], { where: m => m.type === 'error' || (m.options && key in m.options) });
    if (!upd || upd.type === 'error') throw new Error(game + ': option ' + key + ' refused: ' + (upd ? upd.message : 'no reply'));
  }
  for (const p of players) p.send('player_ready');
  await host.next('room_update', { where: m => m.players.filter(p => p.ready).length === humans });
  const started = players.map(p => p.next('game_started'));
  host.send('start_game');
  if ((await Promise.all(started)).some(m => !m)) throw new Error(game + ': game_started did not reach everyone');
  return players;
}

// The lobby's shortcut to the end of the grace period (the time a disconnected player has to come
// back before the seat is freed): the player goes back to the lobby (leave_room, then the page
// closes its socket) and the lobby, from a new socket, sends release_seat because the player
// creates or joins another room (public/index.html). Today the seat is freed at once. Resolves with
// the room's reaction to release_seat (a player_left broadcast), or null if none came.
async function expireSeat(srv, leaver, witness) {
  leaver.send('leave_room');
  if (!(await leaver.next('left_room'))) throw new Error('left_room did not arrive');
  const gone = witness.next('player_left');
  await leaver.close();
  if (!(await gone)) throw new Error('the room did not notice seat ' + leaver.index + ' closing');
  const lobby = await connect(srv);
  const released = witness.next('player_left');
  lobby.send('release_seat', { roomId: leaver.roomId, resumeToken: leaver.resumeToken });
  const reaction = await released;
  await lobby.close();
  return reaction;
}

// Every broadcast reaches every player at the table, but on separate sockets. Waits until each
// player has received as many states as the most up-to-date one, so `view` / `yourTurn` agree.
async function settle(players) {
  for (;;) {
    const max = Math.max(...players.map(p => p.views.length));
    const behind = players.filter(p => p.views.length < max);
    if (!behind.length) return;
    const got = await Promise.all(behind.map(p => p.next(['game_state', 'game_started'])));
    if (got.some(m => !m)) return; // a socket fell behind for good: let the caller's checks report it
  }
}

// Plays the game with `players` (the seats still at the table). On each step the player whose turn
// it is sends act(player, view); when no player has the turn, the driver waits for somebody else
// (the departed seat) to move. Stops when done(view, moves) is true, a move is refused, nobody
// moves, or after maxSteps. Returns { finished, stuck, steps, moves: [{ seat, data, code }] }.
async function drive(players, { act, done = () => false, maxSteps = 30 }) {
  const moves = [];
  for (let step = 0; step < maxSteps; step++) {
    await settle(players);
    if (done(players[0].view, moves)) return { finished: true, stuck: null, steps: step, moves };
    const actor = players.find(p => p.yourTurn);
    if (actor) {
      const data = act(actor, actor.view);
      const res = await actor.move(data);
      moves.push({ seat: actor.index, data, code: res.ok ? null : res.code });
      if (!res.ok) return { finished: false, stuck: `seat ${actor.index} move ${JSON.stringify(data)} refused: ${res.code}`, steps: step, moves };
    } else {
      const m = await players[0].next(['game_state', 'game_started'], { timeoutMs: SEAT_MOVE_WAIT_MS });
      if (!m) return { finished: false, stuck: `no remaining player has the turn and nobody moved for ${SEAT_MOVE_WAIT_MS} ms`, steps: step, moves };
    }
  }
  await settle(players);
  return { finished: done(players[0].view, moves), stuck: null, steps: maxSteps, moves };
}

async function closeAll(players, srv) {
  for (const p of players) await p.close();
  if (srv) await srv.stop();
}

module.exports = {
  SEAT_MOVE_WAIT_MS, startSeededServer, joinPlayer, openTable, expireSeat, settle, drive, closeAll,
};
