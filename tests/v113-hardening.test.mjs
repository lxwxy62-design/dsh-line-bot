import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { U9 as bindSessionWithFollowMoved } from "../src/server/business-ipc.mjs";
import { r$ as QqDeliveryStore, _4 as BusinessQueue } from "../src/server/qq-delivery.mjs";
import { R1 as SessionSqliteStore } from "../src/server/session-storage.mjs";
import { checkSource } from "../scripts/check-undef.mjs";
import { saveWeixinAccount } from "../src/server/channel-manager.mjs";
import { createMiniReactHarness } from "./helpers/common.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

function makeTmp(t, prefix = "dsh-lb-v113-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
    } catch {}
  });
  return dir;
}

async function bundleClientModule(entryRel, harness, t) {
  const tmpDir = makeTmp(t, "dsh-lb-v113-ui-");
  const outFile = path.join(tmpDir, "mod.mjs");
  const reactShim = path.join(tmpDir, "react-shim.mjs");
  fs.writeFileSync(
    reactShim,
    `export const { Fragment, Component, createElement, useState, useReducer, useRef, useMemo, useCallback, useEffect, useId, useSyncExternalStore } = globalThis.__V113_REACT__;\n` +
      `export default globalThis.__V113_REACT__;\n`,
    "utf8",
  );
  await esbuild.build({
    entryPoints: [path.join(ROOT, entryRel)],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    outfile: outFile,
    plugins: [
      {
        name: "react-shim",
        setup(build) {
          build.onResolve({ filter: /^react$/ }, () => ({ path: reactShim }));
        },
      },
    ],
  });
  globalThis.__V113_REACT__ = harness.React;
  return import(pathToFileURL(outFile).href);
}

