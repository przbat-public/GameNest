'use strict';
// Draw & Guess with custom multi-word phrases and accented (for example Polish) words:
// list parsing, the guesser's word mask and diacritic-insensitive guess matching.
const test = require('node:test');
const assert = require('node:assert/strict');
const dg = require('../games/drawguess');

function newGame(players, options) {
  const st = dg.createState();
  st._options = Object.assign({ mode: 'stage', wordChoices: 1 }, options);
  dg.initGame(st, players);
  return st;
}

// Only the custom words: no built-in category matches this key
function customPool(customWords) {
  return newGame(3, { categories: ['__none__'], customWords })._wordPool;
}

function stageWith(word) {
  const st = newGame(3);
  st.word = word;
  return st;
}

// What a browser shows: runs of ASCII whitespace (space, tab, line feed, carriage return, form feed)
// collapse into one space, so a word gap has to be some other character. Returns the number of
// blanks in each visible group.
function maskGroups(mask) {
  return mask.replace(/[ \t\n\r\f]+/g, '').split(/[^＿]+/).filter(Boolean).map(g => g.length);
}

test('custom words are split on commas and new lines, never on spaces', () => {
  assert.deepEqual(customPool('biały niedźwiedź, Pałac Kultury'), ['biały niedźwiedź', 'Pałac Kultury']);
  assert.deepEqual(customPool('Polar Bear\nIce Cream'), ['Polar Bear', 'Ice Cream']);
});

test('custom words: whitespace between two Han characters still separates (as in the original GameNest)', () => {
  assert.deepEqual(customPool('螺蛳粉 显眼包\n电动车'), ['螺蛳粉', '显眼包', '电动车']);
  // Latin phrases and mixed Latin/Han phrases stay whole
  assert.deepEqual(customPool('AI 机器人, Pałac Kultury'), ['AI 机器人', 'Pałac Kultury']);
});

test('custom words: whitespace is trimmed and collapsed, semicolons and Chinese commas separate too', () => {
  assert.deepEqual(
    customPool('  lody   waniliowe ;hulajnoga elektryczna\r\n\n przedszkolanka；żółw,,żółw'),
    ['lody waniliowe', 'hulajnoga elektryczna', 'przedszkolanka', 'żółw']
  );
  assert.deepEqual(customPool('螺蛳粉，显眼包、公司团建\n哆啦A梦'), ['螺蛳粉', '显眼包', '公司团建', '哆啦A梦']);
});

test('custom words up to 30 characters are kept, longer ones dropped', () => {
  const ok = 'a'.repeat(30), tooLong = 'b'.repeat(31);
  assert.deepEqual(customPool('Krzysztof Kolumb, ' + ok + ', ' + tooLong), ['Krzysztof Kolumb', ok]);
});

test('the word mask shows the gap between words and keeps hyphens, without leaking letters', () => {
  const st = stageWith('biały niedźwiedź');
  const mask = dg.playerView(st, 1).myTask.wordMask;
  assert.deepEqual(maskGroups(mask), [5, 10], 'two groups of blanks: ' + JSON.stringify(mask));
  assert.doesNotMatch(mask, /\p{L}/u);

  const hyphen = dg.playerView(stageWith('Spider-Man'), 1).myTask.wordMask;
  assert.deepEqual(maskGroups(hyphen), [6, 3]);
  assert.ok(hyphen.includes('-'), 'hyphen stays visible: ' + JSON.stringify(hyphen));

  assert.equal(dg.playerView(stageWith('长颈鹿'), 1).myTask.wordMask, '＿ ＿ ＿', 'Chinese mask unchanged');
  assert.equal(dg.playerView(stageWith('biały niedźwiedź'), 0).myTask.word, 'biały niedźwiedź', 'drawer sees the word');
});

test('guesses ignore diacritics, case and spacing (including ł)', () => {
  const st = stageWith('żółw');
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'zolw' }, st, 1), null);
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'ZÓŁW ' }, st, 2), null);

  const st2 = stageWith('biały niedźwiedź');
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'Bialy  Niedzwiedz' }, st2, 1), null);
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'BIAŁYNIEDŹWIEDŹ' }, st2, 2), null);

  const st3 = stageWith('Pałac Kultury');
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'palac' }, st3, 1), 'dg_wrong_try_again');
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'pałac kultur' }, st3, 1), 'dg_wrong_try_again');
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'palac kultury' }, st3, 1), null);
});

