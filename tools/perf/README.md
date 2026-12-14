# tools/perf

Load and latency tools from the December 2026 performance review
(`review-artifacts/GameNest-przeglad-2026-12/raporty-zrodlowe/review-performance.md`), moved
into the repo by plan task T0.5. Use them to measure what M1 changes (bot time budgets, a
`worker_threads` bot pool, realtime pauses) and to check that they hold.

`npm test` does not run them: a real measurement takes minutes. `tests/family/perf-tools.test.js`
only checks, in about 1 s, that the scripts parse, that `run.js`, `storm.js` and `worker-demo.js`
load their modules (`--help`), and that `botbench.js` plays two easy moves of each of its default
games.

Run everything from the repo root. No fixed ports and no scratch paths:

- `run.js` and `storm.js` start their own server on a free port (PORT=0, through
  `tests/helpers/server.js`) with `instrument.js` preloaded, and stop it at the end.
- `--port N` points them at a server that is already running instead.
- Results go to `$TMPDIR/gamenest-perf/` unless you pass `--out` or `--metrics`. The path is
  printed on stderr.

## Quick smoke run (about 30 s in all)

```sh
CAP_MS=3000 MAX_GAMES=1 node tools/perf/botbench.js chess,reversi,checkers,connect4 hard
node tools/perf/worker-demo.js 2
node tools/perf/run.js --spec uno:2x1,snake:2x1,chess:1x1 --duration 6 --think-bot 300,600 --lobby 1 --label smoke
node tools/perf/storm.js --spec uno:2x1,snake:2x1 --warmup 2 --after 2 --reconnect-delay 500
```

## The scripts

### `run.js`: load scenarios over the real protocol

Simulated players drive real rooms through `create_room`, `join_room`, `set_option`, `add_bot`,
`set_name`, `player_ready`, `start_game`, `game_move` and `game_restart`. The players are:

- UNO: random legal cards.
- Snakebattle: the repo's snake AI, at most about 4 key presses per second, sent only when the
  direction changes.
- Chess: a random legal move against a hard bot.
- Reversi and checkers: a depth-1 move against a hard bot.

A probe socket sends `join_room` for a room that does not exist, 10 times a second. Its round-trip
time shows how long the server's single thread is busy.

It measures:

- Probe RTT.
- Per game: move → own `game_state` RTT, bytes and messages per client, refused moves.
- Snakebattle: tick gaps (target 120 ms), gaps over 200 and 500 ms, and extra state messages
  caused by player input.
- `/api/rooms` latency, with `--lobby N`.
- From `instrument.js`, server-side: CPU, ELU, event-loop delay, RSS and heap, bytes and messages
  sent by type, JSON.stringify time, per-game `handleMove` / `tick` / `playerView` / `bot.getMove`
  time, and every bot move over 50 ms.
- `ps` CPU and RSS every 2 s.

```
--spec SPEC          kind:humans x rooms[@startSec], comma separated (default uno:4x1,snake:4x1,chess:1x1)
                     kinds: uno, snake, chess, reversi, checkers (the last three: 1 human + 1 hard bot)
--duration SEC       measured time after set-up (120)
--think-bot MIN,MAX  human think time in bot rooms, ms (2000,5000)
--think-uno MIN,MAX  human think time in UNO rooms, ms (1000,2500)
--lobby N            lobby pages polling /api/rooms every 5 s (0)
--label TEXT, --out FILE, --port N, --metrics FILE, --pid N
```

Each flag also has an environment variable (`SPEC`, `DURATION`, `THINK_BOT`, ...; see `--help`), as
the review's scripts used. The JSON summary goes to stdout. The full result, with the probe and
tick timelines, goes to `--out`.

### `storm.js`: disconnect / reconnect storm

UNO and snakebattle rooms play for `--warmup` seconds. Then `--drop` clients lose their socket at
once, as in a Wi-Fi blip (`terminate()`, or `--mode close`). After `--reconnect-delay` ms they come
back the way `room-client.js` does: a new socket, then `join_room { roomId, resumeToken }`.

It measures:

- How many clients resumed, and how many got their own seat back.
- Resume latency.
- Whether the UNO and snake games went on afterwards: `unoMovesAfterStorm` counts UNO moves since
  the drop, `snakeTicksSeenAfterStorm` counts snake ticks received after every client was back.
  A snake room whose snakes died during the blip restarts 2 s after its host sees the result.
- The probe and server samples around the storm.

