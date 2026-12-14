# AGENTS.md

Guidance for coding agents (and humans) working in this repository. `CLAUDE.md` only
imports this file.

This is a **family fork** of [absswds/GameNest](https://github.com/absswds/GameNest): a LAN
multiplayer board/card/party game server that a Polish family runs on a Mac with no internet,
for iPads, Android tablets and phones at `http://<LAN-IP>:3000`. The fork stays a **thin
overlay close to upstream**. Read [FORK.md](FORK.md) (Polish, with an English summary) for
the branch model, the sync runbook and the Week 0 status. The host manual for the family is
[docs/pl/HOST.md](docs/pl/HOST.md).

Upstream's own contributor guide, [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md), and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) are useful, more detailed background. Do not edit
them; read them. Where they differ from this file, this file wins (for example the fork uses
`npm ci` and adds no dependencies, and lobby strings live in `catalog-zh.js` / `catalog-en.js`).

## Overlay rules (read before editing any upstream file)

Every line changed in an upstream file can conflict at the next upstream merge (upstream
ships a release about every 3 weeks). So:

| Kind of change | Where it goes |
|---|---|
| Generic fix or improvement any GameNest user would want | Upstream file, small diff in upstream style, meant for an **upstream PR** (merged into the fork without waiting) |
| Fork-only feature | **New files**: `fork/*` (server), `public/fork/*` (client), `scripts/macos/*`, `docs/pl/*`, `tests/fork-*.test.js`, later `public/js/lang/pl.js` etc. and new games |
| Family content or data | Never in git: `content/` and `data/` are gitignored (see FORK.md, T0.4) |
| `android/`, `desktop-entry.js`, the `pkg` config in `package.json`, `README*`, upstream docs (`docs/ARCHITECTURE.md`, `docs/releases/`, `.github/*.md`, issue templates) | **Do not touch.** Deleting or rewriting them makes every upstream commit to them a conflict. |
| `.github/workflows/*` | Only the existing guards (`if: github.repository == 'absswds/GameNest'`, the lockfile registry check). Fork-only workflows go in new files. |

**Hook budget.** Fork features may touch upstream files only here:

1. `server.js` loads `fork/index.js` (one guarded line near the top; it is guarded with
   `fs.existsSync` because the Android asset copy does not ship `fork/`). Event emitters may
   be added next to it until upstream accepts an events seam.
2. One `<script src="/fork/boot.js" defer></script>` in `public/game.html` (present) and in
   `public/index.html` (allowed, not added yet). Client features are registered in the
   `features` list of `public/fork/boot.js`, with a page filter.
3. The language registry (planned for the Polish milestone).

Anything else in an upstream file that is not a generic, upstreamable fix: stop and ask the
owner. Also:

- No markup edits for fork features: wire UI at runtime from `public/fork/*`.
- No mass reformatting, no renames, no translating or rewriting Chinese comments.
- Fork documentation goes in new files (`FORK.md`, `docs/pl/`).
- Mark new fork files with a short `Fork-only` header comment, like `fork/index.js` and
  `public/fork/*.js`.
- Do not create or commit `.claude/settings.json` (the owner adds it after reviewing it) and
  never `.claude/settings.local.json`. Agents do not change permission settings.

## Project layout

- `server.js` - everything server-side in one file: Express 4 routes, WebSocket protocol,
  room lifecycle, seats, bot scheduling, per-player broadcasts. HTTP and WebSocket share
  port 3000.
- `games/*.js` - game modules, auto-loaded at startup. Files without `createState` and
  `handleMove` (word lists such as `drawguess-words.js`, `quizrace-q-*.js`) are skipped.
  Shared helpers in `games/lib/`.
- `bots/*.js` - bots, auto-loaded; `bots/lib/difficulty.js` holds the difficulty tiers.
- `lang/server-zh.js`, `lang/server-en.js` - server strings (error keys from `handleMove`).
- `public/index.html` - lobby. `public/game.html` - room page (waiting room and game);
  it loads every renderer with a `<script>` tag.
- `public/js/room-client.js` - WebSocket client, waiting room, options UI, result screen.
- `public/js/renderers/*.js` - one renderer per game.
- `public/js/game-catalog.js` - lobby catalog (zh base, order, `maxPlayers`, `SOLO_GAMES`);
  `public/js/lang/catalog-zh.js` / `catalog-en.js` - localized catalog fields.
- `public/js/lang/zh.js`, `en.js` - UI strings; `public/js/tutorials.js` - rules
  (`TUTORIALS_ZH` and `TUTORIALS_EN`).
- `mcp/` - separate package (own `package.json`, Node 20+) that lets an AI client play a seat.
  `mcp/move-guides.js` documents each game's move format.
- `fork/` - fork-only server code (`fork/index.js`: timestamped crash logging).
- `public/fork/` - fork-only client code (`boot.js` loader, `keepawake.js` and its videos).
- `scripts/macos/` - fork-only Mac host scripts (LaunchAgent, `GameNest.command`).
- `scripts/sim-*.js` - simulations (`node scripts/sim-xxx.js`), not part of `npm test`.
- `tests/*.test.js` - `node:test` suites; `tests/helpers/server.js` starts real servers.
- `android/`, `desktop-entry.js` - upstream Android and Windows packaging (do not touch).

## Commands

```bash
npm ci                                  # install (needs internet; npm 12 works since the lockfile fix)
npm start                               # node server.js on port 3000 (3001..3005 if taken)
PORT=0 node server.js                   # any free port; PORT=<n> is fixed and exits if taken
GAMENEST_DEBUG=1 node server.js         # enables /api/debug (dumps raw state incl. hands)
npm run check                           # node --check over server.js, games, bots, public/js, scripts, tests
npm test                                # tests/*.test.js and tests/family/*.test.js via node --test (~35 s)
node --test tests/uno-call.test.js      # one file
node --test tests/family/*.test.js      # only the family regression tests (<1 s)
node --test --test-name-pattern "swap" tests/swap-seat-bots.test.js
```

- `npm run check` does **not** scan `fork/` or `public/fork/`; `tests/fork-syntax.test.js`
  and `tests/fork-keepawake.test.js` cover them.
- `scripts/run-tests.js` decides which files `npm test` runs: the top-level `tests/*.test.js`
  and, when the folder exists, `tests/family/*.test.js` (no other subfolders). Six MCP tests
  are skipped unless `npm ci --prefix mcp` was run while online.
- `tests/family/` holds the review harnesses turned into regression tests (plan T0.5). Read
  `tests/family/README.md` before adding a test there. Tests for bugs that are still open are
  `todo` subtests: they fail without failing `npm test`. Remove the `todo` option in the commit
  that fixes the bug. Use the glob `tests/family/*.test.js`; a bare directory argument fails on
  Node 22+.
- **Green means `ℹ fail 0` in the summary.** A green `npm test` still ends with a long
  `✖ failing tests:` block (about 500 lines): those are the open-bug `todo` subtests, marked `⚠`
  and ending in `# M1.x: ...`. That block is expected. A real failure is marked `✖`, raises
  `ℹ fail` above 0 and makes `npm test` exit non-zero. To list only the open bugs:
  `node --test --test-reporter=tap tests/family/*.test.js | grep '# TODO'`.
- `tools/perf/` holds the load and bot-cost tools from the review (not part of `npm test`); see
  `tools/perf/README.md`.
- Protocol tests use the shared helper; each call starts its own `node server.js` with
  `PORT=0`, so tests run in parallel and pass while a real GameNest holds port 3000:

  ```js
  const { startServer, connect } = require('./helpers/server');
  const srv = await startServer();                 // { port, url, wsUrl, stop() }
  const a = await connect(srv);                    // already open
  a.send('create_room', { game: 'uno', lang: 'en' });
  const created = await a.waitFor('room_created'); // next message of that type; { seen: true } also checks past ones
  await a.close(); await srv.stop();               // always stop servers (t.after or finally)
  ```

- `scripts/macos/*.sh`: agents run them **only** with `--dry-run` (or `status.sh`, which only
  reads). Never install a LaunchAgent, write to `~/Library/LaunchAgents`, or change firewall or
  system settings.
- Kill every server process you start. Never `npm install` new dependencies without the owner.

## Node 18 compatibility

`package.json` says `node >=18`, `.nvmrc` says 22 (the Mac runs 22 or newer), and CI runs
Node 18, 20, 22 and 24. Upstream's Android app embeds **nodejs-mobile 18.20.4**, so code meant
for upstream (`server.js`, `games/`, `bots/`, `lang/`, `startup-port.js`) must run on Node 18:

- No APIs newer than Node 18: e.g. `Array.prototype.toSorted/toReversed/with`,
  `Object.groupBy`, `Promise.withResolvers`, the new `Set` methods, the RegExp `v` flag,
  `import.meta.dirname`, `fs.glob`, `require()` of ES modules.
- No Unicode property escapes (`\p{L}`, `\p{M}`, ...) in code the server loads: the Android
  build's Node has no full ICU and rejects them at load time (see `bots/undercover.js:36`).
  Use explicit character ranges. `games/drawguess.js` currently uses `\p{...}` (Week 0
  Kalambury fix); that must be replaced before it goes upstream (FORK.md, open decisions).
- Express stays on 4.x (Express 5's `path-to-regexp` fails on nodejs-mobile).
- The same applies to fork code. `server.js` requires `fork/index.js` on every start, so it
  runs in every protocol test (CI's Node 18 job included) and on a Mac host with Node 18 or 20,
  which `scripts/macos/common.sh` and the host manual accept. `fork/` follows the same Node 18
  rules as upstream server code; `public/fork/` follows the browser rule below, and tests that
  evaluate it run on Node 18 too.
- Only standalone tools that the server, `npm test` and `npm run check` never execute (e.g.
  `tools/`, the `scripts/sim-*.js` simulations) may use a newer API, behind a runtime version
  check with a clear message; a test that runs one must skip on older Node. They still need
  Node 18 syntax: CI's Node 18 job syntax-checks them (`npm run check` covers `scripts/`;
  `tests/family/perf-tools.test.js` covers `tools/perf/`).
- No Node 18 binary is installed on the development Mac; CI's Node 18 job is the check.

Browser code is classic scripts (no bundler, no ES modules). Keep `public/fork/*.js` ES5-style
(`var`, `function`) so old iPads run it; in upstream files follow the surrounding style.

## Game module contract (`games/<id>.js`)

```js
exports.name = 'game-id';        // registry key, same as the file, catalog id, bot and renderer
exports.maxPlayers = 4;          // must equal the catalog's maxPlayers (tests/catalog-consistency.test.js)
exports.minPlayers = 1;          // optional, default 2
exports.createState = () => ({ currentPlayer: 0, winner: null /* ... */ });
exports.initGame = (state, playerCount) => {}; // optional; options are in state._options
exports.handleMove = (data, state, playerIndex) => null; // mutate state; null = legal, else an i18n error key
```

- The server reads `state.currentPlayer` and `state.winner`: a seat index, `null` while
  playing, `-1` usually a draw; other negative values are per-game sentinels (team wins, solo
  loss) that `showResult` in `public/js/room-client.js` decodes game by game. Check it before
  reusing one.
- Before a game starts, `applyRuntimeState()` in `server.js` injects `_playerCount`,
  `_realPlayerCount`, `_hasBots`, `_options` and `_lang` into the state.
- Error keys returned by `handleMove` must exist in **both** `lang/server-zh.js` and
  `lang/server-en.js`.
- Optional hooks the server honours: `playerView(state, idx)` (required for any hidden
  information; it can run before `initGame`, so guard unset fields; `games/lib/hidden.js` has
  `maskView`); `getCurrentActor` / `setCurrentActor` (someone other than `currentPlayer` must
  act); `realtime` + `tick` (+ `tickMs`, `botInterval`); `getPhaseDeadline` / `onTimeout` /
  `getPendingActors` (phase games with deadlines or simultaneous actors); `botFallback`,
  `botDelayMs`, `moveDelta`, `carryOver` (see their uses in `server.js`).
- A rejected bot move falls back to `botFallback(state, idx)`, then `{pass:true}`, then `{}`
  (`games/lib/bot-fallback.js`). Make an empty or pass move a safe way to advance the game.
- A few older games still have special branches in `server.js` (24 points, Battleship
  placement, Mahjong, Liar's Bar, Texas carry-over, Sudoku `su_wrong`, Big Two cumulative
  score; `grep -n "game === '" server.js`). Do not add new ones; use hooks.

## Bot contract (`bots/<id>.js`)

```js
exports.name = 'game-id';
exports.createBot = (playerIndex) => ({
  name: 'Bot',
  getMove(state) { return { /* move data */ }; },
});
```

- A bot plays the seat it was created for (`playerIndex`). The scheduler for simultaneous
  actors (`getPendingActors`) also passes the seat as a second `getMove` argument.
- A bot is built for one seat. When a bot changes seat the server rebuilds it
  (`botForSeat` in `server.js`); keep per-bot memory harmless to lose in the lobby.
- `getMove` receives the full server state and must not mutate it (copy arrays before
  `sort`); it must return a legal move in any legal position, including edge cases.
- Read options defensively (`bots/lib/difficulty.js` accepts only known tiers): room options
  come from clients.

## Renderer contract (`public/js/renderers/<id>.js`)

```js
window.gameRenderers = window.gameRenderers || new Map();
window.gameRenderers.set('game-id', {
  init(container) { /* build DOM, attach listeners */ },
  render(state, container, playerIndex, winner) { /* update UI */ },
});
```

- Renderers are singletons: module-level variables survive from one game to the next.
- Globals for inline handlers use a `window._name` prefix.
- Text goes through `_t(key)` / `_tf(key, ...args)`; never hard-code UI strings.

The client sends `{ type, data }` over the WebSocket; the handlers are the
`if (type === '...')` branches inside `wss.on('connection')` in `server.js`.

## i18n rule

- Server strings: add every key to **both** `lang/server-zh.js` and `lang/server-en.js`.
- Client strings: **both** `public/js/lang/zh.js` and `en.js`; lobby metadata in
  `catalog-zh.js` and `catalog-en.js`; tutorials in both `TUTORIALS_ZH` and `TUTORIALS_EN`.
- Strings are single-quoted: escape apostrophes (`'don\'t'`) or `npm run check` fails.
- Do not add new binary language checks (`=== 'en'`, `=== 'zh'`): an unknown language would
  fall back to Chinese. Polish (`pl`) arrives in milestone M2 as fork-only files
  (`pl.js`, `catalog-pl.js`, `server-pl.js`, `tutorials-pl.js`) with a parity test; after
  that, new keys also need a `pl` entry.

## New-game checklist

1. `games/<id>.js` (contract above), `playerView` if anything is hidden.
2. `bots/<id>.js` unless the game is pure PvP.
3. `public/js/renderers/<id>.js`.
4. A `<script>` tag in `public/game.html`. For a game meant for upstream this is part of the
   PR. For a fork-only game it is outside the hook budget today: ask the owner (planned fix:
   lazy renderer loading and a fork catalog extension).
5. Catalog: entry and `order` in `public/js/game-catalog.js` (plus `SOLO_GAMES` if it can be
   played alone), `catalog-zh.js`, `catalog-en.js`, cover `public/assets/game-covers/<id>.webp`
   at 1536x1024 (`scripts/generate-cover-art.js`, then crop and convert).
6. UI strings in `zh.js` and `en.js`; server error keys in both `lang/server-*.js`.
7. Tutorial in `TUTORIALS_ZH` and `TUTORIALS_EN` (`public/js/tutorials.js`).
8. Move format in `mcp/move-guides.js`.
9. Tests: rules and edge cases; bot games reach a result without a rejected move; hidden
   hands added to `tests/hidden-hands.test.js`; `tests/catalog-consistency.test.js` and
   `tests/game-catalog-covers.test.js` must pass; a protocol test with
   `tests/helpers/server.js` if seats, timers or options are involved.
10. Child-safe content and licence rules below; descriptive names instead of trademarks in
    public text (e.g. "Statki", not "Battleship").

## Working rules

**Red test first.** For a bug fix, commit the failing test first, then the fix:

1. `test: ...` adds a test that fails for the real reason (not a syntax error). The body says
   it fails before the fix and how.
2. `fix(scope): ...` makes it pass without weakening the test.

Run the test at the first commit to confirm it is red. `git log` should show the pair.

**Commit messages.** English, conventional prefix (`fix(scope):`, `feat(fork):`, `test:`,
`docs:`, `refactor(scope):`, `build:`, `ci:`), a short subject, a short body that says why.
When an agent wrote or co-wrote the commit, the last line is a trailer such as
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Before you finish:** `npm run check` and `npm test` pass, every process you started is
stopped, the working tree is clean. Do not push, tag or open upstream PRs unless the owner asks.

**Licences.** The project is Apache-2.0 (`LICENSE`, `NOTICE`):

- From repositories with no licence, or under GPL/AGPL, take **rules, not code** (no copied
  code, word lists, art or text).
- MIT/BSD/Apache borrowings are fine with attribution: add them to `NOTICE` and keep their
  licence text.
- No assets (images, fonts, word lists, questions) of unknown origin.
- Keep `LICENSE` and `NOTICE`; fork modifications are documented in FORK.md.

**Child-safe content.** Children use this. Anything a child can see (word lists, quiz
questions, truth-or-dare cards, bot or LLM messages, tutorials, default names, sample data):

- Family-friendly only: no sexual content, gore, drugs or alcohol, slurs, or mockery.
- No prompts that make a child share personal data or use the phone outside the game (for
  example "read your latest message").
- LLM-drafted content is reviewed by a person before it is committed or shown.
- Real family data (names, photos, results, family quiz questions) never goes into this
  public repository: it belongs in `content/` or `data/` (gitignored). Tests use made-up names.

**Gotchas carried over from upstream:**

- A server path that rebuilds the state with `createState()` must call
  `applyRuntimeState(room, n)` again, or the injected `_hasBots`, `_options`, ... are lost.
- Flight chess keeps `FLY_STEP` / `FLY_ADV` in both `games/flightchess.js` and its renderer;
  change both.
- Canvas renderers size from `window.innerWidth/innerHeight`, not `container.clientWidth`
  (often 0), and must not get a CSS `max-width`.
- Upstream builds the Android app by copying a fixed list of folders (`fork/` is not in it);
  that is why the `server.js` fork hook is guarded.
