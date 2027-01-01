import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeTmpHome } from "./helpers/common.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(HERE, "..");

test("ZC-01: SessionBridge promptPrefix 仅在会话首轮（或前置词变更/新会话时）注入", async (t) => {
  const { n$: SessionBridge } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "session-bridge.mjs")).href
  );
  const { x3: openStateStore } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "state-store.mjs")).href
  );

  const workDir = makeTmpHome(".dsh-lb-v371-zc01-");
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

  let nextSid = 0;
  const createdCalls = [];
  const askCalls = [];
  const sentReplies = [];
  let activePrefix = "请先给结论";

  const mockHarness = {
    async sessionExists() {
      return true;
    },
    async createSession(opts) {
      createdCalls.push(opts);
      nextSid += 1;
      return `sess-zc01-${nextSid}`;
    },
    async ask(sessionId, prompt, opts) {
      askCalls.push({ sessionId, prompt, hasPrefix: Object.hasOwn(opts, "promptPrefix"), promptPrefix: opts.promptPrefix });
      opts.onAccepted?.();
      return `reply:${prompt}`;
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
    send: async (msg, text) => {
      sentReplies.push({ senderId: msg.senderId, text });
    },
    policy: () => ({ ownerId: "user-1" }),
    workspace: () => wsDir,
    promptPrefix: () => activePrefix,
  });

  const makeMsg = (id, senderId = "user-1") => ({
    channel: "weixin",
    botId: "wx1",
    scope: "direct",
    conversationId: senderId,
    senderId,
    messageId: id,
    text: `hello-${id}`,
    contextToken: `ctx-${id}`,
  });

  const r1 = await bridge.accept(makeMsg("m1"));
  assert.equal(r1.status, "replied");
  assert.equal(askCalls[0].hasPrefix, true);
  assert.equal(askCalls[0].promptPrefix, "请先给结论");

  const r2 = await bridge.accept(makeMsg("m2"));
  assert.equal(r2.status, "replied");
  assert.equal(askCalls[1].sessionId, askCalls[0].sessionId);
  assert.equal(askCalls[1].hasPrefix, false);
  assert.equal(askCalls[1].promptPrefix, undefined);

  activePrefix = "改为三点要点";
  const r3 = await bridge.accept(makeMsg("m3"));
  assert.equal(r3.status, "replied");
  assert.equal(askCalls[2].sessionId, askCalls[0].sessionId);
  assert.equal(askCalls[2].hasPrefix, true);
  assert.equal(askCalls[2].promptPrefix, "改为三点要点");

  const r4 = await bridge.accept(makeMsg("m4"));
  assert.equal(r4.status, "replied");
  assert.equal(askCalls[3].sessionId, askCalls[0].sessionId);
  assert.equal(askCalls[3].hasPrefix, false);

  await bridge.transitionBinding(makeMsg("reset"), (key) => opened.store.removeBinding(key));
  const r5 = await bridge.accept(makeMsg("m5"));
  assert.equal(r5.status, "replied");
  assert.notEqual(askCalls[4].sessionId, askCalls[0].sessionId);
  assert.equal(askCalls[4].hasPrefix, true);
  assert.equal(askCalls[4].promptPrefix, "改为三点要点");

  const r6 = await bridge.accept(makeMsg("m6"));
  assert.equal(r6.status, "replied");
  assert.equal(askCalls[5].sessionId, askCalls[4].sessionId);
  assert.equal(askCalls[5].hasPrefix, false);
  assert.equal(sentReplies.length, 6);
});

