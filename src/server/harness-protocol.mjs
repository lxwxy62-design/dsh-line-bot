/**
 * Harness SSE framing, transport errors, session attachment & event decoders
 */
import { randomUUID } from "node:crypto";
import { createWriteStream as l9 } from "node:fs";
import {
  lstat as lstatAsync,
  mkdir,
  mkdtemp,
  realpath,
  rm as u4,
  unlink as D2,
  writeFile as o9,
} from "node:fs/promises";
import { isAbsolute, join, relative as r9, resolve } from "node:path";
import { pipeline as s9 } from "node:stream/promises";
import { formatTemplate as T, withTimeout as u } from "./shared-utils.mjs";
import { readOutboundArtifact } from "./v331-features.mjs";
import {
  B2,
  H1,
  I$,
  S5,
  T5,
  b$,
  b5,
  f0,
  t0,
  w$,
  w5,
  z2,
} from "./media-artifacts.mjs";

const g9 = mkdir,
  i9 = mkdir,
  n9 = mkdtemp,
  m4 = realpath,
  h4 = isAbsolute,
  p4 = isAbsolute,
  c4 = isAbsolute,
  j5 = isAbsolute,
  Q2 = join,
  V1 = resolve,
  d4 = resolve;

var w9 = Object.create;
var {
  getPrototypeOf: I9,
  defineProperty: y4,
  getOwnPropertyNames: y9,
} = Object;
var h9 = Object.prototype.hasOwnProperty;
var m9 = 256,
  p9 = /[\p{White_Space}\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u,
  v4 = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
function x$($, J) {
  let Z = Error(J);
  return ((Z.code = $), Z);
}
function u9($) {
  if (typeof $ !== "string" || !$ || $.length > m9 || p9.test($))
    throw x$("session-id-invalid", "A non-empty, safe session id is required");
  return $;
}
function c9($, J) {
  if (
    !Array.isArray(J?.items) ||
    !Array.isArray(J?.archivedSessionIds) ||
    J.archivedSessionIds.some((N) => typeof N !== "string" || !N)
  )
    throw Error("Harness returned an invalid response for workspace.list");
  let Z = [];
  for (let N of J.items) {
    if (
      typeof N?.workspaceId !== "string" ||
      !N.workspaceId ||
      typeof N.path !== "string" ||
      !h4(N.path) ||
      !Array.isArray(N.sessionIds) ||
      N.sessionIds.some((Y) => typeof Y !== "string" || !Y)
    )
      throw Error("Harness returned an invalid response for workspace.list");
    for (let Y of N.sessionIds) if (Y === $) Z.push(N);
  }
  if (Z.length > 1)
    throw x$(
      "session-workspace-ambiguous",
      "The session is registered to more than one Harness workspace",
    );
  if (Z.length && v4.test(Z[0].path))
    throw Error("Harness returned an unsafe workspace path for the session");
  return { workspace: Z[0], archived: J.archivedSessionIds.includes($) };
}
function d9($, J) {
  if (
    !Array.isArray(J?.items) ||
    J.items.some((_) => typeof _?.sessionId !== "string" || !_.sessionId)
  )
    throw Error("Harness returned an invalid response for session.list");
  let Z = J.items.filter((_) => _.sessionId === $);
  if (Z.length === 0)
    throw x$(
      "session-summary-unavailable",
      "The session is no longer available from Harness",
    );
  if (Z.length !== 1)
    throw Error(
      "Harness returned duplicate session summaries for session.list",
    );
  let [N] = Z;
  if (N.origin === "subagent")
    throw x$(
      "session-subagent-unsupported",
      "Subagent sessions cannot be adopted as a bot conversation",
    );
  if (N.origin !== void 0)
    throw Error("Harness returned an invalid session origin for session.list");
  let Y = N.projections?.values?.title;
  if (Y !== void 0 && Y !== null && typeof Y !== "string")
    throw Error("Harness returned an invalid session title for session.list");
  return { cwd: N.cwd, title: typeof Y === "string" ? Y : null };
}
async function g4($, J, Z = {}, N = 30000, Y = "session.create") {
  let _ = u9(J);
  await $.ensureRunning(Z);
  let X = await $.rpc("workspace.list", {}, N, Z),
    { workspace: G, archived: U } = c9(_, X),
    V = d9(_, await $.rpc("session.list", {}, N, Z));
  if (!G) {
    if (
      typeof V.cwd !== "string" ||
      !h4(V.cwd) ||
      v4.test(V.cwd) ||
      !(await $.isUngroupedWorkspace?.(V.cwd))
    )
      throw x$(
        "session-not-registered",
        "The session is not registered to a Harness workspace",
      );
    G = { path: V.cwd };
  }
  if (await $.isUngroupedWorkspace?.(G.path))
    await g9(G.path, { recursive: !0 });
  let Q = await $.rpc(
    Y,
    {
      ...(G.workspaceId ? { workspaceId: G.workspaceId } : { cwd: G.path }),
      sessionId: _,
    },
    N,
    Z,
  );
  if (!Q || Q.sessionId !== _)
    throw Error(`Harness returned an invalid response for ${Y}`);
  return { sessionId: _, workspace: G.path, title: V.title, archived: U };
}
async function m0($, J) {
  if (typeof $ !== "string" || typeof J !== "string" || !p4($) || !p4(J))
    return !1;
  if (V1($) === V1(J)) return !0;
  try {
    return V1(await m4($)) === V1(await m4(J));
  } catch {
    return !1;
  }
}
var t9 = Q2(".shuangjin-weixin", "inbound"),
  a9 = new Set(["turn", "persistent"]);
function k$($) {
  return String($).padStart(2, "0");
}
function e9($ = new Date()) {
  return `${$.getFullYear()}${k$($.getMonth() + 1)}${k$($.getDate())}-${k$($.getHours())}${k$($.getMinutes())}${k$($.getSeconds())}-`;
}
class I0 extends Error {
  constructor($, J, Z = T("文件接收失败，请重新发送后再试。"), N = {}) {
    super(J, N);
    ((this.name = "InboundFileError"), (this.code = $), (this.userMessage = Z));
  }
}
function $5($) {
  return Array.isArray($?.files) ? $.files.filter(Boolean) : [];
}
function l4($, J) {
  if (typeof $ !== "string") return J;
  return (
    $.replaceAll("\\", "/")
      .split("/")
      .at(-1)
      ?.replace(/[\u0000-\u001f\u007f]/g, "")
      .trim() || J
  );
}
function J5($, J) {
  let Z =
    l4($, "file")
      .replace(/[^\p{L}\p{N}._ -]/gu, "_")
      .replace(/^\.+/, "")
      .slice(0, 160) || "file";
  return `${String(J + 1).padStart(2, "0")}-${Z}`;
}
function Z5($) {
  if (Buffer.isBuffer($) || $ instanceof Uint8Array)
    return { data: Buffer.from($) };
  let J = $?.data ?? $?.buffer;
  if (Buffer.isBuffer(J) || J instanceof Uint8Array)
    return {
      data: Buffer.from(J),
      name: $?.name ?? $?.filename,
      mediaType: $?.mediaType ?? $?.mimetype,
    };
  let Z = $?.stream ?? $;
  if (Z && typeof Z[Symbol.asyncIterator] === "function")
    return {
      stream: Z,
      name: $?.name ?? $?.filename,
      mediaType: $?.mediaType ?? $?.mimetype,
    };
  return null;
}
async function i4(
  $,
  {
    workspace: J,
    signal: Z,
    retention: N = "turn",
    onStagedDirectory: Y = null,
  } = {},
) {
  if (!a9.has(N))
    throw new I0(
      "inbound-file-retention-invalid",
      `Unknown inbound file retention: ${String(N)}`,
    );
  if (Y !== null && typeof Y !== "function")
    throw TypeError("onStagedDirectory must be a function");
  let _ = $5($);
  if (_.length === 0) return null;
  if (typeof J !== "string" || !c4(J))
    throw new I0(
      "inbound-file-workspace-unavailable",
      "The Harness Session workspace is unavailable for inbound files.",
    );
  Z?.throwIfAborted();
  const assertNotSymlinkDir = async (dirPath) => {
    try {
      const st = await lstatAsync(dirPath);
      if (st.isSymbolicLink() || !st.isDirectory()) {
        throw new I0(
          "inbound-file-path-invalid",
          "The inbound staging directory must not be a symlink or non-directory.",
        );
      }
    } catch (err) {
      if (err?.code !== "ENOENT") throw err;
    }
  };
  let stagingParent = d4(J, ".shuangjin-weixin");
  let X = d4(J, t9);
  await assertNotSymlinkDir(J);
  await assertNotSymlinkDir(stagingParent);
  await assertNotSymlinkDir(X);
  await i9(X, { recursive: !0, mode: 448 });
  await assertNotSymlinkDir(stagingParent);
  await assertNotSymlinkDir(X);
  let realWs = await realpath(J);
  let realStaging = await realpath(X);
  let stagingRel = r9(realWs, realStaging);
  if (!stagingRel || stagingRel === "." || stagingRel.startsWith("..") || c4(stagingRel))
    throw new I0(
      "inbound-file-path-invalid",
      "The inbound staging directory escaped the Harness Session workspace.",
    );
  let G = await n9(Q2(X, e9()));
  Y?.(G);
  let U = [];
  try {
    for (let [V, Q] of _.entries()) {
      Z?.throwIfAborted();
      let L;
      try {
        L = Q?.data === void 0 ? await Q?.load?.({ signal: Z }) : Q.data;
      } catch (B) {
        if (Z?.aborted) throw B;
        throw new I0(
          "inbound-file-download-failed",
          `Unable to download inbound file ${V + 1}: ${B?.message ?? String(B)}`,
          T("文件下载失败，请重新发送后再试。"),
          { cause: B },
        );
      }
      let H = Z5(L);
      if (!H)
        throw new I0(
          "inbound-file-data-invalid",
          `Inbound file ${V + 1} returned no readable data.`,
        );
      let z = l4(H.name ?? Q?.name, `file-${V + 1}`),
        D = Q2(G, J5(z, V));
      if (H.data) await o9(D, H.data, { mode: 384, flag: "wx", signal: Z });
      else
        try {
          await s9(H.stream, l9(D, { flags: "wx", mode: 384 }), { signal: Z });
        } catch (B) {
          if (Z?.aborted) throw B;
          throw new I0(
            "inbound-file-download-failed",
            `Unable to stream inbound file ${V + 1}: ${B?.message ?? String(B)}`,
            T("文件下载失败，请重新发送后再试。"),
            { cause: B },
          );
        }
      let W = r9(d4(J), D);
      if (!W || W.startsWith("..") || c4(W))
        throw new I0(
          "inbound-file-path-invalid",
          "The staged inbound file escaped the Harness Session workspace.",
        );
      U.push(
        Object.freeze({
          name: z,
          path: W,
          ...(typeof (H.mediaType ?? Q?.mediaType) === "string" &&
          (H.mediaType ?? Q.mediaType).trim()
            ? { mediaType: (H.mediaType ?? Q.mediaType).trim() }
            : {}),
        }),
      );
    }
    return Object.freeze({
      files: Object.freeze(U),
      directory: G,
      retention: N,
      async cleanup() {
        if (N !== "turn") return;
        await u4(G, { recursive: !0, force: !0 });
      },
    });
  } catch (V) {
    throw (
      await u4(G, { recursive: !0, force: !0 }).catch(() => {
        return;
      }),
      V
    );
  }
}
function Q1($, J) {
  if (!J?.files?.length) return $;
  let Z = [
    "<weixin_files>",
    JSON.stringify({
      description:
        "Files uploaded with this user message. Paths are relative to the current Harness workspace.",
      files: J.files,
    }),
    "</weixin_files>",
  ].join(`
`);
  if (Array.isArray($)) return [...$, { type: "text", text: Z }];
  let N = typeof $ === "string" ? $.trim() : "";
  return N
    ? `${N}

${Z}`
    : Z;
}
class L6 {
  #$ = new Map();
  #J = new Map();
  #N = new Map();
  #Z = new Map();
  #_ = new Map();
  #Q = new Map();
  #Y = new Map();
  #H = new Map();
  #z;
  constructor({ uuid: $ = randomUUID } = {}) {
    if (typeof $ !== "function") throw TypeError("uuid must be a function");
    this.#z = $;
  }
  openConsumer($, J, workspace) {
    if (
      typeof $ !== "string" ||
      !$ ||
      typeof J !== "string" ||
      !J ||
      typeof workspace !== "string" ||
      !j5(workspace)
    )
      throw TypeError(
        "sessionId, promptRpcId and an absolute workspace are required",
      );
    let Z = B2($, J),
      N = { sessionId: $, promptRpcId: J, workspace, turn: null, released: !1 };
    return (
      this.#Q.set(Z, N),
      () => {
        if (N.released) return;
        if (((N.released = !0), this.#Q.get(Z) === N)) this.#Q.delete(Z);
        if (N.turn !== null) {
          let Y = f0($, N.turn);
          if (this.#Y.get(Y) === N) this.#Y.delete(Y);
          this.discard($, N.turn);
        }
      }
    );
  }
  claimOwnedTurn(sessionId, promptRpcId, turn) {
    if (!Number.isInteger(turn) || turn < 0) return;
    this.#L(sessionId, promptRpcId, turn);
  }
  observeClaimedMessage($, J, Z) {
    let N = b$($);
    if (!N || !Number.isInteger(Z) || Z < 0 || this.#X($) !== Z) return;
    this.#L(N, J?.source?.rpcId, Z);
  }
  #L($, J, Z) {
    if (typeof J !== "string" || !J) return;
    let N = this.#Q.get(B2($, J));
    if (!N || N.released || (N.turn !== null && N.turn !== Z)) return;
    if (this.#U($, Z)) return;
    ((N.turn = Z), this.#Y.set(f0($, Z), N));
  }
  observeSessionEvent($, J, { logger: Z } = {}) {
    let N = b$($);
    if (!N || !J || typeof J !== "object") return;
    if (J.type === "turn/start") {
      let _ = J.data?.turn;
      if (Number.isInteger(_) && _ >= 0) this.#H.set(N, _);
      return;
    }
    if (J.type === "user/message") {
      let _ = J.data?.source?.rpcId,
        X = this.#X($);
      if (typeof _ !== "string" || !_ || !Number.isInteger(X)) return;
      (this.#H.set(N, X), this.#L(N, _, X));
      return;
    }
    if (J.type !== "turn/end") return;
    let Y = J.data?.turn;
    if (!Number.isInteger(Y) || Y < 0) return;
    if (this.#X($) === Y) this.#H.set(N, null);
    if (!this.#U(N, Y)) {
      let _ = f0(N, Y),
        X = (this.#$.get(_)?.size ?? 0) + (this.#J.get(_)?.size ?? 0);
      if ((this.discard(N, Y), X > 0))
        Z?.warn?.(
          "[sj-weixin] discarded files without an active Weixin delivery consumer:",
          X,
        );
    }
  }
  #X($) {
    let J = b$($);
    return this.#H.has(J) ? this.#H.get(J) : T5({ session: $ });
  }
  #U($, J) {
    let Z = this.#Y.get(f0($, J));
    return Z &&
      !Z.released &&
      Z.turn === J &&
      this.#Q.get(B2($, Z.promptRpcId)) === Z
      ? Z
      : null;
  }
  hasActiveConsumer($) {
    let J = this.#X($);
    return Number.isInteger(J) && this.#U(b$($), J) !== null;
  }
  disposeSession($) {
    let J = b$($);
    if (!J) return;
    let Z = `${J}\x00`,
      N = new Set();
    for (let Y of [this.#$, this.#J])
      for (let [_, X] of Y) {
        if (!_.startsWith(Z)) continue;
        for (let G of X.values()) N.add(G);
        Y.delete(_);
      }
    for (let [Y, _] of this.#Q) {
      if (!Y.startsWith(Z)) continue;
      ((_.released = !0), this.#Q.delete(Y));
    }
    for (let Y of this.#Y.keys()) if (Y.startsWith(Z)) this.#Y.delete(Y);
    this.#H.delete(J);
    for (let Y of N) t0(Y);
  }
  async stage($, J) {
    let Z = $?.path;
    if (typeof Z !== "string" || !Z.trim())
      throw TypeError("A file path is required.");
    let N = J?.agent,
      Y = b$(N?.session),
      _ = N?.session?.header?.cwd,
      X = this.#X(N?.session);
    if (!Y || X === null)
      throw I$(
        "artifact-context-required",
        "A live Harness Session is required to return a file.",
      );
    let G = this.#U(Y, X),
      U = () =>
        I$(
          "artifact-consumer-required",
          "No active Weixin delivery consumer owns this turn. The file was not queued. Use the host present tool if available to return the file in this conversation.",
        );
    if (!G) throw U();
    let V = await b5(
        G.workspace,
        typeof _ === "string" && j5(_) ? _ : G.workspace,
        Z,
        J?.signal,
      ),
      { storagePath: Q, sourcePath: VOrig, ...L } = V;
    try {
      if (
        (J?.signal?.throwIfAborted(),
        this.#X(N?.session) !== X || this.#U(Y, X) !== G)
      )
        throw U();
    } catch (W) {
      throw (
        await D2(Q).catch(() => {
          return;
        }),
        W
      );
    }
    let H = Object.freeze({
      kind: z2,
      schemaVersion: 1,
      artifactId: this.#z(),
      deliveryKey: this.#z(),
      ...L,
      source: "managed-temp",
      registeredBy: Object.freeze({
        kind: "tool-result",
        eventId: typeof J?.callId === "string" ? J.callId : "unknown",
        toolName: S5,
      }),
      origin: Object.freeze({
        sessionId: Y,
        turn: X,
        callId: typeof J?.callId === "string" ? J.callId : null,
      }),
      createdAt: Date.now(),
    });
    w$.set(H, {
      path: Q,
      sourcePath: VOrig || Q,
      materializing: 0,
      materialized: !1,
      releaseRequested: !1,
      cleanupRequested: !1,
      cleanupDeferred: !1,
      onCleanup: () => this.#G(H),
    });
    let z = f0(Y, X),
      D = this.#J.get(z);
    if (!D) ((D = new Map()), this.#J.set(z, D));
    return (D.set(H1(H), H), H);
  }
  async readBytes(artifact, signal) {
    const item = w$.get(artifact);
    if (!item)
      throw I$("artifact-unavailable", "Artifact is no longer available.");
    item.materializing++;
    try {
      const { bytes } = await readOutboundArtifact(item.path, {
        expected: artifact,
        signal,
      });
      return {
        bytes,
        sourcePath: item.sourcePath,
        fileName: artifact.fileName,
        mediaType: artifact.mediaType,
      };
    } finally {
      item.materializing--;
      if (item.cleanupRequested || item.releaseRequested) t0(artifact);
    }
  }
  commit($) {
    if ($?.kind !== z2 || !w$.has($)) return null;
    let J = f0($.origin.sessionId, $.origin.turn),
      Z = H1($),
      N = this.#J.get(J);
    if (N?.get(Z) !== $) return null;
    if ((N.delete(Z), N.size === 0)) this.#J.delete(J);
    let Y = this.#$.get(J);
    if (!Y) ((Y = new Map()), this.#$.set(J, Y));
    return (Y.set(Z, $), w5($));
  }
  release($) {
    if ($?.kind !== z2) return;
    let J = f0($.origin.sessionId, $.origin.turn),
      Z = H1($),
      N = this.#J.get(J);
    if (N?.get(Z) === $) N.delete(Z);
    if (N?.size === 0) this.#J.delete(J);
    t0($);
  }
  take($, J, { signal: Z } = {}) {
    let N = f0($, J),
      Y = this.#$.get(N);
    if ((this.#$.delete(N), !Y)) return [];
    if (Z?.aborted) {
      for (let G of Y.values()) t0(G);
      return [];
    }
    let _ = this.#N.get(N) ?? new Map();
    this.#N.set(N, _);
    let X = [];
    for (let [G, U] of Y) {
      if (!w$.has(U)) continue;
      (_.set(G, U), X.push(U));
    }
    if (_.size === 0) this.#N.delete(N);
    else if (!this.#V(N, Z)) return [];
    return X;
  }
  discard($, J) {
    if (typeof $ !== "string" || !Number.isInteger(J)) return;
    let Z = f0($, J),
      N = new Set([
        ...(this.#$.get(Z)?.values() ?? []),
        ...(this.#J.get(Z)?.values() ?? []),
      ]);
    (this.#$.delete(Z), this.#J.delete(Z));
    for (let Y of N) t0(Y);
  }
  clear() {
    let $ = new Set();
    for (let J of this.#$.values()) for (let Z of J.values()) $.add(Z);
    for (let J of this.#J.values()) for (let Z of J.values()) $.add(Z);
    for (let J of this.#N.values()) for (let Z of J.values()) $.add(Z);
    for (let J of $) t0(J);
    (this.#$.clear(), this.#J.clear(), this.#N.clear());
    for (let J of this.#Z.keys()) this.#O(J);
    for (let J of this.#Q.values()) J.released = !0;
    (this.#Q.clear(), this.#Y.clear(), this.#H.clear());
  }
  #V($, J) {
    if (!J) return !0;
    this.#O($);
    let Z = this.#_.get(J);
    if (!Z)
      ((Z = { turnKeys: new Set(), onAbort: null }),
        (Z.onAbort = () => {
          for (let N of [...Z.turnKeys])
            for (let Y of this.#N.get(N)?.values() ?? []) t0(Y);
        }),
        this.#_.set(J, Z),
        J.addEventListener("abort", Z.onAbort, { once: !0 }));
    if ((Z.turnKeys.add($), this.#Z.set($, J), J.aborted))
      return (Z.onAbort(), !1);
    return !0;
  }
  #O($) {
    let J = this.#Z.get($);
    if (!J) return;
    this.#Z.delete($);
    let Z = this.#_.get(J);
    if ((Z?.turnKeys.delete($), Z?.turnKeys.size === 0))
      (J.removeEventListener("abort", Z.onAbort), this.#_.delete(J));
  }
  #G($) {
    let J = f0($.origin.sessionId, $.origin.turn),
      Z = H1($),
      N = this.#$.get(J);
    if (N?.get(Z) === $) N.delete(Z);
    if (N?.size === 0) this.#$.delete(J);
    let Y = this.#J.get(J);
    if (Y?.get(Z) === $) Y.delete(Z);
    if (Y?.size === 0) this.#J.delete(J);
    let _ = this.#N.get(J);
    if (_?.get(Z) === $) _.delete(Z);
    if (_?.size === 0) (this.#N.delete(J), this.#O(J));
  }
}
var y$ = new L6();
function H6($, J, Z) {
  try {
    let N = $?.(J);
    if (N && typeof N.then === "function") Promise.resolve(N).catch(Z);
  } catch (N) {
    Z(N);
  }
}
async function z6({
  apiProxy: $,
  rpcId: J,
  signal: Z,
  onOpen: N,
  onEnvelope: Y,
}) {
  let _ = new AbortController(),
    X = () => _.abort(Z.reason),
    G,
    U,
    V,
    Q = (L) => {
      if (_.signal.aborted) return;
      ((V = L), X());
    };
  Z.addEventListener("abort", X, { once: !0 });
  try {
    if (
      ((G = $.events
        .mux({ rpcId: J, payload: {} }, _.signal)
        [Symbol.asyncIterator]()),
      (U = Promise.resolve(G.next())),
      !_.signal.aborted)
    )
      H6(N, X, Q);
    while (!_.signal.aborted) {
      let { value: L, done: H } = await U;
      if (H || _.signal.aborted) break;
      if (
        (H6(
          Y,
          {
            type: "server-request",
            rpcId: L?.rpcId,
            method: L?.payload?.type,
            payload: L?.payload,
          },
          Q,
        ),
        !_.signal.aborted)
      )
        U = Promise.resolve(G.next());
    }
  } catch (L) {
    Q(L);
  } finally {
    let L = _.signal.aborted;
    (Z.removeEventListener("abort", X),
      X(),
      await U?.catch(() => {
        return;
      }));
    try {
      await G?.return?.();
    } catch (H) {
      if (!L) V ??= H;
    }
  }
  if (V) throw V;
}
var a0 = "1.1.6";
var h$ = 3;
var I5 = new Set([
    "message.receive",
    "message.send",
    "startup",
    "connection.restore",
    "connection.monitor",
    "connection.close",
    "connection.status",
    "provision.begin",
    "provision.poll",
    "provision.verify",
    "provision.cancel",
    "bot.reconnect",
    "bot.delete",
    "bot.workspace.set",
    "bot.model.set",
    "bot.alias.set",
  ]),
  y5 = new Set([
    "session.prepare",
    "prompt.prepare",
    "interaction.open",
    "prompt.submit",
    "reply.wait",
    "operation",
    "message.receive",
    "message.send",
    "startup.load",
    "qr.begin",
    "qr.encode",
    "qr.poll",
    "qr.verify",
    "qr.cancel",
    "credential.read",
    "credential.save",
    "credential.remove",
    "account.save",
    "account.remove",
    "state.load",
    "state.write",
    "state.cleanup",
    "workspace.write",
    "workspace.cleanup",
    "runtime.prepare",
    "activation",
    "harness.check",
    "connection.start",
    "connection.poll",
    "connection.stop",
    "status.read",
    "rollback",
    "management.request",
  ]),
  K2 = new Set([
    "session-log-corrupt",
    "stream-closed-before-open",
    "stream-failed-before-open",
    "stream-failed",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ECONNREFUSED",
    "ECONNRESET",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "ETIMEDOUT",
    "EPIPE",
    "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_HEADERS_TIMEOUT",
    "UND_ERR_BODY_TIMEOUT",
    "UND_ERR_SOCKET",
    "CERT_HAS_EXPIRED",
    "CERT_NOT_YET_VALID",
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "SELF_SIGNED_CERT_IN_CHAIN",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
    "ERR_TLS_CERT_ALTNAME_INVALID",
    "ERR_SSL_WRONG_VERSION_NUMBER",
    "ENOENT",
    "EACCES",
    "EPERM",
    "ENOSPC",
    "EROFS",
    "ENOTDIR",
    "EISDIR",
    "EBUSY",
    "EIO",
    "EXDEV",
    "EMFILE",
    "ENFILE",
    "EEXIST",
    "ERR_INVALID_ARG_TYPE",
    "ERR_INVALID_ARG_VALUE",
    "ERR_OUT_OF_RANGE",
    "ERR_BUFFER_OUT_OF_BOUNDS",
    "ERR_ZLIB_INITIALIZATION_FAILED",
    "ERR_STREAM_DESTROYED",
    "ERR_STREAM_PREMATURE_CLOSE",
    "Z_STREAM_ERROR",
    "Z_DATA_ERROR",
    "Z_MEM_ERROR",
    "Z_BUF_ERROR",
    "Z_VERSION_ERROR",
    "MODULE_NOT_FOUND",
    "ERR_MODULE_NOT_FOUND",
    "unknown",
    "multiple-causes",
    "timeout",
    "http-error",
    "provider-rejected",
    "invalid-response",
    "ERR_PROXY_CONNECTION_FAILED",
    "ERR_TLS_HANDSHAKE_TIMEOUT",
    "ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR",
    "ERR_NETWORK_ACCESS_DENIED",
    "AUTHENTICATIONFAILED",
    "EAUTH",
    "invalid-json",
    "invalid-config",
    "read-only",
  ]),
  h5 = new Set([
    "credential-store",
    "account-config",
    "account-state",
    "workspace-config",
    "workspace-directory",
  ]),
  v5 = new Set([
    "host.describe",
    "workspace.list",
    "workspace.create",
    "session.list",
    "session.create",
    "session.adopt",
    "session.history",
    "session.prompt",
    "session.selectModel",
    "llm.models",
  ]),
  g5 = new Set(["host-api"]),
  m5 = new Set(["not-submitted", "accepted", "unknown"]),
  p5 = new Set(["config.json", "settings.json"]),
  F2 = new Set([
    "Error",
    "TypeError",
    "RangeError",
    "ReferenceError",
    "SyntaxError",
    "AggregateError",
    "DOMException",
    "AxiosError",
    "TimeoutError",
    "AbortError",
  ]),
  u5 = Object.freeze({
    "expected-object": "应为 JSON 对象。",
    "expected-array": "应为 JSON 数组。",
    "unsupported-version": "配置版本缺失或不受当前插件支持。",
    "invalid-string": "字段缺失或不是非空字符串。",
    "invalid-identifier": "标识符格式不符合要求。",
    "identity-mismatch": "标识符与 accountId 派生结果不一致。",
    "duplicate-identity": "账号标识重复。",
    "invalid-api-url": "微信服务地址不是有效 URL。",
    "untrusted-api-url": "微信服务地址必须使用受信任的 HTTPS 域名和端口。",
  }),
  c5 =
    /^(?:\$|version|accounts(?:\[\d{1,10}\](?:\.(?:accountId|ownerUserId|botId|tokenRef|baseUrl))?)?)$/;
function v$($) {
  if (!$ || typeof $ !== "object" || Array.isArray($)) return {};
  let J = {};
  for (let [N, Y] of [
    ["operation", I5],
    ["stage", y5],
    ["reason", K2],
    ["resource", h5],
    ["method", v5],
    ["transport", g5],
    ["submissionState", m5],
    ["lastFailureReason", K2],
  ])
    if (Y.has($[N])) J[N] = $[N];
  if ($.channel === "weixin") J.channel = $.channel;
  if (Array.isArray($.errorTypes)) {
    let N = [...new Set($.errorTypes.filter((Y) => F2.has(Y)))];
    if (N.length) J.errorTypes = N;
  }
  if ($.qrEncoder === "qrcode") J.qrEncoder = $.qrEncoder;
  if ($.qrRenderer === "png") J.qrRenderer = $.qrRenderer;
  if (Array.isArray($.reasons)) {
    let N = [
      ...new Set(
        $.reasons.filter(
          (Y) => K2.has(Y) && !["unknown", "multiple-causes"].includes(Y),
        ),
      ),
    ].slice(0, 16);
    if (N.length) J.reasons = N;
  }
  for (let N of ["durationMs", "timeoutMs"])
    if (Number.isFinite($[N]) && $[N] >= 0) J[N] = Math.round($[N]);
  if (Number.isSafeInteger($.attempts) && $.attempts >= 0)
    J.attempts = $.attempts;
  for (let N of ["nodeVersion", "dshVersion"])
    if (
      typeof $[N] === "string" &&
      /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test($[N]) &&
      $[N].length < 80
    )
      J[N] = $[N];
  if (["darwin", "linux", "win32", "freebsd"].includes($.platform))
    J.platform = $.platform;
  if ($.host === "ilinkai.weixin.qq.com") J.host = $.host;
  if ($.dependencies && typeof $.dependencies === "object") {
    let N = {};
    for (let Y of ["qrcode", "pngjs", "zlib"]) {
      let _ = $.dependencies[Y];
      if (
        typeof _ === "string" &&
        /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(_) &&
        _.length <= 80
      )
        N[Y] = _;
    }
    if (Object.keys(N).length) J.dependencies = N;
  }
  if (typeof $.proxyConfigured === "boolean")
    J.proxyConfigured = $.proxyConfigured;
  if ($.truncated === !0) J.truncated = !0;
  if (p5.has($.file)) J.file = $.file;
  if (typeof $.field === "string" && c5.test($.field)) J.field = $.field;
  if (typeof $.issue === "string" && Object.hasOwn(u5, $.issue))
    J.issue = $.issue;
  if (/^(?:WX-CONN|MF)-[A-F0-9]{8}$/.test($.referenceId ?? ""))
    J.referenceId = $.referenceId;
  if (
    typeof $.occurredAt === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test($.occurredAt) &&
    Number.isFinite(Date.parse($.occurredAt))
  )
    J.occurredAt = $.occurredAt;
  if (
    Number.isInteger($.httpStatus) &&
    $.httpStatus >= 100 &&
    $.httpStatus <= 599
  )
    J.httpStatus = $.httpStatus;
  let Z =
    typeof $.providerCode === "number" && Number.isSafeInteger($.providerCode)
      ? String($.providerCode)
      : $.providerCode;
  if (typeof Z === "string" && /^-?\d{1,12}$/.test(Z)) J.providerCode = Z;
  if (
    typeof $.pluginVersion === "string" &&
    /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test($.pluginVersion) &&
    $.pluginVersion.length <= 64
  )
    J.pluginVersion = $.pluginVersion;
  if (["succeeded", "failed", "not-attempted", "unknown"].includes($.rollback))
    J.rollback = $.rollback;
  if (typeof $.hint === "string" && $.hint.trim())
    J.hint = $.hint.trim().slice(0, 500);
  return J;
}
var z1 = new WeakMap(),
  d5 = {
    "harness-interaction-timeout": "timeout",
    "harness-response-invalid": "invalid-response",
  };
function l5($) {
  let J = [$],
    Z = new Set(),
    N = [];
  while (J.length && N.length < 16) {
    let Y = J.shift();
    if (!Y || typeof Y !== "object" || Z.has(Y)) continue;
    if ((Z.add(Y), N.push(Y), Y.cause && typeof Y.cause === "object"))
      J.push(Y.cause);
    if (Array.isArray(Y.errors)) J.push(...Y.errors.slice(0, 16));
  }
  return {
    chain: N,
    truncated:
      J.some((Y) => Y && typeof Y === "object" && !Z.has(Y)) ||
      N.some((Y) => Array.isArray(Y.errors) && Y.errors.length > 16),
  };
}
function O1($) {
  let { chain: J, truncated: Z } = l5($),
    N = J.map((V) => ({
      type: F2.has(V.name) ? V.name : "Error",
      ...v$({
        reason: V.details?.reason,
        reasons: V.details?.reasons,
        httpStatus: V.details?.httpStatus,
        providerCode: V.details?.providerCode,
      }),
      ...v$({
        reason:
          d5[V.code] ??
          (V.name === "TimeoutError"
            ? "timeout"
            : (V.code ?? (V instanceof SyntaxError ? "invalid-json" : void 0))),
        httpStatus: V.status ?? V.statusCode ?? V.response?.status,
        providerCode: V.providerCode,
      }),
      hasCause: Boolean(V.cause && typeof V.cause === "object"),
      hasErrors: Array.isArray(V.errors),
    })),
    Y = [
      ...new Set(
        N.flatMap((V) =>
          V.reason === "multiple-causes" ? (V.reasons ?? []) : [V.reason],
        ).filter((V) => V && !["unknown", "multiple-causes"].includes(V)),
      ),
    ],
    _ = Y.filter(
      (V) =>
        ![
          "timeout",
          "http-error",
          "provider-rejected",
          "invalid-response",
        ].includes(V),
    ),
    X = _.length ? _ : Y,
    G = (V) =>
      J.map(
        (Q) => v$({ [V]: z1.get(Q)?.[V] ?? Q[V] ?? Q.details?.[V] })[V],
      ).find((Q) => Q !== void 0),
    U = {};
  for (let V of ["sessionId", "promptRpcId"]) {
    let Q = J.map((L) => z1.get(L)?.[V]).find((L) => L !== void 0);
    if (typeof Q === "string" && /^[A-Za-z0-9_-]{1,256}$/u.test(Q)) U[V] = Q;
  }
  return {
    chain: J,
    errors: N,
    correlation: U,
    details: v$({
      reason: X.length > 1 ? "multiple-causes" : (X[0] ?? "unknown"),
      ...(X.length > 1 ? { reasons: X } : {}),
      httpStatus: N.find((V) => V.httpStatus !== void 0)?.httpStatus,
      providerCode: N.find((V) => V.providerCode !== void 0)?.providerCode,
      method: G("method"),
      transport: G("transport"),
      stage: G("stage"),
      submissionState: G("submissionState"),
      attempts: G("attempts"),
      lastFailureReason: G("lastFailureReason"),
      durationMs: G("durationMs"),
      timeoutMs: G("timeoutMs"),
      host: G("host"),
      truncated: Z,
    }),
  };
}
function E2($, J) {
  if ($?.name === "AbortError") return $;
  let Z = $ && typeof $ === "object" ? $ : Error("Message processing failed"),
    N =
      Z instanceof DOMException
        ? Object.defineProperties(
            new DOMException(Z.message, Z.name),
            Object.getOwnPropertyDescriptors(Z),
          )
        : Object.defineProperties(
            Object.setPrototypeOf(
              Z instanceof Error ? Error() : {},
              Object.getPrototypeOf(Z),
            ),
            Object.getOwnPropertyDescriptors(Z),
          );
  return (z1.set(N, { ...J, ...z1.get(Z) }), N);
}
class M2 {
  #$;
  #J;
  #N = new Map();
  #Z = null;
  #_ = null;
  #Q = null;
  constructor($, J = -1) {
    ((this.#$ = $), (this.#J = J));
  }
  consume($) {
    let { seq: J, type: Z, data: N = {} } = $;
    if (!Number.isSafeInteger(J) || J <= this.#J || this.#Q !== null)
      return this.#Q;
    if (J !== this.#J + 1)
      (this.#N.clear(), (this.#Z = null), (this.#_ = null));
    if (((this.#J = J), Z === "turn/start")) this.#Z = N.turn ?? null;
    if (Z === "agent/inbox/spliced") {
      let { target: Y, start: _, inserted: X, outcome: G } = N,
        U = N.removedCount ?? 0;
      if (
        !["next-turn", "next-step"].includes(Y) ||
        !Number.isSafeInteger(_) ||
        _ < 0 ||
        !Number.isSafeInteger(U) ||
        U < 0 ||
        !Array.isArray(X)
      )
        return (this.#N.clear(), (this.#_ = null), this.#Q);
      let V = this.#N.get(Y) ?? [],
        Q = [];
      for (let L of V)
        if (L < _) Q.push(L);
        else if (L >= _ + U) Q.push(L + X.length - U);
        else if (
          G === void 0 &&
          X.length === 0 &&
          Number.isSafeInteger(this.#Z)
        )
          this.#_ = this.#Z;
      (X.forEach((L, H) => {
        if (L?.source?.rpcId === this.#$) Q.push(_ + H);
      }),
        this.#N.set(Y, Q));
    }
    if (Z === "turn/end") {
      let Y = typeof N.reason === "string" ? N.reason : N.reason?.kind;
      if (
        Number.isSafeInteger(this.#_) &&
        N.turn === this.#_ &&
        Y &&
        Y !== "completed"
      )
        this.#Q = N.turn;
      if (N.turn === this.#_) this.#_ = null;
      this.#Z = null;
    }
    return this.#Q;
  }
}
function B1($) {
  return $ === "session-not-found" || $ === "session/not-found";
}
function O6($) {
  return (
    ["internal", "gateway/internal"].includes($?.code) &&
    ["session.history", "session.prompt"].includes($?.method) &&
    /stored log is corrupt|stored session "[^"\n]+" is corrupt|SessionFormatError:/u.test(
      $?.message ?? "",
    )
  );
}
var B6 = new WeakMap(),
  W$ = new WeakMap(),
  n5 = 30000,
  j2 = "sjwx",
  o5 = "[sj-weixin]",
  r5 = 16,
  T2 = Symbol("harness-attached");
function e0($, J) {
  console.warn(o5, $, J?.code ?? J?.name ?? "unknown");
}
function C6($) {
  if (!$) return;
  (($.value = null), ($.expiresAt = 0), ($.pending = null));
}
function j6($) {
  let J = W$.get($);
  if (!J) return;
  (W$.delete($),
    C6(J),
    J.controller.abort(
      new DOMException("Harness model catalog disposed", "AbortError"),
    ));
}
function s5() {
  try {
    let $ = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof $ === "string" && $.trim() ? { clientTimeZone: $ } : {};
  } catch {
    return {};
  }
}
function A6($) {
  let J = B6.get($);
  if (!J)
    ((J = {
      ownerships: new Map(),
      claims: new Map(),
      controls: new WeakMap(),
      reportedTurns: new Map(),
      nextOrder: 0,
    }),
      B6.set($, J));
  return J;
}
function A2($, J) {
  return new Promise((Z, N) => {
    let Y = () => J.removeEventListener("abort", _),
      _ = () => {
        (Y(), N(J.reason));
      };
    if (J.aborted) {
      _();
      return;
    }
    (J.addEventListener("abort", _, { once: !0 }),
      Promise.resolve()
        .then(() => {
          return (J.throwIfAborted(), $());
        })
        .then(
          (X) => {
            (Y(), Z(X));
          },
          (X) => {
            (Y(), N(X));
          },
        ));
  });
}
function W6($) {
  let J = typeof $?.owner;
  if (
    (J !== "object" && J !== "function") ||
    $.owner === null ||
    typeof $.key !== "string" ||
    !$.key
  )
    return null;
  return { owner: $.owner, key: $.key };
}
function q2($) {
  return (
    $ !== null &&
    typeof $ === "object" &&
    typeof $.provider === "string" &&
    Boolean($.provider) &&
    typeof $.model === "string" &&
    Boolean($.model) &&
    ($.reasoningEffort === void 0 ||
      (typeof $.reasoningEffort === "string" && Boolean($.reasoningEffort)))
  );
}
function t5($) {
  return (
    $ !== null &&
    typeof $ === "object" &&
    Array.isArray($.efforts) &&
    $.efforts.length > 0 &&
    $.efforts.every(
      (J) =>
        J !== null &&
        typeof J === "object" &&
        typeof J.id === "string" &&
        Boolean(J.id) &&
        typeof J.name === "string" &&
        Boolean(J.name) &&
        (J.description === void 0 || typeof J.description === "string"),
    ) &&
    ($.defaultEffort === void 0 ||
      (typeof $.defaultEffort === "string" && Boolean($.defaultEffort)))
  );
}
function D6($, J, { session: Z = !1 } = {}) {
  if (
    !$ ||
    typeof $ !== "object" ||
    !Array.isArray($.groups) ||
    !Array.isArray($.failures)
  )
    throw Error(`Harness returned an invalid response for ${J}`);
  for (let N of $.groups) {
    if (
      !N ||
      typeof N !== "object" ||
      typeof N.id !== "string" ||
      !N.id ||
      typeof N.name !== "string" ||
      !N.name ||
      !Array.isArray(N.models)
    )
      throw Error(`Harness returned an invalid response for ${J}`);
    for (let Y of N.models)
      if (
        !Y ||
        typeof Y !== "object" ||
        typeof Y.id !== "string" ||
        !Y.id ||
        typeof Y.name !== "string" ||
        !Y.name ||
        (Y.description !== void 0 && typeof Y.description !== "string") ||
        (Y.reasoning !== void 0 && !t5(Y.reasoning))
      )
        throw Error(`Harness returned an invalid response for ${J}`);
  }
  for (let N of $.failures)
    if (
      !N ||
      typeof N !== "object" ||
      typeof N.id !== "string" ||
      !N.id ||
      typeof N.name !== "string" ||
      !N.name ||
      (N.message !== void 0 && typeof N.message !== "string")
    )
      throw Error(`Harness returned an invalid response for ${J}`);
  if (Z && (!q2($.current) || typeof $.routable !== "boolean"))
    throw Error(`Harness returned an invalid response for ${J}`);
  return $;
}
function K6() {
  let $ = Error("Harness turn was stopped before producing a text reply");
  return (($.code = "turn-stopped"), $);
}
async function S6($, J) {
  if (!Array.isArray(J))
    throw Error("Harness returned an invalid workspace list");
  let Z = [];
  for (let N of J) if (N?.path === $ || (await m0(N?.path, $))) Z.push(N);
  if (Z.length > 1) throw Error("Harness returned ambiguous workspace paths");
  return Z[0] ?? null;
}
async function a5($, J) {
  if (!Array.isArray(J?.items) || !Array.isArray(J?.archivedSessionIds))
    throw Error("Harness returned an invalid response for workspace.list");
  let Z = await S6($, J.items);
  if (!Z) return null;
  if (
    !Array.isArray(Z.sessionIds) ||
    Z.sessionIds.some((N) => typeof N !== "string")
  )
    throw Error("Harness returned invalid session IDs for workspace.list");
  return Z;
}
function e5($) {
  if (typeof $ === "number" && Number.isFinite($))
    return $ < 1000000000000 ? $ * 1000 : $;
  if (typeof $ === "string" && $) {
    let J = Date.parse($);
    if (!Number.isNaN(J)) return J;
  }
  return null;
}
function $8($) {
  if (!$ || typeof $ !== "object") return null;
  let J = [
    $?.header?.lastActivityAt,
    $?.header?.updatedAt,
    $?.header?.createdAt,
    $?.projections?.values?.lastActivityAt,
    $?.projections?.values?.updatedAt,
    $?.projections?.values?.createdAt,
    $?.lastActivityAt,
    $?.updatedAt,
    $?.createdAt,
  ];
  for (let Z of J) {
    let N = e5(Z);
    if (N !== null) return N;
  }
  return null;
}
function J8($, J, Z) {
  if (!Array.isArray(Z?.items))
    throw Error("Harness returned an invalid response for session.list");
  let N = new Set(J),
    Y = new Map(
      Z.items.flatMap((_) =>
        typeof _?.sessionId === "string" ? [[_.sessionId, _]] : [],
      ),
    );
  return {
    workspace: $.path,
    sessions: $.sessionIds.map((_) => {
      let X = Y.get(_),
        G = X?.projections?.values?.title,
        U = {
          sessionId: _,
          title: typeof G === "string" ? G : null,
          archived: N.has(_),
          blank: X?.blank === !0,
          origin: X?.origin === "subagent" ? "subagent" : null,
          summaryAvailable: X !== void 0,
        },
        V = X?.projections?.asOfSeq;
      if (Number.isSafeInteger(V) && V >= -1) U.lastSeq = V;
      if (typeof X?.running === "boolean") U.running = X.running;
      let Q = $8(X);
      if (Q !== null) U.time = Q;
      return U;
    }),
  };
}
function D1($, J) {
  return new Promise((Z, N) => {
    if (J?.aborted) {
      N(J.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    let Y = setTimeout(() => {
        (J?.removeEventListener("abort", _), Z());
      }, $),
      _ = () => {
        (clearTimeout(Y),
          N(J.reason ?? new DOMException("Aborted", "AbortError")));
      };
    J?.addEventListener("abort", _, { once: !0 });
  });
}
function Z8($) {
  return (Array.isArray($) ? $ : [])
    .filter((J) => J?.type === "text" && typeof J.text === "string")
    .map((J) => J.text)
    .join(
      `
`,
    )
    .trim();
}
function F6($) {
  return Z8($?.data?.message?.content);
}
class P2 {
  #$ = new Map();
  #J = "";
  clear() {
    (this.#$.clear(), (this.#J = ""));
  }
  appendDelta($, J, Z) {
    if (typeof Z !== "string" || !Z) return;
    let N = Number.isSafeInteger($) ? $ : 0,
      Y = Number.isSafeInteger(J) ? J : 0;
    this.#J = "";
    let _ = this.#$.get(N) ?? new Map();
    (_.set(Y, (_.get(Y) ?? "") + Z), this.#$.set(N, _));
  }
  setCanonical($, J) {
    if (typeof J !== "string" || !J.trim()) return;
    if (!Number.isSafeInteger($)) {
      (this.#$.clear(), (this.#J = J.trim()));
      return;
    }
    ((this.#J = ""), this.#$.set($, new Map([[0, J.trim()]])));
  }
  get text() {
    if (this.#$.size === 0) return this.#J;
    return [...this.#$.entries()]
      .sort(([$], [J]) => $ - J)
      .map(([, $]) =>
        [...$.entries()]
          .sort(([J], [Z]) => J - Z)
          .map(([, J]) => J)
          .join(
            `
`,
          )
          .trim(),
      )
      .filter(Boolean).join(`

`);
  }
}
function U0($) {
  return typeof $ === "string" && $.trim() ? $.trim() : null;
}
function N8($) {
  if (!$ || typeof $ !== "object") return null;
  let J = U0($.message);
  if (J) return J;
  let Z = U0($.name),
    N = U0($.code);
  if (Z || N) return [Z ?? "Error", N].filter(Boolean).join(": ");
  return null;
}
function Y8($) {
  return (
    (Array.isArray($?.message?.content) ? $.message.content : [])
      .map((Z) => U0(Z?.toolCallId))
      .find(Boolean) ??
    U0($?.message?.source?.callId) ??
    U0($?.callId) ??
    U0($?.subCallId)
  );
}
function q6($, J) {
  let Z = [...J]
    .map((N) => N?.event ?? N)
    .filter(Boolean)
    .sort((N, Y) => (N.seq ?? -1) - (Y.seq ?? -1));
  for (let N of Z) {
    let Y = N.seq ?? -1;
    if (Y <= $.lastSeq) continue;
    if (
      (($.lastSeq = Y),
      $.started && $.turn === null && Number.isSafeInteger(N.data?.turn))
    )
      $.turn = N.data.turn;
    if (N.type === "turn/start") {
      let X = N.data?.turn ?? null;
      if ($.active && X !== $.turn) $.active = !1;
      if ($.turn !== null && X !== $.turn) $.completed = !0;
      $.openTurn = X;
      continue;
    }
    if (N.type === "user/message" && N.data?.source?.rpcId === $.promptRpcId) {
      (($.active = !0),
        ($.started = !0),
        ($.completed = !1),
        ($.turn = N.data?.turn ?? $.openTurn));
      continue;
    }
    if (N.type === "turn/end" && N.data?.turn === $.turn) {
      (($.active = !1), ($.completed = !0));
      continue;
    }
    let _ =
      $.active && (N.type !== "tool/call" || N.data?.turn === $.turn)
        ? _8(N)
        : null;
    if (_) $.toolCalls.set(_.callId, Object.freeze(_));
  }
}
function g$($, J, Z = []) {
  if (
    !$ ||
    !["object", "function"].includes(typeof $) ||
    typeof J !== "string" ||
    !J
  )
    return null;
  let N = A6($).ownerships.get(J);
  if (!N || N.size === 0) return null;
  for (let Y of N) q6(Y, Z);
  return (
    [...N]
      .filter(
        (Y) => Y.active && !Y.completed && typeof Y.reconnect === "function",
      )
      .sort((Y, _) => Y.order - _.order)[0] ?? null
  );
}
function P6($, J, Z = []) {
  return g$($, J, Z) !== null;
}
function _8($) {
  let J = $?.data;
  if ($?.type === "tool/call" && typeof J?.callId === "string")
    return { callId: J.callId, name: J.name, arguments: J.arguments };
  if (
    $?.type === "tool/code-dispatch-start" &&
    typeof J?.subCallId === "string"
  ) {
    let Z;
    try {
      Z = JSON.stringify(J.arguments);
    } catch {}
    return { callId: J.subCallId, name: J.name, arguments: Z };
  }
  return null;
}
class K1 {
  #$;
  #J;
  #N;
  #Z = null;
  #_ = null;
  #Q = !1;
  #Y = new P2();
  #H = new P2();
  #z = "";
  #L = !1;
  #X = null;
  #U = new Map();
  #V = null;
  constructor({ promptRpcId: $, afterSeq: J = -1 }) {
    ((this.#$ = $), (this.#J = new M2($, J)), (this.#N = J));
  }
  get finished() {
    return this.#L;
  }
  get lastSeq() {
    return this.#N;
  }
  get answer() {
    return this.#H.text.trim();
  }
  get reason() {
    return this.#X;
  }
  get turn() {
    return this.#_;
  }
  #O($, J) {
    if (!$ || $ === this.#z) return;
    ((this.#z = $), J({ type: "text", text: $ }));
  }
  consumeAll($) {
    let J = [],
      Z = (Y) => {
        if (Y.type === "text" && J.at(-1)?.type === "text") {
          J[J.length - 1] = Y;
          return;
        }
        J.push(Y);
      },
      N = [...$]
        .map((Y) => Y?.event ?? Y)
        .filter(Boolean)
        .sort((Y, _) => (Y.seq ?? -1) - (_.seq ?? -1));
    for (let Y of N) {
      if (this.#L) break;
      let _ = Y.seq ?? -1,
        X = this.#J.consume(Y);
      if (
        Y.type === "assistant/chunk" &&
        Y.data?.chunk?.type === "reasoning-delta"
      )
        continue;
      if (this.#_ === null) {
        if (_ <= this.#N) continue;
        if (this.#Q) {
          if (!Number.isSafeInteger(Y.data?.turn)) continue;
          ((this.#_ = Y.data.turn), (this.#Q = !1));
        } else {
          if (Y.type === "turn/start") {
            this.#Z = Y.data?.turn ?? null;
            continue;
          }
          if (Y.type === "user/message" && Y.data?.source?.rpcId === this.#$) {
            ((this.#N = _),
              (this.#_ = Y.data?.turn ?? this.#Z),
              (this.#Q = this.#_ === null));
            continue;
          }
          if (Y.type !== "turn/end" || X === null || X !== Y.data?.turn)
            continue;
          this.#_ = X;
        }
      }
      if (_ <= this.#N) continue;
      if (((this.#N = _), Y.type === "turn/start"))
        this.#Z = Y.data?.turn ?? null;
      if (Y.type === "user/message" && Y.data?.source?.rpcId === this.#$) {
        this.#_ = Y.data?.turn ?? this.#Z ?? this.#_;
        continue;
      }
      if (Y.type === "turn/end") {
        if (Y.data?.turn !== this.#_) continue;
        ((this.#L = !0), (this.#X = Y.data?.reason ?? null), (this.#Z = null));
        continue;
      }
      if (Y.data?.turn !== this.#_) continue;
      if (Y.type === "llm/retry") {
        this.#H.clear();
        continue;
      }
      if (
        Y.type === "assistant/chunk" &&
        Y.data?.chunk?.type === "text-delta"
      ) {
        let G = Y.data?.step ?? 0,
          U = Y.data.chunk.index ?? 0;
        (this.#Y.appendDelta(G, U, Y.data.chunk.text),
          this.#H.appendDelta(G, U, Y.data.chunk.text),
          this.#O(this.#Y.text, Z));
        continue;
      }
      if (Y.type === "assistant/message") {
        let G = Number.isSafeInteger(Y.data?.step) ? Y.data.step : null,
          U = Y.data?.message?.content;
        if (
          Y.data?.interrupted === !0 ||
          (Array.isArray(U) && U.some((V) => V?.type === "tool-call"))
        )
          this.#H.clear();
        else this.#H.setCanonical(G, F6(Y));
        (this.#Y.setCanonical(G, F6(Y)), this.#O(this.#Y.text, Z));
        continue;
      }
      if (Y.type === "tool/call") {
        this.#H.clear();
        let G = U0(Y.data?.name) ?? T("工具"),
          U = U0(Y.data?.callId) ?? U0(Y.data?.subCallId);
        if (U) this.#U.set(U, G);
        ((this.#V = G),
          Z({ type: "tool", name: G, ...(U ? { callId: U } : {}) }));
      } else if (Y.type === "tool/result") {
        let G = Y8(Y.data),
          U = (G ? this.#U.get(G) : null) ?? this.#V,
          V = N8(Y.data?.error);
        Z({
          type: "status",
          text: T("正在整理结果…"),
          ...(U ? { toolName: U } : {}),
          ...(V ? { error: V } : {}),
        });
      }
    }
    return J;
  }
}
class $$ extends Error {
  constructor($, J) {
    super(`${$}: ${J?.message ?? "unknown Harness RPC error"}`);
    ((this.name = "HarnessRpcError"),
      (this.method = $),
      (this.code = J?.code ?? "internal"),
      (this.details = J?.details ?? {}));
  }
}
class j0 extends Error {
  constructor($, J, { cause: Z, status: N } = {}) {
    let Y = Number.isInteger(N) ? `, HTTP ${N}` : "";
    super(`Harness ${J} transport failed (${$}${Y})`, { cause: Z });
    if (
      ((this.name = "HarnessTransportError"),
      (this.code = $),
      (this.method = J),
      Number.isInteger(N))
    )
      this.status = N;
  }
}
function X8($) {
  return (
    $ instanceof j0 &&
    $.code === "harness-timeout" &&
    $.method === "session.prompt"
  );
}
class R6 extends Error {
  constructor($) {
    super("Harness health RPC was rejected", { cause: $ });
    ((this.name = "HarnessHealthError"),
      (this.code = "harness-rpc-rejected"),
      (this.method = "host.describe"));
  }
}
class R2 extends Error {
  constructor($, J) {
    super(J);
    ((this.name = "HarnessInteractionError"), (this.code = $));
  }
}
class y0 extends Error {
  constructor($, { reason: J, providerCode: Z } = {}) {
    super(`Harness turn failed (${$})`);
    if (
      ((this.name = "HarnessTurnError"),
      (this.code = $),
      (this.promptAccepted = !0),
      J && typeof J === "object")
    )
      this.reason = J;
    if (typeof Z === "string" && Z) this.providerCode = Z;
  }
}
function E6($) {
  let J = U0($?.kind) ?? U0($);
  if (J === "error") {
    let Z = $?.error ?? $?.failure;
    return new y0("harness-turn-failed", {
      reason: $,
      providerCode: U0(Z?.code) ?? void 0,
    });
  }
  if (J === "max-tokens") return new y0("model-max-tokens", { reason: $ });
  if (J === "blocked") return new y0("turn-blocked", { reason: $ });
  if (["interrupted", "stopped", "cancelled", "canceled"].includes(J))
    return new y0("turn-interrupted", { reason: $ });
  if (J === "aborted") return new y0("turn-aborted", { reason: $ });
  return new y0("harness-turn-failed", { reason: $ });
}
function M6($) {
  if ($ === null || $ === void 0) return !0;
  return (U0($?.kind) ?? U0($)) === "completed";
}
function S2($, J) {
  let Z = Error("The Session is archived and cannot process this message.", {
    cause: J,
  });
  return (
    (Z.code = "session-archived"),
    (Z.promptAccepted = !1),
    (Z.details = { sessionId: $ }),
    Z
  );
}

export {
  $$,
  A2,
  A6,
  B1,
  C6,
  D1,
  D6,
  E2,
  E6,
  I0,
  J8,
  K1,
  K6,
  L6,
  M6,
  O1,
  O6,
  P6,
  Q1,
  R2,
  R6,
  S2,
  S6,
  T2,
  W6,
  X8,
  a0,
  a5,
  e0,
  g$,
  g4,
  h$,
  i4,
  j0,
  j2,
  j6,
  m0,
  q2,
  q6,
  s5,
  v$,
  y$,
  y0,
  z6,
};
