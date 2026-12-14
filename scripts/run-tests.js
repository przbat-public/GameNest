const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const testsDir = path.resolve(__dirname, '..', 'tests');
// tests/family/ holds the family fork's regression tests (the original GameNest project has
// no such folder).
const listTests = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
  .filter((name) => name.endsWith('.test.js'))
  .sort()
  .map((name) => path.join(dir, name));
const files = [...listTests(testsDir), ...listTests(path.join(testsDir, 'family'))];

if (files.length === 0) {
  console.error('No test files found.');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: path.resolve(__dirname, '..'),
  stdio: 'inherit',
});

process.exit(result.status || 0);
