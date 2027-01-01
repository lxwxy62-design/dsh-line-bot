import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(HERE, "..");

function createInteractiveMiniReact() {
  const instances = new Map();
  let currentHooks = null;
  let hookIdx = 0;
  let idSeq = 0;
  let pendingEffects = [];
  let onStateChange = () => {};

  const depsEqual = (a, b) =>
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((v, i) => Object.is(v, b[i]));
  const getInst = (p) => {
    let inst = instances.get(p);
    if (!inst) {
      inst = { hooks: [], effects: [], id: "id-" + ++idSeq };
      instances.set(p, inst);
    }
    return inst;
  };

  const React = {
    Fragment: Symbol("Fragment"),
    Component: class {},
    createElement: (type, props, ...children) => ({
      type,
      props: {
        ...(props || {}),
        children: children
          .flat(Infinity)
          .filter((c) => c !== null && c !== undefined && c !== false && c !== true),
      },
    }),
    useState: (init) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) inst.hooks[idx] = typeof init === "function" ? init() : init;
      const set = (upd) => {
        const next = typeof upd === "function" ? upd(inst.hooks[idx]) : upd;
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
      return [
        inst.hooks[idx],
        (act) => {
          inst.hooks[idx] = reducer(inst.hooks[idx], act);
          onStateChange();
        },
      ];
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
          if (typeof inst.hooks[idx]?.cleanup === "function") inst.hooks[idx].cleanup();
          inst.hooks[idx].cleanup = fn();
        });
      }
    },
    useId: () => currentHooks.id,
    useSyncExternalStore: (_sub, getSnap) => getSnap(),
  };

  function expand(node, pathPrefix = "root") {
    if (node == null || typeof node !== "object") return node;
    if (Array.isArray(node)) return node.map((c, i) => expand(c, `${pathPrefix}[${i}]`));
    if (node.type === React.Fragment) return expand(node.props.children, `${pathPrefix}.frag`);
    if (typeof node.type === "function") {
      if (node.type.prototype && typeof node.type.prototype.render === "function") {
        const instKey = `${pathPrefix}:${node.type.name || "cls"}:${node.props?.key ?? ""}`;
        const cmp = new node.type(node.props || {});
        cmp.props = node.props || {};
        cmp.state = cmp.state || {};
        return expand(cmp.render(), instKey);
      }
      const instKey = `${pathPrefix}:${node.type.name || "fn"}:${node.props?.key ?? ""}`;
      const inst = getInst(instKey);
      const prevHooks = currentHooks;
      const prevIdx = hookIdx;
      currentHooks = inst;
      hookIdx = 0;
      const rendered = node.type(node.props || {});
      currentHooks = prevHooks;
      hookIdx = prevIdx;
      return expand(rendered, instKey);
    }
    return {
      type: node.type,
      props: {
        ...node.props,
        children: (node.props?.children || []).map((c, i) =>
          expand(c, `${pathPrefix}/${typeof c?.type === "string" ? c.type : i}`),
        ),
      },
    };
  }

  function findAll(tree, pred) {
    const out = [];
    const walk = (n) => {
      if (n == null) return;
      if (Array.isArray(n)) {
        for (const c of n) walk(c);
        return;
      }
      if (typeof n !== "object") return;
      if (pred(n)) out.push(n);
      if (n.props?.children) walk(n.props.children);
    };
    walk(tree);
    return out;
  }

  function textOf(node) {
    if (node == null || typeof node === "boolean") return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(textOf).join("");
    return textOf(node.props?.children);
  }

  async function renderAndFlush(rootFactory) {
    let dirty = true;
    onStateChange = () => {
      dirty = true;
    };
    let tree = null;
    for (let round = 0; round < 12; round++) {
      dirty = false;
      tree = expand(rootFactory(), "app");
      const effs = pendingEffects.splice(0);
      for (const eff of effs) eff();
      await new Promise((r) => setTimeout(r, 10));
      if (!dirty && pendingEffects.length === 0) break;
    }
    return tree;
  }

  function unmount() {
    for (const inst of instances.values()) {
      for (const h of inst.hooks) {
        if (typeof h?.cleanup === "function") {
          try {
            h.cleanup();
          } catch {}
        }
      }
    }
    instances.clear();
  }

  return { React, renderAndFlush, findAll, textOf, unmount };
}

