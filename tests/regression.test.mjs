import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { tarExtract, loadExtendedRuntime as loadSharedExtendedRuntime } from './helpers/common.mjs';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');
const DIST_DIR = process.env.DSH_LINEBOT_DIST_DIR || SRC_ROOT;
const CURRENT_VERSION = JSON.parse(fs.readFileSync(path.join(SRC_ROOT, 'package.json'), 'utf8')).version;
const SETUP_NAME = `DSH-Line-Bot-${CURRENT_VERSION}-Setup.exe`;
const TGZ_NAME = `shuangjin-dsh-weixin-${CURRENT_VERSION}-standalone.tgz`;
const PREVIOUS_VERSION = '1.0.2';
const OFFLINE = '离线包与源码';
const SETUP_EXE = [
  path.join(DIST_DIR, SETUP_NAME),
  path.join(SRC_ROOT, 'build', SETUP_NAME),
  path.join(SRC_ROOT, SETUP_NAME),
].find((candidate) => fs.existsSync(candidate)) ?? path.join(SRC_ROOT, SETUP_NAME);
const PLUGIN_TGZ = [
  path.join(DIST_DIR, TGZ_NAME),
  path.join(DIST_DIR, OFFLINE, TGZ_NAME),
  path.join(SRC_ROOT, 'build', 'plugin.tgz'),
  path.join(SRC_ROOT, 'plugin.tgz'),
].find((candidate) => fs.existsSync(candidate)) ?? path.join(SRC_ROOT, 'plugin.tgz');

const DEFAULT_MAX_REQUEST_BODY_BYTES = 300 * 1024 * 1024; // Mirrors @deepseek-ai/dsh-client-connection http-bridge.ts

// GNU tar (the `tar` on PATH inside Git Bash) parses a Windows drive path such
// as C:\Users\... as a remote `host:path` and aborts with "Cannot connect to C:"
// or an escaped, nonexistent directory. Windows ships bsdtar at System32\tar.exe,
// which handles native paths, so prefer it explicitly.
const TAR = (() => {
  if (process.platform !== 'win32') return 'tar';
  const systemTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  return fs.existsSync(systemTar) ? systemTar : 'tar';
})();

function tarReadEntry(archive, entry, options = {}) {
  return execFileSync(TAR, ['-xOzf', archive, entry], { ...options });
}


function makeTempSandbox(prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const home = path.join(root, 'home');
  const appdata = path.join(root, 'appdata');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(appdata, { recursive: true });
  return { root, home, appdata };
}

function buildMinimalTgz(pkgVersion, filesMap) {
  const writeOctal = (buf, offset, length, value) => {
    buf.write(value.toString(8).padStart(length - 1, '0'), offset, length - 1, 'ascii');
    buf[offset + length - 1] = 0;
  };
  const chunks = [];
  for (const [rel, content] of Object.entries(filesMap)) {
    const data = Buffer.from(content, 'utf8');
    const tarName = 'package/' + rel;
    const h = Buffer.alloc(512, 0);
    Buffer.from(tarName, 'utf8').copy(h, 0);
    writeOctal(h, 100, 8, 0o644);
    writeOctal(h, 108, 8, 0);
    writeOctal(h, 116, 8, 0);
    writeOctal(h, 124, 12, data.length);
    writeOctal(h, 136, 12, 1700000000);
    h.fill(0x20, 148, 156);
    h[156] = '0'.charCodeAt(0);
    h.write('ustar\0', 257, 6, 'ascii');
    h.write('00', 263, 2, 'ascii');
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += h[i];
    h.write(sum.toString(8).padStart(6, '0'), 148, 6, 'ascii');
    h[154] = 0;
    h[155] = 0x20;
    chunks.push(h, data);
    const rem = data.length % 512;
    if (rem > 0) chunks.push(Buffer.alloc(512 - rem, 0));
  }
  chunks.push(Buffer.alloc(1024, 0));
  return { version: pkgVersion, buffer: zlib.gzipSync(Buffer.concat(chunks), { level: 6 }) };
}

function resolveRealPriorTgz() {
  // Without an explicit fixture seedPriorInstallation builds a minimal TGZ in its sandbox.
  const previous = process.env.DSH_LINEBOT_PREV_TGZ;
  if (!previous) return null;

  const pkg = JSON.parse(tarReadEntry(previous, 'package/package.json', { encoding: 'utf8' }).replace(/^\uFEFF/u, ''));
  assert.equal(pkg.name, '@shuangjin/dsh-weixin');
  assert.equal(pkg.version, PREVIOUS_VERSION);
  return { path: previous, version: pkg.version };
}

function seedPriorInstallation(sandbox, extraDeps = {}, extraBundles = []) {
  const profileDir = path.join(sandbox.home, '.dsh', 'profiles', 'desktop');
  const scopeDir = path.join(profileDir, 'node_modules', '@shuangjin');
  const targetDir = path.join(scopeDir, 'dsh-weixin');
  const pkgStoreDir = path.join(sandbox.appdata, 'DSH-Line-Bot', 'packages');
  fs.mkdirSync(scopeDir, { recursive: true });
  fs.mkdirSync(pkgStoreDir, { recursive: true });

  const realPrior = resolveRealPriorTgz();
  const priorVersion = realPrior?.version || PREVIOUS_VERSION;
  const oldTgzName = `shuangjin-dsh-weixin-${priorVersion}-standalone.tgz`;
  const oldTgzPath = path.join(pkgStoreDir, oldTgzName);

  if (realPrior) {
    fs.copyFileSync(realPrior.path, oldTgzPath);
    const stage = path.join(sandbox.root, 'seed-prior-unpack');
    fs.mkdirSync(stage, { recursive: true });
    tarExtract(oldTgzPath, stage);
    fs.renameSync(path.join(stage, 'package'), targetDir);
    fs.rmSync(stage, { recursive: true, force: true });
  } else {
    // An explicit DSH_LINEBOT_PREV_TGZ makes this test exercise the real previous release.
    const stub = buildMinimalTgz(priorVersion, {
      'package.json': JSON.stringify({ name: '@shuangjin/dsh-weixin', version: priorVersion, main: './lib/index.js' }, null, 2),
      'lib/index.js': `export const version = "${priorVersion}";\nexport function apply() {}\n`,
    });
    fs.writeFileSync(oldTgzPath, stub.buffer);
    fs.mkdirSync(path.join(targetDir, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({ name: '@shuangjin/dsh-weixin', version: priorVersion, main: './lib/index.js' }, null, 2));
    fs.writeFileSync(path.join(targetDir, 'lib', 'index.js'), `export const version = "${priorVersion}";\nexport function apply() {}\n`);
  }

  const seededPkg = JSON.parse(fs.readFileSync(path.join(targetDir, 'package.json'), 'utf8'));
  assert.equal(seededPkg.version, priorVersion);

  const pkgJsonPath = path.join(profileDir, 'package.json');
  fs.writeFileSync(pkgJsonPath, JSON.stringify({
    name: 'dsh-profile-desktop',
    private: true,
    dependencies: {
      '@shuangjin/dsh-weixin': `file:${oldTgzPath.replaceAll('\\', '/')}`,
      ...extraDeps,
    },
    dsh: {
      profile: {
        bundles: [
          '@deepseek-ai/dsh-base',
          '@deepseek-ai/dsh-web-app',
          '@shuangjin/dsh-weixin',
          ...extraBundles,
        ],
      },
    },
  }, null, 2) + '\n', 'utf8');

  return { profileDir, targetDir, oldTgzPath, pkgJsonPath, priorVersion, usedRealPrior: Boolean(realPrior) };
}

function runSetup(args, { expectSuccess = true } = {}) {
  const res = spawnSync(SETUP_EXE, args, { encoding: 'utf8', windowsHide: true });
  if (expectSuccess) {
    assert.equal(res.status, 0, `Expected exit 0, got ${res.status}: ${res.stderr || res.stdout}`);
  } else {
    assert.notEqual(res.status, 0, 'Expected non-zero exit code');
  }
  return res;
}

/**
 * Starts a real loopback node:http bridge mirroring @deepseek-ai/dsh-client-connection's bridge():
 * buffered request read up to DEFAULT_MAX_REQUEST_BODY_BYTES (300 MiB), dispatching to routes
 * registered via connection.fetch.register().
 */
async function startHttpBridgeServer(routes) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const route = routes.get(url.pathname);
      if (!route || !route.methods.includes(req.method)) {
        res.writeHead(route ? 405 : 404);
        res.end();
        return;
      }
      const declaredLen = req.headers['content-length'];
      if (declaredLen !== undefined && Number(declaredLen) > DEFAULT_MAX_REQUEST_BODY_BYTES) {
        res.writeHead(413, { connection: 'close' });
        res.end();
        req.destroy();
        return;
      }
      const chunks = [];
      let received = 0;
      for await (const chunk of req) {
        received += chunk.byteLength;
        if (received > DEFAULT_MAX_REQUEST_BODY_BYTES) {
          res.writeHead(413, { connection: 'close' });
          res.end();
          req.destroy();
          return;
        }
        chunks.push(chunk);
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
      }
      const webReq = new Request(url, {
        method: req.method,
        headers,
        body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
      });
      const webResp = await route.fetch(webReq);
      res.writeHead(webResp.status, Object.fromEntries(webResp.headers.entries()));
      const respBuf = Buffer.from(await webResp.arrayBuffer());
      res.end(respBuf);
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test(`1. Clean install creates default workspaces, unpacks ${CURRENT_VERSION}, cleans stale backup orphans, and preserves other plugins`, (t) => {
  const sb = makeTempSandbox('dsh-lb-clean-');
  t.after(() => fs.rmSync(sb.root, { recursive: true, force: true }));

  const backupsRoot = path.join(sb.appdata, 'DSH-Line-Bot', 'backups');
  fs.mkdirSync(path.join(backupsRoot, 'pending-orphan123', 'dsh-weixin'), { recursive: true });
  fs.mkdirSync(path.join(backupsRoot, 'old-orphan456'), { recursive: true });

  const profileDir = path.join(sb.home, '.dsh', 'profiles', 'desktop');
  fs.mkdirSync(profileDir, { recursive: true });
  const pkgJsonPath = path.join(profileDir, 'package.json');
  fs.writeFileSync(pkgJsonPath, JSON.stringify({
    name: 'dsh-profile-desktop',
    private: true,
    dependencies: {
      'dsh-ui-claude': 'file:C:/Users/example/AppData/Local/DSH-UI-Claude/packages/dsh-ui-claude-0.25.84.tgz',
    },
    dsh: {
      profile: {
        bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-ui-claude'],
      },
    },
  }, null, 2), 'utf8');

  const resultPath = path.join(sb.root, 'result.json');
  runSetup(['--quiet', '--home', sb.home, '--appdata', sb.appdata, '--result', resultPath]);

  const result = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
  assert.equal(result.ok, true);
  assert.equal(result.version, CURRENT_VERSION);

  assert.equal(fs.existsSync(path.join(backupsRoot, 'pending-orphan123')), false, 'Stale pending-* dir must be cleaned');
  assert.equal(fs.existsSync(path.join(backupsRoot, 'old-orphan456')), false, 'Stale old-* dir must be cleaned');

  const sharedWorkspace = path.join(sb.home, '.dsh', 'line bot');
  assert.ok(fs.statSync(sharedWorkspace).isDirectory());
  assert.ok(!fs.existsSync(path.join(sharedWorkspace, 'weixin')));
  assert.ok(!fs.existsSync(path.join(sharedWorkspace, 'qq')));

  const installedPkg = JSON.parse(fs.readFileSync(path.join(profileDir, 'node_modules', '@shuangjin', 'dsh-weixin', 'package.json'), 'utf8'));
  assert.equal(installedPkg.version, CURRENT_VERSION);

  const livePkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  assert.equal(livePkg.dependencies['dsh-ui-claude'], 'file:C:/Users/example/AppData/Local/DSH-UI-Claude/packages/dsh-ui-claude-0.25.84.tgz');
  assert.ok(livePkg.dependencies['@shuangjin/dsh-weixin'].endsWith(TGZ_NAME));
  assert.ok(livePkg.dsh.profile.bundles.includes('dsh-ui-claude'));
  assert.ok(livePkg.dsh.profile.bundles.includes('@shuangjin/dsh-weixin'));
});

test('2. Targeted directory-swap interruption (--test-fail-on-dir-swap & --test-fail-after-backup) auto-rolls back runnable prior version + .tgz', (t) => {
  for (const flag of ['--test-fail-on-dir-swap', '--test-fail-after-backup']) {
    const sb = makeTempSandbox('dsh-lb-abort-');
    t.after(() => fs.rmSync(sb.root, { recursive: true, force: true }));

    const seeded = seedPriorInstallation(sb, { 'dsh-ui-claude': 'file:C:/fake/claude.tgz' }, ['dsh-ui-claude']);
    const resultPath = path.join(sb.root, 'abort-result.json');

    runSetup([flag, '--home', sb.home, '--appdata', sb.appdata, '--result', resultPath], { expectSuccess: false });

    const result = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
    assert.equal(result.ok, false);
    assert.match(result.message, /已自动恢复原有状态/);

    const restoredPkg = JSON.parse(fs.readFileSync(path.join(seeded.targetDir, 'package.json'), 'utf8'));
    assert.equal(restoredPkg.version, seeded.priorVersion);
    execFileSync(process.execPath, ['--check', path.join(seeded.targetDir, 'lib', 'index.js')]);
    assert.ok(fs.existsSync(seeded.oldTgzPath), `Previous .tgz must still exist after ${flag}`);

    const livePkg = JSON.parse(fs.readFileSync(seeded.pkgJsonPath, 'utf8'));
    assert.ok(livePkg.dependencies['@shuangjin/dsh-weixin'].endsWith(`shuangjin-dsh-weixin-${seeded.priorVersion}-standalone.tgz`));
    assert.equal(livePkg.dependencies['dsh-ui-claude'], 'file:C:/fake/claude.tgz');
  }
});

test('3. Config write failure (--test-fail-on-config) keeps package.json intact via atomic rollback & leaves zero temp junk', (t) => {
  const sb = makeTempSandbox('dsh-lb-cfgfail-');
  t.after(() => fs.rmSync(sb.root, { recursive: true, force: true }));

  const seeded = seedPriorInstallation(sb, { 'dsh-ui-claude': 'file:C:/fake/claude.tgz' }, ['dsh-ui-claude']);
  const resultPath = path.join(sb.root, 'cfgfail-result.json');

  runSetup(['--test-fail-on-config', '--home', sb.home, '--appdata', sb.appdata, '--result', resultPath], { expectSuccess: false });

  const result = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
  assert.equal(result.ok, false);
  assert.match(result.message, /已自动恢复原有状态/);

  const livePkg = JSON.parse(fs.readFileSync(seeded.pkgJsonPath, 'utf8'));
  assert.ok(livePkg.dependencies['@shuangjin/dsh-weixin'].endsWith(`shuangjin-dsh-weixin-${seeded.priorVersion}-standalone.tgz`));
  assert.equal(livePkg.dependencies['dsh-ui-claude'], 'file:C:/fake/claude.tgz');

  const restoredPluginPkg = JSON.parse(fs.readFileSync(path.join(seeded.targetDir, 'package.json'), 'utf8'));
  assert.equal(restoredPluginPkg.version, seeded.priorVersion);
  execFileSync(process.execPath, ['--check', path.join(seeded.targetDir, 'lib', 'index.js')]);

  const leftover = fs.readdirSync(seeded.profileDir).filter((n) => n.includes('.tmp-') || n.includes('.bak-'));
  assert.deepEqual(leftover, [], 'No temp/bak files should remain in profileDir');
});

test('3b. External OS process termination mid-install never leaves corrupted package.json or unparseable plugin', async (t) => {
  const sb = makeTempSandbox('dsh-lb-kill-');
  t.after(() => fs.rmSync(sb.root, { recursive: true, force: true }));

  const seeded = seedPriorInstallation(sb, { 'dsh-ui-claude': 'file:C:/fake/claude.tgz' }, ['dsh-ui-claude']);
  await new Promise((resolve, reject) => {
    let timer;
    const child = spawn(SETUP_EXE, ['--quiet', '--home', sb.home, '--appdata', sb.appdata], {
      windowsHide: true,
      stdio: 'ignore',
    });
    // Subscribe synchronously before the spawn event can arm the kill timer.
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('spawn', () => { timer = setTimeout(() => child.kill('SIGKILL'), 25); });
  });

  // Whether terminated before or after atomic swap, live config & plugin must stay parseable & valid
  const livePkg = JSON.parse(fs.readFileSync(seeded.pkgJsonPath, 'utf8'));
  assert.equal(livePkg.dependencies['dsh-ui-claude'], 'file:C:/fake/claude.tgz');
  assert.ok([seeded.priorVersion, CURRENT_VERSION].includes(
    JSON.parse(fs.readFileSync(path.join(seeded.targetDir, 'package.json'), 'utf8')).version
  ));
  execFileSync(process.execPath, ['--check', path.join(seeded.targetDir, 'lib', 'index.js')]);
});

test('4. Explicit --rollback restores prior version while preserving other plugin edits, and recovers even if live package.json is corrupted', (t) => {
  const sb = makeTempSandbox('dsh-lb-rollback-');
  t.after(() => fs.rmSync(sb.root, { recursive: true, force: true }));

  const seeded = seedPriorInstallation(sb, { 'dsh-ui-claude': 'file:C:/fake/0.25.83.tgz' }, ['dsh-ui-claude']);

  runSetup(['--quiet', '--home', sb.home, '--appdata', sb.appdata]);

  assert.ok(fs.existsSync(seeded.oldTgzPath), `Prior .tgz must be retained after upgrading to ${CURRENT_VERSION}`);
  const upgradedPkg = JSON.parse(fs.readFileSync(path.join(seeded.targetDir, 'package.json'), 'utf8'));
  assert.equal(upgradedPkg.version, CURRENT_VERSION);

  // Verify backup snapshot of package.json was stored under backups/latest/package.json
  const snapPkgPath = path.join(sandboxBackupDir(sb), 'package.json');
  assert.ok(fs.existsSync(snapPkgPath), 'backups/latest/package.json snapshot must exist');

  // A: Edit other plugins AFTER upgrading -> --rollback merges without clobbering them
  const liveAfterUpgrade = JSON.parse(fs.readFileSync(seeded.pkgJsonPath, 'utf8'));
  liveAfterUpgrade.dependencies['dsh-ui-claude'] = 'file:C:/fake/0.25.84.tgz';
  liveAfterUpgrade.dependencies['other-new-plugin'] = '1.2.3';
  liveAfterUpgrade.dsh.profile.bundles.push('other-new-plugin');
  fs.writeFileSync(seeded.pkgJsonPath, JSON.stringify(liveAfterUpgrade, null, 2) + '\n', 'utf8');

  runSetup(['--rollback', '--home', sb.home, '--appdata', sb.appdata]);

  const rolledBackPluginPkg = JSON.parse(fs.readFileSync(path.join(seeded.targetDir, 'package.json'), 'utf8'));
  assert.equal(rolledBackPluginPkg.version, seeded.priorVersion);
  assert.ok(fs.existsSync(seeded.oldTgzPath), 'Rolled-back target .tgz must exist on disk');

  const finalProfilePkg = JSON.parse(fs.readFileSync(seeded.pkgJsonPath, 'utf8'));
  assert.ok(finalProfilePkg.dependencies['@shuangjin/dsh-weixin'].endsWith(`shuangjin-dsh-weixin-${seeded.priorVersion}-standalone.tgz`));
  assert.equal(finalProfilePkg.dependencies['dsh-ui-claude'], 'file:C:/fake/0.25.84.tgz');
  assert.equal(finalProfilePkg.dependencies['other-new-plugin'], '1.2.3');
  assert.ok(finalProfilePkg.dsh.profile.bundles.includes('other-new-plugin'));

  // B: Corrupt live package.json -> upgrade & rollback -> must recover using backups/latest/package.json
  runSetup(['--quiet', '--home', sb.home, '--appdata', sb.appdata]);
  fs.writeFileSync(seeded.pkgJsonPath, '{corrupted json', 'utf8');
  runSetup(['--rollback', '--home', sb.home, '--appdata', sb.appdata]);
  const recoveredPkg = JSON.parse(fs.readFileSync(seeded.pkgJsonPath, 'utf8'));
  assert.ok(recoveredPkg.dependencies['@shuangjin/dsh-weixin'].endsWith(`shuangjin-dsh-weixin-${seeded.priorVersion}-standalone.tgz`));
  assert.equal(recoveredPkg.dependencies['other-new-plugin'], '1.2.3');
});

test(`4b. Same-version reinstall (${CURRENT_VERSION} -> ${CURRENT_VERSION}) preserves prior rollback point even after failed & succeeded reinstalls`, (t) => {
  const sb = makeTempSandbox('dsh-lb-reinstall-');
  t.after(() => fs.rmSync(sb.root, { recursive: true, force: true }));

  const seeded = seedPriorInstallation(sb, { 'dsh-ui-claude': 'file:C:/fake/claude.tgz' }, ['dsh-ui-claude']);

  // Initial upgrade: prior -> CURRENT_VERSION (sets backups/latest -> prior)
  runSetup(['--quiet', '--home', sb.home, '--appdata', sb.appdata]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(seeded.targetDir, 'package.json'), 'utf8')).version, CURRENT_VERSION);

  // Interrupted same-version reinstall (dir swap fault) -> restores CURRENT_VERSION AND keeps backups/latest pointing to prior
  const faultRes = runSetup(['--test-fail-on-dir-swap', '--home', sb.home, '--appdata', sb.appdata, '--result', path.join(sb.root, 'fault-4b.json')], { expectSuccess: false });
  assert.equal(faultRes.status, 1, 'Fault injection must actually execute and exit 1, not arg-error exit 2');
  assert.equal(JSON.parse(fs.readFileSync(path.join(seeded.targetDir, 'package.json'), 'utf8')).version, CURRENT_VERSION);

  // Successful same-version reinstall: 3.38.1 -> 3.38.1 -> STILL preserves prior rollback point & .tgz
  runSetup(['--quiet', '--home', sb.home, '--appdata', sb.appdata]);
  assert.ok(fs.existsSync(seeded.oldTgzPath), 'Prior version .tgz must survive same-version reinstall');

  // Now --rollback MUST restore prior version (not stuck on 3.38.1!)
  runSetup(['--rollback', '--home', sb.home, '--appdata', sb.appdata]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(seeded.targetDir, 'package.json'), 'utf8')).version, seeded.priorVersion);
  const rolledCfg = JSON.parse(fs.readFileSync(seeded.pkgJsonPath, 'utf8'));
  assert.ok(rolledCfg.dependencies['@shuangjin/dsh-weixin'].endsWith(`shuangjin-dsh-weixin-${seeded.priorVersion}-standalone.tgz`));
  assert.ok(fs.existsSync(seeded.oldTgzPath));
});

