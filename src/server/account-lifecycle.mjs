import { createHash, randomUUID } from "node:crypto";
import { storedSharedWorkspace } from "./shared-workspace.mjs";
import { recordRuntimeFault } from "./shared-utils.mjs";
import { Q0 } from "./session-bridge.mjs";
import { X$ } from "./notification-policy.mjs";
import { o1, reminderFingerprint } from "./reminder-scheduler.mjs";
import { deliveryRecordKey } from "./state-store.mjs";
export { F9, E9, G2 };
function preferences(source) {
  return {
    alias: source?.alias ?? "",
    model: source?.model ?? null,
    agentPreset: source?.agentPreset ?? null,
    ...(source?.promptPrefix ? { promptPrefix: source.promptPrefix } : {}),
    ...(source?.hiddenSession === true ? { hiddenSession: true } : {}),
    ...(source?.longReplyAsFile === true ? { longReplyAsFile: true } : {}),
  };
}

function route(channel, account) {
  return {
    channel,
    botId: account.botId,
    workspace: account.workspace,
    ownerUserId: channel === "weixin" ? account.ownerUserId : account.ownerId,
  };
}

function conversation(a) {
  return Q0({
    ...a,
    scope: "direct",
    senderId: a.ownerUserId,
    conversationId: a.ownerUserId,
  });
}

// Called under the scheduler queue. Update account data, schedules and chat keys in one transaction.
export async function accountUpdates(store, channel, changes, puts, deletes) {
  const moves = [],
    retire = [],
    routes = new Map();
  for (const [prior, next] of changes) {
    if (!prior) continue;
    const old = route(channel, prior),
      to = next && route(channel, next);
    const same =
      to &&
      old.ownerUserId &&
      old.ownerUserId === to.ownerUserId &&
      old.workspace === to.workspace;
    routes.set(old.botId, { old, to, same });
    if (!old.ownerUserId) continue;
    const key = conversation(old);
    if (same && old.botId !== to.botId) {
      const dest = conversation(to),
        current = store.binding(key);
      if (
        current?.sessionId &&
        current.workspace === old.workspace &&
        (current.configuredWorkspace ?? current.workspace) === old.workspace
      ) {
        moves.push([key, dest]);
        const primed = store.record("prefix-state:" + key);
        if (primed?.sessionId === current.sessionId)
          puts.push(["prefix-state:" + dest, primed]);
      }
    }
    if (!same || old.botId !== to.botId) {
      retire.push(key);
      deletes.push("prefix-state:" + key, "task-status:" + key);
    }
    if (to && old.ownerUserId !== to.ownerUserId) {
      // A reused application ID must not inherit any previous owner's consent.
      puts.push([
        "notification-route:" + channel + ":" + old.botId,
        { enabled: false, binding: null },
      ]);
      deletes.push("ping-receipt:" + channel + ":" + old.botId);
      for (const prefix of [
        "delivery-target:" + channel + ":",
        channel + "-encounter:",
        "contact-note:" + channel + ":",
        "desktop-notify-delivery:" + channel + ":",
        ...(channel === "weixin" ? ["weixin-target-context:"] : []),
      ])
        deletes.push(...Object.keys(store.records(prefix + old.botId + ":")));
    }
  }
  if (routes.size)
    for (const [key, task] of Object.entries(
      store.records("reminder-schedule:"),
    )) {
      if (
        !["ACTIVE", "PAUSED", "FIRING"].includes(task?.status) ||
        !Array.isArray(task.routes)
      )
        continue;
      const list = [],
        deliveries = [],
        seen = new Set();
      let touched = false;
      for (const [i, r] of task.routes.entries()) {
        const change = r.channel === channel && routes.get(r.botId);
        let dest = r;
        if (change) {
          touched = true;
          if (!change.same || r.binding !== o1(change.old)) continue;
          dest = { ...r, botId: change.to.botId, binding: o1(change.to) };
        }
        const id = dest.channel + ":" + dest.botId;
        if (seen.has(id)) continue;
        seen.add(id);
        list.push(dest);
        if (task.status === "FIRING") {
          const prior = task.deliveries?.[i];
          let status = prior?.status ?? "PENDING";
          if (change?.same && task.cycleAt != null &&
              !["SENT", "UNKNOWN", "SKIPPED", "NOT_READY", "REJECTED"].includes(status)) {
            // A crash can leave the send journal ahead of the scheduler checkpoint.
            const receipt = store.record(deliveryRecordKey(
              "reminder-" + channel + "-delivery", change.old.botId,
              change.old.ownerUserId, task.id + "_" + task.cycleAt,
            ));
            if (receipt?.status === "SENT") status = "SENT";
            else if (["UNKNOWN", "IN_FLIGHT"].includes(receipt?.status)) status = "UNKNOWN";
          }
          deliveries.push({ ...prior, ...dest, status });
        }
      }
      if (!touched) continue;
      const updated = { ...task };
      updated.requestFingerprint ??= task.fingerprint;
      if (!list.length) {
        updated.status = "PAUSED";
        updated.needsRebind = true;
        delete updated.cycleAt;
        delete updated.deliveries;
        delete updated.manualTrigger;
      } else {
        updated.routes = list;
        if (task.status === "FIRING") updated.deliveries = deliveries;
        updated.fingerprint = reminderFingerprint(updated);
      }
      puts.push([key, updated]);
    }
  await store.putMany(puts, deletes, { moves, retire });
}
var D9 = ($) => createHash("sha256").update($).digest("hex"),
  R$ = ($) => Object.assign(Error($), { code: $ }),
  _1 = ($, J) => `${$}-account:${J}`,
  EZ = ($) =>
    typeof $ === "string" && /^SJ_(?:WEIXIN|QQ)_REWRITE_[A-F0-9]{32}$/u.test($);
