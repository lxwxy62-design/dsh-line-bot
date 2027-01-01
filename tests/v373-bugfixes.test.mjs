import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeTmpHome } from "./helpers/common.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(HERE, "..");

test("V373-01: 历史无 explicit 标记的 enabled=false 通知路由严格保持关闭，不再误推 QQ 消息", async (t) => {
  const { ChannelManager } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "channel-manager.mjs")).href
  );
  const { x3: openStateStore } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "state-store.mjs")).href
  );
  const { createDesktopNotificationBridge } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "v335-desktop-notify.mjs")).href
  );

  const workDir = makeTmpHome(".dsh-lb-v373-01-");
  const wsDir = path.join(workDir, "ws");
  const intRoot = path.join(workDir, "integrations");
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(intRoot, { recursive: true });

  let opened = null;
  let manager = null;
  let notifyBridge = null;
  t.after(async () => {
    try {
      notifyBridge?.dispose?.();
    } catch {}
    try {
      await manager?.close?.();
    } catch {}
    try {
      await opened?.close?.();
    } catch {}
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  opened = await openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });

  await opened.store.put("qq-account:qq1", {
    botId: "qq1",
    appId: "100001",
    secretRef: "SJ_QQ_REWRITE_00000000000000000000000000000001",
    workspace: wsDir,
    ownerId: "qq-owner-1",
    enabled: true,
  });

  // 模拟真实历史记录：enabled=false 但没有 explicit 字段
  await opened.store.put("notification-route:qq:qq1", {
    enabled: false,
    quiet: { enabled: false, start: "22:00", end: "08:00" },
    mergeSeconds: 30,
    minDurationSeconds: 15,
    multiChannelMode: "primary-fallback",
    events: { completed: true, failed: true, decision: true, progress: false, unclassified: false },
  });

  manager = new ChannelManager({
    store: opened.store,
    harness: {},
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    defaultWorkspace: wsDir,
    businessRoot: path.join(intRoot, "shuangjin-weixin", "business-bridge"),
    businessTaskRoot: path.join(intRoot, "shuangjin-weixin", "tasks"),
  });

  const targets = manager.desktopNotifyTargets();
  const qqTarget = targets.find((x) => x.channel === "qq" && x.botId === "qq1");
  assert.ok(qqTarget, "应返回 QQ 路由配置项");
  assert.equal(qqTarget.route.enabled, false, "无 explicit 的 enabled=false 必须保持 false");

  let qqSentCount = 0;
  let controlSentCount = 0;
  let sessionListener = null;
  notifyBridge = createDesktopNotificationBridge({
    ctx: {
      on: (ev, fn) => {
        if (ev === "session/event") sessionListener = fn;
        return () => {};
      },
    },
    getManager: () => ({
      desktopNotifyTargets: () => [
        ...manager.desktopNotifyTargets().map((x) => ({
          ...x,
          ready: true,
          send: async () => {
            qqSentCount += 1;
          },
        })),
        {
          channel: "weixin",
          botId: "wx-ctrl",
          ready: true,
          route: { enabled: true, bound: true, minDurationSeconds: 0, multiChannelMode: "all" },
          send: async () => {
            controlSentCount += 1;
          },
          store: opened.store,
        },
      ],
    }),
    isChannelOwnedSession: () => false,
    now: () => 1_700_000_000_000,
    minCompletedMs: 0,
  });

  const fakeSession = { id: "desk-sess-1", header: { id: "desk-sess-1", cwd: wsDir, title: "桌面测试" } };
  sessionListener(fakeSession, { type: "turn/start", data: { turn: 1 }, time: 1_700_000_000_000 });
  sessionListener(fakeSession, { type: "tool/call", data: {}, time: 1_700_000_001_000 });
  sessionListener(fakeSession, { type: "turn/end", data: { turn: 1, reason: { kind: "completed" } }, time: 1_700_000_020_000 });
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(controlSentCount, 1, "对照通道应正常收到完成通知，确保 dispatch 真正执行");
  assert.equal(qqSentCount, 0, "QQ 通知已关闭时桌面任务完成不得发送消息");
});

