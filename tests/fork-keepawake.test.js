// Fork-only: keep tablets awake over plain http (public/fork/keepawake.js, loaded
// by public/fork/boot.js). game.html loads boot.js with a single hook: one extra
// line in a file of the original GameNest project that loads the fork's code.
// "Wake Lock API" below is the browser's Screen Wake Lock API, the standard way for
// a page to keep the screen on; it works only in secure contexts.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const { startServer } = require('./helpers/server');

const ROOT = path.join(__dirname, '..');
const FORK = path.join(ROOT, 'public', 'fork');
const BOOT = path.join(FORK, 'boot.js');
const KEEPAWAKE = path.join(FORK, 'keepawake.js');
const HOOK = '<script src="/fork/boot.js" defer></script>';

function readFork(file) {
  assert.ok(fs.existsSync(file), path.relative(ROOT, file) + ' is missing');
  return fs.readFileSync(file, 'utf8');
}

function listenerMap() {
  const map = {};
  return {
    add(type, fn) { (map[type] = map[type] || []).push(fn); },
    remove(type, fn) {
      const list = map[type] || [];
      const i = list.indexOf(fn);
      if (i !== -1) list.splice(i, 1);
    },
    fire(type, target) {
      (map[type] || []).slice().forEach(fn => fn.call(target, { type, target, isTrusted: true }));
    },
  };
}

function fakeElement(tag, env) {
  const events = listenerMap();
  const attrs = {};
  const el = {
    tagName: tag.toUpperCase(),
    style: {},
    children: [],
    parentNode: null,
    setAttribute(k, v) { attrs[String(k).toLowerCase()] = String(v); },
    getAttribute(k) { k = String(k).toLowerCase(); return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, String(k).toLowerCase()); },
    removeAttribute(k) { delete attrs[String(k).toLowerCase()]; },
    appendChild(child) { el.children.push(child); child.parentNode = el; return child; },
    insertBefore(child) { return el.appendChild(child); },
    addEventListener(type, fn) { events.add(type, fn); },
    removeEventListener(type, fn) { events.remove(type, fn); },
    fire(type) { events.fire(type, el); },
  };
  if (tag === 'video') {
    Object.assign(el, {
      paused: true, muted: false, defaultMuted: false, loop: false, volume: 1,
      currentTime: 0, duration: 2, playsInline: false, playCalls: 0,
      play() {
        el.playCalls++;
        if (env.playRejects) {
          const err = new Error('play() is not allowed without a user gesture');
          err.name = 'NotAllowedError';
          return Promise.reject(err);
        }
        el.paused = false;
        Promise.resolve().then(() => el.fire('playing'));
        return Promise.resolve();
      },
      pause() { el.paused = true; el.fire('pause'); },
      load() {},
    });
  }
  return el;
}

// Runs a public/ script in a fake browser window (the vm global is the window).
function fakeBrowser({ secure, wakeLock, pathname = '/game.html' }) {
  const env = { playRejects: false, created: [], consoleCalls: [] };
  const docEvents = listenerMap();
  const winEvents = listenerMap();
  const document = {
    visibilityState: 'visible',
    hidden: false,
    head: fakeElement('head', env),
    body: fakeElement('body', env),
    documentElement: fakeElement('html', env),
    createElement(tag) {
      const el = fakeElement(String(tag).toLowerCase(), env);
      env.created.push(el);
      return el;
    },
    addEventListener(type, fn) { docEvents.add(type, fn); },
    removeEventListener(type, fn) { docEvents.remove(type, fn); },
    querySelector() { return null; },
    getElementById() { return null; },
  };
  const navigator = { userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)' };
  if (wakeLock) {
    navigator.wakeLock = { request: () => Promise.resolve({ release: () => Promise.resolve(), addEventListener() {} }) };
  }
  const record = level => (...args) => env.consoleCalls.push([level].concat(args));
  const window = {
    document,
    navigator,
    isSecureContext: !!secure,
    location: { pathname, href: 'http://192.168.1.10:3000' + pathname },
    console: { log: record('log'), info: record('info'), warn: record('warn'), error: record('error'), debug: record('debug') },
    setTimeout,
    clearTimeout,
    addEventListener(type, fn) { winEvents.add(type, fn); },
    removeEventListener(type, fn) { winEvents.remove(type, fn); },
  };
  window.window = window;
  window.self = window;
  vm.createContext(window);
  env.window = window;
  env.document = document;
  env.run = file => vm.runInContext(readFork(file), window, { filename: path.relative(ROOT, file) });
  // A user gesture reaches window and document listeners (capture or bubble).
  env.gesture = type => { winEvents.fire(type, window); docEvents.fire(type, document); };
  env.setVisibility = state => {
    document.visibilityState = state;
    document.hidden = state !== 'visible';
    docEvents.fire('visibilitychange', document);
    winEvents.fire('visibilitychange', window);
  };
  env.videos = () => env.created.filter(el => el.tagName === 'VIDEO');
  return env;
}

