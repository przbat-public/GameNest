# AGENTS.md

Guidance for coding agents (and humans) working in this repository. `CLAUDE.md` only
imports this file.

This is a **family fork** of the original project,
[absswds/GameNest](https://github.com/absswds/GameNest) (often called "upstream"; this file
says "the original project"). GameNest is a multiplayer board, card and party game server for
a local network (LAN). A Polish family runs it on a Mac with no internet, for iPads, Android
tablets and phones at `http://<LAN-IP>:3000`, where `<LAN-IP>` is the Mac's address in the
local network. The fork stays a **thin overlay**: it adds its own files and changes the
original project's files as little as possible, so it stays close to the original project.

Read [FORK.md](FORK.md) (Polish, with an English summary) for the branch model, the
step-by-step procedure for syncing with the original project, and the status of the
"Week 0: quick fixes" stage. That stage is the first stage of the development plan, which is
kept outside this repository; FORK.md summarizes it. The host manual for the family is
[docs/pl/HOST.md](docs/pl/HOST.md).

The original project's own contributor guide, [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md),
and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) are useful, more detailed background. Do not
edit them; read them. Where they differ from this file, this file wins (for example the fork
uses `npm ci` and adds no dependencies, and lobby strings live in `catalog-zh.js` /
`catalog-en.js`).

## Overlay rules (read before editing any file of the original project)

Every line changed in a file of the original project can conflict at the next merge from the
original project (it ships a release about every 3 weeks). So:

| Kind of change | Where it goes |
|---|---|
| Generic fix or improvement any GameNest user would want | The original project's file, a small change in its style, meant for a **pull request to the original project** (merged into the fork without waiting for the original project to accept it) |
| Fork-only feature | **New files**: `fork/*` (server), `public/fork/*` (client), `scripts/macos/*`, `docs/pl/*`, `tests/fork-*.test.js`, later `public/js/lang/pl.js` and similar files, and new games |
| Family content or data | Never in git: `content/` and `data/` are gitignored (see the private content section, "Treści prywatne", in FORK.md) |
| `android/`, `desktop-entry.js`, the `pkg` config in `package.json`, `README*`, the original project's documentation (`docs/ARCHITECTURE.md`, `docs/releases/`, `.github/*.md`, issue templates) | **Do not touch.** Deleting or rewriting them makes every commit of the original project to them a conflict. |
| `.github/workflows/*` | Only the existing guards (`if: github.repository == 'absswds/GameNest'`, and the check that the lockfiles use the public npm registry). Fork-only workflows go in new files. |

**Hook budget.** A hook is a single line in a file of the original project that loads fork
code. Fork features may hook into the original project's files only in these places:

1. `server.js` loads `fork/index.js` (one guarded line near the top). It is guarded with
   `fs.existsSync` because the copy of the server files inside the Android app does not
   include `fork/`. Lines that emit events may be added next to it until the original project
   accepts its own extension point for events.
2. One `<script src="/fork/boot.js" defer></script>` in `public/game.html` (present) and in
   `public/index.html` (allowed, not added yet). Client features are registered in the
   `features` list of `public/fork/boot.js`, with a filter that says on which page they run.
3. The language registry (planned for the "Everything in Polish" stage of the development
   plan).

Anything else in a file of the original project that is not a generic fix the original
project could accept: stop and ask the owner. Also:

- No edits to the HTML markup for fork features: attach them to the page at runtime from
  `public/fork/*`.
- No mass reformatting, no renames, no translating or rewriting Chinese comments.
- Fork documentation goes in new files (`FORK.md`, `docs/pl/`).
- Mark new fork files with a short `Fork-only` header comment, like `fork/index.js` and
  `public/fork/*.js`.
- Do not create or commit `.claude/settings.json` (the owner adds it after reviewing it) and
  never `.claude/settings.local.json`. Agents do not change permission settings.

## Project layout

- `server.js` - everything server-side in one file: Express 4 routes, WebSocket protocol,
  room lifecycle, seats, bot scheduling, per-player broadcasts. Web pages (HTTP) and the
  WebSocket share port 3000.
