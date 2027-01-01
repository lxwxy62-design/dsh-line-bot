import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeTmpHome } from "./helpers/common.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(HERE, "..");

test("V372-01: 多附件投递自动附加汇总回执，单附件保持兼容不附加", async (t) => {
  const { n$: SessionBridge } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "session-bridge.mjs")).href
  );
  const { x3: openStateStore } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "state-store.mjs")).href
  );

  const workDir = makeTmpHome(".dsh-lb-v372-art-");
  const wsDir = path.join(workDir, "ws");
  const intRoot = path.join(workDir, "integrations");
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(intRoot, { recursive: true });

  let opened = null;
  t.after(async () => {
    try {
      await opened?.close?.();
    } catch {}
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const sentTexts = [];
  let turnArtifacts = [];
  let turnReply = "ok";

  const mockHarness = {
    async sessionExists() {
      return true;
    },
    async createSession() {
      return "sess-v372-art";
    },
    async ask(_sid, _prompt, opts) {
      opts.onAccepted?.();
      for (const art of turnArtifacts) {
        await opts.onArtifact?.(art);
      }
      return turnReply;
    },
  };

  opened = await openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: mockHarness,
    defaultQqWorkspace: wsDir,
  });

  const bridge = new SessionBridge({
    store: opened.store,
    harness: mockHarness,
    send: async (_msg, text) => {
      sentTexts.push(text);
    },
    sendFile: async (_msg, file) => {
      if (file.fileName === "three.xlsx") {
        throw Object.assign(Error("qq-not-connected"), { code: "qq-not-connected" });
      }
      return { status: "submitted" };
    },
    policy: () => ({ ownerId: "u1" }),
    workspace: () => wsDir,
  });

  const makeMsg = (id) => ({
    channel: "weixin",
    botId: "wx1",
    scope: "direct",
    conversationId: "u1",
    senderId: "u1",
    messageId: id,
    text: `run-${id}`,
    contextToken: `ctx-${id}`,
  });

  // 1 份附件：不附加多附件汇总回执
  turnArtifacts = [{ fileName: "one.pdf", bytes: Buffer.from("pdf-1"), mediaType: "application/pdf" }];
  turnReply = "单文件处理完毕";
  const r1 = await bridge.accept(makeMsg("m1"));
  assert.equal(r1.status, "replied");
  assert.equal(sentTexts.at(-1), "单文件处理完毕");
  assert.equal(sentTexts.at(-1).includes("附件回传汇总"), false);

  // 2 份附件（1 成功 + 1 失败）：末尾追加汇总回执与待桌面查看清单
  turnArtifacts = [
    { fileName: "two.pdf", bytes: Buffer.from("pdf-2"), mediaType: "application/pdf" },
    { fileName: "three.xlsx", bytes: Buffer.from("xlsx-3"), mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  ];
  turnReply = "全部处理完成";
  const r2 = await bridge.accept(makeMsg("m2"));
  assert.equal(r2.status, "replied");
  const finalMsg = sentTexts.at(-1);
  assert.ok(finalMsg.startsWith("全部处理完成"));
  assert.ok(finalMsg.includes("📎 附件回传汇总：共 2 份（已提交 1 份，未确认 1 份）；待桌面端查看：three.xlsx"));
});

test("V372-02: 长会话轮数递增、新会话重置与 ChannelManager.status() 透出", async (t) => {
  const { n$: SessionBridge, Q0: bindingKey } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "session-bridge.mjs")).href
  );
  const { ChannelManager } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "channel-manager.mjs")).href
  );
  const { x3: openStateStore } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "state-store.mjs")).href
  );

  const workDir = makeTmpHome(".dsh-lb-v372-turns-");
  const wsDir = path.join(workDir, "ws");
  const intRoot = path.join(workDir, "integrations");
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(intRoot, { recursive: true });

  let opened = null;
  let manager = null;
  t.after(async () => {
    try {
      await manager?.close?.();
    } catch {}
    try {
      await opened?.close?.();
    } catch {}
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  let seq = 0;
  const mockHarness = {
    async sessionExists() {
      return true;
    },
    async createSession() {
      seq += 1;
      return `sess-turns-${seq}`;
    },
    async ask(_sid, prompt, opts) {
      opts.onAccepted?.();
      return `ok:${prompt}`;
    },
  };

  opened = await openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: mockHarness,
    defaultQqWorkspace: wsDir,
  });

  await opened.store.put("weixin-account:wx1", {
    botId: "wx1",
    accountId: "wx-acc-turns",
    baseUrl: "https://ilinkai.weixin.qq.com",
    tokenRef: "SJ_WEIXIN_REWRITE_00000000000000000000000000000002",
    workspace: wsDir,
    ownerUserId: "u1",
    enabled: false,
  });

  manager = new ChannelManager({
    store: opened.store,
    harness: mockHarness,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    defaultWorkspace: wsDir,
    businessRoot: path.join(intRoot, "shuangjin-weixin", "business-bridge"),
    businessTaskRoot: path.join(intRoot, "shuangjin-weixin", "tasks"),
  });

  const bridge = new SessionBridge({
    store: opened.store,
    harness: mockHarness,
    send: async () => {},
    policy: () => ({ ownerId: "u1" }),
    workspace: () => wsDir,
  });

  const msg = (id) => ({
    channel: "weixin",
    botId: "wx1",
    scope: "direct",
    conversationId: "u1",
    senderId: "u1",
    messageId: id,
    text: `q-${id}`,
    contextToken: `ctx-${id}`,
  });

  const bKey = bindingKey(msg("k"));

  await bridge.accept(msg("t1"));
  assert.equal(opened.store.record(`task-status:${bKey}`).sessionTurns, 1);
  assert.equal(manager.status().bots[0].taskStatus.sessionTurns, 1);

  await bridge.accept(msg("t2"));
  assert.equal(opened.store.record(`task-status:${bKey}`).sessionTurns, 2);
  assert.equal(manager.status().bots[0].taskStatus.sessionTurns, 2);

  await bridge.transitionBinding(msg("reset"), (key) => opened.store.removeBinding(key));
  await bridge.accept(msg("t3"));
  assert.equal(opened.store.record(`task-status:${bKey}`).sessionId, "sess-turns-2");
  assert.equal(opened.store.record(`task-status:${bKey}`).sessionTurns, 1);
  assert.equal(manager.status().bots[0].taskStatus.sessionTurns, 1);
});
