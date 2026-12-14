// Mac host scripts (scripts/macos) and the fork's crash logging (fork/index.js).
// The script checks need macOS (bash scripts around launchctl/plutil). Nothing here
// installs a LaunchAgent (the macOS service that starts GameNest after login):
// install-launchd.sh only runs with --dry-run and a throwaway HOME.
// The crash-logging checks are plain Node and run everywhere.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ROOT } = require('./helpers/server');

const REPO = fs.realpathSync(ROOT);
const MACOS_DIR = path.join(REPO, 'scripts', 'macos');
const EXECUTABLES = ['install-launchd.sh', 'uninstall-launchd.sh', 'status.sh', 'GameNest.command'];
const notMac = process.platform !== 'darwin' && 'macOS only';
const ISO_STAMP = '\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z';

function tmpDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// A stand-in for a version-manager shim (like ~/.volta/bin/node): a script that execs
// the real binary. The installer must put the real binary in the plist, not the shim.
function makeNodeShim(t) {
  const dir = tmpDir(t, 'gamenest-shim-');
  const shim = path.join(dir, 'node');
  fs.writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
  fs.chmodSync(shim, 0o755);
  return { dir, shim };
}

// Writes an executable stand-in for a system command into a fresh directory that
// tests put first on PATH.
function fakeCommands(t, commands) {
  const dir = tmpDir(t, 'gamenest-fakebin-');
  for (const [name, body] of Object.entries(commands)) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, '#!/bin/sh\n' + body + '\n');
    fs.chmodSync(file, 0o755);
  }
  return dir;
}

function runScript(script, args, { home, pathDir }) {
  return spawnSync('bash', [script, ...args], {
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, HOME: home, PATH: pathDir + path.delimiter + process.env.PATH },
  });
}

// Lints a plist with plutil and returns it as a plain object.
function parsePlist(t, text) {
  const file = path.join(tmpDir(t, 'gamenest-plist-'), 'job.plist');
  fs.writeFileSync(file, text);
  const lint = spawnSync('plutil', ['-lint', file], { encoding: 'utf8' });
  assert.equal(lint.status, 0, 'plutil -lint: ' + lint.stdout + lint.stderr);
  const json = spawnSync('plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8' });
  assert.equal(json.status, 0, json.stderr);
  return JSON.parse(json.stdout);
}

function runNode(code, { cwd = REPO, env = {} } = {}) {
  return spawnSync(process.execPath, ['-e', code], {
    cwd,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, ...env },
  });
}

test('every macOS script parses with bash -n and the launchers are executable', { skip: notMac }, () => {
  const files = EXECUTABLES.concat('common.sh');
  for (const name of files) {
    const file = path.join(MACOS_DIR, name);
    const res = spawnSync('bash', ['-n', file], { encoding: 'utf8' });
    assert.equal(res.status, 0, `bash -n ${name}: ${res.stderr}`);
  }
  for (const name of EXECUTABLES) {
    const mode = fs.statSync(path.join(MACOS_DIR, name)).mode;
    assert.ok(mode & 0o111, `${name} is executable`);
  }
});

test('install-launchd.sh --dry-run prints a valid LaunchAgent plist and changes nothing', { skip: notMac }, (t) => {
  const home = tmpDir(t, 'gamenest home ');
  const { dir, shim } = makeNodeShim(t);
  const res = runScript(path.join(MACOS_DIR, 'install-launchd.sh'), ['--dry-run', '--port', '3456'], { home, pathDir: dir });
  assert.equal(res.status, 0, res.stderr);

  const job = parsePlist(t, res.stdout);
  assert.equal(job.Label, 'local.gamenest.server');
  assert.deepEqual(job.ProgramArguments, ['/usr/bin/caffeinate', '-is', process.execPath, path.join(REPO, 'server.js')]);
  assert.notEqual(job.ProgramArguments[2], shim, 'the real node binary, not a version-manager shim');
  assert.equal(job.WorkingDirectory, REPO);
  assert.equal(job.RunAtLoad, true);
  assert.equal(job.KeepAlive, true);
  assert.equal(job.ThrottleInterval, 10);
  assert.equal(job.SoftResourceLimits.NumberOfFiles, 4096);
  if (job.HardResourceLimits) assert.ok(job.HardResourceLimits.NumberOfFiles >= 4096);
  const logDir = path.join(home, 'Library', 'Logs', 'GameNest');
  assert.equal(path.dirname(job.StandardOutPath), logDir);
  assert.equal(path.dirname(job.StandardErrorPath), logDir);
  assert.notEqual(job.StandardOutPath, job.StandardErrorPath);
  assert.deepEqual(job.EnvironmentVariables, { PORT: '3456' });

  // The human-readable part goes to stderr: log location and the local network (LAN)
  // addresses with the port.
  assert.ok(res.stderr.includes(logDir), res.stderr);
  assert.match(res.stderr, /http:\/\/\S+:3456/);
  // Dry run: no LaunchAgents plist, no log directory, nothing written under HOME.
  assert.deepEqual(fs.readdirSync(home), []);
});

