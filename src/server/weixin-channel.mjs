/**
 * WeChat API client, QR login monitor & polling runtime
 */
import { randomBytes as zJ, randomUUID } from "node:crypto";
import {
  parseWeixinInboundMessage,
  isWeixinPrivateInbound,
} from "./v340-features.mjs";
import { sendWeixinMediaFile } from "./v331-features.mjs";
import {
  appendDebugLog,
  encodeQrDataUrl as i1,
  recordRuntimeFault,
  withTimeout as u,
} from "./shared-utils.mjs";
import { n$ } from "./session-bridge.mjs";
import { t } from "./state-store.mjs";

var l1 = "https://ilinkai.weixin.qq.com/",
  k0 = ($, J = {}) => Object.assign(Error($), { code: $, ...J }),
  d1 = () => ({ channel_version: "2.4.6", bot_agent: "DeepSeekHarness/1.1.6" });
function n0($) {
  let J;
  try {
    J = new URL($);
  } catch {
    throw k0("weixin-url-invalid");
  }
  let Z = J.hostname.toLowerCase().replace(/\.$/u, "");
  if (
    J.protocol !== "https:" ||
    (J.port && J.port !== "443") ||
    J.username ||
    J.password ||
    !(
      Z === "weixin.qq.com" ||
      Z.endsWith(".weixin.qq.com") ||
      Z === "wechat.com" ||
      Z.endsWith(".wechat.com")
    )
  )
    throw k0("weixin-url-untrusted");
  return J;
}
function k3({ fetchImpl: $ = fetch } = {}) {
  async function J({
    baseUrl: Z = l1,
    endpoint: N,
    body: Y,
    token: _,
    signal: X,
    timeoutMs: G = 15000,
    unauthenticated: U = !1,
  }) {
    let V = n0(Z),
      Q = n0(new URL(N, V)),
      L = AbortSignal.timeout(G),
      H = X ? AbortSignal.any([X, L]) : L,
      z = { "iLink-App-Id": "bot", "iLink-App-ClientVersion": String(132102) };
    if (!U) {
      if (
        (Object.assign(z, {
          "content-type": "application/json",
          AuthorizationType: "ilink_bot_token",
          "X-WECHAT-UIN": Buffer.from(String(zJ(4).readUInt32BE(0))).toString(
            "base64",
          ),
        }),
        _)
      )
        z.Authorization = `Bearer ${_}`;
    }
    let D;
    try {
      D = await $(Q, {
        method: Y === void 0 ? "GET" : "POST",
        headers: z,
        redirect: "error",
        ...(Y === void 0 ? {} : { body: JSON.stringify(Y) }),
        signal: H,
      });
    } catch (B) {
      throw k0(
        H.aborted ? "weixin-timeout-or-cancelled" : "weixin-network-error",
        { cause: B },
      );
    }
    if (!D.ok) throw k0("weixin-http-error", { status: D.status });
    let W;
    try {
      W = await D.json();
    } catch {
      throw k0("weixin-invalid-response");
    }
    if (!W || typeof W !== "object" || Array.isArray(W))
      throw k0("weixin-invalid-response");
    for (let B of ["ret", "errcode"])
      if (W[B] !== void 0 && W[B] !== 0 && W[B] !== "0")
        throw k0(
          String(W[B]) === "-14"
            ? "weixin-stale-token"
            : "weixin-provider-rejected",
        );
    return W;
  }
  return Object.freeze({
    async beginLogin({
      localTokens: Z = [],
      forceFresh: F = !1,
      signal: N,
    } = {}) {
      let tok = F
        ? []
        : Array.isArray(Z)
          ? Z.slice(-10).filter((t) => typeof t === "string" && t)
          : [];
      let callQr = (list) =>
        J({
          endpoint: "ilink/bot/get_bot_qrcode?bot_type=3",
          body: { local_token_list: list },
          signal: N,
          timeoutMs: 2e4,
        });
      let Y;
      try {
        Y = await callQr(tok);
      } catch (e) {
        if (N?.aborted) throw e;
        let c = String(e?.code || "");
        if (
          tok.length &&
          (c === "weixin-provider-rejected" || c === "weixin-stale-token")
        )
          Y = await callQr([]);
        else if (
          c === "weixin-network-error" ||
          c === "weixin-timeout-or-cancelled"
        )
          Y = await callQr(tok);
        else throw e;
      }
      if (typeof Y.qrcode !== "string" || !Y.qrcode.trim())
        throw k0("weixin-qr-invalid");
      let _ = n0(Y.qrcode_img_content).toString();
      return { qrcode: Y.qrcode, qrUrl: _ };
    },
    pollLogin({ qrcode: Z, baseUrl: N = l1, verifyCode: Y, signal: _ }) {
      if (typeof Z !== "string" || !Z) throw k0("weixin-qr-invalid");
      let X = `ilink/bot/get_qrcode_status?qrcode=${encodeURIComponent(Z)}`;
      if (Y) X += `&verify_code=${encodeURIComponent(Y)}`;
      return J({
        baseUrl: N,
        endpoint: X,
        signal: _,
        timeoutMs: 35000,
        unauthenticated: !0,
      });
    },
    async getUpdates({ baseUrl: Z, token: N, cursor: Y = "", signal: _ }) {
      try {
        return await J({
          baseUrl: Z,
          token: N,
          signal: _,
          timeoutMs: 35000,
          endpoint: "ilink/bot/getupdates",
          body: { get_updates_buf: Y, base_info: d1() },
        });
      } catch (X) {
        if (X.code === "weixin-timeout-or-cancelled" && !_?.aborted)
          return { msgs: [], get_updates_buf: Y, __longPollTimedOut: !0 };
        throw X;
      }
    },
    notifyStart({ baseUrl: Z, token: N, signal: Y }) {
      return J({
        baseUrl: Z,
        token: N,
        signal: Y,
        timeoutMs: 1e4,
        endpoint: "ilink/bot/msg/notifystart",
        body: { base_info: d1() },
      });
    },
    notifyStop({ baseUrl: Z, token: N, signal: Y }) {
      return J({
        baseUrl: Z,
        token: N,
        signal: Y,
        timeoutMs: 1e4,
        endpoint: "ilink/bot/msg/notifystop",
        body: { base_info: d1() },
      });
    },
    requestApi: J,
    baseInfo: d1,
    sendText({
      baseUrl: Z,
      token: N,
      toUserId: Y,
      text: _,
      contextToken: X,
      signal: G,
    }) {
      if (
        typeof Y !== "string" ||
        !Y.trim() ||
        typeof _ !== "string" ||
        !_.trim()
      )
        throw k0("weixin-message-invalid");
      return J({
        baseUrl: Z,
        token: N,
        signal: G,
        endpoint: "ilink/bot/sendmessage",
        body: {
          msg: {
            from_user_id: "",
            to_user_id: Y,
            client_id: `sj-weixin-${randomUUID()}`,
            message_type: 2,
            message_state: 2,
            item_list: [{ type: 1, text_item: { text: _ } }],
            ...(typeof X === "string" && X ? { context_token: X } : {}),
          },
          base_info: d1(),
        },
      });
    },
  });
}
var b3 = ($, J) =>
  new Promise((Z) => {
    if (J.aborted) return Z();
    let N = setTimeout(Y, $);
    function Y() {
      (clearTimeout(N), J.removeEventListener("abort", Y), Z());
    }
    J.addEventListener("abort", Y, { once: !0 });
  });
