import { createHash } from "node:crypto";
const TJ = ($) => createHash("sha256").update(JSON.stringify($)).digest("hex"),
  G4 = ($, J) => `notification-route:${$}:${J}`,
  G$ = ($) => typeof $ === "string" && /^[A-Za-z0-9_-]{1,128}$/u.test($),
  e$ = ($) => typeof $ === "string" && /^reminder-task[123]-\d{8}$/u.test($),
  _$ = ($) => ({ status: "REJECTED", reason: $, retryable: !1 }),
  V4 = () => ({
    completed: !0,
    failed: !0,
    decision: !0,
    progress: !1,
    unclassified: !1,
  }),
  u3 = () => ({
    enabled: !0,
    quiet: { enabled: !1, start: "22:00", end: "08:00" },
    mergeSeconds: 30,
    minDurationSeconds: 15,
    multiChannelMode: "primary-fallback",
    events: V4(),
  }),
  X$ = ($) =>
    TJ(
      $.parentBotId
        ? [
            $.channel,
            $.botId,
            $.ownerUserId,
            $.workspace,
            $.parentBotId,
            $.targetRevision,
          ]
        : [$.channel, $.botId, $.ownerUserId, $.workspace],
    );
export function restoredRoute(saved, from, to) {
  if (!saved || typeof saved.enabled !== "boolean") return null;
  const def = u3();
  const validBinding =
    from.workspace === to.workspace &&
    from.ownerUserId &&
    saved.binding === X$(from);
  const quiet = saved.quiet ?? def.quiet;
  if (
    typeof quiet.enabled !== "boolean" ||
    ![quiet.start, quiet.end].every(
      (t) => typeof t === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t),
    ) ||
    quiet.start === quiet.end
  )
    return null;
  return {
    enabled: saved.enabled,
    explicit: true,
    binding: validBinding ? X$(to) : null,
    quiet: { enabled: quiet.enabled, start: quiet.start, end: quiet.end },
    events: Object.fromEntries(
      Object.entries(def.events).map(([k, v]) => [
        k,
        typeof saved.events?.[k] === "boolean" ? saved.events[k] : v,
      ]),
    ),
    mergeSeconds: [0, 30, 60, 120].includes(saved.mergeSeconds)
      ? saved.mergeSeconds
      : def.mergeSeconds,
    minDurationSeconds: [0, 15, 60].includes(saved.minDurationSeconds)
      ? saved.minDurationSeconds
      : def.minDurationSeconds,
    multiChannelMode:
      saved.multiChannelMode === "all" ? "all" : "primary-fallback",
  };
}
export { G4, G$, e$, _$, V4, u3, X$ };
