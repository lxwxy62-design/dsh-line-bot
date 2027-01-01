/**
 * Multi-account ChannelManager lifecycle & coordinator (f4)
 */
import { F9, E9, G2, accountUpdates } from "./account-lifecycle.mjs";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir as AZ, stat as T4 } from "node:fs/promises";
import { dirname as CZ, isAbsolute, join as S9 } from "node:path";
import {
  groupUnattachedSessions,
  pruneObsoleteRecentWorkspaces,
} from "./v340-features.mjs";
import {
  normalizeWorkspace,
  selectSharedWorkspace,
  sharedWorkspaceUpdate,
  storedSharedWorkspace,
  workspaceDirectoryExists,
} from "./shared-workspace.mjs";
import { readPingReceipt } from "./v331-features.mjs";
import { appendDebugLog, recordRuntimeFault } from "./shared-utils.mjs";
import { T, a0, h$, m0, u } from "./harness-core.mjs";
import { I2, K$, S, f, w, y } from "./session-storage.mjs";
import { Q0, g0, l, v1 } from "./session-bridge.mjs";
import { c1, i, u1 } from "./state-store.mjs";
import { $4, a2, k3, n0 } from "./weixin-channel.mjs";
import { N4, Y4, Z4, y3, z0 } from "./qq-channel.mjs";
import {
  G4,
  G9,
  matchesBusinessScope,
  K4,
  M4,
  P$,
  U9,
  V4,
  X$,
  X9,
  _9,
  a,
  b,
  j4,
  n,
  r$,
  u3,
} from "./business-ipc.mjs";
import {
  H9 as buildBotDiagnostic,
  L9,
  Q9,
  X2,
  Y1,
  q4,
  z9,
} from "./diagnostic-report.mjs";

const KZ = isAbsolute;
var L$ = ($) => Object.assign(Error($), { code: $ }),
  P4 = ($, J) => `${$}-account:${J}`;
function R4({ store: $, wxMap: J, api: Z }, N) {
  let Y = $.record(P4("weixin", N)),
    _ = J.get(N);
  if (!Y) return null;
  let X = $.record(`weixin-context:${N}`),
    G =
      !!_?.runtime.snapshot().connected &&
      X?.owner === Y.ownerUserId &&
      !!X.token;
  return {
    ownerUserId: Y.ownerUserId,
    workspace: Y.workspace,
    ready: G,
    send: async (U, V) => {
      let Q = J.get(N),
        L = $.record(`weixin-context:${N}`);
      if (
        !Q?.runtime.snapshot().connected ||
        L?.owner !== Y.ownerUserId ||
        !L.token
      )
        throw L$("owner-conversation-not-ready");
      return Z.sendText({
        baseUrl: Y.baseUrl,
        token: Q.token,
        toUserId: Y.ownerUserId,
        contextToken: L.token,
        text: U,
        signal: V,
      });
    },
  };
}
function O9({ store: $, wxMap: J, qqMap: Z, targets: N, api: Y }) {
  let _ = [];
  for (let X of Object.values($.records("weixin-account:"))) {
    let G = R4({ store: $, wxMap: J, api: Y }, X.botId);
    _.push({
      ...G,
      channel: "weixin",
      botId: X.botId,
      alias: X.alias || "微信本人",
      ready: X.enabled !== !1 && G.ready,
    });
  }
  for (let X of Object.values($.records("qq-account:"))) {
    let G = Z.get(X.botId);
    _.push({
      channel: "qq",
      botId: X.botId,
      alias: X.alias || "QQ本人",
      ownerUserId: X.ownerId,
      workspace: X.workspace,
      ready: X.enabled === !0 && G?.gateway.snapshot().connected === !0,
      send: async (U, V) => {
        V?.throwIfAborted();
        let Q = $.record(P4("qq", X.botId)),
          L = Z.get(X.botId)?.gateway;
        if (
          !Q?.enabled ||
          Q.ownerId !== X.ownerId ||
          Q.workspace !== X.workspace ||
          !L?.snapshot().connected
        )
          throw L$("qq-not-connected");
        let H = await L.sendText({ scope: "c2c", targetId: X.ownerId }, U);
        if (!z0(H?.id)) throw L$("qq-delivery-unknown");
        return H;
      },
    });
  }
  for (let X of ["weixin", "qq"])
    for (let G of Object.values($.records(`${X}-account:`)))
      for (let U of N.records(X, G.botId)) {
        if (!N.valid(U, G)) continue;
        let V = `to_${U.targetId}`,
          Q = () => N.find(X, G.botId, U.targetId),
          L = () => $.record(P4(X, G.botId)),
          H = () => {
            let O = Q(),
              K = L();
            return (
              O?.enabled === !0 &&
              O.revision === U.revision &&
              N.valid(O, K) &&
              K.enabled !== !1
            );
          },
          z = () => $.record(K$(G.botId, U.targetId)),
          D = J.get(G.botId),
          W = Z.get(G.botId),
          B =
            X === "weixin"
              ? Boolean(
                  G.enabled !== !1 &&
                  D?.runtime.snapshot().connected &&
                  z()?.credentialRef === U.credentialRef &&
                  z()?.userId === U.userId &&
                  z()?.token,
                )
              : Boolean(G.enabled === !0 && W?.gateway.snapshot().connected);
        _.push({
          channel: X,
          botId: V,
          parentBotId: G.botId,
          targetRevision: U.revision,
          automaticEnabled: U.enabled === !0,
          ownerUserId: U.userId,
          workspace: G.workspace,
          scopeRevision: U.revision,
          targetAlias: U.alias,
          ready: B,
          send: async (O, K) => {
            if ((K?.throwIfAborted(), !H())) throw L$("target-changed");
            if (X === "weixin") {
              let j = J.get(G.botId),
                C = z();
              if (
                !j?.runtime.snapshot().connected ||
                C?.credentialRef !== U.credentialRef ||
                C?.userId !== U.userId ||
                !C?.token
              )
                throw L$("target-conversation-not-ready");
              return Y.sendText({
                baseUrl: G.baseUrl,
                token: j.token,
                toUserId: U.userId,
                contextToken: C.token,
                text: O,
                signal: K,
              });
            }
            let M = Z.get(G.botId)?.gateway;
            if (!M?.snapshot().connected) throw L$("qq-not-connected");
            let F = await M.sendText({ scope: "c2c", targetId: U.userId }, O);
            if (!z0(F?.id)) throw L$("qq-delivery-unknown");
            return F;
          },
        });
      }
  return _;
}
const R$ = ($) => Object.assign(Error($), { code: $ });
async function M9($, J) {
  if (J === null) return;
  if (
    !J ||
    typeof J.provider !== "string" ||
    typeof J.model !== "string" ||
    Object.keys(J).some(
      (Y) => !["provider", "model", "reasoningEffort"].includes(Y),
    )
  )
    throw R$("model-invalid");
  let N = (await $.listModels({ fresh: !0 }))?.groups
    ?.find((Y) => Y.id === J.provider)
    ?.models?.find((Y) => Y.id === J.model);
  if (
    !N ||
    (J.reasoningEffort !== void 0 &&
      !N.reasoning?.efforts?.some((Y) => Y.id === J.reasoningEffort))
  )
    throw R$("model-unavailable");
}
async function C9($, J, Z) {
  if (J === null) return;
  if (typeof J !== "string" || !/^[a-z0-9][a-z0-9-]{0,127}$/u.test(J))
    throw R$("preset-invalid");
  let N = await $.listPresets?.({ signal: Z, fresh: !0 });
  if (!N?.available || !N.items.some((Y) => Y.id === J))
    throw R$("preset-unavailable");
}
var Y0 = ($) => Object.assign(Error($), { code: $ }),
  U2 = ($, J) => `${$}-account:${J}`,
  MZ = ($) =>
    typeof $ === "string" &&
    $.trim() &&
    $.isWellFormed() &&
    Array.from($).length <= 500;
