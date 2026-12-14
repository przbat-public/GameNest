'use strict';
// Deterministic Math.random for tests/family.
//
// - As a preload (`node --require seed-random.js server.js` with GN_TEST_SEED=<int>) it seeds the
//   whole server process, so deals, room ids and bot delays repeat exactly from run to run.
//   tests/family/helpers/live.js starts servers this way.
// - As a module, withSeed(seed, fn) runs fn with a seeded Math.random and restores the original.
//
// The generator is mulberry32: tiny, fast, and good enough to shuffle cards.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withSeed(seed, fn) {
  const original = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

if (process.env.GN_TEST_SEED !== undefined && process.env.GN_TEST_SEED !== '') {
  Math.random = mulberry32(Number(process.env.GN_TEST_SEED) || 0);
}

module.exports = { mulberry32, withSeed };
