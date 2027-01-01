import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { ChannelManager } from "../src/server/channel-manager.mjs";
import { K4, normSourceRoot } from "../src/server/business-ipc.mjs";
import { createDesktopNotificationBridge } from "../src/server/v335-desktop-notify.mjs";
import { registerChannelTools } from "../src/server/channel-tools.mjs";
import { N4 as Gateway } from "../src/server/qq-channel.mjs";
import { O4 as Scheduler, bindingVersion, reminderFingerprint, o1 } from "../src/server/reminder-scheduler.mjs";
import { accountUpdates } from "../src/server/account-lifecycle.mjs";
import { h2 as restore, I2 as Targets, Z0 } from "../src/server/delivery-targets.mjs";
import { deliveryRecordKey, P0 as sourceRevision } from "../src/server/state-store.mjs";
import { W4 as DeliveryReconciler } from "../src/server/delivery-reconciler.mjs";
import { Q4 as Policy, u3 as defaults } from "../src/server/notification-policy.mjs";
import { M4 as StateBackupManager } from "../src/server/backup-manager.mjs";
import { SessionSqliteStore } from "../src/server/session-storage.mjs";
import { groupUnattachedSessions } from "../src/server/v340-features.mjs";
import { k3 as weixinApi } from "../src/server/weixin-channel.mjs";
import { _4 as BusinessQueue } from "../src/server/qq-delivery.mjs";
import { HarnessAdapter } from "../src/server/harness-core.mjs";

function memory() {
  const data = new Map();
  return {
    verify() {}, binding: () => null,
    record: (k) => data.get(k),
    records: (prefix) => Object.fromEntries([...data].filter(([k]) => k.startsWith(prefix))),
    async put(k, v) { data.set(k, v); },
    async putIfAbsent(k, v) {
      if (data.has(k)) return false;
      data.set(k, v);
      return true;
    },
    async putMany(entries, removes = []) {
      for (const [k, v] of entries) data.set(k, v);
      for (const k of removes) data.delete(k);
    },
  };
}
const account = (botId, channel = "weixin") => ({
  botId, channel, ownerUserId: "owner", workspace: import.meta.dirname,
  ready: true, send: async () => ({}),
});

test("116 directory changes in either direction revoke and rotate persisted consent", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "ipc116-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = memory();
  assert.equal(normSourceRoot(null), "");
  if (process.platform === "win32")
    assert.equal(normSourceRoot("d:\\task\\."), normSourceRoot("D:/TASK"));
  let old, previous;
  for (const deliveryTaskRoot of ["D:/TASK", root.replaceAll("\\", "/"), "D:/TASK"]) {
    const bus = new K4({ root: join(root, "ipc"), store, account: (id) => account(id),
      secure: async () => "S-1-5-21-TEST", deliveryTaskRoot });
    try {
      await bus.initialize();
      if (old) {
        const policy = store.record("business:policy");
        assert.equal(policy.enabled, false);
        assert.notEqual(policy.policyId, previous);
        assert.equal(policy.sourceRoot, deliveryTaskRoot);
        assert.equal((await bus.enable({ botId: "a", confirmScope: old })).status, "REJECTED");
      }
      old = "jiarun-core:owner-text:" + deliveryTaskRoot;
      assert.equal((await bus.enable({ botId: "a", confirmScope: old })).enabled, true);
      previous = store.record("business:policy").policyId;
    } finally { await bus.close(); }
  }
});

test("116 manager reads live account identity, mute, route and enabled state", async (t) => {
  const store = memory();
  const manager = new ChannelManager({ store, credentials: {}, api: {}, harness: {},
    defaultWorkspace: import.meta.dirname, businessRoot: import.meta.dirname });
  t.after(() => manager.close());
  const key = "qq-account:q";
  const qq = { botId: "q", ownerId: "owner", workspace: import.meta.dirname, enabled: true };
  const current = () => manager.desktopNotifyTarget("qq", "q");
  await store.put(key, qq);
  assert.equal(current().ownerUserId, "owner");
  await store.put("notification-route:qq:q", { enabled: false, binding: "old" });
  assert.equal(current().route.enabled, false);
  assert.equal(current().route.bound, false);
  await store.put("global-notification-mute", { muted: true });
  assert.equal(current(), null);
  await store.put("global-notification-mute", { muted: false });
  for (const change of [{ enabled: false }, { workspace: "" }, { ownerId: "" }]) {
    await store.put(key, { ...qq, ...change });
    assert.equal(current(), null);
  }
});

for (const change of ["mute", "disabled", "unbound", "event", "offline", "quiet", "duration"]) {
  test("116 live QQ notification check after WeChat send: " + change, async () => {
    const store = memory(), sent = [];
    let changed = false;
    const targets = () => changed && change === "mute" ? [] : ["weixin", "qq"].map((channel) => ({
      channel, botId: channel, store, ready: !(changed && change === "offline"),
      route: { enabled: !(changed && change === "disabled"), bound: !(changed && change === "unbound"),
        minDurationSeconds: changed && change === "duration" ? 60 : 0,
        multiChannelMode: "all", events: { decision: !(changed && change === "event") },
        quiet: changed && change === "quiet" ? { enabled: true, start: "00:00", end: "23:59" } : undefined },
      async send() { sent.push(channel); changed = true; },
    }));
    const manager = { desktopNotifyTargets: targets };
    if (change !== "mute") manager.desktopNotifyTarget = (c) => targets().find((a) => a.channel === c);
    const bridge = createDesktopNotificationBridge({ getManager: () => manager, now: () => 3600000 });
    if (change === "duration") {
      bridge.observeEvent({ id: "s" }, { type: "turn/start", time: 100 });
      bridge.observeEvent({ id: "s" }, { type: "turn/end", time: 10100, data: { reason: { kind: "completed" } } });
    } else bridge.observeEvent({ id: "s" }, { type: "approval/asked", data: { id: "decision" } });
    await bridge.flush();
    bridge.dispose();
    assert.deepEqual(sent, ["weixin"]);
    assert.equal(Object.values(store.records("desktop-notify-delivery:qq:")).length, 1);
  });
}