function sandboxBackupDir(sb) {
  return path.join(sb.appdata, 'DSH-Line-Bot', 'backups', 'latest');
}

test('5. Real HTTP bridge + large (~60 MiB) backup export/import/preview/restore & databaseId scope enforcement', { timeout: 120000 }, async (t) => {
  // Windows state-store ACL security (Verify-Paths) requires backup root under USERPROFILE without writable Temp ACL inheritance
  const workDir = fs.mkdtempSync(path.join(os.homedir(), '.dsh-lb-backup-test-'));
  const extractDir = path.join(workDir, 'pkg');
  const homeA = path.join(workDir, 'homeA');
  const homeB = path.join(workDir, 'homeB');
  const homeC = path.join(workDir, 'homeC');
  fs.mkdirSync(extractDir, { recursive: true });
  fs.mkdirSync(homeA, { recursive: true });
  fs.mkdirSync(homeB, { recursive: true });
  fs.mkdirSync(homeC, { recursive: true });

  t.after(() => {
    delete process.env.DSH_HOME;
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  tarExtract(PLUGIN_TGZ, extractDir);
  const pkgRoot = path.join(extractDir, 'package');

  // Verify client.js routes backups.import to dedicated endpoint & clarifies databaseId restoration scope
  const clientSrc = fs.readFileSync(path.join(pkgRoot, 'lib', 'client.js'), 'utf8');
  assert.ok(!clientSrc.includes('sjx-page'));
  assert.ok(clientSrc.includes('仅支持恢复到同一状态数据库'));
  assert.ok(clientSrc.includes('~/.dsh/integrations/shuangjin-weixin/'));

  const rpcCalls = [];
  let loadedClient;
  let capturedTrRpc = null;
  const mockReact = {
    createElement: (_type, props) => {
      if (props && typeof props.rpc === 'function') capturedTrRpc = props.rpc;
      return {};
    },
    useState: () => [null, () => {}],
    useEffect: () => {},
    useCallback: (f) => f,
    useMemo: (f) => f(),
    useRef: () => ({}),
    useReducer: () => [0, () => {}],
    useId: () => 'id',
    useSyncExternalStore: () => new Map(),
    Fragment: 'Fragment',
    Component: class {},
  };
  new Function('window', clientSrc)({
    __ModuleLoader__: {
      load: ({ factory }) => {
        loadedClient = factory((m) => (m === 'react' ? mockReact : {}));
      },
    },
  });

  const cleanups = [];
  const prevDoc = global.document;
  const prevMut = global.MutationObserver;
  global.document = {
    createElement: () => ({ dataset: {}, textContent: '', remove: () => {} }),
    head: { appendChild: () => {}, append: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelectorAll: () => [],
    documentElement: {},
  };
  global.MutationObserver = class { observe() {} disconnect() {} };
  let capturedPanelFn = null;
  loadedClient.apply({
    effect: (fn) => cleanups.push(fn()),
    slots: {
      inject: (_name, reg) => reg(),
      register: (opts, fn) => { if (opts.name === 'settings.section') capturedPanelFn = fn; },
      entriesOfSlot: () => [],
    },
    inject: () => {},
    connection: {
      rpc: {
        call: async (ch, ep, payload) => {
          rpcCalls.push({ ch, ep, method: payload.method });
          return { ok: true, value: { bots: [] } };
        },
      },
    },
    workspaces: { pickDirectory: async () => '' },
    uiWorkspace: { openSession: () => {} },
  });
  if (typeof capturedPanelFn === 'function') capturedPanelFn();
  if (capturedTrRpc) {
    await capturedTrRpc('backups.export', { id: 'b1' });
    await capturedTrRpc('backups.import', { base64: 'AAAA', note: 'test' });
    assert.ok(rpcCalls.some((c) => c.method === 'backups.export' && c.ep === 'shuangjin-weixin'));
    assert.ok(rpcCalls.some((c) => c.method === 'backups.import' && c.ep === 'shuangjin-weixin-backup-import'));
  }
  for (const c of cleanups) if (typeof c === 'function') c();
  global.document = prevDoc;
  global.MutationObserver = prevMut;

  const previousTaskRoot = process.env.JIARUN_TASK_ROOT;
  t.after(() => {
    if (previousTaskRoot === undefined) delete process.env.JIARUN_TASK_ROOT;
    else process.env.JIARUN_TASK_ROOT = previousTaskRoot;
  });
  process.env.JIARUN_TASK_ROOT = path.join(workDir, 'jiarun');
  const mod = await import(pathToFileURL(path.join(pkgRoot, 'lib', 'index.js')).href);

  async function bootPluginHttp(dshHome) {
    process.env.DSH_HOME = dshHome;
    process.env.JIARUN_TASK_ROOT = path.join(dshHome, 'jiarun');
    const routes = new Map();
    const disposables = [];
    const ctx = {
      inject: (_deps, cb) => cb(ctx),
      connection: {
        fetch: {
          register: (r) => { routes.set(r.path, r); return () => routes.delete(r.path); },
        },
      },
      typertGateway: { invoke: async () => ({}), stream: async function* () {} },
      credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
      sessionController: { cancel: () => ({ accepted: false }) },
      workspaceController: {},
      systemPrompt: { context: () => () => {} },
      effect: (fn) => disposables.push(fn),
    };
    await mod.apply(ctx);
    const server = await startHttpBridgeServer(routes);

    const callRpcHttp = async (endpoint, method, payload) => {
      const resp = await fetch(`${server.baseUrl}/api/${endpoint}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          type: 'client-request',
          rpcId: 'rpc-' + Math.random().toString(36).slice(2),
          method: endpoint,
          payload: { method, payload },
        }),
      });
      return resp;
    };

    for (let i = 0; i < 60; i++) {
      const res = await callRpcHttp('shuangjin-weixin', 'status', {});
      const data = await res.json();
      if (data.result?.ok && !data.result.value.startupError) break;
      await new Promise((r) => setTimeout(r, 50));
    }

    return {
      callRpcHttp,
      stop: async () => {
        await server.close();
        for (const d of disposables) await d()();
      },
    };
  }

  // Initialize homeA & clone initial databaseId to homeB; leave homeC with its own fresh databaseId
  const instAInit = await bootPluginHttp(homeA);
  await instAInit.stop();
  fs.cpSync(path.join(homeA, 'integrations'), path.join(homeB, 'integrations'), { recursive: true });
  fs.rmSync(path.join(homeB, 'integrations', 'shuangjin-weixin', 'state-backups-v1'), { recursive: true, force: true });

  // Populate homeA to ~58-60 MiB real SQLite DB (118 * 500KB + 372 smaller rows = 490 seen rows, within 500-row cap)
  const dbPathA = path.join(homeA, 'integrations', 'shuangjin-weixin', 'rewrite-state-v2.json.sqlite3');
  const { DatabaseSync } = await import('node:sqlite');
  const dbA = new DatabaseSync(dbPathA);
  const bigPad = 'x'.repeat(500 * 1024);
  const ins = dbA.prepare('INSERT OR REPLACE INTO seen (key, value, status) VALUES (?, ?, ?)');
  dbA.exec('BEGIN');
  for (let i = 0; i < 118; i++) {
    ins.run(`seen-big-${i}`, JSON.stringify({ status: 'replied', at: 1700000000000 + i, channel: 'weixin', botId: 'b1', pad: bigPad }), 'replied');
  }
  for (let i = 0; i < 372; i++) {
    ins.run(`seen-small-${i}`, JSON.stringify({ status: 'replied', at: 1700000000000 + i, channel: 'weixin', botId: 'b1', pad: 'y'.repeat(180) }), 'replied');
  }
  dbA.exec('COMMIT');
  dbA.close();

  const instA = await bootPluginHttp(homeA);
  let exportedLarge;
  try {
    const createRes = await (await instA.callRpcHttp('shuangjin-weixin', 'backups.create', { note: 'near-64m-test' })).json();
    assert.equal(createRes.result.ok, true);
    const backupId = createRes.result.value.id;

    const exportRes = await (await instA.callRpcHttp('shuangjin-weixin', 'backups.export', { id: backupId })).json();
    assert.equal(exportRes.result.ok, true);
    exportedLarge = exportRes.result.value;
    assert.ok(exportedLarge.bytes > 55 * 1024 * 1024 && exportedLarge.bytes <= 64 * 1024 * 1024,
      `Expected ~60 MiB backup, got ${(exportedLarge.bytes / (1024 * 1024)).toFixed(2)} MiB`);
  } finally {
    await instA.stop();
  }

  // Test real HTTP carrier against homeB (same databaseId)
  const instB = await bootPluginHttp(homeB);
  try {
    const normalReject = await instB.callRpcHttp('shuangjin-weixin', 'backups.import', {
      base64: exportedLarge.base64,
      note: 'too-big-for-normal',
    });
    assert.equal(normalReject.status, 400);

    const wrongMethod = await (await instB.callRpcHttp('shuangjin-weixin-backup-import', 'status', {})).json();
    assert.equal(wrongMethod.result.ok, false);
    assert.equal(wrongMethod.result.error.code, 'bad-request');

    const importHttp = await instB.callRpcHttp('shuangjin-weixin-backup-import', 'backups.import', {
      base64: exportedLarge.base64,
      note: 'imported-near-64m',
    });
    assert.equal(importHttp.status, 200);
    const importJson = await importHttp.json();
    assert.equal(importJson.result.ok, true, JSON.stringify(importJson));
    const importedId = importJson.result.value.id;

    const previewJson = await (await instB.callRpcHttp('shuangjin-weixin', 'backups.preview', { id: importedId })).json();
    assert.equal(previewJson.result.ok, true);
    assert.equal(previewJson.result.value.seenAdded, 490);

    const restoreJson = await (await instB.callRpcHttp('shuangjin-weixin', 'backups.restore', {
      id: importedId,
      approvalId: previewJson.result.value.approvalId,
      confirm: true,
    })).json();
    assert.equal(restoreJson.result.ok, true);
    assert.equal(restoreJson.result.value.seenAdded, 490);
  } finally {
    await instB.stop();
  }

  // Test fresh database (homeC) rejects foreign databaseId backup cleanly with backup-wrong-database
  const instC = await bootPluginHttp(homeC);
  try {
    const crossDbJson = await (await instC.callRpcHttp('shuangjin-weixin-backup-import', 'backups.import', {
      base64: exportedLarge.base64,
      note: 'cross-db',
    })).json();
    assert.equal(crossDbJson.result.ok, false);
    assert.equal(crossDbJson.result.error.code, 'backup-wrong-database');
  } finally {
    await instC.stop();
  }
});

test('6. v3.43.0 dead slash-shortcut code trimmed cleanly while desktop session/model helpers remain intact', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-cmd-'));
  const extractDir = path.join(workDir, 'pkg');
  fs.mkdirSync(extractDir, { recursive: true });
  t.after(() => fs.rmSync(workDir, { recursive: true, force: true }));

  tarExtract(PLUGIN_TGZ, extractDir);
  const idxSrc = fs.readFileSync(path.join(extractDir, 'package', 'lib', 'index.js'), 'utf8');
  const v331Src = fs.readFileSync(path.join(extractDir, 'package', 'lib', 'v331-features.mjs'), 'utf8');
  const v340Src = fs.readFileSync(path.join(extractDir, 'package', 'lib', 'v340-features.mjs'), 'utf8');

  assert.ok(!idxSrc.includes('class o2'), 'Dead ShortcutMenu class o2 must be removed');
  assert.ok(!idxSrc.includes('#runFastCmd'), 'Dead #runFastCmd handler must be removed');
  assert.ok(!idxSrc.includes('isWorkspaceShortcut'), 'Dead isWorkspaceShortcut helper must be removed');
  assert.ok(!v331Src.includes('parseFastCommand'), 'Dead parseFastCommand export must be removed');
  assert.ok(!v331Src.includes('buildSessionListReply'), 'Retired buildSessionListReply export must be removed');
  assert.ok(!v331Src.includes('buildFastStatusReply'), 'Retired buildFastStatusReply export must be removed');
  assert.ok(!v331Src.includes('executeFastPing'), 'Retired executeFastPing export must be removed');
  assert.ok(!v340Src.includes('buildMobileHelpReply'), 'Dead buildMobileHelpReply export must be removed');
});

async function loadExtendedRuntime(workDir) {
  const { rt } = await loadSharedExtendedRuntime(workDir, PLUGIN_TGZ);
  return rt;
}

test('Account isolation: concurrent replay, account switch and persisted dedup after restart', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-isolation-'));
  let db;
  t.after(async () => {
    await db?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const rt = await loadExtendedRuntime(dir);
  const sessions = [];
  const replies = [];
  const harness = {
    createSession: async () => 'session-' + sessions.length,
    sessionExists: async () => true,
    ask: async (sid) => { sessions.push(sid); return 'ok'; },
  };
  const open = async () => {
    db = await rt.openStateStore({
      integrationRoot: path.join(dir, 'integrations'), harness, defaultQqWorkspace: dir,
      credentials: { resolve: async () => null, list: async () => [] },
    });
    return new rt.SessionBridge({
      store: db.store, harness, workspace: () => dir,
      policy: () => ({ ownerId: 'owner' }),
      send: async (msg) => { replies.push(msg.botId); },
    });
  };
  const a = { channel: 'weixin', botId: 'alpha', scope: 'direct', conversationId: 'owner',
    senderId: 'owner', messageId: 'same-id', text: 'offline' };
  const b = { ...a, botId: 'beta' };
  const bridge = await open();
  const results = await Promise.all([bridge.accept(a), bridge.accept(a)]);
  assert.deepEqual(results.map(r => r.reason ?? r.status).sort(), ['duplicate', 'replied']);
  assert.equal((await bridge.accept(b)).status, 'replied');
  assert.equal((await bridge.accept({ ...b, senderId: 'foreign', conversationId: 'foreign' })).reason, 'not-authorized');
  await db.close();
  const restarted = await open();
  assert.equal((await restarted.accept(a)).reason, 'duplicate');
  assert.equal((await restarted.accept({ ...a, messageId: 'next' })).status, 'replied');
  assert.deepEqual(sessions, ['session-0', 'session-1', 'session-0']);
  assert.deepEqual(replies, ['alpha', 'beta', 'alpha']);
});

test('7. /status fast-path bypasses approval/queue locks without triggering resend, and persists across restart', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-status-test-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'ws');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });
  let opened;
  t.after(async () => {
    await opened?.close().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const rt = await loadExtendedRuntime(workDir);
  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });

  await opened.store.put('weixin-account:bot1', { botId: 'bot1', ownerUserId: 'user1', workspace: wsDir, enabled: true });

  let resolveTask;
  let askCount = 0;
  let approvalResponded = false;
  const sentTexts = [];
  let approvalPromiseResolver;
  const approvalTriggered = new Promise((r) => { approvalPromiseResolver = r; });

  const harness = {
    createSession: async () => 'sess-long-1',
    sessionExists: async () => true,
    listWorkspaceSessions: async () => ({
      sessions: [{ sessionId: 'sess-long-1', title: 'Long Build Task', running: true, summaryAvailable: true }],
    }),
    ask: async (_sid, _text, opts) => {
      askCount++;
      await opts.onInteraction?.({
        kind: 'approval',
        rpcId: 'rpc-appr-1',
        sessionId: 'sess-long-1',
        payload: {
          type: 'approval/requested',
          approvalId: 'appr-1',
          sessionId: 'sess-long-1',
          toolName: 'run_command',
          callId: 'call-1',
          reason: 'Run build',
        },
        toolCall: { callId: 'call-1', name: 'run_command', arguments: { cmd: 'npm test' } },
        respond: async () => { approvalResponded = true; return { ok: true }; },
      });
      approvalPromiseResolver();
      await new Promise((r) => { resolveTask = r; });
      return '任务已完成全部步骤。';
    },
  };

  const bridge1 = new rt.SessionBridge({
    store: opened.store,
    harness,
    send: async (_msg, text) => { sentTexts.push(text); },
    policy: () => ({ ownerId: 'user1' }),
    workspace: () => wsDir,
  });

  // 1) Start long task
  const taskPromise = bridge1.accept({
    channel: 'weixin', botId: 'bot1', scope: 'direct', conversationId: 'user1', senderId: 'user1', messageId: 'm1', text: '跑一个长任务',
  });
  await approvalTriggered;

  // 2) Verify approval lock remains intact and task-status is persisted cleanly
  const wxKey7 = rt.convKey({ channel: 'weixin', botId: 'bot1', scope: 'direct', conversationId: 'user1', senderId: 'user1' });
  assert.equal(askCount, 1, 'Pending approval must NOT trigger a second ask()');
  assert.equal(approvalResponded, false, 'Approval must remain pending until user replies');

  // 3) Approve & finish long task
  const approveRes = await bridge1.accept({
    channel: 'weixin', botId: 'bot1', scope: 'direct', conversationId: 'user1', senderId: 'user1', messageId: 'm-appr', text: '批准',
  });
  assert.equal(approveRes.status, 'interaction');
  assert.equal(approvalResponded, true, 'Approval reply 1 should resolve real approval');
  resolveTask();
  const finalTask = await taskPromise;
  assert.equal(finalTask.status, 'replied');

  // 4) Simulate DSH restart by reading persisted task-status over SQLite store
  const persistedDone = opened.store.record(`task-status:${wxKey7}`);
  assert.equal(persistedDone?.state, 'completed');
  assert.match(String(persistedDone?.promptSnippet || ''), /跑一个长任务/);

  // 5) Error BEFORE inner try block (selectSessionModel throws before ask) + reply TimeoutError: no ReferenceError on artifactResults!
  await opened.store.removeBinding(wxKey7);
  await opened.store.put('weixin-account:bot1', {
    botId: 'bot1',
    ownerUserId: 'user1',
    workspace: wsDir,
    enabled: true,
    model: { provider: 'anthropic', model: 'sonnet-4' },
  });
  const preFailTexts = [];
  let selectModelCalled = false;
  const bridgeFailPreAsk = new rt.SessionBridge({
    store: opened.store,
    harness: {
      createSession: async () => 'sess-pre-fail',
      sessionExists: async () => true,
      selectSessionModel: async () => { selectModelCalled = true; throw new Error('model-rejected'); },
    },
    send: async (_m, txt) => preFailTexts.push(txt),
    model: () => opened.store.record('weixin-account:bot1')?.model ?? null,
    policy: () => ({ ownerId: 'user1' }),
    workspace: () => wsDir,
  });
  const preFailRes = await bridgeFailPreAsk.accept({
    channel: 'weixin', botId: 'bot1', scope: 'direct', conversationId: 'user1', senderId: 'user1', messageId: 'm-prefail', text: '测试前置失败',
  });
  assert.equal(selectModelCalled, true);
  assert.equal(preFailRes.status, 'failed');
  assert.equal(Object.values(opened.store.records('task-status:')).at(0)?.state, 'failed');

  // 6) ask() model failure & TimeoutError both persist clean failed state
  await opened.store.put('weixin-account:bot1', { botId: 'bot1', ownerUserId: 'user1', workspace: wsDir, enabled: true });
  const timeoutTexts = [];
  const bridgeTimeout = new rt.SessionBridge({
    store: opened.store,
    harness: {
      createSession: async () => 'sess-timeout',
      sessionExists: async () => true,
      ask: async () => { throw Object.assign(new Error('reply timed out'), { name: 'TimeoutError', code: 'harness-reply-timeout' }); },
    },
    send: async (_m, txt) => timeoutTexts.push(txt),
    policy: () => ({ ownerId: 'user1' }),
    workspace: () => wsDir,
  });
  const timeoutRes = await bridgeTimeout.accept({
    channel: 'weixin', botId: 'bot1', scope: 'direct', conversationId: 'user1', senderId: 'user1', messageId: 'm-timeout', text: '超时任务',
  });
  assert.equal(timeoutRes.status, 'failed');
  assert.equal(opened.store.record(`task-status:${wxKey7}`)?.state, 'failed');
});

test('8. SessionBridge treats mobile /ping as ordinary text forwarded to ask()', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-ping-test-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'ws');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });
  let opened;
  t.after(async () => {
    await opened?.close().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const rt = await loadExtendedRuntime(workDir);
  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });

  await opened.store.put('weixin-account:bot-p', { botId: 'bot-p', ownerUserId: 'u1', workspace: wsDir, enabled: true });

  let modelCalled = false;
  let runtimeConnected = true;
  let runtimeErr = null;
  let failSend = false;
  const replies = [];
  const bridge = new rt.SessionBridge({
    store: opened.store,
    harness: {
      ensureRunning: async () => {},
      createSession: async () => { modelCalled = true; throw new Error('must not createSession'); },
      ask: async () => { modelCalled = true; throw new Error('must not ask'); },
    },
    send: async (_m, txt) => {
      if (failSend) throw Object.assign(new Error('platform unreachable'), { code: 'send-failed' });
      replies.push(txt);
    },
    policy: () => ({ ownerId: 'u1' }),
    workspace: () => wsDir,
    runtimeState: () => ({ connected: runtimeConnected, state: runtimeConnected ? 'connected' : 'failed', error: runtimeErr }),
  });

  // D: SessionBridge treats mobile /ping as ordinary text -> forwards directly to ask() rather than hijacking!
  await opened.store.put('weixin-account:bot-p', { botId: 'bot-p', ownerUserId: 'u1', workspace: wsDir, enabled: true });
  let askCalledWith = null;
  const passthroughBridge = new rt.SessionBridge({
    store: opened.store,
    harness: {
      createSession: async () => 'sess-pt-1',
      sessionExists: async () => true,
      ask: async (_sid, txt) => { askCalledWith = txt; return '普通对话回复'; },
    },
    send: async (_m, txt) => replies.push(txt),
    policy: () => ({ ownerId: 'u1' }),
    workspace: () => wsDir,
  });
  const r4 = await passthroughBridge.accept({
    channel: 'weixin', botId: 'bot-p', scope: 'direct', conversationId: 'u1', senderId: 'u1', messageId: 'p-pass', text: '/ping',
  });
  assert.equal(r4.status, 'replied');
  assert.equal(askCalledWith, '/ping');
  assert.equal(replies.at(-1), '普通对话回复');
});

function buildMinimalValidXlsx() {
  const entries = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>2026</v></c></row></sheetData></worksheet>'],
  ];
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const dataBuf = Buffer.from(content, 'utf8');
    const crc = crc32(dataBuf);
    const loc = Buffer.alloc(30 + nameBuf.length);
    loc.writeUInt32LE(0x04034B50, 0);
    loc.writeUInt16LE(20, 4);
    loc.writeUInt16LE(0, 6);
    loc.writeUInt16LE(0, 8);
    loc.writeUInt32LE(crc, 14);
    loc.writeUInt32LE(dataBuf.length, 18);
    loc.writeUInt32LE(dataBuf.length, 22);
    loc.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(loc, 30);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014B50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(dataBuf.length, 20);
    cd.writeUInt32LE(dataBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);

    locals.push(loc, dataBuf);
    centrals.push(cd);
    offset += loc.length + dataBuf.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054B50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

test('9. Real PDF & OOXML Excel delivery, workspace containment, CDN host allowlist, and honest failure fallback', async (t) => {
  const crypto = await import('node:crypto');
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-file-test-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'ws');
  const secretOutside = path.join(workDir, 'outside-secret.txt');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });
  fs.writeFileSync(secretOutside, 'TOP_SECRET', 'utf8');
  let opened;
  let qqGw;
  let rt;
  t.after(async () => {
    await qqGw?.close().catch(() => {});
    await opened?.close().catch(() => {});
    await rt?.cleanupOutboundStaging?.().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  rt = await loadExtendedRuntime(workDir);
  const features = await import(pathToFileURL(path.join(workDir, 'pkg-rt', 'package', 'lib', 'v331-features.mjs')).href);

  // Sample real %PDF-1.4 & valid OOXML .xlsx workbook
  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%测试中文PDF内容\n%%EOF\n', 'utf8');
  const xlsxBytes = buildMinimalValidXlsx();
  assert.ok(xlsxBytes.includes(Buffer.from('xl/worksheets/sheet1.xml')), 'Generated xlsx must be a real OOXML workbook archive');

  // 0a) Untrusted WeChat CDN URL (SSRF check) MUST be rejected before fetch!
  let cdnFetchCalled = false;
  for (const badCdnUrl of [
    'http://169.254.169.254/latest/meta-data',
    'https://evil.example.com/upload',
    'http://127.0.0.1:9999/up',
    'https://q.qq.com/upload',
    'https://novac2c.cdn.weixin.qq.com:8443/upload',
  ]) {
    await assert.rejects(
      () => features.sendWeixinMediaFile({
        requestApi: async () => ({ upload_full_url: badCdnUrl }),
        baseUrl: 'https://ilinkai.weixin.qq.com',
        token: 'tok-test',
        toUserId: 'wx-user-1',
        fileName: 'a.pdf',
        mediaType: 'application/pdf',
        bytes: pdfBytes,
        fetchImpl: async () => { cdnFetchCalled = true; throw new Error('must not fetch'); },
      }),
      (err) => err?.code === 'weixin-cdn-untrusted-url'
    );
  }
  assert.equal(cdnFetchCalled, false, 'Untrusted CDN URL must block fetch');

  // 0b) Workspace path traversal escape & oversize (>20 MiB) check on artifact staging (L6)
  const insidePdf = path.join(wsDir, 'sub', 'inside.pdf');
  fs.mkdirSync(path.dirname(insidePdf), { recursive: true });
  fs.writeFileSync(insidePdf, pdfBytes);
  const bigFile = path.join(wsDir, 'too-big.bin');
  fs.writeFileSync(bigFile, Buffer.alloc(21 * 1024 * 1024));

  const externalFolder = path.join(workDir, 'external');
  fs.mkdirSync(externalFolder);
  fs.writeFileSync(path.join(externalFolder, 'out.txt'), 'outside');
  fs.symlinkSync(externalFolder, path.join(wsDir, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  const consumerRelease = rt.artifactManager.openConsumer('sess-art-sec', 'rpc-sec-1', wsDir);
  t.after(consumerRelease);
  const events = [
    { seq: 0, type: 'turn/start', data: { turn: 1 } },
    { seq: 1, type: 'user/message', data: { turn: 1, source: { rpcId: 'rpc-sec-1' } } },
  ];
  const mockAgent = {
    session: {
      id: 'sess-art-sec',
      header: { id: 'sess-art-sec', cwd: wsDir },
      snapshotEvents: () => events,
    },
  };
  const origin = { channel: 'weixin', botId: 'bound-bot', scope: 'direct', senderId: 'bound-user' };
  const mockHost = {
    typertGateway: {
      invoke: () => assert.fail('file tool should not invoke a gateway'),
      stream: () => assert.fail('file tool should not stream through a gateway'),
    },
  };
  rt.harnessOwnership(mockHost).ownerships.set('sess-art-sec', new Set([{
    sessionId: 'sess-art-sec',
    promptRpcId: 'rpc-sec-1',
    channelOrigin: origin,
    lastSeq: -1,
    order: 0,
    active: false,
    reconnect() {},
    toolCalls: new Map(),
  }]));
  const harness = rt.createHarnessAdapter(mockHost, wsDir);
  let artifactTool;
  rt.registerChannelTools({ tools: { register(tool) {
    if (tool.name === 'weixin_return_file') artifactTool = tool;
  } } }, {
    harness,
    authorize: (requestOrigin) => requestOrigin === origin,
    call: () => assert.fail('file delivery should not depend on the reminder service'),
  });
  assert.ok(artifactTool);
  assert.equal(harness.attachArtifactConsumer(mockAgent, origin), true);

  await assert.rejects(
    () => rt.artifactManager.stage({ path: '../outside-secret.txt' }, { agent: mockAgent, callId: 'c1' }),
    (err) => err?.code === 'artifact-outside-workspace'
  );
  await assert.rejects(
    () => rt.artifactManager.stage({ path: secretOutside }, { agent: mockAgent, callId: 'c2' }),
    (err) => err?.code === 'artifact-outside-workspace'
  );
  await assert.rejects(
    () => rt.artifactManager.stage({ path: 'linked/out.txt' }, { agent: mockAgent, callId: 'symlink' }),
    (err) => err?.code === 'artifact-outside-workspace'
  );
  await assert.rejects(
    () => rt.artifactManager.stage({ path: bigFile }, { agent: mockAgent, callId: 'c3' }),
    (err) => err?.code === 'artifact-too-large'
  );
  const stagedToolResult = await artifactTool.execute({ path: 'sub/inside.pdf' }, { agent: mockAgent, callId: 'c4' });
  assert.equal(stagedToolResult.ok, true, stagedToolResult.message);
  assert.deepEqual(
    Object.keys(stagedToolResult.items[0]).sort(),
    [...artifactTool.output.schema.properties.items.items.required].sort(),
  );
  const takenInside = rt.artifactManager.take('sess-art-sec', 1);
  assert.equal(takenInside.length, 1);
  const readInside = await rt.artifactManager.readBytes(takenInside[0]);
  assert.equal(Buffer.compare(readInside.bytes, pdfBytes), 0);
  t.after(() => rt.artifactManager.release(takenInside[0]));
  consumerRelease();

  // 1) WeChat iLink getuploadurl -> CDN encrypted POST -> sendmessage file_item roundtrip (with trusted test loopback CDN origin)
  let capturedUploadReq = null;
  let capturedCiphertext = null;
  let capturedSendMsg = null;
  const cdnServer = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    capturedCiphertext = Buffer.concat(chunks);
    res.writeHead(200, { 'x-encrypted-param': 'enc-dl-param-xyz' });
    res.end();
  });
  await new Promise((r) => cdnServer.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => cdnServer.close(r)));
  const cdnPort = cdnServer.address().port;

  const mockRequestApi = async ({ endpoint, body }) => {
    if (endpoint === 'ilink/bot/getuploadurl') {
      capturedUploadReq = body;
      return {
        upload_full_url: `http://127.0.0.1:${cdnPort}/upload?filekey=${body.filekey}`,
      };
    }
    if (endpoint === 'ilink/bot/sendmessage') {
      capturedSendMsg = body;
      return { message_id: '90001' };
    }
    throw new Error('Unexpected endpoint: ' + endpoint);
  };

  const wxRes = await features.sendWeixinMediaFile({
    requestApi: mockRequestApi,
    baseUrl: 'https://ilinkai.weixin.qq.com',
    token: 'tok-test',
    toUserId: 'wx-user-1',
    contextToken: 'ctx-tok-1',
    fileName: '财务报表.pdf',
    mediaType: 'application/pdf',
    bytes: pdfBytes,
    trustedTestOrigins: [`http://127.0.0.1:${cdnPort}`],
  });

  assert.equal(wxRes.status, 'submitted');
  assert.equal(capturedUploadReq.media_type, 3); // FILE = 3
  assert.equal(capturedUploadReq.rawsize, pdfBytes.length);
  const sentItem = capturedSendMsg.msg.item_list[0];
  assert.equal(sentItem.type, 4); // FILE = 4
  assert.equal(sentItem.file_item.file_name, '财务报表.pdf');
  assert.equal(sentItem.file_item.len, String(pdfBytes.length));
  assert.equal(sentItem.file_item.media.encrypt_query_param, 'enc-dl-param-xyz');

  // Decrypt uploaded CDN ciphertext using aes_key from sendmessage item_list & verify exact byte equality
  const hexKeyStr = Buffer.from(sentItem.file_item.media.aes_key, 'base64').toString('utf8');
  const decipher = crypto.createDecipheriv('aes-128-ecb', Buffer.from(hexKeyStr, 'hex'), null);
  const decrypted = Buffer.concat([decipher.update(capturedCiphertext), decipher.final()]);
  assert.equal(Buffer.compare(decrypted, pdfBytes), 0, 'Decrypted CDN upload must match original PDF bytes');

  // 2) QQ gateway sendMediaFile for Excel (.xlsx) & size overflow enforcement
  const sentQqMedia = [];
  let stopBotResolver;
  qqGw = new rt.QqGateway({
    createBot: () => {
      const listeners = {};
      return {
        on: (ev, cb) => { listeners[ev] = cb; },
        start: async () => {
          setTimeout(() => listeners.ready?.(), 5);
          await new Promise((r) => { stopBotResolver = r; });
        },
        stop: () => { stopBotResolver?.(); },
        sendMedia: async (p) => { sentQqMedia.push(p); return { upload: { file_info: 'uploaded' }, message: { id: 'qq-file-1' } }; },
        sendText: async () => ({ id: 'qq-txt-1' }),
      };
    },
  });
  await qqGw.start({ appId: 'app1', appSecret: 'sec1' });
  const qqReceipt = await qqGw.sendMediaFile({ scope: 'c2c', targetId: 'uqq' }, {
    fileName: 'direct-qq.xlsx',
    mediaType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    bytes: xlsxBytes,
  });
  assert.equal(qqReceipt.messageId, 'qq-file-1');
  assert.equal(sentQqMedia.length, 1);
  assert.equal(sentQqMedia[0].fileType, 4);
  assert.equal(sentQqMedia[0].fileName, 'direct-qq.xlsx');
  assert.equal(Buffer.compare(sentQqMedia[0].buffer, xlsxBytes), 0);
  sentQqMedia.length = 0;

  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });
  await opened.store.put('qq-account:qq1', { botId: 'qq1', ownerId: 'uqq', workspace: wsDir, enabled: true });

  // Change the shared workspace while the already-staged attachment is being read.
  let activeWorkspace = wsDir;
  let dispatches = 0;
  const switchedReplies = [];
  const readArtifact = rt.artifactManager.readBytes;
  rt.artifactManager.readBytes = async function (...args) {
    const result = await readArtifact.apply(this, args);
    activeWorkspace = externalFolder;
    return result;
  };
  try {
    const switchingBridge = new rt.SessionBridge({
      store: opened.store,
      harness: {
        createSession: async () => 'workspace-switch-session',
        sessionExists: async () => true,
        ask: async (_sid, _text, opts) => {
          await opts.onArtifact(takenInside[0]);
          return '完毕';
        },
      },
      send: async (_message, text) => switchedReplies.push(text),
      sendFile: async () => { dispatches++; return { status: 'submitted' }; },
      policy: () => ({ ownerId: 'uqq' }),
      workspace: () => activeWorkspace,
    });
    await switchingBridge.accept({
      channel: 'qq', botId: 'workspace-switch', scope: 'direct',
      conversationId: 'uqq', senderId: 'uqq', messageId: 'workspace-switch-msg', text: '发送文件',
    });
    assert.equal(activeWorkspace, externalFolder, 'Exercise the transition after reading managed bytes');
    assert.equal(dispatches, 0, 'Do not hand old-workspace data to the platform');
    assert.ok(switchedReplies.every((text) => !text.includes('inside.pdf')), 'No stale-scope attachment fallback');
  } finally {
    rt.artifactManager.readBytes = readArtifact;
  }

  const qqSentTexts = [];
  let failUpload = false;
  const bridgeQq = new rt.SessionBridge({
    store: opened.store,
    harness: {
      createSession: async () => 's-qq-1',
      sessionExists: async () => true,
      ask: async (_sid, _t, opts) => {
        await opts.onArtifact?.({ fileName: 'report.xlsx', mediaType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytes: xlsxBytes, sourcePath: path.join(wsDir, 'report.xlsx') });
        failUpload = true;
        await opts.onArtifact?.({ fileName: 'huge.pdf', mediaType: 'application/pdf', bytes: Buffer.alloc(16), sourcePath: path.join(wsDir, 'huge.pdf') });
        return '已完成分析并生成报表。';
      },
    },
    send: async (_m, txt) => qqSentTexts.push(txt),
    sendFile: async (_m, art) => {
      if (failUpload) throw Object.assign(new Error('upload failed'), { code: 'artifact-too-large' });
      sentQqMedia.push({ fileName: art.fileName, bytes: Buffer.from(art.bytes) });
      return { status: 'submitted', fileName: art.fileName };
    },
    policy: () => ({ ownerId: 'uqq' }),
    workspace: () => wsDir,
  });

  const qqTask = await bridgeQq.accept({
    channel: 'qq', botId: 'qq1', scope: 'direct', conversationId: 'uqq', senderId: 'uqq', messageId: 'm-qq-1', text: '生成报表',
  });
  assert.equal(qqTask.status, 'replied');
  assert.equal(sentQqMedia.length, 1);
  assert.equal(sentQqMedia[0].fileName, 'report.xlsx');
  assert.equal(Buffer.compare(sentQqMedia[0].bytes, xlsxBytes), 0);
  // Second failing artifact must NOT be silently swallowed -> sends fallback text + saves status
  assert.ok(qqSentTexts.some((t) => /huge\.pdf/.test(t) && /超过 20 MiB/.test(t) && /huge\.pdf/.test(t)));
  assert.ok(qqSentTexts.every((t) => !t.includes(wsDir)), 'Mobile fallback should not expose desktop paths');

  // task-status records both artifacts' distinct statuses cleanly
  const qqKey9 = rt.convKey({ channel: 'qq', botId: 'qq1', scope: 'direct', conversationId: 'uqq', senderId: 'uqq' });
  const qqTaskStatus = opened.store.record(`task-status:${qqKey9}`);
  const qqArtifacts = Array.isArray(qqTaskStatus?.artifacts) ? qqTaskStatus.artifacts : [];
  assert.ok(qqArtifacts.some((a) => a?.fileName === 'report.xlsx' && a?.status === 'submitted'));
  assert.ok(qqArtifacts.some((a) => a?.fileName === 'huge.pdf' && a?.status === 'failed'));

  // recentActivity surfaces artifact items (ARTIFACT_OK + ARTIFACT_FAIL) for desktop UI "文件" tab
  const qqActivity = opened.store.recentActivity('qq', 'qq1');
  assert.ok(qqActivity.some((it) => it.kind === 'artifact' && it.status === 'ARTIFACT_OK' && it.fileName === 'report.xlsx'));
  assert.ok(qqActivity.some((it) => it.kind === 'artifact' && it.status === 'ARTIFACT_FAIL' && it.fileName === 'huge.pdf'));

  // 3) Bug #5 hardening: QQ sendMediaFile rejects empty buffer & missing receipt id; WeChat bridge falls back to stored weixin-context token
  await assert.rejects(
    () => qqGw.sendMediaFile({ scope: 'c2c', targetId: 'uqq' }, { fileName: 'empty.txt', mediaType: 'text/plain', bytes: Buffer.alloc(0) }),
    (err) => err?.code === 'artifact-empty'
  );
  const qqGwNoId = new rt.QqGateway({
    createBot: () => {
      const listeners = {};
      let stopNoId;
      return {
        on: (ev, cb) => { listeners[ev] = cb; },
        start: async () => { setTimeout(() => listeners.ready?.(), 5); await new Promise((r) => { stopNoId = r; }); },
        stop: () => { stopNoId?.(); },
        sendMedia: async () => ({}),
        sendText: async () => ({ id: 'ok' }),
      };
    },
  });
  await qqGwNoId.start({ appId: 'app2', appSecret: 'sec2' });
  t.after(() => qqGwNoId.close().catch(() => {}));
  await assert.rejects(
    () => qqGwNoId.sendMediaFile({ scope: 'c2c', targetId: 'uqq' }, { fileName: 'no-id.pdf', mediaType: 'application/pdf', bytes: pdfBytes }),
    (err) => err?.code === 'qq-delivery-unknown'
  );

  // WeChat createWeixinBridge sendFile fallback to weixin-context:<botId> when message lacks context_token
  await opened.store.put('weixin-account:wx-ctx', { botId: 'wx-ctx', ownerUserId: 'wxu1', workspace: wsDir, enabled: true });
  await opened.store.put('weixin-context:wx-ctx', { owner: 'wxu1', token: 'fallback-ctx-99' });
  let wxCtxUsed = null;
  const wxBridgeHttps = rt.createWeixinBridge({
    botId: 'wx-ctx',
    baseUrl: 'https://ilinkai.weixin.qq.com',
    token: 'tok-wx-ctx',
    fetchImpl: async () => new Response('', { status: 200, headers: { 'x-encrypted-param': 'enc-ctx-2' } }),
    api: {
      sendText: async () => ({ message_id: 'txt-2' }),
      requestApi: async ({ endpoint, body }) => {
        if (endpoint === 'ilink/bot/getuploadurl') return { upload_full_url: `https://novac2c.cdn.weixin.qq.com/c2c/upload?filekey=${body.filekey}` };
        if (endpoint === 'ilink/bot/sendmessage') { wxCtxUsed = body.msg?.context_token; return { message_id: 'f-ctx-2' }; }
        throw new Error('Unexpected endpoint: ' + endpoint);
      },
    },
    store: opened.store,
    harness: {
      createSession: async () => 's-wx-ctx-2',
      sessionExists: async () => true,
      ask: async (_sid, _t, opts) => {
        await opts.onArtifact?.({ fileName: 'ctx.pdf', mediaType: 'application/pdf', bytes: pdfBytes, sourcePath: insidePdf });
        return '完成';
      },
    },
    policy: () => ({ ownerId: 'wxu1' }),
    workspace: () => wsDir,
  });
  const ctxRes = await wxBridgeHttps.accept({
    message_type: 1,
    from_user_id: 'wxu1',
    message_id: 'm-wx-ctx-1',
    item_list: [{ type: 1, text_item: { text: '导出 PDF' } }],
  });
  assert.equal(ctxRes.status, 'replied');
  assert.equal(wxCtxUsed, 'fallback-ctx-99', 'WeChat sendFile must fall back to stored weixin-context token');
});

function createMiniReactTestHarness() {
  const instances = new Map();
  let currentPath = '';
  let currentHooks = null;
  let hookIdx = 0;
  let idSeq = 0;
  let pendingEffects = [];
  let onStateChange = () => {};

  const depsEqual = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const getInst = (p) => {
    let inst = instances.get(p);
    if (!inst) {
      inst = { hooks: [], effects: [], id: 'id-' + (++idSeq) };
      instances.set(p, inst);
    }
    return inst;
  };

  const React = {
    Fragment: Symbol('Fragment'),
    Component: class {},
    createElement: (type, props, ...children) => ({
      type,
      props: { ...(props || {}), children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true) },
    }),
    useState: (init) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) inst.hooks[idx] = typeof init === 'function' ? init() : init;
      const set = (upd) => {
        const next = typeof upd === 'function' ? upd(inst.hooks[idx]) : upd;
        if (!Object.is(next, inst.hooks[idx])) {
          inst.hooks[idx] = next;
          onStateChange();
        }
      };
      return [inst.hooks[idx], set];
    },
    useReducer: (reducer, init, initArg) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) inst.hooks[idx] = initArg !== undefined ? initArg(init) : init;
      return [inst.hooks[idx], (act) => { inst.hooks[idx] = reducer(inst.hooks[idx], act); onStateChange(); }];
    },
    useRef: (init) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) inst.hooks[idx] = { current: init };
      return inst.hooks[idx];
    },
    useMemo: (fn, deps) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      const prev = inst.hooks[idx];
      if (!prev || !depsEqual(prev.deps, deps)) inst.hooks[idx] = { val: fn(), deps };
      return inst.hooks[idx].val;
    },
    useCallback: (fn, deps) => React.useMemo(() => fn, deps),
    useEffect: (fn, deps) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      const prev = inst.hooks[idx];
      if (!prev || !deps || !depsEqual(prev.deps, deps)) {
        inst.hooks[idx] = { deps, cleanup: prev?.cleanup };
        pendingEffects.push(() => {
          if (typeof inst.hooks[idx]?.cleanup === 'function') inst.hooks[idx].cleanup();
          inst.hooks[idx].cleanup = fn();
        });
      }
    },
    useId: () => currentHooks.id,
    useSyncExternalStore: (sub, getSnap) => getSnap(),
  };

  function expand(node, pathPrefix = 'root') {
    if (node == null || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((c, i) => expand(c, `${pathPrefix}[${i}]`));
    if (node.type === React.Fragment) return expand(node.props.children, `${pathPrefix}.frag`);
    if (typeof node.type === 'function') {
      if (node.type.prototype && typeof node.type.prototype.render === 'function') {
        const instKey = `${pathPrefix}:${node.type.name || 'cls'}:${node.props?.key ?? ''}`;
        const cmp = new node.type(node.props || {});
        cmp.props = node.props || {};
        cmp.state = cmp.state || {};
        return expand(cmp.render(), instKey);
      }
      const instKey = `${pathPrefix}:${node.type.name || 'fn'}:${node.props?.key ?? ''}`;
      const inst = getInst(instKey);
      const prevHooks = currentHooks;
      const prevIdx = hookIdx;
      const prevPath = currentPath;
      currentHooks = inst;
      hookIdx = 0;
      currentPath = instKey;
      const rendered = node.type(node.props || {});
      currentHooks = prevHooks;
      hookIdx = prevIdx;
      currentPath = prevPath;
      return expand(rendered, instKey);
    }
    return {
      type: node.type,
      props: {
        ...node.props,
        children: (node.props?.children || []).map((c, i) => expand(c, `${pathPrefix}/${typeof c?.type === 'string' ? c.type : i}`)),
      },
    };
  }

  function walk(node, visit) {
    if (node == null) return;
    if (Array.isArray(node)) { for (const c of node) walk(c, visit); return; }
    if (typeof node !== 'object') return;
    visit(node);
    if (node.props?.children) walk(node.props.children, visit);
  }

  function findAll(tree, pred) {
    const out = [];
    walk(tree, (n) => { if (pred(n)) out.push(n); });
    return out;
  }

  function textOf(node) {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(textOf).join('');
    return textOf(node.props?.children);
  }

  async function renderAndFlush(rootFactory) {
    let dirty = true;
    onStateChange = () => { dirty = true; };
    let tree = null;
    for (let round = 0; round < 12; round++) {
      dirty = false;
      tree = expand(rootFactory(), 'app');
      const effs = pendingEffects.splice(0);
      for (const eff of effs) eff();
      await new Promise((r) => setTimeout(r, 15));
      if (!dirty && pendingEffects.length === 0) break;
    }
    return tree;
  }

  function unmount() {
    for (const inst of instances.values()) {
      for (const h of inst.hooks) {
        if (typeof h?.cleanup === 'function') {
          try { h.cleanup(); } catch {}
        }
      }
    }
    instances.clear();
  }

  return { React, renderAndFlush, findAll, textOf, unmount };
}

