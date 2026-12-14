'use strict';
// Shared load-test helpers, ported from perf/lib.js (a script from the December 2026 code review of
// GameNest, kept outside this repository):
// - a protocol-accurate GameNest client (the same messages as public/index.html and
//   public/js/room-client.js),
// - simulated players for UNO, snakebattle, chess, reversi and checkers,
// - a probe socket that measures server round-trip time (how busy the single event-loop thread is),
// - startTarget(): an instrumented server of its own on a free port, or an existing one (--port).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseArgs } = require('util');
const { performance, monitorEventLoopDelay } = require('perf_hooks');

const ROOT = path.resolve(__dirname, '..', '..');
const WebSocket = require(require.resolve('ws', { paths: [ROOT] }));
const { Chess } = require(path.join(ROOT, 'games/vendor/chessjs'));
const snakeBot = require(path.join(ROOT, 'bots/snakebattle.js'));
const reversiBot = require(path.join(ROOT, 'bots/reversi.js'));
const checkersBot = require(path.join(ROOT, 'bots/checkers.js'));

// Where clients connect; set by startTarget().
const target = { wsUrl: null, httpUrl: null };

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);

function pct(arr, p) {
  if (!arr.length) return null;
  const s = Float64Array.from(arr).sort();
  return +s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))].toFixed(1);
}
function summary(arr) {
  if (!arr.length) return { n: 0 };
  let sum = 0, max = -Infinity;
  for (const x of arr) { sum += x; if (x > max) max = x; }
  return { n: arr.length, mean: +(sum / arr.length).toFixed(1), p50: pct(arr, 50), p90: pct(arr, 90), p99: pct(arr, 99), max: +max.toFixed(1) };
}

// ---------- command line ----------
// Flags shared by run.js and storm.js. Every flag also has an environment variable (in brackets
// in each script's --help), so the way the review's original scripts were run,
// `SPEC=... DURATION=... node run.js`, still works.
function cli(spec, help) {
  const options = { help: { type: 'boolean', short: 'h' } };
  for (const [name, o] of Object.entries(spec)) options[name] = { type: o.type || 'string' };
  let values;
  try {
    ({ values } = parseArgs({ options, allowPositionals: false }));
  } catch (e) {
    console.error(e.message + '\n\n' + help);
    process.exit(2);
  }
  if (values.help) { console.log(help); process.exit(0); }
  const out = {};
  for (const [name, o] of Object.entries(spec)) {
    const raw = values[name] !== undefined ? values[name] : (o.env && process.env[o.env] !== undefined ? process.env[o.env] : o.default);
    out[name] = o.parse && raw !== undefined ? o.parse(raw) : raw;
  }
  return out;
}
const range = (s) => String(s).split(',').map(Number);

