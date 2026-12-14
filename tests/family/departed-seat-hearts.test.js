'use strict';
// Ported from the review harness verify-games/hearts-live.js (finding G-3a-3, plan task M1.1).
//
// In Hearts the seat after the trick leader leaves and the lobby frees it at once. Today the turn
// skips the empty seat, but a trick still needs four cards, so the leader plays a second card
// into the same trick (seats 0,2,3,0 ...). That seat runs out of cards early and the round ends
// in 'ht_no_hand' with nobody able to move.
//
// The parent test sets the scene and must pass; the subtest states the correct behaviour and is
// `todo` until M1.1 lands (remove the todo flag in the PR that fixes it).
const test = require('node:test');
const assert = require('node:assert/strict');
const { startSeededServer, openTable, expireSeat, settle, drive, closeAll } = require('./helpers/live');

const SEED = 31;
const TRICKS_AFTER_LEAVE = 2; // the bug shows in the first trick; once fixed a bot plays one card per trick

test('hearts: the next player leaves after the lead (live server)', async (t) => {
  const srv = await startSeededServer(SEED);
  let players = [];
  try {
    players = await openTable(srv, 'hearts', 4);
    // Passing phase: everyone passes their three highest cards (the server's default pick).
    const playing = players.map(p => p.next('game_state', { where: m => m.state.phase === 'playing' }));
    for (const p of players) p.send('game_move', { pass: true });
    assert.ok((await Promise.all(playing)).every(Boolean), 'the pass is done and play starts');

    const leader = players.find(p => p.yourTurn);
    assert.ok(leader, 'the 2 of clubs holder leads');
    assert.deepEqual(await leader.move({}), { ok: true }, 'lead the first card');
    await settle(players);
    const leaver = players.find(p => p.yourTurn);
    assert.equal(leaver.index, (leader.index + 1) % 4, 'the seat after the leader is to play');

    const remaining = players.filter(p => p !== leaver);
    const seen = remaining[0].views.length;
    await expireSeat(srv, leaver, remaining[0]);

    // The others play their first legal card ({} = the server's own fallback pick).
    const run = await drive(remaining, {
      act: () => ({}),
      done: v => v.trickCount >= TRICKS_AFTER_LEAVE,
      maxSteps: 4 * TRICKS_AFTER_LEAVE + 2,
    });
    const tricks = [];
    for (const v of remaining[0].views.slice(seen)) {
      if (v.lastTrick && !tricks.some(tr => JSON.stringify(tr) === JSON.stringify(v.lastTrick))) tricks.push(v.lastTrick);
    }
    assert.ok(tricks.length > 0, 'at least one trick was completed after the seat was freed');

    await t.test('every trick has one card from each of the four seats', { todo: 'M1.1: a departed Hearts seat makes another seat play twice in a trick' }, () => {
      for (const trick of tricks) {
        const seats = trick.map(c => c.player);
        assert.deepEqual([...seats].sort(), [0, 1, 2, 3], 'trick played by seats ' + seats.join(','));
      }
      assert.equal(run.stuck, null, run.stuck);
      assert.ok(run.finished, `${TRICKS_AFTER_LEAVE} tricks were completed`);
    });
  } finally {
    await closeAll(players, srv);
  }
});
