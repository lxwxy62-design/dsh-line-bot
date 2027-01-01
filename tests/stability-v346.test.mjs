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
  : '3.46.0';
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

test('v3.46 polish 1: WeixinMonitor & ChannelManager do not write debug logs on disk unless DSH_WEIXIN_DEBUG=1', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-lb-v346-nolog-'));
  const dshHome = path.join(workDir, 'dsh-home');
  const intDir = path.join(dshHome, 'integrations', 'shuangjin-weixin');
  const wsDir = path.join(workDir, 'ws');
  fs.mkdirSync(intDir, { recursive: true });
  fs.mkdirSync(wsDir, { recursive: true });

  const prevDshHome = process.env.DSH_HOME;
  const prevDebug = process.env.DSH_WEIXIN_DEBUG;
  process.env.DSH_HOME = dshHome;
  delete process.env.DSH_WEIXIN_DEBUG;

  let opened;
  let manager;
  let monitor;
  t.after(async () => {
    if (prevDshHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = prevDshHome;
    if (prevDebug === undefined) delete process.env.DSH_WEIXIN_DEBUG;
    else process.env.DSH_WEIXIN_DEBUG = prevDebug;
    await monitor?.close().catch(() => {});
    await manager?.close().catch(() => {});
    await opened?.close().catch(() => {});
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const { rt } = await loadExtendedRuntime(workDir);

  monitor = new rt.WeixinMonitor({
    api: {
      beginLogin: async () => ({
        qrcode: 'qr-tok-123',
        qrUrl: 'https://ilinkai.weixin.qq.com/qr/demo',
      }),
      pollLogin: async () => ({ status: 'expired' }),
    },
    register: async () => 'wx-1',
    encodeQr: async () =>
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  });
  await monitor.start();
  await new Promise((r) => setTimeout(r, 30));
  await monitor.close();

  assert.equal(fs.existsSync(path.join(intDir, 'qr-debug.log')), false, 'qr-debug.log must stay absent by default');

  opened = await rt.openStateStore({
    integrationRoot: path.join(dshHome, 'integrations'),
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultWorkspace: wsDir,
  });

  manager = new rt.ChannelManager({
    store: opened.store,
    harness: { listModels: async () => ({ groups: [] }), listSessionsForGrouping: async () => ({ workspaces: [], sessions: [] }) },
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    defaultWorkspace: wsDir,
    businessRoot: path.join(intDir, 'business-bridge'),
    businessTaskRoot: path.join(workDir, 'task-ipc'),
    registry: () => ({ list: () => [] }),
  });

  await manager.__gq();
  assert.equal(fs.existsSync(path.join(intDir, 'group-debug.log')), false, 'group-debug.log must stay absent by default');
});

test('v3.46 polish 2: Client error map localizes all v3.45/channel watchdog & connect error codes into Chinese', () => {
  const clientPath = path.join(SRC_ROOT, 'plugin', 'package', 'lib', 'client.js');
  const clientSrc = fs.readFileSync(clientPath, 'utf8');
  for (const [code, zhFragment] of [
    ['weixin-poll-watchdog-timeout', '微信长轮询响应超时'],
    ['weixin-wake-reconnect', '系统唤醒后正在重新建立微信连接'],
    ['weixin-timeout-or-cancelled', '微信请求超时或已取消'],
    ['weixin-invalid-updates', '微信返回消息格式异常'],
    ['weixin-connection-failed', '微信连接暂时失败'],
    ['weixin-http-error', '微信接口响应异常'],
    ['channel-start-failed', '消息通道启动失败'],
    ['qq-connect-failed', 'QQ 连接失败'],
    ['qq-not-configured', 'QQ 账号尚未完成配置'],
  ]) {
    assert.ok(clientSrc.includes(code), `client bundle must map ${code}`);
    assert.ok(clientSrc.includes(zhFragment), `client bundle must include localized copy for ${code}`);
  }
});

test('v3.46 polish 3: ChannelManager clears grouping timer & account tracking maps on removeBot() and close()', async () => {
  const cmSrc = fs.readFileSync(path.join(SRC_ROOT, 'src', 'server', 'channel-manager.mjs'), 'utf8');
  assert.match(cmSrc, /removeBot[\s\S]*?this\.#K\.delete\(`\$\{\$\}:\$\{J\}`\)/);
  assert.match(cmSrc, /removeBot[\s\S]*?this\.#W\.delete\(/);
  assert.match(cmSrc, /close\(\)[\s\S]*?clearTimeout\(this\.__gqT\)[\s\S]*?this\.#K\.clear\(\)[\s\S]*?this\.#B\.clear\(\)[\s\S]*?this\.#W\.clear\(\)/);
});
