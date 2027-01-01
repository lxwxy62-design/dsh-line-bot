/**
 * Delivery target registry, encounter notes & activity queries (I2)
 */
import { createHash, randomUUID } from "node:crypto";
import { isAbsolute as y2 } from "node:path";
import { DELIVERY_REASONS } from "../shared/delivery-reasons.mjs";
import { G4, restoredRoute } from "./notification-settings.mjs";
import {
  interruptedStatus,
  D$,
  L0,
  S,
  _0,
  f,
  v0,
  w,
  y,
} from "./storage-codec.mjs";
var S0 = ($) => Object.assign(Error($), { code: $ }),
  u0 = ($, J, Z) => `delivery-target:${$}:${J}:${Z}`,
  K$ = ($, J) => `weixin-target-context:${$}:${J}`,
  p$ = ($, J, Z) =>
    `${$}-encounter:${J}:${createHash("sha256").update(Z).digest("hex")}`,
  c0 = ($, J, Z) =>
    `contact-note:${$}:${J}:${createHash("sha256").update(Z).digest("hex")}`,
  q0 = ($) =>
    typeof $ === "string" &&
    $.length > 0 &&
    $.length <= 1024 &&
    $.trim() === $ &&
    $.isWellFormed() &&
    !/[\p{Cc}\p{Cf}]/u.test($),
  c$ = ($) =>
    typeof $ === "string" &&
    $.trim().length > 0 &&
    $.length <= 60 &&
    $.isWellFormed() &&
    !/[\p{Cc}\p{Cf}]/u.test($),
  C1 = ($) => {
    if (typeof $ !== "string" || !$.isWellFormed()) return null;
    let J = $.replace(/[\p{Cc}\p{Cf}]/gu, " ")
      .replace(/\s+/gu, " ")
      .trim();
    return c$(J) ? J : null;
  },
  j1 = ($, J) => ($ === "weixin" ? J?.tokenRef : J?.secretRef),
  u$ = ($, J) => ($ === "weixin" ? J?.ownerUserId : J?.ownerId),
  o6 = ($) => Boolean($ && q0($.userId) && q0($.credentialRef) && c$($.alias));
