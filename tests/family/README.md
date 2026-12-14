# tests/family

Regression tests of the family fork, built from the repro harnesses of the December 2026 review
(`review-artifacts/GameNest-przeglad-2026-12/harnessy/`, plan task T0.5). Upstream GameNest has no
`tests/family/` folder; `scripts/run-tests.js` runs it when it is there.

Each test reproduces a confirmed bug. If the bug is still open, the test checks the correct
behaviour and is marked `todo`, so it fails without failing `npm test`. A bug that is already fixed
has its own test elsewhere in `tests/` and is only listed in the mapping table below.

## Running

```sh
npm test                                         # everything, tests/family included
node --test tests/family/*.test.js               # only this folder
node --test tests/family/departed-seat-texas.test.js
node --test --test-reporter=tap tests/family/*.test.js | grep '# TODO'   # open bugs at a glance
```

`node --test tests/family/` does not work: on Node 22 and later a bare directory argument fails
with "Cannot find module". Use the glob.

The whole folder takes under 1 s of wall time; each live test starts its own server on a free port.

## The `todo` convention

- The **parent test** builds the scene (deals, moves, a player leaving) and checks that the scene
  really happened. It is a normal test and must pass. If an upstream change breaks the set-up,
  `npm test` goes red here and the bug check below it is not silently skipped.
- The **subtests** state the correct behaviour and carry `{ todo: 'M1.x: <short reason>' }`, where
  M1.x is the plan task that will fix the bug. With the default spec reporter a failing todo
  subtest prints `⚠ <name> # M1.x: <reason>` and is listed under "failing tests", but the run
  still passes. The TAP reporter prints `not ok ... # TODO M1.x: <reason>` instead.
- When a fix lands, its todo subtests print `✔ <name> # M1.x: <reason>` (TAP: `ok ... # TODO`).
  **Remove the `todo` option in the PR that fixes the bug**, so from then on the test guards
  against regressions.

Every todo subtest below was checked to fail at `95afa51` (the Week 0 code; this folder changes no
server, game or bot code) for the reason in its label, with the same message on every run.

The departed-seat tests (M1.1) were also run against a scratch copy of the server in which
`expireSeat` hands the seat to `createBot(index)` (after cancelling an unfinished Rummikub
rearrangement). All 7 M1.1 subtests passed there, so the assertions can be met by a real fix and
do not depend on how it is built. With a bot playing the departed seat, each file then takes
1-6 s, because server bots wait 0.8-2 s per move. In the same way, the go9 subtests passed once
`bots/go9.js` compared area scores instead of stone counts.

## Reading the `npm test` output

- **Green means `ℹ fail 0`** in the summary. `ℹ todo 17` counts the open bugs listed below.
- After the summary, `✖ failing tests:` lists every failing todo subtest with its assertion and
  stack trace, about 500 lines. That block is expected on a green run: each entry is marked `⚠`
  and ends in `# M1.x: ...`.
- A real failure is marked `✖`, raises `ℹ fail` above 0, and makes `npm test` exit non-zero.
- To list only the open bugs:
  `node --test --test-reporter=tap tests/family/*.test.js | grep '# TODO'`.

## Determinism

- **Live tests** (`departed-seat-*.test.js`) start `server.js` with
  `helpers/seed-random.js` preloaded (`NODE_OPTIONS=--require ...`, `GN_TEST_SEED=<seed>`).
  `Math.random` in the server is then a seeded generator, so deals, room ids and bot delays repeat
  exactly from run to run.
- **In-process tests** wrap their random parts in `withSeed(seed, fn)` from the same file, or build
  the state by hand.
- If a game's shuffle changes upstream and a scene can no longer be built, the parent test fails.
  Try another seed: the constant at the top of the live test file (`SEED`, or `SEED_KITTEN` and
  `SEED_FUTURE` in `departed-seat-ek.test.js`).

## Helpers

- `helpers/live.js`: a port of `verify-games/harness.js` on top of `tests/helpers/server.js`.
  - `startSeededServer(seed)`.
  - `openTable(srv, game, humans, { options })`: create, join, ready, start.
  - Players that track `index`, `resumeToken`, `view`, `yourTurn`, `views` and `errors`, with
    `player.move(data)` returning `{ ok }` or `{ ok: false, code }`.
  - `settle(players)`: wait until all players have seen the same broadcasts.
  - `expireSeat(srv, leaver, witness)`: `leave_room`, close the socket, then `release_seat` from a
    new lobby socket. This is what `public/index.html` does when a player backs out and joins or
    creates another room, and it frees the seat at once instead of after the grace period.
  - `drive(remaining, { act, done, maxSteps })`: the remaining players play their turns. When none
    of them has the turn, the driver waits up to `SEAT_MOVE_WAIT_MS` (4 s) for the departed seat to
    move. If M1.1 makes a bot take over later than that, raise this constant.
- `helpers/seed-random.js`: `mulberry32`, `withSeed`, and the preload.

## Mapping: review harness → test

