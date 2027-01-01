/**
 * Desktop-task delivery reconciliation worker coordinator (W4)
 */
import { spawn as pJ } from "node:child_process";
import { createHash } from "node:crypto";
import {
  lstat as a1,
  readFile as a3,
  realpath as cJ,
  readdir as uJ,
  stat as dJ,
} from "node:fs/promises";
import { isAbsolute as e3, join as J1, resolve as $9 } from "node:path";
import { fileURLToPath as lJ } from "node:url";
import { recordRuntimeFault, withTimeout as u } from "./shared-utils.mjs";
import { P0 } from "./state-store.mjs";
var iJ = /^交付_\d{8}_\d{6}_\d{6}\.json$/u,
  nJ = /^delivery-[0-9a-f]{32}$/u,
  oJ = /^[0-9a-f]{64}$/u,
  rJ = /^n-[0-9a-f]{64}$/u,
  J9 = new Set(["notification-event-filtered", "notifications-disabled"]),
  sJ = lJ(new URL("./delivery-reconcile-worker.py", import.meta.url)),
  t3 = ($) => $9($).toLowerCase(),
  tJ = ($, J) =>
    $.dev === J.dev &&
    $.ino === J.ino &&
    $.size === J.size &&
    $.mtimeNs === J.mtimeNs;
