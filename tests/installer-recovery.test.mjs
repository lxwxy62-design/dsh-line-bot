import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const sourceDir = path.dirname(import.meta.dirname);
const assemblyPath = [
  path.join(sourceDir, 'installer', 'AssemblyInfo.cs'),
  path.join(sourceDir, 'AssemblyInfo.cs'),
].find((p) => existsSync(p)) ?? path.join(sourceDir, 'AssemblyInfo.cs');
const assembly = readFileSync(assemblyPath, 'utf8');
const version = process.env.DSH_LINEBOT_TEST_VERSION
  ?? /AssemblyVersion\("(\d+\.\d+\.\d+)\.\d+"\)/.exec(assembly)?.[1];
assert.ok(version, 'Installer version is required.');
const packageName = '@shuangjin/dsh-weixin';
const setup = process.env.DSH_LINEBOT_SETUP_EXE
  ?? [
    path.join(process.env.DSH_LINEBOT_DIST_DIR || '', 'DSH-Line-Bot-' + version + '-Setup.exe'),
    path.join(sourceDir, 'build', 'DSH-Line-Bot-' + version + '-Setup.exe'),
    path.join(sourceDir, 'DSH-Line-Bot-' + version + '-Setup.exe'),
  ].find((p) => p && existsSync(p))
  ?? path.join(sourceDir, 'DSH-Line-Bot-' + version + '-Setup.exe');
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const writeJson = (p, data) => writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf8');
const packageFile = (v) => 'shuangjin-dsh-weixin-' + v + '-standalone.tgz';
const spec = (p) => 'file:' + p.replaceAll('\\', '/');

// GNU tar (the `tar` on PATH inside Git Bash) parses a Windows drive path such
// as C:\Users\... as a remote `host:path` and aborts with "Cannot connect to C:".
// Windows ships bsdtar at System32\tar.exe, which handles native paths, so
// prefer it explicitly instead of relying on PATH order.
const TAR = (() => {
  if (process.platform !== 'win32') return 'tar';
  const systemTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  return existsSync(systemTar) ? systemTar : 'tar';
})();

function tarSync(flags, archive, extra = []) {
  return execFileSync(TAR, [flags, archive, ...extra]);
}

function makeSandbox(t) {
  const temp = path.resolve(os.tmpdir());
  const root = mkdtempSync(path.join(temp, 'lb-jr-'));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(root)), temp);
    assert.match(path.basename(root), /^lb-jr-/);
    rmSync(root, { recursive: true, force: true });
  });
  const home = path.join(root, 'home');
  const appData = path.join(root, 'app-data');
  const profile = path.join(home, '.dsh', 'profiles', 'desktop', 'package.json');
  const plugin = path.join(path.dirname(profile), 'node_modules', '@shuangjin', 'dsh-weixin');
  const store = path.join(appData, 'DSH-Line-Bot');
  const packages = path.join(store, 'packages');
  const args = ['--home', home, '--appdata', appData];
  mkdirSync(path.dirname(plugin), { recursive: true });
  mkdirSync(packages, { recursive: true });

  const suppliedPrior = process.env.DSH_LINEBOT_PREV_TGZ;
  if (suppliedPrior) {
    const unpack = path.join(root, 'prior-unpack');
    mkdirSync(unpack);
    tarSync('-xzf', suppliedPrior, ['-C', unpack]);
    renameSync(path.join(unpack, 'package'), plugin);
  } else {
    mkdirSync(plugin);
    writeJson(path.join(plugin, 'package.json'), { name: packageName, version: '0.0.1-test' });
  }
  const prior = readJson(path.join(plugin, 'package.json')).version;
  assert.notEqual(prior, version);
  const priorFile = path.join(packages, packageFile(prior));
  if (suppliedPrior) copyFileSync(suppliedPrior, priorFile);
  else tarSync('-czf', priorFile, ['-C', plugin, 'package.json']);
  writeJson(profile, {
    dependencies: { [packageName]: spec(priorFile), other: '^1.0.0' },
    dsh: { profile: { bundles: [packageName, 'other'] } },
  });
  return {
    root, args, plugin, profile, prior, priorFile,
    // profile 的依赖现在指向 .dsh/packages 下的持久副本，而不是 AppData 里的安装包目录。
    currentFile: path.join(home, '.dsh', 'packages', packageFile(version)),
    journal: path.join(store, 'transaction.json'),
    latest: path.join(store, 'backups', 'latest', 'rollback-meta.json'),
  };
}

function run(env, mode = '--quiet', ok = true) {
  const resultFile = path.join(env.root, 'cli-result.json');
  const result = spawnSync(setup, [mode, ...env.args, '--result', resultFile], { windowsHide: true, timeout: 30_000 });
  assert.equal(result.error, undefined, result.error?.message);
  const report = readJson(resultFile);
  assert.equal(result.status, ok ? 0 : 1, report.message);
  assert.equal(report.ok, ok);
  return report.message;
}