| Harness (review-artifacts/.../harnessy/) | Finding | Status at `95afa51` | Test |
|---|---|---|---|
| `verify-games/harness.js` | WS client, room set-up, seat expiry | tool | `helpers/live.js` |
| `verify-games/rk-live.js` | G-3a-1: a Rummikub seat leaves mid-`manipulate`; the next player inherits the phase, sees the leaver's rack in `savedHand`/`workspace`, and `cancel` gives them that rack (106 tiles → 103) | open, M1.1 | `departed-seat-rummikub.test.js`: 3 todo |
| `verify-games/texas-live.js` | G-3a-2: the Texas player to act leaves; the hand never leaves preflop | open, M1.1 | `departed-seat-texas.test.js`: 1 todo |
| `verify-games/hearts-live.js` | G-3a-3: a Hearts seat leaves; the leader plays twice in a trick (seats 0,2,3,0), later `ht_no_hand` | open, M1.1 | `departed-seat-hearts.test.js`: 1 todo |
| `verify-games/ek.js` part 1 | EK-1: seats 5-6 start without a Defuse | fixed in T0.9 | `tests/ek-defuse.test.js` (not duplicated) |
| `verify-games/ek.js` parts 2-3 | G-3a-4: the next player must place the leaver's defused kitten, or sees the leaver's See the Future cards | open, M1.1 | `departed-seat-ek.test.js`: 2 todo. These run on a live server; the harness faked the server's skip in-process, which would stay red after a server-side fix. |
| `verify-games/dg.js` | DG-1: custom words split on spaces ("biały niedźwiedź" → 2 words) | fixed in T0.14 | `tests/drawguess-custom-words.test.js` (not duplicated) |
| `verify-games/dg2.js` | DG-1: "niedzwiedz" does not match "niedźwiedź" | fixed in T0.14 | `tests/drawguess-custom-words.test.js` ("guesses ignore diacritics...") |
| `verify-games/go.js` | GO-1: after the opponent passes, the go9 bot compares stones, not area, so a bot far ahead with fewer stones never passes and plays inside its own territory | open, M1.11 (stretch) | `go-bot-pass.test.js`: 3 todo (easy/normal/hard). The board has no dame, so passing is the only sensible move (go9 scores by area, where filling dame is worth a point). |
| `verify-games/uno.js` #1, #2 | UNO-1: forgotten UNO hands the win to the next seat; a call at 2 cards is wiped | fixed in T0.8 | `tests/uno-call.test.js` (not duplicated) |
| `verify-games/uno.js` #3, #4 | UNO-2: no drawing while holding a playable card; a drawn playable card cannot be played | open, M1.6 | `uno-rules.test.js`: 2 todo |
| `verify-games/uno.js` #5 | UNO-3: an action start card has no effect | open, M1.6 | `uno-rules.test.js`: 2 todo (Skip, Draw Two). Reverse and Wild starts are left to the M1.6 design. |
| `verify-games/uno.js` #6-#8 | UNO-4: stacking defaults, +4 colour challenge while stacking | not ported | The review rated these house-rule choices rather than bugs, and the plan has no task for them. |
| `verify-games/uno.js` #9 | UNO-L: both piles empty → endless no-op draws | open, M1.6 | `uno-rules.test.js`: 1 todo |
| `verify-games/ww.js` part 1 | WW-1: the witch step lasts 25 s with a living witch who has a potion, 5-8 s otherwise, which gives her state away | open, M1.5 | `werewolf-witch-timer.test.js`: 2 todo (witch dead; no potions left) |
| `verify-games/ww.js` part 2 | WW-2: with the seer dead, `night_wolf` ends as soon as the wolves vote | not ported | The review rated this "partially": a living seer who has already checked ends the phase just as fast. No plan task. |
| `verify-games/ww.js` part 3 | WW-3: werewolf bots read the seer's private checks from the raw state | not ported | Low impact, and no plan task. Where to fix it (pass `playerView` to bots in `server.js`, or in the bot) decides what a test should check, so it is better written together with the fix. |
| `verify-architecture/m2-stuck.js` | A-M2: one ⇅ (`swap_seat`) hangs uno, davinci, monopoly and reversi at the bot's first turn | fixed in T0.7 | `tests/swap-seat-bots.test.js`. It covers those 4 games over the protocol, plus a bot↔bot swap and seats re-packed by `start_game`. The other 6 games in the m2 sweep did not hang (the stale bot still made legal moves), so porting them adds no regression signal. Not duplicated. |
| `perf/{run,lib,storm,instrument,botbench,worker-demo}.js` | review-performance.md | tools | `tools/perf/` (see its README). `perf-tools.test.js` (about 1 s) syntax-checks them, loads `run.js`, `storm.js` and `worker-demo.js` with `--help`, and has `botbench.js` play two easy moves of each default game. |

### Why each todo fails today

| Test | Failure at `95afa51` |
|---|---|
| rummikub: nobody inherits the leaver's half-done rearrangement | `seats offered a manipulate phase they never started: 1` |
| rummikub: the leaver's rack never shows up in another player's view | `seat 1 sees 11 of the leaver's tiles in savedHand` |
| rummikub: no tile is duplicated or lost | `tile count seen by seat 1: 103 !== 106` (after the "cancel" the UI offers) |
| texas: the hand still reaches the showdown | `after 16 checks/calls the hand is still in preflop` |
| hearts: every trick has one card from each of the four seats | `trick played by seats 0,2,3,0` |
| ek: nobody else has to put the leaver's kitten back | `seat 0 was asked to place the leaver's kitten` |
| ek: nobody else sees the cards the leaver peeked at | `seats shown the leaver's See the Future cards`: seat 1 sees `explode, favor, shuffle` |
| go9: easy/normal/hard bot passes | `moves instead of a pass`: every move is inside its own territory (columns 4-8) |
| werewolf: same witch step when the witch is dead / has no potion | `[5, 8]` seconds instead of `[25, 25]` |
| uno: you may draw even when you could play | `uno_have_playable_card` |
| uno: a playable card you just drew can be played at once | `g_not_your_turn` |
| uno: a Skip skips the first player | seat 0 still plays first |
| uno: a Draw Two makes the first player draw two | `seat 0 holds 7 cards, drawStack 0, seat 0 to play` |
| uno: the game ends instead of passing the turn forever | `winner` still `null` after 6 empty draws |
