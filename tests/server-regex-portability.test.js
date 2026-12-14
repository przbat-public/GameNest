// The Android app of the original GameNest project embeds nodejs-mobile 18 without the full ICU
// library (International Components for Unicode). Its JavaScript engine (V8) rejects Unicode
// property escapes (\p{L}, \p{M}, \p{Script=Han}, ...) when the file is parsed, so a single such
// regular expression in a game module stops the whole server at startup (see bots/undercover.js).
// Code the server loads must use explicit character ranges instead.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function jsFiles(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return [];
  if (fs.statSync(abs).isFile()) return [rel];
  return fs.readdirSync(abs).flatMap(name => jsFiles(path.join(rel, name)))
    .filter(f => f.endsWith('.js'));
}

test('server-side code uses no Unicode property escapes (\\p{...})', () => {
  const files = ['server.js', 'startup-port.js', 'games', 'bots', 'lang', 'fork'].flatMap(jsFiles);
  assert.ok(files.length > 50, 'scanned the server-side files');
  const hits = [];
  for (const file of files) {
    fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').forEach((line, i) => {
      const code = line.trim();
      if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return; // comments may mention them
      if (/\\[pP]\{/.test(code)) hits.push(file + ':' + (i + 1) + '  ' + code.slice(0, 100));
    });
  }
  assert.deepEqual(hits, []);
});