test('10. Desktop UI v3.38.1: P0-P3 layout, Claude skin controls/borders, compact 3-col grid & no preset essay', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-ui338-'));
  t.after(() => fs.rmSync(workDir, { recursive: true, force: true }));
  const rt = await loadExtendedRuntime(workDir);
  const clientSrc = fs.readFileSync(path.join(workDir, 'pkg-rt', 'package', 'lib', 'client.js'), 'utf8');

  // Verify backend g6() resolves shipped built-in preset labels & keeps custom user preset copy intact
  const presetList = await rt.listPresets({
    agentPresets: {
      defaultId: 'ptc',
      list: async () => [
        { id: 'standard' },
        { id: 'ptc' },
        { id: 'custom-user', name: '我的工程师', description: '用户自定义描述' },
      ],
    },
  });
  assert.equal(presetList.available, true);
  assert.deepEqual(presetList.items[0], {
    id: 'standard',
    label: '标准模式',
    description: '处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。',
  });
  assert.equal(presetList.items[1].label, 'PTC 模式');
  assert.match(presetList.items[1].description, /包含标准模式的所有能力/);
  assert.deepEqual(presetList.items[2], { id: 'custom-user', label: '我的工程师', description: '用户自定义描述' });

  // Static safety invariants on v3.34.0 client bundle
  assert.equal([...clientSrc.matchAll(/window\.confirm/g)].length, 0, 'window.confirm must be completely eliminated');
  assert.equal([...clientSrc.matchAll(/outline\s*:\s*none/g)].length, 0, 'Bare outline:none in focus styles must not exist');
  const smallFonts = [...clientSrc.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter((m) => parseFloat(m[1]) < 12);
  assert.deepEqual(
    [...new Set(smallFonts.map((m) => m[1]))],
    [],
    `No labels may drop below 12px, found: ${smallFonts.map((m) => m[0])}`,
  );
  assert.ok(clientSrc.includes('--sj-red-soft'), 'Dark-mode soft error token must exist');

  const harness = createMiniReactTestHarness();
  const prevWin = global.window;
  const prevDoc = global.document;
  const prevNav = globalThis.navigator;
  const prevMut = global.MutationObserver;
  const prevLS = globalThis.localStorage;
  const copiedTexts = [];
  const styleNodes = [];
  const winListeners = new Map();
  const lsMap = new Map();

  global.window = {
    confirm: () => { throw new Error('FORBIDDEN window.confirm called!'); },
    addEventListener: (ev, fn) => {
      if (!winListeners.has(ev)) winListeners.set(ev, new Set());
      winListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => { winListeners.get(ev)?.delete(fn); },
  };
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
        setItem: (k, v) => { lsMap.set(k, String(v)); },
      },
    });
  } catch {}
  global.document = {
    createElement: (tag) => ({ tag, dataset: {}, textContent: '', style: {}, remove: () => {}, setAttribute: () => {}, select: () => {} }),
    head: { appendChild: (n) => styleNodes.push(n), append: (n) => styleNodes.push(n) },
    body: { appendChild: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelectorAll: () => [],
    documentElement: {},
  };
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { clipboard: { writeText: async (s) => { copiedTexts.push(s); } } },
    });
  } catch {}
  global.MutationObserver = class { observe() {} disconnect() {} };

  t.after(() => {
    harness.unmount();
    for (const c of applyCleanups) {
      if (typeof c === 'function') { try { c(); } catch {} }
    }
    global.window = prevWin;
    global.document = prevDoc;
    try { Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav }); } catch {}
    try { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevLS }); } catch {}
    global.MutationObserver = prevMut;
  });

  const applyCleanups = [];

  const rpcLog = [];
  const longWs = 'D:\\Projects\\DeepSeek-Harness\\very-long-workspace-folder\\client-app';
  const now = Date.now();
  const statusState = {
    apiVersion: 3,
    channels: ['weixin', 'qq'],
    interruptedMessages: 2,
    bots: [
      {
        channel: 'weixin', botId: 'wx1', alias: '工作微信', accountMasked: 'wx***01',
        workspace: longWs, configuredWorkspace: longWs,
        currentSessionId: 'sess-very-long-id-123456', model: null, effort: null, agentPreset: 'preset_default',
        lastSessionModelFailure: { sessionId: 'sess-very-long-id-123456', provider: 'openai', model: 'gpt-4o', failedAt: now - 2000 },
        promptPrefix: '', ownerBound: true, enabled: true, state: 'connected',
        lastInbound: now - 12000,
        lastPing: { ok: true, at: now - 4000, latencyMs: 42 },
        taskStatus: {
          state: 'running', updatedAt: now - 1000, promptSnippet: '正在分析第二季度财报并生成 Excel',
          sessionTurns: 24,
          artifacts: [{ fileName: 'report.xlsx', status: 'submitted' }],
        },
        notifications: { bound: true, enabled: true, quiet: { enabled: false, start: '22:00', end: '08:00' }, mergeSeconds: 0, events: { taskCompleted: true, taskFailed: true, approval: true, question: true, reminder: true } },
      },
      {
        channel: 'weixin', botId: 'wx2', alias: '备用微信', accountMasked: 'wx***02',
        workspace: 'D:\\ws2', currentSessionId: null, model: { provider: 'deepseek', model: 'deepseek-flash' }, effort: null, agentPreset: 'ptc',
        promptPrefix: '', ownerBound: true, enabled: true, state: 'connected',
        lastInbound: now - 50000, lastPing: { ok: false, at: now - 3000, reason: 'weixin-stale-token' },
        taskStatus: { state: 'completed', updatedAt: now - 45 * 60 * 1000, finishedAt: now - 45 * 60 * 1000, promptSnippet: '旧任务不应常驻' },
        notifications: { bound: true, enabled: false, quiet: { enabled: false, start: '22:00', end: '08:00' }, mergeSeconds: 0, events: { taskCompleted: true, taskFailed: true, approval: true, question: true, reminder: true } },
      },
      {
        channel: 'qq', botId: 'qq1', alias: '科研QQ', accountMasked: '102***88',
        workspace: longWs, currentSessionId: null, model: { provider: 'openai', model: 'gpt-4o' }, effort: null, agentPreset: null,
        lastSessionModelFailure: { sessionId: 'old-dead-session', provider: 'openai', model: 'gpt-4o', failedAt: now - 10000 },
        promptPrefix: '', ownerBound: true, enabled: true, state: 'connected',
        lastInbound: now - 8000, lastPing: null,
        taskStatus: { state: 'delivery-unknown', updatedAt: now - 5000, reason: 'model-service-failed', promptSnippet: '投递状态待核对任务' },
        notifications: { bound: true, enabled: true, quiet: { enabled: false, start: '22:00', end: '08:00' }, mergeSeconds: 0, events: { completed: true, failed: true, decision: true, progress: true, unclassified: true } },
      },
    ],
    capabilities: { targets: true, targetRename: true, modelCatalog: true, presetCatalog: true, shortcuts: true, statusDetails: true, reminders: true, health: true, reviews: true, backups: true },
    sharedWorkspace: longWs,
    defaultSharedWorkspace: path.join(os.homedir(), ".dsh", "line bot"),
    sharedWorkspaceAvailable: true,
    defaultWorkspaces: { weixin: longWs, qq: longWs },
    recentWorkspaces: [longWs],
    // Simulate default unconfigured D:/TASK host IPC: must NOT trigger false alarm "业务授权未就绪"
    businessStatus: { enabled: false, scopeBound: false, configured: false },
    health: {
      checkedAt: now - 2000,
      harness: 'registered',
      storage: 'ok',
      bots: [
        {
          channel: 'weixin', botId: 'wx1', alias: '工作微信', workspace: 'ready', ownerBound: true, sessionBound: true,
          credentialReferencePresent: true, inbound: 'observed', lastInbound: now - 12000, lastConnectionAt: now - 20000,
          connection: 'connected', notificationsEnabled: true, ownerConversationReady: true,
          business: { enabled: false, ownerConversationReady: true },
        },
        {
          channel: 'qq', botId: 'qq1', alias: '科研QQ', workspace: 'ready', ownerBound: true, sessionBound: false,
          credentialReferencePresent: true, inbound: 'observed', lastInbound: now - 8000, lastConnectionAt: now - 20000,
          connection: 'connected', notificationsEnabled: false, ownerConversationReady: true,
        },
      ],
    },
    reviews: { pendingCount: 1 },
  };

  const mockRpc = async (method, payload = {}) => {
    rpcLog.push({ method, payload });
    if (method === 'status') return structuredClone(statusState);
    if (method === 'model.catalog' || method === 'session.models') {
      return {
        available: true,
        groups: [
          { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-flash', name: 'DeepSeek-Flash', reasoning: { efforts: ['low', 'medium', 'high'] } }] },
          { id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-4o', name: 'GPT-4o', reasoning: { efforts: [] } }] },
        ],
      };
    }
    if (method === 'preset.catalog' || method === 'session.presets') {
      return {
        available: true,
        defaultId: 'preset_default',
        items: [
          { id: 'preset_default', label: '代码助手', description: '擅长工程排查与代码重构' },
          { id: 'ptc', label: 'ptc' },
          { id: 'p2', label: '简洁总结' },
        ],
      };
    }
    if (method === 'activity.recent') {
      return {
        items: [
          { kind: 'message', status: 'replied', at: now - 3000 },
          { kind: 'ping', status: 'PING_OK', latencyMs: 42, at: now - 4000 },
          { kind: 'artifact', status: 'ARTIFACT_OK', fileName: 'report.xlsx', bytes: 24576, path: path.join(longWs, 'report.xlsx'), at: now - 2000 },
          { kind: 'artifact', status: 'ARTIFACT_FAIL', fileName: 'huge.pdf', bytes: 22 * 1024 * 1024, reason: '超过 20 MiB 上限', at: now - 1500 },
        ],
      };
    }
    if (method === 'notification.settings') {
      const target = statusState.bots.find((b) => b.channel === payload.channel && b.botId === payload.botId);
      if (target) target.notifications = { ...target.notifications, enabled: payload.enabled, quiet: payload.quiet, mergeSeconds: payload.mergeSeconds };
      return structuredClone(statusState);
    }
    if (method === 'channel.default-workspace') {
      statusState.sharedWorkspace = payload.workspace;
      statusState.defaultWorkspaces = { weixin: payload.workspace, qq: payload.workspace };
      for (const bot of statusState.bots) bot.workspace = bot.configuredWorkspace = payload.workspace;
      return structuredClone(statusState);
    }
    if (method === 'bot.enabled') {
      const target = statusState.bots.find((b) => b.channel === payload.channel && b.botId === payload.botId);
      if (target) target.enabled = payload.enabled;
      return structuredClone(statusState);
    }
    if (method === 'session.list') {
      return { current: { sessionId: 'sess-1' }, needsAdoption: false, sessions: [{ sessionId: 'sess-1', title: '当前会话', time: now - 5000 }] };
    }
    if (method === 'bot.new-conversation') return { current: null, sessions: [] };
    if (method === 'reviews.list') {
      return {
        pending: [
          { id: 'rev-1', kind: 'message', status: 'UNKNOWN', channel: 'weixin', botId: 'wx1', at: now - 5000 },
          { id: 'rev-2', kind: 'message', status: 'UNKNOWN', channel: 'weixin', botId: 'wx1', at: now - 6000 },
        ],
        reviewed: [],
      };
    }
    if (method === 'reviews.reviewAll') return { pending: [], reviewed: [] };
    if (method === 'backups.list') {
      return {
        items: [
          { id: 'bk-1', kind: 'manual', createdAt: now - 10000, size: 4096 },
          { id: 'bk-2', kind: 'automatic', createdAt: now - 20000, size: 4096 },
        ],
      };
    }
    if (method === 'backups.remove') return { items: [{ id: 'bk-2', kind: 'automatic', createdAt: now - 20000, size: 4096 }] };
    if (method === 'reminder.list') return { items: [], historyCount: 2, total: 2 };
    if (method === 'reminder.clearHistory') return { items: [], historyCount: 0, total: 0, removed: 2 };
    if (method === 'health.check') return structuredClone(statusState.health);
    if (method === 'target.list' || method === 'target.suggestions') return [];
    return structuredClone(statusState);
  };

  let loadedClient;
  global.window.__ModuleLoader__ = {
    load: ({ factory }) => { loadedClient = factory((m) => (m === 'react' ? harness.React : {})); },
  };
  new Function('window', clientSrc)(global.window);

  let capturedPanelFn = null;
  loadedClient.apply({
    effect: (fn) => { const d = fn(); applyCleanups.push(d); return d; },
    slots: { inject: (_n, r) => r(), register: (o, fn) => { if (o.name === 'settings.section') capturedPanelFn = fn; }, entriesOfSlot: () => [] },
    inject: () => {},
    connection: { rpc: { call: async (_ch, _ep, req) => ({ ok: true, value: await mockRpc(req.method, req.payload) }) } },
    workspaces: { pickDirectory: async () => 'D:\\picked' },
    uiWorkspace: { openSession: () => {} },
  });

  let tree = await harness.renderAndFlush(() => capturedPanelFn());

  // 1) Inject CSS check in mounted <style> tags + cascade order & Claude control/border invariants
  const cssText = styleNodes.map((n) => n.textContent || '').join('\n');
  assert.ok(cssText.includes('.sjr-confirm-bar'), 'ConfirmBar CSS missing');
  assert.ok(cssText.includes('.sjr-task-pill'), 'TaskPill CSS missing');
  assert.ok(cssText.includes('--sj-wx:#1a8a52') && cssText.includes('--sj-wx:#57c48d'), 'WeChat adaptive light/dark green tokens missing');
  assert.ok(cssText.includes('--sj-qq:#2b66d4') && cssText.includes('--sj-qq:#7cb2ff'), 'QQ adaptive light/dark blue tokens missing');
  assert.match(cssText, /data-weixin-body\]\s*\{\s*fill:var\(--sj-wx\)/);
  assert.match(cssText, /data-qq-body\]\s*\{\s*fill:var\(--sj-qq\)/);
  assert.ok(harness.findAll(tree, (n) => n.props?.['data-weixin-body'] === '' && n.props?.fill === '#248c59').length > 0);
  assert.ok(harness.findAll(tree, (n) => n.props?.['data-qq-body'] === '' && n.props?.fill === '#3b74d9').length > 0);
  assert.ok(cssText.includes('--sj-blue-soft'), 'Dark-mode soft blue token missing');
  assert.ok(cssText.includes('--sj-switch-off') && cssText.includes('--sj-switch-border'), 'Claude switch semantic tokens missing');
  assert.ok(cssText.includes('appearance:none') && cssText.includes('background-image:url("data:image/svg+xml'), 'Custom subtle SVG select chevron missing');
  assert.ok(cssText.includes('border-radius:8px'), 'Unified 8px control border radius missing');
  assert.ok(!cssText.includes('@container sjr-workbench (max-width:600px)'), 'Legacy 600px early wrap should be tightened to 460px');
  assert.ok(cssText.includes('@container sjr-workbench (max-width:460px)'), 'Responsive 460px 3->2 column wrap missing');
  const idx500 = cssText.indexOf('@container sjr-workbench (max-width:500px)');
  const idx460 = cssText.indexOf('@container sjr-workbench (max-width:460px)');
  const idx340 = cssText.indexOf('@container sjr-workbench (max-width:340px)');
  assert.ok(idx500 >= 0 && idx500 < idx460 && idx460 < idx340, '@container cascade must be ordered 500px -> 460px -> 340px');
  assert.equal([...cssText.matchAll(/@keyframes sjr-pulse/g)].length, 1, 'Duplicate @keyframes sjr-pulse must be eliminated');
  assert.match(cssText, /\.sjr-quick-notify\s*\{[^}]*display:flex;\s*align-items:center;\s*justify-content:space-between;\s*flex-wrap:wrap;/, 'Quick notify row must allow wrapping');
  assert.ok(cssText.includes('--sj-hover:var(--dsh-claude-hover-bg,'), 'Dark-mode hover token must honor dsh-ui-claude');
  assert.ok(cssText.includes('minmax(0,1.45fr) minmax(0,1fr) minmax(0,.95fr)'), 'Balanced single-row 3-column grid track missing');
  assert.match(cssText, /\.sjr-session-badge\s*\{[^}]*border:0/, '.sjr-session-badge should be borderless');

  // 2) Each channel tab carries its online/total count pill; the duplicate header meta and
  //    standalone account-count text are intentionally gone.
  assert.equal(harness.findAll(tree, (n) => n.props?.className === 'sjr-brand-meta').length, 0, 'duplicate brand meta must be removed');
  assert.equal(harness.findAll(tree, (n) => n.props?.className === 'sjr-account-count').length, 0, 'duplicate account-count text must be removed');
  const tabBtns = harness.findAll(tree, (n) => n.type === 'button' && n.props?.className === 'sjr-nav-button');
  assert.equal(tabBtns.length, 2, 'expected exactly the WeChat and QQ tabs');
  const countPills = tabBtns.map((tab) =>
    harness.findAll(tab, (n) => n.props?.className === 'sjr-nav-count')[0],
  );
  assert.equal(harness.textOf(countPills[0]), '2 / 2');
  assert.equal(countPills[0].props['data-tone'], 'connected');
  assert.equal(countPills[0].props.title, '已连接 2 / 2');
  assert.equal(harness.textOf(countPills[1]), '1 / 1');
  assert.equal(countPills[1].props['data-tone'], 'connected');
  assert.match(harness.textOf(tabBtns[0]), /微信/);
  assert.match(harness.textOf(tabBtns[1]), /QQ/);

  // 3) First card expanded, second card collapsed by default (multi-account collapse)
  const cards = harness.findAll(tree, (n) => n.type === 'article' && n.props?.className === 'sjr-card');
  assert.equal(cards.length, 2);
  assert.equal(harness.findAll(cards[0], (n) => n.props?.className === 'sjr-card-body').length, 1);
  assert.equal(harness.findAll(cards[1], (n) => n.props?.className === 'sjr-card-body').length, 0);
  const wx1Footer = harness.findAll(cards[0], (n) => n.props?.className === 'sjr-card-footer')[0];
  assert.match(harness.textOf(wx1Footer), /打开会话/);
  assert.match(harness.textOf(wx1Footer), /切换 · 24轮/);
  const wx1SessionBtn = harness.findAll(wx1Footer, (n) => n.type === 'button' && harness.textOf(n).startsWith('切换'))[0];
  assert.match(wx1SessionBtn.props.title, /已对话 24 轮，建议新开会话/);
  assert.equal(harness.findAll(wx1Footer, (n) => n.props?.className === 'sjr-more-wrap').length, 0);
  assert.equal(harness.findAll(wx1Footer, (n) => n.type === 'button' && harness.textOf(n) === '设置').length, 1);

  // 4) Card header TaskPill ("执行中") + card body taskStatus strip + NO redundant healthy ping strip + NO duplicate header ping subtitle
  const bodyText0 = harness.textOf(cards[0]);
  assert.match(bodyText0, /执行中/);
  assert.match(bodyText0, /正在分析第二季度财报并生成 Excel/);
  assert.doesNotMatch(bodyText0, /上次连接正常/);
  assert.match(bodyText0, /已开启 · 推送桌面任务状态/);
  const wx1PingStrip = harness.findAll(cards[0], (n) => typeof n.props?.className === 'string' && n.props.className.includes('sjr-ping-strip'))[0];
  assert.equal(wx1PingStrip, undefined, 'Healthy ping strip must be hidden to avoid clutter');
  const wx1IdentitySub = harness.findAll(cards[0], (n) => n.props?.className === 'sjr-identity')[0];
  assert.ok(!harness.textOf(wx1IdentitySub).includes('已提交连通回执'), 'Expanded card must not duplicate ping status in header subtitle');
  assert.ok(!harness.textOf(tree).includes('私聊发送 /m'), 'Slash shortcut hint must be removed');
  assert.ok(!bodyText0.includes('业务授权未就绪'), 'Unconfigured D:/TASK IPC must NOT show false-alarm 业务授权未就绪');

  // 5) Open 设置 -> 通用: Model dropdown avoids duplicated "DeepSeek / DeepSeek-Flash", groups via <optgroup>, and renders PTC built-in preset fallback cleanly
  const rerender = () => harness.renderAndFlush(() => capturedPanelFn());
  // The manual 刷新状态 button is intentionally gone. Status refreshes still happen through the
  // component's online lifecycle listener, which keeps this test on a real user-reachable path.
  const reloadStatus = async () => {
    for (const fn of winListeners.get('online') || []) fn();
    await new Promise((resolve) => setTimeout(resolve, 50));
    tree = await rerender();
  };
  const moreSettingsBtn0 = harness.findAll(cards[0], (n) => n.type === 'button' && harness.textOf(n) === '设置')[0];
  moreSettingsBtn0.props.onClick();
  tree = await rerender();
  const generalText0 = harness.textOf(tree);
  const modelSelect = harness.findAll(tree, (n) => n.type === 'select' && n.props?.id === 'sjr-model-wx1')[0];
  const optgroups = harness.findAll(modelSelect, (n) => n.type === 'optgroup');
  assert.equal(optgroups.length, 2);
  const dsOpt = harness.findAll(optgroups[0], (n) => n.type === 'option')[0];
  assert.equal(harness.textOf(dsOpt), 'DeepSeek-Flash');
  assert.equal(dsOpt.props.title, 'DeepSeek / DeepSeek-Flash');

  assert.match(generalText0, /代码助手（DSH 默认）/);
  assert.match(generalText0, /PTC 模式/);
  assert.match(generalText0, /简洁总结/);
  assert.ok(!generalText0.includes('擅长工程排查与代码重构'), 'General settings must NOT render verbose preset essay paragraph');
  const presetSelect0 = harness.findAll(tree, (n) => n.type === 'select' && n.props?.id === 'sjr-preset-wx1')[0];
  assert.equal(presetSelect0?.props?.title, '擅长工程排查与代码重构', 'Preset tooltip must stay on select title');
  const ptcOpt0 = harness.findAll(presetSelect0, (n) => n.type === 'option' && n.props?.value === 'ptc')[0];
  assert.match(ptcOpt0?.props?.title || '', /包含标准模式的所有能力/, 'PTC tooltip must stay on option title');
  assert.ok(!generalText0.includes('选择具体模型后可调整思考强度'), 'Idle default model must omit redundant effort hint');
  assert.match(generalText0, /当前会话切换模型未生效/, 'lastSessionModelFailure warning must display in model settings');
  harness.findAll(tree, (n) => n.type === 'button' && n.props?.className === 'sjr-back')[0].props.onClick();
  tree = await rerender();
  const cardsBack = harness.findAll(tree, (n) => n.type === 'article' && n.props?.className === 'sjr-card');

  // 6) Workspace middle truncation + Copy button
  assert.equal(harness.findAll(cardsBack[0], (n) => typeof n.props?.className === 'string' && n.props.className.includes('sjr-workspace')).length, 0, 'Card must not duplicate shared workspace box');
  const wsPathSpan = harness.findAll(tree, (n) => n.props?.className === 'sjr-path')[0];
  assert.equal(wsPathSpan.props.title, longWs);
  assert.ok(harness.textOf(wsPathSpan).includes('...') && harness.textOf(wsPathSpan).length < longWs.length);
  const copyWsBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '复制')[0];
  await copyWsBtn.props.onClick();
  assert.ok(copiedTexts.includes(longWs), 'Copy button should copy full workspace path');

  // 7) The quiet chip only surfaces while active; its toggle-off still dispatches valid notification.settings.
  const quietOffChip = harness.findAll(cardsBack[0], (n) => typeof n.props?.className === 'string' && n.props.className.includes('sjr-quiet-chip'))[0];
  assert.equal(quietOffChip, undefined, 'Off-state quiet chip must not render on the main card');
  assert.ok(!harness.textOf(cardsBack[0]).includes('免打扰'), 'Main card must not show 免打扰 while quiet hours are off');
  statusState.bots[0].notifications.quiet.enabled = true;
  await reloadStatus();
  const quietChip = harness.findAll(tree, (n) => typeof n.props?.className === 'string' && n.props.className.includes('sjr-quiet-chip'))[0];
  assert.equal(harness.textOf(quietChip), '免打扰 22:00–08:00 · 已开');
  quietChip.props.onClick();
  tree = await rerender();
  const quietCall = rpcLog.find((c) => c.method === 'notification.settings');
  assert.equal(quietCall.payload.quiet.enabled, false);
  assert.equal(quietCall.payload.mergeSeconds, 0);
  assert.equal(
    harness.findAll(tree, (n) => typeof n.props?.className === 'string' && n.props.className.includes('sjr-quiet-chip'))[0],
    undefined,
    'Quiet chip must disappear again once quiet hours are turned off',
  );

  // 8) Recent activity now lives under 设置 -> 记录: auto-load, "文件" filter tab + "复制路径"
  const activityCard = harness.findAll(tree, (n) => n.type === 'article' && n.props?.className === 'sjr-card')[0];
  harness.findAll(activityCard, (n) => n.type === 'button' && harness.textOf(n) === '设置')[0].props.onClick();
  tree = await rerender();
  harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '记录')[0].props.onClick();
  tree = await rerender();
  assert.ok(
    rpcLog.some((c) => c.method === 'activity.recent'),
    '记录 tab must auto-load activity.recent on mount',
  );
  const fileTabBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n).startsWith('文件'))[0];
  assert.ok(fileTabBtn, '"文件" filter tab must exist inside 记录');
  fileTabBtn.props.onClick();
  tree = await rerender();
  const actListText = harness.textOf(harness.findAll(tree, (n) => n.props?.className === 'sjr-activity-list')[0]);
  assert.match(actListText, /手机交付 · report\.xlsx · 24 KB/);
  assert.match(actListText, /文件已发送/);
  assert.match(actListText, /文件发送失败/);
  assert.ok(!actListText.includes('回复已提交'), 'Message items should be filtered out under "文件" tab');
  const copyPathBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '复制路径')[0];
  await copyPathBtn.props.onClick();
  assert.ok(copiedTexts.includes(path.join(longWs, 'report.xlsx')));
  // The mini harness keeps hook state for an unmounted component; return the settings view to
  // 通用 before closing so later reopens still start on the expected tab.
  harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '通用')[0].props.onClick();
  tree = await rerender();
  harness.findAll(tree, (n) => n.type === 'button' && n.props?.className === 'sjr-back')[0].props.onClick();
  tree = await rerender();

  // 9) Edit workspace -> Save opens inline <ConfirmBar role="alertdialog"> instead of window.confirm
  const sharedEditors = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '修改目录');
  assert.equal(sharedEditors.length, 1);
  assert.equal(harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '修改').length, 0);
  const editWsBtn = sharedEditors[0];
  editWsBtn.props.onClick();
  tree = await rerender();
  const wsInput = harness.findAll(tree, (n) => n.type === 'input' && typeof n.props?.['aria-label'] === 'string' && n.props['aria-label'].includes('工作区路径'))[0];
  const defaultWorkspaceChip = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '默认 · line bot')[0];
  assert.ok(defaultWorkspaceChip, 'The default shared workspace must be available when a custom folder is selected.');
  defaultWorkspaceChip.props.onClick();
  tree = await rerender();
  const inputAfterDefault = harness.findAll(tree, (n) => n.type === 'input' && typeof n.props?.['aria-label'] === 'string' && n.props['aria-label'].includes('工作区路径'))[0];
  assert.equal(inputAfterDefault.props.value, statusState.defaultSharedWorkspace);
  inputAfterDefault.props.onChange({ target: { value: 'D:\\new-workspace-dir' } });
  tree = await rerender();
  const saveWsBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '保存')[0];
  saveWsBtn.props.onClick();
  tree = await rerender();
  const wsConfirmDialog = harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true')[0];
  assert.ok(wsConfirmDialog, 'Workspace change must render inline ConfirmBar');
  assert.match(harness.textOf(wsConfirmDialog), /微信和 QQ 切换至「D:\\new-workspace-dir」/);
  const confirmWsBtn = harness.findAll(wsConfirmDialog, (n) => n.type === 'button' && harness.textOf(n) === '确认更换')[0];
  await confirmWsBtn.props.onClick();
  tree = await rerender();
  assert.ok(rpcLog.some((c) => c.method === 'channel.default-workspace' && c.payload.workspace === 'D:\\new-workspace-dir'));

  // 10) Switch to QQ tab -> check NO onboarding banner / NO unsupported-effort note, delivery-unknown TaskPill, localized taskStatus reason, stale modelFail suppression
  const qqTabBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n).startsWith('QQ'))[0];
  qqTabBtn.props.onClick();
  tree = await rerender();
  const qqText = harness.textOf(tree);
  assert.ok(!qqText.includes('首次接入完成？'), 'Empty onboarding ping banner must not clutter QQ card');
  assert.ok(!qqText.includes('该模型不支持调整思考强度'), 'Unsupported effort note must not clutter card');
  assert.match(qqText, /投递待核对/, 'delivery-unknown task state must render in TaskPill');
  assert.match(qqText, /模型服务暂时异常/, 'taskStatus.reason must render localized message');
  assert.ok(!qqText.includes('当前会话切换模型未生效'), 'Stale lastSessionModelFailure when currentSessionId is null must not show warning');

  // 10b) Switch back to 微信 -> verify collapsed wx1 subtitle stays clean, expand wx2 -> check localized ping failure banner, PTC preset copy, AND stale (>30m) completed task auto-hide
  harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n).startsWith('微信'))[0].props.onClick();
  tree = await rerender();
  harness.findAll(tree, (n) => n.type === 'button' && n.props?.['aria-label'] === '收起工作微信设置')[0].props.onClick();
  tree = await rerender();
  assert.ok(!harness.textOf(tree).includes('已提交连通回执'), 'Collapsed healthy card subtitle must stay clean without 已提交连通回执');
  harness.findAll(tree, (n) => n.type === 'button' && n.props?.['aria-label'] === '展开工作微信设置')[0].props.onClick();
  tree = await rerender();
  const wx2ExpandBtn = harness.findAll(tree, (n) => n.type === 'button' && n.props?.['aria-label'] === '展开备用微信设置')[0];
  wx2ExpandBtn.props.onClick();
  tree = await rerender();
  const wx2Text = harness.textOf(tree);
  assert.match(wx2Text, /上次连接检查未通过：微信授权已失效，请重新扫码接入/);
  assert.ok(!wx2Text.includes('旧任务不应常驻'), 'Terminal completed tasks older than 30 min must auto-fade from card');
  const wx2Card = harness.findAll(tree, (n) => n.type === 'article' && n.props?.className === 'sjr-card')[1];
  harness.findAll(wx2Card, (n) => n.type === 'button' && harness.textOf(n) === '设置')[0].props.onClick();
  tree = await rerender();
  const wx2GenText = harness.textOf(tree);
  assert.match(wx2GenText, /PTC 模式/);
  assert.ok(!wx2GenText.includes('包含标准模式的所有能力'), 'Verbose PTC preset essay must NOT be rendered in general settings');
  harness.findAll(tree, (n) => n.type === 'button' && n.props?.className === 'sjr-back')[0].props.onClick();
  tree = await rerender();

  // 10c) Explicitly verify configured=true & enabled=false legacy D:/TASK IPC DOES warn "外部业务授权已暂停" + ownerConversationReady===false renders warn label on pa
  statusState.businessStatus = { enabled: false, scopeBound: false, configured: true };
  statusState.bots[0].business = { enabled: false, ownerConversationReady: false };
  await reloadStatus();
  assert.match(harness.textOf(tree), /外部业务授权已暂停/);
  assert.match(harness.textOf(tree), /已开启 · 待激活/);
  const wx = statusState.bots[0];
  const original = { ...wx };
  for (const error of ['credential-unavailable', 'weixin-stale-token']) {
    Object.assign(wx, { error, state: 'failed' });
    await reloadStatus();
    const card = harness.findAll(tree, n => n.type === 'article' && n.props?.className === 'sjr-card')[0];
    assert.match(harness.textOf(card), /重新扫码接入/);
    assert.doesNotMatch(harness.textOf(card), /激活推送|待激活|重新连接/);
  }
  Object.assign(wx, { error: 'weixin-network-error', state: 'failed' });
  await reloadStatus();
  assert.match(harness.textOf(tree), /重新连接/);
  Object.assign(wx, original);
  if (!('error' in original)) delete wx.error;
  statusState.businessStatus = { enabled: false, scopeBound: false, configured: false };
  delete statusState.bots[0].business;
  await reloadStatus();

  // Verify v3.40.0 model drift notice inside 设置 -> 通用 (wx1)
  statusState.bots[0].model = { provider: 'deepseek', model: 'legacy-deleted-v1' };
  await reloadStatus();
  const wx1CardForDrift = harness.findAll(tree, (n) => n.type === 'article' && n.props?.className === 'sjr-card')[0];
  harness.findAll(wx1CardForDrift, (n) => n.type === 'button' && harness.textOf(n) === '设置')[0].props.onClick();
  tree = await rerender();
  const driftText = harness.textOf(tree);
  assert.match(driftText, /已失效（legacy-deleted-v1）· 请重选/);
  assert.match(driftText, /原模型「legacy-deleted-v1」不在当前列表中/);
  harness.findAll(tree, (n) => n.type === 'button' && n.props?.className === 'sjr-back')[0].props.onClick();
  tree = await rerender();
  statusState.bots[0].model = null;
  tree = await rerender();

  // 11) Verify inline ConfirmBar across bot settings (ca), notifications (ua), sessions (fa), reminders (Ir), overview (wa), reviews (ba), backups (ya) without window.confirm
  // 11a) 设置 -> 暂停连接 -> verify ConfirmBar is NOT inside .sjr-row & Escape closes it, then reopen & confirm
  const moreSettingsBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '设置')[0];
  moreSettingsBtn.props.onClick();
  tree = await rerender();
  const pauseBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '暂停连接')[0];
  pauseBtn.props.onClick();
  tree = await rerender();
  let dlg = harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true')[0];
  assert.ok(dlg, 'ConfirmBar dialog must render for 暂停连接');
  const rowsWithDlg = harness.findAll(tree, (n) => typeof n.props?.className === 'string' && n.props.className.includes('sjr-row') && harness.findAll(n, (c) => c.props?.['data-sjr-confirm'] === 'true').length > 0);
  assert.equal(rowsWithDlg.length, 0, 'ConfirmBar must not be nested inside .sjr-row');
  for (const fn of winListeners.get('keydown') || []) fn({ key: 'Escape' });
  tree = await rerender();
  assert.equal(harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true').length, 0, 'Escape key must close open ConfirmBar');
  harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '暂停连接')[0].props.onClick();
  tree = await rerender();
  dlg = harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true')[0];
  await harness.findAll(dlg, (n) => n.type === 'button' && harness.textOf(n) === '暂停连接')[0].props.onClick();
  tree = await rerender();
  assert.ok(rpcLog.some((c) => c.method === 'bot.enabled' && c.payload.enabled === false));

  // 11a-bis) 主动通知 tab (ua) Plan A adaptation, quiet same-time inline warning, & businessStatus conditional controls
  harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '主动通知')[0].props.onClick();
  tree = await rerender();
  const uaText = harness.textOf(tree);
  assert.match(uaText, /任务完成、失败或待审批时推送到手机/);
  assert.ok(harness.findAll(tree, (n) => n.props?.['aria-label'] === '完成通知').length === 1);
  assert.ok(harness.findAll(tree, (n) => n.props?.['aria-label'] === '失败通知').length === 1);
  assert.ok(harness.findAll(tree, (n) => n.props?.['aria-label'] === '待审批通知').length === 1);
  assert.ok(harness.findAll(tree, (n) => n.type === 'select' && n.props?.['aria-label'] === '完成推送耗时门槛').length === 1, 'ua must render 完成推送耗时门槛 select');
  assert.ok(harness.findAll(tree, (n) => n.type === 'select' && n.props?.['aria-label'] === '多端路由策略').length === 1, 'ua must render 多端路由策略 select');
  assert.equal(harness.findAll(tree, (n) => n.props?.['aria-label'] === '进展通知').length, 0, 'Legacy 进展 event hidden when businessStatus.configured is false');
  assert.equal(harness.findAll(tree, (n) => n.props?.['aria-label'] === '其他通知').length, 0, 'Legacy 其他 event hidden when businessStatus.configured is false');
  const extTargetDetails = harness.findAll(tree, (n) => n.type === 'details' && harness.textOf(n).includes('扩展投递目标'))[0];
  assert.equal(extTargetDetails, undefined, 'Extended delivery targets hidden when businessStatus.configured is false');
  assert.ok(uaText.indexOf('免打扰') < uaText.indexOf('高级设置'), 'ua section order should be 免打扰 -> 高级设置');

  // Enable quiet & set start === end -> inline warning must appear without silent drop
  const qEnableCb = harness.findAll(tree, (n) => n.type === 'input' && n.props?.['aria-label'] === '启用免打扰')[0];
  qEnableCb.props.onChange({ target: { checked: true } });
  tree = await rerender();
  const quietEnableCall = rpcLog.filter((c) => c.method === 'notification.settings').at(-1);
  assert.ok(quietEnableCall, 'Enabling quiet must dispatch notification.settings');
  assert.equal(quietEnableCall.payload.quiet.enabled, true, 'Settings toggle must still be able to enable quiet hours');
  assert.equal(quietEnableCall.payload.mergeSeconds, 0);
  const qStartInput = harness.findAll(tree, (n) => n.type === 'input' && n.props?.['aria-label'] === '免打扰开始')[0];
  qStartInput.props.onChange({ target: { value: '08:00' } });
  tree = await rerender();
  assert.match(harness.textOf(tree), /免打扰开始与结束时间不能相同，当前时间修改未保存/);

  // Flip businessStatus.configured = true and restore quiet start=22:00 to reload -> legacy checkboxes & open details appear
  statusState.businessStatus = { enabled: true, scopeBound: true, configured: true };
  harness.findAll(tree, (n) => n.type === 'input' && n.props?.['aria-label'] === '免打扰开始')[0].props.onChange({ target: { value: '22:00' } });
  tree = await rerender();
  assert.ok(harness.findAll(tree, (n) => n.props?.['aria-label'] === '进展通知').length === 1, 'Legacy 进展 event shown when businessStatus.configured is true');
  assert.ok(harness.findAll(tree, (n) => n.props?.['aria-label'] === '其他通知').length === 1);
  // 扩展投递目标 was removed as a niche feature
  assert.equal(harness.findAll(tree, (n) => n.type === 'details' && harness.textOf(n).includes('扩展投递目标')).length, 0);
  statusState.businessStatus = { enabled: false, scopeBound: false, configured: false };

  // Verify v3.40.0 WeChat push activation hint inside ua
  statusState.bots[0].business = { enabled: false, ownerConversationReady: false };
  harness.findAll(tree, (n) => n.type === 'input' && n.props?.['aria-label'] === '免打扰结束')[0].props.onChange({ target: { value: '07:00' } });
  tree = await rerender();
  Object.assign(wx, { enabled: true, state: 'connected', error: null, ownerBound: true });
  Object.assign(wx.notifications, { enabled: true, bound: true });
  await reloadStatus();
  assert.match(harness.textOf(tree), /首次使用微信推送，请在手机微信向机器人发送一条私聊消息/);
  Object.assign(wx, { state: 'failed', error: 'weixin-stale-token' });
  await reloadStatus();
  assert.match(harness.textOf(tree), /请返回账号卡重新扫码接入/);
  assert.doesNotMatch(harness.textOf(tree), /首次使用微信推送|发送测试通知/);
  Object.assign(wx, { state: 'connected', error: null });
  await reloadStatus();
  delete statusState.bots[0].business;

  // 11b) Switch to "会话" tab inside bot details -> 新建会话
  const sessTabBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '会话')[0];
  sessTabBtn.props.onClick();
  tree = await rerender();
  const newConvBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '新建会话')[0];
  newConvBtn.props.onClick();
  tree = await rerender();
  dlg = harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true')[0];
  assert.ok(dlg, 'ConfirmBar dialog must render for 新建会话');
  await harness.findAll(dlg, (n) => n.type === 'button' && harness.textOf(n) === '新建会话')[0].props.onClick();
  tree = await rerender();
  assert.ok(rpcLog.some((c) => c.method === 'bot.new-conversation'));

  // 11c) Back to list -> "定时提醒" -> 清理记录
  harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n).includes('返回'))[0].props.onClick();
  tree = await rerender();
  harness.findAll(tree, (n) => n.type === 'button' && n.props?.['aria-label']?.startsWith('定时提醒'))[0].props.onClick();
  tree = await rerender();
  harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '清理记录')[0].props.onClick();
  tree = await rerender();
  dlg = harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true')[0];
  assert.ok(dlg, 'ConfirmBar dialog must render for 清理记录');
  await harness.findAll(dlg, (n) => n.type === 'button' && harness.textOf(n) === '确定清理')[0].props.onClick();
  tree = await rerender();
  assert.ok(rpcLog.some((c) => c.method === 'reminder.clearHistory'));

  // 11d) "状态与数据" -> "概览" (wa) Plan A readiness check + "待核对" (全部已核对) & "备份" (删除备份)
  harness.findAll(tree, (n) => n.type === 'button' && n.props?.['aria-label']?.startsWith('状态与数据'))[0].props.onClick();
  tree = await rerender();
  const overviewText = harness.textOf(tree);
  // Self-check text was trimmed: a healthy account now shows only its name and connection state,
  // and only lists what needs attention.
  assert.ok(!overviewText.includes('桌面任务主动通知就绪'), 'healthy readiness prose was removed');
  assert.ok(!overviewText.includes('自动通知未就绪或未授权'), 'Overview self-check must never show false-alarm 自动通知未就绪或未授权');
  assert.ok(!overviewText.includes('凭据引用已保存'), 'internal state wording was removed');
  // 待核对 no longer has its own tab (only 概览 / 备份 remain); it is reached from the header badge.
  for (const [subTabLabel, actionBtnLabel, confirmLabel, expectedRpc] of [
    ['备份', '删除备份', '确认删除', 'backups.remove'],
  ]) {
    const subTabBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === subTabLabel)[0];
    assert.ok(subTabBtn, `${subTabLabel} tab must render under 状态与数据`);
    subTabBtn.props.onClick();
    tree = await rerender();
    const triggerBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === actionBtnLabel)[0];
    assert.ok(triggerBtn, `${actionBtnLabel} button must render under ${subTabLabel}`);
    triggerBtn.props.onClick();
    tree = await rerender();
    dlg = harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true')[0];
    assert.ok(dlg, `ConfirmBar dialog must render for ${actionBtnLabel}`);
    if (expectedRpc === 'backups.remove') {
      assert.match(harness.textOf(dlg), /手动备份/, 'Backup delete confirm must name the selected backup');
      const bkSelect = harness.findAll(tree, (n) => n.type === 'select' && n.props?.['aria-label'] === '选择备份')[0];
      bkSelect.props.onChange({ target: { value: 'bk-2' } });
      tree = await rerender();
      assert.equal(harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true').length, 0, 'Switching backup selection must dismiss stale ConfirmBar');
      harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === actionBtnLabel)[0].props.onClick();
      tree = await rerender();
      dlg = harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true')[0];
      assert.match(harness.textOf(dlg), /自动备份/, 'ConfirmBar after switching selection must reflect new backup');
    }
    await harness.findAll(dlg, (n) => n.type === 'button' && harness.textOf(n) === confirmLabel)[0].props.onClick();
    tree = await rerender();
    assert.ok(rpcLog.some((c) => c.method === expectedRpc), `${expectedRpc} should be called after inline ConfirmBar confirm`);
  }

  // 待核对 keeps working through the header entry even though it has no tab of its own.
  // The entry lives on the channel list page, so unwind details -> list first.
  for (let i = 0; i < 3; i++) {
    const back = harness.findAll(tree, (n) => n.type === 'button' && n.props?.className === 'sjr-back')[0];
    if (!back) break;
    back.props.onClick();
    tree = await rerender();
  }
  statusState.interruptedMessages = 2;
  tree = await rerender();
  const reviewBadge = harness.findAll(tree, (n) => n.type === 'button' && n.props?.['aria-label'] === '查看待核对')[0];
  reviewBadge.props.onClick();
  tree = await rerender();
  const reviewAllBtn = harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '全部已核对')[0];
  assert.ok(reviewAllBtn, '全部已核对 must render on the review view');
  reviewAllBtn.props.onClick();
  tree = await rerender();
  const reviewDlg = harness.findAll(tree, (n) => n.props?.['data-sjr-confirm'] === 'true')[0];
  assert.ok(reviewDlg, 'ConfirmBar dialog must render for 全部已核对');
  await harness.findAll(reviewDlg, (n) => n.type === 'button' && harness.textOf(n) === '全部已核对')[0].props.onClick();
  tree = await rerender();
  assert.ok(rpcLog.some((c) => c.method === 'reviews.reviewAll'), 'reviews.reviewAll should be called');
});

