import {G4,G$,e$,_$,V4,u3,X$} from "./notification-settings.mjs";
/**
 * Notification delivery policy & quiet-hours scheduler (Q4, U4)
 */
import { createHash, randomUUID } from "node:crypto";
import { withTimeout as u } from "./shared-utils.mjs";
import { d$, f } from "./session-storage.mjs";
import { P0, W0, i0 } from "./state-store.mjs";
import { isInBeijingQuietHours } from "./v335-desktop-notify.mjs";
import { n } from "./reminder-scheduler.mjs";

var m3 = ($) => createHash("sha256").update(JSON.stringify($)).digest("hex"),
  qJ = new Set(["notification-event-filtered", "notifications-disabled"]),
  R0 = ($) => `notification-job:${m3([$.policyId, $.operationId])}`;
function p3($, J, Z) {
  if (!qJ.has(J)) throw TypeError("Invalid no-dispatch outcome");
  return {
    policyId: $.policyId,
    operationId: $.operationId,
    sourceRevision: $.sourceRevision,
    status: "NOT_READY",
    reason: J,
    createdAt: Z,
    routes: [],
    deliveries: [],
  };
}
function X4($, J) {
  if (!J)
    return {
      status: "NOT_FOUND",
      reason: "operation-not-found",
      retryable: !1,
      operationId: $.operationId,
    };
  return {
    status: J.status === "DISPATCHING" ? "UNKNOWN" : J.status,
    reason: J.reason,
    operationId: J.operationId,
    sourceRevision: J.sourceRevision,
    deliveries: J.deliveries ?? [],
    retryable: !1,
    deliveryId: `n-${m3([J.policyId, J.operationId])}`,
    confirmed: J.status === "SENT",
    dispatched:
      J.status === "DISPATCHING" ||
      J.status === "UNKNOWN" ||
      (J.deliveries ?? []).some((Z) => ["SENT", "UNKNOWN"].includes(Z.status)),
  };
}
var T0 = ($, J) => $.channel === J.channel && $.botId === J.botId,
  c3 = ($) => `${$.channel}:${$.botId}`,
  d3 = new Set(["SENT", "UNKNOWN", "NOT_READY", "REJECTED", "SKIPPED"]);
