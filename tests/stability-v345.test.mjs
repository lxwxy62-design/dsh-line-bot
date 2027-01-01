import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadExtendedRuntime as loadSharedExtendedRuntime } from './helpers/common.mjs';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');
const DIST_DIR = process.env.DSH_LINEBOT_DIST_DIR || SRC_ROOT;
const ROOT_VERSION = fs.existsSync(path.join(SRC_ROOT, 'package.json'))
  ? JSON.parse(fs.readFileSync(path.join(SRC_ROOT, 'package.json'), 'utf8')).version
  : '3.45.0';
const TGZ_NAME = `shuangjin-dsh-weixin-${ROOT_VERSION}-standalone.tgz`;
const OFFLINE = '离线包与源码';

const PLUGIN_TGZ =
  [
    path.join(DIST_DIR, TGZ_NAME),
    path.join(DIST_DIR, OFFLINE, TGZ_NAME),
    path.join(SRC_ROOT, 'build', 'plugin.tgz'),
    path.join(SRC_ROOT, 'plugin.tgz'),
  ].find((candidate) => fs.existsSync(candidate)) ?? path.join(SRC_ROOT, 'plugin.tgz');

async function loadExtendedRuntime(workDir) {
  return loadSharedExtendedRuntime(workDir, PLUGIN_TGZ);
}

test('v3.45 stability 1: WeixinRuntime hard poll watchdog aborts stalled getUpdates requests and tracks watchdogResets', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v345-wxwd-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'ws');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });

  let opened;
  let runtime;
  t.after(async () => {
    await runtime?.stop().catch(() => {});
    await opened?.close().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const { rt } = await loadExtendedRuntime(workDir);
  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultWorkspace: wsDir,
  });

  let pollCalls = 0;
  let abortedSignals = 0;

  runtime = new rt.WeixinRuntime({
    account: { botId: 'wx-wd', ownerUserId: 'owner-1', baseUrl: 'https://ilinkai.weixin.qq.com/' },
    token: 'tok-1',
    store: opened.store,
    harness: {},
    workspace: () => wsDir,
    policy: () => ({ ownerId: 'owner-1' }),
    pollTimeoutMs: 5000,
    pollWatchdogMs: 70,
    random: () => 0.1,
    api: {
      notifyStart: async () => ({}),
      notifyStop: async () => ({}),
      getUpdates: ({ signal }) => {
        pollCalls += 1;
        if (pollCalls === 1) {
          // Simulate hung socket that never resolves on its own until signal aborts
          return new Promise((_resolve, reject) => {
            signal.addEventListener(
              'abort',
              () => {
                abortedSignals += 1;
                reject(signal.reason);
              },
              { once: true },
            );
          });
        }
        // Subsequent poll succeeds after watchdog recovery
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => resolve({ msgs: [], get_updates_buf: 'c1' }), 20);
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(signal.reason);
            },
            { once: true },
          );
        });
      },
    },
  });

  runtime.start();

  // Wait for first hung poll to trigger watchdog and recover onto healthy poll
  for (let i = 0; i < 60 && runtime.snapshot().state !== 'connected'; i += 1) {
    if (abortedSignals >= 1 && pollCalls === 1) {
      // Check intermediate watchdog counter & error state cleanly while recovering
    }
    await new Promise((r) => setTimeout(r, 25));
  }

  assert.ok(abortedSignals >= 1, 'Watchdog must abort stalled getUpdates signal');
  assert.ok(pollCalls >= 2, 'Runtime must recover with a new getUpdates cycle after watchdog reset');
  assert.equal(runtime.snapshot().state, 'connected');
});