- `games/*.js` - game modules, loaded automatically at startup. Files without `createState`
  and `handleMove` (word lists such as `drawguess-words.js`, `quizrace-q-*.js`) are skipped.
  Shared helpers in `games/lib/`.
- `bots/*.js` - bots, loaded automatically; `bots/lib/difficulty.js` holds the difficulty
  levels.
- `lang/server-zh.js`, `lang/server-en.js` - server strings in Chinese and English (error
  keys returned by `handleMove`).
- `public/index.html` - lobby. `public/game.html` - room page (waiting room and game);
  it loads every renderer with a `<script>` tag.
- `public/js/room-client.js` - WebSocket client, waiting room, game options panel, result
  screen.
- `public/js/renderers/*.js` - one renderer per game.
- `public/js/game-catalog.js` - lobby catalog (base texts in Chinese, order, `maxPlayers`,
  `SOLO_GAMES`); `public/js/lang/catalog-zh.js` / `catalog-en.js` - the catalog texts in
  Chinese and English.
- `public/js/lang/zh.js`, `en.js` - interface strings in Chinese and English;
  `public/js/tutorials.js` - game rules (`TUTORIALS_ZH` and `TUTORIALS_EN`).
- `mcp/` - separate package (own `package.json`, Node 20+) that lets an artificial
  intelligence (AI) program take a seat and play, over the Model Context Protocol (MCP).
  `mcp/move-guides.js` documents each game's move format.
- `fork/` - fork-only server code (`fork/index.js`: crash logging with timestamps).
- `public/fork/` - fork-only client code (`boot.js` loader, `keepawake.js`, which keeps
  tablets awake, and its videos).
- `scripts/macos/` - fork-only scripts for the Mac that hosts the games (a LaunchAgent, that
  is a macOS service that starts GameNest after login, and `GameNest.command`).
- `scripts/sim-*.js` - simulations (`node scripts/sim-xxx.js`), not part of `npm test`.
- `tests/*.test.js` - test files for Node's built-in test runner (`node:test`);
  `tests/helpers/server.js` starts real servers.
- `android/`, `desktop-entry.js` - the original project's Android and Windows packaging (do
  not touch).

## Commands

```bash
npm ci                                  # install (needs internet; works on npm 12 since package-lock.json points at the public npm registry)
npm start                               # node server.js on port 3000 (3001..3005 if taken)
PORT=0 node server.js                   # any free port; PORT=<n> is fixed and exits if taken
GAMENEST_DEBUG=1 node server.js         # enables /api/debug (dumps the raw game state, including players' hands)
npm run check                           # node --check over server.js, games, bots, public/js, scripts, tests
npm test                                # tests/*.test.js and tests/family/*.test.js via node --test (~35 s)
node --test tests/uno-call.test.js      # one file
node --test tests/family/*.test.js      # only the family regression tests (<1 s)
node --test --test-name-pattern "swap" tests/swap-seat-bots.test.js
```

- `npm run check` does **not** scan `fork/` or `public/fork/`; `tests/fork-syntax.test.js`
  and `tests/fork-keepawake.test.js` cover them.
- `scripts/run-tests.js` decides which files `npm test` runs: the top-level `tests/*.test.js`
  and, when the folder exists, `tests/family/*.test.js` (no other subfolders). Six tests of
  the `mcp/` package are skipped unless `npm ci --prefix mcp` was run while online.
- `tests/family/` holds regression tests built from the scripts that reproduced bugs during
  the December 2026 code review. They were moved into the repository in the
  "Week 0: quick fixes" stage. Read `tests/family/README.md` before adding a test there.
- Tests for bugs that are still open are `todo` subtests. A `todo` subtest describes a known
  bug that is not fixed yet: when it fails, it is reported, but it does not make `npm test`
  fail. Remove the `todo` option in the commit that fixes the bug. Use the glob
  `tests/family/*.test.js`; a bare directory argument fails on Node 22 and later.
