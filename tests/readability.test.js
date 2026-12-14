const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// Text contrast checks. The web accessibility guidelines (WCAG 2.x, success criterion 1.4.3, level
// AA) ask for a contrast of at least 4.5:1 between normal-size text and its background.
const AA_NORMAL_TEXT = 4.5;

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const css = fs.readFileSync(path.join(PUBLIC_DIR, 'style.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const tutorialsSrc = fs.readFileSync(path.join(PUBLIC_DIR, 'js', 'tutorials.js'), 'utf8');

// Custom properties declared in the plain `:root { ... }` blocks (the light theme the game page uses).
function rootVars() {
  const vars = {};
  const blockRe = /(?:^|[};])\s*:root\s*\{([^}]*)\}/g;
  let block;
  while ((block = blockRe.exec(css))) {
    const declRe = /(--[\w-]+)\s*:\s*([^;]+);/g;
    let decl;
    while ((decl = declRe.exec(block[1]))) vars[decl[1]] = decl[2].trim();
  }
  return vars;
}

const VARS = rootVars();

function resolve(value) {
  let v = String(value).trim();
  for (let i = 0; i < 10; i++) {
    const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(v);
    if (!m) return v;
    v = (VARS[m[1]] !== undefined ? VARS[m[1]] : m[2] || '').trim();
  }
  return v;
}

function parseHex(value) {
  const hex = resolve(value);
  let m = /^#([0-9a-f]{3})$/i.exec(hex);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  throw new Error('unsupported colour: ' + value + ' -> ' + hex);
}

function luminance(rgb) {
  const lin = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

// fg (text colour) and bg (background colour) are CSS colour strings or [r, g, b] arrays.
function contrast(fg, bg) {
  const a = luminance(Array.isArray(fg) ? fg : parseHex(fg));
  const b = luminance(Array.isArray(bg) ? bg : parseHex(bg));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// An rgba() colour painted over an opaque background colour.
function composite(rgba, bg) {
  const m = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/.exec(String(rgba).trim());
  if (!m) throw new Error('unsupported translucent colour: ' + rgba);
  const alpha = Number(m[4]);
  const under = parseHex(bg);
  return [1, 2, 3].map((i, k) => Math.round(Number(m[i]) * alpha + under[k] * (1 - alpha)));
}

// Value of a declaration in a CSS declaration list ("a:b;c:d").
function cssProp(style, name) {
  const m = new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;]+)').exec(style);
  return m ? m[1].trim() : null;
}

// Backgrounds that muted text is drawn on: the page (--bg), cards and panels (--surface),
// highlighted panels (--accent-dim, for example Exploding Kittens "see the future", Da Vinci drawn tile),
// plus every `background: var(--x)` or `var(--x, fallback)` that shares a style.css rule with
// `color: var(--text-muted)` (for example .res-tag on --border, .room-id-badge on --bg).
// Returns the background expressions and the number of muted-text rules seen.
function mutedTextBackgrounds() {
  const found = new Set(['var(--surface)', 'var(--bg)', 'var(--accent-dim)']);
  let rules = 0;
  const ruleRe = /\{([^{}]*)\}/g;
  let rule;
  while ((rule = ruleRe.exec(css))) {
    const body = rule[1];
    if (!/(?:^|[;\s])color\s*:\s*var\(\s*--text-muted\s*[,)]/.test(body)) continue;
    rules++;
    const bg = /background(?:-color)?\s*:\s*(var\(\s*--[\w-]+\s*(?:,[^;)]*)?\))/.exec(body);
    if (bg) found.add(bg[1]);
  }
  return { backgrounds: Array.from(found), rules };
}