for (const change of ["owner", "workspace", "binding"]) {
  test("116 live QQ identity changes during WeChat send: " + change, async () => {
    const store = memory(), sent = [];
    const route = { enabled: true, bound: true, multiChannelMode: "all", binding: "old" };
    let qq = { ...account("qq_same", "qq"), ownerUserId: "owner-old", workspace: "ws-old",
      store, route, async send() { sent.push("qq"); } };
    const wx = { ...account("wx"), store, route, async send() {
      sent.push("weixin");
      qq = { ...qq, ownerUserId: change === "owner" ? "owner-new" : "owner-old",
        workspace: change === "workspace" ? "ws-new" : "ws-old",
        route: { ...route, binding: change === "workspace" ? "old" : "new" } };
    } };
    const manager = { desktopNotifyTargets: () => [wx, qq],
      desktopNotifyTarget: (channel) => channel === "qq" ? qq : wx };
    const bridge = createDesktopNotificationBridge({ getManager: () => manager });
    bridge.observeEvent({ id: "s" }, { type: "approval/asked", data: { id: "decision" } });
    await bridge.flush();
    bridge.dispose();
    assert.deepEqual(sent, ["weixin"]);
    const records = Object.values(store.records("desktop-notify-delivery:qq:"));
    assert.equal(records.length, 1);
    assert.equal(records[0].status, "SKIPPED");
    assert.equal(records[0].reason, "desktop-notify-identity-changed");
  });
}

test("116 tools pin origin, retain prior recipients across pages and reject ambiguous QQ", async () => {
  const tools = {}, active = { scope: "direct", channel: "weixin", botId: "b" };
  const choices = ["a", "b"].map((botId) => ({ botId, channel: "weixin", owner: true, enabled: true }));
  const original = [{ channel: "qq", botId: "q", owner: true }];
  const calls = [];
  registerChannelTools({ tools: { register(tool) { tools[tool.name] = tool.execute; } } }, {
    harness: { channelOriginFor: () => active }, authorize: () => true,
    async call(name, data) {
      if (name === "reminder.list") return { choices, hasMore: !data.offset,
        items: data.offset ? [{ id: "r", recipients: original }] : [] };
      calls.push(data.recipients);
      return { createdId: "r", updatedId: "r", items: [{ ...data, id: "r" }] };
    },
  });
  const ctx = { agent: { session: { id: "s" } }, callId: "call" };
  const input = { text: "test", at: "2030-01-01T08:00:00Z" };
  const invalid = await tools.channel_reminder_create({ ...input, channels: null }, ctx);
  assert.equal(invalid.ok, false);
  assert.match(invalid.message, /提醒时间或通道无效/);
  assert.equal(calls.length, 0);
  for (let i = 0; i < 2; i++) {
    assert.equal((await tools.channel_reminder_create(input, ctx)).ok, true);
    assert.deepEqual(calls.at(-1), [{ channel: "weixin", botId: "b" }]);
    choices.reverse();
  }
  choices.push(...original, { ...original[0], botId: "q2" });
  assert.equal((await tools.channel_reminder_update({ ...input, id: "r" }, ctx)).ok, true);
  assert.deepEqual(calls.at(-1), [{ channel: "qq", botId: "q" }]);
  assert.match((await tools.channel_reminder_create(input, ctx)).message, /多个/);
  assert.match((await tools.channel_reminder_update({ ...input, id: "r", channels: ["qq"] }, ctx)).message, /多个/);
  assert.equal(calls.length, 3);
});

for (const mode of ["close4914", "close4915", "error", "reject"]) {
  test("116 terminal denial before READY: " + mode, async (t) => {
    let attempts = 0;
    const gateway = new Gateway({ reconnectDelayMs: 5, connectTimeoutMs: 500,
      createBot() {
        attempts++;
        const bot = new EventEmitter();
        bot.gateway = {};
        bot.stop = () => {};
        bot.sendText = async () => ({});
        bot.start = async () => {
          if (mode === "error") bot.emit("error", { closeCode: 4914 });
          if (mode === "reject") throw Object.assign(Error(), { code: "4915" });
          if (mode.startsWith("close")) {
            await wait(3);
            bot.gateway.currentWs = new EventEmitter();
            await wait(40);
            bot.gateway.currentWs.emit("close", Number(mode.slice(-4)));
          }
          return new Promise(() => {});
        };
        return bot;
      },
    });
    t.after(() => gateway.close());
    await assert.rejects(gateway.start({ appId: "offline", appSecret: "stub" }), { code: "qq-permission-denied" });
    gateway.wake({ forceIfStale: true });
    await wait(30);
    assert.equal(gateway.snapshot().state, "failed");
    assert.equal(gateway.snapshot().error, "qq-permission-denied");
    assert.equal(attempts, 1);
  });
}

