'use strict';
// Fork-only entry point, loaded by server.js (see FORK.md). Fork features hang off
// this module so that files of the original GameNest project (upstream) only carry
// the one require line.
const fs = require('fs');
const util = require('util');

function stamp() {
  return new Date().toISOString();
}

// Never throws: a handler that throws would turn a logged rejection into a crash, and
// a crash into exit code 7 with no timestamped line.
function describe(reason) {
  try {
    if (reason instanceof Error && reason.stack) return String(reason.stack);
    return typeof reason === 'string' ? reason : util.inspect(reason);
  } catch (err) {
    try {
      return String(reason);
    } catch (e) {
      return '<unprintable reason>';
    }
  }
}

// Synchronous write: process.stderr is asynchronous for pipes on macOS, and the
// uncaught-exception path exits right after logging.
function logError(line) {
  try {
    fs.writeSync(2, line + '\n');
  } catch (err) {
    try { process.stderr.write(line + '\n'); } catch (e) {}
  }
}

// Crash logging for a long-running host (launchd restarts the server when it exits):
// - uncaughtException: the process state is unknown, so log and exit(1);
// - unhandledRejection: log and keep serving (Node would otherwise crash).
function installCrashLogging() {
  process.on('uncaughtException', (err) => {
    logError(`[${stamp()}] uncaughtException, exiting: ${describe(err)}`);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    logError(`[${stamp()}] unhandledRejection (server keeps running): ${describe(reason)}`);
  });
}

installCrashLogging();
console.log(`[${stamp()}] GameNest process ${process.pid} starting (node ${process.version})`);