async function G2($, J, Z) {
  if (typeof J?.unset !== "function") return;
  let N = [...new Set(Z.filter(EZ))];
  if (!N.length) return;
  let Y = new Set(
    [
      ...Object.values($.records("weixin-account:")).map((_) => _?.tokenRef),
      ...Object.values($.records("qq-account:")).map((_) => _?.secretRef),
    ].filter(Boolean),
  );
  for (let _ of N) if (!Y.has(_)) await J.unset(_).catch(() => {});
}
async function F9(
  {
    store: $,
    credentials: J,
    defaultWorkspace: Z,
    stop: N,
    start: Y,
    business: _,
  },
  X,
  { signal: G, target } = {},
) {
  G?.throwIfAborted();
  if (target) {
    const current = $.record(_1("weixin", target.botId));
    if (
      !current ||
      current.tokenRef !== target.tokenRef ||
      current.ownerUserId !== X.ownerUserId
    )
      throw R$("weixin-account-mismatch");
  }
  let U = `wx_${D9(X.accountId).slice(0, 24)}`,
    V = $.record(_1("weixin", U)),
    superseded = X.ownerUserId
      ? Object.values($.records("weixin-account:")).filter(
          (acc) =>
            acc &&
            typeof acc.botId === "string" &&
            acc.botId &&
            acc.botId !== U &&
            acc.ownerUserId === X.ownerUserId,
        )
      : [],
    base =
      V?.ownerUserId === X.ownerUserId
        ? V
        : (superseded.find((a) => a.enabled !== false) ?? superseded[0]),
    Q = `SJ_WEIXIN_REWRITE_${randomUUID().replaceAll("-", "").toUpperCase()}`;
  await J.set(Q, X.token);
  try {
    G?.throwIfAborted();
    let z = storedSharedWorkspace($, Z),
      prevAcc = $.record(_1("weixin", U)),
      keepCtx = Boolean(
        prevAcc?.ownerUserId &&
        prevAcc.ownerUserId === X.ownerUserId &&
        $.record(`weixin-context:${U}`)?.token,
      ),
      puts = [
        [
          _1("weixin", U),
          {
            botId: U,
            accountId: X.accountId,
            ownerUserId: X.ownerUserId,
            tokenRef: Q,
            baseUrl: X.baseUrl,
            workspace: z,
            ...preferences(base),
            enabled: !0,
          },
        ],
        [`weixin-cursor:${U}`, { cursor: "" }],
      ],
      deletes = [
        `weixin-auth-stale:${U}`,
        ...(keepCtx ? [] : [`weixin-context:${U}`]),
      ];
    if (!V && base) {
      const prev = $.record(`notification-route:weixin:${base.botId}`);
      if (prev) {
        const original = route("weixin", base);
        const valid = base.workspace === z && prev.binding === X$(original);
        puts.push([
          `notification-route:weixin:${U}`,
          valid ? { ...prev, binding: X$({ ...original, botId: U }) } : prev,
        ]);
      }
    }
    for (const old of superseded) {
      const oldId = old.botId;
      deletes.push(
        _1("weixin", oldId),
        `weixin-cursor:${oldId}`,
        `weixin-auth-stale:${oldId}`,
        `weixin-context:${oldId}`,
        `notification-route:weixin:${oldId}`,
        `ping-receipt:weixin:${oldId}`,
        ...Object.keys($.records(`delivery-target:weixin:${oldId}:`)),
        ...Object.keys($.records(`weixin-encounter:${oldId}:`)),
        ...Object.keys($.records(`contact-note:weixin:${oldId}:`)),
        ...Object.keys($.records(`weixin-target-context:${oldId}:`)),
        ...Object.keys($.records(`desktop-notify-delivery:weixin:${oldId}:`)),
        ...Object.entries($.records("task-status:"))
          .filter(([, v]) => v?.channel === "weixin" && v?.botId === oldId)
          .map(([k]) => k),
      );
    }
    await N("weixin", U);
    for (const old of superseded) await N("weixin", old.botId);
    G?.throwIfAborted();
    const changes = superseded.map((old) => [old, puts[0][1]]);
    if (V && V.ownerUserId !== X.ownerUserId) changes.push([V, puts[0][1]]);
    const policy = $.record("business:policy");
    if (policy?.enabled && changes.some(([old]) => old.botId === policy.botId))
      puts.push(["business:policy", { ...policy, enabled: false }]);
    await accountUpdates($, "weixin", changes, puts, deletes);
  } catch (L) {
    await J.unset(Q).catch(() => {});
    if (V && V.enabled !== !1) Y("weixin", U);
    for (const old of superseded) {
      if (old.enabled !== !1) Y("weixin", old.botId);
    }
    throw L;
  }
  // A committed account is usable even if cleanup of an obsolete authorization fails.
  try {
    try {
      await G2($, J, [V?.tokenRef, ...superseded.map((s) => s.tokenRef)]);
    } catch (err) {
      recordRuntimeFault("accounts:credential-cleanup", err);
    }
    for (const old of superseded) {
      try {
        await _()?.removeAccount(old.botId);
      } catch (err) {
        recordRuntimeFault("accounts:retire-business", err);
      }
    }
    await _()?.accountChanged(U);
  } catch (err) {
    recordRuntimeFault("accounts:post-commit", err);
  } finally {
    Y("weixin", U);
  }
  return U;
}
async function E9(
  { store: $, credentials: J, defaultQqWorkspace: Z, stop: N, start: Y },
  _,
  { signal: X } = {},
) {
  const changed = [];
  let G = [],
    U = [],
    V = [],
    Q = new Set();
  try {
    for (let L of _) {
      if (
        (X?.throwIfAborted(),
        !/^\d{5,20}$/u.test(L.appId) ||
          typeof L.userOpenid !== "string" ||
          !L.userOpenid.trim() ||
          L.userOpenid.length > 1024 ||
          typeof L.appSecret !== "string" ||
          !L.appSecret.trim() ||
          L.appSecret.length > 1024)
      )
        throw R$("qq-credentials-invalid");
      let H = `qq_${D9(L.appId).slice(0, 24)}`;
      if (Q.has(H)) throw R$("qq-duplicate-bot");
      Q.add(H);
      let z = $.record(_1("qq", H));
      if (z?.secretRef) V.push(z.secretRef);
      const same = z?.ownerId === L.userOpenid;
      let B = storedSharedWorkspace($, Z);
      let O = `SJ_QQ_REWRITE_${randomUUID().replaceAll("-", "").toUpperCase()}`;
      (await J.set(O, L.appSecret),
        U.push(O),
        G.push([
          _1("qq", H),
          {
            botId: H,
            appId: L.appId,
            secretRef: O,
            ownerId: L.userOpenid,
            workspace: B,
            ...preferences(same ? z : null),
            enabled: z ? z.enabled !== !1 : !0,
          },
        ]));
      if (z && !same) changed.push([z, G.at(-1)[1]]);
    }
    X?.throwIfAborted();
    for (let L of Q) await N("qq", L);
    X?.throwIfAborted();
    await accountUpdates($, "qq", changed, G, []);
  } catch (L) {
    for (let H of U) await J.unset(H).catch(() => {});
    for (let H of Q) if ($.record(_1("qq", H))?.enabled) Y("qq", H);
    throw L;
  }
  try {
    await G2($, J, V);
  } catch (err) {
    recordRuntimeFault("accounts:credential-cleanup", err);
  }
  for (let [, L] of G) if (L.enabled) Y("qq", L.botId);
  return [...Q];
}
