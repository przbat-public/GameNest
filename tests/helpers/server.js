'use strict';
// Shared helpers for protocol-level tests that need a real GameNest server.
//
//   const { startServer, connect } = require('./helpers/server');
//   const srv = await startServer();          // node server.js on a free port (PORT=0)
//   const a = await connect(srv);              // WebSocket client, already open
//   a.send('create_room', { game: 'uno' });
//   const joined = await a.waitFor('room_joined');
//   ...
//   await srv.stop();
//
// Each server is a separate process, so test files can run in parallel and
// `npm test` works even when port 3000 is taken by a running GameNest.
const { spawn } = require('node:child_process');
const path = require('node:path');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..', '..');

function startServer({ env = {}, timeoutMs = 15000 } = {}) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, ...env, PORT: '0', GAMENEST_EXIT_ON_DISCONNECT: '1' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`server did not report a port within ${timeoutMs} ms\n${stderr.slice(-800)}`));
    }, timeoutMs);
    child.once('exit', code => {
      clearTimeout(timer);
      reject(new Error(`server exited before listening (code ${code})\n${stderr.slice(-800)}`));
    });
    child.on('message', msg => {
      if (!msg || msg.type !== 'gamenest:listening') return;
      clearTimeout(timer);
      const port = msg.port;
      resolve({
        child,
        port,
        url: `http://127.0.0.1:${port}`,
        wsUrl: `ws://127.0.0.1:${port}`,
        get stdout() { return stdout; },
        get stderr() { return stderr; },
        stop: () => stopServer(child),
      });
    });
  });
}

function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolve => {
    const hard = setTimeout(() => child.kill('SIGKILL'), 3000);
    child.once('exit', () => { clearTimeout(hard); resolve(); });
    child.kill('SIGTERM');
  });
}

// Opens a WebSocket client. `target` is a started server, a port number or a ws:// address.
// Every message is recorded in `msgs`; `last[type]` keeps the latest of each type.
function connect(target) {
  const url = typeof target === 'string' ? target
    : typeof target === 'number' ? `ws://127.0.0.1:${target}`
    : target.wsUrl;
  const ws = new WebSocket(url);
  const waiters = new Set();
  const c = {
    ws,
    msgs: [],
    last: {},
    send(type, data) {
      ws.send(JSON.stringify(typeof type === 'object' ? type : { type, data }));
    },
    raw(text) { ws.send(text); },
    // Resolves with the next message (arriving after this call) of `type` for
    // which `where(msg)` is true. Pass `{ seen: true }` to also accept one already received.
    waitFor(type, { where = () => true, timeoutMs = 5000, seen = false } = {}) {
      if (seen) {
        const hit = c.msgs.find(m => m.type === type && where(m));
        if (hit) return Promise.resolve(hit);
      }
      return new Promise((resolve, reject) => {
        const w = { type, where, resolve };
        w.timer = setTimeout(() => {
          waiters.delete(w);
          reject(new Error(`timed out after ${timeoutMs} ms waiting for "${type}"`));
        }, timeoutMs);
        waiters.add(w);
      });
    },
    close() {
      if (ws.readyState === WebSocket.CLOSED) return Promise.resolve();
      return new Promise(resolve => { ws.once('close', resolve); ws.close(); });
    },
  };
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch (err) { return; }
    c.msgs.push(m);
    if (m && m.type) c.last[m.type] = m;
    for (const w of [...waiters]) {
      if (w.type === m.type && w.where(m)) {
        clearTimeout(w.timer);
        waiters.delete(w);
        w.resolve(m);
      }
    }
  });
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve(c));
    ws.once('error', reject);
  });
}

module.exports = { startServer, stopServer, connect, ROOT };
