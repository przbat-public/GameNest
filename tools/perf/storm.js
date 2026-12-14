'use strict';
// Disconnect / reconnect storm, ported from perf/storm.js (a script from the December 2026 code
// review of GameNest, kept outside this repository). See tools/perf/README.md.
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const L = require('./lib');

const HELP = `usage: node tools/perf/storm.js [options]

UNO and snakebattle rooms play for --warmup seconds, then --drop clients lose their socket at once
(a Wi-Fi blip) and reconnect after --reconnect-delay ms exactly like room-client.js does: a new
WebSocket, then join_room { roomId, resumeToken, lang }. Measures resume latency, whether each
client got its seat back, whether the games went on, and server load around the storm.

  --spec SPEC              comma list of kind:humans x rooms, kinds uno / snake  [SPEC] (uno:4x1,snake:4x1,uno:2x1)
  --drop N                 how many clients drop (default: all)                  [DROP]
  --reconnect-delay MS     offline time before reconnecting                      [RECONNECT_DELAY] (1500)
  --stagger MS             spread the reconnects randomly over this window       [STAGGER] (0)
  --mode terminate|close   drop like a dead link (terminate) or a clean close    [MODE] (terminate)
  --warmup SEC             play before the storm                                 [WARMUP] (15)
  --after SEC              keep watching after the storm; snakeTicksSeenAfterStorm and
                           unoMovesAfterStorm show whether the games went on     [AFTER] (20)
  --out FILE               result JSON                                           [OUT] (<tmp>/gamenest-perf/storm-<time>.json)
  --port N                 use a server already running on this port              [PORT_UNDER_TEST]
  --metrics FILE           server samples (instrument.js output)                  [METRICS]
`;

const opt = L.cli({
  spec: { env: 'SPEC', default: 'uno:4x1,snake:4x1,uno:2x1' },
  drop: { env: 'DROP', parse: Number },
  'reconnect-delay': { env: 'RECONNECT_DELAY', default: '1500', parse: Number },
  stagger: { env: 'STAGGER', default: '0', parse: Number },
  mode: { env: 'MODE', default: 'terminate' },
  warmup: { env: 'WARMUP', default: '15', parse: Number },
  after: { env: 'AFTER', default: '20', parse: Number },
  out: { env: 'OUT' },
  port: { env: 'PORT_UNDER_TEST', parse: Number },
  metrics: { env: 'METRICS' },
}, HELP);

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = opt.out || path.join(L.defaultOutDir(), `storm-${stamp}.json`);
const METRICS = opt.metrics || (opt.port ? null : path.join(L.defaultOutDir(), `storm-${stamp}.metrics.jsonl`));
const RECONNECT_DELAY = opt['reconnect-delay'];

