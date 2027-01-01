/**
 * Harness JSON-RPC & interaction duplex stream client (f2)
 */
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { performance as W1 } from "node:perf_hooks";
import { formatTemplate as T, withTimeout as u } from "./shared-utils.mjs";
import { $6, L2, N6, Y6, _6, a4, n4, t4 } from "./media-artifacts.mjs";
import {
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
  M6,
  O1,
  O6,
  Q1,
  R2,
  R6,
  S2,
  S6,
  T2,
  W6,
  X8,
  a5,
  e0,
  g4,
  j0,
  j2,
  m0,
  q2,
  q6,
  s5,
  y$,
  y0,
  z6,
} from "./harness-protocol.mjs";

const i5 = mkdir;

class f2 {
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
  #hiddenSessions = new Set();
  constructor({
    apiProxy: $,
    interactionScope: J = $,
    workspace: Z,
    ungroupedWorkspace: N,
    interactionReconnectDelayMs: Y = 500,
    commandExecutor: _,
    controlExecutor: X,
    sessionMaintenanceExecutor: G,
    fileIngressExecutor: U,
  }) {
    if (!$ || typeof $ !== "object")
      throw TypeError("HarnessClient requires the current Host apiProxy");
    if (!J || !["object", "function"].includes(typeof J))
      throw TypeError("interactionScope must identify the current Host");
    ((this.#$ = $),
      (this.#J = Z),
      (this.#N = N),
      (this.#Z = Y),
      (this.#_ = _),
      (this.#Q = X),
      (this.#Y = G),
      (this.#H = U),
      (this.#z = A6(J)),
      (this.#L = this.#z.ownerships),
      (this.#X = this.#z.claims),
      (this.#U = this.#z.controls));
  }
  async rpc($, J = {}, Z = 30000, N = {}) {
    let Y = W1.now(),
      _ = (Q) =>
        Object.assign(Q, {
          durationMs: Math.round(W1.now() - Y),
          timeoutMs: Z,
          transport: "host-api",
        }),
      X = N.rpcId ?? `${j2}-${randomUUID()}`,
      G = AbortSignal.timeout(Z),
      U = N.signal ? AbortSignal.any([N.signal, G]) : G,
      V;
    try {
      let [Q, L, H] = $.split("."),
        z = {
          host: "host",
          workspace: "workspace",
          session: "sessions",
          llm: "llm",
        }[Q],
        D = z && this.#$[z];
      if (
        H !== void 0 ||
        !Object.hasOwn(D ?? {}, L) ||
        typeof D[L] !== "function"
      )
        throw new j0("harness-api-not-found", $);
      V = {
        type: "server-response",
        ...(await A2(() => D[L]({ rpcId: X, payload: J }, U), U)),
      };
    } catch (Q) {
      if (N.signal?.aborted) throw Q;
      if (Q instanceof j0) throw _(Q);
      throw _(
        new j0(G.aborted ? "harness-timeout" : "harness-connect-failed", $, {
          cause: Q,
        }),
      );
    }
    if (V?.type !== "server-response" || V?.rpcId !== X)
      throw _(
        new j0("harness-response-invalid", $, {
          cause: Error(`Harness returned an invalid response for ${$}`),
        }),
      );
    if (
      !V.result ||
      typeof V.result !== "object" ||
      typeof V.result.ok !== "boolean"
    )
      throw _(
        new j0("harness-response-invalid", $, {
          cause: Error(`Harness returned an invalid result for ${$}`),
        }),
      );
    if (!V.result?.ok) throw _(new $$($, V.result?.error));
    return V.result.value;
  }
  async health($ = {}) {
    try {
      return (await this.rpc("host.describe", {}, 5000, $), !0);
    } catch (J) {
      if (J instanceof $$) throw new R6(J);
      throw J;
    }
  }
  ensureRunning($ = {}) {
    return this.health($);
  }
  async listWorkspaceSessions($, J = {}) {
    await this.ensureRunning(J);
    let Z = await this.rpc("workspace.list", {}, 30000, J),
      N = await a5($, Z),
      Y = await this.rpc("session.list", {}, 30000, J);
    if (!Array.isArray(Y?.items))
      throw Error("Harness returned an invalid response for session.list");
    let _ = new Map();
    for (let Q of Z.items) {
      if (
        !Array.isArray(Q?.sessionIds) ||
        Q.sessionIds.some((L) => typeof L !== "string" || !L) ||
        new Set(Q.sessionIds).size !== Q.sessionIds.length
      )
        throw Error("Harness returned invalid session IDs for workspace.list");
      for (let L of Q.sessionIds) _.set(L, (_.get(L) ?? 0) + 1);
    }
    let X = new Map();
    for (let Q of Y.items) {
      if (typeof Q?.sessionId !== "string" || !Q.sessionId)
        throw Error("Harness returned an invalid response for session.list");
      X.set(Q.sessionId, (X.get(Q.sessionId) ?? 0) + 1);
    }
    let G = new Map(Y.items.map((Q) => [Q.sessionId, Q])),
      U = new Set(
        (N?.sessionIds ?? []).filter(
          (Q) =>
            _.get(Q) === 1 &&
            (X.get(Q) ?? 0) < 2 &&
            typeof G.get(Q)?.cwd !== "string",
        ),
      ),
      V = new Map();
    for (let Q of Y.items) {
      if (X.get(Q.sessionId) !== 1 || typeof Q.cwd !== "string") continue;
      if (!V.has(Q.cwd)) V.set(Q.cwd, await m0(Q.cwd, $));
      if (V.get(Q.cwd)) U.add(Q.sessionId);
    }
    return J8(
      { path: N?.path ?? $, sessionIds: [...U] },
      Z.archivedSessionIds,
      Y,
    );
  }
  async sessionWorkspaceMembership($, J, Z = {}) {
    await this.ensureRunning(Z);
    let N = await this.rpc("workspace.list", {}, 30000, Z);
    if (!Array.isArray(N?.items) || !Array.isArray(N?.archivedSessionIds))
      throw Error("Harness returned an invalid response for workspace.list");
    if (N.archivedSessionIds.includes($)) return "archived";
    let Y = [];
    for (let U of N.items) {
      if (
        !Array.isArray(U?.sessionIds) ||
        U.sessionIds.some((V) => typeof V !== "string" || !V)
      )
        throw Error("Harness returned invalid session IDs for workspace.list");
      if (U.sessionIds.includes($)) Y.push(U);
    }
    let _ = await this.rpc("session.list", {}, 30000, Z);
    if (!Array.isArray(_?.items))
      throw Error("Harness returned an invalid response for session.list");
    let X = _.items.filter((U) => U?.sessionId === $);
    if (X.length > 1) return "ambiguous";
    let G = X[0];
    if (G?.origin === "subagent") return "unknown";
    if (typeof G?.cwd === "string" && G.cwd.trim())
      return (await m0(G.cwd, J)) ? "same" : "other";
    if (Y.length > 1) return "ambiguous";
    if (!Y.length) return "unknown";
    return (await m0(Y[0].path, J)) ? "same" : "unknown";
  }
  async inspectBoundSession($, J = {}) {
    await this.ensureRunning(J);
    let Z = await this.rpc("workspace.list", {}, 30000, J);
    if (!Array.isArray(Z?.archivedSessionIds))
      throw new j0("harness-response-invalid", "workspace.list");
    if (Z.archivedSessionIds.includes($)) throw S2($);
    let N = await this.rpc("session.list", {}, 30000, J);
    if (
      !Array.isArray(N?.items) ||
      N.items.filter((_) => _?.sessionId === $).length > 1
    )
      throw Object.assign(Error("Session identity is ambiguous"), {
        code: "session-workspace-changed",
      });
    let Y = await this.#G("session.inspect", { sessionId: $ }, 30000, J);
    if (
      Y?.sessionId !== $ ||
      typeof Y.cwd !== "string" ||
      !Y.cwd.trim() ||
      Y.cwd.length > 4096 ||
      Y.origin !== void 0
    )
      throw Object.assign(Error("Session directory cannot be verified"), {
        code: "session-workspace-changed",
      });
    return { sessionId: $, workspace: Y.cwd };
  }
  async listModels($ = {}) {
    if (
      ($.signal?.throwIfAborted(),
      await this.ensureRunning($),
      $.signal?.throwIfAborted(),
      $.fresh === !0)
    )
      try {
        let Y = await this.rpc("llm.models", {}, 30000, $);
        return D6(Y, "llm.models");
      } finally {
        C6(W$.get(this.#$));
      }
    let J = W$.get(this.#$);
    if (!J)
      ((J = {
        value: null,
        expiresAt: 0,
        pending: null,
        controller: new AbortController(),
      }),
        W$.set(this.#$, J));
    if (J.value && Date.now() < J.expiresAt) return structuredClone(J.value);
    if (!J.pending) {
      let Y = this.rpc("llm.models", {}, 30000, {
        ...$,
        signal: J.controller.signal,
      })
        .then((_) => {
          let X = structuredClone(D6(_, "llm.models"));
          if (W$.get(this.#$) === J && J.pending === Y)
            ((J.value = X), (J.expiresAt = Date.now() + n5));
          return X;
        })
        .finally(() => {
          if (J.pending === Y) J.pending = null;
        });
      J.pending = Y;
    }
    let Z = J.pending,
      N = await A2(() => Z, $.signal ?? J.controller.signal);
    return structuredClone(N);
  }
  async selectSessionModel($, J, Z = {}) {
    if (typeof $ !== "string" || !$) throw TypeError("sessionId is required");
    if (!q2(J)) throw TypeError("A provider and model are required");
    await this.ensureRunning(Z);
    let N = (Y) => {
      let _ = Y && Z.signal ? AbortSignal.any([Y, Z.signal]) : (Y ?? Z.signal);
      return this.rpc(
        "session.selectModel",
        {
          sessionId: $,
          provider: J.provider,
          model: J.model,
          ...(J.reasoningEffort === void 0
            ? {}
            : { reasoningEffort: J.reasoningEffort }),
        },
        30000,
        _ ? { ...Z, signal: _ } : Z,
      );
    };
    try {
      let Y = this.#Y
        ? await this.#Y({ sessionId: $, operation: N })
        : await N();
      if (!Y || typeof Y !== "object" || !q2(Y.selected))
        throw new j0("harness-response-invalid", "session.selectModel");
      return Y;
    } catch (Y) {
      if (Z.signal?.aborted) throw Y;
      throw E2(Y, { stage: "session.prepare", sessionId: $ });
    }
  }
  async isSessionRunning($, J = {}) {
    if (typeof $ !== "string" || !$) throw TypeError("sessionId is required");
    await this.ensureRunning(J);
    let Z = await this.rpc("session.list", {}, 30000, J);
    if (!Z || typeof Z !== "object" || !Array.isArray(Z.items))
      throw Error("Harness returned an invalid response for session.list");
    for (let N of Z.items)
      if (
        !N ||
        typeof N !== "object" ||
        typeof N.sessionId !== "string" ||
        !N.sessionId ||
        typeof N.running !== "boolean"
      )
        throw Error("Harness returned an invalid response for session.list");
    return Z.items.find((N) => N.sessionId === $)?.running ?? !1;
  }
  async adoptWorkspaceSession($, J = {}) {
    return g4(this, $, J, 30000, "session.adopt");
  }
  async adoptWorkspaceSessions(
    workspace,
    { allowedSessionIds, excludeSessionIds, signal } = {},
  ) {
    if (!workspace || !allowedSessionIds?.size) return 0;
    const options = { signal };
    const workspaceId = await this.workspaceId({ workspace, signal });
    const sessions = await this.rpc("session.list", {}, 30000, options);
    const groups = await this.rpc("workspace.list", {}, 30000, options);
    const joined = new Set([
      ...(groups.archivedSessionIds ?? []),
      ...(groups.items ?? []).flatMap((g) => g.sessionIds ?? []),
    ]);
    let count = 0;
    for (const s of sessions.items ?? []) {
      const id = s?.sessionId;
      if (
        !id ||
        joined.has(id) ||
        !allowedSessionIds.has(id) ||
        this.#hiddenSessions.has(id) ||
        excludeSessionIds?.has(id) ||
        s.origin === "subagent" ||
        s.archived ||
        typeof s.cwd !== "string" ||
        !(await m0(s.cwd, workspace))
      )
        continue;
      await this.rpc(
        "session.adopt",
        { workspaceId, sessionId: id },
        30000,
        options,
      );
      count++;
    }
    return count;
  }
  async isUngroupedWorkspace($) {
    return m0($, this.#N);
  }
  async workspaceId($ = {}) {
    let { workspace: J = this.#J, ...Z } = $,
      { items: N } = await this.rpc("workspace.list", {}, 30000, Z),
      Y = await S6(J, N);
    if (Y) return Y.workspaceId;
    return (await this.rpc("workspace.create", { path: J }, 30000, Z)).workspace
      .workspaceId;
  }
  async createSession($ = {}) {
    let J = $.workspace ?? this.#J,
      hidden = $.hiddenSession === !0,
      Z = !hidden && (await this.isUngroupedWorkspace(J));
    if (hidden || Z) await i5(J, { recursive: !0 });
    await this.ensureRunning($);
    if (!hidden && Z && $.allowedSessionIds?.size)
      await this.adoptWorkspaceSessions(J, $);
    let N;
    if (hidden) N = { cwd: J };
    else if (Z)
      try {
        N = { workspaceId: await this.workspaceId({ ...$, workspace: J }) };
      } catch {
        N = { cwd: J };
      }
    else N = { workspaceId: await this.workspaceId($) };
    if ($.agentPreset != null) {
      if (
        typeof $.agentPreset !== "string" ||
        !/^[a-z0-9][a-z0-9-]{0,127}$/u.test($.agentPreset)
      )
        throw TypeError("Invalid agent preset");
      N.agentPreset = $.agentPreset;
    }
    let Y = await this.rpc("session.create", N, 30000, $);
    if (typeof Y?.sessionId !== "string" || !Y.sessionId)
      throw new j0("harness-response-invalid", "session.create");
    if (hidden) {
      if (this.#hiddenSessions.size >= 1024) {
        let oldest = this.#hiddenSessions.values().next().value;
        if (oldest !== void 0) this.#hiddenSessions.delete(oldest);
      }
      this.#hiddenSessions.add(Y.sessionId);
    }
    return Y.sessionId;
  }
  async archiveUnusedSession(sessionId) {
    const rows = await this.rpc("session.list", {}, 5000);
    const row = rows?.items?.find((s) => s.sessionId === sessionId);
    if (!row || row.running !== false || row.origin === "subagent")
      return false;
    const history = await this.rpc(
      "session.history",
      { sessionId, maxMessages: 1 },
      5000,
    );
    if (
      !Array.isArray(history?.events) ||
      history.hasMore ||
      history.events.some(
        (e) =>
          ![
            "session/create",
            "session/title",
            "session/model",
            "session/created",
          ].includes((e.event ?? e)?.type),
      )
    )
      return false;
    const result = await this.rpc(
      "workspace.archiveSession",
      { sessionId },
      5000,
    );
    return result?.archivedSessionIds?.includes(sessionId) === true;
  }
  async executeCommand($, J, Z = {}) {
    if (typeof $ !== "string" || !$) throw TypeError("sessionId is required");
    if (typeof J !== "string" || !J)
      throw TypeError("command line is required");
    if (!this.#_) {
      let N = Error("Harness command execution is unavailable");
      throw ((N.code = "commands-unavailable"), N);
    }
    try {
      return await this.#_($, J, Z);
    } catch (N) {
      if (N?.failure && typeof N.failure === "object")
        throw new $$("commands.execute", N.failure);
      throw N;
    }
  }
  async readSessionHistory(
    $,
    { maxMessages: J = 50, beforeSeq: Z, timeoutMs: N = 1e4, ...Y } = {},
  ) {
    if (typeof $ !== "string" || !$) throw TypeError("sessionId is required");
    if (
      !Number.isSafeInteger(J) ||
      J < 1 ||
      (Z !== void 0 && (!Number.isSafeInteger(Z) || Z < 0))
    )
      throw TypeError("Invalid history pagination");
    return this.rpc(
      "session.history",
      {
        sessionId: $,
        maxMessages: J,
        ...(Z === void 0 ? {} : { beforeSeq: Z }),
      },
      N,
      Y,
    );
  }
  async #V($, J = {}) {
    let Z = await this.rpc("workspace.list", {}, 30000, J);
    if (
      !Array.isArray(Z?.archivedSessionIds) ||
      Z.archivedSessionIds.some((N) => typeof N !== "string" || !N)
    )
      throw new j0("harness-response-invalid", "workspace.list");
    return Z.archivedSessionIds.includes($);
  }
  async #O($, J, Z) {
    try {
      if (await this.#V($, J)) return S2($, Z);
      if (O6(Z))
        return Object.assign(
          Error("Stored Session log is unreadable", { cause: Z }),
          {
            code: "session-unreadable",
            method: Z.method,
            details: { reason: "session-log-corrupt" },
          },
        );
    } catch (N) {
      if (J?.signal?.aborted) throw J.signal.reason ?? N;
    }
    return null;
  }
  async #G($, J, Z, N) {
    try {
      return await this.rpc($, J, Z, N);
    } catch (Y) {
      if (N?.signal?.aborted) throw N.signal.reason ?? Y;
      if (
        Y instanceof $$ &&
        (["internal", "gateway/internal"].includes(Y.code) || B1(Y.code))
      )
        throw (await this.#O(J.sessionId, { signal: N?.signal }, Y)) ?? Y;
      throw Y;
    }
  }
  async #K($, J, { signal: Z } = {}) {
    for (let N = 0; N < 5; N += 1) {
      if (Z?.aborted) return !1;
      try {
        if (
          (
            (
              await this.#G(
                "session.history",
                { sessionId: $, maxMessages: 50 },
                30000,
                { signal: Z },
              )
            )?.events ?? []
          ).some((X) => {
            let G = X?.event ?? X;
            if (G?.type === "user/message") return G?.data?.source?.rpcId === J;
            if (G?.type === "agent/inbox/spliced")
              return (G?.data?.inserted ?? []).some(
                (U) => U?.source?.rpcId === J,
              );
            return !1;
          })
        )
          return !0;
      } catch (Y) {
        if (Z?.aborted) throw Z.reason ?? Y;
      }
      if (N < 4) await D1(2000, Z);
    }
    return !1;
  }
  async sessionExists($, J = {}) {
    if (await this.#V($, J)) return !0;
    try {
      return (
        await this.#G(
          "session.history",
          { sessionId: $, maxMessages: 1 },
          30000,
          J,
        ),
        !0
      );
    } catch (Z) {
      if (Z.code === "session-archived") return !0;
      if (Z instanceof $$ && B1(Z.code)) return !1;
      throw Z;
    }
  }
  async respondInteraction($, J, Z = {}) {
    if (typeof $ !== "string" || !$) throw TypeError("rpcId is required");
    if (!J || typeof J !== "object" || typeof J.ok !== "boolean")
      throw TypeError("A Harness RPC result is required");
    let N = AbortSignal.timeout(Z.timeoutMs ?? 30000),
      Y = Z.signal ? AbortSignal.any([Z.signal, N]) : N,
      _ = { type: "client-response", rpcId: $, result: J },
      X = await A2(() => this.#$.respond(_), Y);
    if (X?.accepted === !0) return X;
    if (
      X?.accepted !== !1 ||
      (X.reason !== "bad-response" && X.reason !== "not-pending")
    )
      throw Error("Harness returned an invalid interaction response receipt");
    let G = X.reason;
    throw new R2(
      `interaction-${G}`,
      `Harness interaction response was rejected (${G})`,
    );
  }
  async watchInteractions(
    $,
    {
      signal: J,
      onInteraction: Z,
      onResolved: N,
      onOpen: Y,
      ownership: _,
      onDiagnostic: X,
    } = {},
  ) {
    if (typeof $ !== "string" || !$) throw TypeError("sessionId is required");
    if (!J || typeof J.addEventListener !== "function")
      throw TypeError("watchInteractions requires an AbortSignal");
    if (Z !== void 0 && typeof Z !== "function")
      throw TypeError("onInteraction must be a function");
    if (N !== void 0 && typeof N !== "function")
      throw TypeError("onResolved must be a function");
    if (Y !== void 0 && typeof Y !== "function")
      throw TypeError("onOpen must be a function");
    let G = 0,
      U,
      V = () => {
        try {
          Promise.resolve(
            X?.({ attempts: G, ...(U ? { lastFailureReason: U } : {}) }),
          ).catch(() => {
            return;
          });
        } catch {}
      };
    while (!J.aborted) {
      ((G += 1), V());
      try {
        await this.#I($, {
          signal: J,
          onInteraction: Z,
          onResolved: N,
          onOpen: Y,
          ownership: _,
        });
      } catch (Q) {
        if (J.aborted) return;
        ((U = O1(Q).details.reason),
          V(),
          e0("Harness interaction stream disconnected:", Q));
      }
      if (J.aborted) return;
      try {
        await D1(this.#Z, J);
      } catch {
        if (J.aborted) return;
        throw Error("Harness interaction reconnect wait failed");
      }
    }
  }
  #B($, J) {
    let Z = this.#L.get($) ?? new Set();
    ((J.order = this.#z.nextOrder),
      (this.#z.nextOrder += 1),
      Z.add(J),
      this.#L.set($, Z));
  }
  #W($, J) {
    let Z = this.#L.get($);
    if ((Z?.delete(J), Z?.size === 0)) this.#L.delete($);
    for (let [N, Y] of this.#X) if (Y.ownership === J) this.#X.delete(N);
  }
  #D($) {
    if (!$.control) return;
    let J = this.#U.get($.control.owner);
    if (!J) ((J = new Map()), this.#U.set($.control.owner, J));
    let Z = J.get($.control.key) ?? new Set();
    (Z.add($), J.set($.control.key, Z));
  }
  #E($) {
    if (!$.control) return;
    let J = this.#U.get($.control.owner),
      Z = J?.get($.control.key);
    if ((Z?.delete($), Z?.size === 0)) J.delete($.control.key);
    if (J?.size === 0) this.#U.delete($.control.owner);
  }
  #C($, J) {
    let Z = W6(J);
    if (!Z) return [];
    return [...(this.#U.get(Z.owner)?.get(Z.key) ?? [])]
      .filter((Y) => Y.sessionId === $)
      .sort((Y, _) => Y.order - _.order);
  }
  #j($, J) {
    return (
      this.#C($, J).find(
        (Z) => Z.started && Z.active && !Z.completed && Z.turn !== null,
      ) ?? null
    );
  }
  async #M($, J, Z) {
    let N = this.#C($, J);
    if (N.length === 0) return null;
    try {
      let Y = await this.rpc(
        "session.history",
        { sessionId: $, maxMessages: 50 },
        30000,
        Z,
      );
      this.#F($, Y.events ?? []);
    } catch (Y) {
      if (!(Y instanceof $$) || !B1(Y.code)) throw Y;
      for (let _ of N) ((_.active = !1), (_.completed = !0));
      return null;
    }
    return this.#j($, J);
  }
  async stopActiveTurn($, J, Z = {}) {
    if (typeof $ !== "string" || !$) throw TypeError("sessionId is required");
    let N = await this.#M($, J, Z);
    if (!N) return !1;
    if (N.stopRequested) return !0;
    if (this.#j($, J) !== N) return !1;
    N.stopRequested = !0;
    let Y = this.#Q?.({
      sessionId: $,
      expectedTurn: N.turn,
      promptRpcId: N.promptRpcId,
      action: "stop",
    });
    if (!Y) N.stopRequested = !1;
    return Y === !0;
  }
  #F($, J) {
    for (let Z of this.#L.get($) ?? []) q6(Z, J);
  }
  async #A($, J) {
    let Z = await this.rpc(
      "session.history",
      { sessionId: $, maxMessages: 50 },
      30000,
      { signal: J },
    );
    this.#F($, Z.events ?? []);
  }
  #S($, J, Z) {
    let N = this.#X.get(J);
    if (N && this.#L.get($)?.has(N.ownership)) return N;
    let Y = [...(this.#L.get($) ?? [])],
      _ = Y.filter((G) => G.active).sort((G, U) => G.order - U.order);
    if (_.length > 0) return { ownership: _[0], recovered: !1 };
    let X =
      Y.filter((G) => !G.started && !G.completed).sort(
        (G, U) => G.order - U.order,
      )[0] ?? null;
    return X ? { ownership: X, recovered: !0 } : null;
  }
  async #P($, J, Z) {
    if (!this.#H)
      throw new I0(
        "inbound-file-ingress-unavailable",
        "Harness file ingress is unavailable in this Host process.",
      );
    let Y = (
      await this.rpc("session.list", {}, 30000, { signal: Z })
    )?.items?.find((_) => _?.sessionId === $)?.cwd;
    return this.#H({ sessionId: $, workspace: Y, files: J, signal: Z });
  }
  getImageInputLimits() {
    return $6();
  }
  #q($, J) {
    let Z = `${$}\x00${J?.key ?? ""}`,
      N = this.#z.reportedTurns;
    if (!N.has(Z)) N.set(Z, new Set());
    return N.get(Z);
  }
  #R($, J, Z) {
    let N = this.#q($, J);
    if ((N.add(Z), N.size > r5)) N.delete(N.values().next().value);
  }
  #f($, J, Z) {
    if (Z === null) return !1;
    if (this.#q($, J.control).has(Z)) return !0;
    for (let N of this.#L.get($) ?? [])
      if (
        N !== J &&
        N.order < J.order &&
        N.turn === Z &&
        N.control?.key === J.control?.key
      )
        return !0;
    return !1;
  }
  async ask($, J, Z = {}) {
    if (typeof Z === "number") Z = { timeoutMs: Z };
    let N = {
      stage: "prompt.prepare",
      submissionState: "not-submitted",
      sessionId: $,
    };
    try {
      return await this.#T($, J, Z, N);
    } catch (Y) {
      if (Z.signal?.aborted) throw Y;
      throw E2(Y, N);
    }
  }
  async #T($, J, Z, N) {
    let Y = Z.timeoutMs ?? 600000,
      _ = Z.signal,
      X = typeof Z.onUpdate === "function" ? Z.onUpdate : null,
      G = typeof Z.onAccepted === "function" ? Z.onAccepted : null,
      U = typeof Z.onArtifact === "function" ? Z.onArtifact : null,
      V = typeof Z.onInteraction === "function" ? Z.onInteraction : void 0,
      Q =
        typeof Z.onInteractionResolved === "function"
          ? Z.onInteractionResolved
          : void 0,
      L = W6(Z.control),
      H = Array.isArray(Z.files) ? Z.files.filter(Boolean) : [],
      z = Array.isArray(Z.images) ? Z.images.filter(Boolean) : [];
    if (
      (await this.ensureRunning({ signal: _ }), await this.#V($, { signal: _ }))
    )
      throw S2($);
    let D = await this.#G(
        "session.history",
        { sessionId: $, maxMessages: 1 },
        30000,
        { signal: _ },
      ),
      W = Math.max(-1, ...(D.events ?? []).map(({ event: v }) => v.seq ?? -1)),
      B = `${j2}-${randomUUID()}`;
    if (((N.promptRpcId = B), typeof Z.onPrepared === "function"))
      (await Z.onPrepared({ sessionId: $, promptRpcId: B, baselineSeq: W }),
        _?.throwIfAborted());
    let O = new K1({ promptRpcId: B, afterSeq: W }),
      K = W,
      M = Date.now(),
      F = O.lastSeq,
      j = Promise.resolve(),
      C = (v) => {
        let O0 = O.consumeAll(v),
          s0 = O.lastSeq > F;
        if (((F = O.lastSeq), s0)) M = Date.now();
        if (!X) return j;
        for (let U1 of O0.slice(-1))
          j = j
            .then(() => X(U1))
            .catch((V2) => e0("ignored a progress update failure:", V2));
        return j;
      },
      q = new AbortController(),
      k = _ ? AbortSignal.any([_, q.signal]) : q.signal,
      x = {
        sessionId: $,
        promptRpcId: B,
        channelOrigin: Z.channelOrigin ?? null,
        active: !1,
        started: !1,
        completed: !1,
        stopRequested: !1,
        turn: null,
        openTurn: null,
        lastSeq: W,
        reconnect: null,
        order: -1,
        toolCalls: new Map(),
        control: L,
      },
      m = null,
      I = !1,
      A = 0,
      E = null,
      R = [],
      P = !1,
      D0 = !1,
      r = !1,
      h = async () => {
        if (!U || I || O.turn === null) return A;
        I = !0;
        let v = y$.take($, O.turn, { signal: _ });
        for (let O0 of v)
          try {
            (await U(O0), (A += 1));
          } catch (s0) {
            ((E ??= s0), e0("ignored an artifact handoff failure:", s0));
          } finally {
            y$.release(O0);
          }
        return A;
      };
    (this.#B($, x), this.#D(x));
    let T$ =
      typeof U === "function"
        ? y$.openConsumer($, B, Z.artifactWorkspace)
        : null;
    try {
      let v = J;
      if (H.length > 0) {
        let p = await this.#P($, H, _);
        (R.push(p), (J = Q1(J, p)));
      }
      if (z.length > 0) {
        let p = await this.getImageInputLimits(),
          K0 = N6(z, p),
          F0;
        try {
          F0 = await this.#P($, K0, _);
        } catch (d) {
          if (_?.aborted) throw _.reason ?? d;
          if (d?.cause?.name === "ImagePromptError") throw d.cause;
          throw d;
        }
        R.push(F0);
        let w0 = await Y6(F0, p, { signal: _ });
        J = Q1(
          [...(typeof v === "string" ? [{ type: "text", text: v }] : v), ...w0],
          { files: R.flatMap((d) => d.files) },
        );
      }
      N.stage = "interaction.open";
      let O0 = W1.now(),
        s0 = { attempts: 0 },
        U1,
        V2 = new Promise((p) => {
          U1 = p;
        });
      ((m = this.watchInteractions($, {
        signal: k,
        onInteraction: V,
        onResolved: Q,
        onOpen: U1,
        ownership: x,
        onDiagnostic: (p) => {
          s0 = p;
        },
      })),
        m.catch(() => {
          return;
        }),
        await Promise.race([
          V2,
          D1(30000, k).then(() => {
            throw Object.assign(
              new R2(
                "harness-interaction-timeout",
                "Harness interaction stream did not open within 30 seconds",
              ),
              {
                transport: "host-api",
                durationMs: Math.round(W1.now() - O0),
                timeoutMs: 30000,
                ...s0,
              },
            );
          }),
        ]),
        (N.stage = "prompt.prepare"));
      let f$ = typeof J === "string" ? [{ type: "text", text: J }] : J;
      if (!Array.isArray(f$) || f$.length === 0)
        throw TypeError("Harness prompt content is required");
      let k9 = s5(),
        b9 = (p) => {
          return (
            (N.stage = "prompt.submit"),
            (N.submissionState = "unknown"),
            this.#G(
              "session.prompt",
              { sessionId: $, mode: "queue", content: p, ...k9 },
              30000,
              { rpcId: B, signal: _ },
            )
          );
        },
        w4 = async (p) => {
          try {
            await b9(p);
          } catch (K0) {
            if (!X8(K0) || _?.aborted) throw K0;
            let F0 = !1;
            try {
              F0 = await this.#K($, B, { signal: _ });
            } catch (w0) {
              if (_?.aborted) throw _.reason ?? w0;
              throw K0;
            }
            if (!F0) throw K0;
            N.submissionState = "accepted";
          }
        };
      try {
        await w4(f$);
      } catch (p) {
        let K0 = z.length > 0 && _6(p) && f$.some((d) => d.type === "image"),
          F0 = !K0 && L2(p) ? t4(f$) : [];
        if (!K0 && F0.length === 0) throw p;
        if (!K0) {
          let d;
          try {
            d = await this.#P($, F0, _);
          } catch (I4) {
            if (_?.aborted) throw _.reason ?? I4;
            throw (
              e0("unable to restage rejected images as workspace files:", I4),
              p
            );
          }
          R.push(d);
        }
        let E0 = Q1(
          [
            ...a4(typeof v === "string" ? [{ type: "text", text: v }] : v),
            { type: "text", text: T(L2(p) ? n4 : Z6) },
          ],
          { files: R.flatMap((d) => d?.files ?? []) },
        );
        await w4(E0);
      }
      ((P = !0),
        (N.submissionState = "accepted"),
        (N.stage = "reply.wait"),
        G?.());
      try {
        while (!0) {
          await D1(300, _);
          let p = await this.#G(
              "session.history",
              { sessionId: $, maxMessages: 50 },
              30000,
              { signal: _ },
            ),
            K0 = x.active;
          if ((this.#F($, p.events ?? []), !K0 && x.active)) x.reconnect?.();
          if ((await C(p.events ?? []), this.#f($, x, O.turn)))
            return ((r = !0), T2);
          if (O.finished) {
            if (((D0 = !0), !x.stopRequested && !M6(O.reason))) {
              let d = E6(O.reason);
              if (d.code === "turn-blocked")
                throw (await this.#O($, { signal: _ }, d)) ?? d;
              throw d;
            }
            let E0 = x.stopRequested ? 0 : await h();
            if (O.answer) return O.answer;
            if (E0 > 0) return "";
            if (x.stopRequested) throw K6();
            if (E) throw E;
            if (O.reason != null && M6(O.reason))
              return T("本轮处理已结束，没有文本回复。");
            throw E6(O.reason);
          }
          if (O.turn === null && !x.stopRequested) {
            let E0 = Math.max(
              K,
              ...(p.events ?? [])
                .map((d) => d?.event ?? d)
                .filter(
                  (d) =>
                    d?.type === "turn/end" &&
                    (d.data?.reason?.kind ?? d.data?.reason) === "blocked" &&
                    Number.isSafeInteger(d.seq),
                )
                .map((d) => d.seq),
            );
            if (E0 > K) {
              K = E0;
              let d = await this.#O($, { signal: _ });
              if (d) throw d;
            }
          }
          if (Date.now() - M < Y) continue;
          if (!x.stopRequested) {
            let E0 = await this.#O($, { signal: _ });
            if (E0) throw E0;
          }
          let F0 = !1;
          try {
            F0 = await this.isSessionRunning($, { signal: _ });
          } catch (E0) {
            if (_?.aborted) throw _.reason ?? E0;
          }
          if (F0) {
            M = Date.now();
            continue;
          }
          let w0 = new y0("harness-reply-timeout");
          throw (
            (w0.durationMs = Date.now() - M),
            (w0.timeoutMs = Y),
            (w0.details = {
              sessionId: $,
              promptRpcId: B,
              baselineSeq: W,
              turn: O.turn,
              lastSeq: O.lastSeq,
            }),
            w0
          );
        }
      } catch (p) {
        if (p.code === "session-archived")
          ((p.promptAccepted = P),
            (p.details = {
              ...p.details,
              promptRpcId: B,
              baselineSeq: W,
              turn: O.turn,
              lastSeq: O.lastSeq,
            }));
        if (p instanceof y0)
          p.details ??= {
            sessionId: $,
            promptRpcId: B,
            baselineSeq: W,
            turn: O.turn,
            lastSeq: O.lastSeq,
          };
        if (!x.stopRequested) throw p;
        if (O.answer) return O.answer;
        if (p?.code === "turn-stopped") throw p;
        throw K6();
      }
    } finally {
      if (!r && O.turn !== null) this.#R($, L, O.turn);
      if ((T$?.(), this.#E(x), this.#W($, x), !r && O.turn !== null))
        y$.discard($, O.turn);
      if (
        (q.abort(new DOMException("Harness turn finished", "AbortError")),
        !P || D0)
      )
        for (let v of R)
          try {
            await v?.cleanup?.();
          } catch (O0) {
            e0("unable to clean inbound files:", O0);
          }
      if (m)
        await m.catch(() => {
          return;
        });
    }
  }
  async #I(
    $,
    { signal: J, onInteraction: Z, onResolved: N, onOpen: Y, ownership: _ },
  ) {
    let X = !1,
      G = null,
      U = Promise.resolve(),
      V = _ === void 0 || _ === null,
      Q = [],
      L = () => {},
      H = (B) => {
        if (((L = B), _)) _.reconnect = L;
        try {
          Y?.();
        } catch (O) {
          e0("ignored an interaction open callback failure:", O);
        }
        if (_)
          this.#A($, J)
            .then(() => {
              if (X) return;
              V = !0;
              for (let O of Q.splice(0)) D(O);
            })
            .catch((O) => {
              ((G ??= O), L());
            });
      },
      z = (B, O) => {
        if (!B) return;
        U = U.then(() => B(O)).catch((K) => {
          ((G ??= K), L());
        });
      },
      D = (B) => {
        let O = B.payload;
        if (O.type === "session/event") {
          if (_) this.#F($, [O.event]);
          return;
        }
        if (
          O.type === "question/requested" ||
          O.type === "approval/requested"
        ) {
          let K = O.type === "question/requested" ? "question" : "approval",
            M = K === "question" ? B.rpcId : O.approvalId,
            F = `${K}:${M}`;
          if (_) {
            let C = this.#S($, F, K);
            if (C?.ownership !== _) return;
            this.#X.set(F, C);
          }
          let j =
            K === "approval" && _ && typeof O.callId === "string"
              ? this.#X.get(F)?.ownership.toolCalls.get(O.callId)
              : void 0;
          z(
            Z,
            Object.freeze({
              kind: K,
              interactionId: M,
              rpcId: B.rpcId,
              sessionId: $,
              payload: O,
              recovered: _ ? this.#X.get(F)?.recovered === !0 : !1,
              ...(j ? { toolCall: j } : {}),
              ...(K === "approval" && O.competitive === !0
                ? {
                    withdraw: () =>
                      this.respondInteraction(
                        B.rpcId,
                        {
                          ok: !1,
                          error: {
                            code: "unavailable",
                            message: "Weixin cannot answer this approval",
                            details: {},
                          },
                        },
                        { signal: AbortSignal.timeout(5000) },
                      ),
                  }
                : {}),
              reconnect: L,
              respond: (C, q = {}) =>
                this.respondInteraction(B.rpcId, C, {
                  ...q,
                  signal: q.signal ?? J,
                }),
            }),
          );
          return;
        }
        if (O.type === "question/resolved" || O.type === "approval/resolved") {
          let K = O.type === "question/resolved" ? "question" : "approval",
            M = K === "question" ? O.questionRpcId : O.approvalId,
            F = `${K}:${M}`;
          if (_) {
            if (this.#X.get(F)?.ownership !== _) return;
            this.#X.delete(F);
          }
          z(
            N,
            Object.freeze({
              kind: K,
              interactionId: M,
              sessionId: $,
              outcome: O.outcome,
              payload: O,
            }),
          );
        }
      },
      W = (B) => {
        try {
          let O = B?.payload;
          if (
            B?.type !== "server-request" ||
            typeof B.rpcId !== "string" ||
            !O ||
            typeof O !== "object" ||
            B.method !== O.type
          )
            throw Error("invalid server-request envelope");
          if (O.sessionId !== $) return;
          if (!V) Q.push(B);
          else D(B);
        } catch (O) {
          e0("ignored a malformed Harness interaction frame:", O);
        }
      };
    try {
      await this.#w({ signal: J, onOpen: H, onEnvelope: W });
    } finally {
      if (((X = !0), _?.reconnect === L)) _.reconnect = null;
      if (!J.aborted) await U;
    }
    if (!J.aborted && G) throw G;
  }
  #w($) {
    return z6({ apiProxy: this.#$, rpcId: `${j2}-${randomUUID()}`, ...$ });
  }
}

export { f2, f2 as HarnessRpcClient };
