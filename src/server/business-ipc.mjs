/**
 * Business IPC coordinator, desktop delivery & lifecycle facade (K4, B4)
 */
import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  rename,
  unlink,
} from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { formatTemplate as T, recordRuntimeFault, withTimeout as u } from "./shared-utils.mjs";
import { m0 } from "./harness-protocol.mjs";
import { f0 } from "./media-artifacts.mjs";
import { storedSharedWorkspace } from "./shared-workspace.mjs";
import { B0, S, f, s } from "./session-storage.mjs";
import { Q0, g0, l, y1 } from "./session-bridge.mjs";
import { P0, W0, i0 } from "./state-store.mjs";
import { n, b, O4 } from "./reminder-scheduler.mjs";
import { e, M4 } from "./backup-manager.mjs";
import { W4 } from "./delivery-reconciler.mjs";
import { _4, r$ } from "./qq-delivery.mjs";
import { G4, Q4, V4, X$, u3 } from "./notification-policy.mjs";

const D4 = join,
  V$ = join,
  hJ = resolve,
  Y9 = isAbsolute,
  JZ = mkdir,
  t1 = lstat,
  IJ = readdir,
  yJ = rename,
  wJ = copyFile,
  n3 = unlink,
  bJ = fsConstants;

var vJ = ($) => createHash("sha256").update(JSON.stringify($)).digest("hex"),
  gJ = ($) => `reminder-${vJ([$.operationId])}.json`,
  r3 = ($) => typeof $ === "string" && /^reminder-task[123]-\d{8}$/u.test($),
  o3 = ($) => typeof $ === "string" && /^[A-Za-z0-9_-]{1,128}$/u.test($),
  s1 = ($) =>
    $ &&
    $.version === 1 &&
    [
      "PREPARED",
      "PENDING",
      "CLAIMING",
      "SENT",
      "UNKNOWN",
      "TRANSFERRED",
      "REJECTED",
    ].includes($.state) &&
    o3($.policyId) &&
    o3($.botId) &&
    r3($.operationId) &&
    typeof $.sid === "string" &&
    /^S-1-5-21-(\d+-){2}\d+-\d+$/u.test($.sid) &&
    typeof $.workspace === "string" &&
    $.workspace.length > 0 &&
    $.workspace.length <= 4096 &&
    /^[0-9a-f]{64}$/u.test($.ownerBinding ?? "") &&
    /^[0-9a-f]{64}$/u.test($.sourceRevision ?? "") &&
    Number.isSafeInteger($.createdAt) &&
    Number.isSafeInteger($.expiresAt) &&
    $.expiresAt > $.createdAt &&
    $.expiresAt - $.createdAt <= 86400000 &&
    (["SENT", "UNKNOWN", "TRANSFERRED", "REJECTED"].includes($.state) ||
      (typeof $.text === "string" &&
        $.text.trim() &&
        $.text.isWellFormed() &&
        Array.from($.text).length <= 500 &&
        Buffer.byteLength($.text) <= 2000 &&
        P0($.text) === $.sourceRevision));
