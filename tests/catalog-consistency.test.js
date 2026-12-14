// The lobby catalog (public/js/game-catalog.js) and the server game modules must agree on
// how many seats a game has: the waiting room draws catalog.maxPlayers seats, while the
// server lets module.maxPlayers players and bots in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

function loadCatalog() {
  const catalogPath = path.join(__dirname, '..', 'public', 'js', 'game-catalog.js');
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(catalogPath, 'utf8'), sandbox, { filename: catalogPath });
  return Array.from(sandbox.window.gameCatalog.list());
}

// Same filter as the server registry in server.js
function loadModules() {
  const dir = path.join(__dirname, '..', 'games');
  const mods = {};
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
    const mod = require(path.join(dir, f));
    if (typeof mod.createState === 'function' && typeof mod.handleMove === 'function') mods[mod.name] = mod;
  }
  return mods;
}

test('every catalog game has a server module with the same maxPlayers', () => {
  const mods = loadModules();
  const catalog = loadCatalog();
  assert.ok(catalog.length > 30);
  const mismatched = catalog
    .filter(g => !mods[g.id] || mods[g.id].maxPlayers !== g.maxPlayers)
    .map(g => ({ id: g.id, catalog: g.maxPlayers, module: mods[g.id] ? mods[g.id].maxPlayers : 'missing' }));
  assert.deepEqual(mismatched, []);
});
