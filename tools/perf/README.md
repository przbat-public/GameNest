# tools/perf

Load and response-time tools from the December 2026 performance review
(`review-artifacts/GameNest-przeglad-2026-12/raporty-zrodlowe/review-performance.md`, outside this
repository). They were moved into the repository in the "Week 0: quick fixes" stage, the first
stage of the development plan. The plan is kept outside this repository; [FORK.md](../../FORK.md)
summarizes it. Use the tools to measure what the plan's next stage, "Nothing hangs", changes
(time limits for bot moves, a pool of `worker_threads` threads for bots, pauses in real-time
games) and to check that the changes hold.

`npm test` does not run them: a real measurement takes minutes. `tests/family/perf-tools.test.js`
only checks, in about 1 s, that the scripts parse, that `run.js`, `storm.js` and `worker-demo.js`
load their modules (`--help`), and that `botbench.js` plays two easy moves of each of its default
games.

Run everything from the repository root. No fixed ports and no hard-coded temporary folders:

- `run.js` and `storm.js` start their own server on a free port (PORT=0, through
  `tests/helpers/server.js`) with `instrument.js` preloaded, and stop it at the end.
- `--port N` points them at a server that is already running instead.
- Results go to `$TMPDIR/gamenest-perf/` unless you pass `--out` or `--metrics`. The path is
  printed on standard error (stderr).

Terms used below:

- **Round-trip time**: the time from sending a message to receiving the answer.
- **p50, p90, p99**: percentiles. p50 is the median; p99 is the value that 99% of the samples
  stay under; max is the largest sample.
- **Tick**: one step of a real-time game such as snakebattle: the server advances the game and
  sends the new state. A tick gap is the time between two ticks.
- **CPU**: processor time used by the server process.
- **ELU (event-loop utilisation)**: the share of time the server's single JavaScript thread is
  busy.
- **RSS (resident set size)**: the memory held by the server process.
- **KB, MB**: kilobytes, megabytes.
- **JSON**: the plain-text data format the tools write their results in.

## Quick check that the tools work (about 30 s in all)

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
- Snakebattle: the repository's snake bot logic, at most about 4 key presses per second, sent
  only when the direction changes.
- Chess: a random legal move against a hard bot.
- Reversi and checkers: a move chosen by looking one move ahead (depth 1), against a hard bot.

A probe socket sends `join_room` for a room that does not exist, 10 times a second. Its round-trip
time shows how long the server's single thread is busy.

It measures:

- Probe round-trip time.
- Per game: round-trip time from a move to the player's own `game_state`, bytes and messages per
  client, refused moves.
- Snakebattle: tick gaps (target 120 ms), gaps over 200 and 500 ms, and extra state messages
  caused by player input.
- Response time of `/api/rooms` (the lobby's room list), with `--lobby N`.
- From `instrument.js`, server-side: processor use (CPU), event-loop utilisation (ELU),
  event-loop delay, memory (RSS) and heap, bytes and messages sent by type, `JSON.stringify`
  time, per-game `handleMove` / `tick` / `playerView` / `bot.getMove` time, and every bot move
  over 50 ms.
- Processor use (CPU) and memory (RSS) as reported by `ps` every 2 s.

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
the review's scripts used. The summary goes to standard output (stdout) as JSON. The full result,
with the probe and tick timelines, goes to `--out`.

### `storm.js`: disconnect / reconnect storm

UNO and snakebattle rooms play for `--warmup` seconds. Then `--drop` clients lose their socket at
once, as in a short Wi-Fi drop (`terminate()`, or `--mode close`). After `--reconnect-delay` ms they
come back the way `room-client.js` does: a new socket, then `join_room { roomId, resumeToken }`.

It measures:

- How many clients resumed, and how many got their own seat back.
- Resume latency.
- Whether the UNO and snake games went on afterwards: `unoMovesAfterStorm` counts UNO moves since
  the drop, `snakeTicksSeenAfterStorm` counts snake ticks received after every client was back.
  A snake room whose snakes died during the Wi-Fi drop restarts 2 s after its host sees the
  result.
- The probe and server samples around the storm.

The flags are `--spec` (uno/snake only), `--drop`, `--reconnect-delay`, `--stagger`, `--mode`,
`--warmup`, `--after`, `--out`, `--port` and `--metrics`.

### `instrument.js`: server-side sampler

Preload it into a server: `PERF_OUT=/tmp/m.jsonl node --require ./tools/perf/instrument.js server.js`.
It changes no repository file. It wraps the `ws` send, `JSON.stringify`, the game and bot module
functions, and `monitorEventLoopDelay` at runtime, and appends one line of JSON per second to
`$PERF_OUT`. `run.js` and `storm.js` read these lines back. Task 1.10 of the "Nothing hangs"
stage, "Diagnostic metrics in the debug endpoint", is meant to move this sampler into the debug
endpoint that `GAMENEST_DEBUG=1` turns on (`/api/debug`).

### `botbench.js`: offline bot cost

Bot plays bot in-process, with no server. It reports the time of each `getMove` per game
(p50/p90/p99/max), which is how long that move blocks the event loop.

```sh
node tools/perf/botbench.js [games] [easy|normal|hard]   # default chess,reversi,checkers,go9,gomoku,connect4,chinesechess hard
CAP_MS=40000 MAX_GAMES=6 MAX_PLIES=300                   # per game type: time budget, games, moves per game
```

`go9` is Go on a 9×9 board.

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

Pass the process identifier (PID) from that first log line. If `node` is a small launcher program
(a so-called shim) installed by a Node version manager that starts node as a child process
(Volta does this; nvm puts the real binary on `PATH`), `$!` is the launcher program's PID and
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
| E: Wi-Fi drop | `storm.js --spec uno:4x1,snake:4x1,uno:2x1` and `storm.js --spec uno:4x5,snake:4x5` |
| Bot cost | `botbench.js chess,reversi,checkers,go9,gomoku,connect4,chinesechess hard` (and `normal`, `easy`) |
| Worker pool | `worker-demo.js` |

Not moved into the repository in the "Week 0: quick fixes" stage: `pageweight.js`, `burst.js`,
`msgsize.js`, `reqcost.js`, `startup.js`, `statesizes.js`, `snakebotbench.js`, and the result
helpers `anaC.js`, `show.js` and `table.js`. They stay in `review-artifacts/` (outside this
repository). `srv.sh` is replaced by `startTarget()`.

## Baseline (review, 2026-12-13)

Host: Apple M3 Pro, 12 cores, Node 24.21.0, loopback only (clients and server on the same Mac).
Other servers were running on the same Mac, so allow about ±10%. These are the numbers that the
"Nothing hangs" stage should improve. That stage's definition of done (the checklist that says
when the stage is finished) asks for no bot move over about 0.5 s and a maximum snake tick gap
under about 0.6 s while hard chess and reversi bots play.

