'use strict';
// Load scenario runner, ported from perf/run.js (a script from the December 2026 code review of
// GameNest, kept outside this repository). See tools/perf/README.md.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const http = require('http');
const { performance } = require('perf_hooks');
const L = require('./lib');

const HELP = `usage: node tools/perf/run.js [options]

Simulated players drive real rooms over the WebSocket protocol while a probe socket measures how
busy the server is. Prints a JSON summary and writes the full result (with timelines) to --out.

  --spec SPEC        comma list of kind:humans x rooms[@startSec]          [SPEC]  (uno:4x1,snake:4x1,chess:1x1)
                     kinds: uno, snake (snakebattle), chess / reversi / checkers (1 human + 1 hard bot)
                     for example chess:1x3@30 = 3 chess rooms created 30 s into the run
  --duration SEC     how long to measure after setup                         [DURATION] (120)
  --think-bot MIN,MAX  human think time in bot rooms, ms                     [THINK_BOT] (2000,5000)
  --think-uno MIN,MAX  human think time in UNO rooms, ms                     [THINK_UNO] (1000,2500)
  --lobby N          lobby pages polling /api/rooms every 5 s               [LOBBY] (0)
  --label TEXT       label stored in the result                             [LABEL]
  --out FILE         result JSON                                            [OUT] (<tmp>/gamenest-perf/run-<label>-<time>.json)
  --port N           use a server already running on this port instead of starting one  [PORT_UNDER_TEST]
  --metrics FILE     server samples (instrument.js output); with --port, only if that server has the preload  [METRICS]
  --pid N            with --port: sample this process with ps                [SERVER_PID]
`;

const opt = L.cli({
  spec: { env: 'SPEC', default: 'uno:4x1,snake:4x1,chess:1x1' },
  duration: { env: 'DURATION', default: '120', parse: Number },
  'think-bot': { env: 'THINK_BOT', default: '2000,5000', parse: L.range },
  'think-uno': { env: 'THINK_UNO', default: '1000,2500', parse: L.range },
  lobby: { env: 'LOBBY', default: '0', parse: Number },
  label: { env: 'LABEL', default: '' },
  out: { env: 'OUT' },
  port: { env: 'PORT_UNDER_TEST', parse: Number },
  metrics: { env: 'METRICS' },
  pid: { env: 'SERVER_PID', parse: Number },
}, HELP);

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = opt.out || path.join(L.defaultOutDir(), `run-${opt.label || 'x'}-${stamp}.json`);
const METRICS = opt.metrics || (opt.port ? null : path.join(L.defaultOutDir(), `run-${opt.label || 'x'}-${stamp}.metrics.jsonl`));

const GAMES = {
  uno: { game: 'uno', bots: 0, drive: 'turn', pick: L.unoMove, think: opt['think-uno'] },
  snake: { game: 'snakebattle', bots: 0, drive: 'snake' },
  chess: { game: 'chess', bots: 1, options: { difficulty: 'hard' }, drive: 'turn', pick: L.chessMove, think: opt['think-bot'] },
  reversi: { game: 'reversi', bots: 1, options: { difficulty: 'hard' }, drive: 'turn', pick: L.reversiMove, think: opt['think-bot'] },
  checkers: { game: 'checkers', bots: 1, options: { difficulty: 'hard' }, drive: 'turn', pick: L.checkersMove, think: opt['think-bot'] },
};

function mkStats() {
  return { moveRtt: [], moveErrors: 0, movesSent: 0, gamesFinished: 0, stateBytes: [], tickGap: [], skippedTicks: 0, tickTimeline: [], rooms: 0, clients: [] };
}

