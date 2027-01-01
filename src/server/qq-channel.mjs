/**
 * QQ Bot gateway, media uploader & channel bridge
 */
import { randomUUID as DJ } from "node:crypto";
import { MAX_OUTBOUND_ARTIFACT_BYTES } from "./v331-features.mjs";
import {
  encodeQrDataUrl as i1,
  recordRuntimeFault,
  withTimeout as u,
} from "./shared-utils.mjs";
import { h1, i$, n$, v1 } from "./session-bridge.mjs";

var KJ = () => import("@tencent-connect/qqbot-connector"),
  J4 = ($) => typeof $ === "string" && $.trim().length > 0 && $.length <= 1024;
function FJ($) {
  try {
    let J = new URL($);
    return (
      J.protocol === "https:" &&
      J.hostname === "q.qq.com" &&
      J.pathname === "/qqbot/openclaw/connect.html"
    );
  } catch {
    return !1;
  }
}
class Z4 {
  #$;
  #J;
  #N;
  #Z = null;
  #_ = null;
  constructor({ register: $, loadConnector: J = KJ, encodeQr: Z = i1 }) {
    if (typeof $ !== "function")
      throw TypeError("Credential registration required");
    ((this.#N = $), (this.#$ = J), (this.#J = Z));
  }
  snapshot() {
    let $ = this.#Z;
    return $
      ? {
          attemptId: $.id,
          state: $.state,
          qrDataUrl: $.qrDataUrl ?? null,
          expiresAt: $.expiresAt ?? null,
          error: $.error ?? null,
          botIds: $.botIds ?? [],
        }
      : { state: "idle" };
  }
  async start({ expectedAttemptId: $ } = {}) {
    if ($ !== void 0 && (this.#Z?.id !== $ || this.#Z?.state !== "waiting"))
      return this.snapshot();
    if (this.#Z?.state === "saving") return this.snapshot();
    this.cancel();
    let J = { id: DJ(), state: "starting", abort: new AbortController() };
    this.#Z = J;
    let Z = () => this.#Z === J && !J.abort.signal.aborted,
      N = (G) => {
        if (this.#Z === J) {
          ((J.state = "failed"),
            (J.error = G),
            (J.qrDataUrl = null),
            clearTimeout(J.timer),
            J.abort.abort());
          try {
            J.stop?.();
          } catch {}
        }
      },
      Y = (G) => {
        if (Z() && J.state !== "saving") N(G);
      },
      _,
      X = new Promise((G) => {
        _ = G;
      });
    try {
      let G = await this.#$();
      if (!Z()) return this.snapshot();
      if (typeof G?.startQrConnect !== "function")
        throw Error("missing-connector");
      ((J.stop = G.startQrConnect(
        {
          onQrDisplayed: (V) => {
            (async () => {
              try {
                if (!FJ(V)) throw Error("invalid-qr");
                let Q = await this.#J(V);
                if (!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/u.test(Q))
                  throw Error("invalid-qr");
                if (Z() && J.state !== "saving")
                  ((J.qrDataUrl = Q),
                    (J.expiresAt = Date.now() + 180000),
                    (J.state = "waiting"),
                    _());
              } catch {
                (Y("qq-qr-invalid"), _());
              }
            })();
          },
          onQrExpired: () => {
            if (Z() && J.state !== "saving")
              ((J.qrDataUrl = null), (J.state = "starting"));
          },
          onFailure: () => {
            if (J.state !== "saving") Y("qq-scan-failed");
            _();
          },
          onSuccess: (V) => {
            this.#_ = (async () => {
              if (!Z() || J.state === "saving") return;
              if (
                !Array.isArray(V) ||
                !V.length ||
                V.length > 20 ||
                V.some(
                  (Q) =>
                    !J4(Q?.appId) || !J4(Q?.appSecret) || !J4(Q?.userOpenid),
                )
              ) {
                (Y("qq-owner-not-provided"), _());
                return;
              }
              (clearTimeout(J.timer),
                (J.state = "saving"),
                (J.qrDataUrl = null));
              try {
                let Q = await this.#N(V, { signal: J.abort.signal });
                if (Z()) {
                  ((J.botIds = Q), (J.state = "succeeded"), J.abort.abort());
                  try {
                    J.stop?.();
                  } catch {}
                }
              } catch {
                N("qq-save-failed");
              }
              _();
            })().finally(() => {
              this.#_ = null;
            });
          },
        },
        {
          displayQrCodeToConsole: !1,
          source: "deepseek-harness",
          signal: J.abort.signal,
        },
      )),
        (J.timer = setTimeout(() => {
          (Y("qq-scan-expired"), _());
        }, 190000)),
        J.timer.unref?.());
      let U;
      try {
        await Promise.race([
          X,
          new Promise((V) => {
            U = setTimeout(V, 6000);
          }),
        ]);
      } finally {
        clearTimeout(U);
      }
      return this.snapshot();
    } catch {
      return (Y("qq-scan-unavailable"), this.snapshot());
    }
  }
  cancel() {
    let $ = this.#Z;
    if (!$ || $.abort.signal.aborted || $.state === "saving")
      return this.snapshot();
    (($.state = "cancelled"),
      ($.qrDataUrl = null),
      clearTimeout($.timer),
      $.abort.abort());
    try {
      $.stop?.();
    } catch {}
    return this.snapshot();
  }
  async close() {
    (this.cancel(), await this.#_);
  }
}
var M0 = ($) => Object.assign(Error($), { code: $ });
var EJ = async ($) => {
  let { QQBot: J } = await import("@tencent-connect/qqbot-nodejs");
  return new J($);
};
class N4 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y = null;
  #H = null;
  #z = null;
  #L = null;
  #X = null;
  #U = null;
  #V = 0;
  #O = !1;
  #G = 0;
  #K;
  #B = null;
  #W = new Set();
  #transportTimer = null;
  #detach() {
    clearTimeout(this.#B);
    this.#B = null;
    clearInterval(this.#transportTimer);
    this.#transportTimer = null;
    ++this.#V;
    const ctl = this.#H,
      bot = this.#Y;
    this.#H = null;
    this.#Y = null;
    ctl?.abort();
    try {
      bot?.stop();
    } catch (err) {
      recordRuntimeFault("qq:stop", err);
    }
  }
  #D = { state: "idle", connected: !1, error: null };
  constructor({
    createBot: $ = EJ,
    onMessage: J = () => {},
    onState: Z = () => {},
    connectTimeoutMs: N = 25000,
    resumeTimeoutMs: Y = 60000,
    reconnectDelayMs: _ = 5000,
    random: X = Math.random,
  } = {}) {
    ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#Z = N),
      (this.#_ = Y),
      (this.#Q = _),
      (this.#K = X));
  }
  snapshot() {
    return { ...this.#D, failures: this.#G };
  }
  #E($, J = null) {
    ((this.#D = {
      ...this.#D,
      state: $,
      connected: $ === "connected",
      error: J,
      ...($ === "connected" ? { lastConnectedAt: Date.now() } : {}),
    }),
      this.#N(this.snapshot()));
  }
  start($) {
    if (this.#O) return Promise.reject(M0("qq-closed"));
    if (
      !$ ||
      typeof $.appId !== "string" ||
      !$.appId.trim() ||
      typeof $.appSecret !== "string" ||
      !$.appSecret.trim()
    )
      return Promise.reject(M0("qq-credentials-invalid"));
    if (((this.#U = { ...$ }), this.#D.connected))
      return Promise.resolve(this.snapshot());
    if (this.#L) return this.#L;
    if (this.#Y || this.#H) this.#detach();
    (clearTimeout(this.#X), (this.#X = null));
    let J = ++this.#V;
    return (
      (this.#L = this.#C(J).finally(() => {
        this.#L = null;
      })),
      this.#L
    );
  }
  async #C($) {
    this.#E("connecting");
    let handshakeTimer;
    let J,
      Z,
      N = (this.#H = new AbortController()),
      Y = new Promise((G, U) => {
        Z = setTimeout(() => U(M0("qq-connect-timeout")), this.#Z);
      }),
      _ = new Promise((G, U) =>
        N.signal.addEventListener("abort", () => U(M0("qq-cancelled")), {
          once: !0,
        }),
      ),
      X = this.#U;
    try {
      let G = Promise.resolve().then(() =>
        this.#$({
          appId: X.appId,
          appSecret: X.appSecret,
          accountId: X.accountId ?? X.appId,
          transport: "websocket",
          tokenPrefetch: "sync",
          markdownSupport: !1,
          intents: 33554432,
          logger: { error() {}, warn() {}, info() {}, debug() {} },
        }),
      );
      if (
        (G.then((D) => {
          if (this.#O || $ !== this.#V || N.signal.aborted)
            try {
              D?.stop?.();
            } catch {}
        }).catch(() => {}),
        (J = await Promise.race([G, Y, _])),
        this.#O || $ !== this.#V)
      )
        throw (J?.stop?.(), M0("qq-cancelled"));
      if (
        typeof J?.on !== "function" ||
        typeof J.start !== "function" ||
        typeof J.stop !== "function" ||
        typeof J.sendText !== "function"
      )
        throw M0("qq-sdk-invalid");
      this.#Y = J;
      let U,
        V,
        Q = new Promise((D, W) => {
          ((U = D), (V = W));
        }),
        L = () =>
          !this.#O && $ === this.#V && this.#Y === J && !N.signal.aborted;
      N.signal.addEventListener("abort", () => V(M0("qq-cancelled")), {
        once: !0,
      });
      let handshaken = false,
        socket = null;
      const denied = (error) => [error, error?.code, error?.closeCode]
        .some((value) => [4914, 4915, "4914", "4915"].includes(value));
      const closed = (code) => {
        if (!L()) return;
        if (denied(code)) {
          V(M0("qq-permission-denied"));
          this.#detach();
          this.#E("failed", "qq-permission-denied");
          return;
        }
        if (code === 1000) {
          this.#j($, "qq-gateway-ended");
          return;
        }
        z();
      };
      const observeSocket = () => {
        const observed = J.gateway?.currentWs;
        if (!observed || observed === socket) return;
        socket = observed;
        observed.once?.("close", (code) => {
          if (observed === socket) closed(code);
        });
      };
      let H = () => {
          if (!L()) return;
          if (handshaken || this.#D.lastConnectedAt)
            this.#D.lastResumedAt = Date.now();
          handshaken = true;
          // Bundled SDK 1.0.4 has no bot-level close event. Observe only this generation's socket.
          observeSocket();
          if (J.gateway && !this.#transportTimer) {
            this.#transportTimer = setInterval(() => {
              if (!L()) return;
              observeSocket();
              if (
                this.#D.connected &&
                J.gateway?.currentWs?.readyState !== 1
              )
                z();
            }, 5000);
            this.#transportTimer.unref?.();
          }
          (clearTimeout(this.#B),
            (this.#B = null),
            (this.#G = 0),
            this.#E("connected"),
            U());
        },
        z = (error) => {
          if (!L()) return;
          observeSocket();
          if (denied(error)) return closed(error);
          if ((this.#E("connecting", "qq-gateway-error"), !this.#B))
            ((this.#B = setTimeout(() => {
              if (((this.#B = null), L())) this.#j($, "qq-connect-timeout");
            }, this.#_)),
              this.#B.unref?.());
        };
      observeSocket();
      handshakeTimer = setInterval(observeSocket, 10);
      handshakeTimer.unref?.();
      if (!J.handlers || J.handlers.close) J.on("close", closed);
      if (
        (J.on("ready", H),
        J.on("resumed", H),
        J.on("error", z),
        J.on("message", (D, W) => {
          if (!L() || !handshaken) return;
          if (!this.#D.connected) {
            if (J.gateway && J.gateway.currentWs?.readyState !== 1) return;
            // An inbound frame from this authenticated SDK instance confirms recovery.
            H();
          }
          let B = Promise.resolve()
            .then(() => this.#J(W, { signal: N.signal }))
            .catch((O) =>
              this.#N({
                ...this.snapshot(),
                messageError:
                  typeof O?.code === "string" ? O.code : "qq-message-failed",
              }),
            )
            .finally(() => this.#W.delete(B));
          this.#W.add(B);
        }),
        (this.#z = Promise.resolve().then(() => {
          const started = J.start(N.signal);
          observeSocket();
          return started;
        })),
        this.#z.then(
          () => {
            if (!L()) return;
            (V(M0("qq-gateway-ended")), this.#j($, "qq-gateway-ended"));
          },
          (error) => {
            if (!L()) return;
            if (denied(error)) return closed(error);
            (V(M0("qq-gateway-error")), this.#j($, "qq-gateway-error"));
          },
        ),
        await Promise.race([Q, Y, _]),
        !L())
      )
        throw M0("qq-cancelled");
      return this.snapshot();
    } catch (G) {
      recordRuntimeFault("qq:gateway-connect", G);
      if (G?.code !== "qq-permission-denied" && !this.#O && $ === this.#V) this.#j($, G.code ?? "qq-gateway-error");
      throw G;
    } finally {
      clearInterval(handshakeTimer);
      clearTimeout(Z);
    }
  }
  #j($, J) {
    if (this.#O || $ !== this.#V) return;
    this.#detach();
    this.#E("failed", J);
    clearTimeout(this.#X);
    let Z = Math.min(this.#Q * 2 ** Math.min(this.#G++, 6), 60000),
      N = Number(this.#K()),
      Y = Math.round(
        Z *
          (0.8 +
            0.4 * (Number.isFinite(N) ? Math.max(0, Math.min(1, N)) : 0.5)),
      );
    ((this.#X = setTimeout(() => {
      if (((this.#X = null), !this.#O && this.#U))
        this.start(this.#U).catch(() => {});
    }, Y)),
      this.#X.unref?.());
  }
  async sendText($, J) {
    if (!this.#D.connected || !this.#Y) throw M0("qq-not-connected");
    return this.#Y.sendText($, J);
  }
  async sendTyping($) {
    if (
      !this.#D.connected ||
      !this.#Y ||
      typeof this.#Y.sendTyping !== "function"
    )
      return;
    return this.#Y.sendTyping($).catch(() => {});
  }
  async sendMediaFile($, J) {
    if (
      !this.#D.connected ||
      !this.#Y ||
      typeof this.#Y.sendMedia !== "function"
    )
      throw M0("qq-not-connected");
    let buf = Buffer.from(J.bytes ?? []);
    if (buf.length <= 0)
      throw Object.assign(Error("artifact-empty"), { code: "artifact-empty" });
    if (buf.length > MAX_OUTBOUND_ARTIFACT_BYTES)
      throw Object.assign(Error("artifact-too-large"), {
        code: "artifact-too-large",
      });
    let Z = typeof J.mediaType === "string" ? J.mediaType.toLowerCase() : "",
      N = Z.startsWith("image/")
        ? 1
        : Z.startsWith("video/")
          ? 2
          : Z.startsWith("audio/")
            ? 3
            : 4;
    let res = await this.#Y.sendMedia({
        target: $,
        fileType: N,
        buffer: buf,
        fileName: J.fileName || "file",
      }),
      messageId = z0(res?.message?.id);
    if (!messageId)
      throw Object.assign(Error("qq-delivery-unknown"), {
        code: "qq-delivery-unknown",
      });
    return {
      status: "submitted",
      channel: "qq",
      fileName: J.fileName || "file",
      bytes: buf.length,
      messageId,
    };
  }
  wake({ forceIfStale = !1 } = {}) {
    if (
      this.#O ||
      this.#L ||
      !this.#U ||
      this.#D.error === "qq-permission-denied"
    )
      return;
    if (this.#D.connected) {
      if (!forceIfStale) return;
      (this.#j(this.#V, "qq-wake-reconnect"),
        clearTimeout(this.#X),
        (this.#X = null));
      this.#G = 0;
      this.start(this.#U).catch(() => {});
      return;
    }
    if (((this.#G = 0), this.#X)) (clearTimeout(this.#X), (this.#X = null));
    this.start(this.#U).catch(() => {});
  }
  async stop() {
    clearTimeout(this.#X);
    this.#X = null;
    this.#detach();
    ((this.#U = null),
      (this.#G = 0),
      this.#E("idle"),
      await Promise.allSettled([...this.#W]));
  }
  async close() {
    this.#O = true;
    await this.stop();
  }
}
function z0($) {
  return typeof $ === "string" && $.trim().length > 0 && $.length <= 1024
    ? $
    : null;
}
function Y4($, J, { fetchImpl: Z } = {}) {
  if (!J || !["c2c", "group"].includes(J.kind)) return null;
  let N = J.kind === "c2c" ? "direct" : "group",
    Y = N === "direct" ? J.senderId : J.groupOpenid,
    _ = J.replyTarget;
  if (
    !z0(J.senderId) ||
    !z0(J.messageId) ||
    !z0(Y) ||
    !_ ||
    _.scope !== J.kind ||
    _.targetId !== Y ||
    _.msgId !== J.messageId
  )
    return null;
  let X =
      N === "group" &&
      (J.rawEventType === "GROUP_AT_MESSAGE_CREATE" ||
        (Array.isArray(J.mentions) &&
          J.mentions.some((W) => W?.is_you === !0))),
    G = [];
  if (typeof J.content === "string" && J.content.trim()) G.push(J.content);
  let U = [],
    V = [],
    Q = null,
    L = Array.isArray(J.attachments) ? J.attachments : [];
  for (let W of L) {
    if (!W || typeof W !== "object") continue;
    let B =
        typeof W.content_type === "string"
          ? W.content_type.toLowerCase().trim()
          : "",
      O = typeof W.asr_refer_text === "string" ? W.asr_refer_text.trim() : "";
    if (O) {
      G.push(O);
      continue;
    }
    if (B.includes("voice") || B.startsWith("audio/") || W.voice_wav_url) {
      Q ??= "voice";
      continue;
    }
    if (B.startsWith("video/")) {
      Q ??= "video";
      continue;
    }
    let K = h1(W.url);
    if (!K) {
      Q ??= B.startsWith("image/") ? "image" : "file";
      continue;
    }
    if (B.startsWith("image/"))
      U.push({
        name:
          typeof W.filename === "string" && W.filename.trim()
            ? W.filename.trim()
            : `qq-image-${U.length + 1}`,
        ...(Number.isFinite(W.size) && W.size > 0 ? { size: W.size } : {}),
        load: ({ signal: M, maxBytes: F }) =>
          i$(K, { signal: M, maxBytes: F, ...(Z ? { fetchImpl: Z } : {}) }),
      });
    else
      V.push({
        name:
          typeof W.filename === "string" && W.filename.trim()
            ? W.filename.trim()
            : `qq-file-${V.length + 1}`,
        ...(B ? { mediaType: B } : {}),
        load: async ({ signal: M }) => ({
          data: await i$(K, {
            signal: M,
            maxBytes: 15728640,
            ...(Z ? { fetchImpl: Z } : {}),
          }),
          name:
            typeof W.filename === "string" && W.filename.trim()
              ? W.filename.trim()
              : void 0,
          ...(B ? { mediaType: B } : {}),
        }),
      });
  }
  let H = G.join(`
`);
  if (!H.trim()) {
    if (U.length > 0) H = "请查看我发送的图片并处理。";
    else if (V.length > 0) H = "请查看我发送的文件并处理。";
  }
  let z =
      J.refMsgIdx && Array.isArray(J.msgElements)
        ? J.msgElements[0]?.content
        : "",
    D = v1(z);
  return {
    channel: "qq",
    botId: $,
    scope: N,
    conversationId: Y,
    senderId: J.senderId,
    senderName: J.senderName ?? J.raw?.author?.username,
    messageId: J.messageId,
    text: H,
    mentioned: X,
    senderIsBot: J.senderIsBot,
    replyTarget: { scope: _.scope, targetId: _.targetId, msgId: _.msgId },
    ...(D ? { quotedText: D } : {}),
    ...(U.length ? { images: U } : {}),
    ...(V.length ? { files: V } : {}),
    ...(!H.trim() && !U.length && !V.length && Q
      ? { unsupportedMedia: Q }
      : {}),
  };
}
function y3({ botId: $, gateway: J, fetchImpl: Z, ...N }) {
  let Y = new n$({
    ...N,
    runtimeState: () => J.snapshot?.(),
    send: async (_, X) => {
      let G = await J.sendText(_.replyTarget, X);
      if (!z0(G?.id))
        throw Object.assign(Error("qq-delivery-unknown"), {
          code: "qq-delivery-unknown",
        });
      return G.id;
    },
  });
  return Object.freeze({
    transitionBinding(_, X) {
      return Y.transitionBinding(_, X);
    },
    accept(_, X) {
      let G = Y4($, _, { fetchImpl: Z });
      return G
        ? Y.accept(G, X)
        : Promise.resolve({ status: "ignored", reason: "invalid-message" });
    },
  });
}

export { N4, Y4, Z4, y3, z0 };
