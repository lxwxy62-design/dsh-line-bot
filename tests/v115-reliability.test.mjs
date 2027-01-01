import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import fs from "node:fs";
import os from "node:os";
import { SessionSqliteStore } from "../src/server/session-storage.mjs";
import {
  saveWeixinAccount,
  ChannelManager,
} from "../src/server/channel-manager.mjs";
import {
  Q4 as Notifications,
  u3 as defaults,
} from "../src/server/notification-policy.mjs";
import { O4 as Reminders } from "../src/server/reminder-scheduler.mjs";
import { Q0 as key, n$ as Bridge } from "../src/server/session-bridge.mjs";
import { h2 as restore } from "../src/server/delivery-targets.mjs";
import { M4 as Backups } from "../src/server/backup-manager.mjs";
import { WeixinRuntime } from "../src/server/weixin-channel.mjs";
import { N4 as Gateway } from "../src/server/qq-channel.mjs";
import { createDesktopNotificationBridge } from "../src/server/v335-desktop-notify.mjs";
import { HarnessRpcClient } from "../src/server/harness-rpc.mjs";
import {
  recordRuntimeFault,
  clearRuntimeFaults,
  getRecentRuntimeFaults,
} from "../src/server/shared-utils.mjs";
import { q4 } from "../src/server/diagnostic-report.mjs";

const workspace = import.meta.dirname,
  baseUrl = "https://weixin.qq.com/";