function defaultOutDir() {
  const dir = path.join(os.tmpdir(), 'gamenest-perf');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---------- the server under test ----------
// With `port`, attach to a server that is already running (its metrics are read from `metrics`
// if you started it with `node --require ./tools/perf/instrument.js server.js` and PERF_OUT).
// Without, start `node --require tools/perf/instrument.js server.js` on a free port (PORT=0, via
// tests/helpers/server.js) writing 1 s samples to `metrics`; stop() kills it.
async function startTarget({ port, metrics, nodeArgs = [] } = {}) {
  if (port) {
    target.wsUrl = `ws://127.0.0.1:${port}`;
    target.httpUrl = `http://127.0.0.1:${port}`;
    return { ...target, pid: null, metricsFile: metrics || null, stop: async () => {} };
  }
  const { startServer } = require(path.join(ROOT, 'tests/helpers/server.js'));
  const preload = '--require ' + JSON.stringify(path.join(__dirname, 'instrument.js'));
  const nodeOptions = [process.env.NODE_OPTIONS, ...nodeArgs, preload].filter(Boolean).join(' ');
  const srv = await startServer({ env: { NODE_OPTIONS: nodeOptions, PERF_OUT: metrics } });
  target.wsUrl = srv.wsUrl;
  target.httpUrl = srv.url;
  console.error(`[perf] server pid ${srv.child.pid} on ${srv.url}, metrics -> ${metrics}`);
  return { ...target, pid: srv.child.pid, metricsFile: metrics, stop: () => srv.stop() };
}

// Server samples (one JSON line per second from instrument.js) between t0 and t1 (ms since epoch).
function readMetrics(file, t0, t1) {
  if (!file || !fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
    .filter(x => x.t > t0 && x.t <= t1);
}

class Client {
  constructor(label) {
    this.label = label;
    this.ws = null;
    this.bytesIn = 0; this.msgsIn = 0; this.byType = Object.create(null);
    this.waiters = [];
    this.handlers = [];
    this.playerIndex = null; this.roomId = null; this.resumeToken = null;
    this.state = null; this.yourTurn = false;
    this.errors = [];
    this.closed = false;
  }
  connect() {
    return new Promise((resolve, reject) => {
      const t0 = performance.now();
      const ws = new WebSocket(target.wsUrl, { perMessageDeflate: false });
      this.ws = ws; this.closed = false;
      ws.on('open', () => { this.connectMs = performance.now() - t0; resolve(this); });
      ws.on('error', (e) => { if (!this.ws || this.ws === ws) reject(e); });
      ws.on('close', () => { if (this.ws === ws) this.closed = true; });
      ws.on('message', (raw) => {
        if (this.ws !== ws) return;
        const now = performance.now();
        this.bytesIn += raw.length; this.msgsIn++;
        let msg;
        try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
        const bt = this.byType[msg.type] || (this.byType[msg.type] = { n: 0, bytes: 0 });
        bt.n++; bt.bytes += raw.length;
        if (msg.type === 'room_created' || msg.type === 'room_joined') {
          this.playerIndex = msg.playerIndex; this.roomId = msg.roomId;
          if (msg.resumeToken) this.resumeToken = msg.resumeToken;
          if (msg.state) this.state = msg.state;
        }
        if (msg.type === 'player_index_updated') this.playerIndex = msg.playerIndex;
        if (msg.type === 'game_state' || msg.type === 'game_started') { this.state = msg.state; this.yourTurn = !!msg.yourTurn; }
        if (msg.type === 'error') this.errors.push(msg.code || msg.message);
        for (const h of this.handlers) { try { h(msg, now, raw.length); } catch (e) { console.error(this.label, 'handler', e); } }
        this.waiters = this.waiters.filter(w => { if (w.pred(msg)) { clearTimeout(w.timer); w.resolve(msg); return false; } return true; });
      });
    });
  }
  send(type, data) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(data === undefined ? { type } : { type, data }));
  }
  waitFor(pred, timeout = 10000) {
    if (typeof pred === 'string') { const t = pred; pred = (m) => m.type === t; }
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      w.timer = setTimeout(() => { this.waiters = this.waiters.filter(x => x !== w); reject(new Error(this.label + ' waitFor timeout')); }, timeout);
      this.waiters.push(w);
    });
  }
  close() { try { this.ws.close(); } catch (e) {} }
  terminate() { try { this.ws.terminate(); } catch (e) {} }
}

// Build a room the way the real pages (the lobby and the room page) do: host creates (lobby socket), others
// join, everyone sets a name, host applies options, everyone presses ready, host starts.
async function setupRoom(game, nHumans, { bots = 0, options = {}, lang = 'en', tag = '' } = {}) {
  const host = new Client(tag + game + '#0');
  await host.connect();
  host.send('create_room', { game, lang });
  const created = await host.waitFor('room_created');
  const roomId = created.roomId;
  const clients = [host];
  for (let i = 1; i < nHumans; i++) {
    const c = new Client(tag + game + '#' + i);
    await c.connect();
    c.send('join_room', { roomId, lang });
    await c.waitFor('room_joined');
    clients.push(c);
  }
  for (const [k, v] of Object.entries(options)) host.send('set_option', { key: k, value: v });
  for (let b = 0; b < bots; b++) host.send('add_bot');
  for (const [i, c] of clients.entries()) c.send('set_name', { name: 'P' + i });
  for (const c of clients) c.send('player_ready');
  await sleep(100);
  const started = host.waitFor('game_started', 10000);
  host.send('start_game');
  await started;
  return { roomId, host, clients, game };
}

