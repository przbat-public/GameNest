'use strict';
// Ported from the review harness verify-games/ww.js, part 1 (finding WW-1, plan task M1.5).
//
// games/werewolf.js gives the witch's night step 25 s when a living witch still has a potion,
// and only 5-8 s otherwise. Every player sees that countdown, so its length tells the table
// whether the witch is alive and still holds a potion. (The code comment claims the length
// "gives nothing away".)
//
// The parent test checks the scene and must pass; the subtests state the correct behaviour and
// are `todo` until M1.5 lands (remove the flags in the PR that fixes it).
const test = require('node:test');
const assert = require('node:assert/strict');
const ww = require('../../games/werewolf');
const { withSeed } = require('./helpers/seed-random');

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

// Seven players; the wolves knife a villager and the seer (if alive) checks someone. Returns the
// witch-step length (seconds) a villager's screen shows, after `setup` changed the table.
function witchStepSeconds(seed, setup) {
  return withSeed(seed, () => {
    const s = ww.createState();
    s._options = {};
    ww.initGame(s, 7);
    const roleAt = r => s.roles.indexOf(r);
    setup(s, roleAt('witch'));
    const villager = roleAt('villager');
    s.roles.forEach((r, i) => { if (r === 'wolf' && s.alive[i]) ww.handleMove({ type: 'kill', target: villager }, s, i); });
    if (s.alive[roleAt('seer')]) ww.handleMove({ type: 'check', target: roleAt('hunter') }, s, roleAt('seer'));
    assert.equal(s.phase, 'night_witch', 'the night reached the witch step');
    return ww.playerView(s, villager).phaseSec;
  });
}

const range = xs => [Math.min(...xs), Math.max(...xs)];

test('werewolf: how long the witch step lasts', async (t) => {
  const withPotions = range(SEEDS.map(seed => witchStepSeconds(seed, () => {})));
  const dead = range(SEEDS.map(seed => witchStepSeconds(seed, (s, w) => { s.alive[w] = false; s.deathCause[w] = 'knife'; })));
  const noPotions = range(SEEDS.map(seed => witchStepSeconds(seed, (s) => { s.potions.save = false; s.potions.poison = false; })));
  assert.ok(withPotions[0] >= 10, 'a witch with potions gets time to decide');

  const TODO = 'M1.5: the witch step is shorter when the witch is dead or out of potions';
  await t.test('it is the same when the witch is dead', { todo: TODO }, () => {
    assert.deepEqual(dead, withPotions, 'shortest/longest witch step in seconds');
  });
  await t.test('it is the same when the witch has no potion left', { todo: TODO }, () => {
    assert.deepEqual(noPotions, withPotions, 'shortest/longest witch step in seconds');
  });
});
