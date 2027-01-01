/**
 * Channel diagnostic report v1 schema & deep account/workspace inspection
 */
import { stat as OZ } from "node:fs/promises";
import { isAbsolute as zZ } from "node:path";
import {
  safeFault,
  getRecentRuntimeFaults,
  withTimeout as u,
} from "./shared-utils.mjs";

var S4 = ["connected", "connecting", "failed", "idle", "disabled", "unknown"],
  LZ = [
    "QUEUED",
    "DISPATCHING",
    "SENT",
    "UNKNOWN",
    "NOT_READY",
    "REJECTED",
    "SUPERSEDED",
    "OTHER",
  ],
  HZ = ["none", "permission", "busy", "space", "other"],
  r0 = ($, J, Z = "unknown") => (J.includes($) ? $ : Z),
  N0 = ($) => (Number.isSafeInteger($) && $ >= 0 ? Math.min($, 1e6) : 0),
  N1 = ($) => (typeof $ === "boolean" ? $ : null),
  A4 = ($) =>
    typeof $ === "string" &&
    /^\d{1,3}\.\d{1,3}\.\d{1,3}(?:-local\.\d{1,6})?$/u.test($)
      ? $
      : null;
function V9($) {
  let J = $ && typeof $ === "object" ? $ : {},
    Z = Object.fromEntries(S4.map((N) => [N, N0(J.connections?.[N])]));
  return {
    accounts: N0(J.accounts),
    connections: Z,
    ownerBound: N0(J.ownerBound),
    notificationEnabled: N0(J.notificationEnabled),
    notificationBound: N0(J.notificationBound),
  };
}
function q4($, { clientVersion: J, installedVersion: Z } = {}) {
  let N = $ && typeof $ === "object" ? $ : {},
    Y = N.queue && typeof N.queue === "object" ? N.queue : null;
  return {
    schema: "dsh-channel-diagnostic-v1",
    generatedAt: new Date().toISOString(),
    source: r0(N.source, ["live", "cached"], "cached"),
    versions: {
      client: A4(J ?? N.versions?.client),
      service: A4(N.versions?.service),
      installed: A4(Z ?? N.versions?.installed),
      api: N0(N.versions?.api),
    },
    service: {
      starting: N1(N.service?.starting),
      storage: r0(N.service?.storage, ["ok", "unavailable", "invalid"]),
      harness: r0(N.service?.harness, ["registered", "unavailable"]),
      backupIssue: N1(N.service?.backupIssue),
    },
    business: {
      enabled: N1(N.business?.enabled),
      scopeBound: N1(N.business?.scopeBound),
      fault: r0(
        N.business?.fault,
        ["none", "business-ipc-starting", "business-ipc-unavailable", "other"],
        "other",
      ),
    },
    channels: { weixin: V9(N.channels?.weixin), qq: V9(N.channels?.qq) },
    notificationJobs:
      N.notificationJobs && typeof N.notificationJobs === "object"
        ? Object.fromEntries(LZ.map((_) => [_, N0(N.notificationJobs[_])]))
        : null,
    pendingReview: N0(N.pendingReview),
    queue: Y
      ? {
          window: "since-service-start",
          active: N1(Y.active),
          receipts: N0(Y.receipts),
          unknown: N0(Y.unknown),
          rejected: N0(Y.rejected),
          faults: N0(Y.faults),
          lastFault: r0(Y.lastFault, HZ, "other"),
          readbacks: N0(Y.readbacks),
          readbackResolved: N0(Y.readbackResolved),
        }
      : null,
    deliveryRecords:
      N.deliveryRecords && typeof N.deliveryRecords === "object"
        ? {
            window: "since-service-start",
            examined: N0(N.deliveryRecords.examined),
            matched: N0(N.deliveryRecords.matched),
            updatedSent: N0(N.deliveryRecords.updatedSent),
            updatedUnsent: N0(N.deliveryRecords.updatedUnsent),
            faults: N0(N.deliveryRecords.faults),
            lastFault: r0(
              N.deliveryRecords.lastFault,
              ["none", "unavailable"],
              "unavailable",
            ),
          }
        : null,
    recentFaults: Array.isArray(N.recentFaults)
      ? N.recentFaults
          .filter((_) => _ && typeof _ === "object")
          .slice(-25)
          .map((_) => safeFault(_.scope, _.code, _.at))
      : [],
  };
}
function X2({
  status: $ = {},
  jobCounts: J = null,
  queue: Z = null,
  delivery: N = null,
  recentFaults: rf = null,
  clientVersion: Y = null,
  source: _ = "cached",
} = {}) {
  let X = Object.fromEntries(
    ["weixin", "qq"].map((U) => [
      U,
      {
        accounts: 0,
        connections: Object.fromEntries(S4.map((V) => [V, 0])),
        ownerBound: 0,
        notificationEnabled: 0,
        notificationBound: 0,
      },
    ]),
  );
  for (let U of Array.isArray($.bots) ? $.bots.slice(0, 1000) : []) {
    if (!U || !Object.hasOwn(X, U.channel)) continue;
    let V = X[U.channel];
    if ((V.accounts++, V.connections[r0(U.state, S4)]++, U.ownerBound === !0))
      V.ownerBound++;
    if (U.notifications?.enabled === !0) V.notificationEnabled++;
    if (U.notifications?.bound === !0) V.notificationBound++;
  }
  let G =
    $.businessError == null
      ? "none"
      : r0(
          $.businessError,
          ["business-ipc-starting", "business-ipc-unavailable"],
          "other",
        );
  return q4({
    source: _,
    versions: {
      client: Y,
      service: $.pluginVersion,
      installed: $.installedVersion,
      api: $.apiVersion,
    },
    service: {
      starting: Boolean($.startupError),
      storage: $.health?.storage,
      harness: $.health?.harness,
      backupIssue: Boolean($.backupError),
    },
    business: {
      enabled: $.businessStatus?.enabled,
      scopeBound: $.businessStatus?.scopeBound,
      fault: G,
    },
    channels: X,
    notificationJobs: J,
    pendingReview: $.interruptedMessages,
    queue: Z,
    deliveryRecords: N,
    recentFaults: Array.isArray(rf) ? rf : getRecentRuntimeFaults(25),
  });
}
var BZ = ($) => Object.assign(Error($), { code: $ }),
  WZ = ($, J) => `${$}-account:${J}`;
