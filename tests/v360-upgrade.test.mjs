import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MAIN_SETTINGS_CSS } from "../src/client/styles.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(HERE, "..");

test("OPT-01: prefers-reduced-motion opts into motion and preserves color transitions", () => {
  const styles = MAIN_SETTINGS_CSS;
  assert.ok(
    styles.includes("@media(prefers-reduced-motion:no-preference)"),
    "motion styles must opt in under prefers-reduced-motion:no-preference",
  );
  assert.ok(
    !styles.includes("@media(prefers-reduced-motion:reduce) { .sjr-page * { animation:none!important; transition:none!important } }"),
    "must not broadly kill all animations/transitions including non-motion colors",
  );
});

test("OPT-03 & DEF-08: shared-utils deduplication, surrogate-safe clip, and bounded fault ring buffer", async () => {
  const shared = await import("../src/server/shared-utils.mjs");
  const v331 = await import("../src/server/v331-features.mjs");
  shared.clearRuntimeFaults();

  // Surrogate-safe truncation parity
  const emoji = "😀😃😄😁😆😅😂🤣";
  assert.equal(shared.clipTextShared(emoji, 4), "😀😃😄😁…");
  assert.equal(v331.clipText(emoji, 4), "😀😃😄😁…");

  // Windows canonical path check
  const sample = path.join(os.tmpdir(), "dsh-line-bot-test");
  assert.equal(shared.sameLocalPath(sample, sample + path.sep), true);
  assert.equal(shared.sameLocalPath("", sample), false);

  // Ring buffer caps at 50 entries without disk writes
  for (let i = 0; i < 65; i++) {
    shared.recordRuntimeFault(`scope-${i}`, Object.assign(new Error(`boom-${i}`), { code: `E_${i}` }));
  }
  const latest = shared.getRecentRuntimeFaults(50);
  assert.equal(latest.length, 50);
  assert.equal(latest[0].scope, "scope-15");
  assert.equal(latest.at(-1).scope, "scope-64");
  assert.equal(shared.getRecentRuntimeFaults(10).length, 10);

  // ChannelManager diagnosticReport surfaces recentFaults in v1 schema
  const { q4 } = await import("../src/server/channel-manager.mjs");
  const report = q4({ source: "live", recentFaults: shared.getRecentRuntimeFaults(5) });
  assert.equal(report.schema, "dsh-channel-diagnostic-v1");
  assert.equal(report.recentFaults.length, 5);
  assert.equal(report.recentFaults.at(-1).code, "E_64");
  shared.clearRuntimeFaults();
});

test("OPT-02: SQLite synchronous=EXTRA + DELETE journal survives 5-bot concurrent write stress with zero WAL sidecars", async () => {
  const { R1 } = await import("../src/server/session-storage.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-v360-sqlite-"));
  const base = path.join(dir, "state");
  let store;
  try {
    store = await R1.open(base);
    const bots = ["wx-1", "wx-2", "wx-3", "qq-1", "qq-2"];
    await Promise.all(
      bots.map(async (botId) => {
        for (let i = 0; i < 50; i++) {
          await store.put(`stress:${botId}:${i}`, { botId, seq: i, ts: Date.now() });
        }
      }),
    );
    for (const botId of bots) {
      assert.equal(store.record(`stress:${botId}:49`)?.seq, 49);
    }
    assert.equal(fs.existsSync(`${base}.sqlite3`), true);
    assert.equal(fs.existsSync(`${base}.sqlite3-wal`), false);
    assert.equal(fs.existsSync(`${base}.sqlite3-shm`), false);
  } finally {
    await store?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("OPT-05: modular server & client splits expose clean boundaries and external copies include shared-utils.mjs", async () => {
  const serverFiles = [
    "src/server/shared-utils.mjs",
    "src/server/reminder-scheduler.mjs",
    "src/server/delivery-reconciler.mjs",
    "src/server/backup-manager.mjs",
  ];
  const clientFiles = [
    "src/client/ui-primitives.js",
    "src/client/reminders-view.js",
    "src/client/sidebar-marks.js",
  ];
  for (const rel of [...serverFiles, ...clientFiles]) {
    assert.equal(fs.existsSync(path.join(SRC_ROOT, rel)), true, `missing modular file: ${rel}`);
  }

  const ipc = await import("../src/server/business-ipc.mjs");
  for (const sym of ["K4", "M4", "O4", "W4", "e", "n", "b"]) {
    assert.equal(typeof ipc[sym] === "function", true, `business-ipc.mjs must re-export ${sym}`);
  }

  const buildBundles = fs.readFileSync(path.join(SRC_ROOT, "scripts", "build-bundles.mjs"), "utf8");
  assert.ok(buildBundles.includes('"./shared-utils.mjs"'), "build-bundles external list must include ./shared-utils.mjs");
  assert.ok(buildBundles.includes('"shared-utils.mjs"'), "SERVER_COPY_FILES must copy shared-utils.mjs to plugin/package/lib");
});

test("OPT-06: WinForms Launcher supports Windows theme detection and Marquee ProgressBar", () => {
  const launcher = fs.readFileSync(path.join(SRC_ROOT, "installer", "Launcher.cs"), "utf8");
  assert.ok(launcher.includes("using Microsoft.Win32;"), "Launcher.cs must import Microsoft.Win32");
  assert.ok(launcher.includes("AppsUseLightTheme"), "Launcher.cs must inspect Windows AppsUseLightTheme");
  assert.ok(launcher.includes("IsSystemLightTheme"), "Launcher.cs must adapt palette to light/dark Windows theme");
  assert.ok(launcher.includes("ProgressBarStyle.Marquee"), "InstallerForm must display Marquee progress indicator");
  assert.ok(launcher.includes("_progress.Visible = busy;"), "SetBusy must toggle _progress visibility");
});