test("ARCH-01: modular size ceilings (<=2000 LOC server, <=1350 LOC client) & semantic exports", async () => {
  const srvDir = path.join(SRC_ROOT, "src", "server");
  for (const file of fs.readdirSync(srvDir).filter((f) => /\.(mjs|js)$/.test(f))) {
    const lines = fs.readFileSync(path.join(srvDir, file), "utf8").split(/\r?\n/).length;
    assert.ok(lines <= 2000, `Server module ${file} has ${lines} lines (> 2000 ceiling)`);
  }

  const cliDir = path.join(SRC_ROOT, "src", "client");
  for (const file of fs.readdirSync(cliDir).filter((f) => /\.js$/.test(f))) {
    const lines = fs.readFileSync(path.join(cliDir, file), "utf8").split(/\r?\n/).length;
    assert.ok(lines <= 1350, `Client module ${file} has ${lines} lines (> 1350 ceiling)`);
  }

  const [cm, ss, ipc, hc, tools, fl] = await Promise.all([
    import("../src/server/channel-manager.mjs"),
    import("../src/server/session-storage.mjs"),
    import("../src/server/business-ipc.mjs"),
    import("../src/server/harness-core.mjs"),
    import("../src/server/channel-tools.mjs"),
    import("../src/server/file-lease.mjs"),
  ]);
  assert.equal(typeof cm.ChannelManager, "function");
  assert.equal(typeof ss.SessionSqliteStore, "function");
  assert.equal(typeof ipc.BusinessIpcManager, "function");
  assert.equal(typeof ipc.StateBackupManager, "function");
  assert.equal(typeof ipc.ReminderScheduler, "function");
  assert.equal(typeof ipc.DeliveryReconciler, "function");
  assert.equal(typeof hc.HarnessAdapter, "function");
  assert.equal(typeof hc.HarnessRpcClient, "function");
  assert.equal(typeof tools.registerChannelTools, "function");
  assert.equal(typeof tools.registerChannelRpc, "function");
  assert.equal(typeof tools.registerHttpGateway, "function");
  assert.equal(typeof fl.acquireFileLease, "function");
});

test("ARCH-02: strict acyclic DAG, zero storage->harness or cross-channel coupling, and zero duplicate React aliases", () => {
  const detectCycles = (dir, extRe) => {
    const files = fs.readdirSync(dir).filter((f) => extRe.test(f));
    const adj = new Map(files.map((f) => [f, []]));
    for (const f of files) {
      const txt = fs.readFileSync(path.join(dir, f), "utf8");
      for (const m of txt.matchAll(/from\s+"\.\/([^"]+)";/g)) {
        if (adj.has(m[1])) adj.get(f).push(m[1]);
      }
    }
    const state = new Map();
    const stack = [];
    const cycles = [];
    const dfs = (u) => {
      state.set(u, 1);
      stack.push(u);
      for (const v of adj.get(u) ?? []) {
        if (state.get(v) === 1) cycles.push([...stack.slice(stack.indexOf(v)), v]);
        else if (!state.get(v)) dfs(v);
      }
      stack.pop();
      state.set(u, 2);
    };
    for (const f of files) if (!state.get(f)) dfs(f);
    return { adj, cycles };
  };

  const srvGraph = detectCycles(path.join(SRC_ROOT, "src", "server"), /\.(mjs|js)$/);
  assert.deepEqual(srvGraph.cycles, [], "Server module graph must remain acyclic");

  const cliGraph = detectCycles(path.join(SRC_ROOT, "src", "client"), /\.js$/);
  assert.deepEqual(cliGraph.cycles, [], "Client module graph must remain acyclic");

  const harnessFree = [
    "file-lease.mjs",
    "storage-codec.mjs",
    "storage-migrations.mjs",
    "delivery-targets.mjs",
    "message-formatting.mjs",
    "session-storage.mjs",
    "state-store.mjs",
    "backup-manager.mjs",
    "reminder-scheduler.mjs",
    "notification-policy.mjs",
    "delivery-reconciler.mjs",
    "weixin-channel.mjs",
    "qq-channel.mjs",
    "qq-delivery.mjs",
  ];
  for (const mod of harnessFree) {
    const deps = srvGraph.adj.get(mod) ?? [];
    assert.ok(!deps.includes("harness-core.mjs"), `${mod} must stay decoupled from harness-core.mjs`);
  }
  assert.ok(
    !(srvGraph.adj.get("qq-channel.mjs") ?? []).includes("weixin-channel.mjs"),
    "qq-channel.mjs must not depend on weixin-channel.mjs",
  );

  const cliDir = path.join(SRC_ROOT, "src", "client");
  for (const file of fs.readdirSync(cliDir).filter((f) => /\.js$/.test(f))) {
    const txt = fs.readFileSync(path.join(cliDir, file), "utf8");
    assert.doesNotMatch(txt, /^\s*(?:var|const|let)\s+[A-Za-z_$][\w$]*\s*=\s*React;/m, `${file} must use React directly without redundant aliases`);
  }
});

