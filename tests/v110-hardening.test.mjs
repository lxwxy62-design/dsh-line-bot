import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { ChannelManager } from "../src/server/channel-manager.mjs";
import { I2 as DeliveryTargetStore } from "../src/server/delivery-targets.mjs";
import { $4 as WeixinRuntime } from "../src/server/weixin-channel.mjs";
import { R1 as SessionSqliteStore } from "../src/server/session-storage.mjs";
import { M4 as StateBackupManager } from "../src/server/backup-manager.mjs";
import { x3 as openStateStore } from "../src/server/state-store.mjs";
import { i4 as stageInboundFiles } from "../src/server/harness-protocol.mjs";
import { MAIN_SETTINGS_CSS } from "../src/client/styles.js";

const ROOT = path.resolve(import.meta.dirname, "..");

function makeTmp(t, prefix = "dsh-lb-v110-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
    } catch {}
  });
  return dir;
}

test("V110-01: bot.diagnostic runs without ReferenceError (H9 imported)", async (t) => {
  const workDir = makeTmp(t);
  const wsDir = path.join(workDir, "ws");
  const intRoot = path.join(workDir, "integrations");
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(intRoot, { recursive: true });
  const opened = await openStateStore({
    integrationRoot: intRoot,
    credentials: {
      resolve: async () => null,
      list: async () => [],
      set: async () => {},
      unset: async () => {},
    },
    harness: {},
    defaultQqWorkspace: wsDir,
  });
  const manager = new ChannelManager({
    store: opened.store,
    harness: {},
    credentials: {
      resolve: async () => null,
      list: async () => [],
      set: async () => {},
      unset: async () => {},
    },
    defaultWorkspace: wsDir,
    businessRoot: path.join(intRoot, "shuangjin-weixin", "business-bridge"),
    businessTaskRoot: path.join(intRoot, "shuangjin-weixin", "tasks"),
  });
  t.after(async () => {
    try { await manager.close(); } catch {}
    try { await opened.close(); } catch {}
  });
  await opened.store.put("qq-account:qq1", {
    botId: "qq1",
    appId: "100001",
    secretRef: "SJ_QQ_V110_0000000000000000000000000000000001",
    workspace: wsDir,
    ownerId: "owner-1",
    enabled: true,
  });
  const res = await manager.diagnostic({ channel: "qq", botId: "qq1" });
  assert.ok(res && typeof res === "object");
  assert.ok(typeof res.connection === "string");
  assert.ok(typeof res.checkedAt === "number");
  assert.equal(res.notificationSwitch, "unknown");
});

test("V110-02: target.create generates t_<32hex> without ReferenceError (E8 fixed)", async (t) => {
  const dir = makeTmp(t);
  const store = await SessionSqliteStore.open(path.join(dir, "state"));
  t.after(async () => { await store.close(); });
  await store.put("weixin-account:wx1", {
    botId: "wx1",
    tokenRef: "SJ_WX_TOKEN_REF_001",
    ownerUserId: "owner-wx",
    workspace: dir,
    enabled: true,
  });
  const targets = new DeliveryTargetStore(store);
  const created = await targets.create({
    channel: "weixin",
    botId: "wx1",
    userId: "contact-001",
    alias: "测试联系人",
  });
  const list = Array.isArray(created) ? created : created.items ?? created.targets ?? [];
  assert.equal(list.length, 1);
  assert.match(list[0].targetId, /^t_[a-f0-9]{32}$/);
  assert.equal(list[0].alias, "测试联系人");
});

test("V110-03: WeixinRuntime forwards longReplyAsFile into SessionBridge", async () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src", "server", "weixin-channel.mjs"),
    "utf8",
  );
  assert.match(src, /longReplyAsFile:\s*LRF\s*=\s*null/);
  assert.match(src, /I3\(\{[\s\S]*?longReplyAsFile:\s*LRF,/);
  let called = 0;
  const rt = new WeixinRuntime({
    account: { botId: "wx-test", baseUrl: "https://ilinkai.weixin.qq.com", ownerUserId: "owner" },
    token: "tok",
    api: {},
    store: { record: () => null, put: async () => {}, delete: async () => {} },
    harness: {},
    workspace: () => os.tmpdir(),
    policy: () => ({ ownerId: "owner" }),
    longReplyAsFile: () => {
      called++;
      return true;
    },
  });
  assert.ok(rt);
  assert.equal(called, 0);
});

