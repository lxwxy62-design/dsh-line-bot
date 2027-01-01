import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');
const DIST_DIR = process.env.DSH_LINEBOT_DIST_DIR || SRC_ROOT;
const PKG_VERSION = JSON.parse(fs.readFileSync(path.join(SRC_ROOT, 'package.json'), 'utf8')).version;
const SETUP_NAME = `DSH-Line-Bot-${PKG_VERSION}-Setup.exe`;
const TGZ_NAME = `shuangjin-dsh-weixin-${PKG_VERSION}-standalone.tgz`;
const SETUP_EXE = [
  path.join(DIST_DIR, SETUP_NAME),
  path.join(SRC_ROOT, 'build', SETUP_NAME),
  path.join(SRC_ROOT, SETUP_NAME),
].find((candidate) => fs.existsSync(candidate)) ?? path.join(SRC_ROOT, SETUP_NAME);

function makeSandbox(prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const home = path.join(root, 'home');
  const appdata = path.join(root, 'appdata');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(appdata, { recursive: true });
  return { root, home, appdata };
}

function runInstaller({ home, appdata, args = [], env = {} }) {
  const resultPath = path.join(appdata, `result-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  const cli = ['--quiet', '--result', resultPath, ...args];
  if (home) cli.push('--home', home);
  if (appdata) cli.push('--appdata', appdata);
  const child = spawnSync(SETUP_EXE, cli, {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 180000,
    env: { ...process.env, DSH_HOME: '', ...env },
  });
  let result = null;
  if (fs.existsSync(resultPath)) {
    result = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
    fs.rmSync(resultPath, { force: true });
  }
  return { status: child.status, stdout: child.stdout, stderr: child.stderr, result };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function pluginDir(home) {
  return path.join(home, '.dsh', 'profiles', 'desktop', 'node_modules', '@shuangjin', 'dsh-weixin');
}

test('install 后 profile 的 file: 依赖指向 .dsh/packages 下的持久副本', () => {
  const box = makeSandbox('lbt-hard-durable-');
  try {
    const run = runInstaller(box);
    assert.equal(run.status, 0, run.result?.message || run.stderr);
    assert.equal(run.result.ok, true);

    const profile = readJson(path.join(box.home, '.dsh', 'profiles', 'desktop', 'package.json'));
    const spec = profile.dependencies['@shuangjin/dsh-weixin'];
    const durable = path.join(box.home, '.dsh', 'packages', TGZ_NAME).replace(/\\/g, '/');
    assert.equal(spec, `file:${durable}`);
    assert.ok(fs.existsSync(path.join(box.home, '.dsh', 'packages', TGZ_NAME)), 'durable tgz should exist');
    assert.ok(fs.existsSync(path.join(box.appdata, 'DSH-Line-Bot', 'packages', TGZ_NAME)), 'appdata tgz kept');
  } finally {
    fs.rmSync(box.root, { recursive: true, force: true });
  }
});

test('DSH_HOME 在未传 --home 时生效，传 --home 时被忽略', () => {
  const first = makeSandbox('lbt-hard-dshhome-');
  const second = makeSandbox('lbt-hard-precedence-');
  try {
    const dshHome = path.join(first.root, 'custom-dsh');
    const run = runInstaller({ home: null, appdata: first.appdata, env: { DSH_HOME: dshHome } });
    assert.equal(run.status, 0, run.result?.message || run.stderr);
    assert.ok(fs.existsSync(path.join(dshHome, 'profiles', 'desktop', 'node_modules', '@shuangjin', 'dsh-weixin', 'package.json')));

    const run2 = runInstaller({ home: second.home, appdata: second.appdata, env: { DSH_HOME: dshHome } });
    assert.equal(run2.status, 0, run2.result?.message || run2.stderr);
    assert.ok(fs.existsSync(path.join(second.home, '.dsh', 'profiles', 'desktop', 'node_modules', '@shuangjin', 'dsh-weixin', 'package.json')));
    const profile = readJson(path.join(second.home, '.dsh', 'profiles', 'desktop', 'package.json'));
    assert.match(profile.dependencies['@shuangjin/dsh-weixin'], /^file:.*lbt-hard-precedence/i);
  } finally {
    fs.rmSync(first.root, { recursive: true, force: true });
    fs.rmSync(second.root, { recursive: true, force: true });
  }
});

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

test('两个自定义 DSH_HOME 与默认配置共用 AppData 时安装、回滚和卸载彼此隔离', (t) => {
  const box = makeSandbox('lbt-profiles-');
  t.after(() => fs.rmSync(box.root, { recursive: true, force: true }));
  const base = path.join(box.appdata, 'DSH-Line-Bot');
  function fixture(name) {
    const root = name ? path.join(box.root, name) : path.join(box.home, '.dsh');
    const profile = path.join(root, 'profiles', 'desktop', 'package.json');
    const store = name ? path.join(base, 'profiles', sha256(profile.toLowerCase()).slice(0, 16)) : base;
    const plugin = path.join(path.dirname(profile), 'node_modules', '@shuangjin', 'dsh-weixin');
    const marker = path.join(plugin, 'marker');
    fs.mkdirSync(plugin, { recursive: true });
    fs.writeFileSync(marker, name || 'default');
    fs.writeFileSync(profile, JSON.stringify({ dependencies: { unrelated: '1.0.0' } }));
    const run = (...args) => {
      const result = runInstaller({ home: name ? null : box.home, appdata: box.appdata, args, env: { DSH_HOME: root } });
      assert.equal(result.status, 0, result.result?.message || result.stderr);
    };
    run();
    const meta = path.join(store, 'backups', 'latest', 'rollback-meta.json');
    assert.equal(readJson(meta).profile, profile);
    const files = [profile, meta, path.join(plugin, 'lib', 'index.js'), path.join(store, 'packages', TGZ_NAME),
      path.join(root, 'packages', TGZ_NAME), path.join(store, 'installer.lock')];
    const hashes = () => files.map((file) => sha256(fs.readFileSync(file)));
    const original = hashes();
    return { run, marker, meta, profile, unchanged: () => assert.deepEqual(hashes(), original) };
  }
  const standard = fixture('');
  const a = fixture('custom-a');
  const b = fixture('custom-b');
  a.run('--rollback');
  assert.equal(fs.readFileSync(a.marker, 'utf8'), 'custom-a');
  a.run('--uninstall');
  assert.equal(fs.existsSync(a.marker), false);
  assert.equal(fs.existsSync(a.meta), false);
  assert.equal(readJson(a.profile).dependencies.unrelated, '1.0.0');
  b.unchanged();
  standard.unchanged();
  b.run('--rollback');
  assert.equal(fs.readFileSync(b.marker, 'utf8'), 'custom-b');
  b.run('--uninstall');
  standard.unchanged();
});

test('同版本不同内容重装失败后原子恢复持久 TGZ 的 SHA-256', (t) => {
  const box = makeSandbox('lbt-repair-');
  t.after(() => fs.rmSync(box.root, { recursive: true, force: true }));
  assert.equal(runInstaller(box).status, 0);
  const durable = path.join(box.home, '.dsh', 'packages', TGZ_NAME);
  const prior = fs.readFileSync(durable);
  const originalHash = sha256(prior);
  // Change the gzip header timestamp without altering the plugin version or TAR contents.
  prior[4] ^= 1;
  fs.writeFileSync(durable, prior);
  assert.notEqual(sha256(prior), originalHash);
  const failed = runInstaller({ ...box, args: ['--test-fail-after-backup'] });
  assert.equal(failed.status, 1);
  assert.match(failed.result.message, /已自动恢复/);
  assert.equal(sha256(fs.readFileSync(durable)), sha256(prior));
  assert.equal(sha256(fs.readFileSync(path.join(box.appdata, 'DSH-Line-Bot', 'packages', TGZ_NAME))), originalHash);
});

test('已有 profile 缺少 dsh.profile.bundles 时补回桌面默认 bundle', () => {
  const box = makeSandbox('lbt-hard-seed-');
  try {
    const profilePath = path.join(box.home, '.dsh', 'profiles', 'desktop', 'package.json');
    fs.mkdirSync(path.dirname(profilePath), { recursive: true });
    fs.writeFileSync(profilePath, JSON.stringify({ name: 'dsh-profile-desktop', private: true, dependencies: {} }, null, 2) + '\n');

    const run = runInstaller(box);
    assert.equal(run.status, 0, run.result?.message || run.stderr);
    const profile = readJson(profilePath);
    const bundles = profile.dsh.profile.bundles;
    assert.ok(bundles.includes('@deepseek-ai/dsh-base'));
    assert.ok(bundles.includes('@deepseek-ai/dsh-web-app'));
    assert.equal(bundles.filter((name) => name === '@shuangjin/dsh-weixin').length, 1);
  } finally {
    fs.rmSync(box.root, { recursive: true, force: true });
  }
});

test('--uninstall 移除插件与配置项但保留工作区目录', () => {
  const box = makeSandbox('lbt-hard-uninstall-');
  try {
    const install = runInstaller(box);
    assert.equal(install.status, 0, install.result?.message || install.stderr);
    const workspace = path.join(box.home, '.dsh', 'line bot');
    assert.ok(fs.existsSync(workspace));

    const uninstall = runInstaller({ ...box, args: ['--uninstall'] });
    assert.equal(uninstall.status, 0, uninstall.result?.message || uninstall.stderr);
    assert.match(uninstall.result.message, /已卸载/);
    assert.equal(fs.existsSync(pluginDir(box.home)), false, 'plugin dir removed');
    assert.ok(fs.existsSync(workspace), 'workspace must be preserved');

    const profile = readJson(path.join(box.home, '.dsh', 'profiles', 'desktop', 'package.json'));
    assert.equal(profile.dependencies['@shuangjin/dsh-weixin'], undefined);
    assert.equal(profile.dsh.profile.bundles.includes('@shuangjin/dsh-weixin'), false);
    assert.ok(profile.dsh.profile.bundles.includes('@deepseek-ai/dsh-base'));
    const packages = path.join(box.appdata, 'DSH-Line-Bot', 'packages');
    assert.equal(fs.existsSync(packages) ? fs.readdirSync(packages).filter((name) => name.endsWith(TGZ_NAME)).length : 0, 0);
    const dshPackages = path.join(box.home, '.dsh', 'packages');
    assert.equal(fs.existsSync(dshPackages) ? fs.readdirSync(dshPackages).filter((name) => name.startsWith('shuangjin-dsh-weixin-')).length : 0, 0);

    const again = runInstaller({ ...box, args: ['--uninstall'] });
    assert.equal(again.status, 0, again.result?.message || again.stderr);
    assert.match(again.result.message, /未发现/);
  } finally {
    fs.rmSync(box.root, { recursive: true, force: true });
  }
});

test('插件目录被占用时失败并给出“先退出 DSH”的提示', (t) => {
  const box = makeSandbox('lbt-hard-locked-');
  const target = pluginDir(box.home);
  try {
    const install = runInstaller(box);
    assert.equal(install.status, 0, install.result?.message || install.stderr);

    const user = process.env.USERNAME;
    const deny = spawnSync('icacls', [target, '/deny', `${user}:(D)`], { encoding: 'utf8' });
    if (deny.status !== 0) {
      t.skip('icacls unavailable: ' + (deny.stderr || deny.stdout));
      return;
    }
    try {
      const locked = runInstaller(box);
      assert.equal(locked.status, 1, 'install must fail while the plugin dir denies delete');
      assert.equal(locked.result.ok, false);
      assert.match(locked.result.message, /请先完全退出 DSH/);
      assert.ok(fs.existsSync(path.join(target, 'package.json')), 'live plugin must stay intact');
    } finally {
      spawnSync('icacls', [target, '/remove:d', user], { encoding: 'utf8' });
    }
  } finally {
    fs.rmSync(box.root, { recursive: true, force: true });
  }
});

test('重复安装时只保留最近 2 份同类手工备份并清理 .dsh/packages 中的过期离线包', () => {
  const box = makeSandbox('lbt-hard-prune-');
  try {
    const first = runInstaller(box);
    assert.equal(first.status, 0, first.result?.message || first.stderr);
    const backups = path.join(box.appdata, 'DSH-Line-Bot', 'backups');
    const fakes = ['20200101000001', '20200101000002', '20200101000003'];
    for (const stamp of fakes) fs.writeFileSync(path.join(backups, `index.js.bak-${stamp}-old`), 'x');
    const staleDshTgz = path.join(box.home, '.dsh', 'packages', 'shuangjin-dsh-weixin-3.0.0-standalone.tgz');
    fs.writeFileSync(staleDshTgz, 'stale');

    const second = runInstaller(box);
    assert.equal(second.status, 0, second.result?.message || second.stderr);
    assert.equal(fs.existsSync(staleDshTgz), false, 'stale .tgz inside .dsh/packages must be pruned');
    assert.equal(fs.existsSync(path.join(box.home, '.dsh', 'packages', TGZ_NAME)), true, 'active .tgz inside .dsh/packages must remain');
    const left = fs.readdirSync(backups).filter((name) => name.startsWith('index.js.bak-'));
    assert.ok(left.length <= 2, `expected at most 2 backups, got ${left.length}: ${left.join(', ')}`);
    assert.equal(left.some((name) => name.includes(fakes[0])), false, `oldest backup ${fakes[0]} should be pruned`);
    for (const stamp of fakes.slice(1)) {
      assert.equal(left.some((name) => name.includes(stamp)), true, `newer backup ${stamp} should be kept`);
    }
  } finally {
    fs.rmSync(box.root, { recursive: true, force: true });
  }
});
