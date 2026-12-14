'use strict';
// Ported from verify-games/go.js, a script that reproduced this bug during the December 2026 code
// review of GameNest (the review scripts are kept outside this repository).
//
// bots/go9.js: when the opponent has just passed, the bot means to end the game by passing too
// "if we are not behind", but it compares the number of stones on the board, not the area score.
// So a bot that is far ahead with fewer stones keeps playing inside its own territory, and
// children playing it get an endless endgame.
//
// The parent test checks that passing really wins for the bot and must pass. The subtest states
// the correct behaviour and is marked `todo`. A `todo` test describes a known bug that is not fixed
// yet: node:test reports it when it fails, but it does not make `npm test` fail. The fix is one of
// the optional extras of the "Nothing hangs" stage of the fork's development plan (kept outside
// this repository): a Go bot that passes based on its territory estimate. Remove the `todo` flag in
// the pull request that fixes the bug.
const test = require('node:test');
const assert = require('node:assert/strict');
const go = require('../../games/go9');
const goBot = require('../../bots/go9');
const { withSeed } = require('./helpers/seed-random');

const BLACK = 0;
const WHITE = 1;
// Black (B) has 27 stones and nothing else; white (W) has 9 stones and owns columns 4-8.
// There is no dame (a neutral empty point that belongs to neither side): under go9's area scoring
// every empty point is already white's, so a stone played anywhere scores nothing and passing is
// the only sensible move.
// Area: black 27 - 7.5 komi (the points white gets for playing second; go9 takes them off black's
// score) = 19.5, white 9 + 45 = 54.
const ROWS = Array(9).fill('BBBW.....');

function position(difficulty) {
  const s = go.createState();
  go.initGame(s, 2);
  s.board = ROWS.map(r => r.split('').map(ch => (ch === 'B' ? 1 : ch === 'W' ? 2 : 0)));
  s._options = { difficulty };
  s.currentPlayer = WHITE;
  s.moveHistory = [{ pass: true, side: BLACK }];
  s.consecutivePasses = 1;
  return s;
}

test('go9 bot: black has passed and white is far ahead on area', async (t) => {
  // Scene check: if white passes now and both accept the count, white wins.
  const s = position('normal');
  assert.equal(go.handleMove({ pass: true }, s, WHITE), null);
  assert.equal(s.phase, 'scoring');
  go.handleMove({ type: 'accept' }, s, s.currentPlayer);
  go.handleMove({ type: 'accept' }, s, s.currentPlayer);
  assert.equal(s.winner, WHITE, 'white wins on area with fewer stones');
  assert.deepEqual(s.finalScores, { black: 27 - 7.5, white: 9 + 45 }, 'no dame: all 81 points are scored');

  for (const difficulty of ['easy', 'normal', 'hard']) {
    await t.test(`${difficulty} bot passes to end the game it has won`, { todo: 'known bug, not fixed yet: after the opponent passes, the go9 bot compares stone counts, not area scores (planned as an optional extra in the "Nothing hangs" stage of the fork\'s development plan)' }, () => {
      const moves = [];
      for (let seed = 1; seed <= 3; seed++) {
        moves.push(withSeed(seed, () => goBot.createBot(WHITE).getMove(position(difficulty))));
      }
      assert.deepEqual(moves.filter(m => !m.pass), [], 'moves instead of a pass');
    });
  }
});
