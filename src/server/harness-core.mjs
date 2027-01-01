/**
 * Core harness adapter facade, Cordis lifecycle tools & outbound return schemas
 */
import { randomUUID } from "node:crypto";
import { BUILTIN_PRESETS } from "../shared/builtin-presets.mjs";
import { formatTemplate as T, withTimeout as u } from "./shared-utils.mjs";
import {
  I$,
  T5,
  b$,
  S5,
  cleanupOutboundStaging,
  f5,
} from "./media-artifacts.mjs";
import {
  A6,
  K1,
  O1,
  P6,
  g$,
  i4,
  j6,
  m0,
  y$,
  T2,
  a0,
  h$,
} from "./harness-protocol.mjs";
import { f2 } from "./harness-rpc.mjs";

async function T6(
  $,
  { sessionId: J, promptRpcId: Z, baselineSeq: N },
  { signal: Y, maxPages: _ = 5, pageSize: X = 500 } = {},
) {
  let G = [],
    U;
  for (let L = 0; L < _; L++) {
    Y?.throwIfAborted();
    let H = await $(J, {
      signal: Y,
      maxMessages: X,
      ...(U === void 0 ? {} : { beforeSeq: U }),
    });
    if (!Array.isArray(H?.events)) throw Error("Invalid session history");
    let z = H.events
      .map((B) => B?.event ?? B)
      .filter((B) => Number.isSafeInteger(B?.seq));
    if (
      (G.push(...z),
      z.some((B) => B.type === "user/message" && B.data?.source?.rpcId === Z) ||
        H.hasMore !== !0 ||
        !z.length)
    )
      break;
    let W = z.reduce((B, O) => Math.min(B, O.seq), 1 / 0);
    if (W <= N || (U !== void 0 && W >= U)) break;
    U = W;
  }
  let V = new K1({ promptRpcId: Z, afterSeq: N });
  if ((V.consumeAll(G), !V.finished))
    return V.turn === null ? "unconfirmed" : "processing";
  return (V.reason?.kind ?? V.reason) === "completed" ? "completed" : "ended";
}
// Cordis 4 shares the root via a symbol. Older hosts expose ctx.root.
function hostRoot(ctx) {
  return ctx?.[Symbol.for("cordis.root")] ?? ctx?.root ?? ctx;
}
var F1 = new WeakMap();
function f6($) {
  let J = hostRoot($),
    Z = F1.get(J);
  if (Z) return Z;
  let N = $?.connection;
  if (typeof N?.createPeer !== "function") return;
  let Y = N.createPeer({ principal: { kind: "owner" }, interactions: "none" });
  return (
    F1.set(J, Y),
    $.effect?.(
      () => () => {
        if (F1.get(J) === Y) F1.delete(J);
        return Y.dispose();
      },
      "sj-weixin: shared Harness caller",
    ),
    Y
  );
}
var E1 = new WeakMap();
function G8($) {
  let J = $?.failure ?? ($?.isDSHRemoteError === !0 ? $ : void 0);
  if (
    J &&
    typeof J === "object" &&
    typeof J.code === "string" &&
    typeof J.message === "string"
  )
    return {
      code: J.code,
      message: J.message,
      details: J.details && typeof J.details === "object" ? J.details : {},
    };
  if ($?.name === "AbortError" || $?.name === "RemoteInvocationCancelled")
    return {
      code: "cancelled",
      message: $ instanceof Error ? $.message : "Harness request was cancelled",
      details: {},
    };
  return {
    code: "internal",
    message: $ instanceof Error ? $.message : String($),
    details: O1($).details,
  };
}
function A0($, J) {
  return Promise.resolve()
    .then(J)
    .then(
      (Z) => ({ rpcId: $.rpcId, result: { ok: !0, value: Z } }),
      (Z) => ({ rpcId: $.rpcId, result: { ok: !1, error: G8(Z) } }),
    );
}
function x6($, J, Z, N, Y) {
  return {
    namespace: $,
    method: J,
    args: Z,
    ...(N === void 0 ? {} : { signal: N }),
    ...(Y === void 0 ? {} : { peer: Y }),
  };
}
function m$($, J) {
  let Z = Error($);
  return ((Z.name = "UserQuestionError"), (Z.code = J), Z);
}
function k2($, J) {
  let Z = Error(J);
  return ((Z.failure = { code: $, message: J, details: {} }), Z);
}
function k6($) {
  if (typeof $?.snapshotEvents === "function") {
    let Z = $.snapshotEvents();
    if (Array.isArray(Z)) return Z;
  }
  let J = $?.events;
  return Array.isArray(J) ? J : null;
}
function U8($, J) {
  if (
    !$ ||
    typeof $ !== "object" ||
    $.sessionId !== J.sessionId ||
    !$.answer ||
    typeof $.answer !== "object" ||
    !Array.isArray($.answer.answers) ||
    $.answer.answers.length !== J.questions.length
  )
    return !1;
  return $.answer.answers.every((Z, N) => {
    let Y = J.questions[N];
    if (
      !Z ||
      typeof Z !== "object" ||
      Z.id !== Y.id ||
      !Array.isArray(Z.selected) ||
      Z.selected.some((G) => typeof G !== "string") ||
      new Set(Z.selected).size !== Z.selected.length ||
      (Z.custom !== void 0 && typeof Z.custom !== "string")
    )
      return !1;
    let _ = Z.custom?.trim();
    if (_ !== void 0 && !_) return !1;
    if (
      Y.multiSelect !== !0 &&
      ((_ !== void 0 && Z.selected.length > 0) || Z.selected.length > 1)
    )
      return !1;
    let X = new Set(Y.options?.map((G) => G.label) ?? []);
    return Z.selected.every((G) => X.has(G));
  });
}
function V8($) {
  if ($?.type === "event" && $.event && typeof $.event === "object")
    return [{ event: $.event }];
  let J = $?.type === "chunks" ? $.event : null;
  if (!J || typeof J !== "object")
    throw Error("Harness returned an invalid session history record");
  let { data: Z } = J,
    N = J.type,
    Y = N === "chunkrow/tool-call-chunks" ? Z?.args : Z?.texts;
  if (
    !Z ||
    !Array.isArray(Y) ||
    Y.length === 0 ||
    Y.some((X) => typeof X !== "string") ||
    !Array.isArray(Z.dt) ||
    Z.dt.length !== Y.length - 1
  )
    throw Error("Harness returned an invalid packed session chunk");
  let _ = J.time;
  return Y.map((X, G) => {
    if (G > 0) _ += Z.dt[G - 1];
    let U;
    if (N === "chunkrow/text-chunks")
      U = { type: "text-delta", index: Z.index, text: X };
    else if (N === "chunkrow/reasoning-chunks")
      U = { type: "reasoning-delta", index: Z.index, text: X };
    else if (N === "chunkrow/tool-call-chunks")
      U = {
        type: "tool-call-delta",
        index: Z.index,
        id: Z.id,
        ...(Object.hasOwn(Z, "name") ? { name: Z.name } : {}),
        argumentsDelta: X,
      };
    else
      throw Error(
        `Harness returned an unsupported packed session chunk: ${String(N)}`,
      );
    return {
      event: {
        type: "assistant/chunk",
        seq: J.seq + G,
        time: _,
        data: { turn: Z.turn, step: Z.step, chunk: U },
      },
    };
  });
}
function b2($) {
  if (!Array.isArray($))
    throw Error("Harness returned invalid session history records");
  return $.flatMap(V8);
}
class b6 {
  #$ = [];
  #J = null;
  #N = !1;
  #Z;
  #_;
  #Q;
  constructor($, J) {
    if (
      ((this.#Z = $),
      (this.#Q = J),
      (this.#_ = () => this.close()),
      $?.addEventListener("abort", this.#_, { once: !0 }),
      $?.aborted)
    )
      this.close();
  }
  push($) {
    if (this.#N) return;
    if (this.#J) {
      let J = this.#J;
      ((this.#J = null), J({ value: $, done: !1 }));
    } else this.#$.push($);
  }
  next() {
    if (this.#$.length > 0)
      return Promise.resolve({ value: this.#$.shift(), done: !1 });
    if (this.#N) return Promise.resolve({ value: void 0, done: !0 });
    return new Promise(($) => {
      this.#J = $;
    });
  }
  return() {
    return (this.close(), Promise.resolve({ value: void 0, done: !0 }));
  }
  close() {
    if (this.#N) return;
    if (
      ((this.#N = !0),
      this.#Z?.removeEventListener("abort", this.#_),
      this.#Q?.(),
      (this.#Q = null),
      this.#J)
    ) {
      let $ = this.#J;
      ((this.#J = null), $({ value: void 0, done: !0 }));
    }
  }
  [Symbol.asyncIterator]() {
    return this;
  }
}
const MAX_CURSOR_ENTRIES = 500;
class w6 {
  #$;
  #J;
  #N;
  #Z = new Set();
  #_ = new Map();
  #Q = new Map();
  #Y = new Map();
  #H = new Map();
  #z = [];
  #L = !1;
  constructor($, J, Z) {
    if (
      ((this.#$ = J),
      (this.#N = Z),
      (this.#J = f6($)),
      (this.host = Object.freeze({
        describe: (N) => A0(N, () => ({ ready: !0, transport: "typert" })),
      })),
      (this.workspace = Object.freeze({
        archiveSession: (N,Y)=>A0(N,()=>this.#X("workspace","archiveSession",{request:N.payload},Y)),
        list: (N, Y) => A0(N, () => this.#V(Y)),
        create: (N, Y) =>
          A0(N, () =>
            this.#X("workspace", "create", { request: N.payload }, Y),
          ),
      })),
      (this.sessions = Object.freeze({
        list: (N, Y) =>
          A0(N, () => this.#X("session", "list", { _request: N.payload }, Y)),
        create: (N, Y) =>
          A0(N, () => this.#X("session", "create", { request: N.payload }, Y)),
        adopt: (N, Y) => A0(N, () => this.#G(N.payload, Y)),
        inspect: (N, Y) =>
          A0(N, async () => {
            let { header: _ } = await this.#O(N.payload.sessionId, 1, Y);
            return { sessionId: _?.id, cwd: _?.cwd, origin: _?.origin };
          }),
        history: (N, Y) => A0(N, () => this.#K(N.payload, Y)),
        prompt: (N, Y) =>
          A0(N, () =>
            this.#X(
              "session",
              "prompt",
              { request: { requestId: N.rpcId, ...N.payload } },
              Y,
            ),
          ),
        selectModel: (N, Y) =>
          A0(N, () =>
            this.#X("session", "selectModel", { request: N.payload }, Y),
          ),
      })),
      (this.llm = Object.freeze({
        models: (N, Y) =>
          A0(N, async () => {
            let _ = await this.#E(Y);
            return { groups: _.groups, failures: _.failures };
          }),
      })),
      (this.events = Object.freeze({ mux: (N, Y) => this.#C(Y) })),
      (this.respond = (N) => Promise.resolve(this.#R(N))),
      typeof $?.on === "function")
    )
      (this.#z.push(
        $.on(
          "session/event",
          (N, Y) => {
            let _ = N?.id;
            if (typeof _ !== "string" || !Y || typeof Y !== "object") return;
            if (Number.isSafeInteger(Y.seq)) this.#D(_, Y.seq);
            this.#j({ type: "session/event", sessionId: _, event: Y });
          },
          { global: !0 },
        ),
      ),
        this.#z.push(
          $.on(
            "agent/assistant-stream",
            ({ agent: N, frame: Y }) => {
              this.#B(N, Y);
            },
            { global: !0 },
          ),
        ),
        this.#z.push(
          $.on(
            "agent/disposed",
            ({ agent: N }) => {
              let Y = N?.session?.id;
              if (typeof Y === "string") this.#H.delete(Y);
            },
            { global: !0 },
          ),
        ),
        this.#z.push(
          $.on("approval/request", (N, Y) => this.#q(N, Y), {
            global: !0,
            prepend: !0,
          }),
        ),
        this.#z.push(
          $.on("user-questions/request", (N, Y) => this.#A(N, Y), {
            global: !0,
            prepend: !0,
          }),
        ));
  }
  async #X($, J, Z, N) {
    return this.#$.invoke(x6($, J, Z, N, this.#J));
  }
  async #U($, J, Z, N) {
    let Y = new AbortController(),
      _ = N ? AbortSignal.any([N, Y.signal]) : Y.signal,
      X;
    try {
      X = (await this.#$.stream(x6($, J, Z, _, this.#J)))[
        Symbol.asyncIterator
      ]();
      let U = await X.next();
      if (U.done)
        throw Error(`Harness ${$}.${J} stream ended before its baseline`);
      return U.value;
    } finally {
      (Y.abort(new DOMException("Baseline received", "AbortError")),
        await Promise.resolve(X?.return?.()).catch(() => {
          return;
        }));
    }
  }
  async #V($) {
    let J = await this.#U("workspace", "follow", {}, $);
    if (J?.type !== "baseline" || !J.value || typeof J.value !== "object")
      throw Error("Harness workspace.follow returned no baseline");
    return J.value;
  }
  async #O($, J, Z) {
    let N = await this.#U(
      "session",
      "follow",
      {
        request: { address: { kind: "session", sessionId: $ }, maxMessages: J },
      },
      Z,
    );
    if (N?.type !== "snapshot" || !Number.isSafeInteger(N.cursor))
      throw Error("Harness session.follow returned no snapshot");
    return (this.#D($, N.cursor), N);
  }
  async #G({ sessionId: $, workspaceId: J, cwd: Z }, N) {
    let { header: Y } = await this.#O($, 1, N);
    if (Y?.id !== $ || typeof Y.cwd !== "string")
      throw Error("Harness returned an invalid Session header for adoption");
    if (Y.origin !== void 0)
      throw k2(
        "session-subagent-unsupported",
        "Only ordinary Sessions can be adopted",
      );
    let _ = Z;
    if (J !== void 0) {
      let G = (await this.#V(N)).items?.find((U) => U.workspaceId === J);
      if (Z !== void 0 || !G?.sessionIds?.includes($))
        throw k2(
          "session-workspace-ambiguous",
          "Session workspace membership changed during adoption",
        );
      _ = G.path;
    }
    if (!(await m0(Y.cwd, _)))
      throw k2(
        "session-workspace-ambiguous",
        "Session directory does not match its workspace",
      );
    return (N?.throwIfAborted(), { sessionId: $ });
  }
  async #K($, J) {
    let { sessionId: Z, maxMessages: N = 50, beforeSeq: Y } = $,
      _ = this.#cursor(Z);
    if (_ === void 0) {
      let G = await this.#O(Z, N, J);
      if (((_ = this.#cursor(Z) ?? G.cursor), Y === void 0 && _ === G.cursor))
        return {
          events: this.#W(Z, b2(G.records)),
          hasMore: G.hasMore === !0,
          ...(G.projections === void 0 ? {} : { projections: G.projections }),
        };
    }
    let X = await this.#X(
      "session",
      "page",
      {
        request: {
          address: { kind: "session", sessionId: Z },
          throughSeq: _,
          maxMessages: N,
          ...(Y === void 0 ? {} : { beforeSeq: Y }),
        },
      },
      J,
    );
    return {
      events: Y === void 0 ? this.#W(Z, b2(X.records)) : b2(X.records),
      hasMore: X.hasMore === !0,
    };
  }
  #B($, J) {
    let Z = $?.session?.id;
    if (typeof Z !== "string" || !J || typeof J !== "object") return;
    if (J.type === "start") {
      let _ = $?.session?.seq,
        X = Number.isSafeInteger(_) && _ >= 0 ? _ - 1 : (this.#cursor(Z) ?? -1);
      this.#H.set(Z, {
        attemptId: J.attemptId,
        turn: J.turn,
        step: J.step,
        startedAfterSeq: X,
        entries: [],
      });
      return;
    }
    let N = this.#H.get(Z);
    if (!N || N.attemptId !== J.attemptId) return;
    if (J.type === "end") {
      this.#H.delete(Z);
      return;
    }
    if (J.type !== "chunk" || J.index !== N.entries.length) return;
    let Y = {
      type: "transient",
      event: {
        type: "assistant/chunk",
        seq: N.startedAfterSeq + 1 - 1 / (J.index + 2),
        time: J.time,
        data: { turn: N.turn, step: N.step, chunk: J.chunk },
      },
    };
    (N.entries.push(Y),
      this.#j({ type: "session/event", sessionId: Z, event: Y.event }));
  }
  #W($, J) {
    let Z = this.#H.get($)?.entries ?? [];
    return Z.length === 0 ? J : [...J, ...Z];
  }
  #cursor(id) {
    const value = this.#Y.get(id);
    if (value !== undefined) this.#D(id, value);
    return value;
  }
  #D($, J) {
    let Z = this.#Y.get($);
    this.#Y.delete($);
    this.#Y.set($, Z === undefined || J > Z ? J : Z);
    if (this.#Y.size > MAX_CURSOR_ENTRIES)
      this.#Y.delete(this.#Y.keys().next().value);
  }
  #E($) {
    return this.#X("session", "modelCatalog", {}, $);
  }
  #C($) {
    let J;
    ((J = new b6($, () => this.#Z.delete(J))), this.#Z.add(J));
    for (let Z of this.#_.values()) J.push(this.#F(Z));
    for (let Z of this.#Q.values()) if (Z.available) J.push(this.#P(Z));
    return J;
  }
  #j($, J = randomUUID()) {
    let Z = { rpcId: J, payload: $ };
    for (let N of this.#Z) N.push(Z);
  }
  #M($) {
    let J = $?.session,
      Z = J?.id ?? $?.id,
      N = k6(J);
    if (typeof Z !== "string" || !N) return null;
    return P6(this.#N, Z, N) ? { sessionId: Z, events: N } : null;
  }
  #F($) {
    return {
      rpcId: $.rpcId,
      payload: {
        type: "question/requested",
        sessionId: $.sessionId,
        questions: $.questions,
      },
    };
  }
  #A($, J) {
    let Z = this.#M($?.agent);
    if (!Z) return J();
    let { sessionId: N } = Z,
      Y = $.signal;
    if (Y?.aborted)
      return Promise.reject(
        m$(
          "ask_user_question was aborted before the user answered",
          "ASK_ABORTED",
        ),
      );
    let _ = new AbortController(),
      X = () => _.abort(Y?.reason);
    (Y?.addEventListener("abort", X, { once: !0 }), ($.signal = _.signal));
    let G = this.#S($, { sessionId: N }),
      U = !1,
      V = Promise.resolve()
        .then(() => J())
        .catch((L) => {
          if (L?.code !== "NO_PROVIDER" && L?.code !== "ASK_ABORTED")
            console.warn(
              "[sj-weixin] the host user-question answerer failed; waiting for the Weixin answer:",
              L?.code ?? L?.name ?? "unknown",
            );
          return new Promise(() => {});
        });
    return Promise.race([
      V,
      G.promise.then((L) => {
        return ((U = !0), L);
      }),
    ]).finally(() => {
      if (
        (G.dismiss(Error("another client answered this question")),
        Y?.removeEventListener("abort", X),
        U)
      )
        _.abort(m$("the question was answered on Weixin", "ASK_ABORTED"));
    });
  }
  #S($, J) {
    let Z = null;
    return {
      promise: new Promise((Y, _) => {
        Z = {
          rpcId: randomUUID(),
          sessionId: J.sessionId,
          questions: $.questions,
          signal: $.signal,
          settle: (G, U) => {
            if (!this.#_.delete(Z.rpcId)) return;
            if (
              ($.signal?.removeEventListener("abort", X),
              this.#j({
                type: "question/resolved",
                sessionId: Z.sessionId,
                questionRpcId: Z.rpcId,
                outcome: G,
              }),
              G === "answered")
            )
              Y(U);
            else _(U);
          },
        };
        let X = () =>
          Z.settle(
            "cancelled",
            m$(
              "ask_user_question was aborted before the user answered",
              "ASK_ABORTED",
            ),
          );
        (this.#_.set(Z.rpcId, Z),
          $.signal?.addEventListener("abort", X, { once: !0 }),
          this.#j(this.#F(Z).payload, Z.rpcId));
      }),
      dismiss: (Y) => Z?.settle("cancelled", Y),
    };
  }
  #P($) {
    return {
      rpcId: $.rpcId,
      payload: {
        type: "approval/requested",
        sessionId: $.sessionId,
        approvalId: $.approvalId,
        competitive: !0,
        toolName: $.toolName,
        ...($.callId === void 0 ? {} : { callId: $.callId }),
        ...($.reason === void 0 ? {} : { reason: $.reason }),
      },
    };
  }
  #q($, J) {
    let Z = $?.agent?.session,
      N = Z?.id ?? $?.agent?.id,
      Y = k6(Z);
    if (typeof N !== "string" || !Y) return J();
    if (!g$(this.#N, N, Y)) return J();
    let X = $.signal;
    if (X?.aborted) return Promise.resolve("cancelled");
    let G = new Set([...this.#Q.values()].map((B) => B.approvalId)),
      U = new Set(),
      V;
    for (let B = Y.length - 1; B >= 0; B -= 1) {
      let O = Y[B];
      if (O.type === "approval/decided") U.add(O.data?.id);
      if (O.type !== "approval/asked") continue;
      let K = O.data?.id;
      if (
        !K ||
        U.has(K) ||
        G.has(K) ||
        ($.callId ?? null) !== (O.data?.callId ?? null)
      )
        continue;
      V = K;
      break;
    }
    if (!V) return J();
    let Q = new AbortController();
    $.signal = Q.signal;
    let L = !0,
      H,
      z = new Promise((B) => {
        H = B;
      }),
      D = {
        rpcId: randomUUID(),
        sessionId: N,
        approvalId: V,
        toolName: $.toolName,
        callId: $.callId,
        reason: $.reason,
        available: !0,
        settle: (B) => {
          if (!this.#Q.delete(D.rpcId)) return !1;
          if (
            (X?.removeEventListener("abort", W),
            this.#j({
              type: "approval/resolved",
              sessionId: N,
              approvalId: V,
              outcome: B,
            }),
            H(B),
            Q.abort(Error("approval settled")),
            $.signal === Q.signal)
          )
            $.signal = X;
          return !0;
        },
        withdraw: () => {
          if (!this.#Q.has(D.rpcId) || !D.available) return !1;
          if (
            ((D.available = !1),
            this.#j({
              type: "approval/resolved",
              sessionId: N,
              approvalId: V,
              outcome: "unavailable",
            }),
            !L)
          )
            D.settle("unavailable");
          return !0;
        },
      },
      W = () => D.settle("cancelled");
    if (
      (this.#Q.set(D.rpcId, D),
      X?.addEventListener("abort", W, { once: !0 }),
      X?.aborted)
    )
      W();
    if (
      (Promise.resolve()
        .then(() => {
          if (Q.signal.aborted) return "cancelled";
          return J();
        })
        .then(
          (B) => {
            if (B === "allowed-once" || B === "rejected") D.settle(B);
            else if (((L = !1), !D.available)) D.settle("unavailable");
          },
          (B) => {
            if (((L = !1), !Q.signal.aborted))
              console.warn(
                "[sj-weixin] native approval provider unavailable:",
                B?.code ?? B?.name,
              );
            if (!D.available) D.settle("unavailable");
          },
        ),
      !Q.signal.aborted)
    )
      this.#j(this.#P(D).payload, D.rpcId);
    return z;
  }
  #R($) {
    let J = this.#Q.get($?.rpcId);
    if (J) {
      if (!J.available) return { accepted: !1, reason: "not-pending" };
      if ($?.result?.ok === !1 && $?.result?.error?.code === "unavailable")
        return J.withdraw()
          ? { accepted: !0 }
          : { accepted: !1, reason: "not-pending" };
      let Y = $?.result?.value;
      if (
        $?.result?.ok !== !0 ||
        !Y ||
        typeof Y !== "object" ||
        Y.sessionId !== J.sessionId ||
        Y.approvalId !== J.approvalId ||
        (Y.outcome !== "allowed-once" && Y.outcome !== "rejected")
      )
        return { accepted: !1, reason: "bad-response" };
      return (J.settle(Y.outcome), { accepted: !0 });
    }
    let Z = this.#_.get($?.rpcId);
    if (!Z) return { accepted: !1, reason: "not-pending" };
    if ($?.result?.ok !== !0) {
      if ($?.result?.error?.code !== "cancelled")
        return { accepted: !1, reason: "bad-response" };
      return (
        Z.settle(
          "cancelled",
          m$("the user cancelled ask_user_question", "ASK_CANCELLED"),
        ),
        { accepted: !0 }
      );
    }
    if (!U8($.result.value, Z)) return { accepted: !1, reason: "bad-response" };
    let N = {
      answers: $.result.value.answer.answers.map((Y) => ({
        id: Y.id,
        selected: [...Y.selected],
        ...(Y.custom === void 0 ? {} : { custom: Y.custom }),
      })),
    };
    return (Z.settle("answered", N), { accepted: !0 });
  }
  dispose() {
    if (this.#L) return;
    ((this.#L = !0), j6(this));
    for (let $ of [...this.#Z]) $.close();
    this.#H.clear();
    for (let $ of [...this.#Q.values()]) $.settle("cancelled");
    for (let $ of [...this.#_.values()])
      $.settle(
        "cancelled",
        m$("the Weixin interaction adapter was disposed", "ASK_ABORTED"),
      );
    for (let $ of this.#z.splice(0).reverse()) $?.();
  }
}
function I6($) {
  let J = hostRoot($);
  if (!J || !["object", "function"].includes(typeof J))
    throw TypeError("A Cordis Host context is required");
  let Z = E1.get(J);
  if (Z) return Z;
  let N = $?.typertGateway;
  if (!N || typeof N.invoke !== "function" || typeof N.stream !== "function")
    throw TypeError("The modern Host Typert gateway is required");
  let Y = new w6($, N, J);
  if ((E1.set(J, Y), typeof $.effect === "function"))
    $.effect(
      () => () => {
        if (E1.get(J) === Y) E1.delete(J);
        return Y.dispose();
      },
      "sj-weixin: Harness API",
    );
  return Y;
}
function y6($) {
  return { apiProxy: I6($), interactionScope: hostRoot($) };
}
var __SJ_CHAT_STYLE =
  "手机微信/QQ对话：直接回应当前问题并承接上下文。说话简明直白、先给结论，简单问题 1-3 句讲清；复杂任务按需分点，关键数字、金额、文件名、状态与报错原因必须完整保留。不要主动提及当前工作目录、消息通道、渠道、沙盒或后台规则（除非用户主动问起或排查报错必需）；不要套固定开场白、能力菜单或结尾反问列表。只追问真正影响执行的关键缺项。";
function h6($, J = null) {
  let Z = new Map();
  return (
    $.systemPrompt.context({
      name: "shuangjin:conversation-style",
      order: 120,
      text: (N) => {
        let Y = N?.agent?.session?.id ?? N?.agent?.id,
          _ = Z.get(Y);
        if (!_ || (J && !J(N.agent))) return "";
        return _.prefix
          ? `${__SJ_CHAT_STYLE}

预设前置指令：
${_.prefix}`
          : __SJ_CHAT_STYLE;
      },
    }),
    async (N, Y, _ = "") => {
      let X = typeof _ === "string" ? _.trim().slice(0, 1000) : "",
        G = Z.get(N);
      Z.set(N, { count: (G?.count ?? 0) + 1, prefix: X });
      try {
        return await Y();
      } finally {
        let U = Z.get(N);
        if (U && U.count > 1) Z.set(N, { ...U, count: U.count - 1 });
        else Z.delete(N);
      }
    }
  );
}
var v6 = new WeakMap();
async function g6($, { signal: J } = {}) {
  try {
    let Z =
      typeof $?.get === "function" ? $.get("agentPresets") : $?.agentPresets;
    if (!Z || typeof Z.list !== "function")
      return { available: !1, defaultId: "", items: [] };
    let N = await u(() => Z.list(), { signal: J, timeoutMs: 1e4 }),
      Y = [],
      _ = new Set();
    if (!Array.isArray(N)) return { available: !1, defaultId: "", items: [] };
    for (let X of N) {
      if (X && typeof X === "object" && X.broken !== void 0) continue;
      let G = typeof X === "string" ? X : X?.id;
      if (
        typeof G !== "string" ||
        !/^[a-z0-9][a-z0-9-]{0,127}$/u.test(G) ||
        _.has(G)
      )
        continue;
      let rawU = [X?.name, X?.title, X?.displayName, X?.label]
          .find((v) => typeof v === "string" && v.trim())
          ?.trim()
          .slice(0, 128),
        bi = Object.hasOwn(BUILTIN_PRESETS, G) ? BUILTIN_PRESETS[G] : null,
        U = rawU ?? bi?.label ?? G,
        rawD =
          typeof X?.description === "string" && X.description.trim()
            ? X.description.trim().slice(0, 200)
            : "",
        Dsc = rawD || (!rawU ? (bi?.description ?? "") : "");
      (_.add(G),
        Y.push({ id: G, label: U, ...(Dsc ? { description: Dsc } : {}) }));
    }
    return {
      available: !0,
      defaultId: typeof Z.defaultId === "string" ? Z.defaultId : "",
      items: Y,
    };
  } catch {
    return { available: !1, defaultId: "", items: [] };
  }
}
async function Q8($, { signal: J, fresh: Z = !1 } = {}) {
  if (!$ || typeof $ !== "object") return g6($, { signal: J });
  let N = Date.now(),
    Y = v6.get($);
  if (!Z && Y?.value?.available && Y.expiresAt > N) return Y.value;
  let _ = await g6($, { signal: J });
  if (_.available) v6.set($, { value: _, expiresAt: Date.now() + 15000 });
  return _;
}
function m6($, J) {
  let Z = new f2({
      ...y6($),
      workspace: J,
      ungroupedWorkspace: J,
      fileIngressExecutor: ({ workspace: X, files: G, signal: U }) =>
        i4({ files: G }, { workspace: X, signal: U, retention: "turn" }),
      controlExecutor: ({ sessionId: X, action: G }) => {
        if (G !== "stop") return !1;
        try {
          const result = $?.sessionController?.cancel?.({ sessionId: X });
          // HarnessRpcClient.stopActiveTurn requires a synchronous confirmation.
          if (typeof result?.then === "function") {
            Promise.resolve(result).catch(() => {});
            return false;
          }
          return result?.accepted === true;
        } catch {
          return !1;
        }
      },
    }),
    ownedTurn = (X, G) => {
      let U = G?.session;
      if (!U || b$(U) !== X) return null;
      let V = k6(U);
      return V ? g$(hostRoot($), X, V) : null;
    },
    N = (X, G) => ownedTurn(X, G)?.channelOrigin ?? null,
    __hasChTurn = (G) => {
      let X = G?.session?.id ?? G?.id;
      if (!X) return !1;
      if (N(X, G)) return !0;
      let U = G?.session;
      if (
        !U ||
        b$(U) !== X ||
        U?.header?.origin === "subagent" ||
        U?.origin === "subagent" ||
        G?.parent
      )
        return !1;
      let rows = [...(A6(hostRoot($)).ownerships.get(X) ?? [])].filter(
        (o) => o && !o.completed && Boolean(o.channelOrigin),
      );
      if (!rows.length) return !1;
      let V = k6(U);
      if (!Array.isArray(V)) return !0;
      let rpcIds = new Set(rows.map((o) => o.promptRpcId).filter(Boolean));
      for (let idx = V.length - 1; idx >= 0; idx -= 1) {
        let ev = V[idx];
        if (ev?.type === "turn/end") break;
        if (ev?.type === "user/message")
          return rpcIds.has(ev.data?.source?.rpcId);
        if (
          ev?.type === "agent/inbox/spliced" &&
          Array.isArray(ev.data?.inserted)
        ) {
          if (ev.data.inserted.some((m) => m?.source?.rpcId))
            return ev.data.inserted.some((m) => rpcIds.has(m?.source?.rpcId));
        }
      }
      return !0;
    },
    Y = $.systemPrompt?.context ? h6($, __hasChTurn) : (X, G) => G();
  return Object.freeze({
    ensureRunning: (X) => Z.ensureRunning(X),
    sessionExists: (X, G) => Z.sessionExists(X, G),
    inspectBoundSession: (X, G) => Z.inspectBoundSession(X, G),
    async inspectPromptOutcome(
      { sessionId: X, promptRpcId: G, baselineSeq: U },
      V = {},
    ) {
      return T6(
        (Q, L) => Z.readSessionHistory(Q, L),
        { sessionId: X, promptRpcId: G, baselineSeq: U },
        V,
      );
    },
    createSession: (X) => Z.createSession(X),
    closeSession: (id) => Z.archiveUnusedSession(id),
    adoptWorkspaceSessions: (X, options) => Z.adoptWorkspaceSessions(X, options),
    listSessionsForGrouping: async () => {
      let [w, s] = await Promise.all([
        Z.rpc("workspace.list", {}, 30000, {}),
        Z.rpc("session.list", {}, 30000, {}),
      ]);
      return {
        workspaces: Array.isArray(w?.items) ? w.items : [],
        sessions: Array.isArray(s?.items) ? s.items : [],
      };
    },
    selectSessionModel: (X, G, U) => Z.selectSessionModel(X, G, U),
    stopActiveTurn: (X, G, U) => Z.stopActiveTurn(X, G, U),
    ask: async (X, G, { channelOrigin: U, promptPrefix: V, ...Q } = {}) => {
      let H =
        U?.scope === "direct" &&
        ["weixin", "qq"].includes(U.channel) &&
        typeof U.botId === "string" &&
        typeof U.senderId === "string"
          ? Object.freeze({
              channel: U.channel,
              botId: U.botId,
              scope: "direct",
              senderId: U.senderId,
            })
          : null;
      return Y(X, () => Z.ask(X, G, { ...Q, channelOrigin: H }), V);
    },
    channelOriginFor: N,
    attachArtifactConsumer: (agent, origin) => {
      const sessionId = b$(agent?.session),
        owner = ownedTurn(sessionId, agent);
      if (!owner || owner.channelOrigin !== origin || owner.turn !== T5(agent))
        return !1;
      y$.claimOwnedTurn(sessionId, owner.promptRpcId, owner.turn);
      return !0;
    },
    listModels: (X) => Z.listModels(X),
    listPresets: (X) => Q8($, X),
    listWorkspaceSessions: (X, G) => Z.listWorkspaceSessions(X, G),
    async sessionInWorkspace(X, G, U) {
      return (await Z.listWorkspaceSessions(G, U)).sessions.some(
        (Q) => Q.sessionId === X && Q.origin !== "subagent",
      );
    },
    async assertSessionWorkspace(X, G, U) {
      if (
        !(await Z.listWorkspaceSessions(G, U)).sessions.some(
          (Q) => Q.sessionId === X && Q.origin !== "subagent",
        )
      ) {
        let Q = await Z.sessionWorkspaceMembership(X, G, U);
        if (Q === "same") return;
        let L =
          Q === "other"
            ? "session-in-other-workspace"
            : "session-workspace-changed";
        throw Object.assign(Error(L), { code: L });
      }
    },
    sessionWorkspaceMembership: (X, G, U) =>
      Z.sessionWorkspaceMembership(X, G, U),
    async selectableSessionInWorkspace(X, G, U) {
      return (await Z.listWorkspaceSessions(G, U)).sessions.some(
        (Q) =>
          Q.sessionId === X &&
          Q.origin !== "subagent" &&
          !Q.archived &&
          Q.summaryAvailable,
      );
    },
  });
}

export {
  A6,
  I$,
  S5,
  T,
  T2,
  a0,
  cleanupOutboundStaging,
  f2 as HarnessRpcClient,
  f5,
  g6,
  h$,
  hostRoot,
  m0,
  m6,
  u,
  w6 as HarnessAdapter,
  y$,
};
