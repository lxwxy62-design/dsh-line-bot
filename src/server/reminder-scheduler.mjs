/**
 * Scheduled reminder engine & delivery dispatch pipeline (O4)
 */
import { createHash } from "node:crypto";
import { A1, E$, Z$, Z0, d0 } from "./session-storage.mjs";
import { P0, W0, i0 } from "./state-store.mjs";
import { isInBeijingQuietHours as $1 } from "./v335-desktop-notify.mjs";
import { recordRuntimeFault } from "./shared-utils.mjs";
var b0 = "reminder-schedule:",
  q$ = { once: 0, daily: 86400000, weekly: 604800000, workdays: 86400000 },
  l3 = 86400000,
  z4 = ($) => {
    let J = new Date($ + 28800000).getUTCDay();
    return J >= 1 && J <= 5;
  };
function L4($, J, Z) {
  let N = q$[J];
  if (!N) return $;
  let Y = $ <= Z ? $ + (Math.floor((Z - $) / N) + 1) * N : $;
  if (J === "workdays") {
    for (let i = 0; i < 7 && !z4(Y); i++) Y += 86400000;
    if (!z4(Y)) throw b("reminder-invalid");
  }
  return Y;
}
function fJ($, J, Z) {
  let N = q$[J];
  if (!N) return $;
  let Y = $ + Math.floor((Z - $) / N) * N;
  if (J === "workdays") {
    for (let i = 0; i < 7 && Y >= $ && !z4(Y); i++) Y -= 86400000;
    if (Y >= $ && !z4(Y)) throw b("reminder-invalid");
    if (Y < $) return null;
  }
  return Y;
}
var n = ($) => `${b0}${$}`,
  U$ = ($) => ["ACTIVE", "FIRING"].includes($.status),
  i3 = ($) =>
    ["COMPLETED", "CANCELLED"].includes($.status) &&
    $.lastResult?.status !== "UNKNOWN" &&
    !($.lastResult?.deliveries ?? []).some((J) => J.status === "UNKNOWN") &&
    ($.deliveries === void 0 ||
      (Array.isArray($.deliveries) &&
        $.deliveries.every(
          (J) =>
            J &&
            typeof J === "object" &&
            ["PENDING", "SENT", "SKIPPED", "NOT_READY", "REJECTED"].includes(
              J.status,
            ),
        ))),
  o1 = ($) =>
    createHash("sha256")
      .update(
        JSON.stringify([
          $.channel,
          $.botId,
          $.ownerUserId,
          $.workspace,
          $.parentBotId ?? null,
          $.targetRevision ?? null,
        ]),
      )
      .digest("hex"),
  b = ($) => Object.assign(Error($), { code: $ }),
  H4 = ($) =>
    ["SENT", "UNKNOWN", "SKIPPED", "NOT_READY", "REJECTED"].includes($);