function flush() {
  return new Promise(resolve => setImmediate(resolve));
}

function styleOf(el) {
  const out = {};
  const parse = text => String(text || '').split(';').forEach(decl => {
    const i = decl.indexOf(':');
    if (i > 0) out[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).trim();
  });
  parse(el.getAttribute('style'));
  parse(el.style.cssText);
  Object.keys(el.style).forEach(k => {
    if (k !== 'cssText' && typeof el.style[k] === 'string') out[k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())] = el.style[k];
  });
  return out;
}

function mediaUrls(video) {
  const urls = [];
  const own = video.src || video.getAttribute('src');
  if (own) urls.push(own);
  video.children.filter(c => c.tagName === 'SOURCE').forEach(s => urls.push(s.src || s.getAttribute('src')));
  return urls;
}

test('fork loader line: the room page loads /fork/boot.js exactly once', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'game.html'), 'utf8');
  assert.strictEqual(html.split(HOOK).length - 1, 1, 'game.html must contain exactly one ' + HOOK);
  assert.strictEqual((html.match(/\/fork\/boot\.js/g) || []).length, 1, 'no other reference to /fork/boot.js in game.html');
});

test('fork scripts exist and pass the syntax check', () => {
  for (const file of [BOOT, KEEPAWAKE]) {
    readFork(file);
    const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, path.relative(ROOT, file) + ': ' + (r.stderr || r.stdout));
  }
});

test('boot.js loads keepawake.js on the room page only', () => {
  const room = fakeBrowser({ secure: false, wakeLock: false, pathname: '/game.html' });
  room.run(BOOT);
  const scripts = room.created.filter(el => el.tagName === 'SCRIPT');
  assert.deepStrictEqual(scripts.map(s => s.src || s.getAttribute('src')), ['/fork/keepawake.js']);
  assert.ok(scripts[0].parentNode, 'the feature script is attached to the document');

  const lobby = fakeBrowser({ secure: false, wakeLock: false, pathname: '/' });
  lobby.run(BOOT);
  assert.strictEqual(lobby.created.filter(el => el.tagName === 'SCRIPT').length, 0);
});

test('keep-awake video assets are local, small, and carry a video and an audio track', () => {
  const src = readFork(KEEPAWAKE);
  const urls = Array.from(new Set(src.match(/\/fork\/[\w.-]+\.(?:mp4|webm)/g) || []));
  assert.ok(urls.some(u => u.endsWith('.mp4')), 'keepawake.js references a local mp4');
  for (const url of urls) {
    const file = path.join(ROOT, 'public', url);
    assert.ok(fs.existsSync(file), url + ' is missing');
    const size = fs.statSync(file).size;
    assert.ok(size > 0 && size < 50 * 1024, url + ' is ' + size + ' bytes (must be < 50 KB)');
    if (url.endsWith('.mp4')) {
      const buf = fs.readFileSync(file);
      assert.strictEqual(buf.toString('latin1', 4, 8), 'ftyp', url + ' is an mp4');
      const s = buf.toString('latin1');
      assert.ok(s.indexOf('moov') !== -1 && s.indexOf('moov') < s.indexOf('mdat'), url + ' is +faststart (moov before mdat)');
      assert.ok(s.includes('vide') && s.includes('soun'), url + ' has a video and an audio track');
    }
  }
});

