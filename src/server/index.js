/**
 * DSH plugin entrypoint wiring desktop runtime, IPC & settings
 */
import { existsSync } from "node:fs";
import { resolve as G1, join as R9 } from "node:path";
import { mkdir as T9 } from "node:fs/promises";
import { homedir as wZ } from "node:os";
import { createDesktopNotificationBridge } from "./v335-desktop-notify.mjs";
import {
  A6,
  a0,
  cleanupOutboundStaging,
  hostRoot,
  g6,
  h$,
  m6,
  u,
  y$,
} from "./harness-core.mjs";
import { c1, x3 } from "./state-store.mjs";
import { N4, y3, z0 } from "./qq-channel.mjs";
import { X2, f4, q4 } from "./channel-manager.mjs";
import { P9, X1, q9 } from "./channel-tools.mjs";
import { v2 } from "./session-storage.mjs";
import { n$, Q0 } from "./session-bridge.mjs";
import { $4, a2, k3, I3 } from "./weixin-channel.mjs";
import { u3, V4 } from "./business-ipc.mjs";

var FG = "shuangjin-dsh-weixin",
  EG = ["connection", "credentials", "typertGateway"],
  f9 = new Set([
    "lease-lost",
    "store-invalid",
    "store-conflict",
    "store-disappeared",
    "store-io-failed",
  ]);