async function Q9(
  { store: $, harness: J, businessError: Z, backupError: N, bots: Y },
  _,
) {
  (_.throwIfAborted(), $.verify());
  let X = [];
  for (let G = 0; G < Y.length; G += 8) {
    _.throwIfAborted();
    let U = await Promise.all(
      Y.slice(G, G + 8).map(async (V) => {
        let Q = $.record(WZ(V.channel, V.botId)),
          L = "unavailable";
        if (V.workspace && zZ(V.workspace))
          try {
            L = (
              await u(() => OZ(V.workspace), { signal: _, timeoutMs: 3000 })
            ).isDirectory()
              ? "ready"
              : "invalid";
          } catch {
            L = "unavailable";
          }
        return {
          channel: V.channel,
          botId: V.botId,
          alias: V.alias,
          connection: V.state,
          error: V.error,
          ownerBound: V.ownerBound,
          sessionBound: Boolean(V.currentSessionId),
          credentialReferencePresent: Boolean(
            V.channel === "weixin" ? Q?.tokenRef : Q?.secretRef,
          ),
          workspace: L,
          lastConnectionAt: V.lastConnectionAt,
          lastInbound: V.lastInbound,
          inbound: V.lastInbound
            ? "observed"
            : V.state === "connected"
              ? "waiting"
              : "unavailable",
          notificationsEnabled: Boolean(
            V.notifications?.enabled && V.notifications?.bound,
          ),
          ownerConversationReady:
            V.channel === "weixin"
              ? V.business?.ownerConversationReady === !0
              : Boolean(V.ownerBound),
          ...(V.channel === "weixin" ? { business: V.business } : {}),
        };
      }),
    );
    X.push(...U);
  }
  return (
    _.throwIfAborted(),
    {
      checkedAt: Date.now(),
      storage: "ok",
      harness: typeof J.ask === "function" ? "registered" : "unavailable",
      businessError: Z,
      backupError: N,
      bots: X,
    }
  );
}
function Y1($, J) {
  let Z = (Y) => {
    let _ = J.find((X) => X.channel === Y.channel && X.botId === Y.botId);
    return {
      ...Y,
      alias: _?.alias ?? null,
      // A bot may have switched sessions since this delivery. Never infer its origin.
    };
  };
  return {
    pending: [...$.listUncertain(100), ...$.listUncertainDeliveries(100)]
      .sort((Y, _) => (_.at ?? 0) - (Y.at ?? 0))
      .slice(0, 100)
      .map(Z),
    reviewed: $.listReviewed(100).map(Z),
  };
}
async function L9($, J, Z, N) {
  if (typeof J.inspectPromptOutcome !== "function") return Y1($, Z);
  let Y = $.uncertainTracking(10);
  if (!Y.length) return Y1($, Z);
  return (
    await Promise.all(
      Y.map(async (_) => {
        try {
          let X = await u(
            (G) => J.inspectPromptOutcome(_.tracking, { signal: G }),
            { signal: N, timeoutMs: 5000 },
          );
          (N?.throwIfAborted(),
            await $.reconcileMessage(_.key, _.status, _.tracking, X));
        } catch {
          // Rotate unavailable sessions to the back so the next batch can progress.
          if (!N?.aborted)
            await $.reconcileMessage(
              _.key,
              _.status,
              _.tracking,
              "unconfirmed",
            );
        }
      }),
    ),
    Y1($, Z)
  );
}
async function H9(
  { bots: $, harness: J, businessPolicy: Z, channel: N, botId: Y },
  _,
) {
  let X = $.find((V) => V.channel === N && V.botId === Y);
  if (!X) throw BZ("account-not-found");
  let G = "unavailable";
  if (typeof J.ensureRunning === "function")
    try {
      G =
        (await u((Q) => J.ensureRunning({ signal: Q }), {
          signal: _,
          timeoutMs: 6000,
        })) === !0
          ? "ready"
          : "unavailable";
    } catch {
      G = "unavailable";
    }
  let U = Z;
  return {
    connection: X.state,
    inbound: X.lastInbound
      ? "observed"
      : X.state === "connected"
        ? "waiting"
        : "unavailable",
    harness: G,
    business: U
      ? U.enabled
        ? "enabled"
        : U.reason === "business-ipc-unavailable"
          ? "unavailable"
          : "disabled"
      : "unknown",
    businessSourceKnown: Boolean(U),
    notificationSwitch: !X.notifications
      ? "unknown"
      : !X.notifications.bound
        ? "binding-changed"
        : X.notifications.enabled
          ? "enabled"
          : "disabled",
    ownerConversationReady:
      N === "weixin" ? X.business?.ownerConversationReady === !0 : void 0,
    error: X.error,
    checkedAt: Date.now(),
  };
}
function z9({ store: $, status: J, businessDiagnostics: Z }) {
  let N = Z?.queue ? { ...Z.queue, active: Z.active } : null,
    Y = $.countRecordStatuses("notification-job:", [
      "QUEUED",
      "DISPATCHING",
      "SENT",
      "UNKNOWN",
      "NOT_READY",
      "REJECTED",
      "SUPERSEDED",
    ]);
  return X2({
    status: J,
    jobCounts: Y,
    queue: N,
    delivery: Z?.delivery,
    recentFaults: getRecentRuntimeFaults(25),
    source: "live",
  });
}

export { H9, L9, Q9, X2, Y1, q4, z9 };