test("ZC-02: hiddenSession RPC、持久化及仅传 { cwd } 隐身创建会话", async (t) => {
  const { HarnessRpcClient } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "harness-rpc.mjs")).href
  );
  const { n$: SessionBridge } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "session-bridge.mjs")).href
  );
  const { ChannelManager } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "channel-manager.mjs")).href
  );
  const { x3: openStateStore } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "state-store.mjs")).href
  );

  const workDir = makeTmpHome(".dsh-lb-v371-zc02-");
  const wsDir = path.join(workDir, "ws");
  const ungroupedDir = path.join(workDir, "line bot");
  const intRoot = path.join(workDir, "integrations");
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(ungroupedDir, { recursive: true });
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

  const rpcPayloads = [];
  let wsListCalls = 0;
  const fakeApiProxy = {
    host: {
      describe: async ({ rpcId }) => ({ type: "server-response", rpcId, result: { ok: true, value: { version: "1.0.0" } } }),
    },
    workspace: {
      list: async ({ rpcId }) => {
        wsListCalls += 1;
        return {
          type: "server-response",
          rpcId,
          result: { ok: true, value: { items: [{ workspaceId: "ws-id-1", path: wsDir, sessionIds: [] }] } },
        };
      },
      create: async ({ rpcId, payload }) => ({
        type: "server-response",
        rpcId,
        result: { ok: true, value: { workspace: { workspaceId: "ws-id-created", path: payload.path } } },
      }),
    },
    sessions: {
      create: async ({ rpcId, payload }) => {
        rpcPayloads.push(payload);
        return { type: "server-response", rpcId, result: { ok: true, value: { sessionId: `sid-${rpcPayloads.length}` } } };
      },
    },
  };

  const rpcClient = new HarnessRpcClient({
    apiProxy: fakeApiProxy,
    interactionScope: {},
    workspace: wsDir,
    ungroupedWorkspace: ungroupedDir,
  });

  const hiddenWs = path.join(workDir, "hidden-ws");
  const hiddenSid = await rpcClient.createSession({ workspace: hiddenWs, hiddenSession: true });
  assert.equal(hiddenSid, "sid-1");
  assert.equal(fs.existsSync(hiddenWs), true);
  assert.deepEqual(rpcPayloads[0], { cwd: hiddenWs });
  assert.equal(Object.hasOwn(rpcPayloads[0], "workspaceId"), false);
  assert.equal(wsListCalls, 0);

  const visibleSid = await rpcClient.createSession({ workspace: wsDir });
  assert.equal(visibleSid, "sid-2");
  assert.deepEqual(rpcPayloads[1], { workspaceId: "ws-id-1" });

  opened = await openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: rpcClient,
    defaultQqWorkspace: wsDir,
  });

  let bridgeHiddenFlag = false;
  const createdByBridge = [];
  const bridge = new SessionBridge({
    store: opened.store,
    harness: {
      async sessionExists() {
        return true;
      },
      async createSession(opts) {
        createdByBridge.push(opts);
        return `bridge-sid-${createdByBridge.length}`;
      },
      async ask(_sid, _prompt, opts) {
        opts.onAccepted?.();
        return "ok";
      },
    },
    send: async () => {},
    policy: () => ({ ownerId: "u1" }),
    workspace: () => wsDir,
    hiddenSession: () => bridgeHiddenFlag,
  });

  await bridge.accept({
    channel: "qq",
    botId: "qq1",
    scope: "direct",
    conversationId: "u1",
    senderId: "u1",
    messageId: "msg-vis",
    text: "hi",
  });
  assert.equal(Object.hasOwn(createdByBridge[0], "hiddenSession"), false);

  bridgeHiddenFlag = true;
  await bridge.transitionBinding(
    { channel: "qq", botId: "qq1", scope: "direct", conversationId: "u1", senderId: "u1" },
    (key) => opened.store.removeBinding(key),
  );
  await bridge.accept({
    channel: "qq",
    botId: "qq1",
    scope: "direct",
    conversationId: "u1",
    senderId: "u1",
    messageId: "msg-hid",
    text: "hi2",
  });
  assert.equal(createdByBridge[1].hiddenSession, true);

  await opened.store.put("weixin-account:wx1", {
    botId: "wx1",
    accountId: "wx-acc-1",
    baseUrl: "https://ilinkai.weixin.qq.com",
    tokenRef: "SJ_WEIXIN_REWRITE_00000000000000000000000000000001",
    workspace: wsDir,
    ownerUserId: "u1",
    enabled: false,
  });

  manager = new ChannelManager({
    store: opened.store,
    harness: rpcClient,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    defaultWorkspace: wsDir,
    businessRoot: path.join(intRoot, "shuangjin-weixin", "business-bridge"),
    businessTaskRoot: path.join(intRoot, "shuangjin-weixin", "tasks"),
  });

  assert.equal(manager.status().bots[0].hiddenSession, false);

  const s1 = await manager.call("bot.hidden-session", {
    channel: "weixin",
    botId: "wx1",
    hiddenSession: true,
  });
  assert.equal(s1.bots[0].hiddenSession, true);
  assert.equal(opened.store.record("weixin-account:wx1").hiddenSession, true);

  const s2 = await manager.call("bot.hidden-session", {
    channel: "weixin",
    botId: "wx1",
    hiddenSession: false,
  });
  assert.equal(s2.bots[0].hiddenSession, false);
  assert.equal(Object.hasOwn(opened.store.record("weixin-account:wx1"), "hiddenSession"), false);

  await assert.rejects(
    () => manager.call("bot.hidden-session", { channel: "weixin", botId: "wx1", hiddenSession: "yes" }),
    (err) => err?.code === "invalid-request",
  );
});

