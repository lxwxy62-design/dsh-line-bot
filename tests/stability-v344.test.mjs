import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadExtendedRuntime as loadSharedExtendedRuntime } from './helpers/common.mjs';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');
const DIST_DIR = process.env.DSH_LINEBOT_DIST_DIR || SRC_ROOT;
const ROOT_VERSION = fs.existsSync(path.join(SRC_ROOT, 'package.json'))
  ? JSON.parse(fs.readFileSync(path.join(SRC_ROOT, 'package.json'), 'utf8')).version
  : '3.45.0';
const TGZ_NAME = `shuangjin-dsh-weixin-${ROOT_VERSION}-standalone.tgz`;
const OFFLINE = '离线包与源码';

const PLUGIN_TGZ = [
  path.join(DIST_DIR, TGZ_NAME),
  path.join(DIST_DIR, OFFLINE, TGZ_NAME),
  path.join(SRC_ROOT, 'build', 'plugin.tgz'),
  path.join(SRC_ROOT, 'plugin.tgz'),
].find((candidate) => fs.existsSync(candidate)) ?? path.join(SRC_ROOT, 'plugin.tgz');

async function loadExtendedRuntime(workDir) {
  return loadSharedExtendedRuntime(workDir, PLUGIN_TGZ);
}

test('v3.44 stability 1: QqGateway.wake({ forceIfStale: true }) recycles stale connected sockets without disturbing normal wake()', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v344-qqwake-'));
  let qqGw;
  t.after(async () => {
    await qqGw?.close().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const { rt } = await loadExtendedRuntime(workDir);
  let createCount = 0;
  let stopCalls = 0;
  const resolvers = [];

  qqGw = new rt.QqGateway({
    createBot: () => {
      createCount += 1;
      const idx = createCount;
      const listeners = {};
      let resolved = false;
      let resolveRun;
      const done = new Promise((r) => {
        resolveRun = () => {
          if (!resolved) {
            resolved = true;
            r();
          }
        };
      });
      resolvers.push(resolveRun);
      return {
        on: (ev, cb) => {
          listeners[ev] = cb;
        },
        start: async () => {
          setTimeout(() => listeners.ready?.({ idx }), 5);
          await done;
        },
        stop: () => {
          stopCalls += 1;
          resolveRun();
        },
        sendText: async () => ({ id: `msg-${idx}` }),
      };
    },
  });

  await qqGw.start({ appId: 'app1', appSecret: 'sec1' });
  assert.equal(createCount, 1);

  // Normal wake() while connected must be a no-op so healthy sockets are not recycled unnecessarily.
  qqGw.wake();
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(createCount, 1);
  assert.equal(stopCalls, 0);

  // Post-sleep forced wake MUST tear down potentially half-open socket and reconnect cleanly.
  qqGw.wake({ forceIfStale: true });
  for (let i = 0; i < 40 && createCount < 2; i += 1) {
    await new Promise((r) => setTimeout(r, 15));
  }
  assert.equal(stopCalls, 1, 'Old gateway must be stopped before reconnect');
  assert.equal(createCount, 2, 'New gateway connection must be established on forceIfStale wakeup');
});

test('v3.44 stability 2: Desktop notify bridge bounds dedup Map to 512 entries and isolates per-target errors', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v344-notify-'));
  let bridge;
  t.after(() => {
    bridge?.dispose();
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const { libDir } = await loadExtendedRuntime(workDir);
  const { createDesktopNotificationBridge } = await import(
    pathToFileURL(path.join(libDir, 'v335-desktop-notify.mjs')).href
  );

  let sentCount = 0;
  let fixedNow = 1_770_000_000_000;
  const mockStore = {
    record: () => null,
    put: async () => {},
  };

  bridge = createDesktopNotificationBridge({
    ctx: { on: () => () => {} },
    now: () => fixedNow,
    getManager: () => ({
      desktopNotifyTargets: () => [
        {
          channel: 'weixin',
          botId: 'wx-1',
          ready: true,
          store: mockStore,
          route: {
            enabled: true,
            bound: true,
            mergeSeconds: 120,
            minDurationSeconds: 0,
            multiChannelMode: 'all',
            events: { completed: true },
          },
          send: async () => {
            sentCount += 1;
          },
        },
      ],
    }),
  });

  // Push 520 unique session notifications (flush in batches under the 128 pending cap to exercise the 512-entry dedup map).
  for (let i = 0; i < 520; i += 1) {
    bridge.observeEvent(
      { id: `sess-${i}` },
      { type: 'turn/end', seq: 1, time: fixedNow, data: { turn: 1, reason: { kind: 'completed' } } },
    );
    if ((i + 1) % 100 === 0) await bridge.flush();
  }
  await bridge.flush();
  assert.equal(sentCount, 520);

  // Recent key (sess-519) is still inside bounded dedup map -> merged/skipped cleanly.
  fixedNow += 1000;
  bridge.observeEvent(
    { id: 'sess-519' },
    { type: 'turn/end', seq: 2, time: fixedNow, data: { turn: 2, reason: { kind: 'completed' } } },
  );
  await bridge.flush();
  assert.equal(sentCount, 520, 'Recent session key must still be deduped');

  // Oldest evicted key (sess-0) was evicted cleanly -> no unbounded cache growth, allows new send.
  bridge.observeEvent(
    { id: 'sess-0' },
    { type: 'turn/end', seq: 2, time: fixedNow, data: { turn: 2, reason: { kind: 'completed' } } },
  );
  await bridge.flush();
  assert.equal(sentCount, 521, 'Oldest dedup entry beyond 512 limit must be evicted');
  bridge.dispose();

  // Per-target error isolation: corrupt first target store must not block second target send.
  let qqSent = 0;
  bridge = createDesktopNotificationBridge({
    ctx: { on: () => () => {} },
    now: () => fixedNow,
    getManager: () => ({
      desktopNotifyTargets: () => [
        {
          channel: 'weixin',
          botId: 'wx-bad',
          ready: true,
          store: {
            record() {
              throw new Error('corrupt-store');
            },
            put() {
              throw new Error('corrupt-store');
            },
          },
          route: {
            enabled: true,
            bound: true,
            mergeSeconds: 0,
            minDurationSeconds: 0,
            multiChannelMode: 'all',
            events: { completed: true },
          },
          send: async () => {
            throw new Error('send-err');
          },
        },
        {
          channel: 'qq',
          botId: 'qq-good',
          ready: true,
          store: mockStore,
          route: {
            enabled: true,
            bound: true,
            mergeSeconds: 0,
            minDurationSeconds: 0,
            multiChannelMode: 'all',
            events: { completed: true },
          },
          send: async () => {
            qqSent += 1;
          },
        },
      ],
    }),
  });
  bridge.observeEvent(
    { id: 'sess-isolated' },
    { type: 'turn/end', seq: 1, time: fixedNow, data: { turn: 1, reason: { kind: 'completed' } } },
  );
  await bridge.flush();
  assert.equal(qqSent, 1, 'Healthy fallback/broadcast target must deliver even if first target throws');
});

test('v3.44 stability 3: ChannelManager isolates malformed accounts in #l() and bounds close() shutdown timeouts', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v344-mgr-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'ws');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });

  let opened;
  let manager;
  t.after(async () => {
    await manager?.close().catch(() => {});
    await opened?.close().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const { libDir, rt } = await loadExtendedRuntime(workDir);
  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultWorkspace: wsDir,
    defaultQqWorkspace: wsDir,
  });

  // Inject malformed account records missing botId (must not throw in ChannelManager.initialize -> #l).
  await opened.store.put('weixin-account:corrupt', { enabled: true });
  await opened.store.put('qq-account:corrupt', { enabled: true });

  manager = new rt.ChannelManager({
    store: opened.store,
    harness: { listModels: async () => ({ groups: [] }) },
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    defaultWorkspace: wsDir,
    defaultQqWorkspace: wsDir,
    businessRoot: path.join(intRoot, 'shuangjin-weixin', 'business-bridge'),
    businessTaskRoot: path.join(workDir, 'task-ipc'),
  });

  await manager.initialize();
  await manager.close();

  const indexSrc = fs.readFileSync(path.join(libDir, 'index.js'), 'utf8');
  assert.match(indexSrc, /Promise\.race/);
  assert.match(indexSrc, /8e3|8000/);
  assert.match(indexSrc, /Promise\.allSettled/);
});