- **A passing run means `ℹ fail 0` in the summary.** A passing `npm test` still ends with a
  long `✖ failing tests:` block (about 500 lines). Those entries are the `todo` subtests of
  open bugs. Each is marked `⚠`, and its label (after `#`) starts with
  `known bug, not fixed yet:`, then says what goes wrong and in which stage of the development
  plan the fix is planned; `tests/family/README.md` explains each one. That block is expected. A real failure is
  marked `✖`, raises `ℹ fail` above 0 and makes `npm test` exit non-zero. To list only the
  open bugs: `node --test --test-reporter=tap tests/family/*.test.js | grep '# TODO'`.
- `tools/perf/` holds the load tools and the tools that measure bot cost, from the December
  2026 performance review (not part of `npm test`); see `tools/perf/README.md`.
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

`package.json` says `node >=18`, `.nvmrc` says 22 (the Mac runs 22 or newer), and the
automated test workflow on GitHub (GitHub Actions) runs Node 18, 20, 22 and 24. The original
project's Android app embeds **nodejs-mobile 18.20.4**, so code meant for the original
project (`server.js`, `games/`, `bots/`, `lang/`, `startup-port.js`) must run on Node 18:

- No language or library features newer than Node 18, for example
  `Array.prototype.toSorted/toReversed/with`, `Object.groupBy`, `Promise.withResolvers`, the
  new `Set` methods, the RegExp `v` flag, `import.meta.dirname`, `fs.glob`, `require()` of
  ES modules (JavaScript modules written with `import` / `export`).
- No Unicode property escapes (`\p{L}`, `\p{M}`, ...) in code the server loads. The Node
  inside the Android app is built without the full ICU library (International Components
  for Unicode, which full Unicode support needs), so it rejects them at load time (see
  `bots/undercover.js:36`). Use explicit character ranges (as `games/drawguess.js` does);
  `tests/server-regex-portability.test.js` fails if one slips into server-side code.
