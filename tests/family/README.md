# tests/family

Regression tests of the family fork. They are built from the scripts that reproduced bugs
during the December 2026 code review (reproduction scripts, kept outside this repository in
`review-artifacts/GameNest-przeglad-2026-12/harnessy/`). They were moved here in the
"Week 0: quick fixes" stage, the first stage of the development plan. The plan is kept
outside this repository; [FORK.md](../../FORK.md) summarizes it. The original project,
absswds/GameNest (upstream), has no `tests/family/` folder; `scripts/run-tests.js` runs this
folder when it is there.

Each test reproduces a confirmed bug. If the bug is still open, the test checks the correct
behaviour and is marked `todo`. A `todo` test describes a known bug that is not fixed yet:
when it fails, it is reported, but it does not make `npm test` fail. A bug that is already
fixed has its own test elsewhere in `tests/` and is only listed in the mapping table below.

## Running

```sh
npm test                                         # everything, tests/family included
node --test tests/family/*.test.js               # only this folder
node --test tests/family/departed-seat-texas.test.js
node --test --test-reporter=tap tests/family/*.test.js | grep '# TODO'   # open bugs at a glance
```

`node --test tests/family/` does not work: on Node 22 and later a bare directory argument fails
with "Cannot find module". Use the glob.

The whole folder takes under 1 s of real time; each live test (one that talks to a real running
server) starts its own server on a free port.

## The `todo` convention

- The **parent test** builds the scene (deals, moves, a player leaving) and checks that the scene
  really happened. It is a normal test and must pass. If a change in the original project breaks
  the set-up, `npm test` fails here, so the bug check below it is not silently skipped.