function schedule(accounts = [account("a")]) {
  let now = Date.now();
  const store = memory();
  const engine = new Scheduler({ store, accounts: () => accounts, now: () => now,
    settings: () => ({ enabled: true, bound: true }) });
  const input = { text: "test", repeat: "daily", requestId: "sample", confirm: true,
    dueAt: now + 10000, recipients: accounts.map(({ channel, botId }) => ({ channel, botId })) };
  return { store, engine, input, advance(ms) { now += ms; },
    task: () => Object.values(store.records("reminder-schedule:"))[0] };
}

function updateTool(engine, origin, beforeUpdate = () => {}) {
  const tools = {}, active = { scope: "direct", channel: origin.channel, botId: origin.botId };
  registerChannelTools({ tools: { register(tool) { tools[tool.name] = tool.execute; } } }, {
    harness: { channelOriginFor: () => active }, authorize: () => true,
    call(name, data) {
      if (name === "reminder.list") return engine.list(data);
      assert.equal(name, "reminder.update");
      beforeUpdate(data);
      return engine.update(data);
    },
  });
  return (args) => tools.channel_reminder_update(args, { agent: { session: { id: "s" } } });
}

test("116 changed QQ owner requires explicit channel selection before rebinding", async () => {
  const sent = [];
  const old = { ...account("qq_same", "qq"), ownerUserId: "owner-old" };
  const next = { ...old, ownerUserId: "owner-new", send: async () => sent.push("qq") };
  const accounts = [old];
  const { engine, input, store, task } = schedule(accounts);
  const { createdId: id } = await engine.create(input);
  const routes = structuredClone(task().routes);
  const args = { id, text: "edit", at: new Date(input.dueAt + 60000).toISOString() };
  const edit = { ...input, id, preserveBinding: true };
  const race = updateTool(engine, old, () => { accounts[0] = next; });
  const failed = await race(args);
  assert.equal(failed.ok, false);
  assert.match(failed.message, /明确指定 channels/);
  await assert.rejects(engine.update(edit), { code: "reminder-rebind-required" });
  assert.deepEqual(task().routes, routes);
  assert.equal(task().needsRebind, undefined);
  await accountUpdates(store, "qq", [[{ ...old, ownerId: old.ownerUserId },
    { ...next, ownerId: next.ownerUserId }]], [], []);
  assert.equal(task().status, "PAUSED");
  assert.equal(task().needsRebind, true);
  let updates = 0;
  const update = updateTool(engine, next, () => { updates++; });
  const invalid = await update({ ...args, channels: null });
  assert.equal(invalid.ok, false);
  assert.match(invalid.message, /提醒时间或通道无效/);
  assert.equal(updates, 0);
  assert.equal(task().needsRebind, true);
  accounts[0] = old;
  assert.equal(task().routes[0].binding, o1(old));
  await assert.rejects(engine.update({ ...input, id, allowRebind: false }), { code: "reminder-rebind-required" });
  accounts[0] = next;
  const refused = await update(args);
  assert.equal(refused.ok, false);
  assert.match(refused.message, /明确指定 channels/);
  await assert.rejects(engine.update(edit), { code: "reminder-rebind-required" });
  await assert.rejects(engine.update({ ...edit, preserveBinding: 1 }), { code: "reminder-invalid" });
  await assert.rejects(engine.resume({ id, confirm: true }), { code: "reminder-invalid" });
  assert.equal((await engine.triggerNow({ id, confirm: true })).triggered, false);
  assert.deepEqual(sent, []);
  assert.equal(task().needsRebind, true);
  assert.deepEqual(task().routes, routes);
  assert.equal((await update({ ...args, channels: ["qq"] })).ok, true);
  assert.equal(task().needsRebind, undefined);
  assert.equal(task().routes[0].binding, o1(next));
  assert.notEqual(routes[0].binding, o1(next));
});

test("116 allowRebind checks retained owners while adding and removing recipients", async () => {
  const old = { ...account("q", "qq"), ownerUserId: "old" };
  const accounts = [old, account("a")];
  const { engine, input, task } = schedule(accounts);
  const { createdId: id } = await engine.create(input);
  accounts.push(account("b"));
  const edit = { ...input, id, allowRebind: false,
    recipients: [{ channel: "weixin", botId: "b" }, input.recipients[0]] };
  await assert.rejects(engine.update({ ...edit, allowRebind: null }), { code: "reminder-invalid" });
  const routes = structuredClone(task().routes);
  accounts[0] = { ...old, ownerUserId: "new" };
  await assert.rejects(engine.update(edit), { code: "reminder-rebind-required" });
  assert.deepEqual(task().routes, routes);
  accounts[0] = old;
  assert.equal((await engine.update(edit)).updated, true);
  accounts[0] = { ...old, ownerUserId: "new" };
  await assert.rejects(engine.update({ ...edit, preserveBinding: true, allowRebind: true }),
    { code: "reminder-rebind-required" });
  assert.equal((await engine.update({ ...edit, allowRebind: true })).updated, true);
  assert.equal(task().routes[1].binding, o1(accounts[0]));
});