test("V373-02: groupUnattachedSessions 严格遵守白名单与排除集，不拉回静默会话也不误吸外部会话", async () => {
  const { groupUnattachedSessions } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "v340-features.mjs")).href
  );

  const sharedWs = path.join("D:", "Workspaces", "line-bot");
  const attached = [];

  const res = await groupUnattachedSessions({
    harness: {
      listSessionsForGrouping: async () => ({
        sessions: [
          { sessionId: "sess-bot-visible", cwd: sharedWs },
          { sessionId: "sess-bot-hidden", cwd: sharedWs },
          { sessionId: "sess-external-jiarun", cwd: sharedWs },
        ],
      }),
    },
    registry: {
      list: () => [
        {
          id: "ws-1",
          path: sharedWs,
          sessionIds: [],
          attachSession: async (sid) => {
            attached.push(sid);
          },
        },
      ],
    },
    samePath: (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(),
    allowedSessionIds: ["sess-bot-visible", "sess-bot-hidden"],
    excludeSessionIds: ["sess-bot-hidden"],
  });

  assert.equal(res.ready, true);
  assert.equal(res.error, "");
  assert.equal(res.moved, 1);
  assert.deepEqual(attached, ["sess-bot-visible"]);
});

test("V373-03: HarnessRpcClient 仅接管白名单中的可见会话，跳过同工作区静默后台会话", async (t) => {
  const { HarnessRpcClient } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "harness-rpc.mjs")).href
  );

  const workDir = makeTmpHome(".dsh-lb-v373-03-");
  const ungroupedDir = path.join(workDir, "line bot");
  fs.mkdirSync(ungroupedDir, { recursive: true });

  t.after(() => {
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const adopted = [];
  let seq = 0;
  const fakeApiProxy = {
    host: {
      describe: async ({ rpcId }) => ({ type: "server-response", rpcId, result: { ok: true, value: { version: "1.0.0" } } }),
    },
    workspace: {
      list: async ({ rpcId }) => ({
        type: "server-response",
        rpcId,
        result: { ok: true, value: { items: [{ workspaceId: "ws-ungrouped", path: ungroupedDir, sessionIds: [] }] } },
      }),
      create: async ({ rpcId, payload }) => ({
        type: "server-response",
        rpcId,
        result: { ok: true, value: { workspace: { workspaceId: "ws-ungrouped", path: payload.path } } },
      }),
    },
    sessions: {
      create: async ({ rpcId }) => {
        seq += 1;
        return {
          type: "server-response",
          rpcId,
          result: { ok: true, value: { sessionId: seq === 1 ? "sid-hidden" : "sid-visible" } },
        };
      },
      list: async ({ rpcId }) => ({
        type: "server-response",
        rpcId,
        result: {
          ok: true,
          value: {
            items: [
              { sessionId: "sid-hidden", cwd: ungroupedDir },
              { sessionId: "sid-normal-orphan", cwd: ungroupedDir },
            ],
          },
        },
      }),
      adopt: async ({ rpcId, payload }) => {
        adopted.push(payload.sessionId);
        return { type: "server-response", rpcId, result: { ok: true, value: {} } };
      },
    },
  };

  const client = new HarnessRpcClient({
    apiProxy: fakeApiProxy,
    interactionScope: {},
    workspace: ungroupedDir,
    ungroupedWorkspace: ungroupedDir,
  });

  const hiddenSid = await client.createSession({ workspace: ungroupedDir, hiddenSession: true });
  assert.equal(hiddenSid, "sid-hidden");

  const visibleSid = await client.createSession({ workspace: ungroupedDir, allowedSessionIds:new Set(["sid-hidden","sid-normal-orphan"]) });
  assert.equal(visibleSid, "sid-visible");

  assert.deepEqual(adopted, ["sid-normal-orphan"], "即使在归组白名单内也必须跳过静默会话 sid-hidden");
});