test('install-launchd.sh --dry-run leaves PORT unset by default and rejects bad options', { skip: notMac }, (t) => {
  const home = tmpDir(t, 'gamenest-home-');
  const { dir } = makeNodeShim(t);
  const script = path.join(MACOS_DIR, 'install-launchd.sh');

  const res = runScript(script, ['--dry-run'], { home, pathDir: dir });
  assert.equal(res.status, 0, res.stderr);
  const job = parsePlist(t, res.stdout);
  assert.ok(!job.EnvironmentVariables || !('PORT' in job.EnvironmentVariables), 'no PORT without --port');
  assert.match(res.stderr, /http:\/\/\S+:3000/);

  for (const args of [['--port', 'abc'], ['--port', '0'], ['--port', '70000'], ['--port'], ['--bogus']]) {
    const bad = runScript(script, ['--dry-run', ...args], { home, pathDir: dir });
    assert.notEqual(bad.status, 0, `${args.join(' ')} is rejected`);
    assert.equal(bad.stdout, '', `${args.join(' ')} prints no plist`);
  }
  assert.deepEqual(fs.readdirSync(home), []);
});

test('install-launchd.sh quotes a checkout path with spaces and XML special characters', { skip: notMac }, (t) => {
  const base = tmpDir(t, 'gamenest repo ');
  const repo = path.join(base, 'Game Nest & <Co>');
  const copyDir = path.join(repo, 'scripts', 'macos');
  fs.mkdirSync(copyDir, { recursive: true });
  for (const name of fs.readdirSync(MACOS_DIR)) {
    fs.copyFileSync(path.join(MACOS_DIR, name), path.join(copyDir, name));
  }
  fs.writeFileSync(path.join(repo, 'server.js'), '');
  const home = tmpDir(t, 'gamenest home ');
  const { dir } = makeNodeShim(t);

  const res = runScript(path.join(copyDir, 'install-launchd.sh'), ['--dry-run'], { home, pathDir: dir });
  assert.equal(res.status, 0, res.stderr);
  const job = parsePlist(t, res.stdout);
  const realRepo = fs.realpathSync(repo);
  assert.equal(job.WorkingDirectory, realRepo);
  assert.equal(job.ProgramArguments[3], path.join(realRepo, 'server.js'));
  assert.deepEqual(fs.readdirSync(home), []);
});

test('uninstall-launchd.sh --dry-run changes nothing', { skip: notMac }, (t) => {
  const home = tmpDir(t, 'gamenest home ');
  fs.mkdirSync(path.join(home, 'Library', 'LaunchAgents'), { recursive: true });
  const plist = path.join(home, 'Library', 'LaunchAgents', 'local.gamenest.server.plist');
  fs.writeFileSync(plist, 'keep me');
  const { dir } = makeNodeShim(t);

  const res = runScript(path.join(MACOS_DIR, 'uninstall-launchd.sh'), ['--dry-run'], { home, pathDir: dir });
  assert.equal(res.status, 0, res.stderr);
  assert.ok((res.stdout + res.stderr).includes(plist), 'names the plist it would remove');
  assert.equal(fs.readFileSync(plist, 'utf8'), 'keep me');
});

// Under sudo, HOME stays the user's but `id -u` is 0: the installer would leave a
// root-owned plist and log folder in the user's Library and bootstrap into gui/0.
test('install and uninstall refuse to run as root (sudo)', { skip: notMac }, (t) => {
  const home = tmpDir(t, 'gamenest home ');
  const { dir } = makeNodeShim(t);
  const fakeRoot = fakeCommands(t, { id: 'if [ "$1" = -u ]; then echo 0; else exec /usr/bin/id "$@"; fi' });
  const pathDir = fakeRoot + path.delimiter + dir;

  for (const script of ['install-launchd.sh', 'uninstall-launchd.sh']) {
    const res = runScript(path.join(MACOS_DIR, script), ['--dry-run'], { home, pathDir });
    assert.notEqual(res.status, 0, `${script} as root must fail; stdout: ${res.stdout}`);
    assert.equal(res.stdout, '', `${script} as root prints nothing on stdout`);
    assert.match(res.stderr, /sudo/, `${script} explains why: ${res.stderr}`);
  }
  assert.deepEqual(fs.readdirSync(home), []);
});

