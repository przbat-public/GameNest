'use strict';
// tools/perf/ is not run by npm test (it measures load for minutes), and `npm run check`
// (scripts/check-syntax.js, a file of the original GameNest project) does not scan tools/. Keep the
// scripts from rotting: every file must pass `node --check`, the command-line scripts must load all
// their modules (--help), and botbench.js must play two moves of every game it benchmarks by
// default (about 0.5 s), because it resolves games/ and bots/ only at run time.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('../helpers/server');

const PERF = path.join(ROOT, 'tools', 'perf');
// botbench.js's default game list.
const BOTBENCH_GAMES = ['chess', 'reversi', 'checkers', 'go9', 'gomoku', 'connect4', 'chinesechess'];

test('every tools/perf script passes node --check', () => {
  const files = fs.readdirSync(PERF).filter(f => f.endsWith('.js'));
  assert.ok(files.includes('run.js') && files.includes('lib.js'), 'tools/perf is found');
  for (const f of files) {
    const res = spawnSync(process.execPath, ['--check', path.join(PERF, f)], { encoding: 'utf8' });
    assert.equal(res.status, 0, `tools/perf/${f}: ${res.stderr}`);
  }
});

for (const script of ['run.js', 'storm.js', 'worker-demo.js']) {
  test(`tools/perf/${script} --help loads its modules`, () => {
    const res = spawnSync(process.execPath, [path.join(PERF, script), '--help'], { cwd: ROOT, encoding: 'utf8', timeout: 10000 });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /^usage: node tools\/perf\//);
  });
}

test('tools/perf/botbench.js plays two moves of each default game', () => {
  const res = spawnSync(process.execPath, [path.join(PERF, 'botbench.js'), BOTBENCH_GAMES.join(','), 'easy'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 20000,
    env: { ...process.env, CAP_MS: '20000', MAX_GAMES: '1', MAX_PLIES: '2' },
  });
  assert.equal(res.status, 0, res.stderr);
  const lines = res.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(lines.map(l => l.game), BOTBENCH_GAMES);
  for (const l of lines) {
    assert.equal(l.errors, 0, `${l.game}: a bot move failed`);
    assert.equal(l.moves, 2, `${l.game}: moves timed`);
  }
});