test('Polish letters fold even where normalize() does nothing (the Android app\'s Node lacks the full ICU Unicode library)', () => {
  const key = require.resolve('../games/drawguess');
  const normalize = String.prototype.normalize;
  String.prototype.normalize = function () { return String(this); };
  try {
    delete require.cache[key];
    const fresh = require('../games/drawguess');
    const guess = (word, text) => {
      const st = fresh.createState();
      st._options = { mode: 'stage', wordChoices: 1 };
      fresh.initGame(st, 3);
      st.word = word;
      return fresh.handleMove({ type: 'stage_guess', text }, st, 1);
    };
    assert.equal(guess('żółw', 'zolw'), null);
    assert.equal(guess('Łódź', 'lodz'), null);
    assert.equal(guess('źdźbło', 'ZDZBLO'), null);
    assert.equal(guess('gęś i ćma', 'ges i cma'), null);
    assert.equal(guess('Pałac Kultury', 'palac'), 'dg_wrong_try_again');
  } finally {
    String.prototype.normalize = normalize;
    delete require.cache[key];
  }
});

test('Chinese words still match exactly (plus Traditional and full-width forms)', () => {
  const st = stageWith('长颈鹿');
  assert.equal(dg.handleMove({ type: 'stage_guess', text: '长颈' }, st, 1), 'dg_wrong_try_again');
  assert.equal(dg.handleMove({ type: 'stage_guess', text: '长颈鹿' }, st, 1), null);
  assert.equal(dg.handleMove({ type: 'stage_guess', text: '長頸鹿' }, st, 2), null);

  const st2 = stageWith('哆啦A梦');
  assert.equal(dg.handleMove({ type: 'stage_guess', text: '哆啦Ａ夢' }, st2, 1), null);
  assert.equal(dg.handleMove({ type: 'stage_guess', text: '哆啦B梦' }, st2, 2), 'dg_wrong_try_again');
});

test('custom words pasted in decomposed form (NFD) are stored composed, one blank per letter', () => {
  const nfd = 'żółw, biały niedźwiedź'.normalize('NFD');
  assert.deepEqual(customPool(nfd + ', żółw'), ['żółw', 'biały niedźwiedź'], 'composed (NFC) and deduplicated');
  const st = newGame(3, { categories: ['__none__'], customWords: 'żółw'.normalize('NFD') });
  assert.equal(st.word, 'żółw', 'the picked word is composed');
  assert.deepEqual(maskGroups(dg.playerView(st, 1).myTask.wordMask), [4]);
});

test('every character the mask leaves visible may be left out of a guess', () => {
  const lib = require('../games/drawguess-words');
  const words = ['AC/DC', 'Spider–Man', 'Rock ’n’ Roll', '哆啦A梦', 'biały niedźwiedź'];
  for (const k of Object.keys(lib)) words.push(...lib[k].words, ...(lib[k].wordsEn || []));
  const failed = [];
  for (const word of words) {
    const st = stageWith(word);
    const tokens = dg.playerView(st, 1).myTask.wordMask.split(' ');
    const chars = Array.from(word);
    assert.equal(tokens.length, chars.length, 'one mask token per character of ' + word);
    // Type only the blanked characters, that is without any visible punctuation or word gap
    const typed = chars.filter((ch, i) => tokens[i] === '＿').join('');
    if (dg.handleMove({ type: 'stage_guess', text: typed }, st, 1) !== null) failed.push(word + ' <- ' + typed);
  }
  assert.deepEqual(failed, []);

  const st = stageWith('Spider–Man'); // en dash in the word, hyphen typed
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'spider-man' }, st, 1), null);
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'AC/DC' }, stageWith('acdc'), 1), null);
  assert.equal(dg.handleMove({ type: 'stage_guess', text: 'C' }, stageWith('C++'), 1), 'dg_wrong_try_again', 'symbols are not punctuation');
});