- Express stays on 4.x (Express 5's `path-to-regexp` fails on nodejs-mobile).
- The same applies to fork code. `server.js` requires `fork/index.js` on every start, so it
  runs in every protocol test (the Node 18 run of the automated tests on GitHub included) and
  on a Mac host with Node 18 or 20, which `scripts/macos/common.sh` and the host manual accept.
  `fork/` follows the same Node 18 rules as the original project's server code; `public/fork/`
  follows the browser rule below, and tests that evaluate it run on Node 18 too.
- Only standalone tools that the server, `npm test` and `npm run check` never execute (for
  example `tools/`, the `scripts/sim-*.js` simulations) may use a newer feature, behind a
  runtime version check with a clear message; a test that runs one must skip on older Node.
  They still need Node 18 syntax: the Node 18 run of the automated tests on GitHub
  syntax-checks them (`npm run check` covers `scripts/`; `tests/family/perf-tools.test.js`
  covers `tools/perf/`).
- No Node 18 binary is installed on the development Mac; the Node 18 run of the automated
  tests on GitHub is the check.

Browser code is classic scripts (no bundler, no ES modules). Keep `public/fork/*.js` in the
old JavaScript style called ES5 (`var`, `function`) so old iPads run it; in the original
project's files follow the surrounding style.

## Game module contract (`games/<id>.js`)

```js
exports.name = 'game-id';        // registry key, same as the file, catalog id, bot and renderer
exports.maxPlayers = 4;          // must equal the catalog's maxPlayers (tests/catalog-consistency.test.js)
exports.minPlayers = 1;          // optional, default 2
exports.createState = () => ({ currentPlayer: 0, winner: null /* ... */ });
exports.initGame = (state, playerCount) => {}; // optional; options are in state._options
exports.handleMove = (data, state, playerIndex) => null; // mutate state; null = legal, else the translation key of an error message
```

- The server reads `state.currentPlayer` and `state.winner`: a seat index, `null` while
  playing, `-1` usually a draw. Other negative values are special values that each game
  defines (team wins, solo loss); `showResult` in `public/js/room-client.js` decodes them game
  by game. Check it before reusing one.
- Before a game starts, `applyRuntimeState()` in `server.js` injects `_playerCount`,
  `_realPlayerCount`, `_hasBots`, `_options` and `_lang` into the state.
- Error keys returned by `handleMove` must exist in **both** `lang/server-zh.js` and
  `lang/server-en.js`.
- Optional exports that the server uses when a module provides them (mostly functions, plus the
  settings `realtime`, `tickMs` and `botInterval`): `playerView(state, idx)`
  (required for any hidden information; it can run before `initGame`, so guard unset fields;
  `games/lib/hidden.js` has `maskView`); `getCurrentActor` / `setCurrentActor` (someone other
  than `currentPlayer` must act); `realtime` + `tick` (+ `tickMs`, `botInterval`);
  `getPhaseDeadline` / `onTimeout` / `getPendingActors` (games in phases with deadlines, or
  with several players acting at the same time); `botFallback`, `botDelayMs`, `moveDelta`,
  `carryOver` (see their uses in `server.js`).
- A rejected bot move falls back to `botFallback(state, idx)`, then `{pass:true}`, then `{}`
  (`games/lib/bot-fallback.js`). Make an empty or pass move a safe way to advance the game.
- A few older games still have special branches in `server.js` (24 points, Battleship
  placement, Mahjong, Liar's Bar, Texas carry-over, Sudoku `su_wrong`, Big Two cumulative
  score; `grep -n "game === '" server.js`). Do not add new ones; use the optional exports
  above.

## Bot contract (`bots/<id>.js`)

```js
exports.name = 'game-id';
exports.createBot = (playerIndex) => ({
  name: 'Bot',
  getMove(state) { return { /* move data */ }; },
});
```

- A bot plays the seat it was created for (`playerIndex`). The scheduler for players who act
  at the same time (`getPendingActors`) also passes the seat as a second `getMove` argument.
- A bot is built for one seat. When a bot changes seat the server rebuilds it
  (`botForSeat` in `server.js`); keep per-bot memory harmless to lose in the lobby.
- `getMove` receives the full server state and must not mutate it (copy arrays before
  `sort`); it must return a legal move in any legal position, including edge cases.
- Read options defensively (`bots/lib/difficulty.js` accepts only known levels): room options
  come from clients.

## Renderer contract (`public/js/renderers/<id>.js`)

```js
window.gameRenderers = window.gameRenderers || new Map();
window.gameRenderers.set('game-id', {
  init(container) { /* build the page elements, attach listeners */ },
  render(state, container, playerIndex, winner) { /* update the game view */ },
});
```

- Renderers are singletons: module-level variables survive from one game to the next.
- Globals for inline event handlers use a `window._name` prefix.
- Text goes through `_t(key)` / `_tf(key, ...args)`; never hard-code interface strings.

The client sends `{ type, data }` over the WebSocket; the handlers are the
`if (type === '...')` branches inside `wss.on('connection')` in `server.js`.

## Translation rule

- Server strings: add every key to **both** `lang/server-zh.js` and `lang/server-en.js`.
- Client strings: **both** `public/js/lang/zh.js` and `en.js`; lobby texts in
  `catalog-zh.js` and `catalog-en.js`; tutorials in both `TUTORIALS_ZH` and `TUTORIALS_EN`.
- Strings are single-quoted: escape apostrophes (`'don\'t'`) or `npm run check` fails.
- Do not add new checks that assume only two languages (`=== 'en'`, `=== 'zh'`): an unknown
  language would fall back to Chinese. Polish (`pl`) arrives in the "Everything in Polish"
  stage of the development plan as fork-only files (`pl.js`, `catalog-pl.js`, `server-pl.js`,
  `tutorials-pl.js`), with a test that checks that every key exists in every language. After
  that, new keys also need a `pl` entry.

## New-game checklist

1. `games/<id>.js` (contract above), `playerView` if anything is hidden.
2. `bots/<id>.js` unless the game is only played between people, with no computer player.
3. `public/js/renderers/<id>.js`.
4. A `<script>` tag in `public/game.html`. For a game meant for the original project this is
   part of the pull request. For a fork-only game it is outside the hook budget today (the
   three hook places listed in "Overlay rules"): ask the owner. The planned fix is loading
   renderers only when they are needed, plus an extension of the catalog for fork games.
5. Catalog: entry and `order` in `public/js/game-catalog.js` (plus `SOLO_GAMES` if it can be
   played alone), `catalog-zh.js`, `catalog-en.js`, cover `public/assets/game-covers/<id>.webp`
   at 1536x1024 (`scripts/generate-cover-art.js`, then crop and convert).
6. Interface strings in `zh.js` and `en.js`; server error keys in both `lang/server-*.js`.
7. Tutorial in `TUTORIALS_ZH` and `TUTORIALS_EN` (`public/js/tutorials.js`).
8. Move format in `mcp/move-guides.js`.
9. Tests: rules and edge cases; bot games reach a result without a rejected move; hidden
   hands added to `tests/hidden-hands.test.js`; `tests/catalog-consistency.test.js` and
   `tests/game-catalog-covers.test.js` must pass; a protocol test with
   `tests/helpers/server.js` if seats, timers or options are involved.
10. Child-safe content and licence rules below; descriptive names instead of trademarks in
    public text (for example "Statki", not "Battleship").

## Working rules

**Failing test first.** For a bug fix, commit the failing ("red") test first, then the fix:

1. `test: ...` adds a test that fails for the real reason (not a syntax error). The commit
   message body says that it fails before the fix, and how.
2. `fix(scope): ...` makes it pass without weakening the test.

Run the test at the first commit to confirm it fails. `git log` should show the pair.

**Commit messages.** English, a conventional prefix (`fix(scope):`, `feat(fork):`, `test:`,
`docs:`, `refactor(scope):`, `build:`, `ci:`), a short subject, a short body that says why.
When an agent wrote or co-wrote the commit, the last line is a trailer such as
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Plain language, no shortcuts.** The owner's rule: every description must make sense on its
own to a reader who has not seen the development plan, the code review or any conversation.
This covers commit messages, pull request descriptions, documentation, comments, test names
and `todo` labels, in Polish and in English.

- No internal identifiers on their own: no plan task or stage numbers, no codes of findings
  from a review, no nicknames of scripts or branches. Say what the task, stage or bug is (the
  stage names are listed in FORK.md).
- No unexplained acronyms or abbreviations: write them out, or explain them on first use in
  each document (for example "pull request", not "PR"; "Exploding Kittens", not "EK").
- File paths, commands, code identifiers, product names and game names stay as they are.

**Before you finish:** `npm run check` and `npm test` pass, every process you started is
stopped, the working tree is clean. Do not push, tag or open pull requests to the original
project unless the owner asks.

**Licences.** The project is under the Apache License 2.0 (`LICENSE`, `NOTICE`):

- From repositories with no licence, or under the GPL or AGPL licences, take **rules, not
  code** (no copied code, word lists, art or text).
- Borrowings under the MIT, BSD or Apache licences are fine with attribution: add them to
  `NOTICE` and keep their licence text.
- No assets (images, fonts, word lists, questions) of unknown origin.
- Keep `LICENSE` and `NOTICE`; fork modifications are documented in FORK.md.

**Child-safe content.** Children use this. Anything a child can see (word lists, quiz
questions, truth-or-dare cards, messages from bots or from a language model (artificial
intelligence), tutorials, default names, sample data):

- Family-friendly only: no sexual content, gore, drugs or alcohol, slurs, or mockery.
- No prompts that make a child share personal data or use the phone outside the game (for
  example "read your latest message").
- Content drafted by a language model is reviewed by a person before it is committed or shown.
- Real family data (names, photos, results, family quiz questions) never goes into this
  public repository: it belongs in `content/` or `data/` (gitignored). Tests use made-up names.

**Pitfalls inherited from the original project:**

- A server path that rebuilds the state with `createState()` must call
  `applyRuntimeState(room, n)` again, or the injected `_hasBots`, `_options` and the other
  injected fields are lost.
- Flight chess keeps `FLY_STEP` / `FLY_ADV` in both `games/flightchess.js` and its renderer;
  change both.
- Canvas renderers size from `window.innerWidth/innerHeight`, not `container.clientWidth`
  (often 0), and must not get a `max-width` style rule (CSS).
- The original project builds the Android app by copying a fixed list of folders (`fork/` is
  not in it); that is why the line in `server.js` that loads the fork is guarded.