function aJ($, J, Z) {
  if (!$ || $.operationId !== J || $.sourceRevision !== Z) return !1;
  if ($.status === "SENT")
    return (
      $.confirmed === !0 && $.dispatched === !0 && rJ.test($.deliveryId ?? "")
    );
  return (
    $.status === "NOT_READY" &&
    J9.has($.reason) &&
    $.confirmed === !1 &&
    $.dispatched === !1
  );
}
async function eJ($) {
  let J = J1($, "智能体文件", "文档", "规范", "交接清单.json"),
    Z = await a1(J);
  if (!Z.isFile() || Z.isSymbolicLink() || Z.size > 131072)
    throw Error("runtime-unavailable");
  let N = JSON.parse(await a3(J, "utf8"))?.runtime?.local;
  if (
    typeof N !== "string" ||
    !e3(N) ||
    !/python(?:\d+(?:\.\d+)?)?\.exe$/iu.test(N)
  )
    throw Error("runtime-unavailable");
  if (!(await dJ(N)).isFile()) throw Error("runtime-unavailable");
  return N;
}
function terminate(child) {
  if (child.exitCode !== null || child.killed) return;
  try {
    child.kill("SIGKILL");
  } catch (err) {
    recordRuntimeFault("delivery-reconcile:kill", err);
  }
}
async function $Z({ taskRoot: $, request: J, children, signal }) {
  let Z = await eJ($),
    N = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows",
    Y = new Set([
      "SYSTEMROOT",
      "WINDIR",
      "PATH",
      "TEMP",
      "TMP",
      "USERPROFILE",
      "APPDATA",
      "LOCALAPPDATA",
    ]),
    _ = Object.fromEntries(
      Object.entries(process.env).filter(([X]) => Y.has(X.toUpperCase())),
    );
  return (
    Object.assign(_, {
      PSModulePath: J1(N, "System32", "WindowsPowerShell", "v1.0", "Modules"),
      JIARUN_TASK_ROOT: $,
      JIARUN_KEEP_RUNTIME: "1",
      PYTHONDONTWRITEBYTECODE: "1",
      PYTHONIOENCODING: "utf-8",
      PYTHONPATH: J1($, "智能体文件", "工具"),
    }),
    await new Promise((X) => {
      if (signal.aborted) return X("UNAVAILABLE");
      let G,
        U = !1,
        V = "",
        onAbort = () => terminate(G),
        Q = (H) => {
          if (U) return;
          U = !0;
          signal.removeEventListener("abort", onAbort);
          X(H);
        };
      try {
        G = pJ(Z, ["-B", "-X", "utf8", sJ], {
          cwd: $,
          env: _,
          windowsHide: !0,
          stdio: ["pipe", "pipe", "ignore"],
        });
        children.add(G);
        signal.addEventListener("abort", onAbort, { once: true });
      } catch {
        return X("UNAVAILABLE");
      }
      (G.once("error", () => Q("UNAVAILABLE")),
        G.stdout.setEncoding("utf8"),
        G.stdout.on("data", (H) => {
          if (((V += H), V.length > 16384)) (terminate(G), Q("UNAVAILABLE"));
        }),
        G.once("close", (H) => {
          children.delete(G);
          if (H !== 0) return Q("UNAVAILABLE");
          try {
            let z = JSON.parse(V);
            Q(
              [
                "UPDATED_SENT",
                "UPDATED_UNSENT",
                "UNCHANGED",
                "STALE",
                "SKIPPED",
                "UNCONFIRMED",
                "UNAVAILABLE",
              ].includes(z?.status)
                ? z.status
                : "UNAVAILABLE",
            );
          } catch {
            Q("UNAVAILABLE");
          }
        }),
        G.stdin.on("error", () => {}),
        G.stdin.end(JSON.stringify(J)));
    })
  );
}
class W4 {
  #children = new Set();
  #controller = new AbortController();
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y;
  #H = null;
  #z = null;
  #L = !1;
  #X = 0;
  #U = new Map();
  #V = new Map();
  #O = {
    examined: 0,
    matched: 0,
    updatedSent: 0,
    updatedUnsent: 0,
    faults: 0,
    lastFault: "none",
  };
  constructor({
    taskRoot: $,
    lookup: J,
    runWorker: Z = $Z,
    now: N = Date.now,
    minAgeMs: Y = 15000,
    intervalMs: _ = 30000,
  }) {
    if (
      typeof $ !== "string" ||
      !e3($) ||
      typeof J !== "function" ||
      typeof Z !== "function"
    )
      throw TypeError("Invalid reconciliation dependencies");
    ((this.#$ = $9($)),
      (this.#J = J1(this.#$, "智能体文件", "状态", "交付")),
      (this.#N = J),
      (this.#Z = Z),
      (this.#_ = N),
      (this.#Q = Y),
      (this.#Y = _));
  }
  diagnostics() {
    return { ...this.#O };
  }
  start() {
    if (this.#H || this.#L) return;
    ((this.#H = setInterval(() => void this.scan(), this.#Y)),
      this.#H.unref?.());
  }
  scan() {
    if (this.#L) return Promise.resolve();
    if (this.#z) return this.#z;
    let $ = this.#G()
      .catch(() => {
        (this.#O.faults++, (this.#O.lastFault = "unavailable"));
      })
      .finally(() => {
        if (this.#z === $) this.#z = null;
      });
    return ((this.#z = $), $);
  }
  async #G() {
    let $;
    try {
      $ = await a1(this.#J);
    } catch (_) {
      if (_.code === "ENOENT") return;
      throw _;
    }
    if (
      !$.isDirectory() ||
      $.isSymbolicLink() ||
      t3(await cJ(this.#J)) !== t3(this.#J)
    )
      return;
    let J = (await uJ(this.#J, { withFileTypes: !0 }))
      .filter((_) => _.isFile() && iJ.test(_.name))
      .map((_) => _.name)
      .sort();
    if (!J.length) return;
    let Z = [],
      N = 0;
    while (N < Math.min(J.length, 32) && Z.length < 2 && !this.#L) {
      let _ = J[(this.#X + N) % J.length];
      if ((N++, (this.#U.get(_)?.until ?? 0) > this.#_())) continue;
      let X = await this.#K(_);
      if (!X) continue;
      let G = await this.#N({
        operationId: X.operationId,
        sourceRevision: X.sourceRevision,
      });
      if (!aJ(G, X.operationId, X.sourceRevision)) continue;
      (this.#O.matched++, Z.push({ name: _, request: X }));
    }
    ((this.#X = (this.#X + N) % J.length),
      await Promise.all(
        Z.map(async ({ name: _, request: X }) => {
          if (this.#L) return;
          let G = "UNAVAILABLE";
          try {
            G = await u((signal) => this.#Z({
              taskRoot: this.#$, request: X, children: this.#children, signal,
            }), { signal: this.#controller.signal, timeoutMs: 15000 });
          } catch (err) {
            if (this.#L) return;
            if (err?.name === "TimeoutError" || err?.code === "reconcile-timeout")
              G = "reconcile-timeout";
            else recordRuntimeFault("delivery-reconcile:worker", err);
          }
          if (G === "UPDATED_SENT") this.#O.updatedSent++;
          else if (G === "UPDATED_UNSENT") this.#O.updatedUnsent++;
          if (G === "UNAVAILABLE" || G === "reconcile-timeout") {
            this.#O.faults++;
            this.#O.lastFault = G === "reconcile-timeout" ? G : "unavailable";
            let U = Math.min((this.#U.get(_)?.attempts ?? 0) + 1, 8),
              V = Math.max(
                1000,
                Math.min(30000, Number.isFinite(this.#Y) ? this.#Y : 30000),
              ),
              Q = Math.min(120000, V * 2 ** (U - 1));
            this.#U.set(_, { until: this.#_() + Q, attempts: U });
          } else this.#U.delete(_);
        }),
      ));
    let Y = new Set(J);
    for (let [_, X] of this.#U)
      if (!Y.has(_) || X.until + 600000 < this.#_()) this.#U.delete(_);
  }
  async #K($) {
    let J = J1(this.#J, $);
    try {
      let Z = await a1(J, { bigint: !0 });
      if (
        !Z.isFile() ||
        Z.isSymbolicLink() ||
        Z.size < 1n ||
        Z.size > 2097152n ||
        Z.nlink !== 1n ||
        Z.mtimeNs > BigInt(Math.floor(this.#_() - this.#Q)) * 1000000n
      )
        return null;
      let N = this.#V.get($);
      if (N && N.mtimeNs === Z.mtimeNs && N.size === Z.size) return null;
      let Y = () => {
          if (this.#V.size >= 500) this.#V.clear();
          return (this.#V.set($, { mtimeNs: Z.mtimeNs, size: Z.size }), null);
        },
        _ = await a3(J),
        X = await a1(J, { bigint: !0 });
      if (!tJ(Z, X) || BigInt(_.length) !== Z.size) return null;
      this.#O.examined++;
      let G = JSON.parse(new TextDecoder("utf-8", { fatal: !0 }).decode(_)),
        U = G?.wechat_result;
      if (
        !G ||
        G.wechat_notified !== !1 ||
        G.wechat_skipped !== !1 ||
        !Array.isArray(G.items) ||
        U?.status !== "UNKNOWN" ||
        typeof U.operationId !== "string" ||
        !nJ.test(U.operationId) ||
        typeof U.sourceRevision !== "string" ||
        !oJ.test(U.sourceRevision)
      )
        return Y();
      let V = G.wechat_text;
      if (
        typeof V !== "string" ||
        !V.trim() ||
        !V.isWellFormed() ||
        Array.from(V).length > 500 ||
        Buffer.byteLength(V) > 2000 ||
        P0(V) !== U.sourceRevision
      )
        return Y();
      let Q = G.wechat_status_query;
      if (
        Q?.operationId === U.operationId &&
        Q?.sourceRevision === U.sourceRevision &&
        Q.status === "NOT_READY" &&
        J9.has(Q.reason) &&
        Q.confirmed === !1 &&
        Q.dispatched === !1
      )
        return Y();
      return {
        path: J,
        sha256: createHash("sha256").update(_).digest("hex").toUpperCase(),
        bytes: _.length,
        mtime_ns: Z.mtimeNs.toString(),
        operationId: U.operationId,
        sourceRevision: U.sourceRevision,
      };
    } catch (Z) {
      if (
        ["ENOENT", "EACCES", "EPERM", "EBUSY"].includes(Z?.code) ||
        Z instanceof SyntaxError ||
        Z instanceof TypeError
      )
        return null;
      throw Z;
    }
  }
  async close() {
    this.#L = !0;
    clearInterval(this.#H);
    this.#H = null;
    this.#controller.abort();
    const exits = [...this.#children].map((child) => new Promise((resolve) => {
      child.once("close", resolve);
      terminate(child);
    }));
    await Promise.all([this.#z, ...exits]);
  }
}
export { W4 };
