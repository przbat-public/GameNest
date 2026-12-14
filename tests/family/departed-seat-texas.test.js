'use strict';
// Ported from the review harness verify-games/texas-live.js (finding G-3a-2, plan task M1.1).
//
// The player whose turn it is leaves a Texas Hold'em hand and the lobby frees the seat at once.
// Today the turn skips past the empty seat, but that seat never acts and never folds, so the
// betting round can never close: the other two check and call forever and the hand stays preflop.
//
// The parent test sets the scene and must pass; the subtest states the correct behaviour and is
// `todo` until M1.1 lands (remove the todo flag in the PR that fixes it).
const test = require('node:test');
const assert = require('node:assert/strict');
const { startSeededServer, openTable, expireSeat, drive, closeAll } = require('./helpers/live');

const SEED = 21;

test('texas: the player to act leaves mid-hand (live server)', async (t) => {
  const srv = await startSeededServer(SEED);
  let players = [];
  try {
    players = await openTable(srv, 'texas', 3);
    const leaver = players.find(p => p.yourTurn);
    assert.ok(leaver, 'someone acts first');
    assert.equal(leaver.view.phase, 'preflop');
    const remaining = players.filter(p => p !== leaver);
    await expireSeat(srv, leaver, remaining[0]);

    // The others just check or call. 3 seats x 4 streets is 12 actions, so 16 steps is plenty.
    const phases = new Set();
    const run = await drive(remaining, {
      act: (p, v) => ({ action: v.currentBet > v.bets[p.index] ? 'call' : 'check' }),
      done: (v) => { phases.add(v.phase); return v.phase === 'showdown' || v.winner !== null; },
      maxSteps: 16,
    });
    assert.ok(run.moves.length > 0, 'the remaining players could act');
    assert.ok(run.moves.every(m => !m.code), 'no check or call was refused: ' + JSON.stringify(run.moves.filter(m => m.code)));

    await t.test('the hand still reaches the showdown', { todo: 'M1.1: a departed Texas seat never acts, so the hand stalls preflop' }, () => {
      assert.equal(run.stuck, null, run.stuck);
      assert.ok(run.finished, `after ${run.moves.length} checks/calls the hand is still in ${[...phases].join(' -> ')}`);
    });
  } finally {
    await closeAll(players, srv);
  }
});
