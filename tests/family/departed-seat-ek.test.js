'use strict';
// Ported from parts 2 and 3 of verify-games/ek.js, a script that reproduced this bug during the
// December 2026 code review of GameNest (the review scripts are kept outside this repository).
// That script imitated the server's turn skip inside its own process; these tests go through a live
// server instead, so they turn green whatever the server-side fix looks like.
//
// Exploding Kittens: a player leaves in the middle of their turn and the lobby frees the seat at
// once. Today the turn just moves to the next player, who then
// - has to put the leaver's defused kitten back into the deck (phase 'place'), which also uses up
//   their own turn, or
// - sees the three cards the leaver peeked at with See the Future.
//
// The parent tests set the scene and must pass. The subtests state the correct behaviour and are
// marked `todo`. A `todo` test describes a known bug that is not fixed yet: node:test reports it
// when it fails, but it does not make `npm test` fail. The fix is planned in the "Nothing hangs"
// stage of the fork's development plan (kept outside this repository), in the task "A bot takes
// over an abandoned seat, and the person gets it back". Remove the `todo` flags in the pull request
// that fixes the bug.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startSeededServer, openTable, expireSeat, settle, drive, closeAll } = require('./helpers/live');

// One seeded server per scene (see tests/family/README.md, "Determinism").
const SEED_KITTEN = 41;
const SEED_FUTURE = 42;

// Everyone just draws, until `stop(player, view)` holds for the player whose turn it is.
// A defused kitten goes to the bottom of the deck.
async function drawUntil(players, stop, maxSteps = 60) {
  for (let step = 0; step < maxSteps; step++) {
    await settle(players);
    const p = players.find(x => x.yourTurn);
    assert.ok(p, 'some seat has the turn');
    if (stop(p, p.view)) return p;
    const data = p.view.phase === 'place' ? { position: 'bottom' } : { draw: true };
    assert.deepEqual(await p.move(data), { ok: true }, `seat ${p.index} ${JSON.stringify(data)}`);
  }
  return null;
}

// After the seat is freed the others take a few normal turns: draw, or place their own kitten.
function playOn(remaining, record) {
  return drive(remaining, {
    act: (p, v) => {
      record(p, v);
      return v.phase === 'place' ? { position: 'bottom' } : { draw: true };
    },
    done: (v, moves) => moves.length >= remaining.length,
    maxSteps: 6,
  });
}

test('exploding kittens: the player who defused a kitten leaves before putting it back (live server)', async (t) => {
  const srv = await startSeededServer(SEED_KITTEN);
  let players = [];
  try {
    players = await openTable(srv, 'exploding-kittens', 3);
    // Draw until someone draws a kitten: everyone still holds their Defuse, so they must place it.
    const leaver = await drawUntil(players, (p, v) => v.phase === 'place');
    assert.ok(leaver, 'someone defused a kitten');
    assert.ok(leaver.view.pendingBomb, 'the kitten waits to be put back');

    const remaining = players.filter(p => p !== leaver);
    await expireSeat(srv, leaver, remaining[0]);
    // A remaining seat that is asked to place a kitten before it has drawn anything since the
    // leave is placing somebody else's kitten.
    const drew = new Set();
    const placedForLeaver = [];
    const run = await playOn(remaining, (p, v) => {
      if (v.phase === 'place' && !drew.has(p.index)) placedForLeaver.push(p.index);
      if (v.phase !== 'place') drew.add(p.index);
    });
    assert.ok(run.moves.length > 0, 'the remaining players got the turn');

    await t.test('nobody else has to put the leaver\'s kitten back', { todo: 'known bug, not fixed yet: in Exploding Kittens the next player has to put back the kitten of the player who left (planned in the "Nothing hangs" stage of the fork\'s development plan)' }, () => {
      assert.deepEqual(placedForLeaver, [], 'seat ' + placedForLeaver.join(',') + ' was asked to place the leaver\'s kitten');
    });
  } finally {
    await closeAll(players, srv);
  }
});

test('exploding kittens: a player leaves right after See the Future (live server)', async (t) => {
  const srv = await startSeededServer(SEED_FUTURE);
  let players = [];
  try {
    players = await openTable(srv, 'exploding-kittens', 3);
    // Draw until somebody holds a See the Future card on their turn; they play it.
    const leaver = await drawUntil(players, (p, v) => v.phase === 'play' && v.hands[p.index].some(c => c && c.type === 'future'));
    assert.ok(leaver, 'someone holds See the Future');
    const card = leaver.view.hands[leaver.index].find(c => c && c.type === 'future');
    assert.deepEqual(await leaver.move({ cardId: card.id }), { ok: true }, 'play See the Future');
    const peeked = leaver.view.peekedCards;
    assert.ok(Array.isArray(peeked) && peeked.length > 0, 'the leaver sees the top cards');
    await settle(players);

    const remaining = players.filter(p => p !== leaver);
    const seen = remaining.map(p => p.views.length);
    await expireSeat(srv, leaver, remaining[0]);
    await playOn(remaining, () => {});
    const leaks = [];
    remaining.forEach((p, i) => {
      for (const v of p.views.slice(seen[i])) {
        if (v.peekedCards && v.peekedCards.length) leaks.push({ seat: p.index, cards: v.peekedCards.map(c => c.type) });
      }
    });

    await t.test('nobody else sees the cards the leaver peeked at', { todo: 'known bug, not fixed yet: in Exploding Kittens the next player sees the See the Future cards of the player who left (planned in the "Nothing hangs" stage of the fork\'s development plan)' }, () => {
      assert.deepEqual(leaks, [], 'seats shown the leaver\'s See the Future cards');
    });
  } finally {
    await closeAll(players, srv);
  }
});
