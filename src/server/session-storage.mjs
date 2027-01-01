/**
 * SQLite session/delivery store engine with concurrent put() coalescing (R1)
 */
import { lstatSync as g2 } from "node:fs";
import { mkdir as P8 } from "node:fs/promises";
import { dirname as p2, resolve as T8 } from "node:path";
import { storedSharedWorkspace } from "./shared-workspace.mjs";
import { M1 } from "./file-lease.mjs";
import {
  interruptedStatus,
  D$,
  L0,
  S,
  _0,
  f,
  i6,
  l6,
  v0,
  w,
  w2,
  y,
} from "./storage-codec.mjs";
import {
  B0,
  H3,
  J3,
  L3,
  P1,
  Q3,
  V3,
  Z3,
  d$,
  f8,
  h8,
  k8,
  l$,
  m2,
  s,
  u2,
  x8,
  y8,
} from "./storage-migrations.mjs";
import { E3, F3, K3, i2 } from "./message-formatting.mjs";
import {
  $3,
  A1,
  E$,
  I2,
  K$,
  Z$,
  Z0,
  a6,
  d0,
  e6,
  h0,
  h2,
  t6,
  v2,
} from "./delivery-targets.mjs";

class R1 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y = 0;
  #H = new Set();
  #z = Promise.resolve();
  #L = !1;
  #X = null;
  #U = !1;
  #V = new Map();
  #lastStatAt = 0;
  #pendingPuts = [];
  #putFlushPromise = null;
  #O = { generation: -1, seenCounts: new Map(), uncertainDeliveries: null };
  constructor($, J, Z, N, Y, _) {
    ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#Z = N),
      (this.#_ = Y),
      (this.#Q = _));
  }
  #G($) {
    let J = this.#V.get($);
    if (!J) ((J = this.#_.prepare($)), this.#V.set($, J));
    return J;
  }
  static async open($, { leaseFactory: J = M1 } = {}) {
    let Z = T8($),
      N = `${Z}.sqlite3`;
    await P8(p2(Z), { recursive: !0 });
    let Y;
    try {
      ({ DatabaseSync: Y } = await import("node:sqlite"));
    } catch {
      throw S("store-sqlite-unavailable");
    }
    if (typeof Y !== "function") throw S("store-sqlite-unavailable");
    let _ = await J(`${Z}.lock`),
      X;
    try {
      _.verify();
      let G = await P1(Z, u2),
        U = G === null ? null : V3(G);
      if (!(await Q3(N))) {
        if (U?.version === 2) throw S("store-database-missing");
        let H = U === null ? k8() : Z3(U);
        await y8(Y, N, H, G, _);
      }
      _.verify();
      try {
        X = new Y(N);
        X.exec(`
          PRAGMA journal_mode=DELETE;
          PRAGMA synchronous=EXTRA;
          PRAGMA temp_store=MEMORY;
          PRAGMA cache_size=-8000;
          PRAGMA busy_timeout=5000;
          PRAGMA foreign_keys=ON;
        `);
      } catch {
        throw S("store-invalid");
      }
      let Q = m2(X);
      (await h8(Z, G, U, Q, _), _.verify());
      let L = g2(N);
      if (!L.isFile() || L.isSymbolicLink()) throw S("store-invalid");
      return new R1(Z, N, { dev: L.dev, ino: L.ino }, _, X, Y);
    } catch (G) {
      try {
        X?.close();
      } catch {}
      throw (await _.release().catch(() => {}), G);
    }
  }
  #K(forceStat = !0) {
    if (this.#L || this.#U) throw S("store-closed");
    this.#Z.verify();
    let now = Date.now();
    if (!forceStat && this.#lastStatAt > 0 && now - this.#lastStatAt < 500)
      return;
    try {
      let $ = g2(this.#J);
      if (
        !$.isFile() ||
        $.isSymbolicLink() ||
        (this.#N.ino &&
          $.ino &&
          ($.ino !== this.#N.ino || $.dev !== this.#N.dev))
      )
        throw S("store-conflict");
      this.#lastStatAt = now;
    } catch ($) {
      if ($?.code === "store-conflict") throw $;
      throw S("store-disappeared");
    }
  }
  #B($, joiningBatch = false) {
    if (!joiningBatch && this.#putFlushPromise) {
      // Seal this batch. A later put must never overtake the intervening transaction.
      this.#pendingPuts = [];
      this.#putFlushPromise = null;
    }
    if (this.#X) return Promise.reject(S("store-closed"));
    let J = this.#z.then(() => {
      this.#K(!0);
      let Z = !1;
      try {
        (this.#_.exec("BEGIN IMMEDIATE"), (Z = !0));
        let N = $(this.#_);
        return (this.#_.exec("COMMIT"), (Z = !1), this.#Y++, N);
      } catch (N) {
        if (Z)
          try {
            this.#_.exec("ROLLBACK");
          } catch {}
        throw J3(N);
      }
    });
    return ((this.#z = J.catch(() => {})), J);
  }
  #W($) {
    this.#K(!1);
    try {
      return $(this.#_);
    } catch (J) {
      throw J3(J);
    }
  }
  snapshot() {
    return this.#W(($) => L3($));
  }
  revision() {
    return (this.#K(!0), this.#Y);
  }
  verify() {
    this.#K(!0);
    this.#W(() => {
      if (
        this.#G("SELECT value FROM metadata WHERE key = ?").get("format")
          ?.value !== d$
      )
        throw S("store-invalid");
    });
  }
  async backupTo($) {
    if (this.#X) throw S("store-closed");
    this.#K();
    let { backup: J } = await import("node:sqlite");
    if (this.#X) throw S("store-closed");
    this.#K();
    let Z = J(this.#_, $, { rate: 100 });
    this.#H.add(Z);
    try {
      (await Z, this.#K());
    } finally {
      this.#H.delete(Z);
    }
  }
  #D($) {
    let J = g2($);
    if (!J.isFile() || J.isSymbolicLink()) throw S("backup-invalid");
    let Z = new this.#Q($, { readOnly: !0 });
    try {
      let N = m2(Z),
        Y = this.#W(
          (_) =>
            _.prepare("SELECT value FROM metadata WHERE key = ?").get(
              "databaseId",
            )?.value,
        );
      if (N.databaseId !== Y) throw S("backup-wrong-database");
      return Z;
    } catch (N) {
      throw (Z.close(), N);
    }
  }
  previewBackup($, { excludeBindings } = {}) {
    let J = this.#D($);
    try {
      return this.#W((Z) => h2(Z, J, !1, { excludeBindings }));
    } finally {
      J.close();
    }
  }
  validateBackup($) {
    return (this.#D($).close(), !0);
  }
  async restoreBackup($, { expectedRevision: J, excludeBindings } = {}) {
    if (this.#X) throw S("store-closed");
    let Z = this.#D($);
    try {
      return await this.#B((N) => {
        if (J !== void 0 && J !== this.#Y) throw S("backup-preview-stale");
        return h2(N, Z, !0, { excludeBindings });
      });
    } finally {
      Z.close();
    }
  }
  binding($) {
    return this.#W(() => {
      let J = this.#G("SELECT value FROM bindings WHERE key = ?").get($);
      return J ? f(J.value) : null;
    });
  }
  record($) {
    return this.#W(() => {
      let J = this.#G("SELECT value FROM records WHERE key = ?").get($);
      return J ? f(J.value) : null;
    });
  }
  records($) {
    if (typeof $ !== "string") throw S("record-id-invalid");
    return this.#W(() => {
      let J = _0($),
        Z = !$
          ? this.#G("SELECT key, value FROM records ORDER BY rowid").all()
          : J
            ? this.#G(
                "SELECT key, value FROM records WHERE key >= ? AND key < ? ORDER BY rowid",
              ).all($, J)
            : this.#G(
                "SELECT key, value FROM records WHERE key >= ? ORDER BY rowid",
              ).all($);
      return Object.fromEntries(
        Z.filter((N) => N.key.startsWith($)).map((N) => [N.key, f(N.value)]),
      );
    });
  }
  countRecordStatuses($, J) {
    if (
      typeof $ !== "string" ||
      !$ ||
      !Array.isArray(J) ||
      J.some((Z) => typeof Z !== "string")
    )
      throw S("record-id-invalid");
    return this.#W(() => {
      let Z = Object.fromEntries([...new Set(J)].map((Y) => [Y, 0]));
      Z.OTHER = 0;
      let N = this.#G(
        "SELECT json_extract(value,'$.status') AS status, count(*) AS count FROM records WHERE key >= ? AND key < ? GROUP BY json_extract(value,'$.status')",
      ).all($, _0($));
      for (let Y of N)
        if (Object.hasOwn(Z, Y.status) && Y.status !== "OTHER")
          Z[Y.status] += Y.count;
        else Z.OTHER += Y.count;
      return Z;
    });
  }
  hasSeen($) {
    return this.#W(() =>
      Boolean(this.#G("SELECT 1 AS present FROM seen WHERE key = ?").get($)),
    );
  }
  countSeenStatuses($) {
    let J = [...new Set($)].sort(),
      Z = J.join("\x00");
    return this.#W(() => {
      if (this.#O.generation !== this.#Y)
        this.#O = {
          generation: this.#Y,
          seenCounts: new Map(),
          uncertainDeliveries: null,
        };
      if (this.#O.seenCounts.has(Z)) return this.#O.seenCounts.get(Z);
      let N = this.#G("SELECT count(*) AS count FROM seen WHERE status = ?"),
        Y = J.reduce((_, X) => _ + N.get(X).count, 0);
      return (this.#O.seenCounts.set(Z, Y), Y);
    });
  }
  countUncertainDeliveries() {
    return this.#W(() => {
      if (this.#O.generation !== this.#Y)
        this.#O = {
          generation: this.#Y,
          seenCounts: new Map(),
          uncertainDeliveries: null,
        };
      if (this.#O.uncertainDeliveries !== null)
        return this.#O.uncertainDeliveries;
      let $ = this.#G(
          "SELECT count(*) AS count FROM records WHERE key >= ? AND key < ? AND COALESCE(json_extract(value,'$.status'),json_extract(value,'$.state'))='UNKNOWN' AND COALESCE(json_extract(value,'$.reviewedAt'),0)=0",
        ),
        J = h0.reduce((Z, N) => Z + $.get(N, _0(N)).count, 0);
      return ((this.#O.uncertainDeliveries = J), J);
    });
  }
  hasActiveMessage($, J) {
    return this.#W(() =>
      Boolean(
        this.#G(
          "SELECT 1 FROM seen WHERE status='accepted' AND json_extract(value,'$.channel')=? AND json_extract(value,'$.botId')=? LIMIT 1",
        ).get($, J),
      ),
    );
  }
  recentActivity($, J, Z = 20) {
    if (
      !["weixin", "qq"].includes($) ||
      !w(J) ||
      !Number.isInteger(Z) ||
      Z < 1 ||
      Z > 50
    )
      throw S("record-id-invalid");
    return this.#W((N) => t6(N, $, J, Z, (Y) => this.#G(Y)));
  }
  listUncertain($ = 100) {
    if (!Number.isInteger($) || $ < 1 || $ > 200)
      throw S("review-limit-invalid");
    return this.#W(() =>
      this.#G(
        "SELECT key,value,status FROM seen WHERE status IN ('interrupted','delivery-unknown') ORDER BY sequence DESC LIMIT ?",
      )
        .all($)
        .map((J) => {
          let Z = f(J.value);
          return {
            id: J.key,
            kind: "message",
            status: J.status,
            at: Number.isFinite(Z.at) ? Z.at : null,
            ...(["completed", "ended", "processing", "unconfirmed"].includes(
              Z.reconciliation?.outcome,
            )
              ? { outcome: Z.reconciliation.outcome }
              : {}),
            ...(w(Z.tracking?.sessionId)
              ? { sessionId: Z.tracking.sessionId }
              : {}),
            channel: ["weixin", "qq"].includes(Z.channel) ? Z.channel : null,
            botId: typeof Z.botId === "string" ? Z.botId : null,
          };
        }),
    );
  }
  listUncertainDeliveries($ = 100) {
    if (!Number.isInteger($) || $ < 1 || $ > 200)
      throw S("review-limit-invalid");
    return this.#W((J) => a6(J, $, (Z) => this.#G(Z)));
  }
  reviewSeen($, J) {
    if (!w($) || !["interrupted", "delivery-unknown"].includes(J))
      throw S("review-invalid");
    return this.#B(() => {
      let Z = this.#G("SELECT value,status FROM seen WHERE key = ?").get($);
      if (!Z || Z.status !== J) return !1;
      let N = f(Z.value);
      return (
        (N.reviewPreviousStatus = Z.status),
        (N.reviewedAt = Date.now()),
        (N.status = "acknowledged"),
        this.#G("UPDATE seen SET value = ?, status = ? WHERE key = ?").run(
          y(N),
          N.status,
          $,
        ),
        !0
      );
    });
  }
  undoSeenReview($) {
    if (!w($)) throw S("review-invalid");
    return this.#B(() => {
      let J = this.#G("SELECT value,status FROM seen WHERE key = ?").get($);
      if (!J || J.status !== "acknowledged") return !1;
      let Z = f(J.value),
        N = Z.reviewPreviousStatus;
      if (!["interrupted", "delivery-unknown"].includes(N)) return !1;
      return (
        (Z.status = N),
        delete Z.reviewPreviousStatus,
        delete Z.reviewedAt,
        this.#G("UPDATE seen SET value = ?, status = ? WHERE key = ?").run(
          y(Z),
          Z.status,
          $,
        ),
        !0
      );
    });
  }
  #E($, J) {
    if (!v0($) || !h0.some((Z) => $.startsWith(Z))) return Promise.resolve(!1);
    return this.#B(() => {
      let Z = this.#G("SELECT value FROM records WHERE key = ?").get($);
      if (!Z) return !1;
      let N = f(Z.value);
      if (
        !N ||
        (N.status ?? N.state) !== "UNKNOWN" ||
        Boolean(N.reviewedAt) === J
      )
        return !1;
      if (J) N.reviewedAt = Date.now();
      else delete N.reviewedAt;
      return (
        this.#G("UPDATE records SET value = ? WHERE key = ?").run(y(N), $),
        !0
      );
    });
  }
  reviewDelivery($) {
    return this.#E($, !0);
  }
  undoDeliveryReview($) {
    return this.#E($, !1);
  }
  reviewAll({ channel: $, botId: J } = {}) {
    if ($ !== void 0 && !["weixin", "qq"].includes($))
      throw S("review-invalid");
    if (J !== void 0 && !w(J)) throw S("review-invalid");
    return this.#B((Z) => e6(Z, { channel: $, botId: J }, (N) => this.#G(N)));
  }
  listReviewed($ = 100) {
    if (!Number.isInteger($) || $ < 1 || $ > 200)
      throw S("review-limit-invalid");
    return this.#W((J) => $3(J, $, (Z) => this.#G(Z)));
  }
  setBinding($, J, { workspace: Z, configuredWorkspace: N }) {
    if (!w($) || !w(J) || !w(Z)) throw S("binding-invalid");
    if (N !== void 0 && !w(N)) throw S("binding-invalid");
    let Y = y({
      sessionId: J,
      workspace: Z,
      ...(N !== void 0 ? { configuredWorkspace: N } : {}),
    });
    return this.#B(() => {
      this.#G(
        "INSERT INTO bindings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      ).run($, Y);
    });
  }
  synchronizeBinding($, J, Z) {
    if (
      !w($) ||
      !w(Z?.sessionId) ||
      Z.sessionId !== J?.sessionId ||
      !w(Z?.workspace) ||
      (Z.configuredWorkspace !== void 0 && !w(Z.configuredWorkspace))
    )
      throw S("binding-invalid");
    let N = y(J),
      Y = y(Z);
    return this.#B(() => {
      let _ = this.#G("SELECT value FROM bindings WHERE key=?").get($)?.value;
      if (_ === Y) return;
      if (_ !== N) throw S("session-busy");
      if (N !== Y) this.#G("UPDATE bindings SET value=? WHERE key=?").run(Y, $);
    });
  }
  removeBinding($) {
    return this.#B(() => {
      this.#G("DELETE FROM bindings WHERE key = ?").run($);
    });
  }
  claim($, J = {}) {
    if (!w($)) throw S("message-id-invalid");
    let Z = { at: Date.now(), status: "accepted", ...J },
      N = y(Z);
    return this.#B(() => {
      if (this.#G("SELECT 1 AS present FROM seen WHERE key = ?").get($))
        return !1;
      if (
        this.#G(
          "SELECT count(*) AS count FROM seen WHERE status IN ('accepted', 'interrupted', 'delivery-unknown')",
        ).get().count >= x8
      )
        throw S("store-backpressure");
      if (
        !this.#G(
          "INSERT OR IGNORE INTO seen (key, value, status) VALUES (?, ?, ?)",
        ).run($, N, Z.status).changes
      )
        return !1;
      let X = Math.max(
        0,
        this.#G("SELECT count(*) AS count FROM seen").get().count - f8,
      );
      if (X)
        this.#G(
          "DELETE FROM seen WHERE sequence IN (SELECT sequence FROM seen WHERE status NOT IN ('accepted', 'interrupted', 'delivery-unknown') ORDER BY sequence LIMIT ?)",
        ).run(X);
      return !0;
    });
  }
  prepareMessageTracking($, { sessionId: J, promptRpcId: Z, baselineSeq: N }) {
    if (
      !w($) ||
      !w(J) ||
      typeof Z !== "string" ||
      !/^sjwx-[0-9a-f-]{36}$/u.test(Z) ||
      !Number.isSafeInteger(N) ||
      N < -1
    )
      throw S("message-tracking-invalid");
    return this.#B(() => {
      let Y = this.#G("SELECT value,status FROM seen WHERE key=?").get($);
      if (!Y || Y.status !== "accepted") throw S("message-tracking-stale");
      let _ = f(Y.value);
      ((_.tracking = { sessionId: J, promptRpcId: Z, baselineSeq: N }),
        this.#G("UPDATE seen SET value=? WHERE key=?").run(y(_), $));
    });
  }
  markMessageSending($) {
    return this.#B(() => {
      let J = this.#G("SELECT value,status FROM seen WHERE key=?").get($);
      if (!J || J.status !== "accepted") throw S("message-tracking-stale");
      let Z = f(J.value);
      if (Z.replyStarted) throw S("message-tracking-stale");
      ((Z.replyStarted = !0),
        this.#G("UPDATE seen SET value=? WHERE key=?").run(y(Z), $));
    });
  }
  uncertainTracking($ = 10) {
    return this.#W(() =>
      this.#G(
        "SELECT key,value,status FROM seen WHERE status IN ('interrupted','delivery-unknown') AND json_type(value,'$.tracking')='object' AND COALESCE(json_extract(value,'$.reconciliation.outcome'),'') NOT IN ('completed','ended') ORDER BY COALESCE(json_extract(value,'$.reconciliation.at'),0),sequence LIMIT ?",
      )
        .all($)
        .flatMap((J) => {
          let Z = f(J.value),
            N = Z.tracking;
          return N &&
            w(N.sessionId) &&
            typeof N.promptRpcId === "string" &&
            /^sjwx-[0-9a-f-]{36}$/u.test(N.promptRpcId) &&
            Number.isSafeInteger(N.baselineSeq) &&
            N.baselineSeq >= -1
            ? [{ key: J.key, status: J.status, tracking: N }]
            : [];
        }),
    );
  }
  reconcileMessage($, J, Z, N) {
    if (!["completed", "ended", "processing", "unconfirmed"].includes(N))
      throw S("reconciliation-invalid");
    return this.#B(() => {
      let Y = this.#G("SELECT value,status FROM seen WHERE key=?").get($);
      if (
        !Y ||
        Y.status !== J ||
        !["interrupted", "delivery-unknown"].includes(J)
      )
        return !1;
      let _ = f(Y.value);
      if (!_.tracking || JSON.stringify(_.tracking) !== JSON.stringify(Z))
        return !1;
      // A slow history query must not overwrite a definitive newer result.
      const prior = _.reconciliation?.outcome;
      if (prior === "completed" || prior === "ended") return !1;
      if (prior === "processing" && N === "unconfirmed") N = prior;
      return (
        (_.reconciliation = { outcome: N, at: Date.now() }),
        this.#G("UPDATE seen SET value=? WHERE key=?").run(y(_), $),
        !0
      );
    });
  }
  finish($, J, { reason: Z, phase: N } = {}) {
    if (!w(J)) throw S("message-status-invalid");
    let Y = D$(Z),
      _ = l6(N);
    return this.#B(() => {
      let X = this.#G(
        "SELECT value FROM seen WHERE key = ? AND status='accepted'",
      ).get($);
      if (!X) return;
      let G = f(X.value);
      if (
        ((G.status = J),
        ["failed", "interrupted", "delivery-unknown"].includes(J) && Y)
      )
        G.failure = { reason: Y, ...(_ ? { phase: _ } : {}) };
      else delete G.failure;
      this.#G("UPDATE seen SET value = ?, status = ? WHERE key = ?").run(
        y(G),
        J,
        $,
      );
    });
  }
  #C($, J) {
    return this.#B(() => {
      let Z = this.#G("SELECT key, value FROM seen WHERE status = ?"),
        N = this.#G("UPDATE seen SET value = ?, status = ? WHERE key = ?"),
        Y = 0;
      for (let _ of $)
        for (let X of Z.all(_)) {
          let G = f(X.value);
          ((G.status = J), N.run(y(G), J, X.key), Y++);
        }
      return Y;
    });
  }
  recoverPending() {
    return this.#B(() => {
      let $ = 0,
        J = this.#G("UPDATE seen SET value=?,status=? WHERE key=?");
      for (let Z of this.#G(
        "SELECT key,value FROM seen WHERE status='accepted'",
      ).all()) {
        let N = f(Z.value),
          Y = interruptedStatus(N);
        ((N.status = Y), J.run(y(N), Y, Z.key), $++);
      }
      for (const row of this.#G(
        "SELECT key,value FROM records WHERE key LIKE 'task-status:%'",
      ).all()) {
        let task;
        try {
          task = f(row.value);
        } catch {
          continue;
        }
        if (
          ![
            "running",
            "waiting",
            "waiting-approval",
            "waiting-question",
          ].includes(task?.state)
        )
          continue;
        const unknown = this.#G(
          "SELECT 1 FROM seen WHERE status='delivery-unknown' AND json_extract(value,'$.channel')=? AND json_extract(value,'$.botId')=? AND json_extract(value,'$.tracking.sessionId')=? LIMIT 1",
        ).get(task.channel ?? null, task.botId ?? null, task.sessionId ?? null);
        this.#G("UPDATE records SET value=? WHERE key=?").run(
          y({
            ...task,
            state: unknown ? "delivery-unknown" : "interrupted",
            reason: unknown
              ? "reply-delivery-unknown"
              : "assistant-outcome-unconfirmed",
            updatedAt: Date.now(),
            finishedAt: Date.now(),
          }),
          row.key,
        );
      }
      return $;
    });
  }
  acknowledgeUncertain() {
    return this.#C(["interrupted", "delivery-unknown"], "acknowledged");
  }
  pruneSeen({ retentionMs: $ = 7776000000, keepRecent: J = 500 } = {}) {
    let Z = Date.now() - Math.max(86400000, Number($) || 0),
      N = Math.max(100, Number(J) || 500);
    return this.#B(
      (Y) =>
        Y.prepare(
          `DELETE FROM seen WHERE status NOT IN ('accepted', 'interrupted', 'delivery-unknown')
      AND sequence NOT IN (SELECT sequence FROM seen ORDER BY sequence DESC LIMIT ?)
      AND COALESCE(json_extract(value, '$.reviewedAt'), json_extract(value, '$.at'), 0) > 0
      AND COALESCE(json_extract(value, '$.reviewedAt'), json_extract(value, '$.at'), 0) < ?`,
        ).run(N, Z).changes,
    );
  }
  #accountInSharedWorkspace(key, value) {
    if (!/^(?:weixin|qq)-account:/u.test(key)) return value;
    const workspace = storedSharedWorkspace(this, null);
    if (!workspace) return value;
    const account = f(value);
    if (!L0(account) || account.workspace === workspace) return value;
    return y({
      ...account,
      workspace,
      confirmedSessionModel: null,
      lastSessionModelFailure: null,
    });
  }
  #schedulePutFlush() {
    if (this.#putFlushPromise || !this.#pendingPuts.length) return;
    if (this.#X) {
      const closedErr = S("store-closed");
      for (let item of this.#pendingPuts.splice(0)) item.reject(closedErr);
      return;
    }
    const batch = this.#pendingPuts;
    let flushed = [];
    this.#putFlushPromise = this.#B(() => {
      flushed = batch.splice(0);
      if (this.#pendingPuts === batch) {
        this.#pendingPuts = [];
        this.#putFlushPromise = null;
      }
      const stmt = this.#G(
        "INSERT INTO records (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      );
      for (const item of flushed)
        stmt.run(
          item.key,
          this.#accountInSharedWorkspace(item.key, item.value),
        );
    }, true).then(
      () => {
        for (const item of flushed) item.resolve();
      },
      (err) => {
        if (batch === this.#pendingPuts) {
          this.#putFlushPromise = null;
          if (flushed.length === 0) {
            for (let item of this.#pendingPuts.splice(0)) item.reject(err);
            return;
          }
        }
        for (const item of flushed.length ? flushed : batch.splice(0))
          item.reject(err);
      },
    );
  }
  put($, J) {
    if (!v0($)) throw S("record-id-invalid");
    let Z = y(J);
    if (this.#X) return Promise.reject(S("store-closed"));
    return new Promise((resolve, reject) => {
      this.#pendingPuts.push({ key: $, value: Z, resolve, reject });
      this.#schedulePutFlush();
    });
  }
  putIfAbsent($, J) {
    if (!v0($)) throw S("record-id-invalid");
    let Z = y(J);
    return this.#B(() =>
      Boolean(
        this.#G("INSERT OR IGNORE INTO records (key, value) VALUES (?, ?)").run(
          $,
          Z,
        ).changes,
      ),
    );
  }
  putMany($, J = [], { moves = [], retire = [] } = {}) {
    if (
      !Array.isArray($) ||
      $.some((N) => !Array.isArray(N) || N.length !== 2 || !v0(N[0]))
    )
      throw S("record-id-invalid");
    if (!Array.isArray(J) || J.some((N) => !v0(N)))
      throw S("record-id-invalid");
    let Z = $.map(([N, Y]) => [N, y(Y)]);
    return this.#B(() => {
      let N = this.#G("DELETE FROM records WHERE key = ?"),
        Y = this.#G(
          "INSERT INTO records (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        );
      for (const [source, dest] of moves) {
        this.#G(
          "INSERT INTO bindings(key,value) SELECT ?,value FROM bindings WHERE key=? ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        ).run(dest, source);
      }
      for (const key of retire)
        this.#G("DELETE FROM bindings WHERE key=?").run(key);
      for (let _ of J) N.run(_);
      for (let [_, X] of Z) Y.run(_, this.#accountInSharedWorkspace(_, X));
    });
  }
  updateSharedWorkspace(createEntries) {
    return this.#B(() => {
      const entries = createEntries();
      const put = this.#G(
        "INSERT INTO records (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      );
      for (const [key, value] of entries) put.run(key, y(value));
      return entries.find(([key]) => key === "business:policy")?.[1];
    });
  }
  remove($) {
    return this.#B(() => {
      this.#G("DELETE FROM records WHERE key = ?").run($);
    });
  }
  importInitial($) {
    return (
      Z3($, "migration-invalid"),
      this.#B((J) => {
        for (let Z of ["bindings", "seen", "records"])
          if (J.prepare(`SELECT count(*) AS count FROM ${Z}`).get().count)
            throw S("store-not-empty");
        H3(J, $);
      })
    );
  }
  async close() {
    if (this.#L) return;
    if (this.#X) return this.#X;
    this.#X = (async () => {
      if (
        (await this.#z,
        await Promise.allSettled([...this.#H]),
        this.#V.clear(),
        !this.#U)
      )
        (this.#_.close(), (this.#U = !0));
      (await this.#Z.release(), (this.#L = !0));
    })();
    try {
      await this.#X;
    } catch ($) {
      throw ((this.#X = null), $);
    }
  }
}

export {
  A1,
  B0,
  E$,
  E3,
  F3,
  I2,
  K$,
  K3,
  R1,
  R1 as SessionSqliteStore,
  S,
  Z$,
  Z0,
  d$,
  d0,
  f,
  i2,
  i6,
  l$,
  s,
  v2,
  w,
  w2,
  y,
};