class a2 {
  #$;
  #J;
  #N;
  #Z;
  #R;
  #_ = null;
  constructor({
    api: $,
    register: J,
    encodeQr: Z = i1,
    localTokens: N = () => [],
    reuse: X = () => null,
  }) {
    ((this.#$ = $), (this.#J = J), (this.#N = Z), (this.#Z = N), (this.#R = X));
  }
  snapshot() {
    let $ = this.#_;
    return $
      ? {
          attemptId: $.id,
          state: $.state,
          qrDataUrl: $.qrDataUrl ?? null,
          expiresAt: $.expiresAt,
          error: $.error ?? null,
          errorDetail: $.errorDetail ?? null,
          botId: $.botId ?? null,
          targetBotId: $.target?.botId ?? null,
        }
      : { state: "idle" };
  }
  #DBG($) {
    appendDebugLog("qr-debug.log", $);
  }
  async start({ expectedAttemptId: $, target } = {}) {
    if ($ !== void 0 && (this.#_?.id !== $ || this.#_?.state !== "waiting"))
      return this.snapshot();
    if (this.#_?.state === "saving") return this.snapshot();
    target ??= this.#_?.state === "waiting" ? this.#_.target : null;
    this.cancel();
    let J = {
      target,
      id: randomUUID(),
      state: "starting",
      expiresAt: Date.now() + 180000,
      abort: new AbortController(),
      baseUrl: l1,
    };
    this.#_ = J;
    try {
      let Z = await Promise.resolve()
          .then(() => this.#Z())
          .catch(() => []),
        N = await this.#$.beginLogin({
          localTokens: !target && Array.isArray(Z) ? Z : [],
          forceFresh: Boolean(target),
          signal: J.abort.signal,
        }),
        Y = await this.#N(N.qrUrl);
      if (J.abort.signal.aborted || this.#_ !== J) return this.snapshot();
      if (!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/u.test(Y))
        throw Error("invalid-qr");
      return (
        (J.qrcode = N.qrcode),
        (J.qrDataUrl = Y),
        (J.state = "waiting"),
        (J.task = this.#Q(J)),
        this.#DBG("QR ready"),
        this.snapshot()
      );
    } catch (err) {
      if (!J.abort.signal.aborted) {
        recordRuntimeFault("weixin:qr-login", err);
        let detail = String(err?.code || err?.name || "unknown");
        ((J.state = "failed"),
          (J.errorDetail = detail),
          (J.error = [
            "weixin-network-error",
            "weixin-timeout-or-cancelled",
          ].includes(detail)
            ? "weixin-network-error"
            : "weixin-qr-unavailable"));
        this.#DBG("QR failed");
      }
      return this.snapshot();
    }
  }
  async #Q($) {
    try {
      while (!$.abort.signal.aborted && Date.now() < $.expiresAt) {
        if ($.state === "needs_verification" && !$.verifyCode) {
          await b3(250, $.abort.signal);
          continue;
        }
        let J = await this.#$.pollLogin({
          qrcode: $.qrcode,
          baseUrl: $.baseUrl,
          verifyCode: $.verifyCode,
          signal: $.abort.signal,
        });
        if ((($.verifyCode = null), $.abort.signal.aborted)) return;
        if (J.status === "wait") $.state = "waiting";
        else if (J.status === "scaned") $.state = "scanned";
        else if (J.status === "need_verifycode") $.state = "needs_verification";
        else if (J.status === "scaned_but_redirect") {
          let Z = String(J.redirect_host ?? "");
          (($.baseUrl = n0(
            Z.startsWith("https://") ? Z : `https://${Z}/`,
          ).toString()),
            ($.state = "scanned"));
        } else if (J.status === "confirmed") {
          if (
            ![J.bot_token, J.ilink_bot_id, J.ilink_user_id].every(
              (Z) => typeof Z === "string" && Z.trim(),
            )
          )
            throw Error("incomplete-login");
          if ($.target && $.target.ownerUserId !== J.ilink_user_id)
            throw k0("weixin-account-mismatch");
          (($.state = "saving"),
            ($.qrDataUrl = null),
            ($.botId = await this.#J(
              {
                token: J.bot_token,
                accountId: J.ilink_bot_id,
                ownerUserId: J.ilink_user_id,
                baseUrl: n0(J.baseurl || $.baseUrl).toString(),
              },
              { signal: $.abort.signal, target: $.target },
            )),
            ($.state = "succeeded"));
          return;
        } else if (J.status === "binded_redirect") {
          $.qrDataUrl = null;
          let __reuse = null;
          try {
            __reuse = await this.#R({
              signal: $.abort.signal,
              target: $.target,
              accountId: J.ilink_bot_id,
              ownerUserId: J.ilink_user_id,
            });
          } catch {}
          if ($.abort.signal.aborted || this.#_ !== $) return this.snapshot();
          if (__reuse) {
            (($.state = "succeeded"),
              ($.botId = __reuse),
              this.#DBG("QR reused"));
            return;
          }
          if (!$.rebound) {
            $.rebound = !0;
            try {
              let __nq = await this.#$.beginLogin({
                localTokens: [],
                forceFresh: !0,
                signal: $.abort.signal,
              });
              let __img = await this.#N(__nq.qrUrl);
              if (
                !$.abort.signal.aborted &&
                this.#_ === $ &&
                /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/u.test(__img)
              ) {
                (($.qrcode = __nq.qrcode),
                  ($.qrDataUrl = __img),
                  ($.state = "waiting"),
                  ($.expiresAt = Date.now() + 18e4),
                  ($.error = null),
                  ($.errorDetail = null));
                this.#DBG("QR renewed");
                continue;
              }
            } catch (__e) {
              this.#DBG("QR renewal failed");
            }
          }
          (($.state = "failed"), ($.error = "binded_redirect"));
          return;
        } else if (
          J.status === "expired" ||
          J.status === "verify_code_blocked"
        ) {
          (($.state = "failed"), ($.error = J.status), ($.qrDataUrl = null));
          return;
        } else throw Error("invalid-login-status");
        await b3(250, $.abort.signal);
      }
      if (!$.abort.signal.aborted)
        (($.state = "failed"),
          ($.error = "weixin-qr-expired"),
          ($.qrDataUrl = null));
    } catch (err) {
      if (!$.abort.signal.aborted)
        (($.state = "failed"),
          ($.error =
            err?.code === "weixin-account-mismatch"
              ? err.code
              : "weixin-scan-failed"),
          ($.qrDataUrl = null));
    }
  }
  verify($) {
    if (this.#_?.state !== "needs_verification" || !/^\d{4,8}$/u.test($))
      throw Object.assign(Error("weixin-scan-failed"), {
        code: "weixin-scan-failed",
      });
    return (
      (this.#_.verifyCode = $),
      (this.#_.state = "scanned"),
      this.snapshot()
    );
  }
  cancel() {
    let $ = this.#_;
    if ($ && !["succeeded", "failed", "cancelled", "saving"].includes($.state))
      (($.state = "cancelled"), ($.qrDataUrl = null), $.abort.abort());
    return this.snapshot();
  }
  async close() {
    (this.cancel(), await this.#_?.task);
  }
}
function w3($, J, opts = {}) {
  return parseWeixinInboundMessage($, J, opts);
}
function I3({ botId: $, api: J, baseUrl: Z, token: N, fetchImpl: Y, ..._ }) {
  let X = new n$({
    longTaskNoticeMs: 25000,
    ..._,
    send: (G, U, V) =>
      J.sendText({
        baseUrl: Z,
        token: N,
        toUserId: G.senderId,
        contextToken: G.contextToken,
        text: U,
        signal: V,
      }),
    sendFile: async (G, U, signal) => {
      signal?.throwIfAborted();
      if (typeof J.requestApi === "function") {
        let context = _.store?.record?.(`weixin-context:${$}`),
          ctxTok =
            G.contextToken ||
            (context?.owner === G.senderId ? context.token : "") ||
            "";
        return await sendWeixinMediaFile({
          requestApi: J.requestApi,
          baseUrl: Z,
          token: N,
          toUserId: G.senderId,
          contextToken: ctxTok,
          fileName: U.fileName || "result.bin",
          mediaType: U.mediaType || "application/octet-stream",
          bytes: U.bytes,
          signal,
          fetchImpl: Y || fetch,
          baseInfo: typeof J.baseInfo === "function" ? J.baseInfo() : void 0,
        });
      }
      let V = `「已生成文件：${U.fileName || "附件"}，请在 DSH 桌面端查看。」`;
      await J.sendText({
        baseUrl: Z,
        token: N,
        toUserId: G.senderId,
        contextToken: G.contextToken,
        text: V,
        signal,
      });
      return { status: "fallback", fileName: U.fileName };
    },
  });
  return Object.freeze({
    transitionBinding(G, U) {
      return X.transitionBinding(G, U);
    },
    accept(G, U) {
      let V = w3($, G, { fetchImpl: Y });
      return V
        ? X.accept(V, U)
        : Promise.resolve({ status: "ignored", reason: "unsupported-message" });
    },
    enqueue(G, U) {
      let V = w3($, G, { fetchImpl: Y });
      return V
        ? X.enqueue(V, U)
        : Promise.resolve({
            result: { status: "ignored", reason: "unsupported-message" },
          });
    },
  });
}
var e2 = ($, J) =>
  new Promise((Z) => {
    if (J.aborted) {
      Z();
      return;
    }
    let N = setTimeout(Y, $);
    function Y() {
      (clearTimeout(N), J.removeEventListener("abort", Y), Z());
    }
    J.addEventListener("abort", Y, { once: !0 });
  });
class $4 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y = null;
  #H = null;
  #P = null;
  #z = !1;
  #W = 0;
  #pollTimeoutMs = 38000;
  #pollWatchdogMs = 65000;
  #L = null;
  #X = new Set();
  #U = { state: "idle", error: null };
  constructor({
    account: $,
    token: J,
    api: Z,
    store: N,
    harness: Y,
    workspace: _,
    switchWorkspace: X,
    model: G,
    preset: U,
    promptPrefix: V,
    policy: Q,
    captureTarget: L,
    hiddenSession: HS = null,
    longReplyAsFile: LRF = null,
    random: H = Math.random,
    pollTimeoutMs: pollMs = 38000,
    pollWatchdogMs: watchdogMs = 65000,
  }) {
    ((this.#$ = { ...$, token: J }),
      (this.#J = Z),
      (this.#N = N),
      (this.#_ = H),
      (this.#Q = L),
      (this.#pollTimeoutMs =
        Number.isFinite(pollMs) && pollMs > 0 ? pollMs : 38000),
      (this.#pollWatchdogMs =
        Number.isFinite(watchdogMs) && watchdogMs > 0 ? watchdogMs : 65000),
      (this.#Z = I3({
        botId: $.botId,
        api: Z,
        baseUrl: $.baseUrl,
        token: J,
        store: N,
        harness: Y,
        workspace: _,
        switchWorkspace: X,
        model: G,
        preset: U,
        promptPrefix: V,
        policy: Q,
        hiddenSession: HS,
        longReplyAsFile: LRF,
        runtimeState: () => this.snapshot(),
      })));
  }
  transitionBinding($, J) {
    return this.#Z.transitionBinding($, J);
  }
  snapshot() {
    return {
      ...this.#U,
      connected: this.#U.state === "connected",
      ...(this.#W > 0 ? { watchdogResets: this.#W } : {}),
    };
  }
  start() {
    if (this.#L) return this.snapshot();
    return (
      (this.#Y = new AbortController()),
      (this.#W = 0),
      (this.#U = { state: "connecting", error: null }),
      (this.#L = this.#V(this.#Y.signal).finally(() => {
        this.#L = null;
      })),
      this.snapshot()
    );
  }
  async #V($) {
    let J = 0,
      Z = !1;
    while (!$.aborted)
      try {
        if ((this.#N.verify(), !Z))
          (await u((G) => this.#J.notifyStart({ ...this.#$, signal: G }), {
            signal: $,
            timeoutMs: 12000,
          }),
            (Z = !0));
        let N = `weixin-cursor:${this.#$.botId}`,
          Y = this.#N.record(N)?.cursor ?? "",
          _ = Date.now(),
          pollCtrl = new AbortController(),
          watchdogTimer = null;
        this.#P = pollCtrl;
        let X;
        try {
          watchdogTimer = setTimeout(() => {
            pollCtrl.abort(
              Object.assign(Error("weixin-poll-watchdog-timeout"), {
                code: "weixin-poll-watchdog-timeout",
              }),
            );
          }, this.#pollWatchdogMs);
          watchdogTimer.unref?.();
          let combinedSignal = AbortSignal.any([$, pollCtrl.signal]);
          X = await u(
            (G) => this.#J.getUpdates({ ...this.#$, cursor: Y, signal: G }),
            { signal: combinedSignal, timeoutMs: this.#pollTimeoutMs },
          );
        } finally {
          clearTimeout(watchdogTimer);
          if (this.#P === pollCtrl) this.#P = null;
        }
        if ($.aborted) break;
        if (X.msgs !== void 0 && !Array.isArray(X.msgs))
          throw Object.assign(Error("weixin-invalid-updates"), {
            code: "weixin-invalid-updates",
          });
        if (X.__longPollTimedOut === !0) {
          this.#W = 0;
          if (!this.#U.lastPollAt || Date.now() - this.#U.lastPollAt >= 120000)
            this.#U = { ...this.#U, state: "connecting", error: null };
          await e2(Math.max(0, 250 - (Date.now() - _)), $);
          continue;
        }
        ((this.#U = {
          ...this.#U,
          state: "connected",
          error: null,
          lastPollAt: Date.now(),
          failures: 0,
        }),
          (J = 0),
          (this.#W = 0));
        let contextUpdate = null;
        for (let G of X.msgs ?? []) {
          if (
            (await this.#Q?.(G),
            isWeixinPrivateInbound(G) &&
              G.from_user_id === this.#$.ownerUserId &&
              typeof G.context_token === "string" &&
              G.context_token &&
              G.context_token.length <= 8192)
          ) {
            let V = `weixin-context:${this.#$.botId}`,
              Q = contextUpdate?.[1] ?? this.#N.record(V);
            if (
              Q?.owner !== this.#$.ownerUserId ||
              Q?.token !== G.context_token
            )
              contextUpdate = [
                V,
                { owner: this.#$.ownerUserId, token: G.context_token },
              ];
          }
          let U;
          try {
            U = await this.#Z.enqueue(G, { signal: $ });
          } catch (enqErr) {
            recordRuntimeFault("weixin:inbound-enqueue", enqErr);
            if (
              $.aborted ||
              [
                "lease-lost",
                "store-invalid",
                "store-conflict",
                "store-disappeared",
                "store-io-failed",
                "store-backpressure",
                "store-closed",
              ].includes(enqErr?.code)
            )
              throw enqErr;
            this.#U = {
              ...this.#U,
              messageError: enqErr?.code ?? "weixin-message-failed",
              lastMessageAt: Date.now(),
            };
            continue;
          }
          if (
            U.task ||
            ["rate-limited", "duplicate"].includes(U.result?.reason)
          )
            this.#U = { ...this.#U, lastInboundAt: Date.now() };
          if (U.task) {
            let V = U.task
              .then((Q) => {
                if (Q.status === "failed")
                  this.#U = {
                    ...this.#U,
                    messageError: Q.reason,
                    lastMessageAt: Date.now(),
                  };
                else if (Q.status === "replied")
                  this.#U = {
                    ...this.#U,
                    messageError: null,
                    lastMessageAt: Date.now(),
                  };
              })
              .finally(() => this.#X.delete(V));
            this.#X.add(V);
          }
        }
        let batchPuts = [];
        if (contextUpdate) batchPuts.push(contextUpdate);
        if (typeof X.get_updates_buf === "string" && X.get_updates_buf !== Y)
          batchPuts.push([N, { cursor: X.get_updates_buf }]);
        if (batchPuts.length > 1 && typeof this.#N.putMany === "function")
          await this.#N.putMany(batchPuts);
        else for (let [pk, pv] of batchPuts) await this.#N.put(pk, pv);
        if (!X.msgs?.length) await e2(Math.max(0, 250 - (Date.now() - _)), $);
      } catch (N) {
        if ($.aborted) break;
        recordRuntimeFault("weixin:poll-loop", N);
        if (N?.code === "weixin-stale-token") {
          this.#U = {
            ...this.#U,
            state: "failed",
            error: "weixin-stale-token",
            failures: J + 1,
          };
          this.#z = false;
          try {
            await this.#N.put("weixin-auth-stale:" + this.#$.botId, {
              expired: true,
            });
          } catch (err) {
            recordRuntimeFault("weixin:auth-state", err);
          }
          return;
        }
        if (this.#z) {
          ((J = 0),
            (this.#z = !1),
            (this.#W = 0),
            (Z = !1),
            (this.#U = { ...this.#U, state: "connecting", error: null }));
          continue;
        }
        if (N?.code === "weixin-poll-watchdog-timeout") this.#W++;
        (J++,
          (Z = !1),
          (this.#U = {
            ...this.#U,
            state: "failed",
            error: N?.code ?? "weixin-connection-failed",
            failures: J,
          }));
        let Y = Math.min(1000 * 2 ** Math.min(J - 1, 5), 30000),
          _ = Number(this.#_()),
          X = (this.#H = new AbortController());
        if (
          (await e2(
            Math.round(
              Y *
                (0.8 +
                  0.4 *
                    (Number.isFinite(_) ? Math.max(0, Math.min(1, _)) : 0.5)),
            ),
            AbortSignal.any([$, X.signal]),
          ),
          this.#H === X)
        )
          this.#H = null;
        if (this.#z) ((J = 0), (this.#z = !1));
      }
  }
  wake({ forceIfStale = !1 } = {}) {
    if (!this.#L) return;
    if (this.#U.state === "connected" && !forceIfStale) return;
    ((this.#z = !0), (this.#W = 0), this.#H?.abort());
    if (forceIfStale)
      this.#P?.abort(
        Object.assign(Error("weixin-wake-reconnect"), {
          code: "weixin-wake-reconnect",
        }),
      );
  }
  async stop() {
    let $ = this.#L;
    if (
      (this.#H?.abort(),
      (this.#H = null),
      this.#P?.abort(),
      (this.#P = null),
      this.#Y?.abort(),
      (this.#Y = null),
      await $?.catch(() => {}),
      await Promise.allSettled([...this.#X]),
      $)
    )
      await u((J) => this.#J.notifyStop({ ...this.#$, signal: J }), {
        timeoutMs: 1e4,
      }).catch(() => {});
    this.#U = { state: "idle", error: null };
  }
}

export { $4, $4 as WeixinRuntime, I3, a2, i1, k3, n0 };
