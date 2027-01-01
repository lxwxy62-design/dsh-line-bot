import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { R1 as Store } from "../src/server/session-storage.mjs";
import {
  n$ as Bridge,
  Q0 as conversation,
  pruneReplyArchiveDir,
} from "../src/server/session-bridge.mjs";
import { getRecentRuntimeFaults } from "../src/server/shared-utils.mjs";
import { L9 as reconcile } from "../src/server/diagnostic-report.mjs";

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-lb-102-"));
  t.after(() =>
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4 }),
  );
  return dir;
}
async function fixture(t) {
  const dir = temporary(t);
  const store = await Store.open(path.join(dir, "state"));
  return { dir, store };
}
const alpha = {
  channel: "weixin",
  botId: "a",
  scope: "direct",
  conversationId: "owner",
  senderId: "owner",
  messageId: "1",
  text: "offline",
};
const beta = { ...alpha, channel: "qq", botId: "b" };
function makeBridge(store, dir, ask, overrides = {}) {
  return new Bridge({
    store,
    workspace: () => dir,
    policy: () => ({ ownerId: "owner" }),
    harness: {
      ask,
      sessionExists: async () => true,
      createSession: async () => "shared",
    },
    send: async () => {},
    ...overrides,
  });
}

test("1.0.2 abrupt exit preserves committed claims and rolls back incomplete SQLite transaction", async (t) => {
  const base = path.join(temporary(t), "state");
  const moduleURL = new URL(
    "../src/server/session-storage.mjs",
    import.meta.url,
  ).href;
  const child = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
    import {R1} from ${JSON.stringify(moduleURL)};
    import {DatabaseSync} from "node:sqlite";
    const base=process.argv[1];
    setInterval(() => {}, 1000); // The lease helper is unrefed in standalone Node.
    const store=await R1.open(base);
    await store.claim("before");
    await store.claim("during");
    await store.markMessageSending("during");
    await store.claim("after");
    await store.finish("after","replied");
    const db=new DatabaseSync(base+".sqlite3");
    db.exec("BEGIN IMMEDIATE; DELETE FROM seen;");
    process.exit(77);
  `,
      base,
    ],
    { encoding: "utf8", timeout: 15000, windowsHide: true },
  );
  assert.equal(child.status, 77, child.stderr);
  const store = await Store.open(base);
  try {
    assert.equal(await store.recoverPending(), 2);
    assert.equal(await store.recoverPending(), 0);
    assert.deepEqual(
      store.listUncertain().map((x) => [x.id, x.status]),
      [
        ["during", "delivery-unknown"],
        ["before", "interrupted"],
      ],
    );
    for (const id of ["before", "during", "after"])
      assert.equal(await store.claim(id), false);
    await store.finish("during", "replied");
    assert.equal(store.countSeenStatuses(["delivery-unknown"]), 1);
    assert.equal(store.countSeenStatuses(["replied"]), 1);
  } finally {
    await store.close();
  }
});

test("1.0.2 stale history never rewrites final outcomes or acknowledged records", async (t) => {
  const { store } = await fixture(t);
  try {
    const tracking = {
      sessionId: "original",
      promptRpcId: "sjwx-" + randomUUID(),
      baselineSeq: 0,
    };
    await store.claim("m", { channel: "qq", botId: "b" });
    await store.prepareMessageTracking("m", tracking);
    await store.markMessageSending("m");
    await assert.rejects(
      store.markMessageSending("m"),
      /message-tracking-stale/,
    );
    await store.recoverPending();
    const apply = (outcome) =>
      store.reconcileMessage("m", "delivery-unknown", tracking, outcome);
    assert.equal(
      await store.reconcileMessage(
        "m",
        "delivery-unknown",
        { ...tracking, sessionId: "other" },
        "completed",
      ),
      false,
    );
    assert.equal(await apply("completed"), true);
    assert.equal(await apply("processing"), false);
    assert.equal(store.listUncertain()[0].outcome, "completed");
    assert.equal(await store.reviewSeen("m", "delivery-unknown"), true);
    assert.equal(await apply("ended"), false);
    assert.equal(await store.undoSeenReview("m"), true);
    assert.equal(store.listUncertain()[0].status, "delivery-unknown");
  } finally {
    await store.close();
  }
});

test("1.0.2 unavailable history cannot starve later reviews or invent a session after switching", async (t) => {
  const { store } = await fixture(t);
  try {
    for (let i = 0; i < 12; i++) {
      await store.claim("m" + i, { channel: "qq", botId: "b" });
      if (i < 11)
        await store.prepareMessageTracking("m" + i, {
          sessionId: "s" + i,
          promptRpcId: "sjwx-" + randomUUID(),
          baselineSeq: 0,
        });
    }
    await store.recoverPending();
    const harness = {
      inspectPromptOutcome: async ({ sessionId }) => {
        if (sessionId === "s10") return "completed";
        throw Error("offline");
      },
    };
    const refresh = () =>
      reconcile(store, harness, [
        { channel: "qq", botId: "b", currentSessionId: "wrong" },
      ]);
    await refresh();
    const { pending } = await refresh();
    assert.equal(pending.find((x) => x.id === "m10").outcome, "completed");
    assert.equal(pending.find((x) => x.id === "m11").sessionId, undefined);
    assert.equal(pending.length, 12);
  } finally {
    await store.close();
  }
});

test(
  "1.0.2 concurrent bridges isolate shared session, independent sessions proceed, lock releases",
  { timeout: 10000 },
  async (t) => {
    const { store, dir } = await fixture(t);
    const started = Promise.withResolvers(),
      release = Promise.withResolvers();
    try {
      for (const msg of [alpha, beta])
        await store.setBinding(conversation(msg), "shared", { workspace: dir });
      const one = makeBridge(store, dir, async () => {
        started.resolve();
        await release.promise;
        return "a";
      });
      const calls = [];
      const two = makeBridge(store, dir, async (sid) => {
        calls.push(sid);
        return "b";
      });
      const first = one.accept(alpha);
      await started.promise;
      assert.equal((await two.accept(beta)).reason, "session-in-use");
      assert.deepEqual(calls, []);
      await store.setBinding(conversation(beta), "separate", {
        workspace: dir,
      });
      assert.equal(
        (await two.accept({ ...beta, messageId: "2" })).status,
        "replied",
      );
      release.resolve();
      assert.equal((await first).status, "replied");
      await store.setBinding(conversation(beta), "shared", { workspace: dir });
      assert.equal(
        (await two.accept({ ...beta, messageId: "3" })).status,
        "replied",
      );
      assert.deepEqual(calls, ["separate", "shared"]);
    } finally {
      release.resolve();
      await store.close();
    }
  },
);

test("1.0.2 owner change between fragments stops dispatch and retains uncertain receipt", async (t) => {
  const { store, dir } = await fixture(t);
  try {
    let fragments = 0;
    const bridge = makeBridge(store, dir, async () => "abc ".repeat(1500), {
      policy: () => ({ ownerId: fragments ? "other" : "owner" }),
      send: async () => {
        fragments++;
      },
    });
    await bridge.accept(alpha);
    assert.equal(fragments, 1);
    assert.equal(store.listUncertain()[0].status, "delivery-unknown");
    assert.equal((await bridge.accept(alpha)).reason, "not-authorized");
  } finally {
    await store.close();
  }
});

test("1.0.2 diagnostics read the installed desktop manifest and refresh after a version change", async (t) => {
  const { X1: installedVersion } = await import("../src/server/channel-tools.mjs");
  const home = temporary(t);
  const dir = path.join(home, "profiles/desktop/node_modules/@shuangjin/dsh-weixin");
  fs.mkdirSync(dir, { recursive: true });
  const manifest = path.join(dir, "package.json");
  assert.equal(await installedVersion(home), null);
  const name = "@shuangjin/dsh-weixin";
  fs.writeFileSync(manifest, JSON.stringify({ name, version: "1.0.1" }));
  assert.equal(await installedVersion(home), "1.0.1");
  fs.writeFileSync(manifest, JSON.stringify({ name, version: "1.0.2" }, null, 2));
  assert.equal(await installedVersion(home), "1.0.2");
  assert.equal(await installedVersion(home, "../desktop"), null);
  fs.writeFileSync(manifest, JSON.stringify({ name: "other", version: "1.0.2" }));
  assert.equal(await installedVersion(home), null);
});

test("1.0.4 concurrent long-reply .md files at identical timestamp never collide", async (t) => {
  const { store, dir } = await fixture(t);
  const origNow = Date.now;
  const fixedTs = 1700000000000;
  Date.now = () => fixedTs;
  try {
    await store.setBinding(conversation(alpha), "s1", { workspace: dir });
    await store.setBinding(conversation(beta), "s2", { workspace: dir });
    const longText = "Long reply content. ".repeat(140);
    const sentFiles = [];
    const sentTexts = [];
    const make = () =>
      makeBridge(store, dir, async () => longText, {
        longReplyAsFile: () => true,
        send: async (_msg, text) => {
          sentTexts.push(text);
        },
        sendFile: async (_msg, file) => {
          sentFiles.push(file);
          return { status: "submitted" };
        },
      });
    const [r1, r2] = await Promise.all([
      make().accept({ ...alpha, messageId: "lr-1" }),
      make().accept({ ...beta, messageId: "lr-2" }),
    ]);
    assert.equal(r1.status, "replied");
    assert.equal(r2.status, "replied");
    const replyDir = path.join(dir, ".dsh-line-bot-replies");
    const files = fs
      .readdirSync(replyDir)
      .filter((name) => /^reply-1700000000000-[a-f0-9]{6}\.md$/.test(name));
    assert.equal(files.length, 2, `Expected 2 unique reply files, got: ${files.join(", ")}`);
    assert.equal(sentFiles.length, 2);
    const sentNames = new Set(sentFiles.map((f) => f.fileName));
    assert.equal(sentNames.size, 2);
    for (const file of sentFiles) {
      assert.match(file.fileName, /^reply-1700000000000-[a-f0-9]{6}\.md$/);
      assert.equal(Buffer.from(file.bytes).toString("utf8"), longText.trim());
    }
    assert.equal(sentTexts.length, 2);
    for (const text of sentTexts) {
      assert.match(text, /完整内容已整理为附件/);
    }
  } finally {
    Date.now = origNow;
    await store.close();
  }
});

test("1.0.4 long-reply .md aborts before writing file when owner changes", async (t) => {
  const { store, dir } = await fixture(t);
  try {
    await store.setBinding(conversation(alpha), "s-owner", { workspace: dir });
    let owner = "owner";
    let sent = 0;
    const bridge = makeBridge(
      store,
      dir,
      async () => {
        const text = "Protected long reply. ".repeat(140);
        owner = "other";
        return text;
      },
      {
        policy: () => ({ ownerId: owner }),
        longReplyAsFile: () => true,
        send: async () => {
          sent++;
        },
        sendFile: async () => {
          sent++;
          return { status: "submitted" };
        },
      },
    );
    const res = await bridge.accept({ ...alpha, messageId: "lr-owner-flip" });
    assert.equal(res.status, "failed");
    assert.equal(res.reason, "workspace-changed-needs-adoption");
    assert.equal(sent, 0);
    const replyDir = path.join(dir, ".dsh-line-bot-replies");
    const files = fs.existsSync(replyDir)
      ? fs.readdirSync(replyDir).filter((name) => name.endsWith(".md"))
      : [];
    assert.deepEqual(files, []);
  } finally {
    await store.close();
  }
});

test("1.0.5 long-reply .md rejects junction/symlink archive dir, falls back to text, and records fault", async (t) => {
  const { store, dir } = await fixture(t);
  const outsideDir = temporary(t);
  fs.symlinkSync(outsideDir, path.join(dir, ".dsh-line-bot-replies"), "junction");
  try {
    await store.setBinding(conversation(alpha), "s-link", { workspace: dir });
    const longText = "Boundary guarded reply. ".repeat(140);
    const sentTexts = [];
    let fileCalls = 0;
    const bridge = makeBridge(store, dir, async () => longText, {
      longReplyAsFile: () => true,
      send: async (_msg, text) => {
        sentTexts.push(text);
      },
      sendFile: async () => {
        fileCalls++;
        return { status: "submitted" };
      },
    });
    const res = await bridge.accept({ ...alpha, messageId: "lr-junction" });
    assert.equal(res.status, "replied");
    assert.equal(fileCalls, 0);
    assert.deepEqual(fs.readdirSync(outsideDir), []);
    assert.ok(sentTexts.length >= 2, "Expected segmented text fallback");
    assert.equal(sentTexts.join(""), longText.trim());
    const faults = getRecentRuntimeFaults(10);
    assert.ok(
      faults.some((f) => f.scope === "session-bridge:long-reply-file"),
      `Expected fault log for long-reply-file, got: ${JSON.stringify(faults)}`,
    );
  } finally {
    await store.close();
  }
});

test("1.0.5 pruneReplyArchiveDir only removes generated reply-*.md files and preserves user notes", (t) => {
  const dir = temporary(t);
  const base = Date.now() - 10_000;
  const keepUsers = ["notes.md", "README.md"];
  for (const name of keepUsers) {
    fs.writeFileSync(path.join(dir, name), `user ${name}`, "utf8");
  }
  const generated = [
    "reply-1000-aaaaaa.md",
    "reply-2000-bbbbbb.md",
    "reply-3000-cccccc.md",
    "reply-4000-dddddd.md",
  ];
  generated.forEach((name, idx) => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, `gen ${idx}`, "utf8");
    const ts = new Date(base + idx * 1000);
    fs.utimesSync(p, ts, ts);
  });
  pruneReplyArchiveDir(dir, 2);
  const remaining = fs.readdirSync(dir).sort();
  assert.deepEqual(
    remaining,
    ["README.md", "notes.md", "reply-3000-cccccc.md", "reply-4000-dddddd.md"].sort(),
  );
});