// ifconfig fixtures for lan_ips/print_urls (common.sh). Internet Sharing puts the Mac's
// hotspot on bridge100 with a physical member (en0/ap1); Virtualization.framework and
// the vmnet shared network for virtual machines (NAT, network address translation) use
// bridge100 too, but with vmenet members only.
const IFCONFIG = {
  lo: 'lo0: flags=8049<UP,LOOPBACK,RUNNING,MULTICAST> mtu 16384\n'
    + '\tinet 127.0.0.1 netmask 0xff000000\n',
  wifiNoIp: 'en0: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500\n'
    + '\tether f2:77:d3:bb:59:08\n'
    + '\tstatus: active\n',
  wifiLan: 'en0: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500\n'
    + '\tether f2:77:d3:bb:59:08\n'
    + '\tinet 192.168.1.10 netmask 0xffffff00 broadcast 192.168.1.255\n'
    + '\tstatus: active\n',
  ethernetLan: 'en7: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500\n'
    + '\tinet 10.0.0.5 netmask 0xffffff00 broadcast 10.0.0.255\n'
    + '\tstatus: active\n',
  vpn: 'utun3: flags=8051<UP,POINTOPOINT,RUNNING,MULTICAST> mtu 1380\n'
    + '\tinet 10.8.0.2 --> 10.8.0.1 netmask 0xffffffff\n',
  thunderboltBridge: 'bridge0: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500\n'
    + '\tinet 169.254.10.20 netmask 0xffff0000 broadcast 169.254.255.255\n'
    + '\tConfiguration:\n'
    + '\t\tid 0:0:0:0:0:0 priority 0 hellotime 0 fwddelay 0\n'
    + '\tmember: en1 flags=3<LEARNING,DISCOVER>\n'
    + '\t        ifmaxaddr 0 port 10 priority 0 path cost 0\n'
    + '\tmember: en2 flags=3<LEARNING,DISCOVER>\n'
    + '\t        ifmaxaddr 0 port 11 priority 0 path cost 0\n'
    + '\tstatus: active\n',
  hotspot: (member) => 'bridge100: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500\n'
    + '\tether 36:0a:4e:3f:b1:64\n'
    + '\tinet 192.168.2.1 netmask 0xffffff00 broadcast 192.168.2.255\n'
    + '\tConfiguration:\n'
    + '\t\tid 0:0:0:0:0:0 priority 0 hellotime 0 fwddelay 0\n'
    + `\tmember: ${member} flags=3<LEARNING,DISCOVER>\n`
    + '\t        ifmaxaddr 0 port 14 priority 0 path cost 0\n'
    + '\tstatus: active\n',
  vmNat: 'bridge101: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500\n'
    + '\tinet 192.168.64.1 netmask 0xffffff00 broadcast 192.168.64.255\n'
    + '\tConfiguration:\n'
    + '\t\tid 0:0:0:0:0:0 priority 0 hellotime 0 fwddelay 0\n'
    + '\tmember: vmenet0 flags=3<LEARNING,DISCOVER>\n'
    + '\t        ifmaxaddr 0 port 20 priority 0 path cost 0\n'
    + '\tstatus: active\n',
};

function printUrls(t, ifconfigText) {
  const fixture = path.join(tmpDir(t, 'gamenest ifconfig '), 'ifconfig.txt');
  fs.writeFileSync(fixture, ifconfigText);
  const bin = fakeCommands(t, {
    ifconfig: `cat ${JSON.stringify(fixture)}`,
    scutil: 'echo family-mac',
  });
  const res = spawnSync('bash', ['-c', 'set -euo pipefail; SCRIPT_DIR="$1"; . "$1/common.sh"; print_urls 3000', 'bash', MACOS_DIR], {
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH },
  });
  assert.equal(res.status, 0, res.stderr);
  const ips = [...res.stdout.matchAll(/http:\/\/(\d+\.\d+\.\d+\.\d+):3000/g)].map((m) => m[1]);
  return { out: res.stdout, ips };
}

test('local network (LAN) addresses include the Mac\'s own hotspot (Internet Sharing bridge), not virtual machine or virtual private network (VPN) networks', { skip: notMac }, (t) => {
  // The Mac is the network: Wi-Fi shared as a hotspot, nothing else connected.
  let res = printUrls(t, IFCONFIG.lo + IFCONFIG.wifiNoIp + IFCONFIG.thunderboltBridge + IFCONFIG.hotspot('en0'));
  assert.deepEqual(res.ips, ['192.168.2.1'], res.out);
  assert.doesNotMatch(res.out, /no local network address found/, res.out);

  // Ethernet to the house router and a hotspot on Wi-Fi: both groups of players.
  res = printUrls(t, IFCONFIG.lo + IFCONFIG.ethernetLan + IFCONFIG.hotspot('ap1'));
  assert.deepEqual(res.ips, ['10.0.0.5', '192.168.2.1'], res.out);

  // Home Wi-Fi plus a VPN (virtual private network), a virtual machine NAT bridge and a link-local
  // Thunderbolt Bridge.
  res = printUrls(t, IFCONFIG.lo + IFCONFIG.wifiLan + IFCONFIG.vpn + IFCONFIG.thunderboltBridge + IFCONFIG.vmNat);
  assert.deepEqual(res.ips, ['192.168.1.10'], res.out);
  assert.match(res.out, /http:\/\/family-mac\.local:3000/);

  // Only a virtual machine NAT bridge: nothing players can reach, say so.
  res = printUrls(t, IFCONFIG.lo + IFCONFIG.wifiNoIp + IFCONFIG.vmNat);
  assert.deepEqual(res.ips, [], res.out);
  assert.match(res.out, /http:\/\/localhost:3000 .*no local network address found/);
});