test("ZC-03: Cordis 异步延迟 inject(sessionController/tools/workspaceRegistry) 完整就绪并零异常卸载", async (t) => {
  const pluginMod = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "index.js")).href
  );

  const workDir = makeTmpHome(".dsh-lb-v371-zc03-");
  const dshHome = path.join(workDir, "dsh-home");
  fs.mkdirSync(dshHome, { recursive: true });
  const prevHome = process.env.DSH_HOME;
  process.env.DSH_HOME = dshHome;

  const routes = new Map();
  const registeredTools = [];
  const effectCleanups = [];
  const timers = [];

  t.after(async () => {
    for (const id of timers) clearTimeout(id);
    for (const factory of effectCleanups.reverse()) {
      const cleanup = typeof factory === "function" ? factory() : null;
      if (typeof cleanup === "function") await cleanup();
    }
    if (prevHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = prevHome;
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const ctx = {
    connection: {
      fetch: {
        register: (route) => {
          routes.set(route.path, route);
          return () => routes.delete(route.path);
        },
      },
    },
    typertGateway: { invoke: async () => ({}), stream: async function* () {} },
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    sessionController: { cancel: () => ({ accepted: false }), on: () => () => {} },
    workspaceController: {},
    systemPrompt: { context: () => () => {} },
    tools: {
      register: (toolDef) => {
        registeredTools.push(toolDef?.name || "unnamed");
        return () => {};
      },
    },
    workspaceRegistry: {
      list: async () => [],
      get: () => null,
    },
    effect: (fn) => {
      effectCleanups.push(fn);
    },
    inject: (deps, cb) =>
      new Promise((resolve, reject) => {
        const delay = deps.includes("workspaceRegistry")
          ? 25
          : deps.includes("tools")
            ? 15
            : 5;
        const tId = setTimeout(async () => {
          try {
            resolve(await cb(ctx));
          } catch (err) {
            reject(err);
          }
        }, delay);
        timers.push(tId);
      }),
  };

  await pluginMod.apply(ctx);

  const rpcRoute = routes.get("/api/shuangjin-weixin");
  assert.ok(rpcRoute, "HTTP RPC 路由应已注册");

  let readyStatus = null;
  for (let i = 0; i < 60; i++) {
    const req = new Request("http://localhost/api/shuangjin-weixin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "client-request",
        rpcId: `zc03-${i}`,
        method: "shuangjin-weixin",
        payload: { method: "status", payload: {} },
      }),
    });
    const resp = await rpcRoute.fetch(req);
    const json = await resp.json();
    if (json?.result?.ok && !json.result.value?.startupError) {
      readyStatus = json.result.value;
      break;
    }
    await new Promise((r) => setTimeout(r, 40));
  }

  assert.ok(readyStatus, "异步 inject 后插件应在 2.4s 内进入就绪状态");
  assert.ok(Array.isArray(readyStatus.bots));
  assert.ok(registeredTools.length >= 1, "异步 tools inject 应完成工具注册");
});