The flags are `--spec` (uno/snake only), `--drop`, `--reconnect-delay`, `--stagger`, `--mode`,
`--warmup`, `--after`, `--out`, `--port` and `--metrics`.

### `instrument.js`: server-side sampler

Preload it into a server: `PERF_OUT=/tmp/m.jsonl node --require ./tools/perf/instrument.js server.js`.
It changes no repo file. It wraps the `ws` send, `JSON.stringify`, the game and bot module functions,
and `monitorEventLoopDelay` at runtime, and appends one JSON line per second to `$PERF_OUT`.
`run.js` and `storm.js` read these lines back. Plan task M1.10 is meant to move this sampler into
the `GAMENEST_DEBUG` API.

### `botbench.js`: offline bot cost

Bot plays bot in-process, with no server. It reports the time of each `getMove` per game
(p50/p90/p99/max), which is how long that move blocks the event loop.

```sh
node tools/perf/botbench.js [games] [easy|normal|hard]   # default chess,reversi,checkers,go9,gomoku,connect4,chinesechess hard
CAP_MS=40000 MAX_GAMES=6 MAX_PLIES=300                   # per game type: time budget, games, moves per game
```

### `worker-demo.js`: why the bot pool helps

It runs the same hard-chess searches twice, first on the main thread and then in a
`worker_thread`, while a 120 ms interval (a snakebattle tick) runs. It prints the bot move times
and the tick gaps of each mode. `node tools/perf/worker-demo.js [positions 1-4]`.

### `lib.js`

Shared code: the client, room set-up, the simulated players, the probe, `summary()`, the command
line parser, and `startTarget()`, which starts or attaches to the server.

## Attaching to a running server

```sh
PERF_OUT=/tmp/gn-metrics.jsonl PORT=0 "$(node -p process.execPath)" --require ./tools/perf/instrument.js server.js
#   first log line: "GameNest process <pid> starting"; the banner shows http://<ip>:<port>
node tools/perf/run.js --port <port> --pid <pid> --metrics /tmp/gn-metrics.jsonl --spec uno:4x2 --duration 60
```

Pass the PID from that first log line. If `node` is a version-manager shim that starts node as a
child process (Volta does this; nvm puts the real binary on `PATH`), `$!` is the shim's PID and
killing it leaves the real server running. That is why the command above starts the real binary
(`process.execPath`). Without `--metrics` the result's server section is empty (`samples: 0`);
without `--pid`, `server.ps` is empty (`{ "n": 0 }`).

## Review scenarios

The review's shell recipes (`runB.sh`, `runC.sh`) map to these runs. Use a fresh server for each,
which is the default.

| Scenario | Command |
|---|---|
| A: family night | `run.js --spec uno:4x1,snake:4x1,chess:1x1 --duration 120 --lobby 2 --label A` |
| B1: no bots, 20 → 320 clients | `run.js --spec uno:4x2,snake:4x3 --duration 60` … `--spec uno:4x40,snake:4x40` |
| B2: family sets with a hard chess bot | `run.js --spec uno:4x2,snake:4x2,chess:1x2 --duration 60` (×4: `…x4`, ×9: `…x9`) |
| C1: bots next to a snake room | `run.js --spec snake:4x1,chess:1x1@30,reversi:1x1@30,checkers:1x1@30 --duration 120 --think-bot 2000,5000` |
| C2: the same, fast humans | `run.js --spec snake:4x1,chess:1x2@30,reversi:1x2@30,checkers:1x2@30 --duration 90 --think-bot 300,600` |
| E: Wi-Fi blip | `storm.js --spec uno:4x1,snake:4x1,uno:2x1` and `storm.js --spec uno:4x5,snake:4x5` |
| Bot cost | `botbench.js chess,reversi,checkers,go9,gomoku,connect4,chinesechess hard` (and `normal`, `easy`) |
| Worker pool | `worker-demo.js` |

Not ported (not in T0.5): `pageweight.js`, `burst.js`, `msgsize.js`, `reqcost.js`,
`startup.js`, `statesizes.js`, `snakebotbench.js`, and the result helpers `anaC.js`, `show.js` and
`table.js`. They stay in `review-artifacts/`. `srv.sh` is replaced by `startTarget()`.

## Baseline (review, 2026-12-13)