async function s3($, J) {
  if (!r3(J?.operationId)) return !1;
  try {
    let Z = hJ($);
    for (let G of [null, "智能体文件", "状态", "提醒处理", "投递"]) {
      if (G) Z = V$(Z, G);
      let U = await t1(Z);
      if (!U.isDirectory() || U.isSymbolicLink()) return !1;
    }
    let N = V$(Z, `${J.operationId}.json`),
      Y = await t1(N, { bigint: !0 });
    if (!Y.isFile() || Y.isSymbolicLink() || Y.size > 16384n) return !1;
    let _ = await s(N, 16384),
      X = await t1(N, { bigint: !0 });
    if (
      Y.dev !== X.dev ||
      Y.ino !== X.ino ||
      Y.size !== X.size ||
      Y.mtimeNs !== X.mtimeNs
    )
      return !1;
    return (
      _?.version === 1 &&
      _.operationId === J.operationId &&
      _.sourceRevision === J.sourceRevision &&
      _.status === "QUEUED" &&
      _.deferred === !0 &&
      _.confirmed === !1 &&
      _.dispatched === !1
    );
  } catch (Z) {
    if (Z?.code === "ENOENT" || Z?.code === "store-invalid") return !1;
    throw Z;
  }
}
class B4 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y;
  #H = 0;
  #z = 0;
  constructor({
    root: $,
    secure: J,
    policy: Z,
    status: N,
    notify: Y,
    journal: _,
    now: X = Date.now,
  }) {
    ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#Z = N),
      (this.#_ = Y),
      (this.#Q = _),
      (this.#Y = X));
  }
  async poll() {
    if (this.#Y() < this.#H) return;
    this.#H = this.#Y() + 1000;
    let $ = V$(this.#$, "deferred"),
      J = (await IJ($))
        .filter((N) => /^reminder-[a-f0-9]{64}\.json$/u.test(N))
        .sort();
    if (!J.length) return;
    await this.#J([]);
    let Z = this.#z % J.length;
    this.#z = Z + 1;
    for (let N of [J[Z]]) {
      let Y = V$($, N);
      try {
        try {
          await this.#J([Y]);
        } catch {
          (await this.#J([]), await this.#L(Y));
          continue;
        }
        let _;
        try {
          _ = await s(Y, 16384);
        } catch (G) {
          if (G?.code !== "store-invalid") throw G;
          await this.#L(Y);
          continue;
        }
        if (!s1(_) || N !== gJ(_)) {
          await this.#L(Y);
          continue;
        }
        let X;
        try {
          X = await this.#X(N);
        } catch (G) {
          if (
            !["store-invalid", "business-private-ipc-unverified"].includes(
              G?.code,
            )
          )
            throw G;
          (await this.#J([]), await this.#L(Y));
          continue;
        }
        if (X) {
          if (
            !s1(X) ||
            X.operationId !== _.operationId ||
            X.sourceRevision !== _.sourceRevision ||
            X.policyId !== _.policyId ||
            !["SENT", "UNKNOWN", "TRANSFERRED", "REJECTED"].includes(X.state)
          ) {
            await this.#L(Y);
            continue;
          }
          await n3(Y);
          continue;
        }
        if (["SENT", "UNKNOWN", "TRANSFERRED", "REJECTED"].includes(_.state)) {
          await this.#U(Y, N);
          continue;
        }
        await this.#O(Y, N, _);
      } catch (_) {
        if (_?.code !== "ENOENT") throw _;
      }
    }
  }
  async #L($) {
    try {
      await yJ(
        $,
        V$(this.#$, "deferred-archive", `invalid-${randomUUID()}.json`),
      );
    } catch (J) {
      if (J?.code !== "ENOENT") throw J;
    }
  }
  async #X($) {
    let J = V$(this.#$, "deferred-archive", $);
    try {
      return (await t1(J), await this.#J([J]), await s(J, 16384));
    } catch (Z) {
      if (Z?.code === "ENOENT") return null;
      throw Z;
    }
  }
  async #U($, J) {
    try {
      await wJ($, V$(this.#$, "deferred-archive", J), bJ.COPYFILE_EXCL);
    } catch (Z) {
      if (Z?.code === "ENOENT") return;
      if (Z?.code !== "EEXIST") throw Z;
      let N = await this.#X(J),
        Y = await s($, 16384);
      if (
        !s1(N) ||
        !s1(Y) ||
        N.operationId !== Y.operationId ||
        N.sourceRevision !== Y.sourceRevision ||
        N.policyId !== Y.policyId
      )
        throw Error("deferred-archive-conflict");
    }
    await n3($);
  }
  async #V($, J, Z, N, Y) {
    (await B0(
      $,
      { ...Z, state: N, reason: Y, text: void 0, completedAt: this.#Y() },
      16384,
    ),
      await this.#U($, J));
  }
  async #O($, J, Z) {
    let N = this.#Y(),
      Y = this.#N();
    if (!Y) {
      if (N > Z.expiresAt)
        return this.#V($, J, Z, "UNKNOWN", "authorization-unavailable");
      return;
    }
    if (
      Y.policyId !== Z.policyId ||
      Y.botId !== Z.botId ||
      Y.ownerBinding !== Z.ownerBinding ||
      Y.workspace !== Z.workspace ||
      Y.sid !== Z.sid
    )
      return this.#V($, J, Z, "UNKNOWN", "authorization-changed");
    let _ = {
        policyId: Z.policyId,
        operationId: Z.operationId,
        sourceRevision: Z.sourceRevision,
      },
      X = await this.#Z(_);
    if (!X || typeof X.status !== "string") {
      if (N > Z.expiresAt)
        return this.#V($, J, Z, "UNKNOWN", "status-unavailable");
      return;
    }
    if (X.status !== "NOT_FOUND") {
      if (X.status === "NOT_READY" && X.reason === "account-unavailable") {
        if (N > Z.expiresAt)
          return this.#V($, J, Z, "UNKNOWN", "status-unavailable");
        return;
      }
      if (X.sourceRevision && X.sourceRevision !== Z.sourceRevision)
        return this.#V($, J, Z, "REJECTED", "operation-content-conflict");
      if (X.status === "SENT") return this.#V($, J, Z, "SENT", "already-sent");
      if (X.status === "QUEUED")
        return this.#V($, J, Z, "TRANSFERRED", "already-queued");
      if (["UNKNOWN", "IN_FLIGHT", "DISPATCHING"].includes(X.status))
        return this.#V($, J, Z, "UNKNOWN", "result-unknown-no-retry");
      if (["REJECTED", "NOT_READY", "SKIPPED", "SUPERSEDED"].includes(X.status))
        return this.#V($, J, Z, "REJECTED", "previous-operation-finished");
      return;
    }
    if (Z.state === "CLAIMING")
      return this.#V($, J, Z, "UNKNOWN", "interrupted-no-retry");
    if (!(await this.#Q(Z))) {
      if (N > Z.expiresAt)
        return this.#V($, J, Z, "UNKNOWN", "business-journal-unconfirmed");
      return;
    }
    if (N < Z.createdAt - 1000 || N > Z.expiresAt)
      return this.#V($, J, Z, "REJECTED", "expired");
    if (Y.enabled !== !0) return;
    let G = { ...Z, state: "CLAIMING" };
    await B0($, G, 16384);
    let U;
    try {
      U = await this.#_({ ..._, text: Z.text });
    } catch {
      return this.#V($, J, G, "UNKNOWN", "submit-unknown-no-retry");
    }
    if (U?.status === "SENT")
      return this.#V($, J, G, "SENT", "provider-confirmed");
    if (U?.status === "QUEUED")
      return this.#V($, J, G, "TRANSFERRED", "accepted-by-plugin");
    if (U?.status === "UNKNOWN" || !U?.status)
      return this.#V($, J, G, "UNKNOWN", "result-unknown-no-retry");
    return this.#V($, J, G, "REJECTED", "not-sent");
  }
}
export function normSourceRoot(p) {
  if (typeof p !== "string" || !p.trim()) return "";
  const root = resolve(p.trim());
  return process.platform === "win32" ? root.replaceAll("\\", "/").toLowerCase() : root;
}
export function matchesBusinessScope(scope, root) {
  return Boolean(root) && (scope === `jiarun-core:owner-text:${root}` ||
    (scope === J2 && normSourceRoot(root) === normSourceRoot("D:/TASK")));
}
var J2 = "jiarun-core:owner-text:D:/TASK",
  normalizeSourceRoot = (p) => {
    if (typeof p !== "string" || !p.trim()) return "D:/TASK";
    const slash = p.trim().replaceAll("\\", "/").replace(/\/+$/u, "");
    return slash.toLowerCase() === "d:/task" ? "D:/TASK" : slash || "/";
  },
  e1 = ($) => typeof $ === "string" && /^[A-Za-z0-9_-]{1,128}$/u.test($),
  $2 = ($, J) =>
    $ &&
    typeof $ === "object" &&
    !Array.isArray($) &&
    Object.keys($).every((Z) => J.includes(Z)),
  C0 = ($, J, Z = {}) => ({ status: $, reason: J, retryable: !1, ...Z });
class K4 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y;
  #H = randomUUID();
  #z;
  #L;
  #X = null;
  #U = null;
  #Urem = null;
  #V = !1;
  #O = null;
  #G = null;
  #K = Promise.resolve();
  #B;
  #W;
  #D;
  #E = new AbortController();
  #C;
  #j;
  #M;
  #sourceRoot;
  constructor({
    root: $,
    store: J,
    account: Z,
    secure: N,
    accounts: Y,
    now: _ = Date.now,
    reminderJournalRoot: X,
    deliveryTaskRoot: G,
    deliveryReconcileOptions: U = {},
  }) {
    if (!$ || !J || typeof Z !== "function" || typeof N !== "function")
      throw TypeError("Business host dependencies required");
    if (
      ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#Z = N),
      (this.#C = _),
      (this.#j = X || G || "D:/TASK"),
      (this.#sourceRoot = normalizeSourceRoot(G || X || "D:/TASK")),
      (this.#L = new i0({ store: J, account: Z, policy: () => this.#Y })),
      (this.#B = Y
        ? new Q4({ store: J, accounts: Y, policy: () => this.#Y, now: _ })
        : null),
      (this.#W = Y
        ? new O4({
            store: J,
            accounts: Y,
            settings: (V, Q) => this.#B.settings(V, Q),
            now: _,
          })
        : null),
      G && Y)
    )
      this.#M = new W4({
        ...U,
        taskRoot: G,
        now: _,
        lookup: (V) => {
          let Q = this.automaticStatus(),
            L = this.#Y;
          if (!Q.enabled || !Q.scopeBound || !L) return null;
          return this.#T(
            "status",
            { ...V, policyId: L.policyId, receiptReadback: !0 },
            void 0,
            { expiresAt: this.#C() + 5000 },
          );
        },
      });
  }
  async initialize() {
    let $ = (this.#_ = [
        this.#$,
        ...[
          "requests",
          "processing",
          "receipts",
          "archive",
          "deferred",
          "deferred-archive",
        ].map((N) => D4(this.#$, N)),
      ]),
      J = async (N) => {
        if ((await this.#Z($, !1, N)) !== this.#Q)
          throw Error("business-principal-changed");
      };
    ((this.#z = new _4({
      root: this.#$,
      epoch: this.#H,
      secure: J,
      secureFilesIncludeDirectories: !0,
      dispatch: (N, Y, _, X) => this.#T(N, Y, _, X),
      reject: (N) => this.#f(N),
    })),
      await this.#z.initialize());
    for (let N of ["deferred", "deferred-archive"])
      await JZ(D4(this.#$, N), { recursive: !0, mode: 448 });
    this.#Q = await this.#Z($, !0, []);
    let Z = this.#J.record("business:policy");
    if (Z) {
      let N = this.#N(Z.botId);
      if (
        Z.version !== 1 ||
        Z.sid !== this.#Q ||
        Z.maxPerHour !== 20 ||
        typeof Z.enabled !== "boolean" ||
        !e1(Z.botId) ||
        typeof Z.policyId !== "string"
      )
        throw Error("business-policy-invalid");
      let sourceChanged =
        normSourceRoot(Z.sourceRoot) !== normSourceRoot(this.#sourceRoot);
      let Y =
        !sourceChanged &&
        N?.ownerUserId &&
        Z.ownerBinding === W0(Z.botId, N.ownerUserId) &&
        Z.workspace === N.workspace;
      if (
        ((this.#Y = sourceChanged
          ? { ...Z, policyId: randomUUID(), sourceRoot: this.#sourceRoot, enabled: !1 }
          : !Y && Z.enabled
            ? { ...Z, enabled: !1 }
            : Z),
        this.#Y !== Z)
      )
        await this.#J.put("business:policy", this.#Y);
    }
    if ((await this.#L.recover(), await this.#B?.initialize(), this.#B))
      this.#D = new B4({
        root: this.#$,
        secure: J,
        policy: () => this.#Y,
        now: this.#C,
        journal: (N) => s3(this.#j, N),
        status: (N) =>
          this.#T("status", N, void 0, { expiresAt: this.#C() + 5000 }),
        notify: (N) =>
          this.#T("notify", N, void 0, { expiresAt: this.#C() + 5000 }),
      });
    return (
      await this.#W?.initialize(),
      await this.#z.recover({ includeRequests: !0 }),
      await this.#sweepOrphanDescriptors(),
      await this.#F(),
      this
    );
  }
  async #sweepOrphanDescriptors() {
    try {
      const cutoff = this.#C() - 60_000;
      const names = await readdir(this.#$);
      for (const name of names) {
        if (!name.startsWith("descriptor.json.")) continue;
        const full = D4(this.#$, name);
        try {
          const st = await lstat(full);
          if (st.isFile() && st.mtimeMs < cutoff) {
            await unlink(full);
          }
        } catch {}
      }
    } catch {}
  }
  async #F() {
    let $ = this.#Y;
    await B0(D4(this.#$, "descriptor.json"), {
      version: 1,
      epoch: this.#H,
      pid: process.pid,
      sid: this.#Q,
      mode: "windows-current-user-private-file-ipc",
      sourceRoot: this.#sourceRoot,
      enabled: $?.enabled === !0 && !this.#V,
      ...($
        ? {
            policyId: $.policyId,
            botId: $.botId,
            workspace: $.workspace,
            ownerBinding: $.ownerBinding,
            maxPerHour: 20,
          }
        : {}),
    });
  }
  start() {
    if (this.#X) return;
    (this.#M?.start(),
      (this.#X = setInterval(() => {
        if (this.#V) return;
        if (!this.#U) this.#U = (async () => {
          try {
            await this.#z.poll();
            if (!this.#V) await this.#B?.flush();
            if (!this.#V) await this.#D?.poll();
            this.#O = null;
          } catch (err) {
            if (!this.#V) {
              this.#O = "business-ipc-unavailable";
              recordRuntimeFault("business-ipc:poll", err);
            }
          }
        })().finally(() => {
          this.#U = null;
        });
        if (this.#W && !this.#Urem) {
          this.#Urem = Promise.resolve().then(() => {
            if (!this.#V) return this.#W.tick(this.#E.signal);
          }).catch((err) => {
            if (!this.#V) recordRuntimeFault("business-ipc:reminder-tick", err);
          }).finally(() => {
            this.#Urem = null;
          });
        }
      }, 250)),
      this.#X.unref?.());
  }
  view($) {
    let J = this.#N($),
      Z = this.#Y,
      N =
        !!J?.ownerUserId &&
        Z?.botId === $ &&
        Z.workspace === J.workspace &&
        Z.ownerBinding === W0($, J.ownerUserId);
    return C0(
      "BUSINESS_STATUS",
      this.#O ??
        (N && Z.enabled
          ? "automatic-owner-text-policy-enabled"
          : "policy-not-enabled"),
      {
        enabled: Boolean(N && Z.enabled && !this.#O && !this.#V),
        scopeBound: N,
        ownerConversationReady: J?.ready === !0,
        sourceRoot: this.#sourceRoot,
        maxPerHour: 20,
      },
    );
  }
  automaticStatus() {
    return this.view(this.#Y?.botId);
  }
  diagnostics() {
    return {
      active: !this.#V && Boolean(this.#X),
      queue: this.#z?.diagnostics() ?? null,
      delivery: this.#M?.diagnostics() ?? null,
    };
  }
  #A($) {
    let J = this.#K.then($);
    return ((this.#K = J.catch(() => {})), J);
  }
  #expired({ signal, expiresAt } = {}) {
    return signal?.aborted || (expiresAt !== undefined && this.#C() >= expiresAt);
  }
  enable($, options) {
    return this.#A(() => this.#P($, options));
  }
  disable($, options) {
    return this.#A(() => this.#q($, options));
  }
  removeAccount($) {
    return this.#A(() => this.#R($));
  }
  accountChanged($) {
    return this.#A(() => this.#S($));
  }
  async #S($) {
    let J = this.#Y,
      Z = this.#N($);
    if (!J || J.botId !== $ || !J.enabled) return;
    if (
      Z?.ownerUserId &&
      J.ownerBinding === W0($, Z.ownerUserId) &&
      J.workspace === Z.workspace
    )
      return;
    let N = { ...J, enabled: !1 };
    (await this.#J.put("business:policy", N), (this.#Y = N), await this.#F());
  }
  async #P({ botId: $, confirmScope: J }, options) {
    if (this.#V) return C0("REJECTED", "business-host-closed");
    if (this.#expired(options)) return C0("REJECTED", "authorization-changed-or-expired");
    let Z = this.#N($);
    if (
      !e1($) ||
      !matchesBusinessScope(J, this.#sourceRoot)
    )
      return C0("REJECTED", "explicit-business-scope-required");
    if (!Z?.ready || !Z.ownerUserId || !Z.workspace)
      return C0("NOT_READY", "owner-conversation-not-ready");
    if ((await this.#Z(this.#_, !1, [])) !== this.#Q)
      throw Error("business-principal-changed");
    if (this.#V || this.#expired(options)) return C0("REJECTED", "authorization-changed-or-expired");
    let N = {
      version: 1,
      policyId: randomUUID(),
      sid: this.#Q,
      botId: $,
      ownerBinding: W0($, Z.ownerUserId),
      workspace: Z.workspace,
      sourceRoot: this.#sourceRoot,
      maxPerHour: 20,
      enabled: !0,
    };
    return (
      await this.#J.put("business:policy", N),
      (this.#Y = N),
      await this.#F(),
      this.view($)
    );
  }
  async #q({ botId: $ }, options) {
    if (this.#V) return C0("REJECTED", "business-host-closed");
    if (this.#expired(options)) return C0("REJECTED", "authorization-changed-or-expired");
    if (this.#Y?.botId !== $)
      return C0("REJECTED", "explicit-policy-account-required");
    let J = { ...this.#Y, enabled: !1 };
    return (
      await this.#J.put("business:policy", J),
      (this.#Y = J),
      await this.#F(),
      this.view($)
    );
  }
  async #R($) {
    if (this.#Y?.botId !== $) return;
    (await this.#J.remove("business:policy"),
      (this.#Y = null),
      await this.#F());
  }
  #f($) {
    let J = this.#Y;
    if (!J || !["notify", "status"].includes($.action)) return null;
    return C0("REJECTED", "business-ipc-capacity", {
      botId: J.botId,
      ownerBinding: J.ownerBinding,
      operationId: $.payload.operationId,
      sourceRevision: $.payload.sourceRevision,
    });
  }
  #T($, J, Z, { expiresAt: N }) {
    if ($ === "readiness" && $2(J, ["botId"]) && e1(J.botId))
      return this.view(J.botId);
    if ($ === "enable" && $2(J, ["botId", "confirmScope"]))
      return this.enable(J, { signal: Z, expiresAt: N });
    if ($ === "disable" && $2(J, ["botId"]))
      return this.disable(J, { signal: Z, expiresAt: N });
    let Y = this.#Y,
      _ = [
        "policyId",
        "operationId",
        "sourceRevision",
        "text",
        "event",
        "taskId",
        ...($ === "status" ? ["receiptReadback"] : []),
      ];
    if (
      !Y ||
      J.policyId !== Y.policyId ||
      !$2(J, _) ||
      (Object.hasOwn(J, "receiptReadback") && J.receiptReadback !== !0) ||
      !e1(J.operationId) ||
      typeof J.sourceRevision !== "string" ||
      !/^[a-f0-9]{64}$/u.test(J.sourceRevision)
    )
      return C0("REJECTED", "invalid-business-request");
    if ($ === "status")
      return (async () => {
        let X = await this.#B?.readStatus(J, { signal: Z }),
          G = this.#Y;
        if (
          this.#V ||
          G?.policyId !== Y.policyId ||
          G?.botId !== Y.botId ||
          G?.ownerBinding !== Y.ownerBinding ||
          G?.workspace !== Y.workspace ||
          !this.view(Y.botId).scopeBound
        )
          return C0("REJECTED", "authorization-changed-or-expired", {
            operationId: J.operationId,
            sourceRevision: J.sourceRevision,
          });
        let U =
          X && X.status !== "NOT_FOUND"
            ? { ...X, botId: Y.botId, ownerBinding: Y.ownerBinding }
            : this.#L.status({ botId: Y.botId, operationId: J.operationId });
        if (J.receiptReadback === !0) this.#z.observeReadback(U);
        return U;
      })();
    if ($ === "notify")
      return (this.#B ?? this.#L)
        .automatic({ ...J, botId: Y.botId, expiresAt: N }, Z)
        .then((G) => ({ ...G, botId: Y.botId, ownerBinding: Y.ownerBinding }));
    return C0("REJECTED", "invalid-business-request");
  }
  get notifications() {
    return this.#L;
  }
  get reminders() {
    return this.#W;
  }
  notificationSettings($, J) {
    return this.#B?.settings($, J);
  }
  configureNotifications($) {
    return this.#B.configure($);
  }
  previewTarget($) {
    return (
      this.#B?.previewTarget($) ?? C0("NOT_READY", "business-ipc-unavailable")
    );
  }
  confirmTarget($, J) {
    return (
      this.#B?.confirmTarget($, J) ??
      C0("NOT_READY", "business-ipc-unavailable")
    );
  }
  close() {
    if (this.#G) return this.#G;
    return (
      (this.#V = !0),
      this.#E.abort(),
      clearInterval(this.#X),
      (this.#X = null),
      (this.#G = (async () => {
        (await this.#M?.close(),
          await this.#U,
          await this.#Urem,
          await this.#K,
          await this.#B?.idle(),
          await this.#W?.idle(),
          await this.#F());
      })().catch(($) => {
        throw ((this.#G = null), $);
      })),
      this.#G
    );
  }
}
var QZ = ($) => createHash("sha256").update($).digest("hex"),
  a = ($) => Object.assign(Error($), { code: $ }),
  o0 = ($, J) => `${$}-account:${J}`;
function P$($, J, Z, { requireWorkspace: N = !1 } = {}) {
  if (!["weixin", "qq"].includes(J)) throw a("account-not-found");
  let Y = $.record(o0(J, Z)),
    _ = J === "weixin" ? Y?.ownerUserId : Y?.ownerId;
  if (!Y || !_ || (N && !Y.workspace)) throw a("account-not-found");
  return { account: Y, owner: _ };
}
async function C4(
  store,
  harness,
  channel,
  botId,
  signal,
  { allowAdoption = false } = {},
) {
  const { account, owner } = P$(store, channel, botId, {
    requireWorkspace: true,
  });
  const key = Q0({
    channel,
    botId,
    scope: "direct",
    conversationId: owner,
    senderId: owner,
  });
  const original = store.binding(key);
  const shared = Boolean(storedSharedWorkspace(store, null));
  const dormant = () => ({
    account,
    owner,
    key,
    binding: original,
    workspace: account.workspace,
    needsAdoption: true,
  });
  if (allowAdoption && g0(original, account.workspace, shared))
    return dormant();
  let binding;
  try {
    binding = await u(
      (probeSignal) =>
        y1({
          store,
          harness,
          key,
          workspace: account.workspace,
          signal: probeSignal,
          verify: async () => {
            const latest = store.record(o0(channel, botId));
            if (
              !latest ||
              (channel === "weixin" ? latest.ownerUserId : latest.ownerId) !==
                owner ||
              !l(latest.workspace, account.workspace)
            )
              throw a("workspace-changed-needs-adoption");
          },
        }),
      { signal, timeoutMs: 30000 },
    );
  } catch (err) {
    if (
      !allowAdoption ||
      ![
        "session-archived",
        "session-workspace-changed",
        "session-unreadable",
        "session-not-found",
        "workspace-changed-needs-adoption",
      ].includes(err?.code)
    )
      throw err;
    if (shared) return dormant();
    binding = original;
  }
  return {
    account,
    owner,
    key,
    binding,
    workspace: shared
      ? account.workspace
      : (binding?.workspace ?? account.workspace),
  };
}
async function _9({ store: $, harness: J, channel: Z, botId: N }, Y) {
  let { account: _, owner: X } = P$($, Z, N, { requireWorkspace: !0 });
  if (typeof J.listWorkspaceSessions !== "function")
    throw a("session-list-unavailable");
  let G = await C4($, J, Z, N, Y, { allowAdoption: !0 }),
    U = await u((Q) => J.listWorkspaceSessions(G.workspace, { signal: Q }), {
      signal: Y,
      timeoutMs: 30000,
    });
  if (!Array.isArray(U?.sessions)) throw a("session-list-unavailable");
  let V = $.binding(
    Q0({
      channel: Z,
      botId: N,
      scope: "direct",
      conversationId: X,
      senderId: X,
    }),
  );
  return {
    workspace: G.workspace,
    configuredWorkspace: _.workspace,
    current: V,
    needsAdoption: G.needsAdoption ?? g0(V, _.workspace),
    sessions: U.sessions
      .filter(
        (Q) =>
          Q &&
          typeof Q.sessionId === "string" &&
          Q.sessionId.trim() &&
          Q.sessionId.length <= 4096 &&
          Q.origin !== "subagent" &&
          !Q.archived &&
          Q.summaryAvailable !== !1,
      )
      .slice(0, 100)
      .map((Q) => ({
        sessionId: Q.sessionId,
        title: typeof Q.title === "string" ? Q.title.slice(0, 256) : null,
        time: Number.isFinite(Q.time) ? Q.time : null,
      })),
  };
}
async function X9({ store: $, harness: J, channel: Z, botId: N }, Y) {
  if (typeof J.inspectBoundSession === "function") {
    let Q = await C4($, J, Z, N, Y);
    return { sessionId: Q.binding?.sessionId ?? null, workspace: Q.workspace };
  }
  let { account: _, owner: X } = P$($, Z, N, { requireWorkspace: !0 }),
    G = $.binding(
      Q0({
        channel: Z,
        botId: N,
        scope: "direct",
        conversationId: X,
        senderId: X,
      }),
    );
  if (!G?.sessionId) return { sessionId: null };
  if (g0(G, _.workspace)) throw a("workspace-changed-needs-adoption");
  if (
    !(await u(
      (Q) =>
        J.selectableSessionInWorkspace(G.sessionId, _.workspace, { signal: Q }),
      { signal: Y, timeoutMs: 30000 },
    ))
  ) {
    if (
      typeof J.sessionWorkspaceMembership === "function" &&
      (await u(
        (Q) =>
          J.sessionWorkspaceMembership(G.sessionId, _.workspace, { signal: Q }),
        { signal: Y, timeoutMs: 30000 },
      )) === "other"
    ) {
      let Q = $.record(o0(Z, N)),
        L = $.binding(
          Q0({
            channel: Z,
            botId: N,
            scope: "direct",
            conversationId: X,
            senderId: X,
          }),
        );
      if (
        !Q ||
        (Z === "weixin" ? Q.ownerUserId : Q.ownerId) !== X ||
        !l(Q.workspace, _.workspace) ||
        L?.sessionId !== G.sessionId ||
        g0(L, _.workspace)
      )
        throw a("session-busy");
      throw a("session-workspace-changed");
    }
    throw a("session-not-in-workspace");
  }
  let U = $.record(o0(Z, N));
  if (
    !U ||
    (Z === "weixin" ? U.ownerUserId : U.ownerId) !== X ||
    !l(U.workspace, _.workspace)
  )
    throw a("workspace-changed-needs-adoption");
  let V = $.binding(
    Q0({
      channel: Z,
      botId: N,
      scope: "direct",
      conversationId: X,
      senderId: X,
    }),
  );
  if (V?.sessionId !== G.sessionId || g0(V, _.workspace))
    throw a("session-busy");
  return { sessionId: G.sessionId };
}
function j4($) {
  return Object.values($.records("manual-session-mark:"))
    .filter(
      (J) =>
        J &&
        ["weixin", "qq"].includes(J.channel) &&
        typeof J.sessionId === "string" &&
        J.sessionId.trim() &&
        J.sessionId.length <= 4096 &&
        typeof J.botId === "string" &&
        $.record(o0(J.channel, J.botId)),
    )
    .slice(0, 500)
    .map(({ channel: J, botId: Z, sessionId: N }) => ({
      channel: J,
      botId: Z,
      sessionId: N,
    }));
}
async function G9(
  { store: $, harness: J, channel: Z, botId: N, sessionId: Y, confirm: _ },
  X,
) {
  if (
    _ !== !0 ||
    !["weixin", "qq"].includes(Z) ||
    typeof N !== "string" ||
    typeof Y !== "string" ||
    !Y.trim() ||
    Y.length > 4096 ||
    !Y.isWellFormed()
  )
    throw a("session-invalid");
  if ((P$($, Z, N), typeof J.inspectBoundSession !== "function"))
    throw a("session-list-unavailable");
  let G = await u((V) => J.inspectBoundSession(Y, { signal: V }), {
    signal: X,
    timeoutMs: 30000,
  });
  if (G?.sessionId !== Y || typeof G.workspace !== "string" || !Y9(G.workspace))
    throw a("session-not-found");
  if (!$.record(o0(Z, N))) throw a("account-not-found");
  let U = "manual-session-mark:" + QZ(JSON.stringify([Z, N, Y]));
  if (!$.record(U) && j4($).length >= 500) throw a("session-mark-limit");
  return (
    X?.throwIfAborted(),
    await $.put(U, { channel: Z, botId: N, sessionId: Y, source: "manual" }),
    { channel: Z, sessionId: Y }
  );
}
async function U9(
  {
    store: $,
    harness: J,
    transitionOwner: Z,
    channel: N,
    botId: Y,
    sessionId: _,
    confirm: X,
    followMoved: G = !1,
  },
  U,
) {
  if (X !== !0 || typeof _ !== "string" || !_.trim() || _.length > 4096)
    throw a("session-invalid");
  if (!["weixin", "qq"].includes(N)) throw a("account-not-found");
  let V = $.record(o0(N, Y));
  if (!V?.workspace || typeof J.selectableSessionInWorkspace !== "function")
    throw a("session-list-unavailable");
  let Q = await C4($, J, N, Y, U, { allowAdoption: !0 }),
    L = Q.workspace;
  if (G === !0) {
    if (typeof J.inspectBoundSession !== "function")
      throw a("session-list-unavailable");
    let H = await u((z) => J.inspectBoundSession(_, { signal: z }), {
      signal: U,
      timeoutMs: 30000,
    });
    if (
      H?.sessionId !== _ ||
      typeof H.workspace !== "string" ||
      !Y9(H.workspace)
    )
      throw a("session-workspace-changed");
    if (
      storedSharedWorkspace($, null) &&
      !l(H.workspace, V.workspace) &&
      !(await m0(H.workspace, V.workspace))
    )
      throw a("workspace-changed-needs-adoption");
    L = storedSharedWorkspace($, null) ? V.workspace : H.workspace;
  }
  if (
    !(await u((H) => J.selectableSessionInWorkspace(_, L, { signal: H }), {
      signal: U,
      timeoutMs: 30000,
    }))
  )
    throw a("session-not-in-workspace");
  await Z(N, Y, (H) => {
    let z = $.record(o0(N, Y));
    if (
      !z ||
      (N === "weixin" ? z.ownerUserId : z.ownerId) !== Q.owner ||
      !l(z.workspace, V.workspace)
    )
      throw a("workspace-changed-needs-adoption");
    return (
      U?.throwIfAborted(),
      $.setBinding(H, _, {
        workspace: L,
        ...(!l(L, V.workspace) ? { configuredWorkspace: V.workspace } : {}),
      })
    );
  });
}

export {
  G4,
  G9,
  J2,
  K4,
  K4 as BusinessIpcManager,
  M4,
  M4 as StateBackupManager,
  O4,
  O4 as ReminderScheduler,
  P$,
  U9,
  V4,
  W4,
  W4 as DeliveryReconciler,
  X$,
  X9,
  _9,
  a,
  b,
  e,
  j4,
  n,
  r$,
  u3,
};
