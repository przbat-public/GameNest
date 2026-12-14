'use strict';
// Server-side sampler, preloaded with `node --require ./tools/perf/instrument.js server.js`
// (run.js and storm.js do this for you). It changes no file of the repository: it only wraps
// functions at runtime and appends one JSON line per second to $PERF_OUT (default:
// gamenest-perf/server-metrics.jsonl in the operating system's temporary folder) with:
//   event-loop delay (mean, median p50, 99th percentile p99, max), event-loop utilisation,
//   processor (CPU) use in %, memory held by the server process (resident set size, RSS) and the
//   JavaScript heap,
//   WebSocket bytes and messages sent (by message type), JSON.stringify time,
//   per-game handleMove/tick/playerView and bot getMove timings, and every bot move > 50 ms.
const { monitorEventLoopDelay, performance } = require('perf_hooks');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.PERF_OUT || path.join(os.tmpdir(), 'gamenest-perf', 'server-metrics.jsonl');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, '');

const eld = monitorEventLoopDelay({ resolution: 5 });
eld.enable();
let eluPrev = performance.eventLoopUtilization();
let cpuPrev = process.cpuUsage();
let tPrev = performance.now();

// ---- WebSocket send accounting (the same `ws` module instance server.js loads) ----
const WS = require(require.resolve('ws', { paths: [ROOT] }));
const sent = { bytes: 0, msgs: 0, byType: Object.create(null) };
const origSend = WS.prototype.send;
WS.prototype.send = function (data, opts, cb) {
  let len = 0, type = '?';
  if (typeof data === 'string') {
    len = Buffer.byteLength(data);
    if (data.startsWith('{"type":"')) type = data.slice(9, data.indexOf('"', 9));
  } else if (data && data.length !== undefined) len = data.length;
  sent.bytes += len; sent.msgs++;
  const b = sent.byType[type] || (sent.byType[type] = { n: 0, bytes: 0, max: 0 });
  b.n++; b.bytes += len; if (len > b.max) b.max = len;
  return origSend.call(this, data, opts, cb);
};

// ---- JSON.stringify time ----
const origStringify = JSON.stringify;
const js = { n: 0, ms: 0, max: 0 };
JSON.stringify = function () {
  const a = performance.now();
  const r = origStringify.apply(JSON, arguments);
  const d = performance.now() - a;
  js.n++; js.ms += d; if (d > js.max) js.max = d;
  return r;
};

// ---- per-function timings for game/bot modules (wrapped after server.js has loaded them) ----
const fnStats = Object.create(null); // key -> {n, ms, max}
function rec(key, d) {
  const s = fnStats[key] || (fnStats[key] = { n: 0, ms: 0, max: 0 });
  s.n++; s.ms += d; if (d > s.max) s.max = d;
}
function wrap(obj, prop, key) {
  const f = obj[prop];
  if (typeof f !== 'function' || f.__wrapped) return;
  const w = function () {
    const a = performance.now();
    try { return f.apply(this, arguments); } finally { rec(key, performance.now() - a); }
  };
  w.__wrapped = true;
  obj[prop] = w;
}
const botMoveLog = []; // individual slow bot moves (> 50 ms)
setImmediate(() => {
  for (const id of Object.keys(require.cache)) {
    if (id.startsWith(path.join(ROOT, 'games') + path.sep) && !id.includes(path.sep + 'lib' + path.sep) && !id.includes('vendor')) {
      const m = require.cache[id].exports;
      if (!m || typeof m.handleMove !== 'function') continue;
      wrap(m, 'handleMove', m.name + '.handleMove');
      wrap(m, 'tick', m.name + '.tick');
      wrap(m, 'playerView', m.name + '.playerView');
    }
    if (id.startsWith(path.join(ROOT, 'bots') + path.sep) && !id.includes(path.sep + 'lib' + path.sep)) {
      const m = require.cache[id].exports;
      if (!m || typeof m.createBot !== 'function' || m.createBot.__wrapped) continue;
      const orig = m.createBot;
      const name = m.name;
      const cb = function () {
        const bot = orig.apply(this, arguments);
        if (bot && typeof bot.getMove === 'function' && !bot.getMove.__wrapped) {
          const g = bot.getMove;
          const w = function () {
            const a = performance.now();
            try { return g.apply(this, arguments); } finally {
              const d = performance.now() - a;
              rec(name + '.bot.getMove', d);
              if (d > 50) botMoveLog.push({ t: Date.now(), game: name, ms: +d.toFixed(1) });
            }
          };
          w.__wrapped = true;
          bot.getMove = w;
        }
        return bot;
      };
      cb.__wrapped = true;
      m.createBot = cb;
    }
  }
});

// Count open sockets: remember the WebSocketServer when it emits 'listening' / 'connection'.
let wsServerRef = null;
const origEmit = WS.WebSocketServer.prototype.emit;
WS.WebSocketServer.prototype.emit = function (ev) {
  if (ev === 'connection' || ev === 'listening') wsServerRef = this;
  return origEmit.apply(this, arguments);
};

setInterval(() => {
  const now = performance.now();
  const dt = now - tPrev; tPrev = now;
  const elu = performance.eventLoopUtilization(eluPrev); eluPrev = performance.eventLoopUtilization();
  const cpu = process.cpuUsage(cpuPrev); cpuPrev = process.cpuUsage();
  const mu = process.memoryUsage();
  const line = {
    t: Date.now(),
    cpuPct: +(((cpu.user + cpu.system) / 1000) / dt * 100).toFixed(1),
    elu: +elu.utilization.toFixed(3),
    eldMeanMs: +(eld.mean / 1e6).toFixed(2),
    eldP50Ms: +(eld.percentile(50) / 1e6).toFixed(2),
    eldP99Ms: +(eld.percentile(99) / 1e6).toFixed(2),
    eldMaxMs: +(eld.max / 1e6).toFixed(2),
    rssMB: +(mu.rss / 1048576).toFixed(1),
    heapMB: +(mu.heapUsed / 1048576).toFixed(1),
    extMB: +((mu.external + mu.arrayBuffers) / 1048576).toFixed(1),
    clients: wsServerRef ? wsServerRef.clients.size : 0,
    sentKB: +(sent.bytes / 1024).toFixed(1),
    sentMsgs: sent.msgs,
    byType: sent.byType,
    stringify: { n: js.n, ms: +js.ms.toFixed(2), max: +js.max.toFixed(2) },
    fn: fnStats,
    slowBot: botMoveLog.splice(0),
  };
  fs.appendFileSync(OUT, origStringify(line) + '\n');
  eld.reset();
  sent.bytes = 0; sent.msgs = 0; sent.byType = Object.create(null);
  js.n = 0; js.ms = 0; js.max = 0;
  for (const k of Object.keys(fnStats)) delete fnStats[k];
}, 1000).unref();