// ---------- simulated players ----------
const UNO_COLORS = ['red', 'yellow', 'green', 'blue'];
function unoPlayable(card, st) {
  const top = st.discard[0];
  return card.color === 'wild' || card.value === top.value || card.color === st.currentColor;
}

// Turn-based driver: measures move->own game_state round trip (server processing + broadcast).
function driveTurnBased(room, pickMove, { think = [1000, 2500], restartDelay = 2500, stats }) {
  let stopped = false;
  for (const c of room.clients) {
    c.pending = null; c.acting = false;
    c.handlers.push((msg, now) => {
      if (stopped) return;
      if (msg.type === 'error' && c.pending) { c.pending = null; c.acting = false; stats.moveErrors++; }
      if (msg.type !== 'game_state' && msg.type !== 'game_started') return;
      if (c.pending) { stats.moveRtt.push(now - c.pending); c.pending = null; }
      const st = msg.state;
      if (!st) return;
      if (st.winner !== null && st.winner !== undefined) {
        stats.gamesFinished += (c === room.host ? 1 : 0);
        if (c === room.host && !c.restartArmed) {
          c.restartArmed = true;
          setTimeout(() => { c.restartArmed = false; if (!stopped) c.send('game_restart'); }, restartDelay);
        }
        return;
      }
      if (!msg.yourTurn || c.acting) return;
      c.acting = true;
      setTimeout(() => {
        c.acting = false;
        if (stopped || !c.yourTurn) return;
        const moves = pickMove(c.state, c.playerIndex, c);
        if (!moves) return;
        for (let i = 0; i < moves.length; i++) {
          if (i === moves.length - 1) c.pending = performance.now();
          c.send('game_move', moves[i]);
        }
        stats.movesSent++;
      }, rnd(think[0], think[1]));
    });
  }
  return () => { stopped = true; };
}

function unoMove(st, me) {
  if (st.pendingChallenge && st.pendingChallenge.target === me) return [{ challengeResponse: 'accept' }];
  const hand = st.hands[me];
  if (!Array.isArray(hand)) return [{}];
  if (st.drawStack > 0) return [{}];
  const playable = hand.filter(c => unoPlayable(c, st));
  if (!playable.length) return [{}];
  const card = playable[Math.floor(Math.random() * playable.length)];
  const mv = { cardId: card.id };
  if (card.color === 'wild') mv.chosenColor = UNO_COLORS[Math.floor(Math.random() * 4)];
  return hand.length === 2 ? [{ uno: true }, mv] : [mv];
}

const FILES = 'abcdefgh';
function chessMove(st) {
  const c = new Chess(st.fen);
  const moves = c.moves({ verbose: true });
  if (!moves.length) return null;
  const m = moves[Math.floor(Math.random() * moves.length)];
  return [{ from: { row: 8 - +m.from[1], col: FILES.indexOf(m.from[0]) }, to: { row: 8 - +m.to[1], col: FILES.indexOf(m.to[0]) }, promote: m.promotion ? m.promotion.toUpperCase() : undefined }];
}
// Human side of reversi/checkers: the repository's own bot at depth 1 on a copy (cheap, always legal).
function shallow(botMod) {
  return (st, me) => {
    const copy = Object.assign({}, st, { _options: { difficulty: 'easy', botDepth: 1 } });
    const mv = botMod.createBot(me).getMove(copy);
    return mv ? [mv] : null;
  };
}
const reversiMove = shallow(reversiBot);
const checkersMove = shallow(checkersBot);