export function bindingVersion(binding) {
  return createHash("sha256").update("binding-version:" + binding).digest("hex").slice(0, 16);
}
export function reminderFingerprint(task) {
  const ids = task.routes
    .map((r) => [r.channel, r.botId, r.binding])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return createHash("sha256")
    .update(JSON.stringify([task.text.trim(), task.dueAt, task.repeat, ids]))
    .digest("hex");
}
class O4 {
  mutateAccounts(fn) {
    return this.#H(fn);
  }
  #$;
  #J;
  #N;
  #Z;
  #_ = Promise.resolve();
  #Q = 0;
  #Y = null;
  constructor({ store: $, accounts: J, settings: Z, now: N = Date.now }) {
    if (!$ || typeof J !== "function" || typeof Z !== "function")
      throw TypeError("Reminder dependencies required");
    ((this.#$ = $), (this.#J = J), (this.#N = Z), (this.#Z = N));
  }
  #H($) {
    let J = this.#_.then($);
    return ((this.#_ = J.catch(() => {})), J);
  }
  #z($, J) {
    return this.#J().find((Z) => Z.channel === $ && Z.botId === J) ?? null;
  }
  #L($) {
    return this.#N($.channel, $.parentBotId ?? $.botId);
  }
  #X($) {
    return $ && !$.parentBotId && $.ownerUserId && $.workspace;
  }
  choices() {
    return this.#J()
      .filter(($) => this.#X($))
      .map(($) => {
        let J = this.#L($);
        return {
          channel: $.channel,
          botId: $.botId,
          bindingVersion: bindingVersion(o1($)),
          owner: !0,
          label: $.alias || ($.channel === "weixin" ? "微信本人" : "QQ本人"),
          enabled: J?.enabled === !0 && J.bound === !0,
          ready: $.ready === !0,
        };
      });
  }
  activeCount() {
    return Object.entries(this.#$.records(b0)).filter(
      ([$, J]) => Z0(J) && $ === n(J.id) && U$(J),
    ).length;
  }
  async initialize() {
    for (let $ of ["weixin", "qq"])
      await new i0({
        store: this.#$,
        account: () => null,
        policy: () => null,
        namespace: `reminder-${$}-delivery`,
        usageKey: `reminder-usage:${$}`,
      }).recover();
    for (const [key, task] of Object.entries(this.#$.records(b0))) {
      if (task?.status !== "FIRING" || !task.manualTrigger) continue;
      const prior = {
        ...task,
        status: task.manualTrigger.status === "ACTIVE" ? "ACTIVE" : "PAUSED",
      };
      delete prior.manualTrigger;
      delete prior.cycleAt;
      delete prior.deliveries;
      await this.#$.put(key, prior);
    }
    this.#Q = 0;
  }
  #projectItem(rec) {
    const { id, text, dueAt, repeat, status, needsRebind, createdAt, lastResult, routes } = rec;
    return {
      id, text, dueAt, repeat, status, needsRebind, createdAt, lastResult,
      recipients: (routes ?? []).map(({ botId, channel, label, owner, binding }) => ({
        botId, channel, label, owner, bindingVersion: bindingVersion(binding),
      })),
      ...(status === "FIRING"
        ? {
            currentAt: rec.cycleAt,
            currentDeliveries: rec.deliveries.map(({ channel, label, owner, status, reason }) => ({
              channel, label, owner, status, reason,
            })),
          }
        : {}),
    };
  }
  list($ = {}) {
    if (!$ || typeof $ !== "object" || Array.isArray($))
      throw b("reminder-invalid");
    let J = $.offset ?? 0,
      Z = $.limit ?? 200;
    if (
      !Number.isSafeInteger(J) ||
      J < 0 ||
      !Number.isSafeInteger(Z) ||
      Z < 1 ||
      Z > 200
    )
      throw b("reminder-invalid");
    let N = Object.entries(this.#$.records(b0)),
      Y = N.filter(([Q, L]) => Z0(L) && Q === n(L.id)),
      _ = Y.map(([, Q]) => Q).sort(
        (Q, L) =>
          Number(U$(L)) - Number(U$(Q)) ||
          (L.createdAt ?? 0) - (Q.createdAt ?? 0),
      ),
      X = _.slice(J, J + Z).map((rec) => this.#projectItem(rec)),
      G = Y.filter(([, Q]) => i3(Q)).length,
      U = Y.filter(([, Q]) => Q.status === "PAUSED").length,
      V = Y.filter(([, Q]) => Q.status === "ACTIVE").length;
    return {
      items: X,
      total: _.length,
      offset: J,
      hasMore: J + X.length < _.length,
      choices: this.choices(),
      timeZone: "Asia/Shanghai",
      historyCount: G,
      pausedCount: U,
      activeCount: V,
      invalidCount: N.length - Y.length,
      error: this.#Y,
    };
  }
  create($) {
    return this.#H(async () => {
      let J = this.#Z();
      if (
        $?.confirm !== !0 ||
        !A1($.text) ||
        !Number.isSafeInteger($.dueAt) ||
        typeof $.requestId !== "string" ||
        !/^[A-Za-z0-9_-]{1,128}$/u.test($.requestId) ||
        !Object.hasOwn(q$, $.repeat) ||
        !Array.isArray($.recipients) ||
        !$.recipients.length ||
        $.recipients.length > 30
      )
        throw b("reminder-invalid");
      let Z = this.#$.records(b0),
        N = Object.values(Z),
        Y = new Set(),
        _ = [];
      for (let H of $.recipients) {
        if (
          !H ||
          !["weixin", "qq"].includes(H.channel) ||
          typeof H.botId !== "string"
        )
          throw b("reminder-recipient-invalid");
        if (H.bindingVersion !== undefined && typeof H.bindingVersion !== "string")
          throw b("reminder-invalid");
        let z = `${H.channel}:${H.botId}`;
        if (Y.has(z)) throw b("reminder-recipient-invalid");
        Y.add(z);
        let D = this.#z(H.channel, H.botId);
        if (!this.#X(D)) throw b("reminder-recipient-invalid");
        const binding = o1(D);
        if (H.bindingVersion !== undefined && bindingVersion(binding) !== H.bindingVersion)
          throw b("reminder-rebind-required");
        _.push({
          channel: D.channel,
          botId: D.botId,
          binding,
          owner: !0,
          label: D.alias || (D.channel === "weixin" ? "微信本人" : "QQ本人"),
        });
      }
      let G = reminderFingerprint({ ...$, routes: _ }),
        U = `r_${createHash("sha256").update($.requestId).digest("hex").slice(0, 32)}`,
        V = E$(U),
        Q = this.#$.records(V);
      if (Object.hasOwn(Q, V)) {
        let H = Q[V];
        if (!Z$(H) || H.id !== U || Object.hasOwn(Z, n(U)))
          throw b("reminder-record-invalid");
        if (H.fingerprint !== G && H.requestFingerprint !== G) throw b("reminder-request-conflict");
        return { ...this.list(), createdId: U, reused: !0, retired: !0 };
      }
      if (Object.hasOwn(Z, n(U))) {
        let H = Z[n(U)];
        if (!Z0(H) || H.id !== U) throw b("reminder-record-invalid");
        if (H.fingerprint !== G && H.requestFingerprint !== G) throw b("reminder-request-conflict");
        return { ...this.list(), createdId: U, createdItem: this.#projectItem(H), reused: !0 };
      }
      let L = N.find(
        (H) =>
          Z0(H) &&
          H.fingerprint === G &&
          ["ACTIVE", "FIRING"].includes(H.status),
      );
      if (L) return { ...this.list(), createdId: L.id, createdItem: this.#projectItem(L), reused: !0 };
      if ($.dueAt < J + 5000 || $.dueAt > J + 63244800000)
        throw b("reminder-invalid");
      if (N.filter((H) => Z0(H) && U$(H)).length >= 100 || N.length >= 2000)
        throw b("reminder-capacity");
      const rec = {
        version: 1,
        id: U,
        text: $.text.trim(),
        dueAt: $.dueAt,
        repeat: $.repeat,
        status: "ACTIVE",
        createdAt: J,
        routes: _,
        fingerprint: G,
        requestFingerprint: G,
      };
      if (!(await this.#$.putIfAbsent(n(U), rec)))
        throw b("reminder-request-conflict");
      this.#Q = 0;
      return { ...this.list(), createdId: U, createdItem: this.#projectItem(rec), reused: !1 };
    });
  }
  update($) {
    return this.#H(async () => {
      let J = this.#Z();
      if (
        !d0($?.id) ||
        ($.preserveBinding !== undefined && typeof $.preserveBinding !== "boolean") ||
        ($.allowRebind !== undefined && typeof $.allowRebind !== "boolean") ||
        $?.confirm !== !0 ||
        !A1($.text) ||
        !Number.isSafeInteger($.dueAt) ||
        $.dueAt < J + 5000 ||
        $.dueAt > J + 63244800000 ||
        !Object.hasOwn(q$, $.repeat) ||
        !Array.isArray($.recipients) ||
        !$.recipients.length ||
        $.recipients.length > 30
      )
        throw b("reminder-invalid");
      let Z = this.#$.record(n($.id));
      if (!Z) throw b("reminder-not-found");
      if (!Z0(Z)) throw b("reminder-record-invalid");
      if (!["ACTIVE", "PAUSED"].includes(Z.status)) throw b("reminder-invalid");
      if ($.allowRebind === !1 && Z.needsRebind)
        throw b("reminder-rebind-required");
      if ($.preserveBinding === !0 &&
          (Z.needsRebind || $.recipients.length !== (Z.routes?.length ?? 0)))
        throw b("reminder-rebind-required");
      let N = new Set(),
        Y = [];
      for (let V of $.recipients) {
        if (
          !V ||
          !["weixin", "qq"].includes(V.channel) ||
          typeof V.botId !== "string"
        )
          throw b("reminder-recipient-invalid");
        if (V.bindingVersion !== undefined && typeof V.bindingVersion !== "string")
          throw b("reminder-invalid");
        let Q = `${V.channel}:${V.botId}`;
        if (N.has(Q)) throw b("reminder-recipient-invalid");
        N.add(Q);
        let L = this.#z(V.channel, V.botId);
        if (!this.#X(L)) throw b("reminder-recipient-invalid");
        const binding = o1(L);
        if (V.bindingVersion !== undefined && bindingVersion(binding) !== V.bindingVersion)
          throw b("reminder-rebind-required");
        const prev = Z.routes?.find((r) => r.channel === L.channel && r.botId === L.botId);
        if ($.preserveBinding === !0 && (!prev || prev.binding !== binding))
          throw b("reminder-rebind-required");
        if ($.allowRebind === !1 && prev && prev.binding !== binding)
          throw b("reminder-rebind-required");
        Y.push({
          channel: L.channel,
          botId: L.botId,
          binding,
          owner: !0,
          label: L.alias || (L.channel === "weixin" ? "微信本人" : "QQ本人"),
        });
      }
      let X = reminderFingerprint({ ...$, routes: Y });
      let U = {
        ...Z,
        text: $.text.trim(),
        dueAt: $.dueAt,
        repeat: $.repeat,
        status: Z.status,
        routes: Y,
        fingerprint: X,
        requestFingerprint: Z.requestFingerprint ?? Z.fingerprint,
      };
      return (
        delete U.needsRebind,
        delete U.cycleAt,
        delete U.deliveries,
        await this.#$.put(n($.id), U),
        (this.#Q = 0),
        { ...this.list(), updatedId: $.id, updatedItem: this.#projectItem(U), updated: !0 }
      );
    });
  }
  cancel({ id: $, confirm: J }) {
    return this.#H(async () => {
      if (!d0($) || J !== !0) throw b("reminder-invalid");
      let Z = this.#$.record(n($));
      if (!Z) throw b("reminder-not-found");
      if (!Z0(Z)) throw b("reminder-record-invalid");
      let N = ["ACTIVE", "FIRING", "PAUSED", "CANCELLED"].includes(Z.status);
      if (["ACTIVE", "FIRING", "PAUSED"].includes(Z.status)) {
        let Y = { ...Z, status: "CANCELLED", cancelledAt: this.#Z() };
        (delete Y.cycleAt, delete Y.deliveries, await this.#$.put(n($), Y));
      }
      return { ...this.list(), cancelled: N };
    });
  }
  pause({ id: $, confirm: J }) {
    return this.#H(async () => {
      if (!d0($) || J !== !0) throw b("reminder-invalid");
      let Z = this.#$.record(n($));
      if (!Z) throw b("reminder-not-found");
      if (!Z0(Z)) throw b("reminder-record-invalid");
      let N = ["ACTIVE", "PAUSED"].includes(Z.status);
      if (Z.status === "ACTIVE") {
        let Y = { ...Z, status: "PAUSED" };
        (delete Y.cycleAt, delete Y.deliveries, await this.#$.put(n($), Y));
      }
      return { ...this.list(), paused: N };
    });
  }
  pauseAll({ confirm: $ } = {}) {
    return this.#H(async () => {
      if ($ !== !0) throw b("reminder-confirmation-required");
      let J = Object.entries(this.#$.records(b0)).filter(
          ([N, Y]) => Z0(Y) && N === n(Y.id),
        ),
        Z = [];
      for (let [N, Y] of J) {
        if (Y.status !== "ACTIVE") continue;
        let _ = { ...Y, status: "PAUSED" };
        (delete _.cycleAt, delete _.deliveries, Z.push([N, _]));
      }
      if (Z.length) await this.#$.putMany(Z);
      return { ...this.list(), pausedCountChanged: Z.length };
    });
  }
  #U($, J) {
    if ($.needsRebind) return null;
    let Z = q$[$.repeat],
      N = $.dueAt;
    if (Z && (N <= J || ($.repeat === "workdays" && !z4(N))))
      N = L4(N, $.repeat, J);
    else if (!Z && J - N > l3) return null;
    let Y = { ...$, status: "ACTIVE", dueAt: N };
    Y.requestFingerprint ??= $.fingerprint;
    Y.fingerprint = reminderFingerprint(Y);
    return (delete Y.cycleAt, delete Y.deliveries, Y);
  }
  resume({ id: $, confirm: J }) {
    return this.#H(async () => {
      let Z = this.#Z();
      if (!d0($) || J !== !0) throw b("reminder-invalid");
      let N = this.#$.record(n($));
      if (!N) throw b("reminder-not-found");
      if (!Z0(N)) throw b("reminder-record-invalid");
      if (N.status === "ACTIVE" || N.status === "FIRING")
        return { ...this.list(), resumed: !0 };
      if (N.status !== "PAUSED") return { ...this.list(), resumed: !1 };
      if (
        Object.values(this.#$.records(b0)).filter((X) => Z0(X) && U$(X))
          .length >= 100
      )
        throw b("reminder-capacity");
      let _ = this.#U(N, Z);
      if (!_) throw b("reminder-invalid");
      return (
        await this.#$.put(n($), _),
        (this.#Q = 0),
        { ...this.list(), resumed: !0 }
      );
    });
  }
  resumeAll({ confirm: $ } = {}) {
    return this.#H(async () => {
      let J = this.#Z();
      if ($ !== !0) throw b("reminder-confirmation-required");
      let Z = Object.entries(this.#$.records(b0)).filter(
          ([_, X]) => Z0(X) && _ === n(X.id),
        ),
        N = Z.filter(([, _]) => U$(_)).length,
        Y = [];
      for (let [_, X] of Z) {
        if (X.status !== "PAUSED") continue;
        if (N >= 100) break;
        let G = this.#U(X, J);
        if (!G) continue;
        (Y.push([_, G]), N++);
      }
      if (Y.length) (await this.#$.putMany(Y), (this.#Q = 0));
      return { ...this.list(), resumedCount: Y.length };
    });
  }
  triggerNow({ id: $, confirm: J } = {}, Z) {
    return this.#H(async () => {
      let N = this.#Z();
      if (!d0($) || J !== !0) throw b("reminder-invalid");
      let Y = this.#$.record(n($));
      if (!Y) throw b("reminder-not-found");
      if (!Z0(Y)) throw b("reminder-record-invalid");
      if (Y.needsRebind || !["ACTIVE", "PAUSED"].includes(Y.status))
        return { ...this.list(), triggered: !1 };
      let _ = {
        ...Y,
        status: "FIRING",
        cycleAt: N,
        manualTrigger: { status: Y.status, dueAt: Y.dueAt },
        deliveries: Y.routes.map((X) => ({ ...X, status: "PENDING" })),
      };
      await this.#$.put(n($), _);
      let triggered = false;
      try {
        await this.#V(_, Z);
        triggered = !this.#$.record(n($))?.manualTrigger;
      } finally {
        const item = this.#$.record(n($));
        if (item?.manualTrigger) await this.#$.put(n($), Y);
      }
      return { ...this.list(), triggered };
    });
  }
  clearHistory({ confirm: $ } = {}) {
    return this.#H(async () => {
      if ($ !== !0) throw b("reminder-confirmation-required");
      let J = Object.entries(this.#$.records(b0)).filter(
          ([N, Y]) => Z0(Y) && N === n(Y.id) && i3(Y),
        ),
        Z = [];
      for (let [, N] of J) {
        let Y = E$(N.id),
          _ = this.#$.records(Y);
        if (Object.hasOwn(_, Y)) {
          if (
            !Z$(_[Y]) ||
            _[Y].id !== N.id ||
            _[Y].fingerprint !== N.fingerprint
          )
            throw b("reminder-record-invalid");
        } else
          Z.push([
            Y,
            {
              version: 1,
              id: N.id,
              fingerprint: N.fingerprint,
              requestFingerprint: N.requestFingerprint,
              status: N.status,
              retiredAt: this.#Z(),
            },
          ]);
      }
      if (J.length)
        await this.#$.putMany(
          Z,
          J.map(([N]) => N),
        );
      return { ...this.list(), removed: J.length };
    });
  }
  tick($) {
    if (this.#Z() < this.#Q) return this.#_;
    return (
      (this.#Q = this.#Z() + 5000),
      this.#H(async () => {
        let J = !1;
        for (let Z of Object.values(this.#$.records(b0))) {
          if ($?.aborted) break;
          if (!Z0(Z) || !["ACTIVE", "FIRING"].includes(Z.status)) continue;
          try {
            await this.#V(Z, $);
          } catch (err) {
            recordRuntimeFault("reminder:tick", err);
            if (!$?.aborted) J = !0;
          }
        }
        this.#Y = J ? "reminder-processing-unavailable" : null;
      })
    );
  }
  async #V($, J) {
    let Z = this.#$.record(n($.id));
    if (!Z || !["ACTIVE", "FIRING"].includes(Z.status)) return;
    let N = this.#Z(),
      Y = q$[Z.repeat];
    if (Z.status === "ACTIVE") {
      if (Z.dueAt > N) return;
      let D = fJ(Z.dueAt, Z.repeat, N);
      if (D === null) {
        let W = L4(Z.dueAt, Z.repeat, N);
        if (W !== Z.dueAt) {
          const next = { ...Z, dueAt: W };
          next.requestFingerprint ??= Z.fingerprint;
          next.fingerprint = reminderFingerprint(next);
          await this.#$.put(n(Z.id), next);
        }
        return;
      }
      ((Z = {
        ...Z,
        status: "FIRING",
        cycleAt: D,
        deliveries: Z.routes.map((W) => ({ ...W, status: "PENDING" })),
      }),
        await this.#$.put(n(Z.id), Z));
    }
    let _ = async (D) => {
        J?.throwIfAborted();
        let W = Z.deliveries[D];
        if (H4(W.status)) return null;
        let B = (j) =>
            W.status === "PENDING" && W.reason === j
              ? null
              : { index: D, value: { ...W, status: "PENDING", reason: j } },
          O = this.#z(W.channel, W.botId),
          K = O && this.#L(O),
          M,
          F;
        if (!this.#X(O) || o1(O) !== W.binding)
          ((M = "SKIPPED"), (F = "recipient-changed"));
        else if (!K?.bound || !K.enabled)
          ((M = "SKIPPED"), (F = "notification-disabled"));
        else if (this.#Z() - Z.cycleAt > l3)
          ((M = "NOT_READY"), (F = "reminder-expired"));
        else if ($1(K.quiet, this.#Z())) return B("quiet-hours");
        else if (!O.ready) return B("channel-not-ready");
        else {
          let j = () => this.#z(W.channel, W.botId),
            C = (A) => {
              let E = j(),
                R = E && this.#L(E),
                P = this.#$.record(n(Z.id));
              if (
                A !== W.botId ||
                !this.#X(E) ||
                o1(E) !== W.binding ||
                !E.ready ||
                !R?.bound ||
                !R.enabled ||
                $1(R.quiet, this.#Z()) ||
                P?.status !== "FIRING" ||
                P.cycleAt !== Z.cycleAt
              )
                return null;
              return {
                enabled: !0,
                policyId: Z.id,
                botId: A,
                ownerBinding: W0(A, E.ownerUserId),
                workspace: E.workspace,
              };
            },
            q = (A) => {
              let E = A === W.botId ? j() : null;
              if (!E) return null;
              return {
                ...E,
                send: (R, P) => {
                  if (!C(A)) throw b("reminder-recipient-changed");
                  return E.send(R, P);
                },
              };
            },
            k = new i0({
              store: this.#$,
              account: q,
              policy: C,
              now: this.#Z,
              namespace: `reminder-${W.channel}-delivery`,
              usageKey: `reminder-usage:${W.channel}`,
            }),
            x = `${Z.id}_${Z.cycleAt}`,
            m = P0(Z.text),
            I = k.status({ botId: W.botId, operationId: x });
          if (I.status === "NOT_FOUND")
            I = await k.automatic(
              {
                botId: W.botId,
                policyId: Z.id,
                operationId: x,
                text: Z.text,
                sourceRevision: m,
                expiresAt: this.#Z() + 5000,
              },
              J,
            );
          if (
            I.status === "NOT_READY" &&
            I.reason === "automatic-policy-hourly-limit"
          )
            return B(I.reason);
          if (
            I.status === "NOT_READY" &&
            I.reason === "owner-conversation-not-ready"
          )
            return B("channel-not-ready");
          if (
            I.status === "NOT_READY" &&
            I.reason === "cancelled-before-dispatch"
          )
            return B("cancelled-before-dispatch");
          if (((M = I.status), (F = I.reason), !H4(M)))
            ((M = "UNKNOWN"), (F = "delivery-result-unknown"));
        }
        return { index: D, value: { ...W, status: M, reason: F } };
      },
      writes = Promise.resolve(),
      X = ["weixin", "qq"].map(async (D) => {
        for (let B = 0; B < Z.deliveries.length; B++) {
          if (Z.deliveries[B].channel !== D) continue;
          const result = await _(B);
          if (!result) continue;
          // Keep transports parallel, but persist each outcome before advancing its channel.
          writes = writes.then(async () => {
            const deliveries = Z.deliveries.slice();
            deliveries[result.index] = result.value;
            Z = { ...Z, deliveries };
            await this.#$.put(n(Z.id), Z);
          });
          await writes;
        }
      }),
      G = await Promise.allSettled(X),
      U = G.find((D) => D.status === "rejected");
    if (U) throw U.reason;
    if (Z.deliveries.some((D) => !H4(D.status))) return;
    let Q = Z.deliveries.map(
        ({ channel: D, label: W, owner: B, status: O, reason: K }) => ({
          channel: D,
          label: W,
          owner: B,
          status: O,
          reason: K,
        }),
      ),
      L = Q.every((D) => D.status === "SENT")
        ? "SENT"
        : Q.some((D) => D.status === "UNKNOWN")
          ? "UNKNOWN"
          : Q.some((D) => D.status === "SENT")
            ? "PARTIAL"
            : "NOT_READY",
      H = { at: Z.cycleAt, status: L, deliveries: Q },
      z = {
        ...Z,
        status: Y ? "ACTIVE" : "COMPLETED",
        dueAt: Y ? L4(Z.cycleAt, Z.repeat, Z.cycleAt) : Z.dueAt,
        lastResult: H,
      };
    if (Z.manualTrigger) {
      z.status = Z.manualTrigger.status;
      z.dueAt = Z.manualTrigger.dueAt;
      delete z.manualTrigger;
    }
    if (
      Q.some((r) => r.reason === "recipient-changed") &&
      !Q.some((r) => r.status === "SENT")
    ) {
      z.status = "PAUSED";
      z.needsRebind = true;
    }
    z.requestFingerprint ??= Z.fingerprint;
    z.fingerprint = reminderFingerprint(z);
    (delete z.cycleAt, delete z.deliveries, await this.#$.put(n(Z.id), z));
  }
  idle() {
    return this.#_;
  }
}
export { O4, b, n, o1 };