async function A9($, J, Z = {}, N) {
  let {
      store: Y,
      harness: _,
      backups: X,
      targets: G,
      wxScan: U,
      qqScan: V,
      qqGrants: Q,
      edit: L,
      business: H,
      businessError: z,
      qqInstance: D,
      registerQq: W,
    } = $,
    B = () => {
      let K = H();
      if (!K) throw Y0("business-ipc-unavailable");
      return K;
    },
    O = () => {
      let K = H()?.reminders;
      if (!K) throw Y0("business-ipc-unavailable");
      return K;
    };
  switch (J) {
    case "status":
      return $.status();
    case "messages.acknowledge":
      return L(async () => {
        if (Z.confirm !== !0) throw Y0("confirmation-required");
        return (await Y.acknowledgeUncertain(), $.status());
      });
    case "health.check":
      return $.selfCheck({ signal: N });
    case "diagnostic.export":
      return $.diagnosticReport();
    case "reviews.list":
      return $.reconcileReviews(N);
    case "reviews.review":
      return L(async () => {
        if (Z.confirm !== !0) throw Y0("confirmation-required");
        if (
          !(Z.kind === "message"
            ? await Y.reviewSeen(Z.id, Z.status)
            : Z.kind === "delivery"
              ? await Y.reviewDelivery(Z.id)
              : !1)
        )
          throw Y0("review-stale");
        return $.reviewList();
      });
    case "reviews.undo":
      return L(async () => {
        if (Z.confirm !== !0) throw Y0("confirmation-required");
        if (
          !(Z.kind === "message"
            ? await Y.undoSeenReview(Z.id)
            : Z.kind === "delivery"
              ? await Y.undoDeliveryReview(Z.id)
              : !1)
        )
          throw Y0("review-stale");
        return $.reviewList();
      });
    case "reviews.reviewAll":
      return L(async () => {
        if (Z.confirm !== !0) throw Y0("confirmation-required");
        return (
          await Y.reviewAll({ channel: Z.channel, botId: Z.botId }),
          $.reviewList()
        );
      });
    case "backups.list":
      return X.list();
    case "backups.create":
      return X.create(Z);
    case "backups.remove":
      return X.remove(Z);
    case "backups.export":
      return X.exportBackup(Z);
    case "backups.import":
      return X.importBackup(Z);
    case "backups.preview":
      return X.preview(Z.id, { excludeBindings: Z.excludeBindings });
    case "backups.restore":
      return L(async () => {
        if (Z.confirm !== !0) throw Y0("confirmation-required");
        let K = await X.restore(Z.id, Z.approvalId);
        if (K.authorizationDisabled) {
          let M = Y.record("business:policy");
          if (M?.botId) await H()?.accountChanged(M.botId);
        }
        return K;
      });
    case "bot.enabled":
      return L(() => $.setEnabled(Z));
    case "bot.reconnect":
      return L(() => $.reconnect(Z));
    case "bot.workspace":
      return L(() => $.setWorkspace(Z));
    case "channel.default-workspace":
      return L(() => $.setDefaultWorkspace(Z));
    case "bot.prompt-prefix":
      return L(() => $.setPromptPrefix(Z));
    case "bot.hidden-session":
      return L(() => $.setHiddenSession(Z));
    case "bot.long-reply-file":
      return L(() => $.setLongReplyAsFile(Z));
    case "notifications.global-mute":
      return L(() => $.setGlobalMute(Z));
    case "bot.alias":
      return L(() => $.setAlias(Z));
    case "bot.remove":
      return L(() => $.removeBot(Z));
    case "bot.model":
      return L(() => $.setModel(Z, N));
    case "bot.preset":
      return L(() => $.setPreset(Z, N));
    case "model.catalog":
      return _.listModels({ signal: N });
    case "preset.catalog":
      return _.listPresets?.({ signal: N }) ?? { available: !1, items: [] };
    case "bot.diagnostic":
      return $.diagnostic(Z, N);
    case "bot.test-notify":
      return L(() => $.testNotification(Z, N));
    case "session.list":
      return $.listSessions(Z, N);
    case "session.current":
      return $.currentSession(Z, N);
    case "marks.list":
      return { items: $.manualSessionMarks() };
    case "marks.remember":
      return L(() => $.rememberSessionMark(Z, N));
    case "activity.recent": {
      if (
        !["weixin", "qq"].includes(Z.channel) ||
        !Y.record(U2(Z.channel, Z.botId))
      )
        throw Y0("account-not-found");
      return { items: Y.recentActivity(Z.channel, Z.botId) };
    }
    case "session.bind":
      return L(() => $.bindSession(Z, N));
    case "bot.new-conversation":
      return L(() => $.newConversation(Z));
    case "weixin.scan.start": {
      const account = Z.botId ? Y.record(c("weixin", Z.botId)) : null;
      if (Z.botId && !account?.ownerUserId) throw Y0("account-not-found");
      return U.start({
        ...(account
          ? {
              target: {
                botId: account.botId,
                ownerUserId: account.ownerUserId,
                tokenRef: account.tokenRef,
              },
            }
          : {}),
        ...(Z.automatic ? { expectedAttemptId: Z.attemptId ?? "" } : {}),
      });
    }
    case "weixin.scan.cancel":
      return U.cancel();
    case "weixin.scan.verify":
      return U.verify(Z.code);
    case "qq.scan.start":
      return V.start(
        Z.automatic ? { expectedAttemptId: Z.attemptId ?? "" } : {},
      );
    case "qq.scan.cancel":
      return V.cancel();
    case "qq.bind":
      return L(async () => {
        if (Z.confirmOwner !== !0) throw Y0("qq-owner-confirmation-required");
        return {
          botIds: await W(
            [
              {
                appId: Z.appId,
                appSecret: Z.appSecret,
                userOpenid: Z.userOpenid,
              },
            ],
            { signal: N },
          ),
        };
      });
    case "business.status":
      return H()?.view(Z.botId) ?? { enabled: !1, reason: z() };
    case "notification.settings":
      return L(() => B().configureNotifications(Z));
    case "reminder.list":
      return O().list(Z);
    case "reminder.create":
      return O().create(Z);
    case "reminder.update":
      return O().update(Z);
    case "reminder.cancel":
      return O().cancel(Z);
    case "reminder.pause":
      return O().pause(Z);
    case "reminder.pauseAll":
      return O().pauseAll(Z);
    case "reminder.resume":
      return O().resume(Z);
    case "reminder.resumeAll":
      return O().resumeAll(Z);
    case "reminder.triggerNow":
      return O().triggerNow(Z, N);
    case "reminder.clearHistory":
      return O().clearHistory(Z);
    case "target.list":
      return G.list(Z.channel, Z.botId);
    case "target.suggestions":
      return G.suggestions(Z.channel, Z.botId);
    case "target.create":
      return L(() => G.create(Z));
    case "target.update":
      return L(() => G.update(Z));
    case "target.rename":
      return L(() => G.rename(Z));
    case "target.remove":
      return L(() => G.remove(Z));
    case "target.preview":
      return B().previewTarget(Z);
    case "target.confirm":
      return B().confirmTarget(Z, N);
    case "business.enable":
      return L(() => {
        let K = B();
        let root = K.automaticStatus().sourceRoot;
        return K.enable({
          botId: Z.botId,
          confirmScope:
            matchesBusinessScope(Z.confirmScope, root)
              ? Z.confirmScope
              : "",
        });
      });
    case "business.disable":
      return L(() => B().disable(Z));
    case "notification.readiness":
      return B().notifications.readiness(Z.botId);
    case "notification.preview":
      return B().notifications.preview(Z);
    case "notification.confirm":
      return B().notifications.confirm(Z, N);
    case "notification.status":
      return B().notifications.status(Z);
    case "notification.history":
      return B().notifications.history(Z.botId);
    case "qq.notification.preview": {
      let K = Y.record(U2("qq", Z.botId));
      if (!K?.ownerId || !MZ(Z.text)) throw Y0("notification-invalid");
      for (let [j, C] of Q) if (C.expiresAt <= Date.now()) Q.delete(j);
      if (Q.size >= 128) throw Y0("approval-capacity");
      let M = randomUUID(),
        F = randomUUID();
      return (
        Q.set(F, {
          operationId: M,
          botId: Z.botId,
          text: Z.text,
          expiresAt: Date.now() + 120000,
          owner: K.ownerId,
          workspace: K.workspace,
        }),
        {
          status: "PREVIEW",
          operationId: M,
          approvalId: F,
          text: Z.text,
          expiresAt: Date.now() + 120000,
        }
      );
    }
    case "qq.notification.confirm": {
      let K = Q.get(Z.approvalId),
        M = K && D(K.botId);
      if (
        !K ||
        Z.confirm !== !0 ||
        Z.operationId !== K.operationId ||
        Date.now() >= K.expiresAt ||
        !M
      )
        throw Y0("notification-confirmation-required");
      let F = Y.record(U2("qq", K.botId));
      if (F?.ownerId !== K.owner || F?.workspace !== K.workspace)
        throw (Q.delete(Z.approvalId), Y0("account-or-workspace-changed"));
      if (!M.gateway.snapshot().connected) throw Y0("qq-not-connected");
      return (
        Q.delete(Z.approvalId),
        M.delivery.send(
          { operationId: K.operationId, text: K.text, targetId: K.owner },
          N,
        )
      );
    }
    case "qq.notification.status": {
      let K = D(Z.botId);
      if (!K) throw Y0("qq-not-connected");
      return K.delivery.status(Z.operationId);
    }
    case "qq.notification.history": {
      let K = Y.record(U2("qq", Z.botId));
      if (!K) throw Y0("account-not-found");
      return new r$({
        store: Y,
        gateway: null,
        botId: Z.botId,
        ownerId: K.ownerId,
      }).history();
    }
    default:
      throw Y0("method-not-found");
  }
}
var g = ($) => Object.assign(Error($), { code: $ }),
  SZ = ($) => {
    if (typeof $ !== "string" || !$) return "";
    return `••••${($.replace(/@[a-z0-9.-]+$/iu, "") || $).slice(-4)}`;
  },
  c = ($, J) => `${$}-account:${J}`;