Host: Apple M3 Pro, 12 cores, Node 24.21.0, loopback only. Other servers were running on the same
Mac, so allow about ±10%. These are the numbers M1 should improve. The M1 Definition of Done asks
for no bot move over about 0.5 s and a snake tick max under about 0.6 s while hard chess and
reversi bots play.

| Measurement | Value |
|---|---|
| A: server CPU (% of one core) | mean 10%, p99 83% |
| A: probe RTT | p50 0.4 ms, p99 424 ms, max 858 ms |
| A: UNO move RTT | p50 0.6 ms, p99 764 ms (queued behind the chess bot) |
| A: hard chess `getMove`, 21 moves | mean 501 ms, max 927 ms; 90% of all server CPU |
| A: snake tick gap (target 120 ms) | p50 120.7, p99 512, **max 1,046 ms**; 40 gaps > 500 ms in 2 min |
| A: RSS | 82 MB idle → 228 MB after the chess searches (heap back to about 20 MB) |
| A: snake traffic | 13.0 KB/s and 10.7 msgs/s per client, about 33% of it extra states caused by input |
| B1: no bots, 21 → 321 clients | CPU mean 2.0% → **4.2%** (p99 5.8%); probe p99 4.6 → 8.6 ms; snake tick p99 about 129 ms; RSS 92 → 109 MB; out 169 KB/s → 2.27 MB/s |
| B2: 19 / 37 / 82 clients (2 / 4 / 9 hard-bot rooms) | CPU mean 20 / 34 / **65%**; probe p99 516 / 513 / 1,198 ms; snake tick p99 655 / 654 / 1,312 ms |
| C1: chess + reversi + checkers bots next to snake | tick p99 916 ms, max 1,733 ms; reversi `getMove` max 1,304 ms |
| C2: the same with fast humans | tick max 7,648 ms; reversi `getMove` max 6,501 ms; snake 2.6 ticks/s instead of 8.3 |
| botbench hard, p50 / max | chess 512 / 916 ms; reversi 268-315 / **3,891 ms**; checkers 47 / 664 ms; connect4 28 / 347 ms; chinesechess 33 / 295 ms; go9 121 / 124 ms; gomoku 0.4 / 7 ms |
| botbench normal / easy | reversi normal max 3,017 ms (same depth 6 as hard); chess normal 297 / 527 ms; reversi easy max 69 ms |
| worker-demo, 4 hard chess positions | main thread: tick gap max **899 ms** (4 ticks > 200 ms); worker: **121.5 ms** (0); bot moves 558/839/742/487 vs 543/827/739/475 ms |
| E: storm, 10 and 40 clients | 10/10 and 40/40 resumed to the same seat; p50 4.3-12.6 ms; all within 18 ms; CPU ≤ 3%. The 1.5 s blip ended 3 of 5 snake rooms. |
| Startup / idle | 152 ms to the first HTTP 200; RSS 82 MB |

## Smoke runs (2026-12-14, same Mac)

These used tiny parameters, so they only show that the tools work. Do not compare them with the
baseline.

| Command | Result |
|---|---|
| `CAP_MS=3000 MAX_GAMES=1 botbench.js chess,reversi,checkers,connect4 hard` | chess p50 482 / max 657 ms (7 moves); reversi max 520 ms; checkers max 75 ms; connect4 max 274 ms; 10.7 s |
| `CAP_MS=1500 MAX_GAMES=1 MAX_PLIES=20 botbench.js go9,gomoku,chinesechess,reversi normal` | go9 max 13 ms; gomoku 0.6 ms; chinesechess 159 ms; reversi 315 ms |
| `worker-demo.js 2` | main: bot 562/836 ms, tick max 894.5 ms (2 > 200 ms); worker: 550/820 ms, tick max 121.6 ms (0) |
| `run.js --spec uno:2x1,snake:2x1,chess:1x1 --duration 6 --think-bot 300,600 --lobby 1` | set-up 327 ms; probe p99 357 ms; snake tick p50 120.5 / max 454 ms; slow chess-bot moves max 405 ms; server CPU mean 22%; 5 server samples; 7.8 s |
| `storm.js --spec uno:2x1,snake:2x1 --warmup 2 --after 2 --reconnect-delay 500` | 4/4 resumed to the same seat; p50 6.8 ms; all within 9.5 ms; 32 snake ticks and 2 UNO moves after the storm; probe max 4.4 ms; 6.2 s |
| `run.js --port <p> --pid <pid> --metrics <file>` against a server started by hand | server samples and `ps` CPU present; slow bot move 484 ms |