Rows that start with a letter refer to the scenarios in the table above (A = family night,
B1 and B2 = many clients, C1 and C2 = bots next to a snake room, E = Wi-Fi drop).

| Measurement | Value |
|---|---|
| A: server CPU (% of one core) | mean 10%, p99 83% |
| A: probe round-trip time | p50 0.4 ms, p99 424 ms, max 858 ms |
| A: UNO move round-trip time | p50 0.6 ms, p99 764 ms (queued behind the chess bot) |
| A: hard chess `getMove`, 21 moves | mean 501 ms, max 927 ms; 90% of all server CPU |
| A: snake tick gap (target 120 ms) | p50 120.7, p99 512, **max 1,046 ms**; 40 gaps > 500 ms in 2 min |
| A: server memory (RSS) | 82 MB idle → 228 MB after the chess searches (heap back to about 20 MB) |
| A: snake traffic | 13.0 KB/s and 10.7 messages/s per client, about 33% of it extra states caused by input |
| B1: no bots, 21 → 321 clients | CPU mean 2.0% → **4.2%** (p99 5.8%); probe p99 4.6 → 8.6 ms; snake tick p99 about 129 ms; memory (RSS) 92 → 109 MB; out 169 KB/s → 2.27 MB/s |
| B2: 19 / 37 / 82 clients (2 / 4 / 9 hard-bot rooms) | CPU mean 20 / 34 / **65%**; probe p99 516 / 513 / 1,198 ms; snake tick p99 655 / 654 / 1,312 ms |
| C1: chess + reversi + checkers bots next to snake | tick p99 916 ms, max 1,733 ms; reversi `getMove` max 1,304 ms |
| C2: the same with fast humans | tick max 7,648 ms; reversi `getMove` max 6,501 ms; snake 2.6 ticks/s instead of 8.3 |
| `botbench.js` hard, p50 / max | chess 512 / 916 ms; reversi 268-315 / **3,891 ms**; checkers 47 / 664 ms; connect4 28 / 347 ms; chinesechess 33 / 295 ms; go9 121 / 124 ms; gomoku 0.4 / 7 ms |
| `botbench.js` normal / easy | reversi normal max 3,017 ms (same search depth 6 as hard); chess normal 297 / 527 ms; reversi easy max 69 ms |
| `worker-demo.js`, 4 hard chess positions | main thread: tick gap max **899 ms** (4 ticks > 200 ms); worker: **121.5 ms** (0); bot moves 558/839/742/487 vs 543/827/739/475 ms |
| E: storm, 10 and 40 clients | 10/10 and 40/40 resumed to the same seat; p50 4.3-12.6 ms; all within 18 ms; CPU ≤ 3%. The 1.5 s Wi-Fi drop ended 3 of 5 snake rooms. |
| Startup / idle | 152 ms to the first successful web response (HTTP 200); memory (RSS) 82 MB |

## Quick checks (2026-12-14, same Mac)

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