test('style.css: --text-muted reaches the minimum text contrast (4.5:1) on every background it is used on', () => {
  assert.ok(VARS['--text-muted'], '--text-muted is defined in :root');
  const scan = mutedTextBackgrounds();
  // Guards the scan itself: style.css has many muted-text rules, so finding none means the regular expression broke.
  assert.ok(scan.rules > 0, 'found style.css rules with color: var(--text-muted)');
  const failures = scan.backgrounds
    .map((bg) => ({ bg, ratio: contrast('var(--text-muted)', bg) }))
    .filter((r) => r.ratio < AA_NORMAL_TEXT)
    .map((r) => r.bg + ' ' + resolve(r.bg) + ': ' + r.ratio.toFixed(2) + ':1');
  assert.deepEqual(failures, [], '--text-muted ' + VARS['--text-muted'] + ' is below ' + AA_NORMAL_TEXT + ':1 on');
});

function tutorialStyles() {
  const card = /var html = '<div style="([^"]*)">'/.exec(tutorialsSrc);
  const body = /style="([^"]*)">'\s*\+\s*s\.p\s*\+/.exec(tutorialsSrc);
  assert.ok(card, 'tutorial card markup found in tutorials.js');
  assert.ok(body, 'tutorial section body markup found in tutorials.js');
  return {
    background: cssProp(card[1], 'background'),
    color: cssProp(body[1], 'color'),
    fontSize: cssProp(body[1], 'font-size'),
  };
}

test('tutorials: section body text reaches the minimum text contrast (4.5:1) on the tutorial card', () => {
  const s = tutorialStyles();
  const ratio = contrast(s.color, s.background);
  assert.ok(ratio >= AA_NORMAL_TEXT,
    'tutorial body ' + s.color + ' (' + resolve(s.color) + ') on ' + s.background + ' (' + resolve(s.background) + ') is ' +
    ratio.toFixed(2) + ':1, need ' + AA_NORMAL_TEXT + ':1');
});

test('tutorials: section body text is larger than the old 14px', () => {
  const s = tutorialStyles();
  // The tutorial overlay and its ancestors set no font-size, so em and rem mean the 16px browser default.
  const size = /^(\d+(?:\.\d+)?|\.\d+)(px|em|rem)$/.exec(s.fontSize || '');
  assert.ok(size, 'tutorial body font-size is set in px, em or rem, got ' + s.fontSize);
  const px = Number(size[1]) * (size[2] === 'px' ? 1 : 16);
  assert.ok(px >= 15, 'tutorial body font-size is ' + s.fontSize + ' (' + px + 'px), want at least 15px');
});

// Draw & Guess word-pick buttons: the length chip ("4字") is small text on a translucent gold tint,
// and the tint sits on the button's vertical gradient. Check the chip over every gradient stop.
test('drawguess: word-pick length chip reaches the minimum text contrast (4.5:1) over the button gradient', () => {
  const src = fs.readFileSync(path.join(PUBLIC_DIR, 'js', 'renderers', 'drawguess.js'), 'utf8');
  const pick = /'\.dg-pick\{([^}]*)\}/.exec(src);
  const chip = /'\.dg-pick span\{([^}]*)\}/.exec(src);
  assert.ok(pick && chip, '.dg-pick and .dg-pick span rules found in drawguess.js');
  const gradient = /linear-gradient\(([^)]*)\)/.exec(cssProp(pick[1], 'background') || '');
  assert.ok(gradient, '.dg-pick background is a linear-gradient, got ' + cssProp(pick[1], 'background'));
  const stops = gradient[1].split(',').map((s) => s.trim().split(/\s+/)[0]).filter((s) => s.charAt(0) === '#');
  assert.ok(stops.length >= 2, '.dg-pick gradient has colour stops, got ' + gradient[1]);
  const color = cssProp(chip[1], 'color');
  const tint = cssProp(chip[1], 'background');
  const failures = stops
    .map((stop) => ({ stop, ratio: contrast(color, composite(tint, stop)) }))
    .filter((r) => r.ratio < AA_NORMAL_TEXT)
    .map((r) => tint + ' over ' + r.stop + ': ' + r.ratio.toFixed(2) + ':1');
  assert.deepEqual(failures, [], '.dg-pick span ' + color + ' (' + resolve(color) + ') is below ' + AA_NORMAL_TEXT + ':1 on');
});