function F$($) {
  return (
    $ &&
    ["weixin", "qq"].includes($.channel) &&
    typeof $.botId === "string" &&
    /^[A-Za-z0-9_-]{1,128}$/u.test($.botId) &&
    typeof $.targetId === "string" &&
    /^t_[a-f0-9]{32}$/u.test($.targetId) &&
    q0($.userId) &&
    c$($.alias) &&
    typeof $.enabled === "boolean" &&
    Number.isSafeInteger($.revision) &&
    $.revision >= 1 &&
    $.revision < Number.MAX_SAFE_INTEGER &&
    q0($.credentialRef) &&
    q0($.owner) &&
    typeof $.workspace === "string" &&
    $.workspace.trim() &&
    $.workspace.length <= 4096
  );
}
class I2 {
  #$;
  constructor($) {
    this.#$ = $;
  }
  account($, J) {
    if (
      !["weixin", "qq"].includes($) ||
      typeof J !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/u.test(J)
    )
      throw S0("invalid-request");
    let Z = this.#$.record(`${$}-account:${J}`);
    if (!Z || !j1($, Z) || !u$($, Z) || !Z.workspace)
      throw S0("account-not-found");
    return Z;
  }
  records($, J) {
    return Object.values(this.#$.records(`delivery-target:${$}:${J}:`));
  }
  find($, J, Z) {
    return this.#$.record(u0($, J, Z));
  }
  valid($, J) {
    return (
      $?.credentialRef === j1($.channel, J) &&
      $.owner === u$($.channel, J) &&
      $.workspace === J?.workspace
    );
  }
  list($, J) {
    let Z = this.account($, J);
    return this.records($, J).map((N) => {
      let Y = this.valid(N, Z),
        _ = $ === "weixin" ? this.#$.record(K$(J, N.targetId)) : null;
      return {
        targetId: N.targetId,
        userId: N.userId,
        alias: N.alias,
        enabled: N.enabled === !0,
        revision: N.revision,
        valid: Y,
        contextReady:
          $ === "qq"
            ? null
            : Boolean(
                Y &&
                _?.userId === N.userId &&
                _?.credentialRef === N.credentialRef &&
                _?.token,
              ),
      };
    });
  }
  suggestions($, J) {
    let Z = this.account($, J),
      N = new Set(this.records($, J).map((_) => _.userId)),
      Y = this.#$.records(`contact-note:${$}:${J}:`);
    return Object.values(this.#$.records(`${$}-encounter:${J}:`))
      .filter(
        (_) =>
          _.credentialRef === j1($, Z) &&
          q0(_.userId) &&
          _.userId !== u$($, Z) &&
          !N.has(_.userId),
      )
      .sort((_, X) => X.seenAt - _.seenAt)
      .map((_) => {
        let X = Y[c0($, J, _.userId)],
          G =
            (X?.credentialRef === _.credentialRef && X.userId === _.userId
              ? C1(X.alias)
              : null) ?? C1(_.displayName);
        return { userId: _.userId, ...(G ? { displayName: G } : {}) };
      });
  }
  async create({ channel: $, botId: J, userId: Z, alias: N }) {
    let Y = this.account($, J);
    if (!q0(Z) || !c$(N)) throw S0("target-invalid");
    if (Z === u$($, Y)) throw S0("target-is-owner");
    let _ = this.records($, J);
    if (_.length >= 100) throw S0("target-capacity");
    if (_.some((L) => L.userId === Z)) throw S0("target-duplicate");
    let X = `t_${randomUUID().replaceAll("-", "")}`,
      G = {
        channel: $,
        botId: J,
        targetId: X,
        userId: Z,
        alias: N.trim(),
        enabled: !1,
        revision: 1,
        credentialRef: j1($, Y),
        owner: u$($, Y),
        workspace: Y.workspace,
      },
      U = p$($, J, Z),
      V = this.#$.record(U),
      Q = [[u0($, J, X), G]];
    if (V?.credentialRef === G.credentialRef && V?.userId === Z) {
      if (
        (Q.push([
          c0($, J, Z),
          { userId: Z, credentialRef: G.credentialRef, alias: G.alias },
        ]),
        $ === "weixin" && V.token)
      )
        Q.push([
          K$(J, X),
          { userId: Z, credentialRef: G.credentialRef, token: V.token },
        ]);
    }
    return (await this.#$.putMany(Q), this.list($, J));
  }
  async update({
    channel: $,
    botId: J,
    targetId: Z,
    revision: N,
    enabled: Y,
    confirm: _,
  }) {
    let X = this.account($, J),
      G = this.#$.record(u0($, J, Z));
    if (!F$(G) || G.revision !== N || typeof Y !== "boolean")
      throw S0("target-stale");
    if (Y && (_ !== !0 || !this.valid(G, X)))
      throw S0("target-confirmation-required");
    return (
      await this.#$.put(u0($, J, Z), {
        ...G,
        enabled: Y,
        revision: G.revision + 1,
      }),
      this.list($, J)
    );
  }
  async rename({
    channel: $,
    botId: J,
    targetId: Z,
    revision: N,
    expectedAlias: Y,
    alias: _,
  }) {
    let X = this.account($, J),
      G = this.#$.record(u0($, J, Z));
    if (!F$(G) || G.revision !== N || G.alias !== Y || !this.valid(G, X))
      throw S0("target-stale");
    if (!c$(_)) throw S0("target-invalid");
    let U = _.trim(),
      V = p$($, J, G.userId),
      Q = this.#$.record(V),
      L = [[u0($, J, Z), { ...G, alias: U }]];
    if (Q?.credentialRef === G.credentialRef && Q.userId === G.userId)
      L.push([
        c0($, J, G.userId),
        { userId: G.userId, credentialRef: G.credentialRef, alias: U },
      ]);
    return (await this.#$.putMany(L), this.list($, J));
  }
  async remove({ channel: $, botId: J, targetId: Z, revision: N, confirm: Y }) {
    let _ = this.account($, J),
      X = this.#$.record(u0($, J, Z));
    if (!X || X.revision !== N || Y !== !0) throw S0("target-stale");
    let G = [];
    if (F$(X) && this.valid(X, _)) {
      let U = this.#$.record(p$($, J, X.userId));
      if (U?.credentialRef === X.credentialRef && U.userId === X.userId)
        G.push([
          c0($, J, X.userId),
          { userId: X.userId, credentialRef: X.credentialRef, alias: X.alias },
        ]);
    }
    return (
      await this.#$.putMany(G, [
        u0($, J, Z),
        ...($ === "weixin" ? [K$(J, Z)] : []),
      ]),
      this.list($, J)
    );
  }
  async captureWeixin($, J, Z) {
    if (
      !Z ||
      String(Z.message_type) === "2" ||
      Z.group_id ||
      Z.group_openid ||
      Z.chatroom_id ||
      !q0(Z.from_user_id) ||
      typeof Z.context_token !== "string" ||
      !Z.context_token ||
      Z.context_token.length > 8192
    )
      return;
    if (Z.from_user_id !== J.ownerUserId) {
      let N = `weixin-encounter:${$}:`,
        Y = Object.entries(this.#$.records(N)),
        _ = p$("weixin", $, Z.from_user_id),
        X = Y.find(([U]) => U === _)?.[1],
        G = Date.now();
      if (
        !X ||
        X.credentialRef !== J.tokenRef ||
        X.token !== Z.context_token ||
        G - (X.seenAt ?? 0) >= 60000
      ) {
        let V = (
          Y.length >= 100 && !X
            ? Y.sort((Q, L) => (Q[1]?.seenAt ?? 0) - (L[1]?.seenAt ?? 0)).slice(
                0,
                Y.length - 99,
              )
            : []
        ).flatMap(([Q, L]) =>
          q0(L?.userId) ? [Q, c0("weixin", $, L.userId)] : [Q],
        );
        await this.#$.putMany(
          [
            [
              _,
              {
                userId: Z.from_user_id,
                credentialRef: J.tokenRef,
                token: Z.context_token,
                seenAt: G,
              },
            ],
          ],
          V,
        );
      }
    }
    for (let N of this.records("weixin", $)) {
      if (N.userId !== Z.from_user_id || !this.valid(N, J)) continue;
      let Y = K$($, N.targetId),
        _ = this.#$.record(Y);
      if (
        _?.userId !== N.userId ||
        _?.credentialRef !== N.credentialRef ||
        _?.token !== Z.context_token
      )
        await this.#$.put(Y, {
          userId: N.userId,
          credentialRef: N.credentialRef,
          token: Z.context_token,
        });
    }
  }
  async captureQq($, J, Z) {
    if (
      Z?.scope !== "direct" ||
      Z.senderIsBot === !0 ||
      !q0(Z.senderId) ||
      Z.senderId === J.ownerId
    )
      return;
    let N = `qq-encounter:${$}:`,
      Y = Object.entries(this.#$.records(N)),
      _ = p$("qq", $, Z.senderId),
      X = Y.find(([H]) => H === _)?.[1],
      G = Date.now(),
      U = C1(Z.senderName),
      V = X?.credentialRef === J.secretRef ? C1(X.displayName) : null;
    if (
      X?.credentialRef === J.secretRef &&
      (!U || U === V) &&
      G - (X.seenAt ?? 0) < 60000
    )
      return;
    let L = (
      Y.length >= 100 && !X
        ? Y.sort((H, z) => (H[1]?.seenAt ?? 0) - (z[1]?.seenAt ?? 0)).slice(
            0,
            Y.length - 99,
          )
        : []
    ).flatMap(([H, z]) => (q0(z?.userId) ? [H, c0("qq", $, z.userId)] : [H]));
    await this.#$.putMany(
      [
        [
          _,
          {
            userId: Z.senderId,
            credentialRef: J.secretRef,
            seenAt: G,
            ...(U || V ? { displayName: U || V } : {}),
          },
        ],
      ],
      L,
    );
  }
}
var M8 = new Set(["ACTIVE", "FIRING", "COMPLETED", "CANCELLED", "PAUSED"]),
  r6 = new Set([
    "PENDING",
    "SENT",
    "UNKNOWN",
    "SKIPPED",
    "NOT_READY",
    "REJECTED",
  ]),
  d0 = ($) => typeof $ === "string" && /^r_[0-9a-f]{32}$/u.test($),
  E$ = ($) => `reminder-tombstone:${$}`,
  Z$ = ($) =>
    $ &&
    typeof $ === "object" &&
    $.version === 1 &&
    d0($.id) &&
    /^[0-9a-f]{64}$/u.test($.fingerprint ?? "") &&
    ["COMPLETED", "CANCELLED"].includes($.status) &&
    Number.isFinite($.retiredAt),
  A1 = ($) =>
    typeof $ === "string" &&
    $.trim().length > 0 &&
    $.isWellFormed() &&
    Array.from($).length <= 500 &&
    new TextEncoder().encode($).length <= 2000,
  s6 = ($) =>
    $ &&
    typeof $ === "object" &&
    ["weixin", "qq"].includes($.channel) &&
    typeof $.botId === "string" &&
    /^[A-Za-z0-9_-]{1,128}$/u.test($.botId) &&
    $.owner === !0 &&
    /^[0-9a-f]{64}$/u.test($.binding ?? "") &&
    typeof $.label === "string" &&
    $.label.length <= 120;