(async () => {
  const items = opt.spec.split(',').map(s => {
    const m = s.match(/^(\w+):(\d+)x(\d+)(?:@(\d+))?$/);
    if (!m || !GAMES[m[1]]) throw new Error('bad spec item "' + s + '" (see --help)');
    return { kind: m[1], humans: +m[2], count: +m[3], at: +(m[4] || 0) };
  });
  const server = await L.startTarget({ port: opt.port, metrics: METRICS });
  const serverPid = server.pid || opt.pid || null;
  const lagGen = L.loadGenLag();
  const probe = L.startProbe(100);
  await probe.ready;
  const stats = {};
  const stops = [];
  const allClients = [];
  const t0 = Date.now();
  const psSamples = [];
  const psTimer = serverPid && setInterval(() => {
    execFile('ps', ['-o', '%cpu=,rss=', '-p', String(serverPid)], (e, out) => {
      if (e) return;
      const [cpu, rss] = out.trim().split(/\s+/).map(Number);
      psSamples.push({ t: Date.now(), cpu, rssMB: +(rss / 1024).toFixed(1) });
    });
  }, 2000);

  const setupFailures = [];
  const lobbyLat = [];
  const lobbyTimers = [];
  for (let i = 0; i < opt.lobby; i++) lobbyTimers.push(setInterval(() => {
    const a = performance.now();
    http.get(L.target.httpUrl + '/api/rooms', (res) => { res.resume(); res.on('end', () => lobbyLat.push(performance.now() - a)); }).on('error', () => {});
  }, 5000));
  async function launch(it) {
    const g = GAMES[it.kind];
    const st = stats[it.kind] || (stats[it.kind] = mkStats());
    const jobs = [];
    for (let k = 0; k < it.count; k++) {
      jobs.push((async () => {
        try {
          const room = await L.setupRoom(g.game, it.humans, { bots: g.bots, options: g.options || {}, tag: it.kind + k + ':' });
          st.rooms++;
          st.clients.push(...room.clients);
          allClients.push(...room.clients);
          stops.push(g.drive === 'snake' ? L.driveSnake(room, { stats: st }) : L.driveTurnBased(room, g.pick, { think: g.think, stats: st }));
          // kick the first mover (the game_started already arrived before the driver was attached)
          for (const c of room.clients) for (const h of c.handlers) h({ type: 'game_state', state: c.state, yourTurn: c.yourTurn, _synthetic: true }, performance.now(), 0);
        } catch (e) { setupFailures.push(it.kind + ': ' + e.message); }
      })());
      if (it.count > 4) await L.sleep(30); // stagger room creation a bit, like people arriving
    }
    await Promise.all(jobs);
  }
  const delayed = [];
  for (const it of items) {
    if (it.at > 0) delayed.push(new Promise(r => setTimeout(() => launch(it).then(r), it.at * 1000)));
    else await launch(it);
  }
  const tReady = Date.now();
  console.error(`[${opt.label}] setup done in ${tReady - t0} ms, clients=${allClients.length}; running ${opt.duration}s`);
  await L.sleep(opt.duration * 1000);
  await Promise.all(delayed);
  const tEnd = Date.now();
  for (const s of stops) s();
  if (psTimer) clearInterval(psTimer);
  for (const t of lobbyTimers) clearInterval(t);
  probe.stop();
  const genLag = lagGen();
  await L.sleep(1200); // let instrument.js write the last full second
  for (const c of allClients) c.close();
  await server.stop();

  // ---- collect ----
  const secs = (tEnd - tReady) / 1000;
  const result = { label: opt.label, spec: opt.spec, tReady, tEnd, durationS: +secs.toFixed(1), setupMs: tReady - t0, clients: allClients.length + 1, setupFailures,
    probeRtt: L.summary(probe.rtts), lobbyHttpMs: L.summary(lobbyLat), probeTimeline: probe.timeline, loadGenLag: genLag, games: {} };
  for (const [kind, st] of Object.entries(stats)) {
    const bytes = st.clients.map(c => c.bytesIn), msgs = st.clients.map(c => c.msgsIn);
    const g = { rooms: st.rooms, clients: st.clients.length, movesSent: st.movesSent, moveErrors: st.moveErrors, gamesFinished: st.gamesFinished,
      moveRttMs: L.summary(st.moveRtt),
      bytesPerSecPerClient: L.summary(bytes.map(b => b / secs)), msgsPerSecPerClient: L.summary(msgs.map(m => m / secs)) };
    if (kind === 'snake') {
      g.tickGapMs = L.summary(st.tickGap);
      g.tickGapsOver200 = st.tickGap.filter(x => x > 200).length;
      g.tickGapsOver500 = st.tickGap.filter(x => x > 500).length;
      g.skippedTicks = st.skippedTicks;
      g.extraStateMsgs = st.extraStates || 0;
      g.stateMsgBytes = L.summary(st.stateBytes);
      g.tickTimeline = st.tickTimeline.map(x => [x[0], +x[1].toFixed(1)]);
    }
    g.errorCodes = {};
    for (const c of st.clients) for (const e of c.errors) g.errorCodes[e] = (g.errorCodes[e] || 0) + 1;
    result.games[kind] = g;
  }
  // server metrics for the steady-state window
  const lines = L.readMetrics(server.metricsFile, tReady + 1000, tEnd);
  const col = (k) => lines.map(x => x[k]);
  const fnAgg = {};
  const typeAgg = {};
  let slowBot = [];
  for (const x of lines) {
    for (const [k, v] of Object.entries(x.fn)) { const a = fnAgg[k] || (fnAgg[k] = { n: 0, ms: 0, max: 0 }); a.n += v.n; a.ms += v.ms; a.max = Math.max(a.max, v.max); }
    for (const [k, v] of Object.entries(x.byType)) { const a = typeAgg[k] || (typeAgg[k] = { n: 0, bytes: 0, max: 0 }); a.n += v.n; a.bytes += v.bytes; a.max = Math.max(a.max, v.max); }
    slowBot = slowBot.concat(x.slowBot);
  }
  for (const v of Object.values(fnAgg)) { v.ms = +v.ms.toFixed(1); v.max = +v.max.toFixed(1); v.meanMs = +(v.ms / v.n).toFixed(3); }
  const n = lines.length || 1;
  result.server = {
    samples: lines.length,
    cpuPct: L.summary(col('cpuPct')), elu: L.summary(col('elu').map(x => x * 100)),
    eldP99Ms: L.summary(col('eldP99Ms')), eldMaxMs: L.summary(col('eldMaxMs')), eldMeanMs: L.summary(col('eldMeanMs')),
    rssMB: L.summary(col('rssMB')), heapMB: L.summary(col('heapMB')),
    sentKBps: L.summary(col('sentKB')), sentMsgsPerSec: L.summary(col('sentMsgs')),
    stringifyMsPerSec: L.summary(lines.map(x => x.stringify.ms)), stringifyMaxMs: L.summary(lines.map(x => x.stringify.max)),
    byTypePerSec: Object.fromEntries(Object.entries(typeAgg).map(([k, v]) => [k, { msgsPerSec: +(v.n / n).toFixed(1), KBps: +(v.bytes / n / 1024).toFixed(1), avgBytes: Math.round(v.bytes / v.n), maxBytes: v.max }])),
    fn: fnAgg, slowBotMoves: slowBot.length, slowBotMs: L.summary(slowBot.map(x => x.ms)), slowBotLog: slowBot,
    ps: { cpu: L.summary(psSamples.map(x => x.cpu)), rssMB: L.summary(psSamples.map(x => x.rssMB)) },
  };
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  const brief = JSON.parse(JSON.stringify(result));
  delete brief.probeTimeline; delete brief.server.slowBotLog;
  for (const g of Object.values(brief.games)) delete g.tickTimeline;
  console.log(JSON.stringify(brief, null, 1));
  console.error(`[perf] full result: ${OUT}`);
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