class f4 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Y;
  #H;
  #z;
  #L;
  #X;
  #U = new Map();
  #V = new Map();
  #O = new Map();
  #G = new Map();
  #K = new Map();
  #B = new Map();
  #W = new Map();
  #D = null;
  #E = null;
  #C = null;
  #j = null;
  #M = !1;
  #F = null;
  #A;
  #S;
  #P = null;
  #q = null;
  #R = null;
  #f = new AbortController();
  #T = null;
  #wsCheck = { path: null, at: 0, ok: !1 };
  #recentWsCheck = new Map();
  #I = Promise.resolve();
  #w;
  #y;
  constructor({
    store: $,
    harness: J,
    credentials: Z,
    defaultWorkspace: N,
    businessRoot: _,
    businessTaskRoot: X,
    registry: __rg = () => null,
    api: G = k3(),
    secure: U = u1,
    createQqBot: V,
    qqConnector: Q,
    encodeQr: L,
    credentialTimeoutMs: H = 8000,
  }) {
    if (!Number.isInteger(H) || H < 1)
      throw TypeError("Invalid credential timeout");
    this.__reg = typeof __rg === "function" ? __rg : () => null;
    if (
      ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#_ = N),
      (this.#S = new I2($)),
      !normalizeWorkspace(N))
    )
      throw TypeError("An absolute shared default workspace is required");
    ((this.#Z = H),
      (this.#Y = G),
      (this.#H = U),
      (this.#z = _),
      (this.#L = X),
      (this.#X = V),
      (this.#A = new M4({
        root: S9(CZ(_), "state-backups-v1"),
        store: $,
        secure: U,
      })),
      (this.#w = new a2({
        api: G,
        register: (z, D) => this.#h(() => this.#o(z, D)),
        localTokens: () =>
          [...this.#U.values()]
            .map((z) => z?.token)
            .filter((z) => typeof z === "string" && z),
        reuse: (request) => this.#rf(request),
        ...(L ? { encodeQr: L } : {}),
      })),
      (this.#y = new Z4({
        register: (z, D) => this.#h(() => this.#u(z, D)),
        ...(Q ? { loadConnector: Q } : {}),
        ...(L ? { encodeQr: L } : {}),
      })));
  }
  async initialize() {
    await this.#persistSharedWorkspace(
      await selectSharedWorkspace(this.#$, this.#_),
    );
    await pruneObsoleteRecentWorkspaces(this.#$, this.#_, existsSync).catch(
      () => {},
    );
    (this.#A.start(),
      this.#$.pruneSeen?.().catch(() => {}),
      this.#l(),
      this.__gq().catch(() => {}),
      this.selfCheck().catch(() => {}));
    let $ = () => {
      if (this.#T || this.#M) return;
      this.#T = this.reconcileReviews(this.#f.signal)
        .catch(() => {})
        .finally(() => {
          this.#T = null;
        });
    };
    $();
    let J = Date.now();
    return (
      (this.#R = setInterval(() => {
        let Z = Date.now(),
          N = Z - J > 75000;
        if (((J = Z), N && !this.#M)) {
          this.#K.clear();
          for (let { runtime: Y } of this.#U.values())
            Y.wake?.({ forceIfStale: !0 });
          for (let { gateway: Y } of this.#V.values())
            Y.wake?.({ forceIfStale: !0 });
          for (let [Y, _] of [...this.#G.entries()]) {
            (clearTimeout(_), this.#G.delete(Y));
            let sep = Y.indexOf(":"),
              X = sep === -1 ? Y : Y.slice(0, sep),
              G = sep === -1 ? "" : Y.slice(sep + 1),
              U = G ? this.#$.record(c(X, G)) : null;
            if (U && U.enabled !== !1) this.#x(X, G).catch(() => {});
          }
        }
        (this.selfCheck().catch(() => {}), $());
      }, 30000)),
      this.#R.unref?.(),
      this
    );
  }
  #l() {
    this.#g();
    for (let $ of Object.values(this.#$.records("weixin-account:")))
      try {
        if ($ && $.enabled !== !1 && typeof $.botId === "string" && $.botId)
          this.#x("weixin", $.botId).catch(() => {});
      } catch {}
    for (let $ of Object.values(this.#$.records("qq-account:")))
      try {
        if ($ && $.enabled !== !1 && typeof $.botId === "string" && $.botId)
          this.#x("qq", $.botId).catch(() => {});
      } catch {}
  }
  #g() {
    if (this.#D || this.#M) return Promise.resolve();
    if (this.#C) return this.#C;
    this.#E = "business-ipc-starting";
    let $ = (async () => {
      try {
        let J = await new K4({
          root: this.#z,
          store: this.#$,
          account: (Z) => this.#p(Z),
          accounts: () => this.#n(),
          secure: this.#H,
          reminderJournalRoot: this.#L,
          deliveryTaskRoot: this.#L,
        }).initialize();
        if (this.#M) {
          await J.close();
          return;
        }
        this.#D = J;
        try {
          let Z = this.#$.record("business:policy");
          if (Z?.botId) await J.accountChanged(Z.botId);
          if (this.#M) {
            ((this.#D = null), await J.close());
            return;
          }
        } catch (Z) {
          throw ((this.#D = null), await J.close().catch(() => {}), Z);
        }
        ((this.#E = null), J.start(), this.selfCheck().catch(() => {}));
      } catch {
        if (((this.#E = "business-ipc-unavailable"), !this.#M))
          ((this.#j = setTimeout(() => void this.#g(), 1e4)),
            this.#j.unref?.());
      }
    })().finally(() => {
      if (this.#C === $) this.#C = null;
    });
    return ((this.#C = $), $);
  }
  async #m($) {
    let J;
    try {
      J = (await u(() => this.#N.resolve($), { timeoutMs: this.#Z }))?.value;
    } catch (Z) {
      if (Z?.name === "TimeoutError") throw g("credential-timeout");
      throw Z;
    }
    if (typeof J !== "string" || !J) throw g("credential-unavailable");
    return J;
  }
  #h($) {
    if (this.#M) return Promise.reject(g("channels-closed"));
    let J = this.#I.then(() => {
      if (this.#M) throw g("channels-closed");
      return $();
    });
    return ((this.#I = J.catch(() => {})), J);
  }
  #x($, J) {
    let Z = `${$}:${J}`;
    if (this.#O.has(Z)) return this.#O.get(Z);
    let N = this.#i($, J).finally(() => {
      if (this.#O.get(Z) === N) this.#O.delete(Z);
    });
    return (this.#O.set(Z, N), N);
  }
  #k($, J) {
    let Z = `${$}:${J}`;
    if (this.#M || this.#G.has(Z)) return;
    let N = this.#K.get(Z) ?? 0;
    this.#K.set(Z, N + 1);
    let Y = Math.round(
        Math.min(1e4 * 2 ** Math.min(N, 4), 120000) *
          (0.8 + Math.random() * 0.4),
      ),
      _ = setTimeout(() => {
        this.#G.delete(Z);
        try {
          let X = this.#$.record(c($, J));
          if (!this.#M && X && X.enabled !== !1)
            this.#x($, J).catch((G) => {
              (this.#B.set(J, G?.code ?? "channel-start-failed"),
                this.#k($, J));
            });
        } catch (X) {
          recordRuntimeFault("channel-manager:start", X);
          (this.#B.set(J, X?.code ?? "channel-start-failed"), this.#k($, J));
        }
      }, Y);
    (_.unref?.(), this.#G.set(Z, _));
  }
  async #i($, J) {
    if (this.#M) return;
    let Z = this.#$.record(c($, J));
    if (!Z) return;
    if (!Z.workspace || !isAbsolute(Z.workspace)) {
      (this.#B.set(J, "workspace-missing"), this.#k($, J));
      return;
    }
    if ($ === "weixin") {
      if (this.#U.has(J)) return;
      if (this.#$.record("weixin-auth-stale:" + J)?.expired) {
        this.#B.set(J, "weixin-stale-token");
        return;
      }
      try {
        let N = await this.#m(Z.tokenRef);
        if ((n0(Z.baseUrl), this.#M)) return;
        let Y = new $4({
          account: Z,
          token: N,
          api: this.#Y,
          store: this.#$,
          harness: this.#J,
          workspace: () => this.#$.record(c("weixin", J))?.workspace,
          switchWorkspace: (_, options) =>
            this.#h(() => this.#c("weixin", J, _, options)),
          model: () => this.#$.record(c("weixin", J))?.model,
          preset: () => this.#$.record(c("weixin", J))?.agentPreset ?? null,
          promptPrefix: () =>
            this.#$.record(c("weixin", J))?.promptPrefix ?? "",
          hiddenSession: () =>
            Boolean(this.#$.record(c("weixin", J))?.hiddenSession),
          longReplyAsFile: () =>
            Boolean(this.#$.record(c("weixin", J))?.longReplyAsFile),
          policy: () => {
            const account = this.#$.record(c("weixin", J));
            return {
              ownerId:
                account?.enabled !== false && account?.tokenRef === Z.tokenRef
                  ? account?.ownerUserId
                  : null,
            };
          },
          captureTarget: (_) => {
            let X = this.#$.record(c("weixin", J));
            return X?.tokenRef === Z.tokenRef && X.ownerUserId === Z.ownerUserId
              ? this.#S.captureWeixin(J, X, _)
              : void 0;
          },
        });
        (this.#U.set(J, { runtime: Y, token: N }),
          this.#B.delete(J),
          this.#K.delete(`${$}:${J}`),
          Y.start());
      } catch (N) {
        recordRuntimeFault("channel-manager:weixin-start", N);
        this.#B.set(J, N?.code ?? "weixin-start-failed");
        if (!["credential-unavailable", "weixin-stale-token"].includes(N?.code))
          this.#k($, J);
      }
      return;
    }
    if ($ !== "qq" || this.#V.has(J)) return;
    if (!Z.ownerId) {
      (this.#B.set(J, "qq-owner-missing"), this.#k($, J));
      return;
    }
    try {
      let N = await this.#m(Z.secretRef);
      if (this.#M) return;
      let Y,
        _ = { lastInbound: null, inboundStatus: null },
        X = new N4({
          ...(this.#X ? { createBot: this.#X } : {}),
          onState: (U) => {
            if (U.connected) this.#B.delete(J);
            else if (U.error) this.#B.set(J, U.error);
            if (U.messageError) _.inboundStatus = U.messageError;
          },
          onMessage: async (U, V) => {
            let Q = Y4(J, U);
            if (Q) await this.#S.captureQq(J, Z, Q);
            let L = await Y.accept(U, V);
            if (!["not-authorized", "invalid-message"].includes(L.reason))
              ((_.lastInbound = Date.now()),
                (_.inboundStatus =
                  L.status === "failed" ? L.reason : L.status));
          },
        });
      Y = y3({
        botId: J,
        gateway: X,
        store: this.#$,
        harness: this.#J,
        workspace: () => this.#$.record(c("qq", J))?.workspace,
        switchWorkspace: (U, options) =>
          this.#h(() => this.#c("qq", J, U, options)),
        model: () => this.#$.record(c("qq", J))?.model,
        preset: () => this.#$.record(c("qq", J))?.agentPreset ?? null,
        promptPrefix: () => this.#$.record(c("qq", J))?.promptPrefix ?? "",
        hiddenSession: () => Boolean(this.#$.record(c("qq", J))?.hiddenSession),
        longReplyAsFile: () =>
          Boolean(this.#$.record(c("qq", J))?.longReplyAsFile),
        policy: () => {
          const account = this.#$.record(c("qq", J));
          return {
            ownerId:
              account?.enabled !== false && account?.secretRef === Z.secretRef
                ? account?.ownerId
                : null,
          };
        },
        typing: (U) =>
          U.scope === "direct" ? X.sendTyping(U.replyTarget) : void 0,
        sendFile: (U, V) => X.sendMediaFile(U.replyTarget, V),
      });
      let G = new r$({
        store: this.#$,
        gateway: X,
        botId: J,
        ownerId: Z.ownerId,
      });
      (await G.recover(),
        this.#V.set(J, { gateway: X, delivery: G, state: _, chat: Y }),
        this.#B.delete(J),
        this.#K.delete(`${$}:${J}`),
        X.start({ appId: Z.appId, appSecret: N, accountId: J }).catch((U) =>
          this.#B.set(J, U?.code ?? "qq-connect-failed"),
        ));
    } catch (N) {
      recordRuntimeFault("channel-manager:qq-start", N);
      (this.#B.set(J, N?.code ?? "qq-start-failed"), this.#k($, J));
    }
  }
  async #b($, J) {
    let Z = `${$}:${J}`;
    if (
      (clearTimeout(this.#G.get(Z)),
      this.#G.delete(Z),
      this.#K.delete(Z),
      await this.#O.get(`${$}:${J}`)?.catch(() => {}),
      clearTimeout(this.#G.get(Z)),
      this.#G.delete(Z),
      $ === "weixin")
    )
      (await this.#U.get(J)?.runtime.stop(), this.#U.delete(J));
    if ($ === "qq") (await this.#V.get(J)?.gateway.close(), this.#V.delete(J));
  }
  #p($) {
    return R4({ store: this.#$, wxMap: this.#U, api: this.#Y }, $);
  }
  #n() {
    return O9({
      store: this.#$,
      wxMap: this.#U,
      qqMap: this.#V,
      targets: this.#S,
      api: this.#Y,
    });
  }
  reminderOriginAllowed($) {
    if (
      !$ ||
      $.scope !== "direct" ||
      !["weixin", "qq"].includes($.channel) ||
      typeof $.botId !== "string" ||
      typeof $.senderId !== "string"
    )
      return !1;
    let J = this.#$.record(c($.channel, $.botId));
    return Boolean(
      J &&
      ($.channel === "weixin" ? J.enabled !== !1 : J.enabled === !0) &&
      ($.channel === "weixin" ? J.ownerUserId : J.ownerId) === $.senderId,
    );
  }
  async __gq() {
    let __P = this.__reg ? this.__reg() : null,
      hiddenSessionIds = new Set(
        Object.keys(this.#$.records("hidden-session:")).map((k) =>
          k.slice("hidden-session:".length),
        ),
      ),
      allowedSessionIds = new Set();
    for (let ch of ["weixin", "qq"]) {
      for (let acc of Object.values(this.#$.records(`${ch}-account:`))) {
        if (!acc || typeof acc.botId !== "string" || !acc.botId) continue;
        let owner = ch === "weixin" ? acc.ownerUserId : acc.ownerId;
        if (typeof owner !== "string" || !owner) continue;
        let b = this.#$.binding(
          Q0({
            channel: ch,
            botId: acc.botId,
            scope: "direct",
            conversationId: owner,
            senderId: owner,
          }),
        );
        if (typeof b?.sessionId !== "string" || !b.sessionId) continue;
        if (acc.hiddenSession === !0) hiddenSessionIds.add(b.sessionId);
        else if (!hiddenSessionIds.has(b.sessionId))
          allowedSessionIds.add(b.sessionId);
      }
    }
    let __res = await groupUnattachedSessions({
      harness: this.#J,
      registry: __P,
      samePath: m0,
      allowedSessionIds,
      excludeSessionIds: hiddenSessionIds,
      retrySchedule: () => {
        if (!this.__gqT) {
          this.__gqT = setTimeout(() => {
            this.__gqT = null;
            this.__gq().catch(() => {});
          }, 5e3);
          this.__gqT.unref?.();
        }
      },
    });
    if (!__res.ready) return 0;
    appendDebugLog(
      "group-debug.log",
      `GRP moved=${__res.moved} failed=${Boolean(__res.error)}`,
    );
    return __res.moved;
  }
  #rf({ target, accountId, ownerUserId }) {
    if (!target || !accountId || !ownerUserId) return null;
    const a = this.#$.record(c("weixin", target.botId));
    const live = this.#U.get(target.botId)?.runtime.snapshot();
    return a &&
      a.enabled !== false &&
      live?.connected &&
      !live.error &&
      a.tokenRef === target.tokenRef &&
      a.accountId === accountId &&
      a.ownerUserId === ownerUserId &&
      target.ownerUserId === ownerUserId
      ? a.botId
      : null;
  }
  #withReminders(fn) {
    const rem = this.#D?.reminders;
    return rem?.mutateAccounts ? rem.mutateAccounts(fn) : fn();
  }
  #o($, J) {
    return this.#withReminders(() =>
      F9(
        {
          store: this.#$,
          credentials: this.#N,
          defaultWorkspace: this.#_,
          stop: (Z, N) => this.#b(Z, N),
          start: (Z, N) => this.#x(Z, N),
          business: () => this.#D,
        },
        $,
        J,
      ),
    );
  }
  #u($, J) {
    return this.#withReminders(() =>
      E9(
        {
          store: this.#$,
          credentials: this.#N,
          defaultQqWorkspace: this.#_,
          stop: (Z, N) => this.#b(Z, N),
          start: (Z, N) => this.#x(Z, N),
        },
        $,
        J,
      ),
    );
  }
  async setEnabled({ channel: $, botId: J, enabled: Z }) {
    if (!["weixin", "qq"].includes($) || typeof Z !== "boolean")
      throw g("invalid-request");
    let N = this.#$.record(c($, J));
    if (!N) throw g("account-not-found");
    if (!Z) await this.#b($, J);
    try {
      await this.#$.put(c($, J), { ...N, enabled: Z });
    } catch (err) {
      if (!Z && N.enabled !== false) this.#x($, J);
      throw err;
    }
    if (Z) this.#x($, J);
    return this.status();
  }
  async reconnect({ channel: $, botId: J, force = false }) {
    if (!["weixin", "qq"].includes($)) throw g("invalid-request");
    let Z = this.#$.record(c($, J));
    if (!Z) throw g("account-not-found");
    if (Z.enabled === !1) throw g("channel-paused");
    if (
      force !== true &&
      this.status().bots.find((Y) => Y.channel === $ && Y.botId === J)
        ?.state === "connected"
    )
      return this.status();
    if (this.#$.hasActiveMessage($, J)) throw g("session-busy");
    if ((await this.#b($, J), this.#M)) throw g("channels-closed");
    if ($ === "weixin" && this.#$.record("weixin-auth-stale:" + J))
      await this.#$.remove("weixin-auth-stale:" + J);
    return (this.#x($, J), this.status());
  }
  async #persistSharedWorkspace(
    workspace,
    clearModelFor,
    { signal, expectedWorkspace } = {},
  ) {
    if (this.#M) throw g("channels-closed");
    const disabledPolicy = await this.#$.updateSharedWorkspace(() => {
      signal?.throwIfAborted();
      if (this.#M) throw g("channels-closed");
      if (
        expectedWorkspace !== void 0 &&
        !l(storedSharedWorkspace(this.#$, this.#_), expectedWorkspace)
      ) {
        throw g("workspace-changed-needs-adoption");
      }
      if (
        clearModelFor !== undefined ||
        expectedWorkspace !== undefined ||
        !l(storedSharedWorkspace(this.#$, this.#_), workspace)
      ) {
        for (const platform of ["weixin", "qq"]) {
          for (const account of Object.values(
            this.#$.records(platform + "-account:"),
          )) {
            if (
              !l(account.workspace, workspace) &&
              this.#$.hasActiveMessage?.(platform, account.botId)
            )
              throw g("workspace-active-task");
          }
        }
      }
      return sharedWorkspaceUpdate(
        this.#$,
        workspace,
        (channel, account) => {
          const owner =
            channel === "weixin" ? account.ownerUserId : account.ownerId;
          return typeof owner === "string" &&
            owner &&
            typeof account.botId === "string" &&
            account.botId
            ? Q0({
                channel,
                botId: account.botId,
                scope: "direct",
                conversationId: owner,
                senderId: owner,
              })
            : null;
        },
        clearModelFor,
      );
    });
    if (disabledPolicy?.botId)
      await this.#D?.accountChanged(disabledPolicy.botId).catch(() => {});
    this.#wsCheck = { path: workspace, at: Date.now(), ok: !0 };
  }
  async #c(channel, botId, workspace, options = {}) {
    const next = normalizeWorkspace(workspace);
    if (!["weixin", "qq"].includes(channel) || !next)
      throw g("workspace-invalid");
    options.signal?.throwIfAborted();
    if (!this.#$.record(c(channel, botId))) throw g("account-not-found");
    if (l(next, this.#_)) await AZ(next, { recursive: !0 }).catch(() => {});
    if (!(await T4(next).catch(() => null))?.isDirectory())
      throw g("workspace-not-directory");
    await this.#persistSharedWorkspace(next, c(channel, botId), options);
  }
  async setWorkspace({ channel, botId, workspace }) {
    await this.#c(channel, botId, workspace);
    return this.status();
  }
  async setDefaultWorkspace({ channel, workspace }) {
    const next = normalizeWorkspace(workspace);
    if ((channel !== void 0 && !["weixin", "qq"].includes(channel)) || !next)
      throw g("workspace-invalid");
    if (this.#M) throw g("channels-closed");
    await AZ(next, { recursive: !0 }).catch(() => {});
    if (!(await T4(next).catch(() => null))?.isDirectory())
      throw g("workspace-not-directory");
    await this.#persistSharedWorkspace(next);
    return this.status();
  }
  async setPromptPrefix({ channel: $, botId: J, promptPrefix: Z }) {
    if (
      !["weixin", "qq"].includes($) ||
      typeof Z !== "string" ||
      Z.length > 1000 ||
      !Z.isWellFormed() ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(Z)
    )
      throw g("invalid-request");
    let N = this.#$.record(c($, J));
    if (!N) throw g("account-not-found");
    let Y = Z.trim(),
      _ = { ...N };
    if (Y) _.promptPrefix = Y;
    else delete _.promptPrefix;
    return (await this.#$.put(c($, J), _), this.status());
  }
  async setHiddenSession({ channel: $, botId: J, hiddenSession: Z }) {
    if (!["weixin", "qq"].includes($) || typeof Z !== "boolean")
      throw g("invalid-request");
    let N = this.#$.record(c($, J));
    if (!N) throw g("account-not-found");
    let _ = { ...N };
    if (Z) _.hiddenSession = !0;
    else delete _.hiddenSession;
    return (await this.#$.put(c($, J), _), this.status());
  }
  async setLongReplyAsFile({ channel: $, botId: J, longReplyAsFile: Z }) {
    if (!["weixin", "qq"].includes($) || typeof Z !== "boolean")
      throw g("invalid-request");
    let N = this.#$.record(c($, J));
    if (!N) throw g("account-not-found");
    let _ = { ...N };
    if (Z) _.longReplyAsFile = !0;
    else delete _.longReplyAsFile;
    return (await this.#$.put(c($, J), _), this.status());
  }
  async setGlobalMute({ muted: $ }) {
    if (typeof $ !== "boolean") throw g("invalid-request");
    return (
      await this.#$.put("global-notification-mute", {
        muted: $,
        updatedAt: Date.now(),
      }),
      this.status()
    );
  }
  async newConversation({ channel: $, botId: J }) {
    await this.#d($, J, (Z) => this.#$.removeBinding(Z));
    if (["weixin", "qq"].includes($) && J) {
      let k = c($, J),
        acc = this.#$.record(k);
      if (
        acc &&
        (acc.modelPending ||
          acc.confirmedSessionModel ||
          acc.lastSessionModelFailure)
      )
        await this.#$.put(k, {
          ...acc,
          modelPending: false,
          confirmedSessionModel: null,
          lastSessionModelFailure: null,
        });
    }
    return this.status();
  }
  async #d($, J, Z) {
    let { owner: N } = P$(this.#$, $, J),
      Y = {
        channel: $,
        botId: J,
        scope: "direct",
        conversationId: N,
        senderId: N,
      },
      _ = `${$}:${J}`;
    (clearTimeout(this.#G.get(_)),
      this.#G.delete(_),
      await this.#O.get(_)?.catch(() => {}));
    let X = $ === "weixin" ? this.#U.get(J)?.runtime : this.#V.get(J)?.chat;
    try {
      return X ? await X.transitionBinding(Y, Z) : await Z(Q0(Y));
    } finally {
      let G = this.#$.record(c($, J));
      if (!X && G && G.enabled !== !1) this.#k($, J);
    }
  }
  listSessions({ channel: $, botId: J }, Z) {
    return _9({ store: this.#$, harness: this.#J, channel: $, botId: J }, Z);
  }
  currentSession({ channel: $, botId: J }, Z) {
    return X9({ store: this.#$, harness: this.#J, channel: $, botId: J }, Z);
  }
  manualSessionMarks() {
    return j4(this.#$);
  }
  rememberSessionMark($, J) {
    return G9({ store: this.#$, harness: this.#J, ...$ }, J);
  }
  async bindSession($, J) {
    await U9(
      {
        store: this.#$,
        harness: this.#J,
        transitionOwner: (Z, N, Y) => this.#d(Z, N, Y),
        ...$,
      },
      J,
    );
    if (["weixin", "qq"].includes($?.channel) && $.botId) {
      let k = c($.channel, $.botId),
        acc = this.#$.record(k);
      if (acc) {
        let dropConf = Boolean(
            acc.confirmedSessionModel &&
            acc.confirmedSessionModel.sessionId !== $.sessionId,
          ),
          dropFail = Boolean(
            acc.lastSessionModelFailure &&
            acc.lastSessionModelFailure.sessionId !== $.sessionId,
          );
        if (dropConf || dropFail || acc.modelPending)
          await this.#$.put(k, {
            ...acc,
            modelPending: false,
            ...(dropConf ? { confirmedSessionModel: null } : {}),
            ...(dropFail ? { lastSessionModelFailure: null } : {}),
          });
      }
    }
    return this.status();
  }
  async setAlias({ channel: $, botId: J, alias: Z }) {
    if (
      !["weixin", "qq"].includes($) ||
      typeof Z !== "string" ||
      Z.length > 120 ||
      /[\x00-\x1f]/u.test(Z)
    )
      throw g("alias-invalid");
    let N = this.#$.record(c($, J));
    if (!N) throw g("account-not-found");
    return (
      await this.#$.put(c($, J), { ...N, alias: Z.trim() }),
      this.status()
    );
  }
  async removeBot({ channel: $, botId: J, confirm: Z }) {
    let N = ["weixin", "qq"].includes($) ? this.#$.record(c($, J)) : null;
    if (Z !== !0 || !N) throw g("account-removal-invalid");
    await this.#b($, J);
    let Y = Object.keys(this.#$.records(`delivery-target:${$}:${J}:`)),
      tsKeys = Object.entries(this.#$.records("task-status:"))
        .filter(([, v]) => v?.channel === $ && v?.botId === J)
        .map(([k]) => k),
      _ = [
        ...Object.keys(this.#$.records(`${$}-encounter:${J}:`)),
        ...Object.keys(this.#$.records(`contact-note:${$}:${J}:`)),
        ...Object.keys(this.#$.records(`desktop-notify-delivery:${$}:${J}:`)),
        `notification-route:${$}:${J}`,
        `ping-receipt:${$}:${J}`,
        ...tsKeys,
        ...($ === "weixin"
          ? [
              `weixin-cursor:${J}`,
              `weixin-auth-stale:${J}`,
              `weixin-context:${J}`,
              ...Object.keys(this.#$.records(`weixin-target-context:${J}:`)),
            ]
          : []),
      ];
    try {
      if ($ === "weixin") await this.#D?.removeAccount(J);
      await this.#withReminders(() =>
        accountUpdates(this.#$, $, [[N, null]], [], [c($, J), ...Y, ..._]),
      );
    } catch (err) {
      if (N.enabled !== false) this.#x($, J);
      throw err;
    }
    return (
      await G2(this.#$, this.#N, [$ === "weixin" ? N.tokenRef : N.secretRef]),
      this.#B.delete(J),
      this.#K.delete(`${$}:${J}`),
      $ === "qq" &&
        (() => {
          for (let [gk, gv] of this.#W) if (gv?.botId === J) this.#W.delete(gk);
        })(),
      this.status()
    );
  }
  async setModel({ channel: $, botId: J, model: Z }, N) {
    if (!["weixin", "qq"].includes($)) throw g("invalid-request");
    let Y = this.#$.record(c($, J));
    if (!Y) throw g("account-not-found");
    let upd = {
      ...Y,
      model: Z,
      ...(!Z
        ? { confirmedSessionModel: null, lastSessionModelFailure: null }
        : {}),
    };
    await M9(this.#J, Z);
    upd.modelPending = false;
    if (Z && typeof this.#J.selectSessionModel === "function") {
      let _ = $ === "weixin" ? Y.ownerUserId : Y.ownerId,
        X = _
          ? this.#$.binding(
              Q0({
                channel: $,
                botId: J,
                scope: "direct",
                conversationId: _,
                senderId: _,
              }),
            )
          : null;
      if (
        X?.sessionId &&
        !g0(X, Y.workspace) &&
        this.#$.hasActiveMessage($, J)
      ) {
        upd.modelPending = true;
        upd.lastSessionModelFailure = null;
      }
      if (
        X?.sessionId &&
        !g0(X, Y.workspace) &&
        !this.#$.hasActiveMessage($, J)
      ) {
        try {
          let sr = await u(
            (G) => this.#J.selectSessionModel(X.sessionId, Z, { signal: G }),
            { signal: N, timeoutMs: 8000 },
          );
          if (
            sr?.selected?.provider === Z.provider &&
            sr?.selected?.model === Z.model &&
            (Z.reasoningEffort === void 0 ||
              sr.selected.reasoningEffort === Z.reasoningEffort)
          ) {
            upd.confirmedSessionModel = {
              sessionId: X.sessionId,
              ...Z,
              confirmedAt: Date.now(),
            };
            upd.lastSessionModelFailure = null;
          } else {
            upd.confirmedSessionModel = null;
            upd.lastSessionModelFailure = {
              sessionId: X.sessionId,
              ...Z,
              failedAt: Date.now(),
            };
          }
        } catch {
          upd.confirmedSessionModel = null;
          upd.lastSessionModelFailure = {
            sessionId: X.sessionId,
            ...Z,
            failedAt: Date.now(),
          };
        }
      }
    }
    await this.#$.put(c($, J), upd);
    return this.status();
  }
  async setPreset({ channel: $, botId: J, agentPreset: Z }, N) {
    if (!["weixin", "qq"].includes($)) throw g("invalid-request");
    let Y = this.#$.record(c($, J));
    if (!Y) throw g("account-not-found");
    return (
      await C9(this.#J, Z, N),
      await this.#$.put(c($, J), { ...Y, agentPreset: Z }),
      this.status()
    );
  }
  selfCheck({ signal: $ } = {}) {
    if (this.#q) return this.#q;
    let J = $ ? AbortSignal.any([$, this.#f.signal]) : this.#f.signal,
      Z = this.#r(J).finally(() => {
        if (this.#q === Z) this.#q = null;
      });
    return ((this.#q = Z), Z);
  }
  async #r($) {
    return (
      (this.#P = await Q9(
        {
          store: this.#$,
          harness: this.#J,
          businessError: this.#E,
          backupError: this.#A.status().error,
          bots: this.status().bots,
        },
        $,
      )),
      this.#P
    );
  }
  reviewList() {
    return Y1(this.#$, this.status().bots);
  }
  reconcileReviews($) {
    return L9(this.#$, this.#J, this.status().bots, $);
  }
  diagnostic({ channel: $, botId: J }, Z) {
    return buildBotDiagnostic(
      {
        bots: this.status().bots,
        harness: this.#J,
        businessPolicy: this.#D?.automaticStatus(),
        channel: $,
        botId: J,
      },
      Z,
    );
  }
  diagnosticReport() {
    return z9({
      store: this.#$,
      status: this.status(),
      businessDiagnostics: this.#D?.diagnostics(),
    });
  }
  async testNotification({ channel: $, botId: J, confirm: Z }, N) {
    if (Z !== !0 || !["weixin", "qq"].includes($))
      throw g("confirmation-required");
    let Y = this.#$.record(c($, J));
    if (!Y) throw g("account-not-found");
    if (Y.enabled === !1) throw g("channel-paused");
    let _ = Y.alias || ($ === "weixin" ? "微信机器人" : "QQ 机器人"),
      X = new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).format(new Date()),
      G = `[DSH 测试通知] ${_} 通道可发送（${X}）`,
      notificationBound =
        this.#D?.notificationSettings($, J)?.bound ??
        this.desktopNotifyTargets().find(
          (t) => t.channel === $ && t.botId === J,
        )?.route.bound;
    if ($ === "weixin") {
      let Q = this.#p(J);
      if (!Q?.ready) throw g("owner-conversation-not-ready");
      return (
        await u((sig) => Q.send(G, sig ?? N), { signal: N, timeoutMs: 15000 }),
        { sent: !0, at: Date.now(), notificationBound }
      );
    }
    let U = this.#V.get(J);
    if (!Y.ownerId) throw g("qq-owner-missing");
    if (!U?.gateway.snapshot().connected) throw g("qq-not-connected");
    let V = await u(
      () => U.gateway.sendText({ scope: "c2c", targetId: Y.ownerId }, G),
      { signal: N, timeoutMs: 15000 },
    );
    if (!z0(V?.id)) throw g("qq-delivery-unknown");
    return { sent: !0, at: Date.now(), notificationBound };
  }
  desktopNotifyTarget(channel, botId) {
    return this.desktopNotifyTargets().find(
      (a) => a.channel === channel && a.botId === botId && a.ownerUserId && a.workspace && !a.parentBotId,
    ) ?? null;
  }
  desktopNotifyTargets() {
    if (this.#$.record("global-notification-mute")?.muted === !0) return [];
    return this.#n()
      .filter((a) => {
        if (a.parentBotId) return !1;
        let acc = this.#$.record(c(a.channel, a.botId));
        return Boolean(acc && acc.enabled !== !1);
      })
      .map((a) => {
        let r = this.#D?.notificationSettings(a.channel, a.botId);
        if (!r) {
          let rec = this.#$.record(G4(a.channel, a.botId));
          r = {
            ...u3(),
            ...rec,
            events: { ...V4(), ...rec?.events },
            bound: Boolean(
              a.ownerUserId && a.workspace && (!rec || rec.binding === X$(a)),
            ),
          };
        }
        return { ...a, route: r, store: this.#$ };
      });
  }
  status() {
    let $ = [];
    for (let V of ["weixin", "qq"])
      for (let Q of Object.values(this.#$.records(`${V}-account:`))) {
        let L =
            V === "weixin"
              ? this.#U.get(Q.botId)?.runtime.snapshot()
              : this.#V.get(Q.botId)?.gateway.snapshot(),
          H = V === "qq" ? this.#V.get(Q.botId)?.state : null,
          z = V === "weixin" ? Q.ownerUserId : Q.ownerId,
          D = z
            ? this.#$.binding(
                Q0({
                  channel: V,
                  botId: Q.botId,
                  scope: "direct",
                  conversationId: z,
                  senderId: z,
                }),
              )
            : null,
          W = g0(D, Q.workspace, Boolean(storedSharedWorkspace(this.#$, null))),
          sid = D && !W && typeof D.sessionId === "string" ? D.sessionId : null,
          tk = z
            ? Q0({
                channel: V,
                botId: Q.botId,
                scope: "direct",
                conversationId: z,
                senderId: z,
              })
            : null,
          ts = tk ? this.#$.record(`task-status:${tk}`) : null;
        $.push({
          channel: V,
          botId: Q.botId,
          alias: Q.alias || (V === "weixin" ? "微信机器人" : "QQ 机器人"),
          accountMasked: SZ(V === "weixin" ? Q.accountId : Q.appId),
          workspace: D && !W ? D.workspace : (Q.workspace ?? ""),
          configuredWorkspace: Q.workspace ?? "",
          currentSessionId: sid,
          currentSessionTitle:
            typeof ts?.sessionTitle === "string" &&
            ts.sessionTitle.trim() &&
            typeof ts.sessionId === "string" &&
            ts.sessionId === sid
              ? ts.sessionTitle.trim().slice(0, 60)
              : null,
          model: Q.model ?? null,
          modelPending: Boolean(sid && Q.modelPending),
          lastConnectedAt: L?.lastConnectedAt ?? L?.lastPollAt ?? null,
          lastResumedAt: L?.lastResumedAt ?? null,
          reconnectFailures: L?.failures ?? 0,
          confirmedSessionModel: Q.confirmedSessionModel ?? null,
          lastSessionModelFailure: Q.lastSessionModelFailure ?? null,
          lastPing: readPingReceipt(this.#$, V, Q.botId),
          taskStatus: (() => {
            if (!ts || typeof ts !== "object") return null;
            let active = this.#$.hasActiveMessage(V, Q.botId);
            return {
              state:
                active &&
                !["waiting-approval", "waiting-question"].includes(ts.state)
                  ? "running"
                  : (ts.state ?? "idle"),
              updatedAt: Number.isFinite(ts.updatedAt) ? ts.updatedAt : null,
              finishedAt: Number.isFinite(ts.finishedAt) ? ts.finishedAt : null,
              promptSnippet:
                typeof ts.promptSnippet === "string" ? ts.promptSnippet : null,
              reason: typeof ts.reason === "string" ? ts.reason : null,
              artifacts: Array.isArray(ts.artifacts)
                ? ts.artifacts.slice(0, 5)
                : [],
              sessionTurns:
                typeof ts.sessionId === "string" &&
                ts.sessionId &&
                ts.sessionId === sid &&
                Number.isInteger(ts.sessionTurns) &&
                ts.sessionTurns > 0
                  ? ts.sessionTurns
                  : 0,
            };
          })(),
          agentPreset: Q.agentPreset ?? null,
          promptPrefix: Q.promptPrefix ?? "",
          hiddenSession: Boolean(Q.hiddenSession),
          longReplyAsFile: Boolean(Q.longReplyAsFile),
          ownerBound: Boolean(z),
          notifications: this.#D?.notificationSettings(V, Q.botId),
          enabled: Q.enabled !== !1,
          state: L?.state ?? (Q.enabled === !1 ? "disabled" : "failed"),
          error: L?.error ?? this.#B.get(Q.botId) ?? null,
          lastConnectionAt: L?.lastConnectedAt ?? L?.lastPollAt ?? null,
          lastInbound:
            H?.lastInbound ?? L?.lastInboundAt ?? L?.lastMessageAt ?? null,
          inboundStatus: H?.inboundStatus ?? L?.messageError ?? null,
          needsAdoption: W,
          ...(V === "weixin"
            ? { business: this.#D?.view(Q.botId) ?? null }
            : {}),
        });
      }
    let J =
        this.#$.countSeenStatuses(["interrupted", "delivery-unknown"]) +
        this.#$.countUncertainDeliveries(),
      Z = this.#D?.reminders?.activeCount?.() ?? 0,
      N = (V) => {
        if (typeof V !== "string" || !isAbsolute(V)) return !1;
        let now = Date.now(),
          cached = this.#recentWsCheck.get(V);
        if (cached && now - cached.at < 5000) return cached.ok;
        let ok = existsSync(V);
        if (this.#recentWsCheck.size >= 32) this.#recentWsCheck.clear();
        this.#recentWsCheck.set(V, { at: now, ok });
        return ok;
      },
      Y = storedSharedWorkspace(this.#$, this.#_),
      _ = { weixin: Y, qq: Y },
      recWs = this.#$.record("settings:recent-workspaces")?.items,
      X = Array.isArray(recWs) ? recWs.filter(N).slice(0, 6) : [],
      G = this.#D?.automaticStatus(),
      U = G
        ? {
            enabled: G.enabled === !0,
            scopeBound: G.scopeBound === !0,
            configured: Boolean(this.#$.record("business:policy")),
          }
        : null;
    return {
      apiVersion: h$,
      pluginVersion: a0,
      capabilities: {
        health: !0,
        reviews: !0,
        backups: !0,
        shortcuts: !0,
        targets: !0,
        targetRename: !0,
        statusDetails: !0,
        diagnosticExport: !0,
        manualSessionMarks: !0,
        reminders: !!this.#D?.reminders,
      },
      bots: $,
      sharedWorkspace: Y,
      defaultSharedWorkspace: this.#_,
      sharedWorkspaceAvailable:
        this.#wsCheck.path === Y && Date.now() - this.#wsCheck.at < 5000
          ? this.#wsCheck.ok
          : ((this.#wsCheck = {
              path: Y,
              at: Date.now(),
              ok: workspaceDirectoryExists(Y),
            }),
            this.#wsCheck.ok),
      defaultWorkspaces: _,
      recentWorkspaces: X,
      businessStatus: U,
      businessError: this.#E,
      backupError: this.#A.status().error,
      health: this.#P,
      interruptedMessages: J,
      activeReminders: Z,
      globalMute: Boolean(this.#$.record("global-notification-mute")?.muted),
      weixinScan: this.#w.snapshot(),
      qqScan: this.#y.snapshot(),
    };
  }
  call($, J = {}, Z) {
    return A9(
      {
        store: this.#$,
        harness: this.#J,
        backups: this.#A,
        targets: this.#S,
        wxScan: this.#w,
        qqScan: this.#y,
        qqGrants: this.#W,
        edit: (N) => this.#h(N),
        business: () => this.#D,
        businessError: () => this.#E,
        qqInstance: (N) => this.#V.get(N),
        registerQq: (N, Y) => this.#u(N, Y),
        status: () => this.status(),
        selfCheck: (N) => this.selfCheck(N),
        diagnosticReport: () => this.diagnosticReport(),
        reconcileReviews: (N) => this.reconcileReviews(N),
        reviewList: () => this.reviewList(),
        setEnabled: (N) => this.setEnabled(N),
        reconnect: (N) => this.reconnect(N),
        setWorkspace: (N) => this.setWorkspace(N),
        setDefaultWorkspace: (N) => this.setDefaultWorkspace(N),
        setPromptPrefix: (N) => this.setPromptPrefix(N),
        setHiddenSession: (N) => this.setHiddenSession(N),
        setLongReplyAsFile: (N) => this.setLongReplyAsFile(N),
        setGlobalMute: (N) => this.setGlobalMute(N),
        setAlias: (N) => this.setAlias(N),
        removeBot: (N) => this.removeBot(N),
        setModel: (N, Y) => this.setModel(N, Y),
        setPreset: (N, Y) => this.setPreset(N, Y),
        diagnostic: (N, Y) => this.diagnostic(N, Y),
        testNotification: (N, Y) => this.testNotification(N, Y),
        listSessions: (N, Y) => this.listSessions(N, Y),
        currentSession: (N, Y) => this.currentSession(N, Y),
        manualSessionMarks: () => this.manualSessionMarks(),
        rememberSessionMark: (N, Y) => this.rememberSessionMark(N, Y),
        bindSession: (N, Y) => this.bindSession(N, Y),
        newConversation: (N) => this.newConversation(N),
      },
      $,
      J,
      Z,
    );
  }
  close() {
    if (this.#F) return this.#F;
    ((this.#M = !0),
      clearTimeout(this.#j),
      clearTimeout(this.__gqT),
      (this.__gqT = null),
      clearInterval(this.#R),
      (this.#R = null),
      this.#f.abort());
    for (let $ of this.#G.values()) clearTimeout($);
    this.#K.clear();
    this.#B.clear();
    this.#W.clear();
    let $ = (J, Z = 8000) => {
      let N = null;
      return Promise.race([
        J,
        new Promise((Y) => {
          ((N = setTimeout(() => Y(), Z)), N.unref?.());
        }),
      ]).finally(() => {
        if (N) clearTimeout(N);
      });
    };
    return (
      this.#G.clear(),
      (this.#F = (async () => {
        (await $(Promise.allSettled([this.#w.close(), this.#y.close()])),
          await $(
            Promise.resolve(this.#q).catch(() => {}),
            5000,
          ),
          await $(
            Promise.resolve(this.#T).catch(() => {}),
            5000,
          ),
          await $(Promise.resolve(this.#A.close())),
          await $(Promise.resolve(this.#I), 5000),
          await $(Promise.resolve(this.#C), 5000),
          await $(Promise.resolve(this.#D?.close())),
          await $(Promise.allSettled([...this.#O.values()])),
          await $(
            Promise.allSettled([
              ...[...this.#U.keys()].map((J) => this.#b("weixin", J)),
              ...[...this.#V.keys()].map((J) => this.#b("qq", J)),
            ]),
          ),
          c1());
      })().catch(($) => {
        throw ((this.#F = null), $);
      })),
      this.#F
    );
  }
}
export { X2, f4, f4 as ChannelManager, F9 as saveWeixinAccount, q4 };