const validReminderTime = (t) => Number.isSafeInteger(t) && t >= 0 && t <= 4102444800000;
function Z0($) {
  if (
    !$ ||
    $.version !== 1 ||
    !d0($.id) ||
    !A1($.text) ||
    !validReminderTime($.dueAt) ||
    ($.cycleAt !== undefined && !validReminderTime($.cycleAt)) ||
    !["once", "daily", "weekly", "workdays"].includes($.repeat) ||
    !M8.has($.status) ||
    !Number.isFinite($.createdAt) ||
    !/^[0-9a-f]{64}$/u.test($.fingerprint ?? "") ||
    !Array.isArray($.routes) ||
    $.routes.length < 1 ||
    $.routes.length > 30 ||
    !$.routes.every(s6)
  )
    return !1;
  if (
    new Set($.routes.map((J) => `${J.channel}:${J.botId}`)).size !==
    $.routes.length
  )
    return !1;
  if ($.status === "FIRING") {
    if (
      !Number.isSafeInteger($.cycleAt) ||
      !Array.isArray($.deliveries) ||
      $.deliveries.length !== $.routes.length
    )
      return !1;
    if (
      !$.deliveries.every(
        (J, Z) =>
          s6(J) &&
          r6.has(J.status) &&
          J.channel === $.routes[Z].channel &&
          J.botId === $.routes[Z].botId &&
          J.binding === $.routes[Z].binding,
      )
    )
      return !1;
  }
  if (
    $.lastResult !== void 0 &&
    (!$.lastResult ||
      typeof $.lastResult !== "object" ||
      !["SENT", "UNKNOWN", "PARTIAL", "NOT_READY"].includes(
        $.lastResult.status,
      ) ||
      !Array.isArray($.lastResult.deliveries) ||
      $.lastResult.deliveries.length > 30 ||
      !$.lastResult.deliveries.every(
        (J) => J && typeof J.label === "string" && r6.has(J.status),
      ))
  )
    return !1;
  return !0;
}
var h0 = [
  "business-delivery:",
  "qq-delivery:",
  "legacy-wx-delivery:",
  "legacy-qq-delivery:",
  "automatic-qq-delivery:",
  "reminder-weixin-delivery:",
  "reminder-qq-delivery:",
  "desktop-notify-delivery:weixin:",
  "desktop-notify-delivery:qq:",
];
var j8 = 30000,
  A8 = ($) => createHash("sha256").update($).digest("hex");