test('keepawake: without a usable Wake Lock API the first tap starts a hidden inline video', async () => {
  const b = fakeBrowser({ secure: false, wakeLock: false });
  b.run(KEEPAWAKE);
  assert.strictEqual(b.videos().length, 0, 'nothing is created before a user gesture');

  b.gesture('pointerdown');
  await flush();
  const videos = b.videos();
  assert.strictEqual(videos.length, 1, 'one video element after the first gesture');
  const v = videos[0];
  assert.strictEqual(v.parentNode, b.document.body, 'the video is in the page (DOM)');
  assert.ok(v.playCalls >= 1, 'play() was called from the gesture');
  assert.ok(v.playsInline === true || v.hasAttribute('playsinline'), 'playsinline (no iOS fullscreen)');
  // WebKit only disables display sleep for unmuted video+audio that is not looping
  // (HTMLMediaElement::shouldDisableSleep), and Chrome's VideoWakeLock needs either
  // audio with volume > 0 or a video covering >= 20% of the viewport. A muted,
  // looping 1x1 video would keep neither awake, so the asset carries a silent
  // audio track and the element stays unmuted and is kept running by seeking.
  assert.strictEqual(v.muted, false, 'not muted (muted video lets the screen sleep)');
  assert.strictEqual(v.hasAttribute('muted'), false, 'no muted attribute');
  assert.strictEqual(v.loop === true || v.hasAttribute('loop'), false, 'no loop (WebKit lets looping media sleep)');
  const urls = mediaUrls(v);
  assert.ok(urls.length > 0 && urls.every(u => /^\/fork\/[\w.-]+\.(mp4|webm)$/.test(u)), 'local media only: ' + urls.join(', '));
  assert.ok(urls.some(u => u.endsWith('.mp4')), 'an mp4 source for Safari');

  const css = styleOf(v);
  assert.notStrictEqual(css.display, 'none', 'not display:none');
  assert.strictEqual(css.position, 'fixed');
  assert.strictEqual(css['pointer-events'], 'none');
  assert.ok(parseFloat(css.opacity) > 0 && parseFloat(css.opacity) < 0.1, 'nearly transparent, got opacity ' + css.opacity);
  assert.ok(parseFloat(css.width) <= 2 && parseFloat(css.height) <= 2, 'tiny, got ' + css.width + ' x ' + css.height);
  assert.strictEqual(v.getAttribute('aria-hidden'), 'true');

  // Kept running without the loop attribute: jumps back before the clip ends.
  v.currentTime = v.duration - 0.1;
  v.fire('timeupdate');
  assert.ok(v.currentTime < v.duration - 0.5, 'seeks back before the end, got ' + v.currentTime);
  const before = v.playCalls;
  v.paused = true;
  v.fire('pause');
  v.fire('ended');
  await flush();
  assert.ok(v.playCalls > before, 'restarted if it ever ends');

  // Once playing, later gestures do not restart it.
  const playing = v.playCalls;
  b.gesture('click');
  b.gesture('touchend');
  await flush();
  assert.strictEqual(v.playCalls, playing, 'gesture listeners are removed once the video plays');
  assert.strictEqual(b.videos().length, 1);
  assert.deepStrictEqual(b.consoleCalls, []);
});

test('keepawake: a rejected play() is retried on the next gesture and when the page is visible again', async () => {
  const b = fakeBrowser({ secure: false, wakeLock: false });
  b.run(KEEPAWAKE);
  b.playRejects = true;
  b.gesture('pointerdown');
  await flush();
  const v = b.videos()[0];
  assert.ok(v && v.playCalls === 1, 'first attempt');
  assert.ok(v.paused);

  b.playRejects = false;
  b.gesture('click');
  await flush();
  assert.strictEqual(b.videos().length, 1, 'the same element is reused');
  assert.strictEqual(v.playCalls, 2, 'retried on the next gesture');
  assert.strictEqual(v.paused, false);

  // The system pauses media while the tablet is locked; resume when visible again.
  b.setVisibility('hidden');
  v.paused = true;
  v.fire('pause');
  await flush();
  const hiddenCalls = v.playCalls;
  b.setVisibility('visible');
  await flush();
  assert.ok(v.playCalls > hiddenCalls, 'play() again on visibilitychange');
  assert.strictEqual(v.paused, false);
  assert.deepStrictEqual(b.consoleCalls, [], 'never shows errors');
});