test("116 real scheduler returns paused second-page edits and reused creations", async () => {
  const origin = account("a");
  const { engine, input, store, task } = schedule([origin]);
  const { createdId: id, createdItem } = await engine.create(input);
  assert.deepEqual(createdItem, engine.list().items[0]);
  const seed = task();
  await engine.pause({ id, confirm: true });
  // Seed valid records directly because normal creation caps active reminders at 100.
  for (let i = 0; i < 201; i++) {
    const rec = { ...seed, id: "r_" + i.toString(16).padStart(32, "0"), text: "seed-" + i };
    rec.fingerprint = rec.requestFingerprint = reminderFingerprint(rec);
    await store.put("reminder-schedule:" + rec.id, rec);
  }
  const page = engine.list({ offset: 0, limit: 200 });
  assert.equal(page.activeCount, 201);
  assert.equal(page.items.some((item) => item.id === id), false);
  assert.equal((await engine.create(input)).createdItem.id, id);
  const dueAt = input.dueAt + 60000;
  const result = await updateTool(engine, origin)({ id, text: "edited", at: new Date(dueAt).toISOString() });
  assert.equal(result.ok, true);
  assert.equal(result.items[0].id, id);
  assert.equal(result.items[0].dueAt, dueAt);
  const edited = engine.list({ offset: 200 }).items.find((item) => item.id === id);
  assert.equal(edited.text, "edited");
  assert.equal(edited.repeat, "daily");
  assert.equal(edited.status, "PAUSED");
  const explicit = await updateTool(engine, origin)({
    id, text: "again", at: new Date(dueAt).toISOString(), channels: ["weixin"],
  });
  assert.equal(explicit.items[0].repeat, "daily");
});

test("116 repeat, retry, paused edit and resume use the correct fingerprints", async () => {
  const { engine, task, input, advance } = schedule();
  const { createdId: id } = await engine.create(input);
  advance(11000);
  await engine.tick();
  assert.equal(task().lastResult.status, "SENT");
  assert.equal(task().dueAt, input.dueAt + 86400000);
  assert.equal(task().fingerprint, reminderFingerprint(task()));
  assert.equal((await engine.create(input)).reused, true);
  await engine.pause({ id, confirm: true });
  await engine.update({ ...input, dueAt: input.dueAt + 20000, id });
  assert.equal(task().status, "PAUSED");
  advance(30000);
  await engine.resume({ id, confirm: true });
  assert.equal(task().status, "ACTIVE");
  assert.equal(task().fingerprint, reminderFingerprint(task()));
});

test("116 fast delivery persisted before slow peer returns", async () => {
  let release;
  const blocked = new Promise((resolve) => { release = resolve; });
  const { engine, task, input, advance } = schedule([account("a"), { ...account("q", "qq"), send: () => blocked }]);
  await engine.create(input);
  advance(11000);
  const tick = engine.tick();
  try {
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(task().status, "FIRING");
    assert.deepEqual(task().deliveries.map((d) => d.status), ["SENT", "PENDING"]);
  } finally { release({}); await tick; }
  assert.equal(task().lastResult.status, "SENT");
});

test("116 rescan migrates terminal delivery outcomes intact", async () => {
  for (const status of ["SENT", "UNKNOWN"]) {
    const { engine, task, input, store } = schedule();
    await engine.create(input);
    const original = task();
    await store.put("reminder-schedule:" + original.id, { ...original, status: "FIRING",
      cycleAt: original.dueAt, deliveries: [{ ...original.routes[0], status }] });
    await accountUpdates(store, "weixin", [[account("a"), account("b")]], [], []);
    assert.equal(task().deliveries[0].status, status);
    assert.equal(task().deliveries[0].botId, "b");
    assert.equal(task().deliveries[0].binding, o1(account("b")));
    assert.ok(Z0(task()));
  }
});