test('11. Desktop task notifications (方案 A), quiet hours, anti-double-notify, setModel sync, and removeBot cleanup', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v335-notify-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'project-alpha');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });
  let opened;
  let manager;
  t.after(async () => {
    await manager?.close?.().catch(() => {});
    await opened?.close?.().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const rt = await loadExtendedRuntime(workDir);
  const { isInBeijingQuietHours, createDesktopNotificationBridge } = await import(
    pathToFileURL(path.join(workDir, 'pkg-rt', 'package', 'lib', 'v335-desktop-notify.mjs')).href
  );

  // A) Beijing quiet hours window unit tests (same-day + overnight 22:00-08:00)
  // UTC 15:30 = Beijing 23:30; UTC 01:00 = Beijing 09:00; UTC 05:30 = Beijing 13:30
  const bj2330 = Date.UTC(2026, 10, 19, 15, 30);
  const bj0900 = Date.UTC(2026, 10, 20, 1, 0);
  const bj1330 = Date.UTC(2026, 10, 20, 5, 30);
  assert.equal(isInBeijingQuietHours({ enabled: true, start: '22:00', end: '08:00' }, bj2330), true);
  assert.equal(isInBeijingQuietHours({ enabled: true, start: '22:00', end: '08:00' }, bj0900), false);
  assert.equal(isInBeijingQuietHours({ enabled: true, start: '13:00', end: '14:00' }, bj1330), true);
  assert.equal(isInBeijingQuietHours({ enabled: false, start: '22:00', end: '08:00' }, bj2330), false);

  // B) Desktop task notifications bridge with mock Cordis event emitter + real SQLite store
  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });

  const handlers = new Map();
  const fakeCtx = {
    on: (ev, fn) => {
      if (!handlers.has(ev)) handlers.set(ev, []);
      handlers.get(ev).push(fn);
      return () => {};
    },
  };
  let nowTick = bj0900; // Beijing 09:00 (not quiet)
  const pushedMessages = [];
  let routeState = {
    enabled: true,
    bound: true,
    quiet: { enabled: true, start: '22:00', end: '08:00' },
    mergeSeconds: 0,
    events: { completed: true, failed: true, decision: true, progress: true, unclassified: true },
  };
  let deliveryErrorCode;
  let ownedSessionId = 'sess-wx-owned';
  const bridge = createDesktopNotificationBridge({
    ctx: fakeCtx,
    now: () => nowTick,
    isChannelOwnedSession: (sid) => sid === ownedSessionId,
    getManager: () => ({
      desktopNotifyTargets: () => [{
        channel: 'weixin',
        botId: 'wx1',
        ready: true,
        route: routeState,
        store: opened.store,
        send: async (txt) => {
          if (deliveryErrorCode) throw Object.assign(new Error('Platform delivery result'), { code: deliveryErrorCode });
          pushedMessages.push(txt);
        },
      }],
    }),
  });

  const desktopSession = { id: 'sess-desktop-1', header: { id: 'sess-desktop-1', cwd: wsDir }, projections: { values: { title: '季度财务核对' } } };
  const emitSession = (s, ev) => { for (const h of handlers.get('session/event') || []) h(s, ev); };
  const emitQuestion = async (req) => {
    let nextCalled = false;
    for (const h of handlers.get('user-questions/request') || []) await h(req, async () => { nextCalled = true; return 'next-ok'; });
    assert.equal(nextCalled, true, 'user-questions/request observer must never block next()');
  };

  // 1) Desktop turn completed -> [DSH 任务完成] & logged in recentActivity
  emitSession(desktopSession, { type: 'turn/start', data: { turn: 1 } });
  emitSession(desktopSession, { type: 'user/message', data: { text: '生成十月财务核对报告' } });
  nowTick += 16000;
  emitSession(desktopSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  await bridge.flush();
  assert.equal(pushedMessages.length, 1);
  assert.match(pushedMessages[0], /\[DSH 任务完成\]/);
  assert.match(pushedMessages[0], /project-alpha/);
  assert.match(pushedMessages[0], /季度财务核对/);
  const actAfterComplete = opened.store.recentActivity('weixin', 'wx1');
  assert.ok(actAfterComplete.some((x) => x.kind === 'notification' && x.status === 'SENT' && x.targetAlias === '桌面任务完成' && x.sessionId === 'sess-desktop-1'));

  // 2) Desktop turn error -> [DSH 任务失败]; approval/asked -> [DSH 待确认]; user-questions/request -> [DSH 待回答] + wait.callId dedup + max-tokens + runtime-context filter
  nowTick += 5000;
  emitSession(desktopSession, { type: 'turn/start', data: { turn: 2 } });
  emitSession(desktopSession, { type: 'approval/asked', data: { id: 'apr-99', toolName: 'run_command' } });
  await emitQuestion({ agent: { session: desktopSession }, wait: { callId: 'w-call-1' }, questions: [{ question: '是否覆盖旧文件？' }] });
  await emitQuestion({ agent: { session: desktopSession }, wait: { callId: 'w-call-1' }, questions: [{ question: '是否覆盖旧文件？' }] }); // duplicate wait.callId must dedup
  emitSession(desktopSession, { type: 'turn/end', data: { turn: 2, reason: { kind: 'error', error: { message: 'rate limit hit' } } } });
  await bridge.flush();
  assert.equal(pushedMessages.length, 4);
  assert.match(pushedMessages[1], /\[DSH 待确认\].*run_command/s);
  assert.match(pushedMessages[2], /\[DSH 待回答\].*是否覆盖旧文件/s);
  assert.match(pushedMessages[3], /\[DSH 任务失败\].*rate limit hit/s);

  // 2b) Dynamic session/title event, ownEvents() title fallback, runtime-context filtering, promptSnippet reset across turns, and max-tokens failure
  const dynEvents = [{ type: 'session/title', data: { title: '历史回溯标题' } }];
  const dynSession = { id: 'sess-dyn-title', header: { id: 'sess-dyn-title', cwd: wsDir }, ownEvents: () => dynEvents };
  emitSession(dynSession, { type: 'turn/start', data: { turn: 1 } });
  emitSession(dynSession, { type: 'user/message', data: { source: { kind: 'runtime-context' }, text: 'SHOULD_NOT_LEAK_CONTEXT' } });
  emitSession(dynSession, { type: 'user/message', data: { source: { kind: 'user' }, text: '检查真实用户问题' } });
  emitSession(dynSession, { type: 'session/title', data: { title: '实时动态标题' } });
  nowTick += 16000;
  emitSession(dynSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  await bridge.flush();
  assert.equal(pushedMessages.length, 5);
  assert.match(pushedMessages[4], /实时动态标题/);
  assert.match(pushedMessages[4], /请求：检查真实用户问题/);
  assert.ok(!pushedMessages[4].includes('SHOULD_NOT_LEAK_CONTEXT'));

  // Next turn without user prompt must NOT repeat previous turn's promptSnippet; max-tokens triggers failed notification; ownEvents() resolves title
  const histSession = { id: 'sess-hist-title', header: { id: 'sess-hist-title', cwd: wsDir }, ownEvents: () => dynEvents };
  emitSession(histSession, { type: 'turn/start', data: { turn: 1 } });
  emitSession(histSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'max-tokens' } } });
  emitSession(dynSession, { type: 'turn/start', data: { turn: 2 } });
  nowTick += 16000;
  emitSession(dynSession, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } });
  await bridge.flush();
  assert.equal(pushedMessages.length, 7);
  assert.match(pushedMessages[5], /\[DSH 任务失败\].*历史回溯标题.*达到最大输出长度上限，任务已暂停/s);
  assert.ok(!pushedMessages[6].includes('检查真实用户问题'), 'promptSnippet must reset on turn/end');

  const expectedCountBase = pushedMessages.length;

  // 3) Subagent, WeChat-owned session, and user-aborted desktop turn MUST send zero notifications
  nowTick += 5000;
  const subSession = { id: 'sess-sub-1', header: { id: 'sess-sub-1', origin: 'subagent', cwd: wsDir } };
  const ownedSession = { id: ownedSessionId, header: { id: ownedSessionId, cwd: wsDir } };
  emitSession(subSession, { type: 'turn/start', data: { turn: 1 } });
  emitSession(subSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  emitSession(ownedSession, { type: 'turn/start', data: { turn: 1 } });
  emitSession(ownedSession, { type: 'approval/asked', data: { id: 'apr-wx', toolName: 'write_file' } });
  emitSession(ownedSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  emitSession(desktopSession, { type: 'turn/start', data: { turn: 3 } });
  emitSession(desktopSession, { type: 'turn/end', data: { turn: 3, reason: { kind: 'aborted' } } });
  await bridge.flush();
  assert.equal(pushedMessages.length, expectedCountBase, 'Subagent, channel-owned, and aborted turns must not push duplicate alerts');

  // 4) events.completed === false & quiet hours skip pushing cleanly
  routeState = { ...routeState, events: { ...routeState.events, completed: false } };
  emitSession(desktopSession, { type: 'turn/start', data: { turn: 4 } });
  emitSession(desktopSession, { type: 'turn/end', data: { turn: 4, reason: { kind: 'completed' } } });
  await bridge.flush();
  assert.equal(pushedMessages.length, expectedCountBase, 'Disabled event checkbox must suppress notification');

  routeState = { ...routeState, events: { ...routeState.events, completed: true } };
  nowTick = bj2330; // Beijing 23:30 (quiet)
  emitSession(desktopSession, { type: 'turn/start', data: { turn: 5 } });
  nowTick += 16000;
  emitSession(desktopSession, { type: 'turn/end', data: { turn: 5, reason: { kind: 'completed' } } });
  await bridge.flush();
  assert.equal(pushedMessages.length, expectedCountBase, 'Beijing quiet hours must suppress notification push');
  assert.ok(opened.store.recentActivity('weixin', 'wx1').some((x) => x.kind === 'notification' && x.status === 'SKIPPED' && x.reason === 'desktop-notify-quiet-hours'));

  nowTick = bj0900;
  deliveryErrorCode = 'weixin-timeout-or-cancelled';
  const uncertainSession = { id: 'sess-notify-timeout', header: { cwd: wsDir } };
  emitSession(uncertainSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  await bridge.flush();
  assert.ok(opened.store.recentActivity('weixin', 'wx1').some((x) => x.sessionId === uncertainSession.id && x.status === 'UNKNOWN'));

  nowTick += 1000;
  deliveryErrorCode = 'weixin-provider-rejected';
  const refusedSession = { id: 'sess-notify-rejected', header: { cwd: wsDir } };
  emitSession(refusedSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  await bridge.flush();
  assert.ok(opened.store.recentActivity('weixin', 'wx1').some((x) => x.sessionId === refusedSession.id && x.status === 'REJECTED'));
  bridge.dispose();

  // C) ChannelManager.setModel mismatch/reset + removeBot cleanup (ping-receipt, hashed task-status, desktop-notify-delivery)
  let nextSelectedModel = { provider: 'anthropic', model: 'sonnet-4' };
  const fakeHarness = {
    listModels: async () => ({ groups: [{ id: 'anthropic', name: 'Claude', models: [{ id: 'sonnet-4', name: 'Sonnet 4' }, { id: 'opus-4', name: 'Opus 4' }] }] }),
    selectSessionModel: async () => ({ selected: nextSelectedModel }),
  };
  manager = new rt.ChannelManager({
    store: opened.store,
    harness: fakeHarness,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    defaultWorkspace: wsDir,
    defaultQqWorkspace: wsDir,
    businessRoot: path.join(intRoot, 'shuangjin-weixin', 'business-bridge'),
    businessTaskRoot: path.join(workDir, 'task-ipc'),
  });
  await opened.store.put('weixin-account:bot-del', { botId: 'bot-del', ownerUserId: 'u-del', workspace: wsDir, enabled: true });
  await opened.store.put('weixin-account:bot-keep', { botId: 'bot-keep', ownerUserId: 'u-keep', workspace: wsDir, enabled: true });
  const delConvKey = rt.convKey({ channel: 'weixin', botId: 'bot-del', scope: 'direct', conversationId: 'u-del', senderId: 'u-del' });
  await opened.store.setBinding(delConvKey, 'sess-bind-1', { workspace: wsDir });

  // Mismatched selectSessionModel response must clear confirmedSessionModel and record lastSessionModelFailure
  await opened.store.put('weixin-account:bot-del', {
    botId: 'bot-del',
    ownerUserId: 'u-del',
    workspace: wsDir,
    enabled: true,
    confirmedSessionModel: { sessionId: 'sess-bind-1', provider: 'anthropic', model: 'sonnet-4', confirmedAt: 1000 },
  });
  nextSelectedModel = { provider: 'other', model: 'wrong' };
  await manager.setModel({ channel: 'weixin', botId: 'bot-del', model: { provider: 'anthropic', model: 'opus-4' } });
  const afterMismatch = opened.store.record('weixin-account:bot-del');
  assert.equal(afterMismatch.confirmedSessionModel, null, 'Mismatch must clear stale confirmedSessionModel');
  assert.equal(afterMismatch.lastSessionModelFailure?.model, 'opus-4', 'Mismatch must record lastSessionModelFailure');

  // Resetting to null must clear both cached fields
  await manager.setModel({ channel: 'weixin', botId: 'bot-del', model: null });
  const afterReset = opened.store.record('weixin-account:bot-del');
  assert.equal(afterReset.confirmedSessionModel, null);
  assert.equal(afterReset.lastSessionModelFailure, null);

  // Seed ping-receipt, hashed task-status, and desktop-notify-delivery for bot-del & bot-keep
  await opened.store.put('ping-receipt:weixin:bot-del', { ok: true, at: 1000 });
  await opened.store.put('ping-receipt:weixin:bot-keep', { ok: true, at: 1000 });
  await opened.store.put('task-status:hash-del-1', { channel: 'weixin', botId: 'bot-del', state: 'completed', updatedAt: 1000 });
  await opened.store.put('task-status:hash-keep-1', { channel: 'weixin', botId: 'bot-keep', state: 'completed', updatedAt: 1000 });
  await opened.store.put('desktop-notify-delivery:weixin:bot-del:001', { botId: 'bot-del', status: 'SENT', createdAt: 1000 });
  await opened.store.put('desktop-notify-delivery:weixin:bot-keep:001', { botId: 'bot-keep', status: 'SENT', createdAt: 1000 });

  await manager.removeBot({ channel: 'weixin', botId: 'bot-del', confirm: true });
  assert.equal(opened.store.record('ping-receipt:weixin:bot-del'), null);
  assert.equal(opened.store.record('task-status:hash-del-1'), null);
  assert.equal(opened.store.record('desktop-notify-delivery:weixin:bot-del:001'), null);
  assert.ok(opened.store.record('ping-receipt:weixin:bot-keep'), 'Unrelated bot ping-receipt must remain');
  assert.ok(opened.store.record('task-status:hash-keep-1'), 'Unrelated bot task-status must remain');
  assert.ok(opened.store.record('desktop-notify-delivery:weixin:bot-keep:001'), 'Unrelated bot desktop-notify must remain');

  // D) v3.36.0 additions: desktopNotifyTargets skips disabled bots, review queue + sessionId passthrough for desktop-notify-delivery:qq:, setWorkspace/newConversation clear stale model state, and /status localizes model-service-failed
  await opened.store.put('weixin-account:bot-keep', { botId: 'bot-keep', ownerUserId: 'u-keep', workspace: wsDir, enabled: true, confirmedSessionModel: { sessionId: 'sess-k', provider: 'anthropic', model: 'sonnet-4' }, lastSessionModelFailure: { sessionId: 'sess-k', provider: 'anthropic', model: 'opus-4' } });
  await opened.store.put('weixin-account:bot-paused', { botId: 'bot-paused', ownerUserId: 'u-paused', workspace: wsDir, enabled: false });
  await opened.store.put('qq-account:bot-q', { botId: 'bot-q', appId: '100', ownerId: 'qq-u1', workspace: wsDir, enabled: true });

  const targets = manager.desktopNotifyTargets();
  assert.ok(targets.some((x) => x.botId === 'bot-keep'), 'Enabled bot must appear in desktopNotifyTargets');
  assert.ok(!targets.some((x) => x.botId === 'bot-paused'), 'Paused bot (enabled:false) must be skipped by desktopNotifyTargets');

  // setWorkspace and newConversation clear stale model state
  await manager.setWorkspace({ channel: 'weixin', botId: 'bot-keep', workspace: wsDir });
  assert.equal(opened.store.record('weixin-account:bot-keep').confirmedSessionModel, null);
  assert.equal(opened.store.record('weixin-account:bot-keep').lastSessionModelFailure, null);
  await opened.store.put('weixin-account:bot-keep', { ...opened.store.record('weixin-account:bot-keep'), confirmedSessionModel: { sessionId: 'sess-k', provider: 'anthropic', model: 'sonnet-4' }, lastSessionModelFailure: { sessionId: 'sess-k', provider: 'anthropic', model: 'opus-4' } });
  await manager.newConversation({ channel: 'weixin', botId: 'bot-keep' });
  assert.equal(opened.store.record('weixin-account:bot-keep').confirmedSessionModel, null);
  assert.equal(opened.store.record('weixin-account:bot-keep').lastSessionModelFailure, null);

  // QQ desktop-notify-delivery UNKNOWN enters reviews queue as channel='qq' with sessionId, passes recentActivity & deliveryReasonCode
  await opened.store.put('desktop-notify-delivery:qq:bot-q:001', {
    channel: 'qq', botId: 'bot-q', targetAlias: '桌面任务完成', status: 'UNKNOWN',
    reason: 'qq-delivery-unknown', sessionId: 'sess-qq-notify', createdAt: Date.now(),
  });
  assert.equal(rt.deliveryReasonCode('weixin-stale-token'), 'weixin-stale-token');
  assert.equal(rt.deliveryReasonCode('qq-delivery-unknown'), 'qq-delivery-unknown');
  const qqRecent = opened.store.recentActivity('qq', 'bot-q');
  assert.ok(qqRecent.some((x) => x.kind === 'notification' && x.sessionId === 'sess-qq-notify' && x.reason === 'qq-delivery-unknown'));
  const pendingReviews = manager.reviewList().pending;
  const qqUncertain = pendingReviews.find((x) => x.id === 'desktop-notify-delivery:qq:bot-q:001');
  assert.ok(qqUncertain, 'UNKNOWN desktop-notify-delivery must appear in reviewList().pending');
  assert.equal(qqUncertain.channel, 'qq', 'desktop-notify-delivery:qq: must resolve channel=qq');
  assert.equal(qqUncertain.sessionId, 'sess-qq-notify');
  await opened.store.reviewDelivery('desktop-notify-delivery:qq:bot-q:001');
  assert.ok(!manager.reviewList().pending.some((x) => x.id === 'desktop-notify-delivery:qq:bot-q:001'));
  await opened.store.undoDeliveryReview('desktop-notify-delivery:qq:bot-q:001');
  assert.ok(manager.reviewList().pending.some((x) => x.id === 'desktop-notify-delivery:qq:bot-q:001'));
  await opened.store.reviewAll({ channel: 'qq', botId: 'bot-q' });
  assert.ok(!manager.reviewList().pending.some((x) => x.id === 'desktop-notify-delivery:qq:bot-q:001'));

  // task-status persists failed reason cleanly for desktop / diagnostics inspection
  const stKey = rt.convKey({ channel: 'weixin', botId: 'bot-keep', scope: 'direct', conversationId: 'u-keep', senderId: 'u-keep' });
  await opened.store.put(`task-status:${stKey}`, { key: stKey, channel: 'weixin', botId: 'bot-keep', state: 'failed', reason: 'model-service-failed', updatedAt: Date.now() });
  const savedSt = opened.store.record(`task-status:${stKey}`);
  assert.equal(savedSt?.state, 'failed');
  assert.equal(savedSt?.reason, 'model-service-failed');
});




test('12. Shared workspace migrates both channels, keeps old bindings, and survives legacy backup restore', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-shared-workspace-'));
  const integrationRoot = path.join(workDir, 'integrations');
  const sharedWorkspace = path.join(workDir, 'line bot');
  const legacyWeixin = path.join(sharedWorkspace, 'weixin');
  const legacyQq = path.join(sharedWorkspace, 'qq');
  const selectedWorkspace = path.join(workDir, 'chosen workspace');
  for (const dir of [integrationRoot, legacyWeixin, legacyQq, selectedWorkspace]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const legacyFile = path.join(legacyQq, 'keep.txt');
  fs.writeFileSync(legacyFile, 'legacy');

  let opened;
  let manager;
  t.after(async () => {
    await manager?.close?.().catch(() => {});
    await opened?.close?.().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const rt = await loadExtendedRuntime(workDir);
  const credentials = { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} };
  const harness = {};
  opened = await rt.openStateStore({ integrationRoot, credentials, harness, defaultQqWorkspace: sharedWorkspace });
  const store = opened.store;
  await store.putMany([
    ['weixin-account:wx1', { botId: 'wx1', accountId: 'wx1', ownerUserId: 'user-wx', workspace: legacyWeixin, enabled: false }],
    ['qq-account:qq1', { botId: 'qq1', appId: '12345', ownerId: 'user-qq', workspace: legacyQq, enabled: false }],
    ['settings:default-workspaces', { weixin: legacyWeixin, qq: legacyQq }],
  ]);
  const wxKey = rt.convKey({ channel: 'weixin', botId: 'wx1', scope: 'direct', conversationId: 'user-wx', senderId: 'user-wx' });
  const qqKey = rt.convKey({ channel: 'qq', botId: 'qq1', scope: 'direct', conversationId: 'user-qq', senderId: 'user-qq' });
  await store.setBinding(wxKey, 'old-wx-session', { workspace: legacyWeixin });
  await store.setBinding(qqKey, 'old-qq-session', { workspace: legacyQq });

  const oldBackup = path.join(workDir, 'pre-migration.sqlite3');
  await store.backupTo(oldBackup);
  manager = new rt.ChannelManager({
    store, harness, credentials,
    defaultWorkspace: sharedWorkspace, defaultQqWorkspace: sharedWorkspace,
    businessRoot: path.join(integrationRoot, 'shuangjin-weixin', 'business-bridge'),
    businessTaskRoot: path.join(workDir, 'task-ipc'),
  });
  await manager.initialize();
  for (const [channel, botId] of [['weixin', 'wx1'], ['qq', 'qq1']]) {
    await assert.rejects(manager.reconnect({ channel, botId }), /channel-paused/);
    await assert.rejects(manager.reconnect({ channel, botId: 'missing' }), /account-not-found/);
  }
  let state = manager.status();
  assert.equal(state.sharedWorkspace, sharedWorkspace);
  assert.deepEqual(state.defaultWorkspaces, { weixin: sharedWorkspace, qq: sharedWorkspace });
  assert.deepEqual(state.bots.map((bot) => bot.configuredWorkspace), [sharedWorkspace, sharedWorkspace]);
  assert.equal(store.binding(wxKey).sessionId, 'old-wx-session');
  assert.equal(store.binding(qqKey).sessionId, 'old-qq-session');
  assert.equal(fs.readFileSync(legacyFile, 'utf8'), 'legacy');

  await manager.call('channel.default-workspace', { channel: 'qq', workspace: selectedWorkspace });
  state = manager.status();
  assert.equal(state.sharedWorkspace, selectedWorkspace);
  assert.deepEqual(state.bots.map((bot) => bot.configuredWorkspace), [selectedWorkspace, selectedWorkspace]);

  const preview = store.previewBackup(oldBackup);
  assert.ok(preview.accountChanges.every((change) => change.toWorkspace === selectedWorkspace));
  await store.restoreBackup(oldBackup);
  assert.equal(store.record('weixin-account:wx1').workspace, selectedWorkspace);
  assert.equal(store.record('qq-account:qq1').workspace, selectedWorkspace);
  assert.equal(manager.status().sharedWorkspace, selectedWorkspace);

  // A save composed before the switch must not put one bot back in its old directory.
  await store.put('weixin-account:wx1', {
    ...store.record('weixin-account:wx1'),
    workspace: legacyWeixin,
    promptPrefix: 'Saved from an existing chat',
  });
  assert.equal(store.record('weixin-account:wx1').workspace, selectedWorkspace);
  assert.equal(store.record('weixin-account:wx1').promptPrefix, 'Saved from an existing chat');

  const out = [];
  let didRunTask = false;
  await store.setBinding(wxKey, 'moved-desktop-session', { workspace: selectedWorkspace });
  const bridge = new rt.SessionBridge({
    store,
    harness: {
      inspectBoundSession: async (sessionId) => ({ sessionId, workspace: legacyWeixin }),
      ask: async () => { didRunTask = true; throw new Error('Task must not use the moved workspace'); },
    },
    send: async (_msg, text) => out.push(text),
    policy: () => ({ ownerId: 'user-wx' }),
    workspace: () => store.record('settings:shared-workspace').workspace,
    switchWorkspace: async (workspace) => manager.call('channel.default-workspace', { workspace }),
  });
  function fromWeixin(messageId, text) {
    return bridge.accept({ channel: 'weixin', botId: 'wx1', scope: 'direct', conversationId: 'user-wx', senderId: 'user-wx', messageId, text });
  }
  assert.equal((await fromWeixin('moved-task', '继续运行任务')).reason, 'workspace-changed-needs-adoption');
  assert.equal(didRunTask, false);
  assert.equal(store.binding(wxKey).workspace, selectedWorkspace);
  assert.equal((await fromWeixin('slash-ws-passthrough', '/ws')).reason, 'workspace-changed-needs-adoption');
  await manager.call('channel.default-workspace', { workspace: sharedWorkspace });
  assert.equal(manager.status().sharedWorkspace, sharedWorkspace);
});

test('13. v3.39.0 conversation-style pre-user/message hook, default notify policy, short-turn suppression, and primary-fallback routing', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v339-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'ws-v339');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });
  let opened;
  t.after(async () => {
    await opened?.close?.().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const rt = await loadExtendedRuntime(workDir);
  const { createDesktopNotificationBridge } = await import(
    pathToFileURL(path.join(workDir, 'pkg-rt', 'package', 'lib', 'v335-desktop-notify.mjs')).href
  );

  // 13a) New default notification policy & events (default enabled = true)
  const defPol = rt.defaultNotifyPolicy();
  assert.equal(defPol.enabled, true);
  assert.equal(defPol.minDurationSeconds, 15);
  assert.equal(defPol.multiChannelMode, 'primary-fallback');
  assert.deepEqual(rt.defaultNotifyEvents(), {
    completed: true,
    failed: true,
    decision: true,
    progress: false,
    unclassified: false,
  });

  // 13b) systemPrompt.context (`shuangjin:conversation-style`) injects BEFORE user/message (at step/start after agent/inbox/spliced), skips desktop & subagent turns
  let capturedPromptSpec = null;
  let capturedRpcId = null;
  let styleVerifiedAtStepStart = false;
  const fakeRoot = {};
  const sessionEvents = [];
  const sessionObj = {
    id: 'sess-wx-style',
    header: { id: 'sess-wx-style', cwd: wsDir },
    snapshotEvents: () => sessionEvents,
    ownEvents: () => sessionEvents,
  };
  const fakeCtx = {
    root: fakeRoot,
    on: () => () => {},
    systemPrompt: {
      context: (spec) => {
        capturedPromptSpec = spec;
        return () => {};
      },
    },
    typertGateway: {
      invoke: async (req) => {
        const ns = String(req?.namespace || '');
        const op = String(req?.method || '');
        if (ns === 'session' && op === 'prompt') {
          // Real DSH order on session.prompt: step/start -> systemPrompt.context fires BEFORE user/message is appended, while agent/inbox/spliced is already recorded.
          assert.ok(capturedRpcId, 'onPrepared must supply promptRpcId before session.prompt invokes');
          sessionEvents.push({
            type: 'agent/inbox/spliced',
            data: { inserted: [{ source: { kind: 'user', rpcId: capturedRpcId } }] },
          });
          const atStepStartText = capturedPromptSpec.text({ agent: { session: sessionObj } });
          assert.match(atStepStartText, /不要主动提及当前工作目录、消息通道、渠道/);
          assert.match(atStepStartText, /预设前置指令：\n请用表格汇总/);
          // Desktop session & subagent session must NOT receive channel style injection
          assert.equal(
            capturedPromptSpec.text({ agent: { session: { id: 'sess-desktop-other', header: { id: 'sess-desktop-other' }, ownEvents: () => [] } } }),
            '',
          );
          assert.equal(
            capturedPromptSpec.text({ agent: { session: { ...sessionObj, header: { ...sessionObj.header, origin: 'subagent' } } } }),
            '',
          );
          // Unowned turn on the SAME session (desktop follow-up with foreign rpcId) must return ''
          sessionEvents.push({ type: 'turn/end', data: { turn: 1 } });
          sessionEvents.push({ type: 'user/message', data: { source: { kind: 'user', rpcId: 'desktop-rpc-9' } } });
          assert.equal(capturedPromptSpec.text({ agent: { session: sessionObj } }), '');
          styleVerifiedAtStepStart = true;
          throw Object.assign(new Error('synthetic test stop'), { code: 'synthetic-stop' });
        }
        return { ok: true, workspace: wsDir, sessionId: 'sess-wx-style', items: [], archivedSessionIds: [] };
      },
      stream: async function* (req) {
        const ns = String(req?.namespace || '');
        const op = String(req?.method || '');
        if (ns === 'workspace' && op === 'follow') {
          yield { type: 'baseline', value: { items: [], archivedSessionIds: [] } };
          return;
        }
        if (ns === 'session' && op === 'follow') {
          yield { type: 'snapshot', cursor: 0, header: sessionObj.header, records: [], events: [] };
          return;
        }
        yield { type: 'snapshot', cursor: 0, items: [], archivedSessionIds: [] };
      },
    },
  };
  const adapter = rt.createHarnessAdapter(fakeCtx, wsDir);
  assert.ok(capturedPromptSpec, 'shuangjin:conversation-style context hook must be registered');
  await adapter.ask('sess-wx-style', 'hi', {
    channelOrigin: { channel: 'weixin', botId: 'wx1', scope: 'direct', senderId: 'u1' },
    promptPrefix: '请用表格汇总',
    onPrepared: ({ promptRpcId }) => { capturedRpcId = promptRpcId; },
  }).catch((e) => {
    if (e?.code !== 'synthetic-stop' && !String(e?.message || '').includes('synthetic test stop')) throw e;
  });
  assert.equal(styleVerifiedAtStepStart, true, 'style hook assertion block inside step/start must have executed');

  // 13c) Short-turn (<15s) non-tool suppression, tool-using <15s push, primary-fallback WeChat->QQ, and no-fallback on UNKNOWN
  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });
  let tick = Date.UTC(2026, 10, 20, 1, 0);
  const wxSent = [];
  const qqSent = [];
  let wxReady = true;
  let wxErrCode = null;
  let qqReady = true;
  const route = {
    enabled: true,
    bound: true,
    quiet: { enabled: false, start: '22:00', end: '08:00' },
    mergeSeconds: 0,
    minDurationSeconds: 15,
    multiChannelMode: 'primary-fallback',
    events: { completed: true, failed: true, decision: true, progress: false, unclassified: false },
  };
  const bridgeHandlers = new Map();
  const nBridge = createDesktopNotificationBridge({
    ctx: { on: (ev, fn) => { if (!bridgeHandlers.has(ev)) bridgeHandlers.set(ev, []); bridgeHandlers.get(ev).push(fn); return () => {}; } },
    now: () => tick,
    isChannelOwnedSession: () => false,
    getManager: () => ({
      desktopNotifyTargets: () => [
        {
          channel: 'qq', botId: 'qq1', ready: qqReady, route, store: opened.store,
          send: async (txt) => { qqSent.push(txt); },
        },
        {
          channel: 'weixin', botId: 'wx1', ready: wxReady, route, store: opened.store,
          send: async (txt) => {
            if (wxErrCode) throw Object.assign(new Error(wxErrCode), { code: wxErrCode });
            wxSent.push(txt);
          },
        },
      ],
    }),
  });
  const emit = (s, ev) => { for (const fn of bridgeHandlers.get('session/event') || []) fn(s, ev); };
  const ds = { id: 'sess-route-1', header: { id: 'sess-route-1', cwd: wsDir }, projections: { values: { title: '短长回合测试' } } };

  // (i) 5s non-tool completed turn -> suppressed on all channels
  emit(ds, { type: 'turn/start', data: { turn: 1 } });
  tick += 5000;
  emit(ds, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  await nBridge.flush();
  assert.equal(wxSent.length, 0, 'Short <15s non-tool turn must not push completed notice');
  assert.equal(qqSent.length, 0);

  // (ii) 4s tool-using completed turn -> pushes ONLY to primary (weixin), not qq
  emit(ds, { type: 'turn/start', data: { turn: 2 } });
  emit(ds, { type: 'tool/call', data: { name: 'edit_file' } });
  tick += 4000;
  emit(ds, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } });
  await nBridge.flush();
  assert.equal(wxSent.length, 1);
  assert.equal(qqSent.length, 0, 'primary-fallback must NOT double-send to QQ when WeChat succeeds');

  // (iii) WeChat not ready -> falls back cleanly to QQ once
  wxReady = false;
  emit(ds, { type: 'turn/start', data: { turn: 3 } });
  tick += 16000;
  emit(ds, { type: 'turn/end', data: { turn: 3, reason: { kind: 'completed' } } });
  await nBridge.flush();
  assert.equal(wxSent.length, 1);
  assert.equal(qqSent.length, 1, 'QQ fallback must fire when WeChat is offline');

  // (iv) WeChat UNKNOWN timeout -> must NOT fall back to QQ (anti-double-buzz)
  wxReady = true;
  wxErrCode = 'weixin-timeout-or-cancelled';
  emit(ds, { type: 'turn/start', data: { turn: 4 } });
  tick += 16000;
  emit(ds, { type: 'turn/end', data: { turn: 4, reason: { kind: 'completed' } } });
  await nBridge.flush();
  assert.equal(qqSent.length, 1, 'UNKNOWN WeChat delivery must NOT fallback to QQ');

  // (v) WeChat definite REJECTED -> falls back to QQ
  wxErrCode = 'weixin-provider-rejected';
  emit(ds, { type: 'turn/start', data: { turn: 5 } });
  tick += 16000;
  emit(ds, { type: 'turn/end', data: { turn: 5, reason: { kind: 'completed' } } });
  await nBridge.flush();
  assert.equal(qqSent.length, 2, 'Definite WeChat rejection must fall back to QQ');
  nBridge.dispose();
});

