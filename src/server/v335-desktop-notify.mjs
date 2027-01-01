import { randomBytes } from "node:crypto";
import path from "node:path";
import { clipTextShared, recordRuntimeFault } from "./shared-utils.mjs";

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/u;
const MAX_TRACKED_SESSIONS = 200;
const MAX_DELIVERY_RECORDS_PER_BOT = 40;
const MAX_DEDUP_ENTRIES = 512;
const MAX_PENDING_NOTIFICATIONS = 128;
const SEND_TIMEOUT_MS = 15000;
const DEFAULT_MIN_COMPLETED_DURATION_MS = 15000;
const CHANNEL_PRIORITY = Object.freeze({ weixin: 0, qq: 1 });
const DEFINITE_DELIVERY_REJECTIONS = new Set([
  "owner-conversation-not-ready",
  "qq-not-connected",
  "target-changed",
  "weixin-provider-rejected",
  "weixin-stale-token",
]);

async function sendWithTimeout(send, text) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(Error("desktop-notify-timeout"), { code: "desktop-notify-timeout" }));
    }, SEND_TIMEOUT_MS);
    timer.unref?.();
  });
  try {
    await Promise.race([deadline, send(text, AbortSignal.timeout(SEND_TIMEOUT_MS))]);
  } finally {
    clearTimeout(timer);
  }
}

function clip(value, maxChars = 60) {
  return clipTextShared(value, maxChars, { collapseWhitespace: true });
}

function baseName(dirPath) {
  if (typeof dirPath !== "string" || !dirPath.trim()) return "默认工作区";
  const cleaned = dirPath.trim().replace(/[\\/]+$/u, "");
  return path.basename(cleaned) || cleaned || "默认工作区";
}

function parseMinutes(hhmm) {
  const m = typeof hhmm === "string" ? HHMM_RE.exec(hhmm.trim()) : null;
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Determine whether `nowMs` falls inside a Beijing-time (`Asia/Shanghai`) quiet-hours window. */
export function isInBeijingQuietHours(quiet, nowMs = Date.now()) {
  if (!quiet || quiet.enabled !== true) return false;
  const startMin = parseMinutes(quiet.start);
  const endMin = parseMinutes(quiet.end);
  if (startMin === null || endMin === null || startMin === endMin) return false;

  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(nowMs));
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const curMin = (Number(map.hour) % 24) * 60 + Number(map.minute);
    if (!Number.isFinite(curMin)) return false;
    return startMin < endMin
      ? curMin >= startMin && curMin < endMin
      : curMin >= startMin || curMin < endMin;
  } catch {
    return false;
  }
}

function extractUserPromptText(data) {
  if (!data || typeof data !== "object") return "";
  if (typeof data.text === "string" && data.text.trim()) return data.text;
  const blocks = Array.isArray(data.content)
    ? data.content
    : Array.isArray(data.parts)
      ? data.parts
      : [];
  const texts = [];
  for (const item of blocks) {
    if (typeof item === "string" && item.trim()) texts.push(item.trim());
    else if (
      item &&
      typeof item === "object" &&
      typeof item.text === "string" &&
      item.text.trim()
    ) {
      texts.push(item.text.trim());
    }
  }
  return texts.join(" ");
}

async function recordDelivery(store, channel, botId, entry) {
  if (!store || typeof store.put !== "function") return;
  try {
    const suffix = randomBytes(2).toString("hex");
    const ts = Number.isFinite(entry.createdAt) ? entry.createdAt : Date.now();
    const prefix = `desktop-notify-delivery:${channel}:${botId}:`;
    await store.put(
      `${prefix}${String(ts).padStart(13, "0")}-${suffix}`,
      entry,
    );
    if (
      typeof store.records === "function" &&
      typeof store.putMany === "function"
    ) {
      const all = Object.entries(store.records(prefix));
      if (all.length > MAX_DELIVERY_RECORDS_PER_BOT) {
        all.sort((a, b) => (a[1]?.createdAt ?? 0) - (b[1]?.createdAt ?? 0));
        const staleKeys = all
          .slice(0, all.length - MAX_DELIVERY_RECORDS_PER_BOT)
          .map(([k]) => k);
        await store.putMany([], staleKeys);
      }
    }
  } catch {
    // Non-fatal: delivery journal failures must not crash desktop turns
  }
}

