/**
 * Inbound/outbound session routing & queueing bridge
 */
import { randomUUID, createHash } from "node:crypto";
import { lstatSync, readdirSync, unlinkSync } from "node:fs";
import {
  lstat as lstatAsync,
  mkdir as mkdirAsync,
  readdir as readdirAsync,
  realpath as realpathAsync,
  unlink as unlinkAsync,
  writeFile as writeFileAsync,
} from "node:fs/promises";
import {
  basename as M5,
  isAbsolute as JJ,
  join as joinPath,
  relative as relativePath,
} from "node:path";
import { recordRuntimeFault, sameLocalPath } from "./shared-utils.mjs";
import {
  MAX_OUTBOUND_ARTIFACT_BYTES,
  clipText,
  saveTaskStatus,
} from "./v331-features.mjs";
import {
  formatMobileReplyText,
  startLongTaskNoticeTimer,
} from "./v340-features.mjs";
import { storedSharedWorkspace } from "./shared-workspace.mjs";
import { I$, T2, f5, m0, u, y$ } from "./harness-core.mjs";
import { E3, F3, K3, S, f, i2, i6, l$, w2 } from "./session-storage.mjs";

function l($, J) {
  return sameLocalPath($, J);
}
function formatMultiArtifactSummary(items) {
  if (!Array.isArray(items) || items.length < 2) return "";
  let submitted = 0,
    fallback = 0,
    failed = 0;
  const problemFiles = [];
  for (const item of items) {
    if (item?.status === "submitted") submitted += 1;
    else if (item?.status === "fallback") {
      fallback += 1;
      if (item.fileName) problemFiles.push(item.fileName);
    } else {
      failed += 1;
      if (item?.fileName) problemFiles.push(item.fileName);
    }
  }
  if (fallback === 0 && failed === 0)
    return `📎 附件回传汇总：共 ${items.length} 份，全部已提交。`;
  const parts = [];
  if (submitted > 0) parts.push(`已提交 ${submitted} 份`);
  if (fallback > 0) parts.push(`桌面端查看 ${fallback} 份`);
  if (failed > 0) parts.push(`未确认 ${failed} 份`);
  const listed = problemFiles.slice(0, 5).join("、");
  const suffix = problemFiles.length > 5 ? " 等" : "";
  const detail = listed ? `；待桌面端查看：${listed}${suffix}` : "";
  return `📎 附件回传汇总：共 ${items.length} 份（${parts.join("，")}）${detail}`;
}
function formatLongReplySummary(text, fileName) {
  const rawLines = String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2);
  const preview = clipText(rawLines.join("\n"), 220);
  const notice = `📄 完整内容已整理为附件「${fileName}」发送，可直接打开阅读。`;
  return preview ? `${preview}\n\n${notice}` : notice;
}
const GENERATED_REPLY_FILE_RE = /^reply-\d+(?:-[a-f0-9]{6,16})?\.md$/i;
async function assertSafeReplyArchiveDirAsync(workspaceDir, replyDir) {
  let exists = false;
  try {
    const st = await lstatAsync(replyDir);
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw I$(
        "artifact-outside-workspace",
        "归档目录不可为符号链接或非目录。",
      );
    }
    exists = true;
  } catch (err) {
    if (err?.code !== "ENOENT") throw err;
  }
  if (!exists) {
    await mkdirAsync(replyDir, { recursive: true });
    const createdStat = await lstatAsync(replyDir);
    if (createdStat.isSymbolicLink() || !createdStat.isDirectory()) {
      throw I$(
        "artifact-outside-workspace",
        "归档目录不可为符号链接或非目录。",
      );
    }
  }
  const realWs = await realpathAsync(workspaceDir);
  const realDir = await realpathAsync(replyDir);
  const rel = relativePath(realWs, realDir);
  if (!rel || rel === "." || rel.startsWith("..") || JJ(rel)) {
    throw I$("artifact-outside-workspace", "归档目录超出工作区范围。");
  }
}
async function pruneReplyArchiveDirAsync(replyDir, maxKeep = 20) {
  try {
    const dirStat = await lstatAsync(replyDir);
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return;
    const names = (await readdirAsync(replyDir)).filter((name) =>
      GENERATED_REPLY_FILE_RE.test(name),
    );
    const entries = (
      await Promise.all(
        names.map(async (name) => {
          const fullPath = joinPath(replyDir, name);
          try {
            const st = await lstatAsync(fullPath);
            if (!st.isFile() || st.isSymbolicLink()) return null;
            return { name, fullPath, mtimeMs: st.mtimeMs };
          } catch {
            return null;
          }
        }),
      )
    )
      .filter(Boolean)
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
    for (const stale of entries.slice(Math.max(0, maxKeep))) {
      try {
        await unlinkAsync(stale.fullPath);
      } catch {}
    }
  } catch (err) {
    if (err?.code !== "ENOENT") {
      recordRuntimeFault("session-bridge:prune-reply-archive", err);
    }
  }
}
function pruneReplyArchiveDir(replyDir, maxKeep = 20) {
  try {
    const dirStat = lstatSync(replyDir);
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return;
    const entries = readdirSync(replyDir)
      .filter((name) => GENERATED_REPLY_FILE_RE.test(name))
      .map((name) => {
        const fullPath = joinPath(replyDir, name);
        try {
          const st = lstatSync(fullPath);
          if (!st.isFile() || st.isSymbolicLink()) return null;
          return { name, fullPath, mtimeMs: st.mtimeMs };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
    for (const stale of entries.slice(Math.max(0, maxKeep))) {
      try {
        unlinkSync(stale.fullPath);
      } catch {}
    }
  } catch (err) {
    if (err?.code !== "ENOENT") {
      recordRuntimeFault("session-bridge:prune-reply-archive", err);
    }
  }
}
var I1 = ($) => Object.assign(Error($), { code: $ });
async function y1({
  store,
  harness,
  key,
  workspace,
  signal,
  verify = async () => {},
}) {
  const binding = store.binding(key);
  if (!binding?.sessionId) return null;
  const shared = storedSharedWorkspace(store, null);
  const configured = binding.configuredWorkspace ?? binding.workspace;
  if (
    !l(configured, workspace) &&
    (!shared || !(await m0(configured, workspace)))
  )
    throw I1("workspace-changed-needs-adoption");

  const hasInspection = typeof harness.inspectBoundSession === "function";
  const live = hasInspection
    ? await harness.inspectBoundSession(binding.sessionId, { signal })
    : binding;
  if (
    live?.sessionId !== binding.sessionId ||
    typeof live.workspace !== "string" ||
    !JJ(live.workspace) ||
    !live.workspace.trim() ||
    live.workspace.length > 4096
  )
    throw I1("session-workspace-changed");
  if (
    shared &&
    !l(live.workspace, workspace) &&
    !(await m0(live.workspace, workspace))
  )
    throw I1("workspace-changed-needs-adoption");
  if (!hasInspection && typeof harness.assertSessionWorkspace === "function") {
    await harness.assertSessionWorkspace(binding.sessionId, live.workspace, {
      signal,
    });
  }
  signal?.throwIfAborted();
  await verify();
  if (JSON.stringify(store.binding(key)) !== JSON.stringify(binding))
    throw I1("session-busy");
  if (!hasInspection) return binding;
  const current = {
    sessionId: binding.sessionId,
    workspace: shared ? workspace : live.workspace,
    ...(!shared && !l(live.workspace, workspace)
      ? { configuredWorkspace: workspace }
      : {}),
  };
  if (JSON.stringify(binding) !== JSON.stringify(current))
    await store.synchronizeBinding(key, binding, current);
  signal?.throwIfAborted();
  await verify();
  if (JSON.stringify(store.binding(key)) !== JSON.stringify(current))
    throw I1("session-busy");
  return current;
}
var ZJ = [
  "qq.com",
  "qq.com.cn",
  "qpic.cn",
  "myqcloud.com",
  "gtimg.com",
  "wechat.com",
];
function h1($, J = ZJ) {
  if (typeof $ !== "string" || !$.trim() || $.length > 4096) return null;
  let Z = $.startsWith("//") ? `https:${$}` : $.trim(),
    N;
  try {
    N = new URL(Z);
  } catch {
    return null;
  }
  let Y = N.hostname.toLowerCase().replace(/\.$/u, "");
  if (
    N.protocol !== "https:" ||
    (N.port && N.port !== "443") ||
    N.username ||
    N.password
  )
    return null;
  if (!J.some((_) => Y === _ || Y.endsWith(`.${_}`))) return null;
  return N.toString();
}
async function i$(
  $,
  {
    signal: J,
    maxBytes: Z = 15728640,
    timeoutMs: N = 20000,
    fetchImpl: Y = fetch,
  } = {},
) {
  let _ = AbortSignal.timeout(N),
    X = J ? AbortSignal.any([J, _]) : _,
    G = await Y($, { method: "GET", redirect: "error", signal: X });
  if (!G.ok)
    throw Object.assign(Error("media-http-error"), {
      code: "media-http-error",
      status: G.status,
    });
  let U = Number(G.headers?.get?.("content-length"));
  if (Number.isFinite(U) && U > Z)
    throw Object.assign(Error("image-too-large"), { code: "image-too-large" });
  if (!G.body) {
    let L = Buffer.from(await G.arrayBuffer());
    if (L.length > Z)
      throw Object.assign(Error("image-too-large"), {
        code: "image-too-large",
      });
    return L;
  }
  let V = [],
    Q = 0;
  for await (let L of G.body) {
    X.throwIfAborted();
    let H = Buffer.isBuffer(L) ? L : Buffer.from(L);
    if (((Q += H.length), Q > Z))
      throw Object.assign(Error("image-too-large"), {
        code: "image-too-large",
      });
    V.push(H);
  }
  return Buffer.concat(V, Q);
}
function v1($) {
  if (typeof $ !== "string") return "";
  let J = $.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/gu, " ").trim();
  return J ? Array.from(J).slice(0, 1000).join("") : "";
}
function A3($) {
  switch ($) {
    case "voice":
      return "未能识别这条语音，请发文字或在微信/QQ开启语音转文字后重试。";
    case "image":
      return "暂无法直接读取这张加密图片，请附带文字说明或在桌面端发送。";
    case "video":
      return "暂不支持解析视频消息，请发文字说明或在桌面端处理。";
    case "file":
      return "暂无法直接读取加密文件，请发文字说明或放到工作区查看。";
    default:
      return "暂不支持解析此类消息，请发送文字继续对话。";
  }
}
var A$ = ($) =>
    typeof $ === "string" && $.trim().length > 0 && $.length <= 4096,
  V0 = ($) => Object.assign(Error($), { code: $ });
function Q0($) {
  return l$([$.channel, $.botId, $.scope, $.conversationId, $.senderId]);
}
function g0($, J, shared = false) {
  return (
    Boolean($?.sessionId) &&
    (!l($.configuredWorkspace ?? $.workspace, J) ||
      (shared && !l($.workspace, J)))
  );
}
function N$($, J) {
  if ($.scope === "direct")
    return (
      A$(J?.ownerId) &&
      $.senderId === J.ownerId &&
      $.conversationId === $.senderId
    );
  if ($.scope !== "group" || $.mentioned !== !0) return !1;
  let Z = J?.groups?.[$.conversationId];
  return Array.isArray(Z?.ownerIds) && Z.ownerIds.includes($.senderId);
}
function YJ($) {
  let J = typeof $?.text === "string" && $.text.trim().length > 0,
    Z =
      typeof $?.unsupportedMedia === "string" && $.unsupportedMedia.length > 0,
    F =
      (Array.isArray($?.files) && $.files.length > 0) ||
      (Array.isArray($?.images) && $.images.length > 0);
  return Boolean(
    $ &&
    ["weixin", "qq"].includes($.channel) &&
    ["direct", "group"].includes($.scope) &&
    [$.botId, $.conversationId, $.senderId, $.messageId].every(A$) &&
    (J || Z || F) &&
    $.senderIsBot !== !0,
  );
}
function C$($, J) {
  return new Promise((Z, N) => {
    let Y = Promise.resolve($);
    if (J.aborted) {
      (Y.catch(() => {}), N(J.reason));
      return;
    }
    let _ = () => N(J.reason ?? V0("timeout"));
    (J.addEventListener("abort", _, { once: !0 }),
      Y.then(Z, N).finally(() => J.removeEventListener("abort", _)));
  });
}
var j$ = ($) => {
  if (!$) return !1;
  let J = $.codePointAt(0);
  return (
    J === 8205 ||
    J === 65038 ||
    J === 65039 ||
    (J >= 127995 && J <= 127999) ||
    (J >= 768 && J <= 879)
  );
};
function S3($, J = 2000) {
  if (typeof $ !== "string" || !Number.isInteger(J) || J < 1)
    throw V0("text-invalid");
  let Z = Array.from($),
    N = [];
  if (!Z.length) return N;
  if (Z.length <= J) return [$];
  let Y = 0;
  while (Y < Z.length) {
    if (Z.length - Y <= J) {
      N.push(Z.slice(Y).join(""));
      break;
    }
    let _ = Y + J;
    while (_ > Y + 1 && j$(Z[_])) _--;
    if (J >= 20) {
      let X = Y + Math.floor(J * 0.55),
        G = -1;
      for (let U = _; U > X + 4; U--)
        if (
          Z[U - 1] ===
            `
` &&
          Z[U - 2] === "`" &&
          Z[U - 3] === "`" &&
          Z[U - 4] === "`" &&
          Z[U - 5] ===
            `
` &&
          !j$(Z[U])
        ) {
          G = U;
          break;
        }
      if (G === -1) {
        for (let U = _; U > X; U--)
          if (
            Z[U - 2] ===
              `
` &&
            Z[U - 1] ===
              `
` &&
            !j$(Z[U])
          ) {
            G = U;
            break;
          }
      }
      if (G === -1) {
        for (let U = _; U > X; U--)
          if (
            Z[U - 1] ===
              `
` &&
            !j$(Z[U])
          ) {
            G = U;
            break;
          }
      }
      if (G === -1) {
        for (let U = _; U > X; U--)
          if ("。！？；.!?;".includes(Z[U - 1]) && !j$(Z[U])) {
            G = U;
            break;
          }
      }
      if (G === -1) {
        for (let U = _; U > X; U--)
          if ("，、, \t".includes(Z[U - 1]) && !j$(Z[U])) {
            G = U;
            break;
          }
      }
      if (G > Y) _ = G;
    }
    (N.push(Z.slice(Y, _).join("")), (Y = _));
  }
  return N;
}
// All channels of a profile share one store, even when their bridges differ.
const activeSessions = new WeakMap();
function reserveSession(store, sessionId) {
  let sessions = activeSessions.get(store);
  if (!sessions) activeSessions.set(store, (sessions = new Set()));
  if (sessions.has(sessionId)) throw V0("session-in-use");
  sessions.add(sessionId);
  return () => sessions.delete(sessionId);
}

class n$ {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y;
  #H;
  #z;
  #L;
  #X;
  #U;
  #V;
  #O;
  #G;
  #rtState;
  #longNoticeMs = 0;
  #hiddenSession = () => !1;
  #longReplyAsFile = () => !1;
  #primedPrefixes = new Map();
  #lastWarning = new Map();
  async #warnOnce(msg, reason, signal) {
    const now = this.#V(),
      key = Q0(msg) + ":" + reason;
    if (now - (this.#lastWarning.get(key) ?? -Infinity) < 60000) return;
    if (this.#lastWarning.size >= 128)
      this.#lastWarning.delete(this.#lastWarning.keys().next().value);
    this.#lastWarning.set(key, now);
    const text =
      reason === "rate-limited"
        ? "消息发送较快，请稍等一分钟再试。"
        : "这条消息过长，请分段发送或作为文件发送。";
    await this.#F(msg, text, signal).catch(() => {});
  }
  #K = new Map();
  #B = new Map();
  #W = new Map();
  #D = new i2();
  #E = new Map();
  constructor({
    store: $,
    harness: J,
    send: Z,
    policy: N,
    workspace: Y,
    switchWorkspace: _ = null,
    model: X = () => null,
    preset: G = () => null,
    promptPrefix: U = () => "",
    timeoutMs: V = 600000,
    sendTimeoutMs: Q = 15000,
    maxPerMinute: L = 10,
    now: H = Date.now,
    typing: z = null,
    sendFile: D = null,
    runtimeState: RS = null,
    longTaskNoticeMs: LT = 0,
    hiddenSession: HS = null,
    longReplyAsFile: LRF = null,
  }) {
    if (
      !$ ||
      !J ||
      typeof Z !== "function" ||
      typeof N !== "function" ||
      typeof Y !== "function"
    )
      throw TypeError("Session bridge dependencies are required");
    if (
      !Number.isInteger(V) ||
      V < 1 ||
      !Number.isInteger(Q) ||
      Q < 1 ||
      !Number.isInteger(L) ||
      L < 1
    )
      throw TypeError("Invalid bridge limits");
    ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#Z = N),
      (this.#_ = Y),
      (this.#Q = _),
      (this.#Y = X),
      (this.#H = G),
      (this.#z = U),
      (this.#L = V),
      (this.#X = Q),
      (this.#U = L),
      (this.#V = H),
      (this.#O = typeof z === "function" ? z : null),
      (this.#G = typeof D === "function" ? D : null),
      (this.#rtState = typeof RS === "function" ? RS : null),
      (this.#longNoticeMs = Number.isFinite(LT) && LT > 0 ? LT : 0),
      (this.#hiddenSession = typeof HS === "function" ? HS : () => !1),
      (this.#longReplyAsFile = typeof LRF === "function" ? LRF : () => !1));
  }
  #j($, J) {
    let N = (this.#K.get($) ?? Promise.resolve()).catch(() => {}).then(J);
    return (
      this.#K.set($, N),
      N.finally(() => {
        if (this.#K.get($) === N) this.#K.delete($);
      })
    );
  }
  transitionBinding($, J) {
    let Z = Q0($);
    if (this.#K.has(Z) || this.#W.has(Z) || this.#D.hasPending(Z))
      throw V0("session-busy");
    return this.#j(Z, () => J(Z));
  }
  async accept($, J) {
    let Z = await this.enqueue($, J);
    return Z.task ? Z.task : Z.result;
  }
  async enqueue($, { signal: J } = {}) {
    if (!YJ($))
      return { result: { status: "ignored", reason: "invalid-message" } };
    const routeKey = Q0($),
      question = this.#W.get(routeKey);
    const ticket = {
      question,
      index: question?.index,
      presented: question?.presented,
      approval: this.#D.currentApproval(routeKey),
    };
    if (!N$($, await this.#Z($)))
      return { result: { status: "ignored", reason: "not-authorized" } };
    let Z = Q0($),
      N = l$([$.channel, $.botId, $.scope, $.conversationId, $.messageId]);
    if (!(await this.#$.claim(N, { channel: $.channel, botId: $.botId })))
      return { result: { status: "ignored", reason: "duplicate" } };
    if (($.text?.length ?? 0) > 20000) {
      await this.#$.finish(N, "too-long");
      await this.#warnOnce($, "too-long", J);
      return { result: { status: "ignored", reason: "too-long" } };
    }
    let Y = this.#W.get(Z);
    if (ticket.question && ticket.question !== Y) {
      await this.#$.finish(N, "interaction");
      return { result: { status: "ignored", reason: "question-changed" } };
    }
    if (Y)
      return {
        task: this.#P(Z, Y, $, J, ticket)
          .then(async () => {
            return (
              await this.#$.finish(N, "interaction"),
              { status: "interaction" }
            );
          })
          .catch(async () => {
            return (
              await this.#$
                .finish(N, "failed", {
                  reason: "interaction-failed",
                  phase: "interaction",
                })
                .catch(() => {}),
              { status: "failed", reason: "interaction-failed" }
            );
          }),
      };
    if (ticket.approval !== this.#D.currentApproval(Z)) {
      await this.#$.finish(N, "interaction");
      return { result: { status: "ignored", reason: "approval-changed" } };
    }
    let _ = this.#D.claimReply({
      key: Z,
      actor: $.senderId,
      text: $.text,
      send: (V) => this.#F($, V, J, this.#E.get(Z)?.validate),
    });
    if (_)
      return {
        task: _.process()
          .then(async () => {
            return (
              await this.#$.finish(N, "interaction"),
              { status: "interaction" }
            );
          })
          .catch(async () => {
            return (
              await this.#$
                .finish(N, "failed", {
                  reason: "interaction-failed",
                  phase: "interaction",
                })
                .catch(() => {}),
              { status: "failed", reason: "interaction-failed" }
            );
          }),
      };
    let X = this.#V(),
      G = (this.#B.get(Z) ?? []).filter((V) => X - V < 60000 && V <= X);
    if (G.length >= this.#U)
      return (
        await this.#$.finish(N, "rate-limited"),
        await this.#warnOnce($, "rate-limited", J),
        { result: { status: "ignored", reason: "rate-limited" } }
      );
    if ((G.push(X), this.#B.set(Z, G), this.#B.size > 64)) {
      for (let [V, Q] of this.#B)
        if (V !== Z && Q.every((L) => X - L >= 60000)) this.#B.delete(V);
    }
    return { task: this.#j(Z, () => this.#f($, Z, N, J)) };
  }
  async #F($, J, Z, validate) {
    for (let N of S3(J, $.channel === "weixin" ? 1800 : 2000))
      (Z?.throwIfAborted(),
        await validate?.(),
        this.#$.verify(),
        await u((Y) => this.#N($, N, Y), { signal: Z, timeoutMs: this.#X }));
  }
  async #A($, J, Z, N, validate) {
    await validate();
    if (Z?.sessionId && Z.sessionId !== this.#E.get($)?.sessionId)
      throw V0("session-workspace-changed");
    if (Z?.kind === "approval") {
      await this.#D.handleRequested(Z, {
        key: $,
        actor: J.senderId,
        send: (X) => this.#F(J, X, N, validate),
        validate,
      });
      return;
    }
    if (Z?.kind !== "question" || typeof Z.respond !== "function") return;
    let Y = Z.payload?.questions;
    if (
      Z.recovered ||
      this.#W.has($) ||
      !Array.isArray(Y) ||
      !Y.length ||
      Y.some((X) => !K3(X))
    ) {
      await Z.respond({
        ok: !1,
        error: {
          code: "cancelled",
          message: "The question could not be safely routed.",
          details: {},
        },
      });
      return;
    }
    let _ = {
      interaction: Z,
      validate,
      questions: Y,
      index: 0,
      answers: [],
      presented: !1,
      submitting: !1,
      tail: Promise.resolve(),
    };
    (this.#W.set($, _), await this.#S($, _, J, N));
  }
  async #S($, J, Z, N) {
    J.presented = !1;
    let Y = F3(J.questions[J.index], J.index, J.questions.length);
    if ((await this.#F(Z, Y, N, J.validate), this.#W.get($) === J))
      J.presented = !0;
  }
  #P($, J, Z, N, ticket) {
    let Y = ticket.presented,
      _ = J.tail
        .catch(() => {})
        .then(async () => {
          if (this.#W.get($) !== J || J.submitting) return;
          await J.validate();
          if (ticket.question !== J || ticket.index !== J.index || !Y) {
            await this.#F(
              Z,
              "题目已经更新，请看清当前问题后重新回答。",
              N,
              J.validate,
            );
            return;
          }
          let X = typeof Z.text === "string" ? Z.text.trim() : "";
          if (!X || !Y || !J.presented) {
            if (!J.presented) await this.#S($, J, Z, N);
            return;
          }
          if (
            ((J.presented = !1),
            J.answers.push(E3(J.questions[J.index], X)),
            J.index++,
            J.index < J.questions.length)
          )
            return this.#S($, J, Z, N);
          J.submitting = !0;
          try {
            await J.validate();
            if (
              (await J.interaction.respond({
                ok: !0,
                value: {
                  sessionId: J.interaction.sessionId,
                  answer: { answers: J.answers },
                },
              }),
              this.#W.get($) === J)
            )
              this.#W.delete($);
          } catch (G) {
            if (
              ((J.submitting = !1),
              J.index--,
              J.answers.pop(),
              this.#W.get($) === J)
            )
              await this.#S($, J, Z, N);
            throw G;
          }
        });
    return ((J.tail = _), _);
  }
  async #q($, J) {
    if (J?.kind === "approval") return this.#D.handleResolved(J);
    let Z = this.#W.get($);
    if (
      J?.kind === "question" &&
      Z?.interaction.interactionId === J.interactionId
    )
      this.#W.delete($);
  }
  async #R(msg, artifact, results, signal, verify) {
    if (!artifact) return;
    const fileName = f5(M5(artifact.fileName || "附件"));
    let sourcePath = null;
    if (!this.#G) {
      await verify();
      await this.#F(
        msg,
        `「已生成文件：${fileName}，请在 DSH 桌面端查看。」`,
        signal,
      ).catch(() => {});
      results.push({
        fileName,
        status: "fallback",
        reason: "通道未实现文件发送",
      });
      return;
    }
    try {
      if (artifact.bytes && artifact.bytes.length > MAX_OUTBOUND_ARTIFACT_BYTES)
        throw I$("artifact-too-large", "文件超过 20 MiB 传输上限。");
      const materialized = artifact.bytes
        ? {
            bytes: Buffer.isBuffer(artifact.bytes)
              ? artifact.bytes
              : Buffer.from(artifact.bytes),
            sourcePath: artifact.sourcePath ?? artifact.path ?? null,
            fileName,
            mediaType: artifact.mediaType,
          }
        : await y$.readBytes(artifact, signal);
      sourcePath = materialized.sourcePath ?? null;
      await verify();
      const result = await this.#G(
        msg,
        {
          ...artifact,
          bytes: materialized.bytes,
          fileName,
          mediaType: materialized.mediaType || artifact.mediaType,
        },
        signal,
      );
      if (result?.status === "fallback") {
        results.push({
          fileName,
          status: "fallback",
          reason: "请在 DSH 桌面端查看",
          path: sourcePath,
        });
        return;
      }
      if (result?.status !== "submitted")
        throw I$("artifact-delivery-unknown", "平台未确认附件提交。");
      results.push({
        fileName,
        status: "submitted",
        bytes: materialized.bytes.length,
        path: sourcePath,
      });
    } catch (err) {
      if (
        signal?.aborted ||
        err?.name === "AbortError" ||
        err?.code === "workspace-changed-needs-adoption" ||
        err?.code === "message-tracking-stale"
      )
        throw err;
      await verify();
      const code = err?.code || "send-failed";
      const reasons = {
        "artifact-too-large": "文件超过 20 MiB 传输上限",
        "artifact-empty": "文件内容为空，无法发送",
        "artifact-outside-workspace": "文件路径超出工作区范围",
        "qq-not-connected": "QQ 通道未连接",
        "qq-delivery-unknown": "QQ 未确认附件提交",
        "weixin-cdn-untrusted-url": "微信上传域名不受信任",
        "weixin-cdn-http-error": "微信 CDN 上传失败",
        "weixin-cdn-network-error": "微信 CDN 上传失败",
      };
      const reason = Object.hasOwn(reasons, code)
        ? reasons[code]
        : "平台未确认附件提交";
      await this.#F(
        msg,
        `⚠️ 附件「${fileName}」手机端发送未确认（${reason}）。请在 DSH 桌面端查看。`,
        signal,
      ).catch(() => {});
      results.push({ fileName, status: "failed", reason, path: sourcePath });
    }
  }
  async #f($, J, Z, N) {
    let Y = new AbortController(),
      _ = setTimeout(
        () =>
          Y.abort(new DOMException("Channel setup timed out", "TimeoutError")),
        this.#L,
      );
    _.unref?.();
    let X = N ? AbortSignal.any([N, Y.signal]) : Y.signal,
      G = {
        controller: Y,
        sessionId: null,
        promptAccepted: !1,
        stopRequested: !1,
      };
    let releaseSession;
    this.#E.set(J, G);
    let U = !1,
      V = !1,
      Q = "workspace",
      artifactResults = [];
    try {
      if (
        (X.throwIfAborted(), $.unsupportedMedia && (!$.text || !$.text.trim()))
      )
        return (
          (Q = "reply"),
          (V = !0),
          await this.#F($, A3($.unsupportedMedia), X),
          await this.#$.finish(Z, "interaction"),
          (U = !0),
          { status: "interaction" }
        );
      let L = await this.#_($),
        H = L;
      if (!A$(H)) throw V0("workspace-missing");
      Q = "session";
      let D = await C$(
        y1({
          store: this.#$,
          harness: this.#J,
          key: J,
          workspace: L,
          signal: X,
          verify: async () => {
            if (!l(await this.#_($), L) || !N$($, await this.#Z($)))
              throw V0("workspace-changed-needs-adoption");
          },
        }),
        X,
      );
      if (D) H = D.workspace;
      Q = "session";
      let W = D?.sessionId ?? null;
      if (
        W &&
        typeof this.#J.inspectBoundSession !== "function" &&
        !(await C$(this.#J.sessionExists(W, { signal: X }), X))
      )
        W = null;
      if (!W) {
        let F = await this.#H($),
          hidden = Boolean(await this.#hiddenSession($));
        if (
          ((W = await C$(
            this.#J.createSession({
              workspace: H,
              signal: X,
              ...(F ? { agentPreset: F } : {}),
              ...(hidden ? { hiddenSession: !0 } : {}),
            }),
            X,
          )),
          !A$(W))
        )
          throw V0("session-invalid");
        releaseSession = reserveSession(this.#$, W);
        try {
          Q = "model";
          let j = await this.#Y($);
          if (j) {
            if (typeof this.#J.selectSessionModel !== "function")
              throw V0("model-selection-unavailable");
            let C = await C$(
              this.#J.selectSessionModel(W, j, { signal: X }),
              X,
            );
            if (
              C?.selected?.provider !== j.provider ||
              C?.selected?.model !== j.model ||
              (j.reasoningEffort !== void 0 &&
                C?.selected?.reasoningEffort !== j.reasoningEffort)
            )
              throw V0("model-selection-mismatch");
          }
          if (
            (X.throwIfAborted(),
            !l(await this.#_($), L) || !N$($, await this.#Z($)))
          )
            throw V0("workspace-changed-needs-adoption");
          ((Q = "session"), await this.#$.setBinding(J, W, { workspace: H }));
          if (hidden) {
            await this.#$
              .put(`hidden-session:${W}`, {
                hidden: !0,
                createdAt: Date.now(),
              })
              .catch(() => {});
            if (
              typeof this.#$.records === "function" &&
              typeof this.#$.putMany === "function"
            ) {
              const allHidden = Object.entries(
                this.#$.records("hidden-session:"),
              );
              if (allHidden.length > 256) {
                allHidden.sort(
                  (a, b) => (a[1]?.createdAt ?? 0) - (b[1]?.createdAt ?? 0),
                );
                const staleKeys = allHidden
                  .slice(0, allHidden.length - 256)
                  .map(([k]) => k);
                await this.#$.putMany([], staleKeys).catch(() => {});
              }
            }
          }
        } catch (setupErr) {
          try {
            const cleaned = await (this.#J.deleteSession?.(W) ??
              this.#J.closeSession?.(W));
            if (cleaned === false)
              recordRuntimeFault(
                "session-bridge:unused-session",
                Error("archive-unavailable"),
              );
          } catch (err) {
            recordRuntimeFault("session-bridge:unused-session", err);
          }
          throw setupErr;
        }
      }
      releaseSession ??= reserveSession(this.#$, W);
      ((G.sessionId = W), this.#$.verify(), (Q = "assistant"));
      const prevTsRunning = this.#$.record(`task-status:${J}`);
      await saveTaskStatus(this.#$, J, {
        state: "running",
        sessionId: W,
        ...(prevTsRunning?.sessionId !== W ? { sessionTurns: 0 } : {}),
        workspace: H,
        channel: $.channel,
        botId: $.botId,
        startedAt: Date.now(),
        finishedAt: null,
        reason: null,
        promptSnippet: clipText($.text, 40),
        artifacts: [],
      });
      let B = await this.#z($),
        O = typeof B === "string" ? B.trim().slice(0, 1000) : "",
        prefixKey = JSON.stringify([J, W]),
        digest = O ? createHash("sha256").update(O).digest("hex") : "",
        saved = this.#$.record("prefix-state:" + J),
        primed =
          saved?.sessionId === W
            ? saved.digest
            : this.#primedPrefixes.get(prefixKey),
        prefixToSend = O && primed !== digest ? O : "",
        K = $.quotedText
          ? `[引用消息：${$.quotedText}]

${$.text}`
          : $.text;
      this.#O?.($)?.catch?.(() => {});
      let __lt =
        !this.#O && this.#longNoticeMs > 0
          ? startLongTaskNoticeTimer({
              delayMs: this.#longNoticeMs,
              signal: X,
              sendNotice: (txt) => this.#F($, txt, X, G.validate),
            })
          : null;
      // Persist the first possible outbound effect, including files, before dispatch.
      let sending;
      const validate = (G.validate = async () => {
        X.throwIfAborted();
        const policy = await this.#Z($);
        const workspace = await this.#_($);
        const binding = this.#$.binding(J);
        if (
          !N$($, policy) ||
          !l(workspace, L) ||
          binding?.sessionId !== W ||
          !l(binding.workspace, H)
        )
          throw V0("workspace-changed-needs-adoption");
        X.throwIfAborted();
        this.#$.verify();
      });
      const verifyDelivery = async () => {
        await validate();
        sending ??= this.#$.markMessageSending(Z);
        await sending;
        V = !0;
        X.throwIfAborted();
      };
      let M;
      try {
        await validate();
        M = await C$(
          this.#J.ask(W, K, {
            signal: X,
            timeoutMs: this.#L,
            control: { owner: this, key: J },
            ...(prefixToSend ? { promptPrefix: prefixToSend } : {}),
            ...($.images?.length ? { images: $.images } : {}),
            ...($.files?.length ? { files: $.files } : {}),
            onPrepared: async (F) => {
              await validate();
              await this.#$.prepareMessageTracking(Z, F);
              await validate();
            },
            onAccepted: () => {
              if (((G.promptAccepted = !0), !X.aborted)) clearTimeout(_);
              if (prefixToSend) {
                if (
                  this.#primedPrefixes.size >= 512 &&
                  !this.#primedPrefixes.has(prefixKey)
                ) {
                  let firstKey = this.#primedPrefixes.keys().next().value;
                  if (firstKey !== void 0)
                    this.#primedPrefixes.delete(firstKey);
                }
                this.#primedPrefixes.set(prefixKey, digest);
              } else if (!O) {
                this.#primedPrefixes.delete(prefixKey);
              }
              if ((prefixToSend || (!O && primed)) && this.#$.put) {
                this.#$
                  .put("prefix-state:" + J, { sessionId: W, digest })
                  .catch((err) =>
                    recordRuntimeFault("session-bridge:prefix", err),
                  );
              }
            },
            channelOrigin: {
              channel: $.channel,
              botId: $.botId,
              scope: $.scope,
              senderId: $.senderId,
            },
            onInteraction: async (F) => {
              __lt?.pause();
              if (F?.kind === "approval")
                await saveTaskStatus(this.#$, J, { state: "waiting-approval" });
              else if (F?.kind === "question")
                await saveTaskStatus(this.#$, J, { state: "waiting-question" });
              return this.#A(J, $, F, X, validate);
            },
            onInteractionResolved: async (F) => {
              await this.#q(J, F);
              await saveTaskStatus(this.#$, J, { state: "running" });
              __lt?.resume();
            },
            artifactWorkspace: H,
            onArtifact: async (F) => {
              await verifyDelivery();
              return this.#R($, F, artifactResults, X, verifyDelivery);
            },
          }),
          X,
        );
      } finally {
        __lt?.cancel();
      }
      if ((X.throwIfAborted(), M === T2))
        return (
          await saveTaskStatus(this.#$, J, {
            state: "attached",
            finishedAt: Date.now(),
            artifacts: artifactResults,
          }),
          await this.#$.finish(Z, "attached"),
          (U = !0),
          { status: "attached", sessionId: W, workspace: H }
        );
      const multiArtifactSummary = formatMultiArtifactSummary(artifactResults);
      if (M === "" && artifactResults.length > 0)
        M =
          multiArtifactSummary ||
          (artifactResults.every((item) => item.status === "submitted")
            ? "任务已完成，附件已提交平台。"
            : "任务已完成，请查看附件交付提示。");
      if (typeof M !== "string" || !M.trim()) throw V0("answer-empty");
      M = formatMobileReplyText(M) || M;
      if (
        M.length > 1800 &&
        Boolean(await this.#longReplyAsFile($)) &&
        typeof H === "string" &&
        H
      ) {
        try {
          await verifyDelivery();
          const replyDir = joinPath(H, ".dsh-line-bot-replies");
          await assertSafeReplyArchiveDirAsync(H, replyDir);
          const fileName = `reply-${Date.now()}-${randomUUID().slice(0, 6)}.md`;
          const filePath = joinPath(replyDir, fileName);
          await writeFileAsync(filePath, M, { encoding: "utf8", flag: "wx" });
          await pruneReplyArchiveDirAsync(replyDir, 20);
          const prevCount = artifactResults.length;
          await this.#R(
            $,
            {
              bytes: Buffer.from(M, "utf8"),
              fileName,
              mediaType: "text/markdown",
              sourcePath: filePath,
            },
            artifactResults,
            X,
            verifyDelivery,
          );
          if (
            artifactResults.length > prevCount &&
            artifactResults[artifactResults.length - 1]?.status === "submitted"
          ) {
            M = formatLongReplySummary(M, fileName);
          }
        } catch (longReplyErr) {
          if (
            X.aborted ||
            longReplyErr?.name === "AbortError" ||
            longReplyErr?.code === "workspace-changed-needs-adoption" ||
            longReplyErr?.code === "message-tracking-stale"
          )
            throw longReplyErr;
          recordRuntimeFault("session-bridge:long-reply-file", longReplyErr);
        }
      }
      if (multiArtifactSummary && !M.includes("附件回传汇总"))
        M = `${M}\n\n${multiArtifactSummary}`;
      for (let F of S3(M, $.channel === "weixin" ? 1800 : 2000)) {
        await verifyDelivery();
        Q = "reply";
        await u((j) => this.#N($, F, j), { signal: X, timeoutMs: this.#X });
      }
      const prevTsDone = this.#$.record(`task-status:${J}`);
      const nextTurns =
        prevTsDone?.sessionId === W &&
        Number.isInteger(prevTsDone?.sessionTurns) &&
        prevTsDone.sessionTurns > 0
          ? prevTsDone.sessionTurns + 1
          : 1;
      await saveTaskStatus(this.#$, J, {
        state: "completed",
        sessionId: W,
        sessionTurns: nextTurns,
        finishedAt: Date.now(),
        artifacts: artifactResults,
        reason: null,
      });
      return (
        await this.#$.finish(Z, "replied"),
        (U = !0),
        { status: "replied", sessionId: W, workspace: H }
      );
    } catch (L) {
      if (!V && (G.stopRequested || L?.code === "turn-stopped"))
        return (
          await saveTaskStatus(this.#$, J, {
            state: "cancelled",
            finishedAt: Date.now(),
            reason: "turn-stopped",
            artifacts: artifactResults,
          }),
          await this.#$.finish(Z, "cancelled").catch(() => {}),
          (U = !0),
          { status: "cancelled", reason: "turn-stopped" }
        );
      if (
        (L?.name === "ImagePromptError" || L?.name === "InboundFileError") &&
        !G.promptAccepted
      ) {
        await saveTaskStatus(this.#$, J, {
          state: "failed",
          finishedAt: Date.now(),
          reason: "operation-failed",
        });
        if (
          (await this.#$
            .finish(Z, "failed", {
              reason: "operation-failed",
              phase: "workspace",
            })
            .catch(() => {}),
          !X.aborted &&
            !V &&
            N$(
              $,
              await Promise.resolve()
                .then(() => this.#Z($))
                .catch(() => null),
            ))
        )
          await this.#F($, L.userMessage || w2("operation-failed"), X).catch(
            () => {},
          );
        return { status: "failed", reason: "operation-failed" };
      }
      let H = i6(L, Q, X),
        z = V
          ? "delivery-unknown"
          : Q === "assistant"
            ? "interrupted"
            : "failed";
      await saveTaskStatus(this.#$, J, {
        state: z === "delivery-unknown" ? "delivery-unknown" : "failed",
        finishedAt: Date.now(),
        reason: H,
        artifacts: artifactResults,
      });
      if (
        (await this.#$.finish(Z, z, { reason: H, phase: Q }).catch(() => {}),
        !X.aborted &&
          !V &&
          N$(
            $,
            await Promise.resolve()
              .then(() => this.#Z($))
              .catch(() => null),
          ))
      )
        await this.#F($, w2(H), X).catch(() => {});
      return { status: "failed", reason: H };
    } finally {
      releaseSession?.();
      if ((clearTimeout(_), this.#E.get(J) === G)) this.#E.delete(J);
      if (!U) {
        let L = this.#W.get(J);
        if (L)
          (this.#W.delete(J),
            await L.interaction
              .respond({
                ok: !1,
                error: {
                  code: "cancelled",
                  message: "The conversation ended.",
                  details: {},
                },
              })
              .catch(() => {}));
        await this.#D.closeRoute(J);
      }
    }
  }
}

export {
  Q0,
  formatLongReplySummary,
  g0,
  h1,
  i$,
  l,
  n$,
  pruneReplyArchiveDir,
  v1,
  y1,
};