test('v3.44 stability 4: Client bundle exposes SettingsErrorBoundary (with componentDidCatch + retry) and SidebarMarkBoundary', async () => {
  const clientPath = path.join(SRC_ROOT, 'plugin', 'package', 'lib', 'client.js');
  const clientSrc = fs.readFileSync(clientPath, 'utf8');

  let loadedModule = null;
  const fakeDoc = {
    head: { append() {}, appendChild() {} },
    createElement: () => ({ dataset: {}, style: {}, remove() {} }),
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll: () => [],
    visibilityState: 'hidden',
  };
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  globalThis.document = fakeDoc;
  const fakeWin = {
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {},
    removeEventListener() {},
    __ModuleLoader__: {
      load(entry) {
        loadedModule = entry;
      },
    },
  };
  globalThis.window = fakeWin;

  try {
    new Function('window', clientSrc)(fakeWin);
    assert.ok(loadedModule, 'client bundle must register with __ModuleLoader__');

    class FakeComponent {
      constructor(props) {
        this.props = props;
        this.state = {};
      }
      setState(patch) {
        this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) };
      }
    }
    const createdElements = [];
    const FakeReact = {
      Component: FakeComponent,
      createElement(type, props, ...children) {
        const el = { type, props: props || {}, children };
        createdElements.push(el);
        return el;
      },
      useSyncExternalStore: () => new Map(),
    };

    const exported = loadedModule.factory((id) => {
      assert.equal(id, 'react');
      return FakeReact;
    });

    const registeredSlots = [];
    let settingsRenderer = null;
    const hostCtx = {
      effect() {},
      inject() {},
      connection: {
        rpc: {
          call: async () => ({ ok: true, value: {} }),
        },
      },
      workspaces: { pickDirectory: async () => null },
      uiWorkspace: { openSession() {} },
      slots: {
        inject(_slotName, registerFn) {
          registerFn();
        },
        register(meta, renderFn) {
          registeredSlots.push({ meta, renderFn });
          if (meta.name === 'settings.section') settingsRenderer = renderFn;
        },
      },
      get: () => null,
    };

    exported.apply(hostCtx);

    const markSlots = registeredSlots.filter((s) => s.meta.id?.startsWith('shuangjin-channel-mark-'));
    assert.equal(markSlots.length, 3, 'All 3 sidebar row mark slots must register');

    // Verify SidebarMarkBoundary wraps each sidebar slot render output and degrades cleanly to null on error
    const markEl = markSlots[0].renderFn({ sessionId: 's-test' });
    const SidebarMarkBoundary = markEl.type;
    assert.equal(typeof SidebarMarkBoundary.getDerivedStateFromError, 'function');
    assert.equal(typeof SidebarMarkBoundary.prototype.componentDidCatch, 'function');

    const caughtErrors = [];
    const sbInst = new SidebarMarkBoundary({
      onError: (err) => caughtErrors.push(err.message),
      children: 'MARK_NODE',
    });
    assert.equal(sbInst.render(), 'MARK_NODE');
    sbInst.componentDidCatch(new Error('sidebar-boom'), { componentStack: '' });
    assert.deepEqual(caughtErrors, ['sidebar-boom']);
    sbInst.state = SidebarMarkBoundary.getDerivedStateFromError();
    assert.equal(sbInst.render(), null, 'SidebarMarkBoundary must degrade silently to null when failed');

    // Verify SettingsErrorBoundary wraps settings page and recovers via retry button
    assert.ok(settingsRenderer, 'Settings panel slot must be registered');
    const settingsRoot = settingsRenderer({});
    const boundaryEl = settingsRoot.children[0];
    const SettingsErrorBoundary = boundaryEl.type;
    assert.equal(typeof SettingsErrorBoundary.getDerivedStateFromError, 'function');
    assert.equal(typeof SettingsErrorBoundary.prototype.componentDidCatch, 'function');

    const settingsErrors = [];
    const seInst = new SettingsErrorBoundary({
      onError: (err) => settingsErrors.push(err.message),
      children: 'SETTINGS_PAGE',
    });
    assert.equal(seInst.render(), 'SETTINGS_PAGE');
    seInst.componentDidCatch(new Error('settings-boom'), {});
    assert.deepEqual(settingsErrors, ['settings-boom']);
    seInst.state = SettingsErrorBoundary.getDerivedStateFromError();
    const fallbackView = seInst.render();
    assert.equal(fallbackView.props.className, 'sjr-page');
    const retryBtn = fallbackView.children[1];
    assert.equal(retryBtn.type, 'button');
    retryBtn.props.onClick();
    assert.equal(seInst.state.failed, false);
  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
  }
});

test('v3.44 stability 5: Source-engineered workspace layout & package versions are synchronized', () => {
  const pkgJson = path.join(SRC_ROOT, 'package.json');
  const pluginPkgJson = path.join(SRC_ROOT, 'plugin', 'package', 'package.json');
  if (fs.existsSync(pkgJson) && fs.existsSync(pluginPkgJson)) {
    const rootMeta = JSON.parse(fs.readFileSync(pkgJson, 'utf8'));
    const pluginMeta = JSON.parse(fs.readFileSync(pluginPkgJson, 'utf8'));
    assert.ok(/^\d+\.\d+\.\d+$/.test(rootMeta.version));
    assert.equal(pluginMeta.version, rootMeta.version);
  }
  for (const rel of [
    'src/server/index.js',
    'src/server/v335-desktop-notify.mjs',
    'src/client/entry.js',
    'src/client/styles.js',
    'src/client/error-boundary.js',
    'scripts/build-bundles.mjs',
    'scripts/build.py',
    'scripts/run-tests.mjs',
  ]) {
    assert.ok(fs.existsSync(path.join(SRC_ROOT, rel)), `Expected source file ${rel} to exist`);
  }
});
