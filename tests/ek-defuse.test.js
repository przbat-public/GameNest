// Exploding kittens: every player starts with one Defuse at every supported table size.
const test = require('node:test');
const assert = require('node:assert/strict');
const ek = require('../games/exploding-kittens');

// Spare Defuses shuffled into the deck after each player got one. Original Edition
// (2-5 players, 6 Defuses): only 2 spares go back with 2-3 players, all the rest with 4-5.
// 6 players follow the Party Pack's 4-7 player deck (7 Defuses).
const SPARE_DEFUSES = { 2: 2, 3: 2, 4: 2, 5: 1, 6: 1 };

const countDefuses = cards => cards.filter(c => c.type === 'defuse').length;

function eachDeal(fn) {
  for (let n = 2; n <= ek.maxPlayers; n++) {
    for (let trial = 0; trial < 20; trial++) {
      const s = ek.createState();
      ek.initGame(s, n);
      fn(s, n);
    }
  }
}

test('every player starts with exactly one defuse', () => {
  eachDeal((s, n) => {
    assert.equal(s.hands.length, n);
    assert.deepEqual(s.hands.map(countDefuses), Array(n).fill(1), n + ' players: defuses per hand');
  });
});

test('the deck keeps the official number of spare defuses', () => {
  eachDeal((s, n) => {
    assert.ok(n in SPARE_DEFUSES, 'no spare-defuse rule for ' + n + ' players');
    assert.equal(countDefuses(s.deck), SPARE_DEFUSES[n], n + ' players: spare defuses in the deck');
    assert.equal(s.deck.filter(c => c.type === 'explode').length, n - 1, n + ' players: kittens in the deck');
    const ids = s.deck.concat(...s.hands).map(c => c.id);
    assert.equal(new Set(ids).size, ids.length, n + ' players: card ids are unique');
  });
});