function h2($, J, Z, { excludeBindings = [] } = {}) {
  const excluded = new Set(Array.isArray(excludeBindings) ? excludeBindings : []);
  let N = (A) =>
      L0(A) && typeof A.provider === "string" && typeof A.model === "string"
        ? `${A.provider.slice(0, 128)} / ${A.model.slice(0, 128)}${A.reasoningEffort ? ` / ${String(A.reasoningEffort).slice(0, 80)}` : ""}`
        : "跟随 DSH 默认",
    Y = {
      accountsUpdated: 0,
      sameOwnerMerged: 0,
      routesUpdated: 0,
      muteChanged: false,
      seenSkipped: 0,
      capacityShortfall: 0,
      protectedShortfall: 0,
      accountsPaused: 0,
      identityConflicts: 0,
      bindingsAdded: 0,
      bindingsPreview: [],
      reminderShortfall: 0,
      seenAdded: 0,
      deliveriesAdded: 0,
      targetsAdded: 0,
      targetConflicts: 0,
      contactNotesAdded: 0,
      remindersAdded: 0,
      reminderTombstonesAdded: 0,
      manualSessionMarksAdded: 0,
      authorizationDisabled: !1,
      busy: !1,
      accountChanges: [],
    };
  Y.busy = Boolean(
    $.prepare(
      "SELECT 1 AS present FROM seen WHERE status='accepted' LIMIT 1",
    ).get(),
  );
  let _ = $.prepare("SELECT value FROM records WHERE key = ?"),
    X = $.prepare("INSERT OR IGNORE INTO records (key,value) VALUES (?,?)"),
    G = $.prepare("UPDATE records SET value = ? WHERE key = ?"),
    U = [...h0, "notification-job:"];
  let sharedRecord = _.get("settings:shared-workspace"),
    sharedPath = sharedRecord ? f(sharedRecord.value)?.workspace : null;
  if (!w(sharedPath) || !y2(sharedPath)) sharedPath = null;
  for (let A of $.prepare("SELECT key,value FROM records").iterate()) {
    if (!U.some((R) => A.key.startsWith(R))) continue;
    let E = f(A.value);
    if (["IN_FLIGHT", "DISPATCHING"].includes(E?.status)) {
      Y.busy = !0;
      break;
    }
  }
  if (Z && Y.busy) throw S("backup-restore-busy");
  const fallbackOwners = new Map(),
    skippedKeys = new Set(),
    matched = new Set();
  for (const row of $.prepare(
    "SELECT value FROM records WHERE key LIKE 'weixin-account:%'",
  ).iterate()) {
    const a = f(row.value);
    if (
      a?.ownerUserId &&
      (!fallbackOwners.has(a.ownerUserId) || a.enabled !== false)
    )
      fallbackOwners.set(a.ownerUserId, a);
  }
  const readBackup = J.prepare("SELECT value FROM records WHERE key=?");
  const muteRow = readBackup.get("global-notification-mute");
  if (muteRow) {
    const mute = f(muteRow.value);
    if (typeof mute?.muted !== "boolean") throw S("backup-invalid");
    const cur = _.get("global-notification-mute");
    if ((cur && f(cur.value)?.muted === true) !== mute.muted) {
      Y.muteChanged = true;
      Y.toMuted = mute.muted;
      if (Z)
        cur
          ? G.run(
              y({ muted: mute.muted, updatedAt: Date.now() }),
              "global-notification-mute",
            )
          : X.run(
              "global-notification-mute",
              y({ muted: mute.muted, updatedAt: Date.now() }),
            );
    }
  }
  function restoreSettings(channel, src, dest) {
    const item = readBackup.get(G4(channel, src.botId));
    if (!item) return false;
    const identity = (a) => ({
      channel,
      botId: a.botId,
      ownerUserId: channel === "weixin" ? a.ownerUserId : a.ownerId,
      workspace: a.workspace,
    });
    const config = restoredRoute(f(item.value), identity(src), identity(dest));
    if (!config) throw S("backup-invalid");
    const k = G4(channel, dest.botId),
      cur = _.get(k);
    if (cur && JSON.stringify(f(cur.value)) === JSON.stringify(config))
      return false;
    if (Z) cur ? G.run(y(config), k) : X.run(k, y(config));
    Y.routesUpdated++;
    return {
      enabled: config.enabled,
      bound: !!config.binding,
      quiet: config.quiet,
      mode: config.multiChannelMode,
      events: config.events,
    };
  }
  let V = new Set();
  for (let A of J.prepare(
    "SELECT key,value FROM records WHERE key LIKE 'weixin-account:%' OR key LIKE 'qq-account:%' ORDER BY rowid DESC",
  ).iterate()) {
    let E = A.key.startsWith("weixin-account:"),
      R = A.key.startsWith("qq-account:");
    if (!E && !R) continue;
    let P = f(A.value),
      D0 = E ? "weixin" : "qq";
    if (!L0(P) || !w(P.botId) || A.key !== `${D0}-account:${P.botId}`)
      throw S("backup-invalid");
    let r = _.get(A.key),
      h = r ? f(r.value) : null;
    if (h !== null && !L0(h)) throw S("backup-invalid");
    let merged = false;
    const previous = fallbackOwners.get(P.ownerUserId);
    if (E && !h && previous) {
      const owner = P.ownerUserId;
      skippedKeys.add(
        A8(JSON.stringify(["weixin", P.botId, "direct", owner, owner])),
      );
      const destKey = "weixin-account:" + previous.botId;
      if (matched.has(destKey) || readBackup.get(destKey)) {
        Y.identityConflicts++;
        continue;
      }
      h = previous;
      A.key = destKey;
      merged = true;
      Y.sameOwnerMerged++;
    }
    matched.add(A.key);
    if (E && !h && P.ownerUserId) fallbackOwners.set(P.ownerUserId, P);
    if (!h) {
      let O0 = {
        ...P,
        enabled: !1,
        ...(sharedPath
          ? {
              workspace: sharedPath,
              confirmedSessionModel: null,
              lastSessionModelFailure: null,
            }
          : {}),
      };
      if (Z) X.run(A.key, y(O0));
      (Y.accountChanges.push({
        channel: D0,
        alias: typeof P.alias === "string" ? P.alias.slice(0, 120) : "",
        fromAlias: null,
        toAlias: typeof P.alias === "string" ? P.alias.slice(0, 120) : "",
        modelChanged: !0,
        presetChanged: !0,
        promptPrefixChanged: Boolean(P.promptPrefix),
        fromModel: null,
        toModel: N(P.model),
        fromPreset: null,
        toPreset: P.agentPreset ?? "跟随 DSH 默认",
        fromWorkspace: null,
        toWorkspace:
          typeof O0.workspace === "string" ? O0.workspace.slice(0, 4096) : null,
        hiddenSession: !!P.hiddenSession,
        longReplyAsFile: !!P.longReplyAsFile,
        notification: restoreSettings(D0, P, O0),
        paused: !0,
      }),
        Y.accountsPaused++);
      continue;
    }
    if (
      !(E
        ? (merged || h.accountId === P.accountId) &&
          h.ownerUserId === P.ownerUserId
        : h.appId === P.appId && h.ownerId === P.ownerId)
    ) {
      Y.identityConflicts++;
      continue;
    }
    let v = { ...h };
    if (
      typeof P.alias === "string" &&
      P.alias.length <= 120 &&
      !/[\x00-\x1f]/u.test(P.alias)
    )
      v.alias = P.alias;
    if (sharedPath) v.workspace = sharedPath;
    else if (
      typeof P.workspace === "string" &&
      P.workspace.length <= 4096 &&
      y2(P.workspace)
    )
      v.workspace = P.workspace;
    if (
      P.model === null ||
      (L0(P.model) &&
        typeof P.model.provider === "string" &&
        typeof P.model.model === "string")
    )
      v.model = P.model;
    if (
      P.agentPreset === null ||
      (typeof P.agentPreset === "string" &&
        /^[a-z0-9][a-z0-9-]{0,127}$/u.test(P.agentPreset))
    )
      v.agentPreset = P.agentPreset;
    if (P.promptPrefix === void 0 || P.promptPrefix === "")
      delete v.promptPrefix;
    else if (
      typeof P.promptPrefix === "string" &&
      P.promptPrefix.length <= 1000 &&
      P.promptPrefix.isWellFormed() &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(P.promptPrefix)
    ) {
      let O0 = P.promptPrefix.trim();
      if (O0) v.promptPrefix = O0;
      else delete v.promptPrefix;
    }
    for (const field of ["hiddenSession", "longReplyAsFile"]) {
      if (P[field] !== undefined && typeof P[field] !== "boolean")
        throw S("backup-invalid");
      if (P[field] === true) v[field] = true;
      else delete v[field];
    }
    if (
      v.workspace !== h.workspace ||
      JSON.stringify(v.model) !== JSON.stringify(h.model)
    ) {
      v.confirmedSessionModel = null;
      v.lastSessionModelFailure = null;
      v.modelPending = !!v.model;
    }
    const notification = restoreSettings(D0, P, v);
    if (v.workspace !== h.workspace) V.add(v.botId);
    if (notification || JSON.stringify(v) !== JSON.stringify(h)) {
      if (Z) G.run(y(v), A.key);
      (Y.accountChanges.push({
        channel: D0,
        alias: typeof h.alias === "string" ? h.alias.slice(0, 120) : "",
        fromAlias: typeof h.alias === "string" ? h.alias.slice(0, 120) : "",
        toAlias: typeof v.alias === "string" ? v.alias.slice(0, 120) : "",
        modelChanged: JSON.stringify(h.model) !== JSON.stringify(v.model),
        presetChanged: h.agentPreset !== v.agentPreset,
        promptPrefixChanged: (h.promptPrefix ?? "") !== (v.promptPrefix ?? ""),
        fromModel: N(h.model),
        toModel: N(v.model),
        fromPreset: h.agentPreset ?? "跟随 DSH 默认",
        toPreset: v.agentPreset ?? "跟随 DSH 默认",
        fromWorkspace:
          typeof h.workspace === "string" ? h.workspace.slice(0, 4096) : null,
        toWorkspace:
          typeof v.workspace === "string" ? v.workspace.slice(0, 4096) : null,
        hiddenSession: !!v.hiddenSession,
        longReplyAsFile: !!v.longReplyAsFile,
        hiddenChanged: !!v.hiddenSession !== !!h.hiddenSession,
        fileChanged: !!v.longReplyAsFile !== !!h.longReplyAsFile,
        notification,
        merged,
        paused: !1,
      }),
        Y.accountsUpdated++);
    }
  }
  let Q = J.prepare(
    "SELECT value FROM records WHERE key = 'settings:default-workspaces'",
  ).get();
  if (!sharedPath && Q && !_.get("settings:default-workspaces")) {
    let A = f(Q.value);
    if (L0(A)) {
      let E = {};
      for (let R of ["weixin", "qq"])
        if (typeof A[R] === "string" && A[R].length <= 4096 && y2(A[R]))
          E[R] = A[R];
      if (Object.keys(E).length && Z)
        X.run("settings:default-workspaces", y(E));
    }
  }
  let L = J.prepare(
    "SELECT value FROM records WHERE key = 'settings:recent-workspaces'",
  ).get();
  if (L && !_.get("settings:recent-workspaces")) {
    let A = f(L.value);
    if (L0(A) && Array.isArray(A.items)) {
      let E = A.items
        .filter((R) => typeof R === "string" && R.length <= 4096 && y2(R))
        .slice(0, 6);
      if (E.length && Z) X.run("settings:recent-workspaces", y({ items: E }));
    }
  }
  let H = _.get("business:policy");
  if (H) {
    let A = f(H.value);
    if (A?.enabled && V.has(A.botId)) {
      if (((Y.authorizationDisabled = !0), Z))
        G.run(y({ ...A, enabled: !1 }), "business:policy");
    }
  }
  let z = $.prepare("SELECT 1 AS present FROM bindings WHERE key = ?"),
    D = $.prepare("INSERT OR IGNORE INTO bindings (key,value) VALUES (?,?)");
  for (let A of J.prepare("SELECT key,value FROM bindings").iterate()) {
    let E = f(A.value);
    if (!w(A.key) || !L0(E) || !w(E.sessionId) || !w(E.workspace))
      throw S("backup-invalid");
    if (excludeBindings !== true && !excluded.has(A.key) && !skippedKeys.has(A.key) && !z.get(A.key)) {
      if (!Z) Y.bindingsPreview.push({ key: A.key, workspace: E.workspace, sessionId: E.sessionId });
      if (Z) D.run(A.key, y(E));
      Y.bindingsAdded++;
    }
  }
  let W = $.prepare("SELECT 1 AS present FROM seen WHERE key = ?"),
    B = $.prepare(
      "INSERT OR IGNORE INTO seen (key,value,status) VALUES (?,?,?)",
    ),
    O = $.prepare("SELECT count(*) AS count FROM seen").get().count;
  const candidates = [];
  for (let A of J.prepare(
    "SELECT key,value,status FROM seen ORDER BY (status IN ('accepted','interrupted','delivery-unknown')) DESC,sequence DESC",
  ).iterate()) {
    if (!w(A.key) || !w(A.status)) throw S("backup-invalid");
    if (W.get(A.key)) continue;
    if (O + candidates.length >= j8) {
      Y.capacityShortfall++;
      if (["accepted", "interrupted", "delivery-unknown"].includes(A.status))
        Y.protectedShortfall++;
      else Y.seenSkipped++;
      continue;
    }
    const value = f(A.value);
    if (!L0(value) || value.status !== A.status) throw S("backup-invalid");
    if (value.status === "accepted") value.status = interruptedStatus(value);
    candidates.push([A.key, value]);
  }
  if (Z && Y.protectedShortfall) throw S("backup-restore-capacity");
  Y.seenAdded = candidates.length;
  if (Z)
    for (const [id, value] of candidates.reverse())
      B.run(id, y(value), value.status);
  for (let A of J.prepare("SELECT key,value FROM records").iterate()) {
    if (!U.some((R) => A.key.startsWith(R)) || _.get(A.key)) continue;
    if (!v0(A.key)) throw S("backup-invalid");
    let E = f(A.value);
    if (!L0(E)) throw S("backup-invalid");
    if (
      ["IN_FLIGHT", "DISPATCHING"].includes(E.status) ||
      (A.key.startsWith("notification-job:") && E.status === "QUEUED")
    ) {
      if (((E.status = "UNKNOWN"), A.key.startsWith("notification-job:")))
        E.text = void 0;
    }
    if (["IN_FLIGHT", "DISPATCHING"].includes(E.state)) E.state = "UNKNOWN";
    if (Z) X.run(A.key, y(E));
    Y.deliveriesAdded++;
  }
  let K = J.prepare("SELECT value FROM records WHERE key = ?");
  for (let A of J.prepare(
    "SELECT key,value FROM records WHERE key >= 'reminder-tombstone:' AND key < 'reminder-tombstone;'",
  ).iterate()) {
    let E = f(A.value);
    if (!Z$(E) || A.key !== E$(E.id) || K.get(`reminder-schedule:${E.id}`))
      throw S("backup-invalid");
    let R = _.get(A.key);
    if (R) {
      let P = f(R.value);
      if (!Z$(P) || P.id !== E.id || P.fingerprint !== E.fingerprint)
        throw S("backup-invalid");
      continue;
    }
    if (_.get(`reminder-schedule:${E.id}`)) continue;
    if (Z) X.run(A.key, y(E));
    Y.reminderTombstonesAdded++;
  }
  const existingReminders = $.prepare(
    "SELECT count(*) AS count FROM records WHERE key >= 'reminder-schedule:' AND key < 'reminder-schedule;'",
  ).get().count;
  for (let A of J.prepare(
    "SELECT key,value FROM records WHERE key >= 'reminder-schedule:' AND key < 'reminder-schedule;'",
  ).iterate()) {
    if (_.get(A.key)) continue;
    let E = f(A.value);
    if (!Z0(E) || A.key !== `reminder-schedule:${E.id}`)
      throw S("backup-invalid");
    let R = _.get(E$(E.id));
    if (R) {
      let P = f(R.value);
      if (!Z$(P) || P.id !== E.id || P.fingerprint !== E.fingerprint)
        throw S("backup-invalid");
      continue;
    }
    if (["ACTIVE", "FIRING"].includes(E.status))
      ((E.status = "PAUSED"), delete E.cycleAt, delete E.deliveries);
    delete E.manualTrigger;
    if (existingReminders + Y.remindersAdded >= 2000) {
      Y.reminderShortfall++;
      Y.capacityShortfall++;
      Y.protectedShortfall++;
      if (Z) throw S("backup-restore-capacity");
      continue;
    }
    if (Z) X.run(A.key, y(E));
    Y.remindersAdded++;
  }
  let M = (A) => JSON.stringify([A.channel, A.botId, A.userId]),
    F = new Set(),
    j = new Map();
  for (let A of $.prepare(
    "SELECT key,value FROM records WHERE key >= 'delivery-target:' AND key < 'delivery-target;'",
  ).iterate()) {
    let E = f(A.value);
    if (
      !F$(E) ||
      A.key !== `delivery-target:${E.channel}:${E.botId}:${E.targetId}`
    )
      throw S("backup-invalid");
    F.add(M(E));
    let R = JSON.stringify([E.channel, E.botId]);
    j.set(R, (j.get(R) ?? 0) + 1);
  }
  for (let A of J.prepare(
    "SELECT key,value FROM records WHERE key >= 'delivery-target:' AND key < 'delivery-target;'",
  ).iterate()) {
    if (_.get(A.key)) continue;
    let E = f(A.value);
    if (
      !F$(E) ||
      A.key !== `delivery-target:${E.channel}:${E.botId}:${E.targetId}`
    )
      throw S("backup-invalid");
    let R = M(E),
      P = JSON.stringify([E.channel, E.botId]);
    if (F.has(R) || (j.get(P) ?? 0) >= 100) {
      Y.targetConflicts++;
      continue;
    }
    if ((F.add(R), j.set(P, (j.get(P) ?? 0) + 1), Y.targetsAdded++, Z))
      X.run(A.key, y({ ...E, enabled: !1, revision: E.revision + 1 }));
  }
  let C = "contact-note:",
    q = new Map(),
    k = (A) => {
      let E =
          /^contact-note:(weixin|qq):([A-Za-z0-9_-]{1,128}):[a-f0-9]{64}$/u.exec(
            A.key,
          ),
        R = f(A.value);
      if (!E || !o6(R) || A.key !== c0(E[1], E[2], R.userId))
        throw S("backup-invalid");
      return { value: R, channel: E[1], botId: E[2], scope: `${E[1]}:${E[2]}` };
    };
  for (let A of $.prepare(
    "SELECT key,value FROM records WHERE key >= ? AND key < ?",
  ).iterate(C, _0(C))) {
    let E = k(A);
    q.set(E.scope, (q.get(E.scope) ?? 0) + 1);
  }
  let x = J.prepare("SELECT value FROM records WHERE key = ?");
  for (let A of J.prepare(
    "SELECT key,value FROM records WHERE key >= ? AND key < ?",
  ).iterate(C, _0(C))) {
    if (_.get(A.key)) continue;
    let E = k(A),
      R = `${E.channel}-account:${E.botId}`,
      P = x.get(R),
      D0 = _.get(R),
      r = P ? f(P.value) : null,
      h = D0 ? f(D0.value) : r,
      T$ =
        E.channel === "weixin"
          ? r?.accountId === h?.accountId && r?.ownerUserId === h?.ownerUserId
          : r?.appId === h?.appId && r?.ownerId === h?.ownerId,
      v = E.channel === "weixin" ? h?.tokenRef : h?.secretRef;
    if (
      !r ||
      !h ||
      !T$ ||
      v !== E.value.credentialRef ||
      (q.get(E.scope) ?? 0) >= 100
    )
      continue;
    if ((q.set(E.scope, (q.get(E.scope) ?? 0) + 1), Y.contactNotesAdded++, Z))
      X.run(A.key, y(E.value));
  }
  let m = "manual-session-mark:",
    I = $.prepare(
      "SELECT count(*) AS count FROM records WHERE key >= ? AND key < ?",
    ).get(m, _0(m)).count;
  for (let A of J.prepare(
    "SELECT key,value FROM records WHERE key >= ? AND key < ?",
  ).iterate(m, _0(m))) {
    let E = f(A.value);
    if (
      !L0(E) ||
      !["weixin", "qq"].includes(E.channel) ||
      !w(E.botId) ||
      !w(E.sessionId) ||
      E.source !== "manual" ||
      A.key !== m + A8(JSON.stringify([E.channel, E.botId, E.sessionId]))
    )
      throw S("backup-invalid");
    if (_.get(A.key)) continue;
    let R = `${E.channel}-account:${E.botId}`,
      P = x.get(R),
      D0 = _.get(R),
      r = P ? f(P.value) : null,
      h = D0 ? f(D0.value) : r;
    if (
      !(E.channel === "weixin"
        ? w(r?.accountId) &&
          w(r?.ownerUserId) &&
          r.accountId === h?.accountId &&
          r.ownerUserId === h?.ownerUserId
        : w(r?.appId) &&
          w(r?.ownerId) &&
          r.appId === h?.appId &&
          r.ownerId === h?.ownerId)
    )
      continue;
    if (++I > 500) throw S("backup-restore-capacity");
    if (Z) X.run(A.key, y(E));
    Y.manualSessionMarksAdded++;
  }
  return Y;
}
var S8 = DELIVERY_REASONS;
function v2($) {
  return typeof $ === "string" && Object.hasOwn(S8, $) ? $ : void 0;
}
function t6($, J, Z, N = 20, Y = (_) => $.prepare(_)) {
  let _ = Y(
      "SELECT value,status FROM seen WHERE json_extract(value,'$.channel')=? AND json_extract(value,'$.botId')=? ORDER BY sequence DESC LIMIT ?",
    )
      .all(J, Z, N)
      .map((W) => {
        let B = f(W.value),
          O = B.at,
          K = D$(B.failure?.reason),
          M = B.tracking?.sessionId;
        return {
          kind: "message",
          status: W.status,
          at: Number.isFinite(O) ? O : null,
          reviewable: ["interrupted", "delivery-unknown"].includes(W.status),
          ...(K ? { reason: K } : {}),
          ...(w(M) ? { sessionId: M } : {}),
        };
      }),
    X =
      J === "weixin"
        ? [
            "business-delivery:",
            "reminder-weixin-delivery:",
            "desktop-notify-delivery:weixin:",
          ]
        : [
            "automatic-qq-delivery:",
            "qq-delivery:",
            "reminder-qq-delivery:",
            "desktop-notify-delivery:qq:",
          ],
    G = Y(
      "SELECT value FROM records WHERE key >= ? AND key < ? AND (json_extract(value,'$.botId')=? OR json_extract(value,'$.parentBotId')=?) ORDER BY rowid DESC LIMIT ?",
    ),
    U = X.flatMap((W) =>
      G.all(W, _0(W), Z, Z, N).map((B) => {
        let O = f(B.value),
          K = O.createdAt ?? O.at,
          M =
            typeof O.targetAlias === "string"
              ? O.targetAlias.slice(0, 60)
              : O.botId === Z
                ? "本人"
                : "已移除联系人",
          F = v2(O.reason);
        return {
          kind: "notification",
          status: O.status ?? O.state,
          at: Number.isFinite(K) ? K : null,
          reviewable: (O.status ?? O.state) === "UNKNOWN" && !O.reviewedAt,
          targetAlias: M,
          ...(F ? { reason: F } : {}),
          ...(w(O.sessionId) ? { sessionId: O.sessionId } : {}),
          _operationId: O.operationId,
          _botId: O.botId,
        };
      }),
    ),
    V = `delivery-target:${J}:${Z}:`,
    Q = Y("SELECT value FROM records WHERE key >= ? AND key < ?")
      .all(V, _0(V))
      .map((W) => f(W.value))
      .filter((W) => typeof W?.targetId === "string"),
    L = new Map(
      Q.map((W) => [
        `to_${W.targetId}`,
        typeof W.alias === "string" ? W.alias.slice(0, 60) : null,
      ]),
    ),
    H = "notification-job:",
    z = Y(`SELECT value FROM records WHERE key >= ? AND key < ? AND EXISTS (
    SELECT 1 FROM json_each(CASE WHEN json_type(records.value,'$.routes')='array' THEN json_extract(records.value,'$.routes') ELSE '[]' END) AS route
    WHERE CASE WHEN route.type='object' THEN json_extract(route.value,'$.channel') END=? AND
    (CASE WHEN route.type='object' THEN json_extract(route.value,'$.botId') END=? OR CASE WHEN route.type='object' THEN json_extract(route.value,'$.parentBotId') END=? OR
     CASE WHEN route.type='object' THEN json_extract(route.value,'$.botId') END IN (SELECT 'to_' || json_extract(value,'$.targetId') FROM records WHERE key >= ? AND key < ?))
    ) ORDER BY rowid DESC LIMIT ?`).all(
      "notification-job:",
      _0("notification-job:"),
      J,
      Z,
      Z,
      V,
      _0(V),
      N,
    ),
    D = [];
  for (let W of z) {
    let B = f(W.value);
    for (let O of Array.isArray(B.routes) ? B.routes : []) {
      if (
        !O ||
        typeof O !== "object" ||
        O.channel !== J ||
        !(O.botId === Z || O.parentBotId === Z || L.has(O.botId))
      )
        continue;
      if (
        U.some((k) => k._operationId === B.operationId && k._botId === O.botId)
      )
        continue;
      let K = Array.isArray(B.deliveries)
          ? B.deliveries.find(
              (k) =>
                k &&
                typeof k === "object" &&
                k.channel === J &&
                k.botId === O.botId,
            )
          : null,
        M = Array.isArray(B.waiting)
          ? B.waiting.find((k) => k && k.channel === J && k.botId === O.botId)
          : null,
        F =
          K?.status === "DISPATCHING"
            ? "PROCESSING"
            : (K?.status ??
              (B.status === "DISPATCHING"
                ? "PROCESSING"
                : B.status === "QUEUED"
                  ? "QUEUED"
                  : B.status)),
        j =
          K?.reason ??
          M?.reason ??
          (B.status === "DISPATCHING" ? void 0 : B.reason),
        C = v2(j),
        q =
          typeof O.targetAlias === "string"
            ? O.targetAlias.slice(0, 60)
            : O.botId === Z
              ? "本人"
              : (L.get(O.botId) ?? "已移除联系人");
      D.push({
        kind: "notification",
        status: F,
        reviewable: !1,
        at: Number.isFinite(B.createdAt) ? B.createdAt : null,
        ...(q ? { targetAlias: q } : {}),
        ...(C ? { reason: C } : {}),
      });
    }
  }
  let pingRow = Y("SELECT value FROM records WHERE key = ?").get(
    `ping-receipt:${J}:${Z}`,
  );
  let pingItems = [];
  if (pingRow) {
    let pr = f(pingRow.value);
    if (pr && Number.isFinite(pr.at))
      pingItems.push({
        kind: "ping",
        status: pr.ok ? "PING_OK" : "PING_FAIL",
        at: pr.at,
        reviewable: !1,
        ...(pr.latencyMs ? { latencyMs: pr.latencyMs } : {}),
        ...(pr.reason ? { reason: pr.reason } : {}),
      });
  }
  let tsRows = Y(
    "SELECT value FROM records WHERE key >= ? AND key < ? AND json_extract(value,'$.channel')=? AND json_extract(value,'$.botId')=? ORDER BY COALESCE(json_extract(value,'$.updatedAt'),0) DESC LIMIT 5",
  ).all("task-status:", _0("task-status:"), J, Z);
  let artItems = [];
  for (let r of tsRows) {
    let ts = f(r.value);
    if (Array.isArray(ts?.artifacts)) {
      for (let a of ts.artifacts.slice(0, 5)) {
        artItems.push({
          kind: "artifact",
          status:
            a.status === "submitted"
              ? "ARTIFACT_OK"
              : a.status === "fallback"
                ? "ARTIFACT_FALLBACK"
                : "ARTIFACT_FAIL",
          fileName: a.fileName || "附件",
          ...(Number.isFinite(a.bytes) ? { bytes: a.bytes } : {}),
          ...(typeof a.path === "string" ? { path: a.path } : {}),
          ...(typeof a.reason === "string" ? { reason: a.reason } : {}),
          at: Number.isFinite(ts.finishedAt)
            ? ts.finishedAt
            : Number.isFinite(ts.updatedAt)
              ? ts.updatedAt
              : null,
          reviewable: !1,
        });
      }
    }
  }
  return [
    ..._,
    ...U.map(({ _operationId: W, _botId: B, ...O }) => O),
    ...D,
    ...pingItems,
    ...artItems,
  ]
    .sort((W, B) => (B.at ?? 0) - (W.at ?? 0))
    .slice(0, N);
}
function a6($, J = 100, Z = (N) => $.prepare(N)) {
  let N = Z(
      "SELECT key, value FROM records WHERE key >= ? AND key < ? AND COALESCE(json_extract(value,'$.status'),json_extract(value,'$.state'))='UNKNOWN' AND COALESCE(json_extract(value,'$.reviewedAt'),0)=0",
    ),
    Y = [];
  for (let _ of h0)
    for (let X of N.all(_, _0(_))) {
      let G = f(X.value);
      if (!G || (G.status ?? G.state) !== "UNKNOWN" || G.reviewedAt) continue;
      Y.push({
        id: X.key,
        kind: "delivery",
        status: "UNKNOWN",
        at: Number.isFinite(G.createdAt)
          ? G.createdAt
          : Number.isFinite(G.at)
            ? G.at
            : null,
        channel: _.includes("qq-") || _.includes(":qq:") ? "qq" : "weixin",
        botId:
          typeof G.parentBotId === "string"
            ? G.parentBotId
            : typeof G.botId === "string"
              ? G.botId
              : null,
        ...(typeof G.targetAlias === "string"
          ? { targetAlias: G.targetAlias.slice(0, 60) }
          : {}),
        ...(w(G.sessionId) ? { sessionId: G.sessionId } : {}),
      });
    }
  return Y.sort((_, X) => (X.at ?? 0) - (_.at ?? 0)).slice(0, J);
}
function e6($, { channel: J, botId: Z } = {}, N = (Y) => $.prepare(Y)) {
  let Y = Date.now(),
    _ = 0,
    X = N(
      "SELECT key, value, status FROM seen WHERE status IN ('interrupted', 'delivery-unknown')",
    ).all(),
    G = N("UPDATE seen SET value = ?, status = ? WHERE key = ?");
  for (let Q of X) {
    let L = f(Q.value);
    if (J && L.channel !== J) continue;
    if (Z && L.botId !== Z) continue;
    ((L.reviewPreviousStatus = Q.status),
      (L.reviewedAt = Y),
      (L.status = "acknowledged"),
      G.run(y(L), L.status, Q.key),
      _++);
  }
  let U = N("SELECT key, value FROM records WHERE key >= ? AND key < ?"),
    V = N("UPDATE records SET value = ? WHERE key = ?");
  for (let Q of h0) {
    let L = Q.includes("qq-") || Q.includes(":qq:") ? "qq" : "weixin";
    if (J && L !== J) continue;
    for (let H of U.all(Q, _0(Q))) {
      let z = f(H.value);
      if (!z || (z.status ?? z.state) !== "UNKNOWN" || z.reviewedAt) continue;
      let D =
        typeof z.parentBotId === "string"
          ? z.parentBotId
          : typeof z.botId === "string"
            ? z.botId
            : null;
      if (Z && D !== Z) continue;
      ((z.reviewedAt = Y), V.run(y(z), H.key), _++);
    }
  }
  return _;
}
function $3($, J = 100, Z = (N) => $.prepare(N)) {
  let N = Z(
      "SELECT key,value FROM seen WHERE status='acknowledged' AND json_extract(value,'$.reviewPreviousStatus') IN ('interrupted','delivery-unknown') AND json_type(value,'$.reviewedAt') IN ('integer','real') ORDER BY json_extract(value,'$.reviewedAt') DESC LIMIT ?",
    )
      .all(J)
      .map((_) => {
        let X = f(_.value),
          G = X.tracking?.sessionId;
        return {
          id: _.key,
          kind: "message",
          status: X.reviewPreviousStatus,
          reviewedAt: X.reviewedAt,
          at: Number.isFinite(X.at) ? X.at : null,
          channel: ["weixin", "qq"].includes(X.channel) ? X.channel : null,
          botId: typeof X.botId === "string" ? X.botId : null,
          ...(w(G) ? { sessionId: G } : {}),
        };
      })
      .filter(
        (_) =>
          ["interrupted", "delivery-unknown"].includes(_.status) &&
          Number.isFinite(_.reviewedAt),
      ),
    Y = Z(
      "SELECT key, value FROM records WHERE key >= ? AND key < ? AND COALESCE(json_extract(value,'$.status'),json_extract(value,'$.state'))='UNKNOWN' AND json_type(value,'$.reviewedAt') IN ('integer','real')",
    );
  for (let _ of h0)
    for (let X of Y.all(_, _0(_))) {
      let G = f(X.value);
      if (
        !G ||
        (G.status ?? G.state) !== "UNKNOWN" ||
        !Number.isFinite(G.reviewedAt)
      )
        continue;
      N.push({
        id: X.key,
        kind: "delivery",
        status: "UNKNOWN",
        reviewedAt: G.reviewedAt,
        at: Number.isFinite(G.createdAt)
          ? G.createdAt
          : Number.isFinite(G.at)
            ? G.at
            : null,
        channel: _.includes("qq-") || _.includes(":qq:") ? "qq" : "weixin",
        botId:
          typeof G.parentBotId === "string"
            ? G.parentBotId
            : typeof G.botId === "string"
              ? G.botId
              : null,
        ...(typeof G.targetAlias === "string"
          ? { targetAlias: G.targetAlias.slice(0, 60) }
          : {}),
        ...(w(G.sessionId) ? { sessionId: G.sessionId } : {}),
      });
    }
  return N.sort((_, X) => X.reviewedAt - _.reviewedAt).slice(0, J);
}
export { $3, A1, E$, I2, K$, Z$, Z0, a6, d0, e6, h0, h2, t6, v2 };