test('keepawake: a system pause while the page stays visible is resumed by the next gesture', async () => {
  // An iOS audio interruption, a Control Center / Now Playing pause or an
  // Android audio-focus loss pauses the video with no visibilitychange after
  // it, so only the next tap can restart it.
  const b = fakeBrowser({ secure: false, wakeLock: false });
  b.run(KEEPAWAKE);
  b.gesture('pointerdown');
  await flush();
  const v = b.videos()[0];
  assert.ok(v && v.paused === false, 'playing after the first gesture');

  v.paused = true;
  v.fire('pause');
  await flush();
  const pausedCalls = v.playCalls;
  b.gesture('touchend');
  await flush();
  assert.ok(v.playCalls > pausedCalls, 'play() again on the next gesture');
  assert.strictEqual(v.paused, false);
  assert.strictEqual(b.videos().length, 1, 'the same element is reused');

  const resumed = v.playCalls;
  b.gesture('click');
  await flush();
  assert.strictEqual(v.playCalls, resumed, 'gesture listeners are removed again once it plays');
  assert.deepStrictEqual(b.consoleCalls, []);
});

test('keepawake: runs unless both the Wake Lock API and a secure context are present', async () => {
  // The real lock needs both: https on iOS before 16.4 has no navigator.wakeLock,
  // and the API is unusable outside a secure context even if the object exists.
  for (const ctx of [{ secure: true, wakeLock: false }, { secure: false, wakeLock: true }]) {
    const b = fakeBrowser(ctx);
    b.run(KEEPAWAKE);
    b.gesture('pointerdown');
    await flush();
    const label = 'secure=' + ctx.secure + ' wakeLock=' + ctx.wakeLock;
    assert.strictEqual(b.videos().length, 1, label + ': the fallback starts a video');
    assert.ok(b.videos()[0].playCalls >= 1, label + ': play() was called');
  }
});

test('keepawake: loading the script twice still starts a single video', async () => {
  // For example a duplicated hook line, or boot.js listing the feature twice.
  const b = fakeBrowser({ secure: false, wakeLock: false });
  b.run(KEEPAWAKE);
  b.run(KEEPAWAKE);
  b.gesture('pointerdown');
  await flush();
  assert.strictEqual(b.videos().length, 1, 'one video, not one per copy of the script');
  assert.strictEqual(b.document.body.children.length, 1);
});

test('keepawake: does nothing when the real Wake Lock API is usable (secure context)', async () => {
  const b = fakeBrowser({ secure: true, wakeLock: true });
  b.run(KEEPAWAKE);
  b.gesture('pointerdown');
  b.gesture('touchend');
  b.gesture('click');
  b.setVisibility('visible');
  await flush();
  assert.strictEqual(b.created.length, 0, 'no element is created');
  assert.strictEqual(b.document.body.children.length, 0);
});

test('fork assets are served by the static middleware (with byte ranges for Safari)', async () => {
  for (const file of [BOOT, KEEPAWAKE, path.join(FORK, 'keepawake.mp4')]) readFork(file);
  const srv = await startServer();
  try {
    for (const p of ['/fork/boot.js', '/fork/keepawake.js']) {
      const res = await fetch(srv.url + p);
      assert.strictEqual(res.status, 200, p);
      assert.match(res.headers.get('content-type') || '', /javascript/, p);
    }
    const res = await fetch(srv.url + '/fork/keepawake.mp4', { headers: { Range: 'bytes=0-1' } });
    assert.strictEqual(res.status, 206, 'range request');
    assert.match(res.headers.get('content-type') || '', /^video\/mp4/);
    assert.strictEqual(Buffer.from(await res.arrayBuffer()).length, 2);
  } finally {
    await srv.stop();
  }
});
