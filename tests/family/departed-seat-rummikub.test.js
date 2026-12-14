'use strict';
// Ported from verify-games/rk-live.js, a script that reproduced this bug during the December 2026
// code review of GameNest (the review scripts are kept outside this repository).
//
// A Rummikub player starts rearranging the table (phase 'manipulate') and leaves; the lobby frees
// the seat at once (release_seat). Today skipDisconnectedTurn only moves currentPlayer on, so the
// next player inherits the leaver's 'manipulate' phase: their view shows the leaver's rack
// (savedHand / workspace), they cannot draw (g_unknown_action), and 'cancel' gives them the
// leaver's rack, so tiles are duplicated and their own 14 vanish.
//
// The parent test sets the scene and must pass. The subtests state the correct behaviour and are
// marked `todo`. A `todo` test describes a known bug that is not fixed yet: node:test reports it
// when it fails, but it does not make `npm test` fail. The fix is planned in the "Nothing hangs"
// stage of the fork's development plan (kept outside this repository), in the task "A bot takes
// over an abandoned seat, and the person gets it back". Remove the `todo` flags in the pull request
// that fixes the bug.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startSeededServer, openTable, expireSeat, settle, drive, closeAll } = require('./helpers/live');

const SEED = 11;
const TODO = 'known bug, not fixed yet: when a Rummikub player leaves, the next player inherits their half-finished rearrangement of the table (the \'manipulate\' phase) and their rack (planned in the "Nothing hangs" stage of the fork\'s development plan)';

// First valid set in a rack: a group (one number, three colours) or a run (one colour, 3 in a row).
function findSet(hand) {
  const real = hand.filter(t => t && !t.wild);
  for (let n = 1; n <= 13; n++) {
    const byColor = {};
    for (const t of real) if (t.num === n && !byColor[t.color]) byColor[t.color] = t;
    const g = Object.values(byColor);
    if (g.length >= 3) return g.slice(0, 3).map(t => t.id);
  }
  for (const c of ['black', 'blue', 'red', 'orange']) {
    const nums = {};
    for (const t of real) if (t.color === c && !nums[t.num]) nums[t.num] = t;
    for (let n = 1; n <= 11; n++) if (nums[n] && nums[n + 1] && nums[n + 2]) return [nums[n].id, nums[n + 1].id, nums[n + 2].id];
  }
  return null;
}

// Tiles in racks + table + pool, as one seat sees them (hidden racks and the pool keep their length).
const tileCount = v => v.pool.length + v.hands.reduce((s, h) => s + h.length, 0) + v.table.reduce((s, set) => s + set.length, 0);
const realIds = arr => (Array.isArray(arr) ? arr.filter(Boolean).map(t => t.id) : []);

test('rummikub: a seat that leaves while rearranging the table (live server)', async (t) => {
  const srv = await startSeededServer(SEED);
  let players = [];
  try {
    players = await openTable(srv, 'rummikub', 3, { options: { requireBreak: false } });
    const total = tileCount(players[0].view);

    // Whoever first holds a set on their turn lays it down and starts rearranging the table.
    let leaver = null;
    for (let step = 0; step < 30 && !leaver; step++) {
      await settle(players);
      const p = players.find(x => x.yourTurn);
      assert.ok(p, 'some seat has the turn');
      const set = findSet(p.view.hands[p.index]);
      if (!set) { assert.deepEqual(await p.move({ pass: true }), { ok: true }); continue; }
      assert.deepEqual(await p.move({ tileIds: set }), { ok: true }, 'lay down a set');
      assert.deepEqual(await p.move({ action: 'start_manipulate' }), { ok: true }, 'start rearranging');
      leaver = p;
    }
    assert.ok(leaver, 'a player reached the manipulate phase');
    assert.equal(leaver.view.phase, 'manipulate');
    const rack = new Set(realIds(leaver.view.hands[leaver.index]));
    assert.ok(rack.size >= 8, 'the leaver still holds a rack');

    await settle(players);
    const remaining = players.filter(p => p !== leaver);
    const seen = remaining.map(p => p.views.length);
    await expireSeat(srv, leaver, remaining[0]);

    // The others play on the way the game screen lets them: draw on their turn; if the table shows
    // them a rearrangement they never started, press "cancel" (the only way out the screen offers).
    const inherited = [];
    const run = await drive(remaining, {
      act: (p, v) => {
        if (v.phase === 'manipulate') { inherited.push(p.index); return { action: 'cancel' }; }
        return { pass: true };
      },
      // Until each remaining seat has drawn once.
      done: (v, moves) => remaining.every(p => moves.some(m => m.seat === p.index && m.data.pass && !m.code)),
      maxSteps: 8,
    });
    const after = remaining.flatMap((p, i) => p.views.slice(seen[i]).map(v => ({ p, v })));
    assert.ok(after.length > 0, 'the remaining players received states after the seat was freed');
    // The table does not freeze: after a "cancel" if need be, every remaining seat can draw.
    assert.equal(run.stuck, null, run.stuck);
    assert.ok(run.finished, 'each remaining seat drew a tile within ' + run.steps + ' steps');

    await t.test('nobody inherits the leaver\'s half-done rearrangement', { todo: TODO }, () => {
      assert.deepEqual(inherited, [], 'seats offered a manipulate phase they never started: ' + inherited.join(','));
    });

    await t.test('the leaver\'s rack never shows up in another player\'s view', { todo: TODO }, () => {
      for (const { p, v } of after) {
        for (const key of ['savedHand', 'workspace']) {
          const leaked = realIds(v[key]).filter(id => rack.has(id));
          assert.deepEqual(leaked, [], `seat ${p.index} sees ${leaked.length} of the leaver's tiles in ${key}`);
        }
        const taken = realIds(v.hands[p.index]).filter(id => rack.has(id));
        assert.deepEqual(taken, [], `seat ${p.index} holds ${taken.length} of the leaver's tiles`);
      }
    });

    await t.test('no tile is duplicated or lost', { todo: TODO }, () => {
      for (const { p, v } of after) assert.equal(tileCount(v), total, `tile count seen by seat ${p.index}`);
    });
  } finally {
    await closeAll(players, srv);
  }
});