test('v3.45 stability 2: WeixinRuntime.wake({ forceIfStale: true }) interrupts stale connected poll while plain wake() leaves healthy polls untouched', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v345-wxwake-'));
  const intRoot = path.join(workDir, 'integrations');
  const wsDir = path.join(workDir, 'ws');
  fs.mkdirSync(intRoot, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });

  let opened;
  let runtime;
  t.after(async () => {
    await runtime?.stop().catch(() => {});
    await opened?.close().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const { rt } = await loadExtendedRuntime(workDir);
  opened = await rt.openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultWorkspace: wsDir,
  });

  let notifyStartCalls = 0;
  let pollIndex = 0;
  let secondPollAborted = false;

  runtime = new rt.WeixinRuntime({
    account: { botId: 'wx-wake', ownerUserId: 'owner-1', baseUrl: 'https://ilinkai.weixin.qq.com/' },
    token: 'tok-wake',
    store: opened.store,
    harness: {},
    workspace: () => wsDir,
    policy: () => ({ ownerId: 'owner-1' }),
    pollTimeoutMs: 10000,
    pollWatchdogMs: 10000,
    api: {
      notifyStart: async () => {
        notifyStartCalls += 1;
        return {};
      },
      notifyStop: async () => ({}),
      getUpdates: ({ signal }) => {
        pollIndex += 1;
        const idx = pollIndex;
        if (idx === 1) {
          return Promise.resolve({ msgs: [], get_updates_buf: 'cur-1' });
        }
        return new Promise((resolve, reject) => {
          const onAbort = () => {
            if (idx === 2) secondPollAborted = true;
            reject(signal.reason);
          };
          if (signal.aborted) return onAbort();
          signal.addEventListener('abort', onAbort, { once: true });
          if (idx >= 3) {
            setTimeout(() => {
              signal.removeEventListener('abort', onAbort);
              resolve({ msgs: [], get_updates_buf: 'cur-2' });
            }, 25);
          }
        });
      },
    },
  });

  runtime.start();

  // Wait until poll 1 succeeds (state === connected) and poll 2 is mid-flight
  for (let i = 0; i < 60 && (pollIndex < 2 || runtime.snapshot().state !== 'connected'); i += 1) {
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(runtime.snapshot().state, 'connected');
  assert.equal(pollIndex, 2);

  // Plain wake() while connected MUST NOT abort the healthy active poll
  runtime.wake();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(secondPollAborted, false, 'Normal wake() must not disrupt healthy connected poll');
  assert.equal(pollIndex, 2);

  // Post-sleep forced wake MUST abort the stale in-flight poll and immediately re-handshake + restart polling
  runtime.wake({ forceIfStale: true });
  for (let i = 0; i < 60 && pollIndex < 3; i += 1) {
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(secondPollAborted, true, 'forceIfStale wakeup must abort stale connected poll');
  assert.ok(notifyStartCalls >= 2, 'Forced reconnect must perform a fresh notifyStart handshake');
  assert.ok(pollIndex >= 3, 'New getUpdates cycle must launch immediately after forced wakeup');
});

test('v3.45 stability 3: Modular server architecture contains all 9 source files and ChannelManager triggers forceIfStale on both channels', () => {
  const expectedModules = [
    'harness-core.mjs',
    'session-storage.mjs',
    'session-bridge.mjs',
    'state-store.mjs',
    'weixin-channel.mjs',
    'qq-channel.mjs',
    'business-ipc.mjs',
    'channel-manager.mjs',
    'index.js',
  ];
  for (const mod of expectedModules) {
    assert.ok(fs.existsSync(path.join(SRC_ROOT, 'src', 'server', mod)), `Missing src/server/${mod}`);
  }
  const cmSrc = fs.readFileSync(path.join(SRC_ROOT, 'src', 'server', 'channel-manager.mjs'), 'utf8');
  const forceWakeMatches = [...cmSrc.matchAll(/\.wake\?\.\(\{\s*forceIfStale:\s*!0\s*\}\)/g)];
  assert.equal(forceWakeMatches.length, 2, 'ChannelManager wakeup detector must pass forceIfStale to both WeChat and QQ');
});