function assertLive(env, expectedVersion, expectedPackage) {
  assert.equal(readJson(path.join(env.plugin, 'package.json')).version, expectedVersion);
  const profile = readJson(env.profile);
  assert.equal(profile.dependencies[packageName], spec(expectedPackage));
  assert.equal(existsSync(expectedPackage), true);
  assert.equal(profile.dependencies.other, '^1.0.0');
  assert.deepEqual(profile.dsh.profile.bundles, [packageName, 'other']);
}

async function interruptAt(env, point, check, mode = '--quiet') {
  const marker = path.join(env.root, 'pause-' + point + '.json');
  const child = spawn(setup, [mode, ...env.args, '--result', marker, '--test-pause-at', point], { windowsHide: true });
  const exited = new Promise((resolve, reject) => {
    child.once('exit', resolve);
    child.once('error', reject);
  });
  // Attach a handler immediately so a spawn error is not an unhandled rejection.
  exited.catch(() => {});
  try {
    let reached = false;
    const deadline = Date.now() + 15_000;
    while (!reached && child.exitCode === null && Date.now() < deadline) {
      if (existsSync(marker)) {
        try { reached = readJson(marker).message === point; }
        catch (error) { if (!(error instanceof SyntaxError)) throw error; }
      }
      if (!reached) await delay(20);
    }
    const report = existsSync(marker) ? readJson(marker).message : 'no result';
    assert.equal(reached, true, 'Installer did not pause at ' + point + ': ' + report);
    assert.equal(existsSync(env.journal), true);
    check();
    assert.equal(child.kill('SIGKILL'), true);
  } finally {
    if (child.exitCode === null && !child.killed) child.kill('SIGKILL');
    await exited;
  }
}

for (const point of ['after-old-directory', 'after-new-directory', 'after-profile', 'after-commit']) {
  test('installer reconciles actual process termination at ' + point, { timeout: 45_000 }, async (t) => {
    const env = makeSandbox(t);
    await interruptAt(env, point, () => {
      const journal = readJson(env.journal);
      if (point === 'after-old-directory') assert.equal(existsSync(env.plugin), false);
      else assert.equal(readJson(path.join(env.plugin, 'package.json')).version, version);
      const profileDep = readJson(env.profile).dependencies[packageName];
      assert.equal(profileDep, spec(point === 'after-profile' || point === 'after-commit' ? env.currentFile : env.priorFile));
      assert.equal(journal.state, point === 'after-commit' ? 'committed' : 'applying');
      assert.match(run(env, '--recover', false), /安装锁/);
    });
    assert.match(run(env, '--recover'), /已(?:恢复|完成)/);
    if (point === 'after-commit') {
      assertLive(env, version, env.currentFile);
      assert.equal(readJson(env.latest).prevDep, spec(env.priorFile));
      // Repair a missing extracted directory without replacing the true prior-version snapshot.
      renameSync(env.plugin, env.plugin + '-intentionally-missing');
      run(env);
      assertLive(env, version, env.currentFile);
      assert.equal(readJson(env.latest).prevDep, spec(env.priorFile));
      run(env, '--rollback');
    }
    assertLive(env, env.prior, env.priorFile);
    if (point !== 'after-commit') assert.equal(existsSync(env.currentFile), false);
    assert.equal(existsSync(env.journal), false);
    assert.match(run(env, '--recover'), /没有需要恢复/);
  });
}

test('installer resumes an interrupted explicit rollback', { timeout: 45_000 }, async (t) => {
  const env = makeSandbox(t);
  run(env);
  const profile = readJson(env.profile);
  profile.dependencies.addedAfterInstall = '1.2.3';
  writeJson(env.profile, profile);
  await interruptAt(env, 'after-old-directory', () => {
    assert.equal(readJson(env.journal).action, 'rollback');
    assert.equal(existsSync(env.plugin), false);
    assert.equal(readJson(env.profile).dependencies[packageName], spec(env.currentFile));
  }, '--rollback');
  assert.match(run(env, '--recover'), /继续并完成/);
  assertLive(env, env.prior, env.priorFile);
  assert.equal(readJson(env.profile).dependencies.addedAfterInstall, '1.2.3');
  assert.equal(existsSync(env.journal), false);
});

test('installer refuses to act on an invalid recovery journal', (t) => {
  const env = makeSandbox(t);
  writeJson(env.journal, {
    schemaVersion: 1, id: '..\\elsewhere', action: 'install', state: 'applying',
    profile: env.profile, packageFile: packageFile(version), keepLatest: false,
  });
  assert.match(run(env, '--recover', false), /恢复记录无效/);
  assertLive(env, env.prior, env.priorFile);
  assert.equal(existsSync(env.journal), true);
});