// Realtime snake driver: steers with the repository's snake bot every other tick, only sends on change
// (like a human pressing an arrow key). Records tick inter-arrival and bytes.
function driveSnake(room, { stats, restartDelay = 2000 }) {
  let stopped = false;
  for (const c of room.clients) {
    const bot = { idx: null, b: null };
    c.lastTickAt = null; c.lastTick = null;
    c.handlers.push((msg, now, len) => {
      if (stopped) return;
      if (msg.type !== 'game_state' && msg.type !== 'game_started') return;
      const st = msg.state;
      if (len) stats.stateBytes.push(len);
      const isNewTick = st.tick !== c.lastTick;
      if (isNewTick) {
        let gap = null;
        if (c.lastTickAt != null && st.tick != null && c.lastTick != null && st.tick === c.lastTick + 1) {
          gap = now - c.lastTickAt; stats.tickGap.push(gap);
        } else if (c.lastTickAt != null && st.tick != null && c.lastTick != null && st.tick > c.lastTick + 1) {
          stats.skippedTicks += st.tick - c.lastTick - 1;
        }
        c.lastTickAt = now; c.lastTick = st.tick;
        if (gap != null) stats.tickTimeline.push([Date.now(), gap]);
      } else if (len) stats.extraStates = (stats.extraStates || 0) + 1;
      if (st.winner !== null && st.winner !== undefined) {
        c.lastTickAt = null; c.lastTick = null;
        if (c === room.host && !c.restartArmed) {
          stats.gamesFinished++;
          c.restartArmed = true;
          setTimeout(() => { c.restartArmed = false; if (!stopped) c.send('game_restart'); }, restartDelay);
        }
        return;
      }
      if (!isNewTick || (st.tick || 0) % 2 === 1) return;
      if (now - (c.lastSendAt || 0) < 250) return; // human-ish: at most ~4 key presses/s
      if (bot.idx !== c.playerIndex) { bot.idx = c.playerIndex; bot.b = snakeBot.createBot(c.playerIndex); }
      const me = st.snakes && st.snakes[c.playerIndex];
      if (!me || !me.alive) return;
      let mv;
      try { mv = bot.b.getMove(st); } catch (e) { return; }
      if (mv && mv.direction && mv.direction !== me.nextDirection && mv.direction !== me.direction) {
        c.send('game_move', mv); stats.movesSent++; c.lastSendAt = now;
      }
    });
  }
  return () => { stopped = true; };
}

// Probe: a socket in no room sends join_room for a non-existent room; the server answers with an
// error immediately. The round-trip time (RTT) = queueing behind whatever the server's single thread
// is doing.
function startProbe(intervalMs = 100) {
  const p = new Client('probe');
  const rtts = [];
  const timeline = [];
  let timer = null, seq = 0;
  const ready = p.connect().then(() => {
    p.handlers.push((msg, now) => {
      if (msg.type === 'error' && p._sentAt != null) {
        const d = now - p._sentAt; rtts.push(d); timeline.push([Date.now(), +d.toFixed(2)]); p._sentAt = null;
      }
    });
    timer = setInterval(() => {
      if (p._sentAt != null) return; // still waiting (server stalled): the stall shows up as one big round-trip time
      p._sentAt = performance.now(); seq++;
      p.send('join_room', { roomId: 'NOPE' + (seq % 10) });
    }, intervalMs);
  });
  return { ready, rtts, timeline, stop: () => { clearInterval(timer); p.close(); } };
}

function loadGenLag() {
  const h = monitorEventLoopDelay({ resolution: 5 }); h.enable();
  return () => ({ p99: +(h.percentile(99) / 1e6).toFixed(1), max: +(h.max / 1e6).toFixed(1), mean: +(h.mean / 1e6).toFixed(2) });
}

module.exports = {
  ROOT, target, Client, setupRoom, driveTurnBased, driveSnake, startProbe, unoMove, chessMove, reversiMove, checkersMove,
  summary, pct, sleep, rnd, loadGenLag, cli, range, defaultOutDir, startTarget, readMetrics,
};
