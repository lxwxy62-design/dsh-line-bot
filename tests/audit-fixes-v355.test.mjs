import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { K4 } from "../src/server/business-ipc.mjs";
import { MAIN_SETTINGS_CSS } from "../src/client/styles.js";

const SRC_ROOT = path.resolve(import.meta.dirname, "..");
const DIST_DIR = process.env.DSH_LINEBOT_DIST_DIR || SRC_ROOT;
const PKG_VERSION = JSON.parse(
  fs.readFileSync(path.join(SRC_ROOT, "package.json"), "utf8"),
).version;
const SETUP_NAME = `DSH-Line-Bot-${PKG_VERSION}-Setup.exe`;
const SETUP_EXE =
  [
    path.join(SRC_ROOT, "build", SETUP_NAME),
    path.join(DIST_DIR, SETUP_NAME),
    path.join(SRC_ROOT, SETUP_NAME),
  ].find((candidate) => fs.existsSync(candidate)) ??
  path.join(SRC_ROOT, "build", SETUP_NAME);

function makeSandbox(prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const home = path.join(root, "home");
  const appdata = path.join(root, "appdata");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(appdata, { recursive: true });
  return { root, home, appdata };
}

function runInstaller({ home, appdata, args = [] }) {
  const resultPath = path.join(
    appdata,
    `result-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );
  const child = spawnSync(
    SETUP_EXE,
    ["--quiet", "--result", resultPath, ...args, "--home", home, "--appdata", appdata],
    {
      encoding: "utf8",
      timeout: 180000,
      env: { ...process.env, DSH_HOME: "" },
    },
  );
  let result = null;
  if (fs.existsSync(resultPath)) {
    result = JSON.parse(fs.readFileSync(resultPath, "utf8"));
    fs.rmSync(resultPath, { force: true });
  }
  return { status: child.status, stdout: child.stdout, stderr: child.stderr, result };
}

test("AUD-01a: --uninstall succeeds even if backups directory was deleted", () => {
  const box = makeSandbox("lbt-audit-nobak-");
  try {
    const inst = runInstaller(box);
    assert.equal(inst.status, 0, inst.result?.message || inst.stderr);
    fs.rmSync(path.join(box.appdata, "shuangjin-dsh-weixin-backups"), {
      recursive: true,
      force: true,
    });
    const un = runInstaller({ ...box, args: ["--uninstall"] });
    assert.equal(un.status, 0, un.result?.message || un.stderr);
    assert.equal(un.result?.ok, true);
    assert.ok(
      !fs.existsSync(
        path.join(box.home, ".dsh", "profiles", "desktop", "node_modules", "@shuangjin", "dsh-weixin"),
      ),
    );
  } finally {
    fs.rmSync(box.root, { recursive: true, force: true });
  }
});

test("AUD-01b: --uninstall restores plugin directory if writing profile package.json fails", { skip: process.platform !== "win32" }, () => {
  const box = makeSandbox("lbt-audit-unrollback-");
  const profilePath = path.join(box.home, ".dsh", "profiles", "desktop", "package.json");
  const pluginDir = path.join(
    box.home,
    ".dsh",
    "profiles",
    "desktop",
    "node_modules",
    "@shuangjin",
    "dsh-weixin",
  );
  try {
    const inst = runInstaller(box);
    assert.equal(inst.status, 0, inst.result?.message || inst.stderr);
    fs.chmodSync(profilePath, 0o444);
    const un = runInstaller({ ...box, args: ["--uninstall"] });
    assert.notEqual(un.status, 0);
    assert.equal(un.result?.ok, false);
    assert.ok(
      fs.existsSync(path.join(pluginDir, "package.json")),
      "Plugin directory must be rolled back intact when profile write fails",
    );
  } finally {
    try {
      if (fs.existsSync(profilePath)) fs.chmodSync(profilePath, 0o666);
    } catch {}
    fs.rmSync(box.root, { recursive: true, force: true });
  }
});

test("AUD-02: server entrypoint closes manager atomically and rejects RPC/tool calls once teardown starts", () => {
  const src = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "index.js"), "utf8");
  assert.match(src, /q9\(J,\s*async\s*\([^)]+\)\s*=>\s*\{\s*if\s*\(!D\s*&&\s*V\)/);
  assert.match(src, /authorize:\s*\([^)]+\)\s*=>\s*!D\s*&&\s*V\?\.reminderOriginAllowed/);
  assert.match(src, /call:\s*\([^)]+\)\s*=>\s*\{\s*if\s*\(D\s*\|\|\s*!V\)/);
  assert.match(src, /D\s*=\s*!0;\s*const closingManager\s*=\s*V;\s*const closingOpened\s*=\s*U;\s*V\s*=\s*null;\s*U\s*=\s*null;/);
});

test("AUD-03: dark color-scheme specificity overrides Claude light rule for html/data-theme dark hosts", () => {
  const lightIdx = MAIN_SETTINGS_CSS.indexOf(":where(body[data-dsh-ui-claude]:not([data-ds-dark-theme],[data-theme=dark])) .sjr-page");
  const darkIdx = MAIN_SETTINGS_CSS.indexOf(":is(body[data-ds-dark-theme],[data-theme=dark],html[data-ds-dark-theme],html[data-theme=dark]) .sjr-page");
  assert.ok(lightIdx >= 0, "Light color-scheme rule should use zero-specificity :where()");
  assert.ok(darkIdx > lightIdx, "Dark color-scheme rule must follow :where() light rule");
  assert.match(
    MAIN_SETTINGS_CSS,
    /:is\(body\[data-ds-dark-theme\],\[data-theme=dark\],html\[data-ds-dark-theme\],html\[data-theme=dark\]\)\s+\.sjr-reminder-form input\[type=datetime-local\]\{color-scheme:dark\}/,
  );
});

test("AUD-04: BusinessIPC (K4) honors custom deliveryTaskRoot in descriptor.json, view(), and enable()", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lbt-audit-taskroot-"));
  const ipcRoot = path.join(root, "ipc");
  const customTask = path.join(root, "custom-task");
  fs.mkdirSync(customTask, { recursive: true });
  const normalized = customTask.replaceAll("\\", "/");
  const mem = new Map();
  const store = {
    record: (k) => mem.get(k) ?? null,
    records: (prefix) =>
      Object.fromEntries([...mem.entries()].filter(([k]) => k.startsWith(prefix))),
    put: async (k, v) => void mem.set(k, v),
    putMany: async (entries = [], removes = []) => {
      for (const [k, v] of entries) mem.set(k, v);
      for (const k of removes) mem.delete(k);
    },
    putIfAbsent: async (k, v) => {
      if (mem.has(k)) return false;
      mem.set(k, v);
      return true;
    },
    remove: async (k) => void mem.delete(k),
    verify: () => {},
  };
  const bus = new K4({
    root: ipcRoot,
    store,
    account: (botId) => ({
      botId,
      ownerUserId: "wx-owner",
      workspace: customTask,
      ready: true,
      send: async () => ({}),
    }),
    secure: async () => "S-1-5-21-TEST",
    deliveryTaskRoot: customTask,
  });
  try {
    await bus.initialize();
    const res = await bus.enable({
      botId: "wx1",
      confirmScope: `jiarun-core:owner-text:${normalized}`,
    });
    assert.equal(res.enabled, true);
    assert.equal(res.sourceRoot, normalized);
    const descriptor = JSON.parse(
      fs.readFileSync(path.join(ipcRoot, "descriptor.json"), "utf8"),
    );
    assert.equal(descriptor.sourceRoot, normalized);
    await bus.close();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("AUD-05..10: metadata sync, unified quiet-hours, deduplicated imports, LongName tar, and v3.55.0 client guards", () => {
  const pluginPkg = JSON.parse(
    fs.readFileSync(path.join(SRC_ROOT, "plugin", "package", "package.json"), "utf8"),
  );
  assert.equal(pluginPkg.scripts, undefined, "plugin/package/package.json should not expose broken test script");

  const manifest = fs.readFileSync(path.join(SRC_ROOT, "installer", "installer.manifest"), "utf8");
  assert.ok(manifest.includes(`version="${PKG_VERSION}.0"`), "installer.manifest version must match root version");

  const buildBundles = fs.readFileSync(path.join(SRC_ROOT, "scripts", "build-bundles.mjs"), "utf8");
  assert.match(buildBundles, /target:\s*"node22"/);

  const buildPy = fs.readFileSync(path.join(SRC_ROOT, "scripts", "build.py"), "utf8");
  assert.ok(buildPy.includes("installer.manifest"), "build.py must synchronize installer.manifest version");

  const launcher = fs.readFileSync(path.join(SRC_ROOT, "installer", "Launcher.cs"), "utf8");
  assert.ok(launcher.includes("typeFlag == 'L'"), "Launcher.cs TAR extractor should support GNU LongName ('L')");

  const cm = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "channel-manager.mjs"), "utf8");
  assert.ok(cm.includes('Y.indexOf(":")'), "ChannelManager wakeup retry must use indexOf(':') rather than split(':')");
  assert.match(cm, /records\("qq-account:"\)\)[\s\S]{0,120}\$\.enabled !== !1/);

  const np = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "notification-policy.mjs"), "utf8");
  const ipc = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "business-ipc.mjs"), "utf8");
  assert.ok(np.includes("isInBeijingQuietHours"), "notification-policy.mjs should reuse shared isInBeijingQuietHours");
  assert.equal(ipc.match(/from "node:crypto";/g)?.length, 1, "business-ipc.mjs must deduplicate node:crypto import");

  const cards = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "account-cards.js"), "utf8");
  const marks = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "sidebar-marks.js"), "utf8");
  assert.ok(!cards.includes("sjr-more-wrap"), "client cards must not keep the removed 更多 popover wrapper");
  assert.ok(cards.includes('"打开会话"') && cards.includes('"切换"'), "client cards must expose compact session actions");
  assert.match(cards, /onClick:\s*\(\)\s*=>\s*s\(\)\s*\}\s*,\s*"设置"/, "设置 must be a direct footer action");
  assert.ok(marks.includes("node?.parentElement"), "MutationObserver filter must inspect parentElement for Text nodes");
});

test("DEF-01..04 & DEF-07: WinForms async UI/closing guard, local timezone reminder helpers, zero unused/duplicate server imports, and custom sourceRoot migration", () => {
  const launcher = fs.readFileSync(path.join(SRC_ROOT, "installer", "Launcher.cs"), "utf8");
  assert.ok(launcher.includes("OnFormClosing"), "InstallerForm must guard closing while busy");
  assert.ok(launcher.includes("SetBusy("), "InstallerForm must lock buttons during async install/rollback");
  assert.ok(launcher.includes("new Thread(() =>") && launcher.includes("BeginInvoke"), "Launcher GUI must run install/rollback off UI thread");
  assert.match(launcher, /OnRollbackClick[\s\S]*ExitCode\s*=\s*0;[\s\S]*ExitCode\s*=\s*1;/);

  const reminders = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "reminders-view.js"), "utf8");
  assert.ok(reminders.includes("function parseLocalDateTime"), "Client reminder form must parse local datetime-local cleanly");
  assert.ok(!reminders.includes('Pe(`${l}+08:00`)'), "Client reminder form must not hardcode +08:00 offset");
  assert.ok(reminders.includes("isImeComposing"), "Client Ctrl+Enter submit must respect IME composition");

  const v331 = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "v331-features.mjs"), "utf8");
  assert.ok(!v331.includes("export async function savePingReceipt"), "Dead export savePingReceipt must be removed");
  assert.ok(!v331.includes("export function buildModelStatusHeader"), "Dead export buildModelStatusHeader must be removed");

  const st = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "state-store.mjs"), "utf8");
  assert.ok(st.includes("i(_.sourceRoot)"), "Legacy migration must tolerate custom valid sourceRoot");

  // Verify zero duplicate module imports and zero unused top-level imports across all src/server files
  const srvDir = path.join(SRC_ROOT, "src", "server");
  for (const file of fs.readdirSync(srvDir).filter((f) => /\.(mjs|js)$/.test(f))) {
    const txt = fs.readFileSync(path.join(srvDir, file), "utf8");
    const modCounts = new Map();
    for (const m of txt.matchAll(/from\s+"([^"]+)";/g)) {
      modCounts.set(m[1], (modCounts.get(m[1]) ?? 0) + 1);
    }
    const dups = [...modCounts.entries()].filter(([, c]) => c > 1);
    assert.deepEqual(dups, [], `${file} has duplicate module imports: ${JSON.stringify(dups)}`);

    const importRegex = /^import\s+\{([^}]+)\}\s+from\s+"([^"]+)";/gm;
    let m;
    let lastImportEnd = 0;
    const importedNames = [];
    while ((m = importRegex.exec(txt)) !== null) {
      lastImportEnd = Math.max(lastImportEnd, m.index + m[0].length);
      for (const part of m[1].split(",")) {
        const cleaned = part.trim();
        if (!cleaned) continue;
        const asMatch = cleaned.match(/^(.+?)\s+as\s+(.+)$/);
        importedNames.push((asMatch ? asMatch[2] : cleaned).trim());
      }
    }
    const rest = txt.slice(lastImportEnd);
    const unused = importedNames.filter((local) => {
      const esc = local.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return !new RegExp(`(?<![A-Za-z0-9_$])${esc}(?![A-Za-z0-9_$])`).test(rest);
    });
    assert.deepEqual(unused, [], `${file} has unused imports: ${JSON.stringify(unused)}`);
  }
});

test("DEF-05: WeixinRuntime batches context_token and cursor into a single SQLite putMany transaction per poll batch", async () => {
  const { $4: WeixinRuntime } = await import("../src/server/weixin-channel.mjs");
  const puts = [];
  const putManys = [];
  const store = {
    verify: () => {},
    record: () => null,
    put: async (k, v) => void puts.push([k, v]),
    putMany: async (entries) => void putManys.push(entries),
  };
  let runtime;
  let polls = 0;
  const rt = new WeixinRuntime({
    account: { botId: "wx1", ownerUserId: "u-owner", baseUrl: "https://ilinkai.weixin.qq.com/" },
    token: "tok",
    api: {
      notifyStart: async () => {},
      notifyStop: async () => {},
      getUpdates: async ({ signal }) => {
        polls += 1;
        if (polls === 1) {
          return {
            msgs: [
              { from_user_id: "u-owner", context_token: "ctx-abc", create_time_ms: Date.now() },
            ],
            get_updates_buf: "cursor-v2",
          };
        }
        await rt.stop();
        return { msgs: [], __longPollTimedOut: true };
      },
    },
    store,
    harness: { ask: async () => "", sessionExists: async () => false },
    workspace: () => os.tmpdir(),
    policy: () => ({ ownerId: "u-owner" }),
  });
  runtime = rt;
  rt.start();
  await new Promise((r) => setTimeout(r, 150));
  await rt.stop();

  assert.equal(puts.length, 0, "Context token and cursor should be batched via putMany");
  assert.equal(putManys.length, 1, "Expected 1 batched putMany write for context + cursor");
  assert.deepEqual(
    putManys[0].map(([k]) => k).sort(),
    ["weixin-context:wx1", "weixin-cursor:wx1"],
  );
});

test("AUD-11 (B-01 & B-04): ChannelManager.call('business.enable') honors custom root & removeBot cleans qqGrants", async () => {
  const { f4: ChannelManager } = await import("../src/server/channel-manager.mjs");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lbt-audit-cm-"));
  const ipcRoot = path.join(root, "ipc");
  const customTask = path.join(root, "custom-task");
  const ws = path.join(root, "ws");
  fs.mkdirSync(customTask, { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  const normalized = customTask.replaceAll("\\", "/");
  const mem = new Map([
    ["weixin-account:wx1", { botId: "wx1", ownerUserId: "u-wx", tokenRef: "tok-ref-1", workspace: ws, baseUrl: "https://ilinkai.weixin.qq.com/", enabled: true }],
    ["weixin-context:wx1", { owner: "u-wx", token: "ctx-1" }],
    ["qq-account:qq1", { botId: "qq1", appId: "123", secretRef: "sec-1", ownerId: "u-qq", workspace: ws, enabled: false }],
  ]);
  const store = {
    verify: () => {},
    record: (k) => mem.get(k) ?? null,
    records: (prefix) => Object.fromEntries([...mem.entries()].filter(([k]) => k.startsWith(prefix))),
    binding: () => null,
    put: async (k, v) => void mem.set(k, v),
    putMany: async (entries = [], removes = []) => {
      for (const [k, v] of entries) mem.set(k, v);
      for (const k of removes) mem.delete(k);
    },
    putIfAbsent: async (k, v) => (mem.has(k) ? false : (mem.set(k, v), true)),
    remove: async (k) => void mem.delete(k),
    updateSharedWorkspace: async (fn) => {
      for (const [k, v] of fn()) mem.set(k, v);
      return null;
    },
    countSeenStatuses: () => 0,
    countUncertainDeliveries: () => 0,
    hasActiveMessage: () => false,
    pruneSeen: async () => 0,
  };
  let wxPolls = 0;
  const mgr = new ChannelManager({
    store,
    harness: {
      listWorkspaceSessions: async () => ({ sessions: [] }),
      adoptWorkspaceSessions: async () => {},
    },
    credentials: {
      resolve: async () => ({ value: "tok-1" }),
      remove: async () => {},
    },
    defaultWorkspace: ws,
    businessRoot: ipcRoot,
    businessTaskRoot: customTask,
    api: {
      notifyStart: async () => {},
      notifyStop: async () => {},
      getUpdates: async ({ signal }) => {
        wxPolls += 1;
        if (wxPolls === 1) return { msgs: [], get_updates_buf: "c1" };
        await new Promise((r) => {
          if (signal?.aborted) return r();
          signal?.addEventListener("abort", () => r(), { once: true });
        });
        return { msgs: [], __longPollTimedOut: true };
      },
    },
    secure: async () => "S-1-5-21-TEST",
  });
  try {
    await mgr.initialize();
    for (
      let i = 0;
      i < 40 &&
      (!mgr.status().businessStatus ||
        !mgr.status().bots.find((b) => b.botId === "wx1")?.notifications);
      i += 1
    ) {
      await new Promise((r) => setTimeout(r, 25));
    }
    for (
      let i = 0;
      i < 40 &&
      mgr.status().bots.find((b) => b.botId === "wx1")?.state !== "connected";
      i += 1
    ) {
      await new Promise((r) => setTimeout(r, 25));
    }
    const res = await mgr.call("business.enable", {
      botId: "wx1",
      confirmScope: `jiarun-core:owner-text:${normalized}`,
    });
    assert.equal(res.enabled, true);
    assert.equal(res.sourceRoot, normalized);

    const preview = await mgr.call("qq.notification.preview", {
      botId: "qq1",
      text: "hello",
    });
    assert.equal(preview.status, "PREVIEW");
    await mgr.call("bot.remove", { channel: "qq", botId: "qq1", confirm: true });
    await assert.rejects(
      () =>
        mgr.call("qq.notification.confirm", {
          approvalId: preview.approvalId,
          operationId: preview.operationId,
          confirm: true,
        }),
      (err) => err?.code === "notification-confirmation-required",
    );
  } finally {
    await mgr.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("AUD-12 (B-02): K4.initialize degrades gracefully when JIARUN_TASK_ROOT changes", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lbt-audit-srcroot-"));
  const ipcRoot = path.join(root, "ipc");
  const newRoot = path.join(root, "task-v2");
  fs.mkdirSync(newRoot, { recursive: true });
  const mem = new Map([
    [
      "business:policy",
      {
        version: 1,
        policyId: "p-1",
        sid: "S-1-5-21-TEST",
        botId: "wx1",
        ownerBinding: "b-1",
        workspace: root,
        sourceRoot: path.join(root, "task-v1").replaceAll("\\", "/"),
        maxPerHour: 20,
        enabled: true,
      },
    ],
  ]);
  const store = {
    record: (k) => mem.get(k) ?? null,
    records: () => ({}),
    put: async (k, v) => void mem.set(k, v),
    putMany: async () => {},
    putIfAbsent: async () => true,
    remove: async (k) => void mem.delete(k),
    verify: () => {},
  };
  const bus = new K4({
    root: ipcRoot,
    store,
    account: () => ({ botId: "wx1", ownerUserId: "u1", workspace: root, ready: true }),
    secure: async () => "S-1-5-21-TEST",
    deliveryTaskRoot: newRoot,
  });
  try {
    await bus.initialize();
    const policy = mem.get("business:policy");
    assert.equal(policy.enabled, false);
    assert.equal(policy.sourceRoot, newRoot.replaceAll("\\", "/"));
    await bus.close();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("AUD-13 (B-03, B-08, B-13): a2.start returns snapshot, #DBG creates dir, and batch errors do not stall cursor", async () => {
  const { a2, $4: WeixinRuntime } = await import("../src/server/weixin-channel.mjs");
  const dbgHome = fs.mkdtempSync(path.join(os.tmpdir(), "lbt-audit-dbg-"));
  const prevHome = process.env.DSH_HOME;
  const prevDbg = process.env.DSH_WEIXIN_DEBUG;
  process.env.DSH_HOME = dbgHome;
  process.env.DSH_WEIXIN_DEBUG = "1";
  try {
    const qr = new a2({
      api: {
        beginLogin: async () => ({ qrcode: "qr-ok-123456", qrUrl: "https://weixin.qq.com/qr" }),
        pollLogin: async () => ({ status: "expired" }),
      },
      register: async () => "wx1",
      encodeQr: async () => "data:image/png;base64,AAAA",
    });
    const snap = await qr.start();
    assert.equal(snap?.state, "waiting");
    assert.ok(snap?.qrDataUrl?.startsWith("data:image/png;base64,"));
    await qr.close();
    const dbgPath = path.join(dbgHome, "integrations", "shuangjin-weixin", "qr-debug.log");
    for (let i = 0; i < 20 && !fs.existsSync(dbgPath); i += 1) {
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.ok(fs.existsSync(dbgPath));
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = prevHome;
    if (prevDbg === undefined) delete process.env.DSH_WEIXIN_DEBUG;
    else process.env.DSH_WEIXIN_DEBUG = prevDbg;
    fs.rmSync(dbgHome, { recursive: true, force: true });
  }

  let polls = 0;
  const puts = [];
  const store = {
    verify: () => {},
    record: () => null,
    put: async (k, v) => void puts.push([k, v]),
    claim: async (k) => {
      if (k.includes("m-bad")) throw new Error("transient-claim-boom");
      return true;
    },
    finish: async () => {},
  };
  let rt;
  rt = new WeixinRuntime({
    account: { botId: "wx1", ownerUserId: "u-owner", baseUrl: "https://ilinkai.weixin.qq.com/" },
    token: "tok",
    api: {
      notifyStart: async () => {},
      notifyStop: async () => {},
      getUpdates: async () => {
        polls += 1;
        if (polls === 1) {
          return {
            msgs: [
              { from_user_id: "u-owner", message_id: "m-bad", item_list: [{ type: 1, text_item: { text: "hi" } }] },
            ],
            get_updates_buf: "cursor-after-bad",
          };
        }
        await rt.stop();
        return { msgs: [], __longPollTimedOut: true };
      },
    },
    store,
    harness: { ask: async () => "", sessionExists: async () => false },
    workspace: () => os.tmpdir(),
    policy: () => ({ ownerId: "u-owner" }),
  });
  rt.start();
  await new Promise((r) => setTimeout(r, 150));
  await rt.stop();
  assert.ok(puts.some(([k, v]) => k === "weixin-cursor:wx1" && v?.cursor === "cursor-after-bad"));
});

test("AUD-14 (B-07): SessionBridge cleans up created session when model selection fails", async () => {
  const { n$: SessionBridge } = await import("../src/server/session-bridge.mjs");
  const deleted = [];
  const mem = new Map();
  const bridge = new SessionBridge({
    store: {
      verify: () => {},
      binding: (k) => mem.get(k) ?? null,
      claim: async () => true,
      finish: async () => {},
    },
    harness: {
      createSession: async () => "sess-orphan-1",
      selectSessionModel: async () => ({ selected: { provider: "other", model: "wrong" } }),
      deleteSession: async (id) => void deleted.push(id),
    },
    send: async () => {},
    policy: () => ({ ownerId: "u-1" }),
    workspace: () => os.tmpdir(),
    model: () => ({ provider: "deepseek", model: "deepseek-chat" }),
  });
  const res = await bridge.accept({
    channel: "weixin",
    botId: "wx1",
    scope: "direct",
    conversationId: "u-1",
    senderId: "u-1",
    messageId: "m-1",
    text: "hello",
  });
  assert.equal(res.status, "failed");
  assert.equal(res.reason, "model-selection-mismatch");
  assert.deepEqual(deleted, ["sess-orphan-1"]);
});

test("AUD-15 (B-06 & B-14): Launcher.cs guards atomic writes with LongPath and build.py requires --allow-prebuilt", () => {
  const launcher = fs.readFileSync(path.join(SRC_ROOT, "installer", "Launcher.cs"), "utf8");
  assert.ok(launcher.includes("string longPath = LongPath(path);"), "WriteAtomically must use LongPath");
  assert.ok(launcher.includes("Directory.Move(LongPath(stage), LongPath(paths.Plugin))"));
  const buildPy = fs.readFileSync(path.join(SRC_ROOT, "scripts", "build.py"), "utf8");
  assert.ok(buildPy.includes("--allow-prebuilt"), "build.py must fail fast when esbuild missing unless --allow-prebuilt");
});
