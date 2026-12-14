'use strict';
// Offline bot micro-benchmark, ported from perf/botbench.js (a script from the December 2026 code
// review of GameNest, kept outside this repository): how long does one bot.getMove block the event
// loop, per game and difficulty? Bot plays bot (both seats the same difficulty) in-process, no
// server. Prints one JSON line per game.
//
//   node tools/perf/botbench.js [games] [difficulty]
//   games:      comma list of games/<name>.js with a bots/<name>.js   (chess,reversi,checkers,go9,gomoku,connect4,chinesechess)
//   difficulty: easy | normal | hard                                   (hard)
//   CAP_MS:     time budget per game, in milliseconds                  (40000)
//   MAX_GAMES:  bot-vs-bot games per game type                         (6)
//   MAX_PLIES:  moves per game                                         (300)
const path = require('path');
const { performance } = require('perf_hooks');

const ROOT = path.resolve(__dirname, '..', '..');
const games = (process.argv[2] || 'chess,reversi,checkers,go9,gomoku,connect4,chinesechess').split(',');
const diff = process.argv[3] || 'hard';
const CAP_MS = +(process.env.CAP_MS || 40000);
const MAX_GAMES = +(process.env.MAX_GAMES || 6);
const MAX_PLIES = +(process.env.MAX_PLIES || 300);

function pct(arr, p) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))];
}

for (const g of games) {
  const gm = require(path.join(ROOT, 'games', g + '.js'));
  const bm = require(path.join(ROOT, 'bots', g + '.js'));
  const times = [];
  const t0 = performance.now();
  let played = 0, errors = 0;
  while (performance.now() - t0 < CAP_MS && played < MAX_GAMES) {
    const state = gm.createState();
    state._playerCount = 2; state._realPlayerCount = 1; state._hasBots = true;
    state._options = { difficulty: diff }; state._lang = 'en';
    if (gm.initGame) gm.initGame(state, 2);
    const bots = [bm.createBot(0), bm.createBot(1)];
    for (let ply = 0; ply < MAX_PLIES && state.winner == null && performance.now() - t0 < CAP_MS; ply++) {
      const actor = gm.getCurrentActor ? gm.getCurrentActor(state) : state.currentPlayer;
      const a = performance.now();
      let mv;
      try { mv = bots[actor].getMove(state); } catch (e) { errors++; break; }
      times.push(performance.now() - a);
      const err = gm.handleMove(mv, state, actor);
      if (err) { errors++; break; }
    }
    played++;
  }
  console.log(JSON.stringify({ game: g, diff, moves: times.length, games: played, errors,
    p50: +pct(times, 50).toFixed(1), p90: +pct(times, 90).toFixed(1), p99: +pct(times, 99).toFixed(1),
    max: times.length ? +Math.max(...times).toFixed(1) : 0,
    mean: times.length ? +(times.reduce((s, x) => s + x, 0) / times.length).toFixed(1) : 0 }));
}