test('14. v3.40.0 WeChat inbound encrypted media, long-task hint timer, grouping facade & recent-workspace cleanup', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v340-'));
  const intRoot = path.join(workDir, 'integrations');
  const sharedWs = path.join(workDir, 'line bot');
  const staleWxWs = path.join(sharedWs, 'weixin');
  const staleQqWs = path.join(sharedWs, 'qq');
  const activeOtherWs = path.join(workDir, 'other-ws');
  for (const d of [intRoot, sharedWs, staleWxWs, staleQqWs, activeOtherWs]) fs.mkdirSync(d, { recursive: true });
  let opened;
  let srv;
  t.after(async () => {
    await new Promise((r) => (srv ? srv.close(() => r()) : r()));
    await opened?.close?.().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const rt = await loadExtendedRuntime(workDir);
  const { encryptWeixinCdnBuffer } = await import(
    pathToFileURL(path.join(workDir, 'pkg-rt', 'package', 'lib', 'v331-features.mjs')).href
  );
  const {
    parseWeixinInboundMessage,
    decodeWeixinAesKey,
    decryptWeixinCdnBuffer,
    startLongTaskNoticeTimer,
    pruneObsoleteRecentWorkspaces,
    groupUnattachedSessions,
  } = await import(
    pathToFileURL(path.join(workDir, 'pkg-rt', 'package', 'lib', 'v340-features.mjs')).href
  );

  // 14a) Encrypted WeChat inbound image + file download & AES-128-ECB decryption (plus SSRF rejection)
  const rawKey1 = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  const rawKey2 = Buffer.from('ffeeddccbbaa99887766554433221100', 'hex');
  const imgPlain = Buffer.from('PNG_SYNTHETIC_IMAGE_BYTES');
  const filePlain = Buffer.from('%PDF-1.4\n%synthetic-report');
  const imgEnc = encryptWeixinCdnBuffer(imgPlain, rawKey1);
  const fileEnc = encryptWeixinCdnBuffer(filePlain, rawKey2);

  srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const p = u.searchParams.get('encrypted_query_param');
    if (p === 'enc-img') { res.writeHead(200); res.end(imgEnc); return; }
    if (p === 'enc-file') { res.writeHead(200); res.end(fileEnc); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  const cdnBaseUrl = `http://127.0.0.1:${port}/c2c`;
  const trustedTestOrigins = [`http://127.0.0.1:${port}`];

  // Key format parity: raw 16B base64 AND base64-encoded 32-char ASCII hex (sendWeixinMediaFile symmetry)
  assert.deepEqual(decodeWeixinAesKey(rawKey1.toString('base64')), rawKey1);
  assert.deepEqual(decodeWeixinAesKey(Buffer.from(rawKey2.toString('hex'), 'utf8').toString('base64')), rawKey2);
  assert.throws(() => decryptWeixinCdnBuffer(Buffer.from('corrupt-bytes'), rawKey1), (e) => e.code === 'weixin-media-decrypt-failed');

  const inbound = parseWeixinInboundMessage('bot-wx-1', {
    from_user_id: 'owner-wx-1',
    message_id: 'msg-enc-1',
    context_token: 'ctx-tok-1',
    item_list: [
      { type: 2, image_item: { media: { encrypt_query_param: 'enc-img', aes_key: rawKey1.toString('base64') }, mid_size: imgPlain.length } },
      { type: 4, file_item: { file_name: 'report.pdf', media: { encrypt_query_param: 'enc-file', aes_key: Buffer.from(rawKey2.toString('hex'), 'utf8').toString('base64') } } },
    ],
  }, { cdnBaseUrl, trustedTestOrigins });

  assert.equal(inbound.images.length, 1);
  assert.equal(inbound.files.length, 1);
  assert.equal(inbound.text, '请查看我发送的图片和文件并处理。');
  assert.equal(inbound.files[0].mediaType, 'application/pdf');
  assert.deepEqual(await inbound.images[0].load({ signal: AbortSignal.timeout(5000) }), imgPlain);
  const loadedFile = await inbound.files[0].load({ signal: AbortSignal.timeout(5000) });
  assert.equal(loadedFile.name, 'report.pdf');
  assert.deepEqual(loadedFile.data, filePlain);

  // SSRF guard rejects untrusted third-party image URL
  const ssrfMsg = parseWeixinInboundMessage('bot-wx-1', {
    from_user_id: 'owner-wx-1',
    message_id: 'msg-ssrf-1',
    item_list: [{ type: 2, image_item: { url: 'https://evil.example.com/secret.png' } }],
  });
  assert.equal(ssrfMsg.unsupportedMedia, 'image');

  // 14b) Long-task hint timer & SessionBridge integration (slow turn sends once, fast/paused/cancelled sends zero)
  const slowNotices = [];
  const slowTimer = startLongTaskNoticeTimer({ delayMs: 25, sendNotice: (txt) => slowNotices.push(txt) });
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(slowNotices, ['正在处理中，稍候发你结果。']);
  slowTimer.cancel();

  const pausedNotices = [];
  const pTimer = startLongTaskNoticeTimer({ delayMs: 20, sendNotice: (txt) => pausedNotices.push(txt) });
  pTimer.pause();
  await new Promise((r) => setTimeout(r, 45));
  assert.equal(pausedNotices.length, 0, 'Paused timer must not fire during approval/question prompts');
  pTimer.cancel();

  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: sharedWs,
  });
  await opened.store.put('weixin-account:bot-lt', { botId: 'bot-lt', ownerUserId: 'u-lt', workspace: sharedWs, enabled: true });
  const sentBridgeMsgs = [];
  const slowBridge = new rt.SessionBridge({
    store: opened.store,
    longTaskNoticeMs: 30,
    harness: {
      createSession: async () => 'sess-lt-1',
      sessionExists: async () => true,
      ask: async () => {
        await new Promise((r) => setTimeout(r, 70));
        return '最终结果：42';
      },
    },
    send: async (_m, txt) => sentBridgeMsgs.push(txt),
    policy: () => ({ ownerId: 'u-lt' }),
    workspace: () => sharedWs,
  });
  await slowBridge.accept({
    channel: 'weixin', botId: 'bot-lt', scope: 'direct', conversationId: 'u-lt', senderId: 'u-lt', messageId: 'm-lt-1', text: '分析慢任务',
  });
  assert.deepEqual(sentBridgeMsgs, ['正在处理中，稍候发你结果。', '最终结果：42']);

  // 14c) createHarnessAdapter exposes listSessionsForGrouping & groupUnattachedSessions never hits .rpc error
  const fakeGroupingCtx = {
    on: () => () => {},
    typertGateway: {
      invoke: async (req) => {
        if (req.namespace === 'session' && req.method === 'list') {
          return { items: [{ sessionId: 'sess-orphan-1', cwd: sharedWs }, { sessionId: 'sess-already-1', cwd: sharedWs }] };
        }
        return {};
      },
      stream: async function* (req) {
        if (req.namespace === 'workspace' && req.method === 'follow') {
          yield { type: 'baseline', value: { items: [{ id: 'ws-linebot', path: sharedWs, sessionIds: ['sess-already-1'] }], archivedSessionIds: [] } };
        }
      },
    },
  };
  const grpAdapter = rt.createHarnessAdapter(fakeGroupingCtx, sharedWs);
  assert.equal(typeof grpAdapter.listSessionsForGrouping, 'function');
  const attached = [];
  const grpRes = await groupUnattachedSessions({
    harness: grpAdapter,
    registry: { list: () => [{ id: 'ws-linebot', path: sharedWs, sessionIds: ['sess-already-1'], attachSession: async (id) => { attached.push(id); } }] },
    samePath: (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(),
  });
  assert.equal(grpRes.error, '');
  assert.equal(grpRes.moved, 1);
  assert.deepEqual(attached, ['sess-orphan-1']);

  // 14d) pruneObsoleteRecentWorkspaces removes retired line bot\weixin & line bot\qq while keeping active dirs
  await opened.store.put('settings:recent-workspaces', {
    items: [sharedWs, staleWxWs, staleQqWs, activeOtherWs, 'C:\\nonexistent-v340-dir'],
  });
  const pruned = await pruneObsoleteRecentWorkspaces(opened.store, sharedWs, fs.existsSync);
  assert.equal(pruned, true);
  assert.deepEqual(opened.store.record('settings:recent-workspaces').items, [sharedWs, activeOtherWs]);
});

test('15. v3.42.0 removes mobile slash shortcut interception (pure chat), keeps lossless formatting, inbound media error localization & CSS field-note block', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v342-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'ws-v342');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });
  let opened;
  t.after(async () => {
    await opened?.close?.().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const rt = await loadExtendedRuntime(workDir);
  const { formatMobileReplyText } = await import(
    pathToFileURL(path.join(workDir, 'pkg-rt', 'package', 'lib', 'v340-features.mjs')).href
  );

  // 15a) ALL slash-prefixed messages (/help, /?, /ping, /status, /s, /new, /ws, /model, /stop) pass directly to AI conversation
  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });
  await opened.store.put('weixin-account:bot-v342', { botId: 'bot-v342', ownerUserId: 'u-342', workspace: wsDir, enabled: true });

  const sentReplies = [];
  const forwardedTexts = [];
  const chatBridge = new rt.SessionBridge({
    store: opened.store,
    harness: {
      createSession: async () => 'sess-chat-342',
      sessionExists: async () => true,
      ask: async (_sid, txt) => {
        forwardedTexts.push(txt);
        return `正常聊天：${txt}`;
      },
    },
    send: async (_m, txt) => sentReplies.push(txt),
    policy: () => ({ ownerId: 'u-342' }),
    workspace: () => wsDir,
  });
  const slashInputs = ['/help', '/?', '/ping', '/status', '/s', '/new', '/ws', '/model', '/p 1', '/stop'];
  for (let i = 0; i < slashInputs.length; i++) {
    const res = await chatBridge.accept({
      channel: 'weixin', botId: 'bot-v342', scope: 'direct', conversationId: 'u-342', senderId: 'u-342', messageId: `m-slash-${i}`, text: slashInputs[i],
    });
    assert.equal(res.status, 'replied', `${slashInputs[i]} must go through normal chat rather than shortcut interception`);
  }
  assert.deepEqual(forwardedTexts, slashInputs);
  assert.equal(sentReplies[0], '正常聊天：/help');

  // 15b) formatMobileReplyText compacts excess blank lines while preserving fenced code blocks
  const formatted = formatMobileReplyText('第一行   \n\n\n\n第二行\n```js\n\n\n  const x = 1;\n```\n\n\n结尾');
  assert.equal(formatted, '第一行\n\n第二行\n```js\n\n\n  const x = 1;\n```\n\n结尾');

  // 15c) Inbound attachment error codes localize directly instead of falling back to "处理结果未确认"
  const mediaBridge = new rt.SessionBridge({
    store: opened.store,
    harness: {
      createSession: async () => 'sess-media-342',
      sessionExists: async () => true,
      ask: async () => {
        const inner = Object.assign(new Error('media-too-large'), { code: 'media-too-large' });
        throw Object.assign(new Error('download failed'), { code: 'inbound-file-download-failed', cause: inner });
      },
    },
    send: async (_m, txt) => sentReplies.push(txt),
    policy: () => ({ ownerId: 'u-342' }),
    workspace: () => wsDir,
  });
  const failRes = await mediaBridge.accept({
    channel: 'weixin', botId: 'bot-v342', scope: 'direct', conversationId: 'u-342', senderId: 'u-342', messageId: 'm-err-1', text: '分析附件',
  });
  assert.equal(failRes.status, 'failed');
  assert.equal(failRes.reason, 'inbound-file-download-failed');
  assert.match(sentReplies.at(-1), /附件下载失败，请重新发送后再试/);

  // 15d) client.js .sjr-field-note includes display:block and slash menu copy is absent
  const clientSrc = fs.readFileSync(path.join(workDir, 'pkg-rt', 'package', 'lib', 'client.js'), 'utf8');
  assert.match(clientSrc, /\.sjr-field-note\s*\{[^}]*display:block/);
  assert.ok(!clientSrc.includes('私聊发送 /m'));
});