for (const point of ['after-old-directory', 'after-profile', 'after-commit']) {
  test('interrupted uninstall recovers at ' + point, { timeout: 45_000 }, async (t) => {
    const env = makeSandbox(t);
    run(env);
    const committed = point === 'after-commit';
    const originalProfile = readFileSync(env.profile);
    let aside;
    await interruptAt(env, point, () => {
      const journal = readJson(env.journal);
      assert.equal(journal.action, 'uninstall');
      assert.equal(journal.state, committed ? 'committed' : 'applying');
      aside = path.join(path.dirname(env.plugin), '.dsh-weixin-old-' + journal.id);
      assert.equal(existsSync(aside), true);
      assert.equal(existsSync(env.plugin), false);
      assert.equal(readJson(env.profile).dependencies[packageName], point === 'after-old-directory' ? spec(env.currentFile) : undefined);
    }, '--uninstall');
    if (point !== 'after-old-directory') {
      const profile = readJson(env.profile);
      profile.dependencies.addedAfterExit = '1.2.3';
      writeJson(env.profile, profile);
    }
    assert.match(run(env, '--recover'), committed ? /已完成/ : /已恢复/);
    assert.equal(existsSync(env.journal), false);
    assert.equal(existsSync(aside), false);
    assert.equal(existsSync(env.plugin), !committed);
    assert.equal(existsSync(env.currentFile), !committed);
    assert.equal(existsSync(env.priorFile), !committed);
    assert.equal(existsSync(env.latest), !committed);
    const restored = readJson(env.profile);
    if (point === 'after-old-directory') assert.deepEqual(readFileSync(env.profile), originalProfile);
    else assert.equal(restored.dependencies.addedAfterExit, '1.2.3');
    assert.equal(restored.dependencies.other, '^1.0.0');
    assert.equal(restored.dependencies[packageName], committed ? undefined : spec(env.currentFile));
    assert.equal(restored.dsh.profile.bundles.includes(packageName), !committed);
    if (!committed) assert.equal(readJson(path.join(env.plugin, 'package.json')).version, version);
    assert.match(run(env, '--recover'), /没有需要恢复/);
  });
}

test('explicit rollback restores the previous durable TGZ bytes after same-version reinstall', (t) => {
  const env = makeSandbox(t);
  run(env);
  // A cross-version backup would take precedence over the same-version snapshot.
  renameSync(path.dirname(env.latest), path.join(env.root, 'earlier-backup'));
  const digest = () => createHash('sha256').update(readFileSync(env.currentFile)).digest('hex');
  const installed = digest();
  const previous = readFileSync(env.currentFile);
  previous[4] ^= 1; // Change gzip MTIME without invalidating the archive.
  writeFileSync(env.currentFile, previous);
  const old = digest();
  assert.notEqual(old, installed);
  run(env);
  assert.equal(digest(), installed);
  assert.equal(readJson(env.latest).prevPackageSha256, old);
  run(env, '--rollback');
  assertLive(env, version, env.currentFile);
  assert.equal(digest(), old);
  assert.equal(existsSync(env.journal), false);
});

for (const [file, key] of [
  ['dsh-weixin/lib/index.js', 'pluginIndexSha256'],
  ['dsh-weixin/lib/client.js', 'pluginClientSha256'],
  ['dsh-weixin/lib/helper.mjs', 'pluginTreeSha256'],
  ['prev-package.tgz', 'prevPackageSha256'],
]) {
  test('rollback refuses tampered or missing ' + file + ' before writing a journal', (t) => {
    const env = makeSandbox(t);
    mkdirSync(path.join(env.plugin, 'lib'), { recursive: true });
    writeFileSync(path.join(env.plugin, 'lib', 'index.js'), 'export function apply() {}');
    writeFileSync(path.join(env.plugin, 'lib', 'client.js'), 'export default {}');
    writeFileSync(path.join(env.plugin, 'lib', 'helper.mjs'), 'export const value = 1');
    run(env);
    assert.match(readJson(env.latest)[key], /^[a-f0-9]{64}$/);
    const backup = path.join(path.dirname(env.latest), file);
    writeFileSync(backup, 'tampered');
    assert.match(run(env, '--rollback', false), /SHA-256/);
    assert.equal(existsSync(env.journal), false);
    rmSync(backup);
    assert.match(run(env, '--rollback', false), /SHA-256/);
    assert.equal(existsSync(env.journal), false);
    assertLive(env, version, env.currentFile);
  });
}

test('rollback rejects a backup for a different profile', (t) => {
  const env = makeSandbox(t);
  run(env);
  writeJson(env.latest, { ...readJson(env.latest), profile: path.join(env.root, 'foreign', 'package.json') });
  assert.match(run(env, '--rollback', false), /另一个 DSH 配置/);
  assert.equal(existsSync(env.journal), false);
  assertLive(env, version, env.currentFile);
});

test('missing legacy rollback archive does not leave a journal blocking future installations', (t) => {
  const env = makeSandbox(t);
  run(env);
  const legacy = readJson(env.latest);
  delete legacy.prevPackageSha256;
  delete legacy.profile;
  writeJson(env.latest, legacy);
  const archive = readFileSync(env.priorFile);
  rmSync(env.priorFile);
  rmSync(path.join(path.dirname(env.latest), 'prev-package.tgz'));

  assert.match(run(env, '--rollback', false), /上一版本 TGZ 和备份副本均不可用/);
  assert.equal(existsSync(env.journal), false);
  assertLive(env, version, env.currentFile);

  run(env);
  assertLive(env, version, env.currentFile);
  writeFileSync(env.priorFile, archive);
  run(env, '--rollback');
  assertLive(env, env.prior, env.priorFile);
});