function U4($, J) {
  if (
    !J ||
    J.deliveryVersion !== 2 ||
    !G$(J.policyId) ||
    !G$(J.operationId) ||
    $ !== R0(J) ||
    !Number.isFinite(J.createdAt) ||
    typeof J.text !== "string" ||
    !J.text.trim() ||
    !J.text.isWellFormed() ||
    Array.from(J.text).length > 500 ||
    Buffer.byteLength(J.text) > 2000 ||
    P0(J.text) !== J.sourceRevision ||
    !Array.isArray(J.routes) ||
    !J.routes.length ||
    J.routes.length > 1000 ||
    !Array.isArray(J.deliveries) ||
    !J.routes.every(
      (Z) =>
        Z &&
        ["weixin", "qq"].includes(Z.channel) &&
        G$(Z.botId) &&
        /^[0-9a-f]{64}$/u.test(Z.binding ?? "") &&
        Number.isFinite(Z.dueAt),
    ) ||
    new Set(J.routes.map(c3)).size !== J.routes.length ||
    !J.deliveries.every(
      (Z) =>
        Z &&
        J.routes.some((N) => T0(N, Z)) &&
        (Z.status === "DISPATCHING" || d3.has(Z.status)),
    ) ||
    new Set(J.deliveries.map(c3)).size !== J.deliveries.length ||
    (J.status === "DISPATCHING") !==
      J.deliveries.some((Z) => Z.status === "DISPATCHING")
  )
    return !1;
  return ["QUEUED", "DISPATCHING"].includes(J.status);
}
const $1 = isInBeijingQuietHours;
class Q4 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q = Promise.resolve();
  #Y = new Set();
  #H = new Set();
  #z = new Map();
  #L = 0;
  constructor({ store: $, accounts: J, policy: Z, now: N = Date.now }) {
    ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#Z = N),
      (this.#_ = Object.fromEntries(
        ["weixin", "qq"].map((Y) => [
          Y,
          new i0({
            store: $,
            now: N,
            namespace:
              Y === "weixin" ? "business-delivery" : "automatic-qq-delivery",
            usageKey: Y === "weixin" ? "business:usage" : "automatic-usage:qq",
            account: (_) =>
              this.#J().find((X) => X.channel === Y && X.botId === _),
            policy: (_) => {
              let X = this.#J().find((V) => V.channel === Y && V.botId === _),
                G = this.#N(),
                U = X && this.#O(X);
              return X &&
                U.enabled &&
                U.bound &&
                this.#G({ policyId: G?.policyId })
                ? {
                    enabled: !0,
                    policyId: G.policyId,
                    botId: _,
                    ownerBinding: W0(_, X.ownerUserId),
                    workspace: X.workspace,
                  }
                : null;
            },
          }),
        ]),
      )));
  }
  #X($) {
    let J = this.#Q.then($);
    return ((this.#Q = J.catch(() => {})), J);
  }
  async initialize() {
    for (let $ of Object.values(this.#_)) await $.recover();
    for (let $ of this.#J()) await this.#V($);
    for (let [$, J] of Object.entries(this.#$.records("notification-job:"))) {
      if (!["QUEUED", "DISPATCHING"].includes(J.status)) continue;
      if (J.deliveryVersion !== 2) {
        if (J.status === "DISPATCHING")
          await this.#$.put($, {
            ...J,
            status: "UNKNOWN",
            reason: "interrupted-no-retry",
            text: void 0,
          });
        else {
          let Z = { ...J, deliveryVersion: 2 };
          if (U4($, Z)) (await this.#$.put($, Z), this.#Y.add($));
          else
            await this.#$.put($, {
              ...J,
              status: "UNKNOWN",
              reason: "interrupted-no-retry",
              text: void 0,
            });
        }
        continue;
      }
      await this.#U($, J);
    }
  }
  async #U($, J) {
    if (!U4($, J)) {
      (await this.#$.put($, {
        ...J,
        status: "UNKNOWN",
        reason: "interrupted-no-retry",
        text: void 0,
      }),
        this.#Y.delete($));
      return;
    }
    let Z = [];
    for (let X of J.deliveries) {
      if (X.status !== "DISPATCHING") {
        Z.push(X);
        continue;
      }
      let G = J.routes.find((Q) => T0(Q, X)),
        U = this.#J().find((Q) => T0(Q, G)),
        V =
          U && X$(U) === G.binding
            ? this.#_[G.channel].status({
                botId: G.botId,
                operationId: J.operationId,
              })
            : null;
      Z.push({
        ...X,
        status:
          V?.status === "SENT" && V.sourceRevision === J.sourceRevision
            ? "SENT"
            : "UNKNOWN",
        reason:
          V?.status === "SENT" && V.sourceRevision === J.sourceRevision
            ? "provider-confirmed-not-recipient-read"
            : "interrupted-no-retry",
      });
    }
    let N = Z.length < J.routes.length,
      Y = N
        ? "QUEUED"
        : Z.every((X) => X.status === "SENT")
          ? "SENT"
          : Z.some((X) => ["SENT", "UNKNOWN"].includes(X.status))
            ? "UNKNOWN"
            : "NOT_READY",
      _ = {
        ...J,
        status: Y,
        deliveries: Z,
        reason: N
          ? "waiting-for-notification-window"
          : Y === "SENT"
            ? "all-targets-sent"
            : "check-target-results",
        ...(N ? {} : { text: void 0 }),
      };
    if ((await this.#$.put($, _), N)) this.#Y.add($);
    else this.#Y.delete($);
  }
  async #V($) {
    if ($.parentBotId) return;
    if (!$.ownerUserId || !$.workspace) return;
    await this.#$.putIfAbsent(G4($.channel, $.botId), {
      ...u3(),
      binding: X$($),
    });
  }
  settings($, J) {
    let Z = this.#J().find((Y) => Y.channel === $ && Y.botId === J),
      N = this.#$.record(G4($, J));
    return {
      ...u3(),
      ...N,
      events: { ...V4(), ...N?.events },
      bound: Boolean(
        Z?.ownerUserId && Z.workspace && (!N || N.binding === X$(Z)),
      ),
    };
  }
  #O($) {
    return this.settings($.channel, $.parentBotId ?? $.botId);
  }
  configure({
    channel: $,
    botId: J,
    enabled: Z,
    quiet: N,
    mergeSeconds: Y,
    events: _,
    minDurationSeconds: MDS,
    multiChannelMode: MCM,
    confirmBinding,
  }) {
    return this.#X(async () => {
      let X = this.#J().find((U) => U.channel === $ && U.botId === J);
      if (
        !X?.ownerUserId ||
        !X.workspace ||
        (confirmBinding !== undefined && typeof confirmBinding !== "boolean") ||
        typeof Z !== "boolean" ||
        ![0, 30, 60, 120].includes(Y) ||
        typeof N?.enabled !== "boolean" ||
        ![N.start, N.end].every(
          (U) =>
            typeof U === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(U),
        ) ||
        N.start === N.end
      )
        throw Object.assign(Error("notification-settings-invalid"), {
          code: "notification-settings-invalid",
        });
      const currentBinding = X$(X);
      const rawPrev = this.#$.record(G4($, J));
      const wasBound = !rawPrev || rawPrev.binding === currentBinding;
      let prev = this.settings($, J),
        G = _ === void 0 ? prev.events : _,
        minSec = [0, 15, 60].includes(MDS)
          ? MDS
          : [0, 15, 60].includes(prev.minDurationSeconds)
            ? prev.minDurationSeconds
            : 15,
        mode =
          MCM === "all" || MCM === "primary-fallback"
            ? MCM
            : prev.multiChannelMode === "all"
              ? "all"
              : "primary-fallback";
      if (
        !G ||
        typeof G !== "object" ||
        Array.isArray(G) ||
        Object.keys(G).length !== 5 ||
        !Object.keys(V4()).every(
          (U) => Object.hasOwn(G, U) && typeof G[U] === "boolean",
        )
      )
        throw Object.assign(Error("notification-settings-invalid"), {
          code: "notification-settings-invalid",
        });
      return (
        await this.#$.put(G4($, J), {
          enabled: Z,
          explicit: !0,
          quiet: { enabled: N.enabled, start: N.start, end: N.end },
          mergeSeconds: Y,
          minDurationSeconds: minSec,
          multiChannelMode: mode,
          events: { ...G },
          binding: !wasBound && confirmBinding !== true ? rawPrev.binding : currentBinding,
        }),
        this.settings($, J)
      );
    });
  }
  #G($) {
    let J = this.#N(),
      Z = this.#J().find((N) => N.channel === "weixin" && N.botId === J?.botId);
    return (
      J?.enabled === !0 &&
      J.policyId === $.policyId &&
      Z?.ownerUserId &&
      J.ownerBinding === W0(Z.botId, Z.ownerUserId) &&
      J.workspace === Z.workspace
    );
  }
  #K($, J, Z) {
    if (!["weixin", "qq"].includes($) || !G$(J) || !G$(Z)) return null;
    return (
      this.#J().find(
        (N) => N.channel === $ && N.parentBotId === J && N.botId === `to_${Z}`,
      ) ?? null
    );
  }
  previewTarget({ channel: $, botId: J, targetId: Z, text: N }) {
    let Y = this.#K($, J, Z),
      _ = this.#N(),
      X = Y && this.#O(Y);
    if (
      !Y ||
      !Y.automaticEnabled ||
      !X?.enabled ||
      !X.bound ||
      !this.#G({ policyId: _?.policyId })
    )
      return _$("target-not-enabled");
    if (!Y.ready)
      return {
        status: "NOT_READY",
        reason: "target-conversation-not-ready",
        retryable: !1,
      };
    for (let [V, Q] of this.#z) if (Q.expiresAt <= this.#Z()) this.#z.delete(V);
    if (this.#z.size >= 128) return _$("approval-capacity");
    let G = randomUUID(),
      U = this.#_[$].preview({ botId: Y.botId, operationId: G, text: N });
    if (U.status !== "PREVIEW") return U;
    return (
      this.#z.set(U.approvalId, {
        channel: $,
        botId: J,
        targetId: Z,
        operationId: G,
        sourceRevision: U.sourceRevision,
        targetRevision: Y.targetRevision,
        expiresAt: U.expiresAt,
      }),
      { ...U, botId: J, targetId: Z, target: "指定接收人" }
    );
  }
  async confirmTarget($, J) {
    let Z = this.#z.get($?.approvalId);
    if (
      !Z ||
      $.confirm !== !0 ||
      Z.expiresAt <= this.#Z() ||
      $.channel !== Z.channel ||
      $.botId !== Z.botId ||
      $.targetId !== Z.targetId ||
      $.operationId !== Z.operationId ||
      $.sourceRevision !== Z.sourceRevision
    )
      return _$("current-host-approval-required");
    this.#z.delete($.approvalId);
    let N = this.#K(Z.channel, Z.botId, Z.targetId),
      Y = this.#N(),
      _ = N && this.#O(N);
    if (
      !N ||
      N.targetRevision !== Z.targetRevision ||
      !N.automaticEnabled ||
      !N.ready ||
      !_?.enabled ||
      !_.bound ||
      !this.#G({ policyId: Y?.policyId })
    )
      return {
        status: "NOT_READY",
        reason: "target-or-authorization-changed",
        retryable: !1,
      };
    return this.#_[Z.channel].confirm(
      {
        botId: N.botId,
        operationId: Z.operationId,
        approvalId: $.approvalId,
        sourceRevision: Z.sourceRevision,
        confirm: !0,
      },
      J,
    );
  }
  status($) {
    return X4($, this.#$.record(R0($)));
  }
  async readStatus($, { signal: J, timeoutMs: Z = 400 } = {}) {
    let N = R0($);
    if (this.#H.has(N))
      try {
        await u(() => this.idle(), { signal: J, timeoutMs: Z });
      } catch (X) {
        if (J?.aborted) throw J.reason ?? X;
      }
    let Y = this.#$.record(N),
      _ = X4($, Y);
    if (Y?.status === "DISPATCHING" && this.#H.has(N))
      return {
        ..._,
        status: "QUEUED",
        reason: "delivery-in-progress",
        confirmed: !1,
        dispatched: !0,
      };
    return _;
  }
  automatic($, J) {
    return this.#X(async () => {
      let Z = this.#Z();
      if (
        !G$($?.operationId) ||
        typeof $.text !== "string" ||
        !$.text.trim() ||
        !$.text.isWellFormed() ||
        Array.from($.text).length > 500 ||
        Buffer.byteLength($.text) > 2000 ||
        $.sourceRevision !== P0($.text) ||
        !Number.isFinite($.expiresAt) ||
        $.expiresAt <= Z ||
        $.expiresAt > Z + 5000 ||
        ![
          "completed",
          "failed",
          "decision",
          "progress",
          "unclassified",
        ].includes($.event ?? "unclassified") ||
        ($.taskId !== void 0 && !G$($.taskId))
      )
        return _$("invalid-automatic-notification");
      if (!this.#G($)) return _$("host-automatic-policy-required");
      let N = this.#$.record(R0($));
      if (N)
        return N.sourceRevision === $.sourceRevision
          ? this.status($)
          : _$("operation-content-conflict");
      let Y = [...this.#Y].map((U) => [U, this.#$.record(U)]);
      if (Y.length >= 1000) return _$("notification-capacity");
      let _ = [],
        X = 0;
      for (let U of this.#J()) {
        if (U.parentBotId && e$($.operationId)) continue;
        if (U.parentBotId && U.automaticEnabled !== !0) continue;
        await this.#V(U);
        let V = this.#O(U);
        if (V.enabled && V.bound) {
          if ((X++, V.events[$.event ?? "unclassified"]))
            _.push({
              channel: U.channel,
              botId: U.botId,
              binding: X$(U),
              dueAt: Z + ($.event === "progress" ? V.mergeSeconds * 1000 : 0),
              ...(U.parentBotId
                ? { parentBotId: U.parentBotId, targetAlias: U.targetAlias }
                : {}),
            });
        }
      }
      if (!_.length) {
        let U = X ? "notification-event-filtered" : "notifications-disabled";
        return (await this.#$.put(R0($), p3($, U, Z)), this.status($));
      }
      if ($.taskId) {
        for (let [U, V] of Y)
          if (
            V.policyId === $.policyId &&
            V.taskId === $.taskId &&
            V.event === "progress"
          )
            (await this.#$.put(U, {
              ...V,
              status: "SUPERSEDED",
              reason: "merged-into-newer-update",
              text: void 0,
            }),
              this.#Y.delete(U));
      }
      let G = {
        policyId: $.policyId,
        operationId: $.operationId,
        sourceRevision: $.sourceRevision,
        text: $.text,
        event: $.event ?? "unclassified",
        eventClassVersion: 1,
        deliveryVersion: 2,
        taskId: $.taskId,
        routes: _,
        createdAt: Z,
        status: "QUEUED",
        deliveries: [],
      };
      return (await this.#$.put(R0($), G), this.#Y.add(R0($)), this.#B(G, J));
    });
  }
  async #B($, J) {
    let Z = R0($);
    this.#H.add(Z);
    try {
      return await this.#W($, J);
    } finally {
      this.#H.delete(Z);
    }
  }
  async #W($, J) {
    if ($.deliveryVersion === 2) return this.#D($, J);
    let Z = R0($),
      N = this.#Z();
    if (!this.#G($) || N - $.createdAt > 86400000)
      return (
        await this.#$.put(Z, {
          ...$,
          status: "REJECTED",
          reason: "authorization-changed-or-expired",
          text: void 0,
        }),
        this.#Y.delete(Z),
        this.status($)
      );
    let Y = [...$.deliveries],
      _ = [];
    for (let U of $.routes) {
      if (Y.some((L) => L.channel === U.channel && L.botId === U.botId))
        continue;
      let V = this.#J().find(
          (L) => L.channel === U.channel && L.botId === U.botId,
        ),
        Q = V && this.#O(V);
      if (
        !V ||
        (V.parentBotId && (V.automaticEnabled !== !0 || e$($.operationId))) ||
        !Q.enabled ||
        !Q.bound ||
        ($.eventClassVersion === 1 && !Q.events[$.event ?? "unclassified"]) ||
        X$(V) !== U.binding
      ) {
        Y.push({
          ...U,
          status: "SKIPPED",
          reason:
            V?.parentBotId && e$($.operationId)
              ? "owner-only-reminder"
              : "target-disabled-or-changed",
        });
        continue;
      }
      if (U.dueAt > N || $1(Q.quiet, N) || J?.aborted) continue;
      _.push(U);
    }
    if (_.length) {
      await this.#$.put(Z, { ...$, status: "DISPATCHING", deliveries: Y });
      let U = this.#Z() + 5000,
        V = await Promise.all(
          _.map(async (Q) => {
            let L;
            try {
              L = await this.#_[Q.channel].automatic(
                { ...$, botId: Q.botId, expiresAt: U },
                J,
              );
            } catch {
              L = { status: "UNKNOWN", reason: "delivery-check-failed" };
            }
            return {
              channel: Q.channel,
              botId: Q.botId,
              status: L.status,
              reason: L.reason,
            };
          }),
        );
      Y.push(...V);
    }
    let X = Y.length < $.routes.length;
    if (X && Y.length === $.deliveries.length && $.status === "QUEUED")
      return this.status($);
    let G = X
      ? "QUEUED"
      : Y.every((U) => U.status === "SENT")
        ? "SENT"
        : Y.some((U) => ["SENT", "UNKNOWN"].includes(U.status))
          ? "UNKNOWN"
          : "NOT_READY";
    if (
      (await this.#$.put(Z, {
        ...$,
        status: G,
        deliveries: Y,
        reason: X
          ? "waiting-for-notification-window"
          : G === "SENT"
            ? "all-targets-sent"
            : "check-target-results",
        ...(X ? {} : { text: void 0 }),
      }),
      !X)
    )
      this.#Y.delete(Z);
    return this.status($);
  }
  async #D($, J) {
    let Z = R0($),
      N = this.#Z();
    if (!U4(Z, $))
      return (
        await this.#$.put(Z, {
          ...$,
          status: "UNKNOWN",
          reason: "interrupted-no-retry",
          text: void 0,
        }),
        this.#Y.delete(Z),
        this.status($)
      );
    if (!this.#G($) || N - $.createdAt > 86400000) {
      let L = $.deliveries.some((H) =>
        ["SENT", "UNKNOWN", "DISPATCHING"].includes(H.status),
      );
      return (
        await this.#$.put(Z, {
          ...$,
          status: L ? "UNKNOWN" : "REJECTED",
          reason: "authorization-changed-or-expired",
          text: void 0,
        }),
        this.#Y.delete(Z),
        this.status($)
      );
    }
    let Y = $,
      _ = Promise.resolve(),
      X = (L) => {
        return (
          (_ = _.then(async () => {
            let H = L(Y);
            if (JSON.stringify(H) !== JSON.stringify(Y))
              (await this.#$.put(Z, H), (Y = H));
          })),
          _
        );
      },
      G = (L, H, z) =>
        X((D) => {
          let W = D.deliveries.filter((F) => !T0(F, L));
          if (H) W.push({ channel: L.channel, botId: L.botId, ...H });
          W.sort(
            (F, j) =>
              D.routes.findIndex((C) => T0(C, F)) -
              D.routes.findIndex((C) => T0(C, j)),
          );
          let B = (D.waiting ?? []).filter((F) => !T0(F, L));
          if (z) B.push({ channel: L.channel, botId: L.botId, reason: z });
          B.sort(
            (F, j) =>
              D.routes.findIndex((C) => T0(C, F)) -
              D.routes.findIndex((C) => T0(C, j)),
          );
          let O = W.some((F) => F.status === "DISPATCHING"),
            K = W.length < D.routes.length,
            M = O
              ? "DISPATCHING"
              : K
                ? "QUEUED"
                : W.every((F) => F.status === "SENT")
                  ? "SENT"
                  : W.some((F) => ["SENT", "UNKNOWN"].includes(F.status))
                    ? "UNKNOWN"
                    : "NOT_READY";
          return {
            ...D,
            status: M,
            deliveries: W,
            waiting: B,
            reason: K
              ? "waiting-for-notification-window"
              : M === "SENT"
                ? "all-targets-sent"
                : "check-target-results",
            ...(O || K ? {} : { text: void 0 }),
          };
        }),
      U = async (L) => {
        for (let H of $.routes.filter((z) => z.channel === L)) {
          if (Y.deliveries.some((B) => T0(B, H))) continue;
          let z = this.#J().find((B) => T0(B, H)),
            D = z && this.#O(z);
          if (
            !z ||
            (z.parentBotId &&
              (z.automaticEnabled !== !0 || e$($.operationId))) ||
            !D.enabled ||
            !D.bound ||
            ($.eventClassVersion === 1 &&
              !D.events[$.event ?? "unclassified"]) ||
            X$(z) !== H.binding
          ) {
            await G(H, {
              status: "SKIPPED",
              reason:
                z?.parentBotId && e$($.operationId)
                  ? "owner-only-reminder"
                  : "target-disabled-or-changed",
            });
            continue;
          }
          if (H.dueAt > this.#Z() || $1(D.quiet, this.#Z()) || J?.aborted) {
            await G(H, null, "waiting-for-notification-window");
            continue;
          }
          if (!z.ready || typeof z.send !== "function") {
            await G(H, null, "waiting-for-channel");
            continue;
          }
          await G(H, { status: "DISPATCHING" });
          let W;
          try {
            W = await this.#_[L].automatic(
              { ...$, botId: H.botId, expiresAt: this.#Z() + 5000 },
              J,
            );
          } catch {
            W = { status: "UNKNOWN", reason: "delivery-check-failed" };
          }
          if (
            W.status === "NOT_READY" &&
            [
              "owner-conversation-not-ready",
              "cancelled-before-dispatch",
            ].includes(W.reason)
          )
            await G(
              H,
              null,
              W.reason === "owner-conversation-not-ready"
                ? "waiting-for-channel"
                : "waiting-for-notification-window",
            );
          else
            await G(H, {
              status: d3.has(W.status) ? W.status : "UNKNOWN",
              reason: W.reason,
            });
        }
      },
      Q = (await Promise.allSettled(["weixin", "qq"].map(U))).find(
        (L) => L.status === "rejected",
      );
    if (Q) throw Q.reason;
    if (Y.status !== "QUEUED" && Y.status !== "DISPATCHING") this.#Y.delete(Z);
    return this.status($);
  }
  flush($) {
    if (this.#Z() < this.#L) return this.#Q;
    return (
      (this.#L = this.#Z() + 1000),
      this.#X(async () => {
        for (let J of [...this.#Y]) {
          let Z = this.#$.record(J);
          if (Z?.deliveryVersion === 2 && Z.status === "DISPATCHING") {
            for (let N of Object.values(this.#_)) await N.recover();
            (await this.#U(J, Z), (Z = this.#$.record(J)));
          }
          if (Z?.status === "QUEUED") await this.#B(Z, $);
          else this.#Y.delete(J);
        }
      })
    );
  }
  idle() {
    return this.#Q;
  }
}

export { $1, G4, Q4, V4, X$, u3 };