/**
 * Bridges DeepSeek Harness desktop session lifecycle events (`session/event` and `user-questions/request`)
 * to the configured WeChat / QQ owner proactive notification channels while skipping channel-owned turns
 * and subagent sessions to avoid duplicate or noisy alerts.
 */
export function createDesktopNotificationBridge({
  ctx,
  getManager,
  isChannelOwnedSession,
  now = Date.now,
  minCompletedMs = DEFAULT_MIN_COMPLETED_DURATION_MS,
}) {
  const sessions = new Map();
  const lastSentByKey = new Map();
  const recordDedupSent = (dedupKey, ts) => {
    if (lastSentByKey.has(dedupKey)) {
      lastSentByKey.delete(dedupKey);
    } else {
      while (lastSentByKey.size >= MAX_DEDUP_ENTRIES) {
        const oldestKey = lastSentByKey.keys().next().value;
        if (oldestKey === undefined) break;
        lastSentByKey.delete(oldestKey);
      }
    }
    lastSentByKey.set(dedupKey, ts);
  };
  const MAX_PER_SESSION_KEYS = 256;
  const addBoundedSet = (set, key) => {
    if (set.has(key)) set.delete(key);
    else if (set.size >= MAX_PER_SESSION_KEYS) {
      const oldest = set.keys().next().value;
      if (oldest !== undefined) set.delete(oldest);
    }
    set.add(key);
  };
  let queue = Promise.resolve();
  let pending = 0;
  let disposed = false;

  const getState = (sessionId) => {
    let st = sessions.get(sessionId);
    if (!st) {
      if (sessions.size >= MAX_TRACKED_SESSIONS) {
        const oldest = sessions.keys().next().value;
        if (oldest !== undefined) sessions.delete(oldest);
      }
      st = {
        turn: null,
        turnStartedAt: null,
        usedTools: false,
        promptSnippet: "",
        title: "",
        cwd: "",
        isChannelOriginated: false,
        notifiedTurns: new Set(),
        notifiedApprovals: new Set(),
        notifiedQuestions: new Set(),
      };
      sessions.set(sessionId, st);
    }
    return st;
  };

  const sessionMetaLabel = (session, state, sessionId) => {
    const wsLabel = baseName(
      state.cwd || session?.header?.cwd || session?.cwd || "",
    );
    if (!state.title && typeof session?.ownEvents === "function") {
      try {
        const events = session.ownEvents();
        if (Array.isArray(events)) {
          const minIdx = Math.max(0, events.length - 80);
          for (let i = events.length - 1; i >= minIdx; i -= 1) {
            const ev = events[i];
            if (
              ev?.type === "session/title" &&
              typeof ev.data?.title === "string" &&
              ev.data.title.trim()
            ) {
              state.title = ev.data.title.trim();
              break;
            }
          }
        }
      } catch {}
    }
    const rawTitle =
      state.title ||
      session?.projections?.values?.title ||
      session?.header?.title ||
      session?.title ||
      clip(state.promptSnippet, 22) ||
      "";
    const sLabel = clip(rawTitle, 28) || sessionId.slice(0, 8);
    return { wsLabel, sLabel };
  };

  async function dispatch(
    eventKind,
    { sessionId, text, targetAlias, elapsedMs = Infinity, usedTools = false },
    snapshotTargets,
  ) {
    if (disposed) return;
    const manager = getManager?.();
    if (!manager || typeof manager.desktopNotifyTargets !== "function") return;

    // Each opted-in account receives its own copy. Other accounts share one fallback chain.
    let primaryDone=false;
    const alias = targetAlias || "桌面任务通知";

    for (const original of snapshotTargets) {
      if (disposed) return;
      try {
        const { channel, botId } = original;
        const target = typeof manager.desktopNotifyTarget === "function"
          ? manager.desktopNotifyTarget(channel, botId)
          : manager.desktopNotifyTargets()?.find((t) => t.channel === channel && t.botId === botId);
        const skip = (reason) => recordDelivery(original.store, channel, botId, {
          channel, botId, targetAlias: alias, status: "SKIPPED", reason,
          eventKind, sessionId, createdAt: now(),
        });
        if (target?.channel !== channel || target?.botId !== botId) {
          await skip("desktop-notify-route-unavailable");
          continue;
        }
        if (
          target.ownerUserId !== original.ownerUserId ||
          target.workspace !== original.workspace ||
          target.route?.binding !== original.binding
        ) {
          await skip("desktop-notify-identity-changed");
          continue;
        }
        if (!target.route?.enabled || !target.route.bound || target.route.events?.[eventKind] === false) {
          await skip("desktop-notify-route-unavailable");
          continue;
        }
        const broadcastAll=target.route.multiChannelMode==="all";
        if(!broadcastAll && primaryDone) continue;
        const { ready, route, send, store } = target;
        const minMs = Number.isFinite(route.minDurationSeconds)
          ? route.minDurationSeconds * 1000
          : minCompletedMs;
        if (
          eventKind === "completed" &&
          !usedTools &&
          minMs > 0 &&
          Number.isFinite(elapsedMs) &&
          elapsedMs < minMs
        ) {
          await skip("desktop-notify-duration");
          if (!broadcastAll) primaryDone=true;
          continue;
        }
        const ts = now();
        const dedupKey = `${channel}:${botId}:${sessionId}:${eventKind}`;
        const mergeMs = eventKind!=="decision" && eventKind!=="failed" && Number.isFinite(route.mergeSeconds)
          ? route.mergeSeconds * 1000
          : 0;
        const prevTs = lastSentByKey.get(dedupKey);
        if (mergeMs > 0 && Number.isFinite(prevTs) && ts - prevTs < mergeMs) {
          await recordDelivery(store, channel, botId, {
            channel,
            botId,
            targetAlias: alias,
            status: "SUPERSEDED",
            reason: "merged-into-newer-update",
            eventKind,
            sessionId,
            createdAt: ts,
          });
          if (!broadcastAll) primaryDone=true;
          continue;
        }

        if (isInBeijingQuietHours(route.quiet, ts)) {
          await recordDelivery(store, channel, botId, {
            channel,
            botId,
            targetAlias: alias,
            status: "SKIPPED",
            reason: "desktop-notify-quiet-hours",
            eventKind,
            sessionId,
            createdAt: ts,
          });
          if (!broadcastAll) primaryDone=true;
          continue;
        }

        if (!ready || typeof send !== "function") {
          await recordDelivery(store, channel, botId, {
            channel,
            botId,
            targetAlias: alias,
            status: "NOT_READY",
            reason:
              channel === "weixin"
                ? "owner-conversation-not-ready"
                : "qq-not-connected",
            eventKind,
            sessionId,
            createdAt: ts,
          });
          continue;
        }

        try {
          await sendWithTimeout(send, text);
          recordDedupSent(dedupKey, ts);
          await recordDelivery(store, channel, botId, {
            channel,
            botId,
            targetAlias: alias,
            status: "SENT",
            eventKind,
            sessionId,
            createdAt: ts,
          });
          if (!broadcastAll) primaryDone=true;
        } catch (err) {
          const code =
            typeof err?.code === "string" && err.code
              ? err.code
              : "delivery-check-failed";
          const definiteRejection = DEFINITE_DELIVERY_REJECTIONS.has(code);
          const status = definiteRejection ? "REJECTED" : "UNKNOWN";
          await recordDelivery(store, channel, botId, {
            channel,
            botId,
            targetAlias: alias,
            status,
            reason: code,
            eventKind,
            sessionId,
            createdAt: ts,
          });
          // Never fallback on UNKNOWN to prevent duplicate notifications when delivery may still succeed.
          if (!broadcastAll && !definiteRejection) primaryDone=true;
        }
      } catch {
        // Isolate per-target errors so remaining targets/channels are unaffected.
      }
    }
  }

  function enqueue(eventKind, payload) {
    if (disposed || pending >= MAX_PENDING_NOTIFICATIONS) return;
    const targets = getManager?.()?.desktopNotifyTargets?.();
    if (!Array.isArray(targets)) return;
    const snapshotTargets = targets
      .filter((t) => t?.route?.enabled && t.route.bound && t.route.events?.[eventKind] !== false)
      .map(({ channel, botId, ownerUserId, workspace, route, store }) => ({
        channel, botId, ownerUserId, workspace, binding: route.binding, store,
      }))
      .sort((a, b) => (CHANNEL_PRIORITY[a.channel] ?? 9) - (CHANNEL_PRIORITY[b.channel] ?? 9));
    if (!snapshotTargets.length) return;
    pending++;
    queue = queue.then(() => dispatch(eventKind, payload, snapshotTargets))
      .catch((err) => recordRuntimeFault("desktop-notify:dispatch", err))
      .finally(() => { pending--; });
  }

  function observeEvent(session, event) {
    if (disposed || !event || typeof event !== "object") return;
    if (
      session?.header?.origin === "subagent" ||
      session?.origin === "subagent"
    )
      return;
    const sessionId = session?.id ?? session?.header?.id;
    if (typeof sessionId !== "string" || !sessionId) return;

    const st = getState(sessionId);
    if (typeof (session?.header?.cwd || session?.cwd) === "string") {
      st.cwd = session?.header?.cwd || session?.cwd;
    }
    const maybeTitle =
      session?.projections?.values?.title ||
      session?.header?.title ||
      session?.title;
    if (typeof maybeTitle === "string" && maybeTitle.trim()) {
      st.title = maybeTitle.trim();
    }

    if (event.type === "session/title") {
      const t =
        typeof event.data?.title === "string" ? event.data.title.trim() : "";
      if (t) st.title = t;
      return;
    }

    if (event.type === "turn/start") {
      st.turn = Number.isInteger(event.data?.turn) ? event.data.turn : st.turn;
      st.turnStartedAt = Number.isFinite(event.time) ? event.time : now();
      st.usedTools = false;
      st.isChannelOriginated = Boolean(isChannelOwnedSession?.(sessionId));
      return;
    }

    if (
      event.type === "tool/call" ||
      event.type === "tool/code-dispatch-start" ||
      event.type === "approval/decided"
    ) {
      st.usedTools = true;
      return;
    }

    if (event.type === "user/message") {
      if (
        isChannelOwnedSession?.(sessionId) ||
        Boolean(event.data?.source?.channelOrigin)
      ) {
        st.isChannelOriginated = true;
      } else {
        const srcKind = event.data?.source?.kind;
        if (!srcKind || srcKind === "user") {
          const txt = clip(extractUserPromptText(event.data), 48);
          if (txt) st.promptSnippet = txt;
        }
      }
      return;
    }

    if (event.type === "approval/asked") {
      st.usedTools = true;
      if (st.isChannelOriginated || isChannelOwnedSession?.(sessionId)) return;
      const approvalId =
        event.data?.id ?? event.data?.approvalId ?? event.data?.callId;
      if (approvalId && st.notifiedApprovals.has(approvalId)) return;
      if (approvalId) addBoundedSet(st.notifiedApprovals, approvalId);
      const toolName =
        clip(event.data?.toolName || event.data?.name || "工具操作", 36) ||
        "工具操作";
      const { wsLabel, sLabel } = sessionMetaLabel(session, st, sessionId);
      const text = `[DSH 待确认] 需审批「${toolName}」\n${wsLabel} · ${sLabel}（回桌面端确认）`;
      enqueue("decision", { sessionId, text, targetAlias: "桌面任务待审批" });
      return;
    }

    if (event.type === "turn/end") {
      const turnStartedAt = st.turnStartedAt;
      const usedTools = st.usedTools;
      st.turnStartedAt = null;
      st.usedTools = false;
      if (st.isChannelOriginated || isChannelOwnedSession?.(sessionId)) {
        st.promptSnippet = "";
        return;
      }
      const turnNum = Number.isInteger(event.data?.turn)
        ? event.data.turn
        : st.turn;
      const turnKey = turnNum ?? `seq-${event.seq ?? now()}`;
      if (st.notifiedTurns.has(turnKey)) {
        st.promptSnippet = "";
        return;
      }
      addBoundedSet(st.notifiedTurns, turnKey);

      const kind = event.data?.reason?.kind;
      const { wsLabel, sLabel } = sessionMetaLabel(session, st, sessionId);
      if (kind === "completed") {
        const endTs = Number.isFinite(event.time) ? event.time : now();
        const elapsedMs = Number.isFinite(turnStartedAt)
          ? Math.max(0, endTs - turnStartedAt)
          : Infinity;
        const reqLine = st.promptSnippet ? `\n请求：${st.promptSnippet}` : "";
        const text = `[DSH 任务完成] ${wsLabel} · ${sLabel}${reqLine}`;
        enqueue("completed", {
          sessionId,
          text,
          targetAlias: "桌面任务完成",
          elapsedMs,
          usedTools,
        });
      } else if (
        kind === "error" ||
        kind === "blocked" ||
        kind === "max-tokens"
      ) {
        const rawErr = kind==="max-tokens" ? "达到最大输出长度上限，任务已暂停" :
          kind==="blocked" ? "任务受阻，请在桌面端查看" : /rate limit hit/i.test(event.data?.reason?.error?.message??"") ? "请求受限（rate limit hit）" : "请在桌面端查看失败详情";
        const errLine = rawErr ? `\n原因：${clip(String(rawErr), 80)}` : "";
        const text = `[DSH 任务失败] ${wsLabel} · ${sLabel}${errLine}`;
        enqueue("failed", { sessionId, text, targetAlias: "桌面任务失败" });
      }
      st.promptSnippet = "";
    }
  }

  function observeQuestion(request) {
    if (disposed || !request || typeof request !== "object") return;
    const session = request.agent?.session;
    if (
      !session ||
      session?.header?.origin === "subagent" ||
      session?.origin === "subagent"
    )
      return;
    const sessionId = session.id ?? session.header?.id;
    if (typeof sessionId !== "string" || !sessionId) return;
    const st = getState(sessionId);
    if (st.isChannelOriginated || isChannelOwnedSession?.(sessionId)) return;

    const qKey =
      request.wait?.callId ||
      request.callId ||
      (Array.isArray(request.questions)
        ? request.questions[0]?.question
        : null) ||
      "";
    if (qKey && st.notifiedQuestions.has(qKey)) return;
    if (qKey) addBoundedSet(st.notifiedQuestions, qKey);

    const firstQ = Array.isArray(request.questions)
      ? request.questions[0]
      : null;
    const qText = clip(firstQ?.question || firstQ?.header || "", 60);
    const { wsLabel, sLabel } = sessionMetaLabel(session, st, sessionId);
    const text = `[DSH 待回答] ${wsLabel} · ${sLabel}${qText ? `\n问题：${qText}` : ""}`;
    enqueue("decision", { sessionId, text, targetAlias: "桌面任务待回答" });
  }

  const disposers = [];
  if (typeof ctx?.on === "function") {
    const offSession = ctx.on(
      "session/event",
      (session, event) => {
        try {
          observeEvent(session, event);
        } catch (err) {
          recordRuntimeFault("desktop-notify:observeEvent", err);
        }
      },
      { global: true },
    );
    if (typeof offSession === "function") disposers.push(offSession);

    const offQuestion = ctx.on(
      "user-questions/request",
      (request, next) => {
        try {
          observeQuestion(request);
        } catch (err) {
          recordRuntimeFault("desktop-notify:observeQuestion", err);
        }
        return next();
      },
      { global: true },
    );
    if (typeof offQuestion === "function") disposers.push(offQuestion);
  }

  return {
    observeEvent,
    observeQuestion,
    flush: () => queue,
    dispose() {
      disposed = true;
      for (const off of disposers.splice(0)) {
        try {
          off();
        } catch {}
      }
      sessions.clear();
      lastSentByKey.clear();
    },
  };
}