function database(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE records(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE bindings(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE seen(sequence INTEGER PRIMARY KEY,key TEXT UNIQUE,value TEXT,status TEXT);`);
  return db;
}

test("116 restore validates time, reports capacity and exposes only selected binding fields", async (t) => {
  const { engine, task, input } = schedule();
  await engine.create(input);
  for (const field of ["dueAt", "cycleAt"]) {
    for (const time of [0, 4102444800000]) assert.ok(Z0({ ...task(), [field]: time }));
    for (const time of [-1, 4102444800001, Number.MAX_SAFE_INTEGER])
      assert.equal(Z0({ ...task(), [field]: time }), false);
  }
  const db = database(t), past = database(t);
  const summary = { key: "binding", workspace: "offline", sessionId: "s" };
  past.prepare("INSERT INTO bindings VALUES(?,?)").run(summary.key, JSON.stringify({ ...summary, token: "redact" }));
  assert.deepEqual(restore(db, past, false).bindingsPreview, [summary]);
  assert.equal(restore(db, past, false, { excludeBindings: ["binding"] }).bindingsAdded, 0);
  assert.equal(restore(db, past, true, { excludeBindings: true }).bindingsAdded, 0);
  db.exec(`WITH RECURSIVE nums(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM nums WHERE i<2000)
    INSERT INTO records SELECT 'reminder-schedule:'||i,'{}' FROM nums`);
  past.prepare("INSERT INTO records VALUES(?,?)").run("reminder-schedule:" + task().id, JSON.stringify(task()));
  const plan = restore(db, past, false);
  assert.equal(plan.reminderShortfall, 1);
  assert.equal(plan.protectedShortfall, 1);
  assert.equal(plan.remindersAdded, 0);
  assert.throws(() => restore(db, past, true), { code: "backup-restore-capacity" });
});

test("116 cursor eviction keeps a recently accessed session and drops the oldest", async () => {
  let observe;
  const methods = [];
  const adapter = new HarnessAdapter({ on(name, fn) { if (name === "session/event") observe = fn; } }, {
    async invoke({ method }) { methods.push(method); return { records: [] }; },
    async *stream({ method }) { methods.push(method); yield { type: "snapshot", cursor: 4, records: [] }; },
  });
  const history = async (sessionId) => {
    const response = await adapter.sessions.history({ payload: { sessionId } });
    assert.equal(response.result.ok, true);
  };
  for (let i = 0; i < 500; i++) observe({ id: String(i) }, { seq: 2 });
  await history("0");
  observe({ id: "500" }, { seq: 2 });
  await history("0");
  await history("1");
  assert.deepEqual(methods, ["page", "page", "follow"]);
});

function ask(bridge, id) {
  bridge.observeEvent({ id }, { type: "approval/asked", data: { id } });
}

test("116 queued desktop alerts pin identities before dispatch and ignore new accounts", async (t) => {
  const store = memory(), sent = [];
  const route = { enabled: true, bound: true, binding: "old", multiChannelMode: "all" };
  const first = Promise.withResolvers(), release = Promise.withResolvers();
  const target = { ...account("a"), store, route, async send() {
    sent.push(target.ownerUserId);
    first.resolve();
    await release.promise;
  } };
  const targets = [target];
  const bridge = createDesktopNotificationBridge({
    getManager: () => ({ desktopNotifyTargets: () => targets }),
  });
  t.after(() => bridge.dispose());
  ask(bridge, "one");
  await first.promise;
  ask(bridge, "two");
  target.ownerUserId = "new";
  targets.push({ ...account("q", "qq"), store, route, send: async () => sent.push("late") });
  release.resolve();
  await bridge.flush();
  assert.deepEqual(sent, ["owner"]);
  const skip = Object.values(store.records("desktop-notify-delivery:")).find((r) => r.sessionId === "two");
  assert.equal(skip.status, "SKIPPED");
  assert.equal(skip.reason, "desktop-notify-identity-changed");
});

test("116 hung desktop send becomes UNKNOWN after 15s without fallback and releases queue", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = memory(), sent = [];
  const route = { enabled: true, bound: true };
  const targets = [account("a"), account("q", "qq")].map((a) => ({
    ...a, store, route, async send() {
      sent.push(a.botId);
      if (sent.length === 1) await new Promise(() => {});
    },
  }));
  const bridge = createDesktopNotificationBridge({ getManager: () => ({ desktopNotifyTargets: () => targets }) });
  t.after(() => bridge.dispose());
  ask(bridge, "first");
  ask(bridge, "next");
  await Promise.resolve();
  t.mock.timers.tick(14999);
  assert.deepEqual(sent, ["a"]);
  t.mock.timers.tick(1);
  await bridge.flush();
  assert.deepEqual(sent, ["a", "a"]);
  const rows = Object.values(store.records("desktop-notify-delivery:"));
  const failed = rows.find((r) => r.sessionId === "first");
  assert.equal(failed.status, "UNKNOWN");
  assert.equal(failed.reason, "desktop-notify-timeout");
  assert.equal(rows.find((r) => r.sessionId === "next").status, "SENT");
});

test("116 desktop queue drops overflow and accepts later events after draining", async (t) => {
  let sent = 0;
  const target = { ...account("a"), route: { enabled: true, bound: true }, send: async () => { sent++; } };
  const bridge = createDesktopNotificationBridge({ getManager: () => ({ desktopNotifyTargets: () => [target] }) });
  t.after(() => bridge.dispose());
  for (let i = 0; i < 130; i++) ask(bridge, "burst-" + i);
  await bridge.flush();
  assert.equal(sent, 128);
  ask(bridge, "later");
  await bridge.flush();
  assert.equal(sent, 129);
});

test("116 opaque recipient versions protect create and update inside the scheduler write queue", async () => {
  const accounts = [account("a"), account("q", "qq")];
  const { engine, input, task } = schedule(accounts);
  const recipients = engine.choices();
  assert.equal(recipients[1].bindingVersion, bindingVersion(o1(accounts[1])));
  assert.match(recipients[1].bindingVersion, /^[a-f0-9]{16}$/);
  const malformed = [{ ...recipients[0], bindingVersion: null }];
  await assert.rejects(engine.create({ ...input, recipients: malformed }), { code: "reminder-invalid" });
  const old = accounts[1];
  const change = () => { accounts[1] = { ...old, ownerUserId: "changed" }; };
  const switchOwner = engine.mutateAccounts(change);
  await assert.rejects(engine.create({ ...input, recipients }), { code: "reminder-rebind-required" });
  await switchOwner;
  assert.equal(task(), undefined);
  accounts[1] = old;
  const { createdId: id, createdItem } = await engine.create({ ...input, recipients });
  assert.equal(createdItem.recipients[1].bindingVersion, recipients[1].bindingVersion);
  assert.equal(createdItem.recipients[1].binding, undefined);
  await assert.rejects(engine.update({ ...input, id, recipients: malformed }), { code: "reminder-invalid" });
  const initial = structuredClone(task());
  change();
  await assert.rejects(engine.update({ ...input, id, recipients: createdItem.recipients, allowRebind: true }),
    { code: "reminder-rebind-required" });
  assert.deepEqual(task(), initial);
  accounts[1] = old;
  const edit = updateTool(engine, accounts[0], change);
  const result = await edit({ id, text: "edit", at: new Date(input.dueAt).toISOString(), channels: ["weixin", "qq"] });
  assert.equal(result.ok, false);
  assert.match(result.message, /接收账号已变化/);
  assert.deepEqual(task(), initial);
});

test("116 tool creation rejects an identity changed after the choices read", async () => {
  const accounts = [account("a")], tools = {};
  const { engine, input, task } = schedule(accounts);
  const origin = { scope: "direct", channel: "weixin", botId: "a" };
  registerChannelTools({ tools: { register(tool) { tools[tool.name] = tool.execute; } } }, {
    harness: { channelOriginFor: () => origin }, authorize: () => true,
    call(name, data) {
      if (name === "reminder.list") return engine.list(data);
      accounts[0].workspace += "-new";
      return engine.create(data);
    },
  });
  const result = await tools.channel_reminder_create({ text: "test", at: new Date(input.dueAt).toISOString() },
    { agent: { session: { id: "s" } }, callId: "create" });
  assert.equal(result.ok, false);
  assert.match(result.message, /接收账号身份已变化/);
  assert.equal(task(), undefined);
});

for (const field of ["workspace", "ownerUserId"]) {
  test("116 stale bound page edits quiet hours after same-bot " + field + " change", async () => {
    let current = account("a");
    const policy = new Policy({ store: memory(), accounts: () => [current], policy: () => null });
    const page = await policy.configure({ channel: current.channel, botId: current.botId, ...defaults() });
    assert.equal(page.bound, true);
    current = { ...current, [field]: current[field] + "-changed" };
    const quiet = { enabled: true, start: "21:00", end: "07:00" };
    const saved = await policy.configure({ ...page, channel: current.channel, botId: current.botId,
      quiet, confirmBinding: false });
    assert.deepEqual(saved.quiet, quiet);
    assert.equal(saved.bound, false);
    assert.equal(saved.binding, page.binding);
    assert.equal(policy.settings(current.channel, current.botId).bound, false);
  });
}

test("116 preference edits preserve stale binding until confirmation", async () => {
  const a = account("a"), store = memory();
  const policy = new Policy({ store, accounts: () => [a], policy: () => null });
  const initial = { channel: a.channel, botId: a.botId, ...defaults() };
  const prior = await policy.configure(initial);
  a.workspace += "-new";
  const prefs = { ...initial, enabled: false, mergeSeconds: 120, minDurationSeconds: 60,
    quiet: { enabled: true, start: "12:00", end: "13:00" }, multiChannelMode: "all",
    events: { ...initial.events, completed: false } };
  await assert.rejects(policy.configure({ ...prefs, confirmBinding: 1 }), { code: "notification-settings-invalid" });
  const saved = await policy.configure({ ...prefs, confirmBinding: false });
  assert.equal(saved.bound, false);
  assert.equal(saved.binding, prior.binding);
  assert.equal(saved.explicit, true);
  for (const key of Object.keys(defaults())) assert.deepEqual(saved[key], prefs[key]);
  assert.equal(policy.settings(a.channel, a.botId).bound, false);
  const rebound = await policy.configure({ ...prefs, confirmBinding: true });
  assert.equal(rebound.bound, true);
  a.workspace += "-again";
  const unconfirmed = await policy.configure(initial);
  assert.equal(unconfirmed.bound, false);
  assert.equal(unconfirmed.binding, rebound.binding);
  assert.equal((await policy.configure({ ...initial, confirmBinding: true })).bound, true);
});

test("116 rescan merges send journal after a crash without redelivery", async () => {
  for (const receipt of ["SENT", "UNKNOWN", "IN_FLIGHT"]) {
    const accounts = [account("a")];
    const { engine, task, input, store, advance } = schedule(accounts);
    const { createdId: id } = await engine.create(input);
    const record = task(), cycleAt = record.dueAt;
    const firing = { ...record, status: "FIRING", cycleAt, deliveries: [{ ...record.routes[0], status: "PENDING" }] };
    delete firing.requestFingerprint;
    await store.put("reminder-schedule:" + id, firing);
    await store.put(deliveryRecordKey("reminder-weixin-delivery", "a", "owner", id + "_" + cycleAt), { status: receipt });
    let sends = 0;
    const next = { ...account("b"), send: async () => { sends++; } };
    await accountUpdates(store, "weixin", [[accounts[0], next]], [], []);
    accounts[0] = next;
    assert.equal(task().requestFingerprint, record.fingerprint);
    assert.equal(task().deliveries[0].status, receipt === "SENT" ? "SENT" : "UNKNOWN");
    assert.ok(Z0(task()));
    advance(11000);
    await engine.tick();
    assert.equal(sends, 0);
    assert.equal(task().lastResult.deliveries[0].status, receipt === "SENT" ? "SENT" : "UNKNOWN");
  }
});

test("116 legacy edits preserve the original request for idempotent retry", async () => {
  const { engine, task, input, store } = schedule();
  const { createdId: id } = await engine.create(input);
  const legacy = { ...task() };
  delete legacy.requestFingerprint;
  await store.put("reminder-schedule:" + id, legacy);
  await engine.update({ ...input, id, text: "changed" });
  assert.equal(task().requestFingerprint, legacy.fingerprint);
  assert.equal((await engine.create(input)).reused, true);
});

for (const viaRpc of [false, true]) {
  test("116 backup exclusions survive preview and restore via " + (viaRpc ? "ChannelManager" : "StateBackupManager"), async (t) => {
    const root = mkdtempSync(join(tmpdir(), "backup116-"));
    const store = await SessionSqliteStore.open(join(root, "state"));
    const options = { store, secure: async () => {} };
    const manager = viaRpc
      ? new ChannelManager({ ...options, harness: {}, credentials: {}, defaultWorkspace: root, businessRoot: join(root, "ipc") })
      : new StateBackupManager({ ...options, root: join(root, "backups") });
    t.after(async () => {
      await manager.close();
      await store.close();
      rmSync(root, { recursive: true, force: true });
    });
    for (const key of ["a", "b", "c"]) await store.setBinding(key, "session-" + key, { workspace: root });
    const { id } = await (viaRpc ? manager.call("backups.create", {}) : manager.create());
    for (const key of ["a", "b", "c"]) await store.removeBinding(key);
    const preview = (excludeBindings) => viaRpc
      ? manager.call("backups.preview", { id, excludeBindings }) : manager.preview(id, { excludeBindings });
    for (const invalid of [true, null, [""], ["   "], ["a", 1], Array(1001).fill("a")])
      await assert.rejects(preview(invalid), { code: "backup-invalid" });
    const exclude = ["c", "a", "a"];
    const pending = preview(exclude);
    exclude.splice(0, 3, "b");
    const { approvalId, bindingsPreview, bindingsAdded } = await pending;
    assert.equal(bindingsAdded, 1);
    assert.deepEqual(bindingsPreview.map((b) => b.key), ["b"]);
    const result = await (viaRpc
      ? manager.call("backups.restore", { id, approvalId, confirm: true, excludeBindings: ["b"] })
      : manager.restore(id, approvalId));
    assert.equal(result.bindingsAdded, 1);
    assert.equal(store.binding("a"), null);
    assert.equal(store.binding("b").sessionId, "session-b");
    assert.equal(store.binding("c"), null);
  });
}

for (const [phase, code] of [["error", 4914], ["resumed", 4915], ["timer", 4914]]) {
  test("116 replacement QQ socket denial observed via " + phase, async (t) => {
    t.mock.timers.enable({ apis: ["setInterval"] });
    const socket = () => Object.assign(new EventEmitter(), { readyState: 1 });
    const bot = new EventEmitter(), done = Promise.withResolvers();
    const previous = socket();
    bot.gateway = { currentWs: previous };
    bot.start = () => { bot.emit("ready"); return done.promise; };
    bot.stop = () => done.resolve();
    bot.sendText = async () => ({});
    const gateway = new Gateway({ createBot: () => bot });
    t.after(() => gateway.close());
    await gateway.start({ appId: "offline", appSecret: "stub" });
    bot.gateway.currentWs = socket();
    if (phase === "timer") t.mock.timers.tick(5000);
    else bot.emit(phase, new Error("reconnecting"));
    previous.emit("close", 4914);
    assert.notEqual(gateway.snapshot().state, "failed");
    bot.gateway.currentWs.emit("close", code);
    assert.equal(gateway.snapshot().state, "failed");
    assert.equal(gateway.snapshot().error, "qq-permission-denied");
  });
}

test("116 WeChat ignores numeric and string self messages and sends the current agent version", async () => {
  const store = memory(), targets = new Targets(store);
  const capture = (message_type) => targets.captureWeixin("a", { ...account("a"), tokenRef: "ref" },
    { message_type, from_user_id: "peer", context_token: "context" });
  await capture(2);
  await capture("2");
  assert.deepEqual(store.records("weixin-encounter:"), {});
  await capture(1);
  assert.equal(Object.keys(store.records("weixin-encounter:")).length, 1);
  let body;
  const api = weixinApi({ fetchImpl: async (_url, options) => {
    body = JSON.parse(options.body);
    return Response.json({ ret: 0, msgs: [] });
  } });
  await api.getUpdates({ token: "stub" });
  assert.equal(body.base_info.bot_agent, "DeepSeekHarness/1.1.6");
});

test("116 grouping awaits the asynchronous workspace registry", async () => {
  const attached = [];
  const result = await groupUnattachedSessions({
    harness: { listSessionsForGrouping: async () => ({ sessions: [{ sessionId: "s", cwd: "workspace" }] }) },
    registry: { list: async () => [{ path: "workspace", attachSession: async (id) => attached.push(id) }] },
    samePath: (a, b) => a === b, allowedSessionIds: ["s"],
  });
  assert.equal(result.moved, 1);
  assert.deepEqual(attached, ["s"]);
});

test("116 queued policy writes recheck cancellation and expiry before and after ACL", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "policy116-")), store = memory();
  let now = Date.now(), hold = false;
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const bus = new K4({ root, store, account: (id) => account(id), now: () => now,
    secure: async () => {
      if (hold) { entered.resolve(); await release.promise; }
      return "S-1-5-21-TEST";
    },
  });
  t.after(async () => {
    release.resolve();
    await bus.close();
    rmSync(root, { recursive: true, force: true });
  });
  await bus.initialize();
  const input = { botId: "a", confirmScope: "jiarun-core:owner-text:D:/TASK" };
  await bus.enable(input);
  const prior = store.record("business:policy");
  hold = true;
  const enable = bus.enable(input, { expiresAt: now + 10 });
  await entered.promise;
  const controller = new AbortController();
  const disable = bus.disable({ botId: "a" }, { signal: controller.signal });
  controller.abort();
  now += 11;
  release.resolve();
  assert.equal((await enable).status, "REJECTED");
  assert.equal((await disable).status, "REJECTED");
  assert.deepEqual(store.record("business:policy"), prior);
});

test("116 a slow reminder tick does not block IPC polls or overlap itself", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "poll116-")), release = Promise.withResolvers();
  const bus = new K4({ root, store: memory(), account: (id) => account(id), accounts: () => [],
    secure: async () => "S-1-5-21-TEST" });
  t.after(async () => {
    release.resolve();
    await bus.close();
    rmSync(root, { recursive: true, force: true });
  });
  await bus.initialize();
  const poll = t.mock.method(BusinessQueue.prototype, "poll", async () => {});
  const tick = t.mock.method(bus.reminders, "tick", () => release.promise);
  t.mock.timers.enable({ apis: ["setInterval"] });
  bus.start();
  t.mock.timers.tick(250);
  for (let i = 0; i < 100 && poll.mock.callCount() < 2; i++) {
    await wait(5);
    t.mock.timers.tick(250);
  }
  assert.equal(poll.mock.callCount(), 2);
  assert.equal(tick.mock.callCount(), 1);
});

for (const mode of ["timeout", "close"]) {
  test("116 reconciliation cancels the active worker on " + mode, async (t) => {
    const taskRoot = mkdtempSync(join(tmpdir(), "reconcile116-"));
    const dir = join(taskRoot, "智能体文件", "状态", "交付");
    mkdirSync(dir, { recursive: true });
    const receipt = { operationId: "delivery-" + "a".repeat(32), sourceRevision: sourceRevision("sample") };
    writeFileSync(join(dir, "交付_20261201_101010_111111.json"), JSON.stringify({
      wechat_notified: false, wechat_skipped: false, items: [], wechat_text: "sample",
      wechat_result: { ...receipt, status: "UNKNOWN" },
    }));
    const entered = Promise.withResolvers(), deadline = new AbortController();
    const timeout = t.mock.method(AbortSignal, "timeout", () => deadline.signal);
    const worker = new DeliveryReconciler({
      taskRoot, now: () => Date.now() + 30000,
      lookup: async () => ({ ...receipt, status: "SENT", confirmed: true, dispatched: true, deliveryId: "n-" + "b".repeat(64) }),
      runWorker: ({ signal }) => {
        entered.resolve(signal);
        return new Promise(() => {});
      },
    });
    t.after(async () => {
      await worker.close();
      rmSync(taskRoot, { recursive: true, force: true });
    });
    const scan = worker.scan();
    const signal = await Promise.race([entered.promise, scan.then(() => assert.fail("worker never started"))]);
    if (mode === "close") await worker.close();
    else deadline.abort(new DOMException("expired", "TimeoutError"));
    await scan;
    assert.equal(signal.aborted, true);
    assert.equal(timeout.mock.calls[0].arguments[0], 15000);
    assert.equal(worker.diagnostics().lastFault, mode === "close" ? "none" : "reconcile-timeout");
  });
}

const source = (file) => readFileSync(join(import.meta.dirname, "..", file), "utf8");
test("116 package and root lock versions match, npm semver accepts all supported releases", () => {
  const require = createRequire(import.meta.url);
  const semver = require(require.resolve("semver", { paths: [join(dirname(process.execPath), "node_modules/npm")] }));
  for (const prefix of ["", "plugin/package/"]) {
    const pkg = JSON.parse(source(prefix + "package.json"));
    const lock = JSON.parse(source(prefix + "package-lock.json"));
    for (const item of [pkg, lock, lock.packages[""]]) assert.equal(item.version, "1.1.6");
    if (!prefix) continue;
    for (const version of ["0.2.2-rc.1", "0.3.0-rc.4", "0.4.0-rc.1", "0.4.0"]) {
      if (version.includes("-")) assert.equal(pkg.dsh.compatibility.dshReleases[version], "compatible");
      for (const range of [pkg.engines.dsh, pkg.dsh.compatibility.dsh, lock.packages[""].engines.dsh])
        assert.ok(semver.satisfies(version, range, { includePrerelease: false }));
    }
  }
});
test("116 build source excludes npm hidden lock and checks both skip-build integrity conditions", () => {
  const build = source("scripts/build.py");
  assert.match(build, /info\.name == "package\/node_modules\/\.package-lock\.json":\s+return None/);
  assert.match(build, /relative_to\(directory\)\.as_posix\(\) != "node_modules\/\.package-lock\.json"/);
  const skip = build.slice(build.indexOf("if options.skip_build:"), build.indexOf("build_bundles_if_available(root, allow_prebuilt="));
  assert.match(skip, /sha256\(payload_tgz\) != read_payload_hash\(installer_dir\):\s+fail/);
  assert.match(skip, /payload not in exe\.read_bytes\(\):\s+fail/);
});
