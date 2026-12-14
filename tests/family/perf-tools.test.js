'use strict';
// tools/perf/ is not run by npm test (it measures load for minutes), and `npm run check`
// (scripts/check-syntax.js, an upstream file) does not scan tools/. Keep the scripts from rotting:
// every file must pass `node --check`, and the two CLIs must load all their modules (--help).
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('../helpers/server');

const PERF = path.join(ROOT, 'tools', 'perf');

test('every tools/perf script passes node --check', () => {
  const files = fs.readdirSync(PERF).filter(f => f.endsWith('.js'));
  assert.ok(files.includes('run.js') && files.includes('lib.js'), 'tools/perf is found');
  for (const f of files) {
    const res = spawnSync(process.execPath, ['--check', path.join(PERF, f)], { encoding: 'utf8' });
    assert.equal(res.status, 0, `tools/perf/${f}: ${res.stderr}`);
  }
});

for (const script of ['run.js', 'storm.js']) {
  test(`tools/perf/${script} --help loads its modules`, () => {
    const res = spawnSync(process.execPath, [path.join(PERF, script), '--help'], { cwd: ROOT, encoding: 'utf8', timeout: 10000 });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /^usage: node tools\/perf\//);
  });
}