- The **subtests** state the correct behaviour and carry a `todo` label that says what goes
  wrong and in which stage of the development plan the fix is planned:
  `{ todo: 'known bug, not fixed yet: <what goes wrong> (planned ... in the "Nothing hangs" stage of the fork\'s development plan)' }`.
  The Go bot label reads "planned as an optional extra in the ..."; the others read
  "planned in the ...".
  These development plan tasks, all in the "Nothing hangs" stage, will fix the open bugs:

  | Development plan task | Tests of the bugs it will fix |
  |---|---|
  | Task 1.1, "A bot takes over an abandoned seat, and the person gets it back" | `departed-seat-*.test.js` (Rummikub, Texas Hold'em, Hearts, Exploding Kittens) |
  | Task 1.5, "Werewolf: the witch step always lasts the same time" | `werewolf-witch-timer.test.js` |
  | Task 1.6, "UNO: drawing by choice, playing the card just drawn, the end of the game when both piles are empty, and the effect of the start card" | `uno-rules.test.js` |
  | Task 1.11, the optional extras of the stage; here "the Go bot passes based on an estimate of territory" | `go-bot-pass.test.js` |

- With the default reporter (called "spec"), a failing todo subtest prints
  `⚠ <name> # known bug, not fixed yet: <what goes wrong> (planned ...)` and is listed under
  "failing tests", but the run still passes. The TAP reporter (Test Anything Protocol, a
  plain-text test output format) prints `not ok ... # TODO known bug, not fixed yet: ...`
  instead.
- When a fix lands, its todo subtests print `✔ <name> # known bug, not fixed yet: ...` (TAP:
  `ok ... # TODO`).
  **Remove the `todo` option in the pull request that fixes the bug**, so from then on the test
  guards against regressions.

Every todo subtest below was checked to fail at commit `95afa51` (code from the
"Week 0: quick fixes" stage; this folder changes no server, game or bot code) for the reason in
its label, with the same message on every run.

The departed-seat tests (to be fixed by task 1.1, "A bot takes over an abandoned seat, and the
person gets it back") were also run against a temporary, throwaway copy of the server in which
`expireSeat` hands the seat to `createBot(index)` (after cancelling an unfinished Rummikub
rearrangement). All 7 of these subtests passed there, so the assertions can be met by a real
fix and do not depend on how it is built. With a bot playing the departed seat, each file then
takes 1-6 s, because server bots wait 0.8-2 s per move. In the same way, the subtests for the
Go bot (`go9`, Go on a 9×9 board) passed once `bots/go9.js` compared area scores instead of
stone counts.

## Reading the `npm test` output

- **A passing run means `ℹ fail 0`** in the summary. `ℹ todo 17` counts the open bugs listed
  below.
- After the summary, `✖ failing tests:` lists every failing todo subtest with its assertion and
  stack trace, about 500 lines. That block is expected on a passing run: each entry is marked `⚠`
  and ends in `# known bug, not fixed yet: ...` (the label explained above).
- A real failure is marked `✖`, raises `ℹ fail` above 0, and makes `npm test` exit non-zero.
- To list only the open bugs:
  `node --test --test-reporter=tap tests/family/*.test.js | grep '# TODO'`.

## Determinism

- **Live tests** (`departed-seat-*.test.js`, which talk to a real running server) start
  `server.js` with `helpers/seed-random.js` preloaded (`NODE_OPTIONS=--require ...`,
  `GN_TEST_SEED=<seed>`). `Math.random` in the server is then a seeded generator (it gives the
  same sequence of numbers for the same seed), so deals, room ids and bot delays repeat exactly
  from run to run.
- **In-process tests** (which call the game code directly, without a server) wrap their random
  parts in `withSeed(seed, fn)` from the same file, or build the state by hand.
- If a game's shuffle changes in the original project and a scene can no longer be built, the
  parent test fails. Try another seed: the constant at the top of the live test file (`SEED`, or
  `SEED_KITTEN` and `SEED_FUTURE` in `departed-seat-ek.test.js`).

## Helpers

- `helpers/live.js`: a rewrite of the review's `verify-games/harness.js` on top of
  `tests/helpers/server.js`.
  - `startSeededServer(seed)`.
  - `openTable(srv, game, humans, { options })`: create, join, ready, start.
  - Players that track `index`, `resumeToken`, `view`, `yourTurn`, `views` and `errors`, with
    `player.move(data)` returning `{ ok }` or `{ ok: false, code }`.
  - `settle(players)`: wait until all players have seen the same broadcasts.
  - `expireSeat(srv, leaver, witness)`: `leave_room`, close the socket, then `release_seat` from a
    new lobby socket. This is what `public/index.html` does when a player backs out and joins or
    creates another room, and it frees the seat at once instead of after the grace period (the time the server keeps a
    disconnected player's seat).
  - `drive(remaining, { act, done, maxSteps })`: the remaining players play their turns. When none
    of them has the turn, the driver waits up to `SEAT_MOVE_WAIT_MS` (4 s) for the departed seat to
    move. If the fix for task 1.1 ("A bot takes over an abandoned seat, and the person gets it
    back") makes a bot take over later than that, raise this constant.
- `helpers/seed-random.js`: `mulberry32` (the seeded generator), `withSeed`, and the preload.

## Mapping: review reproduction script → test

| Reproduction script (review-artifacts/.../harnessy/, outside this repository) | What the review found | Status at commit `95afa51` | Test |
|---|---|---|---|
| `verify-games/harness.js` | WebSocket client, room set-up, seat expiry | tool | `helpers/live.js` |
| `verify-games/rk-live.js` | A Rummikub seat leaves while rearranging the table (the `manipulate` phase); the next player inherits the phase, sees the leaver's rack in `savedHand`/`workspace`, and `cancel` gives them that rack (106 tiles → 103) | open; to be fixed by task 1.1 ("A bot takes over an abandoned seat, and the person gets it back") | `departed-seat-rummikub.test.js`: 3 todo |
| `verify-games/texas-live.js` | The Texas Hold'em player whose turn it is leaves; the hand never gets past the first betting round (preflop) | open; to be fixed by task 1.1 ("A bot takes over an abandoned seat, and the person gets it back") | `departed-seat-texas.test.js`: 1 todo |
| `verify-games/hearts-live.js` | A Hearts seat leaves; the player who leads plays twice in a trick (seats 0,2,3,0), later the error `ht_no_hand` | open; to be fixed by task 1.1 ("A bot takes over an abandoned seat, and the person gets it back") | `departed-seat-hearts.test.js`: 1 todo |
| `verify-games/ek.js` part 1 | Exploding Kittens: seats 5-6 start without a Defuse card | fixed in the "Week 0: quick fixes" stage (every player gets a Defuse card) | `tests/ek-defuse.test.js` (not duplicated) |
| `verify-games/ek.js` parts 2-3 | Exploding Kittens: the next player must place the leaver's defused kitten, or sees the leaver's See the Future cards | open; to be fixed by task 1.1 ("A bot takes over an abandoned seat, and the person gets it back") | `departed-seat-ek.test.js`: 2 todo. These run on a live server. The review's script faked the server's skip in-process, so it would still fail after a fix in the server. |
| `verify-games/dg.js` | Kalambury (draw and guess, `drawguess`): custom words split on spaces ("biały niedźwiedź" → 2 words) | fixed in the "Week 0: quick fixes" stage (Polish words in Kalambury) | `tests/drawguess-custom-words.test.js` (not duplicated) |
| `verify-games/dg2.js` | Kalambury: "niedzwiedz" does not match "niedźwiedź" | fixed in the "Week 0: quick fixes" stage (Polish words in Kalambury) | `tests/drawguess-custom-words.test.js` ("guesses ignore diacritics...") |
| `verify-games/go.js` | After the opponent passes, the `go9` bot compares stones, not area, so a bot far ahead with fewer stones never passes and plays inside its own territory | open; to be fixed by task 1.11, an optional extra of the "Nothing hangs" stage (the Go bot passes based on an estimate of territory) | `go-bot-pass.test.js`: 3 todo (easy/normal/hard). The board has no dame (neutral points that belong to neither player), so passing is the only sensible move (`go9` scores by area, where filling dame is worth a point). |
| `verify-games/uno.js` #1, #2 | UNO: a forgotten UNO call hands the win to the next seat; a call at 2 cards is wiped | fixed in the "Week 0: quick fixes" stage (the forgotten UNO call) | `tests/uno-call.test.js` (not duplicated) |
| `verify-games/uno.js` #3, #4 | UNO: no drawing while holding a playable card; a drawn playable card cannot be played | open; to be fixed by task 1.6 ("UNO: drawing by choice, playing the drawn card, the end with empty piles and the start card") | `uno-rules.test.js`: 2 todo |
| `verify-games/uno.js` #5 | UNO: an action card turned up as the start card has no effect | open; to be fixed by task 1.6 ("UNO: drawing by choice, playing the drawn card, the end with empty piles and the start card") | `uno-rules.test.js`: 2 todo (Skip, Draw Two). Reverse and Wild start cards are left to the design of task 1.6 ("UNO: drawing by choice, playing the drawn card, the end with empty piles and the start card"). |
| `verify-games/uno.js` #6-#8 | UNO: stacking on by default, +4 colour challenge while stacking | not moved into tests | The review rated these house-rule choices rather than bugs, and the plan has no task for them. |
| `verify-games/uno.js` #9 | UNO: both piles empty → endless draws that change nothing | open; to be fixed by task 1.6 ("UNO: drawing by choice, playing the drawn card, the end with empty piles and the start card") | `uno-rules.test.js`: 1 todo |
| `verify-games/ww.js` part 1 | Werewolf: the witch step lasts 25 s with a living witch who has a potion, 5-8 s otherwise, which gives her state away | open; to be fixed by task 1.5 ("Werewolf: the witch step always lasts the same time") | `werewolf-witch-timer.test.js`: 2 todo (witch dead; no potions left) |
| `verify-games/ww.js` part 2 | Werewolf: with the seer dead, `night_wolf` ends as soon as the wolves vote | not moved into tests | The review confirmed this only partially: a living seer who has already checked ends the phase just as fast. No plan task. |
| `verify-games/ww.js` part 3 | Werewolf bots read the seer's private checks from the raw state | not moved into tests | Low impact, and no plan task. Where to fix it (pass `playerView` to bots in `server.js`, or in the bot) decides what a test should check, so it is better written together with the fix. |
| `verify-architecture/m2-stuck.js` | One press of the seat swap button (⇅, the `swap_seat` message) hangs uno, davinci, monopoly and reversi at the bot's first turn | fixed in the "Week 0: quick fixes" stage (bots are rebuilt when seats are swapped) | `tests/swap-seat-bots.test.js`. It covers those 4 games over the protocol, plus a swap between two bots and seats re-packed by `start_game`. The other 6 games that `m2-stuck.js` checked did not hang (the bot built for the old seat still made legal moves), so moving them into tests would catch no extra regression. Not duplicated. |
| `perf/{run,lib,storm,instrument,botbench,worker-demo}.js` | the performance review, `review-performance.md` | tools | `tools/perf/` (see its README). `perf-tools.test.js` (about 1 s) syntax-checks them, loads `run.js`, `storm.js` and `worker-demo.js` with `--help`, and has `botbench.js` play two easy moves of each default game. |

### Why each todo subtest fails today

| Test | Failure at commit `95afa51` |
|---|---|
| Rummikub: nobody inherits the leaver's half-done rearrangement | `seats offered a manipulate phase they never started: 1` |
| Rummikub: the leaver's rack never shows up in another player's view | `seat 1 sees 11 of the leaver's tiles in savedHand` |
| Rummikub: no tile is duplicated or lost | `tile count seen by seat 1: 103 !== 106` (after the "cancel" that the game screen offers) |
| Texas Hold'em: the hand still reaches the showdown | `after 16 checks/calls the hand is still in preflop` |
| Hearts: every trick has one card from each of the four seats | `trick played by seats 0,2,3,0` |
| Exploding Kittens: nobody else has to put the leaver's kitten back | `seat 0 was asked to place the leaver's kitten` |
| Exploding Kittens: nobody else sees the cards the leaver peeked at | `seats shown the leaver's See the Future cards`: seat 1 sees `explode, favor, shuffle` |
| Go on a 9×9 board (`go9`): easy/normal/hard bot passes | `moves instead of a pass`: every move is inside its own territory (columns 4-8) |
| Werewolf: same witch step when the witch is dead / has no potion | `[5, 8]` seconds instead of `[25, 25]` |
| UNO: you may draw even when you could play | `uno_have_playable_card` |
| UNO: a playable card you just drew can be played at once | `g_not_your_turn` |
| UNO: a Skip skips the first player | seat 0 still plays first |
| UNO: a Draw Two makes the first player draw two | `seat 0 holds 7 cards, drawStack 0, seat 0 to play` |
| UNO: the game ends instead of passing the turn forever | `winner` still `null` after 6 empty draws |