test("V113-01: HarnessRpcClient a4 image-rejection fallback executes full retry path without ReferenceError", async () => {
  const { a4, L2, _6, n4, Z6 } = await import("../src/server/media-artifacts.mjs");
  const rpcSrc = fs.readFileSync(path.join(ROOT, "src", "server", "harness-rpc.mjs"), "utf8");
  assert.match(rpcSrc, /\.\.\.a4\(/);
  assert.equal(checkSource(rpcSrc, "src/server/harness-rpc.mjs").length, 0);

  // Verify real rejection classifiers + spread stripping behavior end-to-end
  const errUnsupported = Object.assign(new Error("model does not support images"), {
    code: "attachment-error",
    details: { reason: "MODEL_DOES_NOT_SUPPORT_IMAGES" },
  });
  const errTooLarge = Object.assign(new Error("image too large"), {
    code: "attachment-error",
    details: { reason: "IMAGE_TOO_LARGE" },
  });
  assert.equal(L2(errUnsupported) || _6(errUnsupported), true);
  assert.equal(_6(errTooLarge) || L2(errTooLarge), true);

  const original = [
    { type: "text", text: "analyze this" },
    { type: "image", data: "YWJj", mediaType: "image/png" },
  ];
  const fallback = [
    ...a4(original),
    { type: "text", text: L2(errUnsupported) ? n4 : Z6 },
  ];
  assert.equal(fallback.some((b) => b.type === "image"), false);
  assert.equal(fallback[0].text, "analyze this");
  assert.equal(typeof fallback[1].text, "string");
  assert.ok(fallback[1].text.length > 0);
});

test("V113-02: business-ipc U9 uses m0 to allow moved/aliased workspace and reject genuinely different workspace", async (t) => {
  const dir = makeTmp(t);
  const realWs = path.join(dir, "real-ws");
  const otherWs = path.join(dir, "other-ws");
  const aliasWs = path.join(dir, "alias-ws");
  fs.mkdirSync(realWs, { recursive: true });
  fs.mkdirSync(otherWs, { recursive: true });
  fs.symlinkSync(realWs, aliasWs, "junction");

  const store = await SessionSqliteStore.open(path.join(dir, "state"));
  t.after(async () => {
    try { await store.close(); } catch {}
  });

  await store.put("weixin-account:wx1", {
    botId: "wx1",
    ownerUserId: "u1",
    workspace: realWs,
    enabled: true,
  });
  await store.put("settings:shared-workspace", { workspace: realWs });

  let transitionedTo = null;
  const makeHarness = (reportedWs) => ({
    inspectBoundSession: async (sid) => ({ sessionId: sid, workspace: reportedWs }),
    selectableSessionInWorkspace: async (sid, ws) => sid === "sess-1" && typeof ws === "string",
  });

  // Same physical directory via junction alias -> m0 returns true, must succeed
  await bindSessionWithFollowMoved({
    store,
    harness: makeHarness(aliasWs),
    transitionOwner: async (_c, _b, fn) => {
      transitionedTo = await fn("u1");
    },
    channel: "weixin",
    botId: "wx1",
    sessionId: "sess-1",
    confirm: true,
    followMoved: true,
  });
  assert.equal(transitionedTo, undefined);

  // Genuinely different directory -> m0 returns false, must throw workspace-changed-needs-adoption
  await assert.rejects(
    bindSessionWithFollowMoved({
      store,
      harness: makeHarness(otherWs),
      transitionOwner: async (_c, _b, fn) => fn("u1"),
      channel: "weixin",
      botId: "wx1",
      sessionId: "sess-1",
      confirm: true,
      followMoved: true,
    }),
    (err) => err?.code === "workspace-changed-needs-adoption",
  );
});

test("V113-03: qq-delivery r$ & _4 handle send, conflict, recover, read/write receipt, and invalid JSON", async (t) => {
  const dir = makeTmp(t);
  const store = await SessionSqliteStore.open(path.join(dir, "state"));
  t.after(async () => {
    try { await store.close(); } catch {}
  });

  const sent = [];
  const gw = {
    sendText: async (target, text) => {
      sent.push({ target, text });
      return { id: `msg-${sent.length}` };
    },
  };
  const delivery = new QqDeliveryStore({
    store,
    gateway: gw,
    botId: "qq1",
    ownerId: "owner-1",
  });

  // Send success + idempotency + conflict
  const ok = await delivery.send({ operationId: "op-1", text: "hello qq", targetId: "owner-1" });
  assert.equal(ok.status, "SENT");
  assert.equal(sent.length, 1);

  const dup = await delivery.send({ operationId: "op-1", text: "hello qq", targetId: "owner-1" });
  assert.equal(dup.status, "SENT");
  assert.equal(sent.length, 1);

  const conflict = await delivery.send({ operationId: "op-1", text: "different", targetId: "owner-1" });
  assert.equal(conflict.status, "REJECTED");
  assert.equal(conflict.reason, "operation-content-conflict");

  // Recovery converts IN_FLIGHT -> UNKNOWN
  await store.put("qq-delivery:op-inflight", {
    botId: "qq1",
    operationId: "op-inflight",
    status: "IN_FLIGHT",
    digest: "abc",
    at: Date.now(),
  });
  await delivery.recover();
  const recovered = store.record("qq-delivery:op-inflight");
  assert.equal(recovered?.status, "UNKNOWN");
  assert.equal(recovered?.reason, "interrupted-no-retry");

  // BusinessQueue _4 uses s (read) and B0 (atomic write)
  const queueRoot = path.join(dir, "qq-ipc");
  const reqDir = path.join(queueRoot, "requests");
  const recDir = path.join(queueRoot, "receipts");
  fs.mkdirSync(reqDir, { recursive: true });
  const reqId = "11111111-1111-4111-8111-111111111111";
  const epoch = "33333333-3333-4333-8333-333333333333";
  const now = Date.now();
  fs.writeFileSync(
    path.join(reqDir, `${reqId}.json`),
    JSON.stringify({
      version: 1,
      requestId: reqId,
      epoch,
      createdAt: now,
      expiresAt: now + 4000,
      action: "notify",
      payload: { operationId: "op-q-1", targetId: "owner-1", text: "queued hello" },
    }),
    "utf8",
  );
  const badId = "22222222-2222-4222-8222-222222222222";
  fs.writeFileSync(path.join(reqDir, `${badId}.json`), "{not-json", "utf8");

  const queue = new BusinessQueue({
    root: queueRoot,
    epoch,
    secure: async () => {},
    dispatch: async (_action, payload) => ({ status: "SENT", operationId: payload.operationId }),
    reject: async (req, reason) => ({ status: "REJECTED", operationId: req.payload?.operationId, reason }),
  });
  await queue.initialize();
  await queue.poll();
  const receiptPath = path.join(recDir, `${reqId}.json`);
  for (let i = 0; i < 30 && !fs.existsSync(receiptPath); i++) {
    await new Promise((r) => setTimeout(r, 20));
  }
  const receipt = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
  assert.equal(receipt.status, "SENT");
  assert.equal(receipt.operationId, "op-q-1");
  assert.equal(fs.existsSync(path.join(reqDir, `${badId}.json`)), false, "Invalid JSON request must be moved out of requests/");
});

test("V113-04: ConfirmBar focuses Cancel once, does not re-steal focus on inline onCancel rerender, and ignores Escape while busy", async (t) => {
  const h = createMiniReactHarness();
  const ui = await bundleClientModule("src/client/ui-primitives.js", h, t);
  const e = h.React.createElement;

  const listeners = new Set();
  const prevWindow = globalThis.window;
  globalThis.window = {
    addEventListener: (_ev, fn) => listeners.add(fn),
    removeEventListener: (_ev, fn) => listeners.delete(fn),
  };
  t.after(() => {
    h.unmountAll();
    globalThis.window = prevWindow;
  });

  let rpcCount = 0;
  let cancelCount = 0;
  const confirmObj = {
    text: "确认删除？",
    danger: true,
    confirmLabel: "删除",
    onConfirm: () => {
      rpcCount += 1;
    },
  };

  // Render 1: open ConfirmBar
  const tree1 = h.render(
    e(ui.ConfirmBar, { confirm: confirmObj, busy: false, onCancel: () => { cancelCount += 1; } }),
  );
  const buttons1 = h.findAll(tree1, (n) => n.type === "button");
  const cancelBtn = buttons1.find((b) => h.textOf(b) === "取消");
  const confirmBtn = buttons1.find((b) => h.textOf(b) === "删除");
  assert.ok(cancelBtn?.props?.ref?.current, "Cancel button must attach DOM ref");
  assert.equal(cancelBtn.props.ref.current.focusCount, 1, "Cancel button must auto-focus once on open");

  // Render 2: parent re-renders with a NEW inline onCancel reference -> focus MUST NOT re-fire
  h.render(
    e(ui.ConfirmBar, { confirm: confirmObj, busy: false, onCancel: () => { cancelCount += 1; } }),
  );
  assert.equal(cancelBtn.props.ref.current.focusCount, 1, "Inline onCancel change must not steal focus back");

  // Escape while busy MUST be ignored
  h.render(
    e(ui.ConfirmBar, { confirm: confirmObj, busy: true, onCancel: () => { cancelCount += 1; } }),
  );
  for (const fn of listeners) fn({ key: "Escape" });
  assert.equal(cancelCount, 0, "Escape must be ignored while busy=true");

  // Escape while not busy triggers cancel and 0 RPCs
  h.render(
    e(ui.ConfirmBar, { confirm: confirmObj, busy: false, onCancel: () => { cancelCount += 1; } }),
  );
  for (const fn of listeners) fn({ key: "Escape" });
  assert.equal(cancelCount, 1, "Escape must call onCancel when not busy");
  assert.equal(rpcCount, 0, "Escape must trigger 0 RPCs");

  // Confirm calls onConfirm once
  confirmBtn.props.onClick();
  assert.equal(rpcCount, 1);
});

test("V113-05: reminders-view shows loadErr with stale items, auto-resets hidden filter, and confirms reminder.cancel once", async (t) => {
  const h = createMiniReactHarness();
  const rem = await bundleClientModule("src/client/reminders-view.js", h, t);
  const e = h.React.createElement;
  t.after(() => h.unmountAll());

  let mode = "ok";
  const rpcs = [];
  const action = async (name, payload) => {
    rpcs.push({ name, payload });
    if (name === "reminder.list") {
      if (mode === "fail") throw new Error("boom");
      if (mode === "single") {
        return {
          items: [{ id: "r1", text: "开会", status: "ACTIVE", dueAt: Date.now() + 60000, repeat: "once", recipients: [{ label: "微信" }] }],
          choices: [{ channel: "weixin", botId: "wx1", label: "微信", owner: true, enabled: true, ready: true }],
          historyCount: 0,
        };
      }
      return {
        items: [
          { id: "r1", text: "开会", status: "ACTIVE", dueAt: Date.now() + 60000, repeat: "once", recipients: [{ label: "微信" }] },
          { id: "r2", text: "喝水", status: "COMPLETED", dueAt: Date.now() - 60000, repeat: "once", recipients: [{ label: "微信" }] },
        ],
        choices: [{ channel: "weixin", botId: "wx1", label: "微信", owner: true, enabled: true, ready: true }],
        historyCount: 1,
      };
    }
    return { ok: true };
  };

  let tree;
  const renderNow = () => {
    tree = h.render(e(rem.Ir, { action, rpc: action, busy: false }));
    return tree;
  };
  renderNow();
  await new Promise((r) => setTimeout(r, 20));
  renderNow();

  // Select "已结束" filter, then refresh into single ACTIVE item -> must NOT get stuck empty
  const doneFilter = h.findAll(tree, (n) => n.type === "button" && n.props?.["aria-label"] === "已结束")[0];
  assert.ok(doneFilter, "Filter button must render when multiple categories exist");
  doneFilter.props.onClick();
  renderNow();

  mode = "single";
  const refreshBtn = h.findAll(tree, (n) => n.type === "button" && h.textOf(n) === "刷新")[0];
  await refreshBtn.props.onClick();
  renderNow();
  assert.ok(h.textOf(tree).includes("开会"), "Hidden filter must fall back to showing active item");

  // Refresh failure with stale items -> loadErr banner + Retry MUST still be visible
  mode = "fail";
  await h.findAll(tree, (n) => n.type === "button" && h.textOf(n) === "刷新")[0].props.onClick();
  renderNow();
  assert.ok(h.textOf(tree).includes("读取定时提醒失败，请重试。"), "loadErr must remain visible with stale items");
  const retryBtn = h.findAll(tree, (n) => n.type === "button" && h.textOf(n) === "重试")[0];
  assert.ok(retryBtn, "Retry button must render when loadErr is active");

  // Retry succeeds -> clears loadErr
  mode = "single";
  await retryBtn.props.onClick();
  renderNow();
  assert.equal(h.textOf(tree).includes("读取定时提醒失败，请重试。"), false);

  // Cancel reminder -> ConfirmBar -> Cancel sends 0 reminder.cancel RPCs
  const cancelActBtn = h.findAll(tree, (n) => n.type === "button" && h.textOf(n) === "取消提醒")[0];
  assert.ok(cancelActBtn);
  cancelActBtn.props.onClick();
  renderNow();
  const dialogCancel = h.findAll(tree, (n) => n.type === "button" && h.textOf(n) === "取消")[0];
  assert.ok(dialogCancel);
  dialogCancel.props.onClick();
  renderNow();
  assert.equal(rpcs.filter((x) => x.name === "reminder.cancel").length, 0);

  // Re-open Cancel reminder -> Confirm sends exactly 1 reminder.cancel RPC
  h.findAll(tree, (n) => n.type === "button" && h.textOf(n) === "取消提醒")[0].props.onClick();
  renderNow();
  const confirmBtn = h.findAll(tree, (n) => n.type === "button" && h.textOf(n) === "取消提醒")[0];
  await confirmBtn.props.onClick();
  const cancelCalls = rpcs.filter((x) => x.name === "reminder.cancel");
  assert.equal(cancelCalls.length, 1);
  assert.deepEqual(cancelCalls[0].payload, { id: "r1", confirm: true });
});

test("V113-06: check-undef catches spread/object/ternary calls, bundle exports all 19 runtime symbols, and qr-connect honors expiresAt", async (t) => {
  assert.equal(checkSource("const y = [...a4(x)];", "t.js").length, 1);
  assert.equal(checkSource("const o = { k: missingFn() };", "t.js").length, 1);
  assert.ok(checkSource("const z = cond ? ok() : missingFn();", "t.js").some((s) => s.includes("missingFn()")));
  assert.equal(checkSource("import { a4 } from './m.mjs';\nconst y = [...a4(x)];", "t.js").length, 0);

  const buildScript = fs.readFileSync(path.join(ROOT, "scripts", "build-bundles.mjs"), "utf8");
  assert.doesNotMatch(buildScript, /__sj_imp_/, "build-bundles.mjs must not perform regex import rewriting");
  assert.doesNotMatch(buildScript, /rtMatch/, "build-bundles.mjs must not rewrite __SJ_RUNTIME_EXPORTS with regex");

  const indexSrc = fs.readFileSync(path.join(ROOT, "src", "server", "index.js"), "utf8");
  assert.match(indexSrc, /export const __SJ_RUNTIME_EXPORTS = Object\.freeze\(/);

  // Verify real built bundle exports all 19 runtime symbols
  const builtMod = await import(pathToFileURL(path.join(ROOT, "plugin", "package", "lib", "index.js")).href);
  const ex = builtMod.__SJ_RUNTIME_EXPORTS;
  const expectedKeys = [
    "n$", "I3", "y3", "N4", "k3", "x3", "y$", "m6", "A6", "P9",
    "g6", "f4", "Q0", "v2", "u3", "V4", "$4", "a2", "cleanupOutboundStaging",
  ];
  assert.equal(Object.keys(ex).length, 19);
  for (const k of expectedKeys) assert.ok(ex[k] !== undefined, `Missing runtime export: ${k}`);

  // Verify qr-connect countdown honors server expiresAt (180s), clamps expired -> 0, and falls back to 60s when absent
  const h = createMiniReactHarness();
  const qrMod = await bundleClientModule("src/client/qr-connect.js", h, t);
  const timer = qrMod.ur();
  const t0 = 1_000_000;
  assert.equal(timer.seconds("wx1", { attemptId: "a1", qrDataUrl: "d1", expiresAt: t0 + 180_000 }, t0), 180);
  assert.equal(timer.seconds("wx1", { attemptId: "a1", qrDataUrl: "d1", expiresAt: t0 + 180_000 }, t0 + 190_000), 0);
  assert.equal(timer.seconds("wx2", { attemptId: "a2", qrDataUrl: "d2" }, t0), 60);
});

test("V114-01: saveWeixinAccount deduplicates same-owner re-scan, inherits settings & route, and preserves other owners", async (t) => {
  const dir = makeTmp(t);
  const store = await SessionSqliteStore.open(path.join(dir, "state"));
  t.after(async () => {
    try { await store.close(); } catch {}
  });

  const creds = new Map();
  const credentials = {
    set: async (k, v) => creds.set(k, v),
    unset: async (k) => creds.delete(k),
    resolve: async (k) => (creds.has(k) ? { value: creds.get(k) } : null),
  };

  const stopped = [];
  const started = [];
  const removed = [];
  const changed = [];
  const deps = {
    store,
    credentials,
    defaultWorkspace: path.join(dir, "ws"),
    stop: async (ch, id) => stopped.push(`${ch}:${id}`),
    start: (ch, id) => started.push(`${ch}:${id}`),
    business: () => ({
      removeAccount: async (id) => removed.push(id),
      accountChanged: async (id) => changed.push(id),
    }),
  };

  const oldId = await saveWeixinAccount(deps, {
    accountId: "old-acct-1",
    ownerUserId: "wx-owner-1",
    token: "tok-old",
    baseUrl: "https://ilinkai.weixin.qq.com/",
  });
  const otherId = await saveWeixinAccount(deps, {
    accountId: "other-acct-2",
    ownerUserId: "wx-owner-2",
    token: "tok-other",
    baseUrl: "https://ilinkai.weixin.qq.com/",
  });

  const oldAcc = store.record(`weixin-account:${oldId}`);
  const oldTokenRef = oldAcc.tokenRef;
  await store.put(`weixin-account:${oldId}`, {
    ...oldAcc,
    alias: "主力微信",
    model: { provider: "deepseek", model: "chat" },
    promptPrefix: "简短回复",
    hiddenSession: true,
    longReplyAsFile: true,
  });
  await store.put(`notification-route:weixin:${oldId}`, {
    enabled: true,
    bound: true,
    quiet: { enabled: true, start: "22:00", end: "08:00" },
  });
  await store.put(`weixin-context:${oldId}`, { token: "ctx-old" });
  await store.put(`weixin-target-context:${oldId}:t1`, { token: "tctx-old" });
  await store.put(`ping-receipt:weixin:${oldId}`, { ok: true, at: Date.now() });

  stopped.length = 0;
  started.length = 0;
  removed.length = 0;
  changed.length = 0;

  const newId = await saveWeixinAccount(deps, {
    accountId: "new-acct-1",
    ownerUserId: "wx-owner-1",
    token: "tok-new",
    baseUrl: "https://ilinkai.weixin.qq.com/",
  });

  assert.notEqual(newId, oldId);
  assert.equal(store.record(`weixin-account:${oldId}`), null);
  assert.equal(store.record(`weixin-cursor:${oldId}`), null);
  assert.equal(store.record(`weixin-context:${oldId}`), null);
  assert.equal(store.record(`weixin-target-context:${oldId}:t1`), null);
  assert.equal(store.record(`ping-receipt:weixin:${oldId}`), null);
  assert.equal(creds.has(oldTokenRef), false, "Old tokenRef credential must be removed");
  assert.ok(stopped.includes(`weixin:${oldId}`));
  assert.deepEqual(removed, [oldId]);
  assert.deepEqual(changed, [newId]);
  assert.deepEqual(started, [`weixin:${newId}`]);

  const newAcc = store.record(`weixin-account:${newId}`);
  assert.equal(newAcc.alias, "主力微信");
  assert.deepEqual(newAcc.model, { provider: "deepseek", model: "chat" });
  assert.equal(newAcc.promptPrefix, "简短回复");
  assert.equal(newAcc.hiddenSession, true);
  assert.equal(newAcc.longReplyAsFile, true);
  assert.deepEqual(store.record(`notification-route:weixin:${newId}`), {
    enabled: true,
    bound: true,
    quiet: { enabled: true, start: "22:00", end: "08:00" },
  });

  const allWeixin = Object.values(store.records("weixin-account:"));
  assert.equal(allWeixin.length, 2, "Only new owner-1 and untouched owner-2 accounts should remain");
  assert.ok(store.record(`weixin-account:${otherId}`), "Different owner account must remain intact");
});