test("V110-04: index.js uses A6(hostRoot(J)) for Cordis 4 session dedup", () => {
  const indexSrc = fs.readFileSync(
    path.join(ROOT, "src", "server", "index.js"),
    "utf8",
  );
  assert.match(indexSrc, /\bhostRoot\b/);
  assert.match(indexSrc, /A6\(hostRoot\(J\)\)/);
  assert.doesNotMatch(indexSrc, /A6\(J\)/);
});

test("V110-05: SessionSqliteStore.put drains and rejects pending puts on early failure / close", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src", "server", "session-storage.mjs"),
    "utf8",
  );
  assert.match(
    src,
    /if \(flushed\.length === 0\) \{\s*for \(let item of this\.#pendingPuts\.splice\(0\)\) item\.reject\(err\);\s*return;\s*\}/,
  );
  assert.match(
    src,
    /if \(this\.#X\) \{\s*const closedErr = S\("store-closed"\);\s*for \(let item of this\.#pendingPuts\.splice\(0\)\) item\.reject\(closedErr\);/,
  );
});

test("V110-06: exportBackup redacts weixin-context, weixin-target-context, and encounter tokens while remaining valid SQLite", async (t) => {
  const dir = makeTmp(t);
  const store = await SessionSqliteStore.open(path.join(dir, "state"));
  await store.put("weixin-context:wx-old", { contextToken: "secret-deleted-789" });
  await store.remove("weixin-context:wx-old");
  await store.put("weixin-context:wx1", { contextToken: "secret-ctx-123" });
  await store.put("weixin-target-context:wx1:old", {
    userId: "u-old",
    credentialRef: "ref-old",
    token: "secret-del-target-333",
  });
  await store.remove("weixin-target-context:wx1:old");
  await store.put("weixin-target-context:wx1:t1", {
    userId: "u1",
    credentialRef: "ref-1",
    token: "secret-target-tok-111",
  });
  await store.put("weixin-encounter:wx1:abc", {
    userId: "u1",
    context_token: "secret-enc-456",
    displayName: "Alice",
  });
  await store.put("weixin-encounter:wx1:e2", {
    userId: "u2",
    credentialRef: "ref-2",
    token: "secret-enc-tok-222",
    nested: [{ context_token: "secret-nested-888" }],
    displayName: "Bob",
  });
  await store.put("qq-account:qq1", {
    botId: "qq1",
    alias: "KeepMe",
  });
  // Inject a corrupted JSON encounter record directly into SQLite to verify fail-safe purge
  const stateFile = path.join(dir, "state.sqlite3");
  const seedDb = new DatabaseSync(stateFile);
  try {
    seedDb
      .prepare("INSERT INTO records (key, value) VALUES (?, ?)")
      .run("weixin-encounter:wx1:corrupt", '{"token":"secret-corrupt-999"');
  } finally {
    seedDb.close();
  }
  const backupDir = path.join(dir, "backups");
  const mgr = new StateBackupManager({
    root: backupDir,
    store,
    secure: async () => {},
  });
  t.after(async () => {
    try { await store.close(); } catch {}
  });
  const created = await mgr.create({ kind: "manual", note: "test" });
  const exported = await mgr.exportBackup({ id: created.id });
  const outPath = path.join(dir, "exported.sqlite3");
  const buf = Buffer.from(exported.base64, "base64");
  assert.equal(exported.bytes, buf.length);
  assert.equal(buf.includes("secret-ctx-123"), false, "Raw SQLite bytes must not retain weixin-context token");
  assert.equal(buf.includes("secret-enc-456"), false, "Raw SQLite bytes must not retain encounter context_token");
  assert.equal(buf.includes("secret-deleted-789"), false, "Raw SQLite bytes must not retain historically deleted token");
  assert.equal(buf.includes("secret-target-tok-111"), false, "Raw SQLite bytes must not retain weixin-target-context token");
  assert.equal(buf.includes("secret-enc-tok-222"), false, "Raw SQLite bytes must not retain encounter token");
  assert.equal(buf.includes("secret-nested-888"), false, "Raw SQLite bytes must not retain nested array context_token");
  assert.equal(buf.includes("secret-corrupt-999"), false, "Raw SQLite bytes must not retain corrupted encounter JSON token");
  assert.equal(buf.includes("secret-del-target-333"), false, "Raw SQLite bytes must not retain deleted target-context token");
  fs.writeFileSync(outPath, buf);
  const db = new DatabaseSync(outPath, { readOnly: true });
  try {
    const ctxRow = db
      .prepare("SELECT value FROM records WHERE key='weixin-context:wx1'")
      .get();
    assert.equal(ctxRow, undefined);
    const tgtCtxRow = db
      .prepare("SELECT value FROM records WHERE key='weixin-target-context:wx1:t1'")
      .get();
    assert.equal(tgtCtxRow, undefined);
    const encRow = db
      .prepare("SELECT value FROM records WHERE key='weixin-encounter:wx1:abc'")
      .get();
    const encVal = JSON.parse(encRow.value);
    assert.equal(encVal.context_token, undefined);
    assert.equal(encVal.displayName, "Alice");
    const encRow2 = db
      .prepare("SELECT value FROM records WHERE key='weixin-encounter:wx1:e2'")
      .get();
    const encVal2 = JSON.parse(encRow2.value);
    assert.equal(encVal2.token, undefined);
    assert.equal(encVal2.nested?.[0]?.context_token, undefined);
    assert.equal(encVal2.displayName, "Bob");
    const corruptRow = db
      .prepare("SELECT value FROM records WHERE key='weixin-encounter:wx1:corrupt'")
      .get();
    assert.equal(corruptRow, undefined, "Corrupted encounter JSON row must be purged on backup export");
    const qqRow = db
      .prepare("SELECT value FROM records WHERE key='qq-account:qq1'")
      .get();
    assert.equal(JSON.parse(qqRow.value).alias, "KeepMe");
  } finally {
    db.close();
  }
});

test("V110-07: inbound file staging rejects symlinked directory before creating files outside workspace", async (t) => {
  const ws = makeTmp(t, "dsh-lb-v110-ws-");
  const outside = makeTmp(t, "dsh-lb-v110-out-");
  const parent = path.join(ws, ".shuangjin-weixin");
  fs.mkdirSync(parent, { recursive: true });
  fs.symlinkSync(outside, path.join(parent, "inbound"), "junction");
  await assert.rejects(
    stageInboundFiles(
      { files: [{ name: "evil.txt", data: Buffer.from("nope"), mediaType: "text/plain" }] },
      { workspace: ws },
    ),
    (err) => err?.code === "inbound-file-path-invalid",
  );
  assert.deepEqual(fs.readdirSync(outside), []);
});

test("V110-08: BusinessIpc isolates file IPC poll errors from reminder tick", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src", "server", "business-ipc.mjs"),
    "utf8",
  );
  assert.match(src, /recordRuntimeFault\("business-ipc:poll"/);
  assert.match(src, /recordRuntimeFault\("business-ipc:reminder-tick"/);
  assert.match(src, /this\.#Urem/);
  assert.match(src, /this\.#W(?:\?)?\.tick\(this\.#E\.signal\)/);
});

test("V110-09: client UX fixes & WCAG contrast token (--sj-red-fill)", () => {
  const entry = fs.readFileSync(path.join(ROOT, "src", "client", "entry.js"), "utf8");
  const wsSection = fs.readFileSync(path.join(ROOT, "src", "client", "workspace-section.js"), "utf8");
  const accountCards = fs.readFileSync(path.join(ROOT, "src", "client", "account-cards.js"), "utf8");
  const styles = MAIN_SETTINGS_CSS;
  const diagnostics = fs.readFileSync(path.join(ROOT, "src", "client", "diagnostics-view.js"), "utf8");

  assert.match(entry, /weixinScan\s*:\s*j\?\.qqScan/);
  assert.doesNotMatch(entry, /j\?\.scans\?/);
  assert.match(wsSection, /skipAliasBlurRef/);
  assert.match(accountCards, /const prev = t;[\s\S]*?if \(!res\) l\(prev\);/);
  assert.match(styles, /--sj-red-fill:#b2413e/);
  assert.match(styles, /\.sjr-toast\[data-tone=error\] \{ background:var\(--sj-red-fill\); color:#fff \}/);
  assert.match(diagnostics, /自动备份保留最近 3 份/);
  assert.match(diagnostics, /未加密，导出时已自动剥离微信会话上下文令牌/);
});

test("V110-10: static no-undef guard on H9/E8 and existsSync wiring", () => {
  const cm = fs.readFileSync(path.join(ROOT, "src", "server", "channel-manager.mjs"), "utf8");
  const dt = fs.readFileSync(path.join(ROOT, "src", "server", "delivery-targets.mjs"), "utf8");
  const bundle = fs.readFileSync(path.join(ROOT, "plugin", "package", "lib", "index.js"), "utf8");

  assert.match(cm, /pruneObsoleteRecentWorkspaces\(this\.#\$, this\.#_, existsSync\)/);
  assert.doesNotMatch(cm, /\bH\$\b/);
  assert.doesNotMatch(cm, /\bH9\(/);
  assert.doesNotMatch(dt, /\bE8\(/);
  // In the bundle, H9 must be defined as a function, and E8 must not be called bare.
  assert.match(bundle, /function H9\(/);
  assert.doesNotMatch(bundle, /\bE8\(/);
});

test("V112-01: a4 image-rejection fallback strips image blocks without ReferenceError", async () => {
  const harnessSrc = fs.readFileSync(
    path.join(ROOT, "src", "server", "harness-rpc.mjs"),
    "utf8",
  );
  assert.match(
    harnessSrc,
    /import\s+\{[^}]*\ba4\b[^}]*\}\s+from\s+"\.\/media-artifacts\.mjs"/,
    "harness-rpc.mjs must import a4 from ./media-artifacts.mjs",
  );
  const { a4 } = await import("../src/server/media-artifacts.mjs");
  const out = a4([
    { type: "text", text: "hello" },
    { type: "image", data: "abc", mediaType: "image/png" },
    { type: "text", text: "world" },
  ]);
  assert.deepEqual(out, [
    { type: "text", text: "hello" },
    { type: "text", text: "world" },
  ]);
});

test("V112-02: check-undef gate passes and ConfirmBar/reminders-view UX guards exist", () => {
  const stdout = execFileSync(
    process.execPath,
    [path.join(ROOT, "scripts", "check-undef.mjs")],
    { encoding: "utf8", windowsHide: true },
  );
  assert.match(stdout, /\[check-undef\] OK/);

  const uiSrc = fs.readFileSync(
    path.join(ROOT, "src", "client", "ui-primitives.js"),
    "utf8",
  );
  assert.match(uiSrc, /role: "region"/);
  assert.match(uiSrc, /"aria-describedby": descId/);
  assert.doesNotMatch(uiSrc, /"aria-modal":\s*"true"/);
  assert.match(uiSrc, /cancelBtnRef\.current\?\.focus\?\.\(\)/);
  assert.match(uiSrc, /e\(\s*"button",\s*\{\s*ref:\s*cancelBtnRef/);

  const remSrc = fs.readFileSync(
    path.join(ROOT, "src", "client", "reminders-view.js"),
    "utf8",
  );
  assert.match(remSrc, /loadErr/);
  assert.match(remSrc, /当前筛选条件下暂无提醒。/);
  assert.match(remSrc, /ConfirmBar/);
});
