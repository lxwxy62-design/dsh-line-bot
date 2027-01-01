/**
 * QQ Bot business delivery transport & receipt store (r$, _4)
 */
import { createHash, randomUUID as s$ } from "node:crypto";
import {
  lstat as CJ,
  mkdir as jJ,
  readdir as g3,
  rename as Y$,
} from "node:fs/promises";
import { join as J0 } from "node:path";
import { withTimeout as qqWithTimeout } from "./shared-utils.mjs";
import { B0, s } from "./session-storage.mjs";
import { z0 } from "./qq-channel.mjs";
var h3 = ($) => createHash("sha256").update(JSON.stringify($)).digest("hex"),
  MJ = ($) => createHash("sha256").update($).digest("hex");
class r$ {
  #$;
  #J;
  #N;
  #Z;
  constructor({ store: $, gateway: J, botId: Z, ownerId: N }) {
    ((this.#$ = $), (this.#J = J), (this.#N = Z), (this.#Z = N));
  }
  #_($) {
    return `qq-delivery:${h3([this.#N, $])}`;
  }
  status($) {
    let J = this.#$.record(`legacy-qq-delivery:${this.#N}:${$}`),
      Z = this.#$.record(this.#_($)) ?? (J ? { ...J, status: J.state } : null);
    if (!Z) return { status: "NOT_FOUND", operationId: $ };
    if (Z.providerMessageId !== void 0 && !z0(Z.providerMessageId))
      throw Object.assign(Error("qq-storage-invalid"), {
        code: "qq-storage-invalid",
      });
    return { ...Z, operationId: $ };
  }
  history() {
    let $ = Object.values(this.#$.records("qq-delivery:"))
        .filter((N) => N.botId === this.#N && N.operationId)
        .map((N) => ({ operationId: N.operationId, at: N.at ?? 0 })),
      J = `legacy-qq-delivery:${this.#N}:`;
    for (let [N, Y] of Object.entries(this.#$.records(J))) {
      let _ = N.slice(J.length);
      if (!$.some((X) => X.operationId === _))
        $.push({ operationId: _, at: Y?.at ?? 0 });
    }
    return {
      status: "HISTORY",
      items: $.sort((N, Y) => Y.at - N.at)
        .slice(0, 20)
        .map((N) => this.status(N.operationId)),
    };
  }
  async recover() {
    let $ = [];
    for (let [J, Z] of Object.entries(this.#$.records("qq-delivery:")))
      if (Z.botId === this.#N && Z.status === "IN_FLIGHT")
        $.push([
          J,
          { ...Z, status: "UNKNOWN", reason: "interrupted-no-retry" },
        ]);
    if ($.length) await this.#$.putMany($);
  }
  async send({ operationId: $, text: J, targetId: Z }, N) {
    if (
      !z0($) ||
      typeof J !== "string" ||
      !J.trim() ||
      Array.from(J).length > 2000 ||
      !z0(this.#Z) ||
      Z !== this.#Z
    )
      return {
        status: "REJECTED",
        reason: "invalid-owner-delivery",
        operationId: $,
      };
    let Y = this.#$.record(`legacy-qq-delivery:${this.#N}:${$}`);
    if (Y)
      return Y.digest === MJ(J)
        ? this.status($)
        : {
            status: "REJECTED",
            reason: "operation-content-conflict",
            operationId: $,
          };
    let _ = this.#_($),
      X = h3([this.#N, Z, J]),
      G = {
        botId: this.#N,
        operationId: $,
        status: "IN_FLIGHT",
        digest: X,
        at: Date.now(),
      };
    if (!(await this.#$.putIfAbsent(_, G)))
      return this.#$.record(_).digest === X
        ? this.status($)
        : {
            status: "REJECTED",
            reason: "operation-content-conflict",
            operationId: $,
          };
    let U;
    try {
      (N?.throwIfAborted(), this.#$.verify());
      let V = await qqWithTimeout(
          () => this.#J.sendText({ scope: "c2c", targetId: Z }, J),
          { signal: N, timeoutMs: 15000 },
        ),
        Q = z0(V?.id);
      U = Q
        ? { ...G, status: "SENT", providerMessageId: Q }
        : { ...G, status: "UNKNOWN", reason: "provider-id-missing" };
    } catch {
      U = { ...G, status: "UNKNOWN", reason: "delivery-uncertain-no-retry" };
    }
    return (await this.#$.put(_, U), this.status($));
  }
}
var t$ = ($) =>
    typeof $ === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(
      $,
    ),
  n1 = ($, J, Z) => ({ status: $, reason: J, requestId: Z, retryable: !1 }),
  AJ = ($) =>
    ["EACCES", "EPERM"].includes($?.code)
      ? "permission"
      : ["EBUSY", "ETXTBSY", "EMFILE", "ENFILE"].includes($?.code)
        ? "busy"
        : ["ENOSPC", "EDQUOT"].includes($?.code)
          ? "space"
          : "other",
  a$ = async ($) => {
    try {
      return (await CJ($), !0);
    } catch (J) {
      if (J.code === "ENOENT") return !1;
      throw J;
    }
  };
class _4 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y;
  #H;
  #z = Promise.resolve();
  #L = !1;
  #X = {
    receipts: 0,
    unknown: 0,
    rejected: 0,
    faults: 0,
    lastFault: "none",
    readbacks: 0,
    readbackResolved: 0,
  };
  constructor({
    root: $,
    epoch: J,
    secure: Z,
    secureFilesIncludeDirectories: N = !1,
    dispatch: Y,
    reject: _ = () => null,
    now: X = Date.now,
    activeLimit: G = 16,
  }) {
    if (
      typeof $ !== "string" ||
      !t$(J) ||
      typeof Z !== "function" ||
      typeof Y !== "function"
    )
      throw TypeError("Business queue dependencies required");
    ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#Z = N === !0),
      (this.#_ = Y),
      (this.#Q = _),
      (this.#Y = X),
      (this.#H = G));
  }
  async initialize() {
    for (let $ of ["requests", "processing", "receipts", "archive"])
      await jJ(J0(this.#$, $), { recursive: !0, mode: 448 });
    return this;
  }
  poll() {
    let $ = this.#z.then(async () => {
      try {
        if (!this.#L) await this.recover();
        return await this.#V();
      } catch (J) {
        throw (this.#X.faults++, (this.#X.lastFault = AJ(J)), J);
      }
    });
    return ((this.#z = $.catch(() => {})), $);
  }
  diagnostics() {
    return { ...this.#X };
  }
  observeReadback($) {
    if (
      (this.#X.readbacks++,
      ($?.status === "SENT" && $.confirmed === !0 && $.dispatched === !0) ||
        ($?.status === "NOT_READY" &&
          ["notification-event-filtered", "notifications-disabled"].includes(
            $.reason,
          ) &&
          $.confirmed === !1 &&
          $.dispatched === !1) ||
        ($?.status === "QUEUED" &&
          $.confirmed === !1 &&
          typeof $.dispatched === "boolean"))
    )
      this.#X.readbackResolved++;
  }
  async #U($, J) {
    let Z = [],
      N = [],
      Y = async (_) => {
        if (!_.length) return;
        try {
          (await this.#N(_.map((X) => J0($, X))), Z.push(..._));
        } catch {
          if ((await this.#N([]), _.length === 1)) {
            N.push(_[0]);
            return;
          }
          let X = Math.floor(_.length / 2);
          (await Y(_.slice(0, X)), await Y(_.slice(X)));
        }
      };
    for (let _ = 0; _ < J.length; _ += 32) await Y(J.slice(_, _ + 32));
    return { valid: Z, invalid: N };
  }
  async #V() {
    let $ = J0(this.#$, "requests"),
      J = (await g3($)).filter((L) => L.endsWith(".json")).sort();
    if (!J.length) return { handled: 0 };
    let Z = J.filter((L) => !t$(L.slice(0, -5)));
    if (!this.#Z || Z.length) await this.#N([]);
    let N = 0;
    for (let L of Z)
      try {
        (await Y$(J0($, L), J0(this.#$, "archive", `invalid-${s$()}.json`)),
          N++);
      } catch (H) {
        if (H.code !== "ENOENT") throw H;
      }
    let Y = J.filter((L) => t$(L.slice(0, -5))),
      { valid: _, invalid: X } = await this.#U($, Y);
    for (let L of X) {
      let H = J0($, L),
        z = J0(this.#$, "receipts", L);
      try {
        if (!(await a$(z)))
          await B0(
            z,
            n1("REJECTED", "business-ipc-invalid-file", L.slice(0, -5)),
          );
        (await Y$(H, J0(this.#$, "archive", `invalid-${s$()}.json`)), N++);
      } catch (D) {
        if (D.code !== "ENOENT") throw D;
      }
    }
    let G = async (L, H) => {
        let z = L.slice(0, -5),
          D = J0($, L),
          W = J0(this.#$, "processing", L),
          B = J0(this.#$, "receipts", L),
          O = J0(this.#$, "archive", L);
        if ((await a$(B)) || (await a$(O))) {
          try {
            (await Y$(D, J0(this.#$, "archive", `duplicate-${s$()}.json`)),
              N++);
          } catch (F) {
            if (F.code !== "ENOENT") throw F;
          }
          return;
        }
        try {
          await Y$(D, W);
        } catch (F) {
          if (F.code === "ENOENT") return;
          throw F;
        }
        let K = n1(
            "REJECTED",
            H ? "business-ipc-capacity" : "invalid-business-envelope",
            z,
          ),
          M = !1;
        try {
          let F = await s(W),
            j = [
              "version",
              "requestId",
              "epoch",
              "createdAt",
              "expiresAt",
              "action",
              "payload",
            ];
          if (
            !F ||
            Object.keys(F).some((C) => !j.includes(C)) ||
            F.version !== 1 ||
            F.requestId !== z ||
            F.epoch !== this.#J ||
            !Number.isFinite(F.createdAt) ||
            !Number.isFinite(F.expiresAt) ||
            F.expiresAt <= this.#Y() ||
            F.createdAt > this.#Y() + 1000 ||
            F.expiresAt <= F.createdAt ||
            F.expiresAt - F.createdAt > 5000 ||
            typeof F.action !== "string" ||
            !F.payload ||
            typeof F.payload !== "object" ||
            Array.isArray(F.payload)
          )
            throw Error("invalid-envelope");
          if (H) K = (await this.#Q(F)) ?? K;
          else
            ((M = !0),
              (K = await qqWithTimeout(
                (C) =>
                  this.#_(F.action, F.payload, C, { expiresAt: F.expiresAt }),
                { timeoutMs: Math.max(1, F.expiresAt - this.#Y()) },
              )));
          if (!K || typeof K.status !== "string")
            throw Error("invalid-response");
          K = { ...K, requestId: z };
        } catch {
          K = n1(
            M ? "UNKNOWN" : "REJECTED",
            M
              ? "business-request-failed-no-retry"
              : H
                ? "business-ipc-capacity"
                : "invalid-business-envelope",
            z,
          );
        }
        if ((await B0(B, K), this.#X.receipts++, K.status === "UNKNOWN"))
          this.#X.unknown++;
        if (K.status === "REJECTED") this.#X.rejected++;
        (await Y$(W, O), N++);
      },
      U = async (L, H) => {
        for (let z of L) await G(z, H);
      },
      Q = (
        await Promise.allSettled([
          U(_.slice(0, this.#H), !1),
          U(_.slice(this.#H), !0),
        ])
      ).find((L) => L.status === "rejected");
    if (Q) throw Q.reason;
    return { handled: N };
  }
  async recover({ includeRequests: $ = !1 } = {}) {
    this.#L = !0;
    let J = $
      ? [
          ["requests", "HELD"],
          ["processing", "UNKNOWN"],
        ]
      : [["processing", "UNKNOWN"]];
    for (let [Z, N] of J) {
      let Y = J0(this.#$, Z),
        _ = (await g3(Y)).filter((U) => U.endsWith(".json"));
      if (!_.length) continue;
      await this.#N([]);
      for (let U of _.filter((V) => !t$(V.slice(0, -5))))
        try {
          await Y$(J0(Y, U), J0(this.#$, "archive", `invalid-${s$()}.json`));
        } catch (V) {
          if (V.code !== "ENOENT") throw V;
        }
      let { valid: X, invalid: G } = await this.#U(
        Y,
        _.filter((U) => t$(U.slice(0, -5))),
      );
      for (let U of [...X, ...G]) {
        let V = J0(this.#$, "receipts", U),
          Q = J0(this.#$, "archive", U);
        if (!(await a$(V)))
          await B0(
            V,
            n1(N, "previous-host-request-never-replayed", U.slice(0, -5)),
          );
        try {
          await Y$(
            J0(Y, U),
            (await a$(Q)) || G.includes(U)
              ? J0(this.#$, "archive", `duplicate-${s$()}.json`)
              : Q,
          );
        } catch (L) {
          if (L.code !== "ENOENT") throw L;
        }
      }
    }
  }
}
export { _4, r$ };