function x9($) {
  let J = {
    "lease-busy": "另一实例仍持有通道，稍后会自动重试。",
    "migration-session-workspace-unverified":
      "无法确认原会话属于当前工作区，通道已暂停迁移并会自动重试。",
    "migration-settings-missing":
      "旧账号的工作区设置缺失，通道已暂停迁移并会自动重试。",
    "migration-workspace-missing":
      "旧账号的工作区无效，通道已暂停迁移并会自动重试。",
    "migration-credential-missing":
      "旧账号凭据暂不可用，通道已暂停迁移并会自动重试。",
    "store-invalid": "通道状态文件无法读取，已停止自动处理并会重试。",
    "store-conflict": "通道状态发生冲突，已停止自动处理并会重试。",
    "store-sqlite-unavailable":
      "当前 DSH 运行环境不支持所需的状态存储，通道未启动。请检查 DSH 运行环境。",
    "store-database-missing":
      "通道数据库缺失，已保留原有状态并暂停启动。请检查数据文件。",
    "store-migration-conflict":
      "发现新旧状态不一致，已停止迁移以保护会话和通知记录。",
    "store-backup-invalid": "旧状态备份未通过校验，通道已暂停迁移。",
    "migration-verification-failed": "状态迁移校验失败，旧数据未被覆盖。",
    "store-disappeared": "通道数据库不可访问，处理已暂停。请检查存储位置。",
    "store-io-failed":
      "通道数据库读写失败，已暂停处理。请检查磁盘空间和访问权限。",
    "lease-lost": "通道锁已失效，处理已暂停并会尝试恢复。",
  };
  return Object.hasOwn(J, $?.code)
    ? J[$.code]
    : "通道启动失败，正在重试。请检查账号、工作区和 DSH 会话状态。";
}
async function MG($) {
  await $.inject(
    ["sessionController", "workspaceController", "systemPrompt"],
    async (J) => {
      let Z = process.env.DSH_HOME || R9(wZ(), ".dsh"),
        N = G1(Z, "integrations"),
        _ = G1(Z, "line bot"),
        G = G1(
          process.env.JIARUN_TASK_ROOT ||
            (existsSync("D:/TASK")
              ? "D:/TASK"
              : R9(N, "shuangjin-weixin", "tasks")),
        ),
        U,
        V,
        Q,
        L,
        H,
        z,
        D = !1,
        W = "正在启动消息通道。",
        B = /^[A-Za-z0-9_-]{1,64}$/u.test(process.env.DSH_PROFILE ?? "")
          ? process.env.DSH_PROFILE
          : "desktop",
        O = async () => {
          let pending = H;
          if (!pending) return;
          H = null;
          let firstErr = null;
          try {
            await pending.manager?.close();
          } catch (err) {
            firstErr = err;
          }
          try {
            await pending.opened?.close();
          } catch (err) {
            if (!firstErr) firstErr = err;
          }
          if (firstErr) throw firstErr;
        },
        K = (C) => {
          if (D || !V || z) return;
          (clearTimeout(L),
            (W = x9(C)),
            (H = { manager: V, opened: U }),
            (V = null),
            (U = null),
            (z = O()
              .catch(() => {})
              .finally(() => {
                if (((z = null), !D))
                  (clearTimeout(L), (L = setTimeout(F, 1e4)), L.unref?.());
              })));
        };
      const unregisterRpc = q9(J, async (C, q, k) => {
        if (!D && V)
          try {
            let x = await V.call(C, q, k);
            if (C === "diagnostic.export")
              return q4(x, { installedVersion: await X1(Z, B) });
            return C === "status"
              ? { ...x, installedVersion: await X1(Z, B) }
              : x;
          } catch (x) {
            if (f9.has(x?.code)) K(x);
            throw x;
          }
        if (C === "status")
          return {
            apiVersion: h$,
            pluginVersion: a0,
            installedVersion: await X1(Z, B),
            bots: [],
            startupError: W,
            businessError: null,
            weixinScan: { state: "idle" },
            qqScan: { state: "idle" },
          };
        if (C === "diagnostic.export")
          return X2({
            source: "live",
            status: {
              apiVersion: h$,
              pluginVersion: a0,
              installedVersion: await X1(Z, B),
              startupError: W,
              bots: [],
            },
          });
        throw Object.assign(Error("service-starting"), {
          code: "service-starting",
        });
      });
      let desktopNotify = createDesktopNotificationBridge({
        ctx: J,
        getManager: () => V,
        isChannelOwnedSession: (sid) => {
          let ow = A6(hostRoot(J)).ownerships.get(sid);
          return Boolean(ow && [...ow].some((o) => !o.completed));
        },
      });
      let M = m6(J, _);
      J.inject(["tools"], (C) => {
        if (!C?.tools?.register) return;
        P9(C, {
          harness: M,
          authorize: (q) => !D && V?.reminderOriginAllowed(q) === !0,
          call: (q, k) => {
            if (D || !V)
              throw Object.assign(Error("service-starting"), {
                code: "service-starting",
              });
            return V.call(q, k);
          },
        });
      });
      let WSREG = null;
      J.inject(["workspaceRegistry"], (__c) => {
        WSREG = (__c && __c.workspaceRegistry) || null;
      });
      let F = () => {
          if (D || Q || V || z) return;
          Q = (async () => {
            let C, q;
            try {
              if (
                (await O(),
                await T9(_, { recursive: !0 }).catch(() => {}),
                (C = await x3({
                  integrationRoot: N,
                  credentials: J.credentials,
                  harness: M,
                  defaultQqWorkspace: _,
                })),
                (q = new f4({
                  store: C.store,
                  harness: M,
                  credentials: J.credentials,
                  registry: () => WSREG,
                  defaultWorkspace: _,
                  businessRoot: R9(N, "shuangjin-weixin", "business-bridge"),
                  businessTaskRoot: G,
                })),
                await q.initialize(),
                D)
              ) {
                (await q.close(), await C.close());
                return;
              }
              ((U = C), (V = q), (W = null));
            } catch (k) {
              if (q || C) H = { manager: q, opened: C };
              if ((await O().catch(() => {}), !D))
                ((W = x9(k)), (L = setTimeout(F, 1e4)), L.unref?.());
            }
          })().finally(() => {
            Q = null;
          });
        },
        j = setInterval(() => {
          if (!U || !V || z || D) return;
          try {
            U.store.verify();
          } catch (C) {
            if (f9.has(C?.code)) K(C);
          }
        }, 1e4);
      (j.unref?.(),
        J.effect(
          () => async () => {
            D = !0;
            const closingManager = V;
            const closingOpened = U;
            V = null;
            U = null;
            desktopNotify.dispose();
            try {
              unregisterRpc();
            } catch {}
            clearTimeout(L);
            clearInterval(j);
            await Q;
            await z;
            try {
              await closingManager?.close();
            } catch {}
            try {
              await closingOpened?.close();
            } catch {}
            await O().catch(() => {});
            await cleanupOutboundStaging().catch(() => {});
            c1();
          },
          "sj-weixin: stop channels",
        ),
        F());
    },
  );
}
export { FG as name, EG as inject, MG as apply };

export const __SJ_RUNTIME_EXPORTS = Object.freeze({
  n$,
  I3,
  y3,
  N4,
  k3,
  x3,
  y$,
  m6,
  A6,
  P9,
  g6,
  f4,
  Q0,
  v2,
  u3,
  V4,
  $4,
  a2,
  cleanupOutboundStaging,
});
