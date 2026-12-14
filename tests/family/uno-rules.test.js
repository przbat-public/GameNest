'use strict';
// Ported from verify-games/uno.js, a script that reproduced UNO rule bugs during the December 2026
// code review of GameNest (the review scripts are kept outside this repository). This file covers
// its checks 3, 4, 5 and 9, which found three bugs: you cannot draw while holding a playable card,
// and a playable card you just drew cannot be played; an action card turned up to start the game
// has no effect; the game never ends when the draw and discard piles are both empty.
// Checks 1 and 2 (forgotten UNO) were fixed in the "Week 0: quick fixes" stage of the fork's
// development plan and are covered by tests/uno-call.test.js; checks 6-8 (stacking) are
// house-rule choices.
//
// The parent tests check each scene and must pass. The subtests state the correct (official)
// behaviour and are marked `todo`. A `todo` test describes a known bug that is not fixed yet:
// node:test reports it when it fails, but it does not make `npm test` fail. The fix is planned in
// the "Nothing hangs" stage of the fork's development plan (kept outside this repository), in the
// task "UNO: drawing by choice and playing the drawn card". Remove the `todo` flags in the pull
// request that fixes the bugs.
const test = require('node:test');
const assert = require('node:assert/strict');
const uno = require('../../games/uno');
const { withSeed } = require('./helpers/seed-random');

const TODO_DRAW = 'known bug, not fixed yet: UNO forbids drawing with a playable card and passes the turn after a draw (planned in the "Nothing hangs" stage of the fork\'s development plan)';
const TODO_START = 'known bug, not fixed yet: in UNO an action card turned up to start the game has no effect (planned in the "Nothing hangs" stage of the fork\'s development plan)';
const TODO_EMPTY = 'known bug, not fixed yet: UNO never ends when the draw and discard piles are both empty (planned in the "Nothing hangs" stage of the fork\'s development plan)';

function card(color, value, suffix = 'a') {
  return { color, value, id: `${color}-${value}-${suffix}` };
}

// `players` seats on a red 5; seat 0 to play.
function table(players, hands, deck) {
  const s = uno.createState();
  s._options = {};
  uno.initGame(s, players);
  s.hands = hands;
  s.discard = [card('red', '5')];
  s.currentColor = 'red';
  s.currentPlayer = 0;
  s.deck = deck;
  return s;
}

test('uno: drawing a card on your turn', async (t) => {
  await t.test('you may draw even when you could play', { todo: TODO_DRAW }, () => {
    const s = table(2, [[card('red', '7'), card('blue', '1')], [card('green', '1')]], [card('green', '2')]);
    assert.equal(uno.handleMove({}, s, 0), null, 'drawing is allowed');
    assert.equal(s.hands[0].length, 3, 'seat 0 drew one card');
  });

  await t.test('a playable card you just drew can be played at once', { todo: TODO_DRAW }, () => {
    const s = table(2, [[card('blue', '1'), card('blue', '2')], [card('green', '1')]], [card('red', '9')]);
    assert.equal(uno.handleMove({}, s, 0), null, 'nothing playable: draw');
    assert.ok(s.hands[0].some(c => c.id === 'red-9-a'), 'seat 0 drew the red 9');
    assert.equal(uno.handleMove({ cardId: 'red-9-a' }, s, 0), null, 'play the red 9 just drawn');
  });
});

test('uno: the card turned up to start the game', async (t) => {
  // The first discard comes from the shuffle: find seeds that turn up a Skip and a Draw Two.
  const dealWith = (value) => {
    for (let seed = 1; seed <= 2000; seed++) {
      const s = withSeed(seed, () => { const st = uno.createState(); st._options = {}; uno.initGame(st, 3); return st; });
      if (s.discard[0].value === value) return s;
    }
    return null;
  };
  const skip = dealWith('skip');
  const drawTwo = dealWith('+2');
  assert.ok(skip && drawTwo, 'some seed starts on a Skip and on a Draw Two');
  assert.ok(skip.hands.every(h => h.length === 7) && drawTwo.hands.every(h => h.length === 7), 'seven cards each');

  await t.test('a Skip skips the first player', { todo: TODO_START }, () => {
    assert.equal(skip.currentPlayer, 1, 'seat 1 plays first');
  });

  await t.test('a Draw Two makes the first player draw two (or face the +2)', { todo: TODO_START }, () => {
    const drewAndSkipped = drawTwo.hands[0].length === 9 && drawTwo.currentPlayer === 1;
    const facesStack = drawTwo.drawStack === 2 && drawTwo.currentPlayer === 0;
    assert.ok(drewAndSkipped || facesStack, `seat 0 holds ${drawTwo.hands[0].length} cards, drawStack ${drawTwo.drawStack}, seat ${drawTwo.currentPlayer} to play`);
  });
});

test('uno: both piles run out', async (t) => {
  // Nobody can play on the red 5 and there is nothing left to draw.
  const s = table(2, [[card('blue', '1')], [card('blue', '2')]], []);
  for (let k = 0; k < 6 && s.winner === null; k++) {
    const err = uno.handleMove({}, s, s.currentPlayer);
    assert.ok(err === null || err === 'g_game_over', 'a draw attempt is accepted: ' + err);
  }
  assert.deepEqual(s.hands.map(h => h.length), [1, 1], 'nobody got a card');

  await t.test('the game ends instead of passing the turn forever', { todo: TODO_EMPTY }, () => {
    assert.notEqual(s.winner, null, 'after 6 empty draws the game has a result');
  });
});
