'use strict';
// Worker-thread prototype (ported from the 2026-12 review's perf/worker-demo.js): runs the same
// hard chess bot searches on the main thread and then in a worker_thread, while a 120 ms interval
// (the realtime tick of snakebattle) runs on the main thread. Prints one JSON line per mode with
// the bot move times and the tick gaps the interval saw.
//
//   node tools/perf/worker-demo.js [positions]    positions: how many of the 4 built-in FENs (1-4, default 4)
const { Worker, isMainThread, parentPort } = require('worker_threads');
const { performance } = require('perf_hooks');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const FENS = [
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5',
  'r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P1b1/2NP1N2/PPP2PPP/R2Q1RK1 w - - 4 8',
  'r1bq1rk1/pp3ppp/2n1pn2/2bp4/2B5/2N1PN2/PP3PPP/R1BQ1RK1 w - - 0 8',
];
function stateFor(fen) { return { fen, currentPlayer: 0, winner: null, _options: { difficulty: 'hard' }, _positions: {} }; }

if (!isMainThread) {
  const bot = require(path.join(ROOT, 'bots/chess.js')).createBot(0);
  parentPort.on('message', (fen) => {
    const a = performance.now();
    const mv = bot.getMove(stateFor(fen));
    parentPort.postMessage({ mv, ms: performance.now() - a });
  });
} else {
  const positions = FENS.slice(0, Math.max(1, Math.min(FENS.length, +(process.argv[2] || FENS.length))));
  (async () => {
    for (const mode of ['main', 'worker']) {
      const gaps = [];
      let last = performance.now();
      const t = setInterval(() => { const n = performance.now(); gaps.push(n - last); last = n; }, 120);
      const botMs = [];
      if (mode === 'main') {
        const bot = require(path.join(ROOT, 'bots/chess.js')).createBot(0);
        for (const fen of positions) {
          await new Promise(r => setTimeout(r, 300));
          const a = performance.now();
          bot.getMove(stateFor(fen));
          botMs.push(performance.now() - a);
        }
      } else {
        const w = new Worker(__filename);
        for (const fen of positions) {
          await new Promise(r => setTimeout(r, 300));
          const a = performance.now();
          await new Promise(r => { w.once('message', () => { botMs.push(performance.now() - a); r(); }); w.postMessage(fen); });
        }
        await w.terminate();
      }
      await new Promise(r => setTimeout(r, 300));
      clearInterval(t);
      const s = gaps.slice(1).sort((a, b) => a - b);
      console.log(JSON.stringify({ mode, botMoveMs: botMs.map(x => +x.toFixed(0)), tickGapP50: +s[Math.floor(s.length / 2)].toFixed(1), tickGapMax: +s[s.length - 1].toFixed(1), ticksOver200: s.filter(x => x > 200).length }));
    }
  })();
}