(async () => {
  const server = await L.startTarget({ port: opt.port, metrics: METRICS });
  const probe = L.startProbe(50);
  await probe.ready;
  const st = {
    uno: { moveRtt: [], moveErrors: 0, movesSent: 0, gamesFinished: 0 },
    snake: { moveRtt: [], moveErrors: 0, movesSent: 0, gamesFinished: 0, stateBytes: [], tickGap: [], skippedTicks: 0, tickTimeline: [] },
  };
  const rooms = [];
  for (const s of opt.spec.split(',')) {
    const m = s.match(/^(uno|snake):(\d+)x(\d+)$/);
    if (!m) throw new Error('bad spec item "' + s + '" (only uno / snake, see --help)');
    const [, kind, humans, count] = m;
    for (let k = 0; k < +count; k++) {
      const room = await L.setupRoom(kind === 'snake' ? 'snakebattle' : 'uno', +humans, { tag: kind + k + ':' });
      room.kind = kind;
      if (kind === 'snake') L.driveSnake(room, { stats: st.snake });
      else L.driveTurnBased(room, L.unoMove, { think: [800, 1500], stats: st.uno });
      for (const c of room.clients) for (const h of c.handlers) h({ type: 'game_state', state: c.state, yourTurn: c.yourTurn }, performance.now(), 0);
      rooms.push(room);
    }
  }
  const all = rooms.flatMap(r => r.clients);
  const DROP = Math.min(opt.drop || all.length, all.length);
  const victims = all.slice(0, DROP);
  console.error(`setup: ${rooms.length} rooms, ${all.length} clients; dropping ${DROP} in ${opt.warmup} s`);
  await L.sleep(opt.warmup * 1000);
  const unoMovesBefore = st.uno.movesSent;

  // ---- the storm ----
  const before = victims.map(c => ({ c, idx: c.playerIndex, room: c.roomId, token: c.resumeToken }));
  const tDrop = Date.now();
  for (const c of victims) (opt.mode === 'close' ? c.close() : c.terminate());
  await L.sleep(RECONNECT_DELAY);
  const tRe = performance.now();
  const results = await Promise.all(before.map(async (b) => {
    if (opt.stagger) await L.sleep(Math.random() * opt.stagger);
    const a = performance.now();
    try {
      await b.c.connect();
      const joined = b.c.waitFor(m => m.type === 'room_joined' || m.type === 'error', 10000);
      b.c.send('join_room', { roomId: b.room, resumeToken: b.token, lang: 'en' });
      const m = await joined;
      const ms = performance.now() - a;
      // like room-client: a resumed seat re-renders from room_joined.state; kick the UNO driver if it's our turn
      if (m.type === 'room_joined' && m.state && Array.isArray(m.state.hands)) {
        const actor = m.state.pendingChallenge ? m.state.pendingChallenge.target : m.state.currentPlayer;
        b.c.yourTurn = actor === m.playerIndex;
        for (const h of b.c.handlers) h({ type: 'game_state', state: m.state, yourTurn: b.c.yourTurn }, performance.now(), 0);
      }
      const snakeInfo = m.state && Array.isArray(m.state.snakes)
        ? { tick: m.state.tick, winner: m.state.winner, meAlive: !!(m.state.snakes[m.playerIndex] || {}).alive, alive: m.state.snakes.filter(x => x.alive).length }
        : null;
      return { ok: m.type === 'room_joined', sameSeat: m.playerIndex === b.idx, ms, snakeInfo, connectMs: b.c.connectMs, err: m.type === 'error' ? m.code || m.message : null };
    } catch (e) { return { ok: false, err: e.message, ms: performance.now() - a }; }
  }));
  const allDoneMs = performance.now() - tRe;
  const tResumed = Date.now();
  await L.sleep(opt.after * 1000);
  // continuity: did the games keep going after the storm? Counts from the moment every client is
  // back, so any --after works. A snake room that ended during the blip restarts 2 s later.
  const snakeTicksAfter = st.snake.tickTimeline.filter(x => x[0] > tResumed).length;
  const unoMovesAfter = st.uno.movesSent - unoMovesBefore;
  probe.stop();
  await L.sleep(1200); // let instrument.js write the last full second
  for (const c of all) c.close();
  await server.stop();
  const lines = L.readMetrics(server.metricsFile, tDrop - 3000, tDrop + 8000);
  const res = {
    clients: all.length, dropped: DROP, mode: opt.mode, reconnectDelayMs: RECONNECT_DELAY, stagger: opt.stagger,
    resumed: results.filter(r => r.ok).length, sameSeat: results.filter(r => r.sameSeat).length,
    resumeMs: L.summary(results.filter(r => r.ok).map(r => r.ms)), connectMs: L.summary(results.filter(r => r.ok).map(r => r.connectMs)),
    allResumedWithinMs: +allDoneMs.toFixed(1), snakeAtResume: results.filter(r => r.snakeInfo).map(r => r.snakeInfo), errors: results.filter(r => !r.ok).map(r => r.err),
    probeAroundStorm: L.summary(probe.timeline.filter(x => x[0] >= tDrop - 1000 && x[0] <= tDrop + RECONNECT_DELAY + 3000).map(x => x[1])),
    snakeTickGapAll: L.summary(st.snake.tickGap), snakeTicksSeenAfterStorm: snakeTicksAfter, unoMovesAfterStorm: unoMovesAfter,
    serverAroundStorm: lines.map(x => ({ dt: Math.round((x.t - tDrop) / 1000), cpu: x.cpuPct, eldMax: x.eldMaxMs, clients: x.clients, sentMsgs: x.sentMsgs, sentKB: x.sentKB,
      types: Object.fromEntries(Object.entries(x.byType).map(([k, v]) => [k, v.n])) })),
  };
  fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
  console.log(JSON.stringify(res, null, 1));
  console.error(`[perf] result: ${OUT}`);
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
