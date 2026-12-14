// `npm run check` (scripts/check-syntax.js, a file of the original GameNest project) does not scan fork/.
// Fork modules can load conditionally, so a test that only requires fork/index.js
// would miss a syntax error in them: check every fork/**/*.js with `node --check`.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./helpers/server');

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(file);
    return entry.name.endsWith('.js') ? [file] : [];
  });
}

test('every fork/ module passes node --check', () => {
  const files = jsFiles(path.join(ROOT, 'fork'));
  assert.ok(files.includes(path.join(ROOT, 'fork', 'index.js')), 'fork/index.js is found');
  for (const file of files) {
    const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(res.status, 0, `${path.relative(ROOT, file)}: ${res.stderr}`);
  }
});