const msg = (botId, messageId = "1", owner = "owner") => ({
  channel: "weixin",
  botId,
  scope: "direct",
  conversationId: owner,
  senderId: owner,
  messageId,
  text: "test",
});
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
function deferred() {
  let done;
  const promise = new Promise((resolve) => {
    done = resolve;
  });
  return { promise, done };
}
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await sleep(5);
  }
  assert.fail("condition not met");
}
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT);
    INSERT INTO metadata VALUES('format','dsh-channel-sqlite-v1');
    CREATE TABLE bindings(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE seen(sequence INTEGER PRIMARY KEY,key TEXT UNIQUE,value TEXT,status TEXT);
    CREATE TABLE records(key TEXT PRIMARY KEY,value TEXT);`);
  const store = new SessionSqliteStore(
    null,
    import.meta.filename,
    {},
    { verify() {}, async release() {} },
    db,
    DatabaseSync,
  );
  t.after(() => store.close());
  const credentials = {
    async set() {},
    async unset() {},
    async resolve() {
      throw Error("offline");
    },
  };
  const opts = {
    store,
    credentials,
    defaultWorkspace: workspace,
    businessRoot: workspace,
    api: {},
    harness: {},
  };
  const wx = (accountId, ownerUserId = "owner", deps = {}) =>
    saveWeixinAccount(
      {
        ...opts,
        stop: async () => {},
        start: () => {},
        business: () => null,
        ...deps,
      },
      { accountId, ownerUserId, baseUrl, token: randomUUID() },
    );
  const manager = new ChannelManager(opts);
  t.after(() => manager.close());
  let now = Date.now();
  const sent = [];
  const accounts = () =>
    manager.desktopNotifyTargets().map((a) => ({
      ...a,
      ready: true,
      send: async () => {
        sent.push(a.botId);
        return {};
      },
    }));
  const policy = new Notifications({ store, accounts, policy: () => null });
  const scheduler = new Reminders({
    store,
    accounts,
    settings: (c, id) => policy.settings(c, id),
    now: () => now,
  });
  const schedule = async (ids, repeat = "once") =>
    (
      await scheduler.create({
        requestId: randomUUID(),
        confirm: true,
        text: "testing",
        dueAt: now + 10000,
        repeat,
        recipients: ids.map((botId) => ({ channel: "weixin", botId })),
      })
    ).createdId;
  const bridge = (extra = {}) =>
    new Bridge({
      store,
      policy: () => ({ ownerId: "owner" }),
      workspace: () => workspace,
      send: async () => {},
      harness: {
        createSession: async () => "session",
        inspectBoundSession: async (sessionId) => ({ sessionId, workspace }),
        ask: async () => "ok",
      },
      ...extra,
    });
  return {
    db,
    store,
    manager,
    opts,
    wx,
    sent,
    accounts,
    policy,
    scheduler,
    schedule,
    bridge,
    advance: () => (now += 11000),
  };
}
test("115 P1-01 real route validation, session migration and desktop dispatch after rescan", async (t) => {
  const f = fixture(t),
    old = await f.wx("prior");
  await f.store.setBinding(key(msg(old)), "original", { workspace });
  await f.policy.configure({ channel: "weixin", botId: old, ...defaults() });
  const next = await f.wx("next");
  assert.equal(f.policy.settings("weixin", next).bound, true);
  assert.equal(f.store.binding(key(msg(next))).sessionId, "original");
  assert.equal(f.store.binding(key(msg(old))), null);
  const d = createDesktopNotificationBridge({
    getManager: () => ({ desktopNotifyTargets: f.accounts }),
  });
  d.observeEvent(
    { id: "desktop" },
    { type: "turn/end", data: { turn: 1, reason: { kind: "completed" } } },
  );
  await d.flush();
  d.dispose();
  assert.deepEqual(f.sent, [next]);
  await f.policy.configure({
    channel: "weixin",
    botId: next,
    ...defaults(),
    enabled: false,
  });
  const disabled = await f.wx("disabled");
  assert.equal(f.policy.settings("weixin", disabled).enabled, false);
  await f.store.put("notification-route:weixin:" + disabled, {
    enabled: true,
    binding: "stale",
  });
  assert.equal(f.policy.settings("weixin", await f.wx("last")).bound, false);
});
test("115 P1-02 redirect without identity never reuses first account and rejects different owner", async (t) => {
  const f = fixture(t),
    a = await f.wx("a"),
    b = await f.wx("b", "owner2");
  let issued = 0;
  const api = {
    beginLogin: async () => ({ qrcode: String(++issued), qrUrl: "demo" }),
    pollLogin: async ({ qrcode }) =>
      qrcode === "1"
        ? { status: "binded_redirect" }
        : {
            status: "confirmed",
            ilink_user_id: "owner",
            ilink_bot_id: "a",
            bot_token: randomUUID(),
          },
    notifyStart: async () => {
      throw Object.assign(Error(), { code: "weixin-stale-token" });
    },
    notifyStop: async () => {},
  };
  const m = new ChannelManager({
    ...f.opts,
    api,
    credentials: {
      ...f.opts.credentials,
      resolve: async () => ({ value: randomUUID() }),
    },
    encodeQr: async () => "data:image/png;base64,QQ==",
  });
  t.after(() => m.close());
  await m.call("bot.reconnect", { channel: "weixin", botId: a });
  await until(
    () =>
      m.status().bots.find((x) => x.botId === a).error === "weixin-stale-token",
  );
  await m.call("weixin.scan.start", { botId: b });
  await until(() => m.status().weixinScan.state === "failed");
  assert.equal(m.status().weixinScan.error, "weixin-account-mismatch");
  assert.equal(issued, 2);
  assert.equal(m.status().bots.length, 2);
});
test("115 P1-03 shared workspace busy guard and approval identity recheck", async (t) => {
  const f = fixture(t),
    id = await f.wx("a"),
    ready = deferred(),
    finish = deferred();
  await f.store.put("settings:shared-workspace", { workspace });
  let approved = false;
  const bridge = f.bridge({
    harness: {
      createSession: async () => "S",
      ask: async (sessionId, _, o) => {
        o.onAccepted();
        await o.onInteraction({
          kind: "approval",
          rpcId: "rpc",
          sessionId,
          payload: {
            type: "approval/requested",
            sessionId,
            approvalId: "op",
            callId: "call",
            toolName: "demo",
          },
          toolCall: { callId: "call", name: "demo", arguments: {} },
          respond: async (r) => {
            approved = r.value?.outcome === "allowed-once";
          },
        });
        ready.done();
        await finish.promise;
        return "ok";
      },
    },
  });
  const run = await bridge.enqueue(msg(id));
  await ready.promise;
  try {
    await assert.rejects(
      f.manager.call("bot.workspace", {
        channel: "weixin",
        botId: id,
        workspace: join(workspace, "helpers"),
      }),
      { code: "workspace-active-task" },
    );
    await f.store.setBinding(key(msg(id)), "replacement", { workspace });
    await bridge.accept({ ...msg(id, "2"), text: "yes" });
    assert.equal(approved, false);
  } finally {
    finish.done();
    await run.task;
  }
});
function gateway(t) {
  const bots = [],
    seen = [];
  const gateway = new Gateway({
    reconnectDelayMs: 5,
    createBot: () => {
      const b = new EventEmitter(),
        socket = new EventEmitter();
      socket.readyState = 1;
      b.gateway = { currentWs: socket };
      b.stops = 0;
      b.start = async (signal) => {
        b.signal = signal;
        b.emit("ready");
        return new Promise((ok) => (b.done = ok));
      };
      b.stop = () => {
        b.stops++;
        b.done?.();
      };
      b.sendText = async () => ({ id: "mock" });
      bots.push(b);
      return b;
    },
    onMessage: async (m) => {
      seen.push(m.messageId);
    },
  });
  t.after(() => gateway.close());
  return { gateway, bots, seen };
}
test("115 P1-04 socket-only close, resume, wake, stale generation and terminal close", async (t) => {
  const { gateway: g, bots, seen } = gateway(t);
  await g.start({ appId: "test", appSecret: randomUUID() });
  bots[0].gateway.currentWs.emit("close", 1000);
  assert.equal(g.snapshot().connected, false);
  await until(() => bots.length === 2 && g.snapshot().connected);
  bots[1].emit("error", new Error());
  bots[1].emit("message", null, { messageId: "accepted" });
  await until(() => seen.length === 1);
  assert.ok(g.snapshot().lastResumedAt);
  bots[1].emit("error", new Error());
  g.wake({ forceIfStale: true });
  await until(() => bots.length === 3 && g.snapshot().connected);
  assert.equal(bots[1].signal.aborted, true);
  bots[1].emit("message", null, { messageId: "stale" });
  bots[2].gateway.currentWs.emit("close", 4914);
  assert.equal(g.snapshot().error, "qq-permission-denied");
  await g.close();
  assert.deepEqual(
    bots.map((b) => b.stops),
    [1, 1, 1],
  );
  assert.deepEqual(seen, ["accepted"]);
});
test("115 P1-05 default adoption denied, filtered adoption only for owned visible sessions", async () => {
  const client = new HarnessRpcClient({ apiProxy: {}, workspace }),
    result = [];
  client.workspaceId = async () => "w";
  client.rpc = async (method, payload) => {
    if (method === "session.list")
      return {
        items: ["visible", "private", "external", "archived", "child"].map(
          (sessionId) => ({
            sessionId,
            cwd: workspace,
            origin: sessionId === "child" ? "subagent" : undefined,
          }),
        ),
      };
    if (method === "workspace.list")
      return { items: [], archivedSessionIds: ["archived"] };
    if (method === "session.adopt") {
      result.push(payload.sessionId);
      return {};
    }
    assert.fail(method);
  };
  assert.equal(await client.adoptWorkspaceSessions(workspace), 0);
  await client.adoptWorkspaceSessions(workspace, {
    allowedSessionIds: new Set(["visible", "private", "child", "archived"]),
    excludeSessionIds: new Set(["private"]),
  });
  assert.deepEqual(result, ["visible"]);
});
test("115 P1-06 remove pauses single route, keeps peers, reauth migrates active reminders", async (t) => {
  const f = fixture(t),
    a = await f.wx("one"),
    b = await f.wx("two", "other");
  const single = await f.schedule([a]),
    multi = await f.schedule([a, b]);
  await f.manager.call("bot.remove", {
    channel: "weixin",
    botId: a,
    confirm: true,
  });
  await f.wx("one");
  const task = (id) => f.store.record("reminder-schedule:" + id);
  assert.equal(task(single).status, "PAUSED");
  assert.ok(task(single).needsRebind);
  await f.scheduler.resumeAll({ confirm: true });
  assert.equal(task(single).status, "PAUSED");
  const next = await f.wx("two-replaced", "other");
  assert.deepEqual(
    task(multi).routes.map((r) => r.botId),
    [next],
  );
  f.advance();
  await f.scheduler.tick();
  assert.deepEqual(f.sent, [next]);
});
test("115 P1-07 damaged manifest isolated, healthy list/export/import/automatic retained", async (t) => {
  const dir = fs.mkdtempSync(join(os.tmpdir(), "dsh-lb-115-"));
  const store = await SessionSqliteStore.open(join(dir, "state"));
  const backups = new Backups({
    root: join(dir, "backups"),
    store,
    secure: async () => {},
  });
  t.after(async () => {
    await backups.close();
    await store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const ok = await backups.create(),
    bad = await backups.create();
  fs.writeFileSync(join(dir, "backups", "backup-" + bad.id + ".json"), "{");
  const list = await backups.list();
  assert.equal(list.items.filter((i) => i.invalid).length, 1);
  await assert.rejects(backups.preview(bad.id), {
    code: "backup-manifest-invalid",
  });
  await assert.rejects(backups.remove({ id: ok.id, confirm: true }), {
    code: "backup-keep-latest",
  });
  const copy = await backups.exportBackup({ id: ok.id });
  assert.ok((await backups.importBackup({ base64: copy.base64 })).id);
  backups.start();
  assert.ok(
    (await backups.list()).items.some(
      (a) => a.kind === "automatic" && !a.invalid,
    ),
  );
  assert.ok(
    (await backups.remove({ id: bad.id, confirm: true, isolate: true }))
      .isolated,
  );
  assert.ok((await backups.preview(ok.id)).approvalId);
  const changed = await backups.create();
  fs.appendFileSync(
    join(dir, "backups", "backup-" + changed.id + ".sqlite3"),
    "damaged",
  );
  assert.equal(
    (await backups.list()).items.find((item) => item.id === changed.id).invalid,
    true,
  );
});

test("115 P2-01 QQ same owner preferences and changed owner reset on both channels", async (t) => {
  const f = fixture(t);
  const appId = "00000",
    botId =
      "qq_" + createHash("sha256").update(appId).digest("hex").slice(0, 24);
  const k = "qq-account:" + botId;
  await f.store.put(k, {
    botId,
    appId,
    ownerId: "first",
    enabled: false,
    workspace,
    hiddenSession: true,
    longReplyAsFile: true,
    promptPrefix: "demo",
    alias: "mine",
  });
  const bind = (userOpenid) =>
    f.manager.call("qq.bind", {
      confirmOwner: true,
      appId,
      userOpenid,
      appSecret: randomUUID(),
    });
  await bind("first");
  assert.equal(f.store.record(k).hiddenSession, true);
  assert.equal(f.store.record(k).longReplyAsFile, true);
  await bind("next");
  const changed = f.store.record(k);
  assert.equal(changed.alias, "");
  assert.equal(changed.promptPrefix, undefined);
  assert.equal(changed.enabled, false);
  assert.equal(f.store.record("notification-route:qq:" + botId).enabled, false);
  const id = await f.wx("a");
  await f.manager.call("bot.prompt-prefix", {
    channel: "weixin",
    botId: id,
    promptPrefix: "demo",
  });
  await f.wx("a", "other");
  assert.equal(f.store.record("weixin-account:" + id).promptPrefix, undefined);
});
const packet = {
  message_type: 1,
  from_user_id: "owner",
  message_id: "m",
  item_list: [{ type: 1, text_item: { text: "mock" } }],
};
function runtime(f, overrides = {}) {
  return new WeixinRuntime({
    account: { botId: "wx", ownerUserId: "owner", baseUrl },
    token: randomUUID(),
    store: f.store,
    harness: {},
    workspace: () => workspace,
    policy: () => ({ ownerId: "owner" }),
    api: {
      notifyStart: async () => {},
      notifyStop: async () => {},
      ...overrides,
    },
  });
}
function seed(db, status) {
  db.prepare(
    "WITH RECURSIVE vals(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM vals WHERE n<30000) INSERT INTO seen(key,value,status) SELECT 'test'||n,?,? FROM vals",
  ).run(JSON.stringify({ status }), status);
}
test("115 P2-02 prevent cursor advancement until durable claim under backpressure", async (t) => {
  const f = fixture(t);
  seed(f.db, "interrupted");
  const rt = runtime(f, {
    getUpdates: async () => ({ msgs: [packet], get_updates_buf: "later" }),
  });
  t.after(() => rt.stop());
  rt.start();
  await until(() => rt.snapshot().state === "failed");
  assert.equal(rt.snapshot().error, "store-backpressure");
  assert.equal(f.store.record("weixin-cursor:wx"), null);
});
test("115 P2-03 rejected group, bot and oversized context do not replace private context", async (t) => {
  const f = fixture(t);
  const original = randomUUID();
  await f.store.put("weixin-context:wx", { owner: "owner", token: original });
  let rounds = 0;
  const rt = runtime(f, {
    getUpdates: async () =>
      ++rounds === 1
        ? {
            msgs: [
              { ...packet, group_id: "g", context_token: randomUUID() },
              { ...packet, message_type: 2, context_token: randomUUID() },
              { from_user_id: "owner", context_token: "x".repeat(8200) },
            ],
            get_updates_buf: "ok",
          }
        : { msgs: [], get_updates_buf: "ok" },
  });
  t.after(() => rt.stop());
  rt.start();
  await until(() => rounds > 1);
  assert.ok(f.store.record("weixin-context:wx").token === original);
  assert.equal(f.store.record("weixin-cursor:wx").cursor, "ok");
  assert.equal(f.store.hasActiveMessage("weixin", "wx"), false);
});
test("115 P2-04 post-commit business cleanup failure still starts replacement with policy disabled", async (t) => {
  const f = fixture(t),
    prior = await f.wx("old"),
    starts = [];
  await f.store.put("business:policy", { botId: prior, enabled: true });
  const id = await f.wx("new", "owner", {
    start: (ch, id) => starts.push(id),
    business: () => ({
      async removeAccount() {
        throw Error("offline");
      },
      async accountChanged() {},
    }),
  });
  assert.deepEqual(starts, [id]);
  assert.equal(f.store.record("business:policy").enabled, false);
  assert.equal(f.store.record("weixin-account:" + prior), null);
});
test("115 P2-05 simultaneous answers cannot fill the unseen next question", async (t) => {
  const f = fixture(t),
    ready = deferred(),
    finish = deferred(),
    shown = deferred();
  let sent = 0,
    count = 0;
  const br = f.bridge({
    send: async () => {
      if (++sent === 2) await shown.promise;
    },
    harness: {
      createSession: async () => "S",
      ask: async (sessionId, _, o) => {
        await o.onInteraction({
          kind: "question",
          sessionId,
          interactionId: "q",
          payload: {
            questions: [
              { id: "1", question: "one" },
              { id: "2", question: "two" },
            ],
          },
          respond: async (r) => {
            count = r.value?.answer.answers.length ?? 0;
            finish.done();
          },
        });
        ready.done();
        await finish.promise;
        return "ok";
      },
    },
  });
  const main = await br.enqueue(msg("wx"));
  await ready.promise;
  const replies = await Promise.all(
    ["a", "b"].map((id) => br.enqueue(msg("wx", id))),
  );
  shown.done();
  await Promise.all(replies.map((r) => r.task));
  assert.equal(count, 0);
  await br.accept(msg("wx", "c"));
  assert.equal(count, 2);
  assert.equal((await main.task).status, "replied");
});
test("115 P2-06 restore settings for replaced identity without restoring old account or enabling stale route", async (t) => {
  const current = fixture(t),
    past = fixture(t);
  const old = await past.wx("former"),
    next = await current.wx("current");
  const account = past.store.record("weixin-account:" + old);
  await past.store.put("weixin-account:" + old, {
    ...account,
    hiddenSession: true,
    longReplyAsFile: true,
    alias: "restored",
  });
  await past.policy.configure({
    channel: "weixin",
    botId: old,
    ...defaults(),
    enabled: false,
    quiet: { enabled: true, start: "10:00", end: "11:00" },
  });
  await past.store.put("global-notification-mute", { muted: true });
  const preview = restore(current.db, past.db, false);
  assert.equal(preview.accountsUpdated, 1);
  assert.equal(preview.sameOwnerMerged, 1);
  assert.equal(preview.muteChanged, true);
  assert.equal(current.store.record("global-notification-mute"), null);
  const result = restore(current.db, past.db, true);
  assert.equal(result.accountsPaused, 0);
  const bots = current.manager.status().bots;
  assert.equal(bots.length, 1);
  assert.equal(bots[0].botId, next);
  assert.equal(bots[0].longReplyAsFile, true);
  assert.equal(bots[0].hiddenSession, true);
  assert.equal(current.manager.status().globalMute, true);
  await current.store.put("global-notification-mute", { muted: false });
  const settings = current.policy.settings("weixin", next);
  assert.equal(settings.quiet.enabled, true);
  assert.equal(settings.enabled, false);
  assert.equal(settings.bound, true);
});
test("115 P2-07 startup and restore agree on interrupted vs delivery unknown", async (t) => {
  const f = fixture(t),
    past = fixture(t);
  await past.store.claim("one");
  await past.store.claim("two");
  await past.store.markMessageSending("two");
  restore(f.db, past.db, true);
  await past.store.recoverPending();
  const rows = (x) =>
    x.db.prepare("SELECT key,status FROM seen ORDER BY key").all();
  assert.deepEqual(rows(f), rows(past));
  assert.deepEqual(
    rows(f).map((r) => r.status),
    ["interrupted", "delivery-unknown"],
  );
});
test("115 P2-08 preserve transaction barriers and reject only the failed batch", async (t) => {
  const { store, db } = fixture(t);
  await Promise.all([
    store.put("a", 1),
    store.putMany([["a", 2]]),
    store.put("a", 3),
  ]);
  assert.equal(store.record("a"), 3);
  await Promise.all([store.put("a", 4), store.remove("a"), store.put("a", 5)]);
  assert.equal(store.record("a"), 5);
  db.exec(
    "CREATE TRIGGER reject_one BEFORE INSERT ON records WHEN NEW.key='bad' BEGIN SELECT RAISE(ABORT,'test'); END",
  );
  const result = await Promise.allSettled([
    store.put("bad", 0),
    store.remove("bad"),
    store.put("good", 6),
  ]);
  assert.deepEqual(
    result.map((r) => r.status),
    ["rejected", "fulfilled", "fulfilled"],
  );
  assert.equal(store.record("good"), 6);
});
test("115 P2-09 restart clears stale task state and busy model change remains explicit", async (t) => {
  const f = fixture(t),
    id = await f.wx("a");
  const model = { provider: "p", model: "next" };
  const m = new ChannelManager({
    ...f.opts,
    harness: {
      listModels: async () => ({
        groups: [{ id: "p", models: [{ id: "next" }] }],
      }),
      selectSessionModel: async () => assert.fail("busy"),
    },
  });
  t.after(() => m.close());
  await f.store.setBinding(key(msg(id)), "S", { workspace });
  const meta = { channel: "weixin", botId: id };
  await f.store.claim("pending", meta);
  await f.store.put("task-status:" + key(msg(id)), {
    ...meta,
    state: "waiting-approval",
    sessionId: "S",
  });
  const status = await m.call("bot.model", { ...meta, model });
  assert.equal(status.bots[0].modelPending, true);
  await f.store.recoverPending();
  assert.equal(m.status().bots[0].taskStatus.state, "interrupted");
});
test("115 P2-10 unique approvals survive merge window and only explicit accounts broadcast", async (t) => {
  const f = fixture(t);
  const target = (channel, botId, mode) => ({
    channel,
    botId,
    store: f.store,
    ready: true,
    route: { ...defaults(), bound: true, multiChannelMode: mode },
    send: async () => f.sent.push(botId),
  });
  const bridge = createDesktopNotificationBridge({
    getManager: () => ({
      desktopNotifyTargets: () => [
        target("weixin", "primary"),
        target("weixin", "unrelated"),
        target("qq", "also", "all"),
      ],
    }),
  });
  for (const id of ["a", "a", "b"])
    bridge.observeEvent({ id: "S" }, { type: "approval/asked", data: { id } });
  await bridge.flush();
  bridge.dispose();
  assert.deepEqual(f.sent, ["primary", "also", "primary", "also"]);
});
test("115 P2-11 only allowlisted fault codes survive diagnostics", () => {
  clearRuntimeFaults();
  recordRuntimeFault(
    "qq:gateway-connect",
    Object.assign(new Error("arbitrary-upstream-detail"), {
      code: "arbitrary-bad-code",
    }),
  );
  const list = getRecentRuntimeFaults();
  assert.equal(list[0].code, "error");
  assert.ok(
    !JSON.stringify(
      q4({
        recentFaults: [
          ...list,
          { scope: "arbitrary-upstream", message: "arbitrary-upstream-detail" },
        ],
      }),
    ).includes("arbitrary"),
  );
  clearRuntimeFaults();
});

test("115 P3-01 stale authorization ends polling even on wake", async (t) => {
  const f = fixture(t);
  let calls = 0;
  const rt = runtime(f, {
    getUpdates: async () => {
      calls++;
      throw Object.assign(Error(), { code: "weixin-stale-token" });
    },
  });
  t.after(() => rt.stop());
  rt.start();
  await until(() => rt.snapshot().error === "weixin-stale-token");
  rt.wake({ forceIfStale: true });
  await sleep(25);
  assert.equal(calls, 1);
  assert.equal(f.store.record("weixin-auth-stale:wx").expired, true);
});
test("115 P3-02 one warning per limit per minute and no response to strangers", async (t) => {
  const f = fixture(t),
    sent = [];
  const br = f.bridge({
    send: async (_, text) => sent.push(text),
    maxPerMinute: 1,
  });
  await br.accept(msg("wx"));
  for (const id of ["a", "b"]) await br.accept(msg("wx", id));
  for (const id of ["c", "d"])
    await br.accept({ ...msg("wx", id), text: "X".repeat(20001) });
  assert.equal(
    (
      await br.accept({
        ...msg("wx", "e", "stranger"),
        text: "X".repeat(20001),
      })
    ).reason,
    "not-authorized",
  );
  assert.equal(sent.length, 3);
  assert.match(sent[1], /稍等/);
  assert.match(sent[2], /分段/);
});
test("115 P3-03 one prefix per bound session survives bridge replacement without storing plaintext marker", async (t) => {
  const f = fixture(t);
  let prefix = "model-instruction";
  const seen = [];
  const make = () =>
    f.bridge({
      promptPrefix: () => prefix,
      harness: {
        createSession: async () => "S",
        inspectBoundSession: async (sessionId) => ({ sessionId, workspace }),
        ask: async (id, _, o) => {
          seen.push(!!o.promptPrefix);
          o.onAccepted();
          return "ok";
        },
      },
    });
  await make().accept(msg("wx"));
  assert.ok(!JSON.stringify(f.store.records("prefix-state:")).includes(prefix));
  await make().accept(msg("wx", "2"));
  prefix = "updated";
  await make().accept(msg("wx", "3"));
  assert.deepEqual(seen, [true, false, true]);
});
test("115 P3-04 restore capacity leaves current records untouched and protects uncertainty", async (t) => {
  const f = fixture(t),
    past = fixture(t);
  seed(f.db, "replied");
  await past.store.claim("additional");
  await past.store.finish("additional", "replied");
  const plan = restore(f.db, past.db, false);
  assert.equal(plan.seenSkipped, 1);
  assert.equal(restore(f.db, past.db, true).seenAdded, 0);
  await past.store.claim("protected");
  await past.store.markMessageSending("protected");
  assert.equal(restore(f.db, past.db, false).protectedShortfall, 1);
  assert.throws(() => restore(f.db, past.db, true), {
    code: "backup-restore-capacity",
  });
});
test("115 P3-05 manual trigger preserves both original clock and pause state", async (t) => {
  const f = fixture(t),
    id = await f.wx("a"),
    task = await f.schedule([id], "daily");
  const get = () => f.store.record("reminder-schedule:" + task),
    due = get().dueAt;
  await f.scheduler.pause({ id: task, confirm: true });
  await f.scheduler.triggerNow({ id: task, confirm: true });
  assert.equal(get().status, "PAUSED");
  assert.equal(get().dueAt, due);
  assert.deepEqual(f.sent, [id]);
});
test("115 P3-06 cleanup archives only an idle empty session and alias can reset", async (t) => {
  const f = fixture(t),
    id = await f.wx("a");
  const args = { channel: "weixin", botId: id };
  await f.manager.call("bot.alias", { ...args, alias: "test" });
  await f.manager.call("bot.alias", { ...args, alias: "" });
  assert.equal(f.store.record("weixin-account:" + id).alias, "");
  let running = true,
    events = [],
    archived = [];
  const client = new HarnessRpcClient({ apiProxy: {}, workspace });
  client.rpc = async (method, payload) => {
    if (method === "session.list")
      return { items: [{ sessionId: "new", running }] };
    if (method === "session.history") return { events };
    assert.equal(method, "workspace.archiveSession");
    assert.equal(payload.stopActivity, undefined);
    archived.push(payload.sessionId);
    return { archivedSessionIds: archived };
  };
  assert.equal(await client.archiveUnusedSession("new"), false);
  running = false;
  events = [{ type: "user/message" }];
  assert.equal(await client.archiveUnusedSession("new"), false);
  events = [];
  assert.equal(await client.archiveUnusedSession("new"), true);
  assert.deepEqual(archived, ["new"]);
});