test('fork crash logging: an uncaught exception is logged with a timestamp, then exit code 1', () => {
  // The long timer keeps the process alive, so exiting at all proves the handler exits.
  const res = runNode(`require(${JSON.stringify(path.join(REPO, 'fork'))});
    setTimeout(() => { throw new Error('boom-uncaught'); }, 10);
    setTimeout(() => {}, 10000);`);
  assert.equal(res.status, 1, res.stderr);
  assert.match(res.stderr, new RegExp(ISO_STAMP + '[^\\n]*boom-uncaught'));
  assert.match(res.stderr, /\n\s+at /, 'stack trace is logged');
});

test('fork crash logging: an unhandled rejection is logged and the process keeps running', () => {
  const res = runNode(`require(${JSON.stringify(path.join(REPO, 'fork'))});
    Promise.reject(new Error('boom-rejected'));
    Promise.reject('plain-reason');
    setTimeout(() => { console.log('still-alive'); }, 200);`);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /still-alive/);
  assert.match(res.stderr, new RegExp(ISO_STAMP + '[^\\n]*boom-rejected'));
  assert.match(res.stderr, /\n\s+at /, 'stack trace is logged');
  assert.match(res.stderr, new RegExp(ISO_STAMP + '[^\\n]*plain-reason'));
});

test('fork crash logging: values that cannot be described are still logged', () => {
  // An Error whose stack getter throws: still logged, still exit code 1 (not 7).
  let res = runNode(`require(${JSON.stringify(path.join(REPO, 'fork'))});
    const err = new Error('odd-stack');
    Object.defineProperty(err, 'stack', { get() { throw new Error('stack-getter'); } });
    setTimeout(() => { throw err; }, 10);
    setTimeout(() => {}, 10000);`);
  assert.equal(res.status, 1, res.stderr);
  assert.match(res.stderr, new RegExp(ISO_STAMP + '[^\\n]*uncaughtException[^\\n]*odd-stack'));

  // Rejection reasons that throw when inspected must not take the server down.
  res = runNode(`require(${JSON.stringify(path.join(REPO, 'fork'))});
    Promise.reject(new Proxy({}, { getPrototypeOf() { throw new Error('proto-trap'); } }));
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    Promise.reject(revocable.proxy);
    setTimeout(() => { console.log('still-alive'); }, 200);`);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /still-alive/);
  assert.doesNotMatch(res.stderr, /uncaughtException/);
  const logged = res.stderr.match(new RegExp(ISO_STAMP + '\\] unhandledRejection', 'g')) || [];
  assert.equal(logged.length, 2, res.stderr);
});

test('server.js turns on the fork\'s crash logging', () => {
  const res = runNode(`require('./server.js');
    Promise.reject(new Error('boom-server'));
    setTimeout(() => { console.log('still-alive'); process.exit(0); }, 300);`,
  { env: { GAMENEST_NO_AUTOSTART: '1' } });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /still-alive/);
  assert.match(res.stderr, new RegExp(ISO_STAMP + '[^\\n]*boom-server'));
});

// android/copy-nodejs-project.ps1 and the workflow fallback copy a fixed list of
// folders that does not include fork/; server.js must still load from such a copy.
test('server.js still loads when fork/ is not shipped (the copy of the server files inside the Android app)', (t) => {
  const dir = tmpDir(t, 'gamenest-nofork-');
  for (const file of ['server.js', 'startup-port.js']) {
    fs.copyFileSync(path.join(REPO, file), path.join(dir, file));
  }
  for (const folder of ['lang', 'games', 'bots', 'public']) {
    fs.symlinkSync(path.join(REPO, folder), path.join(dir, folder), 'junction');
  }
  const nodeModules = path.dirname(path.dirname(require.resolve('express/package.json')));
  fs.symlinkSync(nodeModules, path.join(dir, 'node_modules'), 'junction');

  const res = runNode(`require('./server.js');
    console.log('loaded');
    process.exit(0);`,
  { cwd: dir, env: { GAMENEST_NO_AUTOSTART: '1' } });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /loaded/);
});