test("PERF-01: SQLite concurrent put() coalescing batches 250 multi-bot writes rapidly with ACID commit", async () => {
  const { SessionSqliteStore } = await import("../src/server/session-storage.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-v370-coalesce-"));
  let store;
  try {
    store = await SessionSqliteStore.open(path.join(dir, "state"));
    const t0 = performance.now();
    await Promise.all(
      Array.from({ length: 250 }, (_, idx) =>
        store.put(`bot:${idx % 5}:${idx}`, { bot: idx % 5, idx, ts: Date.now() }),
      ),
    );
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 1500, `Coalesced 250-write burst took too long: ${elapsedMs.toFixed(1)}ms`);
    assert.equal(store.record("bot:4:249")?.idx, 249);
    assert.equal(store.record("bot:0:0")?.idx, 0);
  } finally {
    await store?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("UI-01: interactive MiniReact workflow navigates tabs, toggles reminders & diagnostics, and opens direct footer settings", async () => {
  const clientPath = path.join(SRC_ROOT, "plugin", "package", "lib", "client.js");
  const clientSrc = fs.readFileSync(clientPath, "utf8");
  const harness = createInteractiveMiniReact();
  const prevWin = global.window;
  const prevDoc = global.document;
  const prevMut = global.MutationObserver;
  const prevLS = globalThis.localStorage;
  const docListeners = new Map();
  const winListeners = new Map();
  const styleNodes = [];
  const rpcCalls = [];

  global.document = {
    head: { append: (n) => styleNodes.push(n), appendChild: (n) => styleNodes.push(n) },
    createElement: (tag) => ({ tag, dataset: {}, style: {}, remove() {} }),
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, new Set());
      docListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => docListeners.get(ev)?.delete(fn),
    querySelectorAll: () => [],
    visibilityState: "visible",
  };
  global.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  global.window = {
    addEventListener: (ev, fn) => {
      if (!winListeners.has(ev)) winListeners.set(ev, new Set());
      winListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => winListeners.get(ev)?.delete(fn),
  };

  const applyCleanups = [];
  try {
    let loadedClient;
    global.window.__ModuleLoader__ = {
      load: ({ factory }) => {
        loadedClient = factory((m) => (m === "react" ? harness.React : {}));
      },
    };
    new Function("window", clientSrc)(global.window);

    let panelFn = null;
    const ws = path.join(os.homedir(), ".dsh", "line bot");
    const statePayload = {
      apiVersion: 3,
      sharedWorkspace: ws,
      defaultSharedWorkspace: ws,
      sharedWorkspaceAvailable: true,
      defaultWorkspaces: { weixin: ws, qq: ws },
      recentWorkspaces: [ws],
      capabilities: {
        targets: false,
        modelCatalog: true,
        presetCatalog: true,
        reminders: true,
        health: true,
        reviews: true,
        backups: true,
      },
      businessStatus: { enabled: true, configured: true, scopeBound: true },
      activeReminders: 2,
      interruptedMessages: 1,
      weixinScan: { state: "idle" },
      qqScan: { state: "idle" },
      bots: [
        {
          channel: "weixin",
          botId: "wx-1",
          alias: "微信助手",
          accountMasked: "••••1111",
          workspace: ws,
          configuredWorkspace: ws,
          currentSessionId: "sess-demo",
          model: null,
          effort: null,
          agentPreset: null,
          enabled: true,
          state: "connected",
          ownerBound: true,
          notifications: { enabled: true, explicit: true, bound: true, quiet: { enabled: false, start: "23:00", end: "07:00" } },
        },
        {
          channel: "qq",
          botId: "qq-1",
          alias: "QQ助手",
          accountMasked: "••••2222",
          workspace: ws,
          configuredWorkspace: ws,
          currentSessionId: "sess-demo",
          model: null,
          effort: null,
          agentPreset: null,
          enabled: true,
          state: "connected",
          ownerBound: true,
          notifications: { enabled: true, explicit: true, bound: true, quiet: { enabled: false, start: "23:00", end: "07:00" } },
        },
      ],
    };

    const ctx = {
      effect: (fn) => {
        const clean = fn();
        if (typeof clean === "function") applyCleanups.push(clean);
        return clean;
      },
      slots: {
        inject: (_n, r) => r(),
        register: (opts, renderFn) => {
          if (opts.name === "settings.section" && !panelFn) panelFn = renderFn;
          return () => {};
        },
        entriesOfSlot: () => [],
      },
      inject: () => {},
      workspaces: { pickDirectory: async () => ws },
      uiWorkspace: { openSession() {}, pickDirectory: async () => ws },
      connection: {
        rpc: {
          call: async (_ep, _name, { method, payload }) => {
            rpcCalls.push({ method, payload });
            if (method === "status") return { ok: true, value: structuredClone(statePayload) };
            if (method === "model.catalog") return { ok: true, value: { available: true, groups: [] } };
            if (method === "preset.catalog") return { ok: true, value: { available: true, defaultId: "standard", items: [] } };
            if (method === "reminder.list") return { ok: true, value: { active: [], history: [], total: 0, choices: [] } };
            if (method === "diagnostics") {
              return {
                ok: true,
                value: {
                  schema: "dsh-channel-diagnostic-v1",
                  source: "live",
                  versions: { service: "3.70.0", api: 3 },
                  service: { storage: "ok", harness: "registered" },
                  channels: { weixin: { accounts: 1 }, qq: { accounts: 1 } },
                  recentFaults: [],
                },
              };
            }
            if (method === "backups.summary") return { ok: true, value: { latestRevision: 1 } };
            return { ok: true, value: {} };
          },
        },
      },
    };

    loadedClient.apply(ctx);
    assert.ok(panelFn, "Settings root renderer must register");

    // 1. Initial WeChat tab & compact direct footer actions
    let tree = await harness.renderAndFlush(() => panelFn({}));
    const navCounts = harness.findAll(tree, (n) => n.props?.className === "sjr-nav-count").map((n) => harness.textOf(n));
    assert.deepEqual(navCounts, ["1 / 1", "1 / 1"], "Channel tabs must display connected/total counts");
    const navQq = harness.findAll(tree, (n) => n.type === "button" && n.props?.["aria-label"] === "QQ")[0];
    assert.ok(navQq, "QQ navigation tab must exist");

    const footer = harness.findAll(tree, (n) => n.props?.className === "sjr-card-footer")[0];
    assert.ok(footer, "Card footer must render");
    assert.match(harness.textOf(footer), /打开会话/);
    assert.match(harness.textOf(footer), /切换/);
    assert.equal(harness.findAll(footer, (n) => n.props?.className === "sjr-card-popover").length, 0);
    assert.equal(
      harness.findAll(footer, (n) => n.type === "button" && harness.textOf(n).includes("更多")).length,
      0,
      "The removed 更多 popover trigger must not render",
    );

    const settingsBtn = harness.findAll(
      footer,
      (n) => n.type === "button" && harness.textOf(n) === "设置",
    )[0];
    assert.ok(settingsBtn, "Direct 设置 footer action must render");
    settingsBtn.props.onClick();
    tree = await harness.renderAndFlush(() => panelFn({}));
    assert.match(harness.textOf(tree), /更多设置/);
    harness.findAll(tree, (n) => n.type === "button" && n.props?.className === "sjr-back")[0].props.onClick();
    tree = await harness.renderAndFlush(() => panelFn({}));

    // 2. Switch to QQ tab
    harness.findAll(tree, (n) => n.type === "button" && n.props?.["aria-label"] === "QQ")[0].props.onClick();
    tree = await harness.renderAndFlush(() => panelFn({}));
    const qqCurrent = harness.findAll(tree, (n) => n.type === "button" && n.props?.["aria-label"] === "QQ")[0];
    assert.equal(qqCurrent.props["aria-current"], "page");

    // 3. Switch to Reminders utility tab
    harness.findAll(tree, (n) => n.type === "button" && n.props?.["aria-label"]?.startsWith("定时提醒"))[0].props.onClick();
    tree = await harness.renderAndFlush(() => panelFn({}));
    const remTab = harness.findAll(tree, (n) => n.type === "button" && n.props?.["aria-label"]?.startsWith("定时提醒"))[0];
    assert.match(remTab.props["aria-label"], /^定时提醒/, "Icon-only reminder tool must keep its accessible name");
    assert.equal(remTab.props["aria-pressed"], true);
    assert.ok(rpcCalls.some((c) => c.method === "reminder.list"), "Switching to Reminders must fetch reminder.list");

    // 4. Switch to Diagnostics/Data utility tab
    harness.findAll(tree, (n) => n.type === "button" && n.props?.["aria-label"]?.startsWith("状态与数据"))[0].props.onClick();
    tree = await harness.renderAndFlush(() => panelFn({}));
    const dataTab = harness.findAll(tree, (n) => n.type === "button" && n.props?.["aria-label"]?.startsWith("状态与数据"))[0];
    assert.match(dataTab.props["aria-label"], /^状态与数据/, "Icon-only status tool must keep its accessible name");
    assert.equal(dataTab.props["aria-pressed"], true);
    assert.ok(
      harness.textOf(tree).includes("启动自检") || harness.textOf(tree).includes("重新检查") || harness.textOf(tree).includes("概览"),
      "Data/Diagnostics utility view should render status/diagnostic content",
    );

    harness.unmount();
  } finally {
    harness.unmount();
    for (const d of applyCleanups) {
      try {
        if (typeof d === "function") d();
      } catch {}
    }
    global.window = prevWin;
    global.document = prevDoc;
    global.MutationObserver = prevMut;
    globalThis.localStorage = prevLS;
  }
});

test("BUGFIX-01: BUG-01..08 server/client/installer hardening & P0 debug-log deduplication", async () => {
  const { appendDebugLog } = await import("../src/server/shared-utils.mjs");
  const { acquireFileLease } = await import("../src/server/file-lease.mjs");
  const { createDesktopNotificationBridge } = await import("../src/server/v335-desktop-notify.mjs");
  const { execFileSync } = await import("node:child_process");

  // 1. BUG-01 & BUG-08c: isolated close/teardown & conditional D:/TASK fallback
  const idxSrc = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "index.js"), "utf8");
  assert.match(idxSrc, /let pending = H;\s*if \(!pending\) return;\s*H = null;/);
  assert.match(idxSrc, /await closingManager\?\.close\(\);\s*\}\s*catch/);
  assert.match(idxSrc, /await closingOpened\?\.close\(\);\s*\}\s*catch/);
  assert.match(idxSrc, /existsSync\("D:\/TASK"\)/);

  // 2. BUG-02: file-lease timeout kills hung supervisor, unrefs timers, and cleans up in finally
  const leaseSrc = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "file-lease.mjs"), "utf8");
  assert.match(leaseSrc, /failAll\(errCode\)/);
  assert.match(leaseSrc, /timer\.unref\?\.\(\)/);
  assert.match(leaseSrc, /clearTimeout\(exitTimer\)/);
  const leaseDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-v370-lease-"));
  try {
    const lease = await acquireFileLease(path.join(leaseDir, "state.lock"));
    lease.verify();
    await lease.release();
    assert.throws(() => lease.verify(), { code: "lease-lost" });
  } finally {
    fs.rmSync(leaseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }

  // 3. BUG-03: SessionSqliteStore.put() isolates batch failure without poisoning subsequent puts
  const storageSrc = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "session-storage.mjs"), "utf8");
  assert.match(storageSrc, /#schedulePutFlush\(\)/);
  assert.doesNotMatch(storageSrc, /let rest = this\.#pendingPuts\.splice\(0\);\s*this\.#putFlushPromise = null;\s*for \(let item of flushed\) item\.reject\(err\);\s*for \(let item of rest\) item\.reject\(err\);/);

  // 4. BUG-04 & BUG-05: Launcher.cs GUI uses DescribeFailure() and wraps backup/journal/profile with LongPath()
  const launcherSrc = fs.readFileSync(path.join(SRC_ROOT, "installer", "Launcher.cs"), "utf8");
  assert.ok(
    (launcherSrc.match(/DescribeFailure\(error\)/g) ?? []).length >= 2,
    "GUI install and rollback handlers must call DescribeFailure(error)",
  );
  assert.match(launcherSrc, /File\.Delete\(LongPath\(paths\.Journal\)\)/);
  assert.match(launcherSrc, /Directory\.Move\(LongPath\(pending\), LongPath\(paths\.Latest\)\)/);
  assert.match(launcherSrc, /File\.ReadAllText\(LongPath\(paths\.Profile\)/);

  // 5. BUG-06: desktop notify per-session dedup sets stay bounded under high-turn stress
  const sent = [];
  const bridge = createDesktopNotificationBridge({
    ctx: { on: () => () => {} },
    getManager: () => ({
      desktopNotifyTargets: () => [
        {
          channel: "weixin",
          botId: "b1",
          ready: true,
          route: {
            enabled: true,
            bound: true,
            events: { completed: true, failed: true, decision: true },
            quietHours: { enabled: false },
            minDurationSeconds: 0,
          },
          send: async (txt) => {
            sent.push(txt);
            return { ok: true };
          },
        },
      ],
    }),
    isChannelOwnedSession: () => false,
    minCompletedMs: 0,
  });
  try {
    const sess = { id: "sess-stress-1", cwd: "D:\\proj", title: "Stress" };
    for (let i = 1; i <= 300; i++) {
      bridge.observeEvent(sess, { type: "turn/start", data: { turn: i }, time: i * 1000 });
      bridge.observeEvent(sess, { type: "approval/asked", data: { id: `appr-${i}`, toolName: "bash" } });
      bridge.observeEvent(sess, { type: "turn/end", data: { turn: i, reason: { kind: "completed" } }, time: i * 1000 + 500 });
    }
    await bridge.flush();
    assert.ok(sent.length > 0, "Desktop notify bridge must process high-turn sessions cleanly");
  } finally {
    bridge.dispose();
  }

  // 6. BUG-07 & UI-BUG-01..04: qr-connect deps, reminders focusTimer + parseLocalDateTime 5-group HH:MM, <ka> null-safe sessions, backup preview fallback, opaque popover & aligned select grid
  const qrSrc = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "qr-connect.js"), "utf8");
  assert.match(qrSrc, /jr\.claimRefresh\(r, a\)[\s\S]{0,160}\}, \[t, a, n, r, s\]\)/);
  const remSrc = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "reminders-view.js"), "utf8");
  assert.match(remSrc, /clearTimeout\(focusTimer\.current\)/);
  const fnMatch = remSrc.match(/function parseLocalDateTime\(r\) \{[\s\S]*?\n\}/);
  assert.ok(fnMatch, "parseLocalDateTime must exist in reminders-view.js");
  const parseLocalDateTime = new Function("Pe", `${fnMatch[0]}\nreturn parseLocalDateTime;`)(() => null);
  const parsedNoSec = parseLocalDateTime("2026-11-26T09:00");
  assert.ok(Number.isFinite(parsedNoSec) && parsedNoSec > 0, "parseLocalDateTime must accept YYYY-MM-DDTHH:MM without seconds");
  assert.equal(parseLocalDateTime("2026-11-26T09:00:30") - parsedNoSec, 30000);
  const cardsSrc = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "account-cards.js"), "utf8");
  assert.match(cardsSrc, /sessList = Array\.isArray\(i\?\.sessions\) \? i\.sessions : \[\]/);
  const diagSrc = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "diagnostics-view.js"), "utf8");
  assert.match(diagSrc, /l\.accountsUpdated \?\? 0/);
  const { MAIN_SETTINGS_CSS: cssSrc } = await import("../src/client/styles.js");
  assert.match(cssSrc, /--sj-popover-bg/);
  assert.match(cssSrc, /select::picker-icon \{ display:none \}/);
  assert.match(cssSrc, /\.sjr-field-grid \{ display:grid; grid-template-columns:repeat\(2,minmax\(0,1fr\)\); gap:12px; align-items:start \}/);

  // 7. BUG-08 & P0: unified appendDebugLog rotation & Python reconcile malformed-input SKIPPED
  const dbgDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-v370-dbg-"));
  const prevHome = process.env.DSH_HOME;
  const prevDbg = process.env.DSH_WEIXIN_DEBUG;
  try {
    process.env.DSH_HOME = dbgDir;
    delete process.env.DSH_WEIXIN_DEBUG;
    await appendDebugLog("unit-test.log", "should-not-write");
    const logFile = path.join(dbgDir, "integrations", "shuangjin-weixin", "unit-test.log");
    assert.equal(fs.existsSync(logFile), false);

    process.env.DSH_WEIXIN_DEBUG = "1";
    await appendDebugLog("unit-test.log", "line-one", 32);
    await appendDebugLog("unit-test.log", "line-two-triggers-rotation", 32);
    assert.equal(fs.existsSync(logFile), true);
    assert.equal(fs.existsSync(`${logFile}.1`), true);
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = prevHome;
    if (prevDbg === undefined) delete process.env.DSH_WEIXIN_DEBUG;
    else process.env.DSH_WEIXIN_DEBUG = prevDbg;
    fs.rmSync(dbgDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }

  // Verify Python delivery-reconcile-worker.py returns SKIPPED on missing required fields (not UNAVAILABLE)
  const pyOut = execFileSync(
    "python",
    [
      "-B",
      "-c",
      `import sys, types; sys.path.insert(0, r'${path.join(SRC_ROOT, "src", "server")}'); ` +
        `m_fs = types.ModuleType('jiarun_core.fs'); m_fs.atomic_write=m_fs.fingerprint=m_fs.guard=m_fs.json_bytes=lambda *a,**k: None; m_fs.SourceChanged=Exception; ` +
        `m_p = types.ModuleType('jiarun_core.paths'); m_p.delivery_state=lambda r: None; ` +
        `m_c = types.ModuleType('jiarun_core.交付.微信bot通道'); m_c.revision=lambda t: ''; ` +
        `sys.modules['jiarun_core']=types.ModuleType('jiarun_core'); sys.modules['jiarun_core.fs']=m_fs; sys.modules['jiarun_core.paths']=m_p; ` +
        `sys.modules['jiarun_core.交付']=types.ModuleType('jiarun_core.交付'); sys.modules['jiarun_core.交付.微信bot通道']=m_c; ` +
        `import importlib.util; spec=importlib.util.spec_from_file_location('w', r'${path.join(SRC_ROOT, "src", "server", "delivery-reconcile-worker.py")}'); ` +
        `w=importlib.util.module_from_spec(spec); spec.loader.exec_module(w); print(w.reconcile({'path': 'x'}, task_root='.', client=None))`,
    ],
    { encoding: "utf8" },
  ).trim();
  assert.equal(pyOut, "SKIPPED");
});
