/**
 * Mobile Markdown/rich-text formatting & chunked delivery record helpers
 */
import { formatTemplate as T } from "./shared-utils.mjs";

var v8 = new Map([
    ["批准", "allowed-once"],
    ["同意", "allowed-once"],
    ["yes", "allowed-once"],
    ["拒绝", "rejected"],
    ["不同意", "rejected"],
    ["no", "rejected"],
  ]),
  B3 = "微信里无法处理这次审批，请到 DSH 查看。",
  d2 = "请精准回复「批准」或「拒绝」（也支持：同意 / 不同意 / yes / no）。",
  g8 = "请先完成当前问题，再精准回复「批准」或「拒绝」。",
  T1 = "该审批已处理，无需再次回复。",
  m8 = "审批已超时，已自动拒绝此次操作。",
  z3 = "审批已超时，正在自动拒绝，但暂未得到确认，稍后会自动重试。",
  O3 = 3600000,
  p8 = 30000,
  u8 = 300000,
  c8 = 300000,
  d8 = 2048;
function X0($) {
  return typeof $ === "string" ? $.trim() : "";
}
function l2($) {
  return X0($).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}
function l8($) {
  return v8.get(X0($).toLowerCase()) ?? null;
}
function W3($) {
  return (
    $?.type === "approval/requested" &&
    Boolean(X0($.sessionId)) &&
    Boolean(X0($.approvalId)) &&
    Boolean(X0($.toolName)) &&
    ($.callId === void 0 || Boolean(X0($.callId))) &&
    ($.reason === void 0 || typeof $.reason === "string")
  );
}
function i8($) {
  let J = $?.arguments;
  if (J !== null && typeof J === "object")
    try {
      return JSON.stringify(J, null, 2);
    } catch {
      return null;
    }
  if (typeof J !== "string") return null;
  let Z = l2(J);
  if (!Z) return J === "" ? "{}" : null;
  try {
    return JSON.stringify(JSON.parse(Z), null, 2);
  } catch {
    return Z;
  }
}
function n8($, { toolCall: J, maxArgumentsLength: Z = 6000 } = {}) {
  if (!W3($)) return null;
  let N = X0($.callId);
  if (!N || X0(J?.callId) !== N || X0(J?.name) !== X0($.toolName)) return null;
  let Y = i8(J);
  if (!Y || Y.length > Z) return null;
  let _ = [
      T("DeepSeek Harness 需要你的审批："),
      "",
      T("工具：{tool}", { tool: l2($.toolName) }),
      T("操作参数："),
      Y,
    ],
    X = l2($.reason);
  if (X) _.push(T("原因：{reason}", { reason: X }));
  return (
    _.push("", T(d2)),
    _.join(`
`)
  );
}
function c2($, J) {
  return {
    ok: !0,
    value: { sessionId: $.sessionId, approvalId: $.approvalId, outcome: J },
  };
}
function o8($) {
  if ($ === "expired") return T(m8);
  if ($ === "unavailable") return T(B3);
  if ($ === "allowed-once" || $ === "rejected") return;
  return T(T1);
}
class i2 {
  #$;
  #J = new Map();
  #N = new Map();
  #Z = new Map();
  #_;
  constructor({ logger: $ = console, approvalTimeoutMs: J = O3 } = {}) {
    ((this.#$ = $), (this.#_ = Number.isFinite(J) && J > 0 ? J : O3));
  }
  currentApproval(key) { return this.#N.get(key)?.items[0]?.approvalId; }
  hasPending($) {
    return this.#N.get($)?.items.some((J) => !J.inactive) === !0;
  }
  claimReply({
    key: $,
    actor: J,
    text: Z,
    hasPendingQuestion: N = !1,
    questionCompletion: Y,
    isQuestionPending: _,
    send: X,
  }) {
    let U = this.#N.get($)?.items[0],
      V = l8(Z),
      Q = (H, z = !1) => ({
        ...(z ? { resolved: !0 } : {}),
        process: async (D) => {
          if (typeof D === "function" && (await D()) === !1) return;
          await X(H);
        },
      }),
      L = N && U && Y && typeof Y.then === "function";
    if (N && !L) return null;
    if (!U || U.inactive) {
      if ((this.#Z.get($) ?? 0) <= Date.now()) return (this.#Z.delete($), null);
      if (!V) return null;
      return Q(T(T1), !0);
    }
    if (U.actor !== J) {
      if (!V) return null;
      return Q(T("只有发起当前任务的用户可以处理这条审批。"));
    }
    return {
      process: async (H) => {
        let z = U.presented,
          W = (U.replyTail ?? Promise.resolve())
            .catch(() => {
              return;
            })
            .then(async () => {
              if (typeof H === "function" && (await H()) === !1) return;
              if (L) {
                if (
                  (await Y.catch(() => {
                    return;
                  }),
                  U.inactive || U.resolving)
                )
                  return;
                if (typeof _ === "function" && _()) {
                  await X(T(g8));
                  return;
                }
              }
              if (
                (await U.activationTask?.catch(() => {
                  return;
                }),
                await U.presentationTask?.catch(() => {
                  return;
                }),
                !U.inactive && U.expiring)
              ) {
                await X(T(z3));
                return;
              }
              if (U.inactive || U.resolving) {
                await X(T(T1));
                return;
              }
              if (((U.send = X), !z || !U.presented)) {
                if (!U.presented) await this.#Q(U);
                if (U.inactive || U.resolving) return;
                await X(T(d2));
                return;
              }
              if (U.submitting) {
                await X(T("审批决定正在提交，请稍候。"));
                return;
              }
              if (!V) {
                await X(T(d2));
                return;
              }
              await this.#L(U, V);
            });
        U.replyTail = W;
        try {
          await W;
        } finally {
          if (U.replyTail === W) U.replyTail = null;
        }
      },
    };
  }
  async handleRequested($, J) {
    if ($?.kind !== "approval") return !1;
    let Z = $.payload,
      N = X0(Z?.approvalId);
    if (
      !X0($.rpcId) ||
      !X0($.sessionId) ||
      !N ||
      !W3(Z) ||
      Z.sessionId !== $.sessionId ||
      typeof $.respond !== "function"
    )
      return (
        this.#$.warn?.("[sj-weixin] ignored an invalid Harness approval"),
        !0
      );
    if ($.recovered === !0) return (await this.#K($, Z), !0);
    let Y = this.#J.get(N);
    if (Y) {
      if (((Y.interaction = $), (Y.toolCall = $.toolCall), !Y.presented))
        await this.#Q(Y);
      return !0;
    }
    let _ = J?.send,
      X = X0(J?.key),
      G = X0(J?.actor);
    if (!X || !G || typeof _ !== "function")
      return (
        this.#$.warn?.("[sj-weixin] ignored an approval without a reply route"),
        await this.#K($, Z),
        !0
      );
    let U = n8(Z, { toolCall: $.toolCall });
    if (!U) {
      let L = await this.#K($, Z);
      return (
        await _(
          L
            ? $.withdraw
              ? T(B3)
              : T("无法完整展示这次操作，已安全拒绝此次审批。")
            : T(T1),
        ),
        !0
      );
    }
    let V = {
      approvalId: N,
      sessionId: $.sessionId,
      interaction: $,
      toolCall: $.toolCall,
      key: X,
      actor: G,
      send: _,
      validate: J.validate,
      text: U,
      presented: !1,
      presentationTask: null,
      deliveryCompleted: !1,
      replyTail: null,
      submitting: !1,
      inactive: !1,
      resolving: !1,
      closedOutcome: null,
      resolutionNotified: !1,
      activationTask: null,
      timeoutTimer: null,
      expired: !1,
      expiring: !1,
      expiryAttempts: 0,
      expiryNoticeSent: !1,
    };
    this.#J.set(N, V);
    let Q = this.#N.get(X) ?? { items: [] };
    if (
      (Q.items.push(V),
      this.#N.set(X, Q),
      this.#C(V),
      (V.timeoutTimer = setTimeout(() => {
        this.#Y(V).catch((L) => {
          this.#$.warn?.(
            "[sj-weixin] failed to expire an approval:",
            L?.code ?? L?.name ?? "unknown",
          );
        });
      }, this.#_)),
      V.timeoutTimer.unref?.(),
      Q.items[0] === V)
    )
      await this.#Q(V);
    return !0;
  }
  async handleResolved($) {
    if ($?.kind !== "approval") return !1;
    let J = this.#J.get(X0($.interactionId));
    if (!J) return !0;
    if (((J.resolving = !0), J.activationTask))
      await J.activationTask.catch(() => {
        return;
      });
    if (J.inactive || this.#J.get(J.approvalId) !== J) return !0;
    let Z = J.presentationTask,
      N = J.presented || Z,
      Y = J.send,
      _ = this.#O(J),
      X = J.expiring && $.outcome === "rejected" ? "expired" : $.outcome;
    return (
      await this.#U(_, async () => {
        let G = J.presented;
        if (Z)
          G = await Z.then(
            () => !0,
            () => !1,
          );
        if (N && G) await this.#X(J, X, Y);
      }),
      !0
    );
  }
  async closeRoute($) {
    let J = this.#N.get($);
    if (!J) return;
    let Z = [...J.items];
    for (let N of Z) this.#O(N);
    await Promise.all(
      Z.map(async (N) => {
        try {
          if (N.interaction.withdraw) await N.interaction.withdraw();
          else
            await N.interaction.respond(c2(N, "rejected"), {
              signal: AbortSignal.timeout(5000),
            });
          if (
            ((N.closedOutcome = N.interaction.withdraw
              ? "unavailable"
              : "rejected"),
            N.presented || N.deliveryCompleted)
          )
            await this.#X(N, N.closedOutcome);
        } catch (Y) {
          if (Y?.code === "interaction-not-pending") {
            if (
              ((N.closedOutcome = "resolved"),
              N.presented || N.deliveryCompleted)
            )
              await this.#X(N, "resolved");
          } else
            this.#$.warn?.(
              "[sj-weixin] failed to reject a closing approval:",
              Y?.code ?? Y?.name ?? "unknown",
            );
        }
      }),
    );
  }
  async #Q($) {
    if (
      this.#N.get($.key)?.items[0] !== $ ||
      $.inactive ||
      $.resolving ||
      $.presented
    )
      return;
    if (
      (await $.activationTask?.catch(() => {
        return;
      }),
      this.#N.get($.key)?.items[0] !== $ ||
        $.inactive ||
        $.resolving ||
        $.presented)
    )
      return;
    if ($.presentationTask) return $.presentationTask;
    let J = Promise.resolve().then(async () => {
      if ((await $.validate?.(), $.inactive || $.resolving)) return;
      await $.send($.text);
    });
    $.presentationTask = J;
    try {
      if ((await J, ($.deliveryCompleted = !0), !$.inactive)) $.presented = !0;
      else if ($.closedOutcome) await this.#X($, $.closedOutcome);
    } catch (Z) {
      if (!$.interaction.withdraw) throw Z;
      (($.presentationTask = null),
        await $.interaction.withdraw(),
        await this.handleResolved({
          kind: "approval",
          interactionId: $.approvalId,
          outcome: "unavailable",
        }),
        this.#$.warn?.(
          "[sj-weixin] approval presentation unavailable:",
          Z?.code ?? Z?.name ?? "unknown",
        ));
    } finally {
      if ($.presentationTask === J) $.presentationTask = null;
    }
  }
  #C($) {
    if ($.timeoutTimer !== null) {
      clearTimeout($.timeoutTimer);
      $.timeoutTimer = null;
    }
  }
  async #Y($) {
    if (
      (this.#C($),
      ($.expired = !0),
      $.inactive || $.resolving || $.submitting)
    )
      return;
    if (
      (($.resolving = !0),
      ($.expiring = !0),
      await $.activationTask?.catch(() => {
        return;
      }),
      $.inactive || this.#J.get($.approvalId) !== $)
    )
      return;
    await this.#H($);
  }
  async #H($) {
    if ((this.#C($), $.inactive)) return;
    let J = "expired";
    try {
      await $.interaction.respond(c2($, "rejected"), {
        signal: AbortSignal.timeout(5000),
      });
    } catch (X) {
      if (X?.code !== "interaction-not-pending") {
        if ($.inactive) return;
        if (
          (this.#$.warn?.(
            "[sj-weixin] failed to release an expired approval:",
            X?.code ?? X?.name ?? "unknown",
          ),
          this.#z($),
          !$.expiryNoticeSent && $.presented)
        )
          (($.expiryNoticeSent = !0),
            await $.send(T(z3)).catch(() => {
              return;
            }));
        return;
      }
      J = "resolved";
    }
    if ($.inactive) return;
    let Z = $.presentationTask,
      N = $.presented || Z,
      Y = $.send,
      _ = this.#O($);
    (($.closedOutcome = J),
      await this.#U(_, async () => {
        let X = $.presented;
        if (Z)
          X = await Z.then(
            () => !0,
            () => !1,
          );
        if (N && X) await this.#X($, J, Y);
      }));
  }
  #z($) {
    let J = Math.min(p8 * 2 ** $.expiryAttempts, u8);
    (this.#C($),
      ($.expiryAttempts += 1),
      ($.timeoutTimer = setTimeout(() => {
        this.#H($).catch((Z) => {
          this.#$.warn?.(
            "[sj-weixin] failed to expire an approval:",
            Z?.code ?? Z?.name ?? "unknown",
          );
        });
      }, J)),
      $.timeoutTimer.unref?.());
  }
  async #L($, J) {
    $.submitting = !0;
    try {
      if ($.validate)
        try {
          await $.validate();
        } catch (Y) {
          throw (
            await $.interaction.withdraw?.(),
            Object.assign(
              Error("Approval route is no longer available", { cause: Y }),
              { code: "interaction-not-pending" },
            )
          );
        }
      await $.interaction.respond(c2($, J));
    } catch (Y) {
      if (Y?.code === "interaction-not-pending") {
        let _ = $.send,
          X = this.#O($);
        await this.#U(X, async () => {
          await this.#X($, "resolved", _);
        });
        return;
      }
      if ($.inactive) return;
      if (
        (($.submitting = !1),
        this.#$.error?.(
          "[sj-weixin] failed to submit an approval:",
          Y?.code ?? Y?.name ?? "unknown",
        ),
        $.expired)
      ) {
        await this.#Y($);
        return;
      }
      await $.send(T("审批提交失败，请重新回复「批准」或「拒绝」。")).catch(
        () => {
          return;
        },
      );
      return;
    }
    let Z = $.send,
      N = this.#O($);
    await this.#U(N, async () => {
      await this.#X($, J, Z);
    });
  }
  async #X($, J, Z = $.send) {
    if ($.resolutionNotified) return;
    $.resolutionNotified = !0;
    let N = o8(J);
    if (N)
      await Z(N).catch(() => {
        return;
      });
  }
  async #U($, J) {
    let Z,
      N = new Promise((Y) => {
        Z = Y;
      });
    if ($) $.activationTask = N;
    try {
      await J();
    } finally {
      if ((Z(), $?.activationTask === N)) $.activationTask = null;
    }
    await this.#V($);
  }
  async #V($) {
    if (!$) return;
    try {
      await this.#Q($);
    } catch (J) {
      this.#$.error?.("[sj-weixin] failed to present the next approval:");
      try {
        $.interaction.reconnect?.();
      } catch {}
    }
  }
  #O($) {
    if ($.inactive) return null;
    (($.inactive = !0), this.#C($));
    (this.#G($.key), this.#J.delete($.approvalId));
    let J = this.#N.get($.key);
    if (!J) return null;
    let Z = J.items[0] === $,
      N = J.items.indexOf($);
    if (N !== -1) J.items.splice(N, 1);
    if (J.items.length === 0) return (this.#N.delete($.key), null);
    return Z ? J.items[0] : null;
  }
  #G($) {
    let J = Date.now();
    for (let [Z, N] of this.#Z) if (N <= J) this.#Z.delete(Z);
    (this.#Z.delete($), this.#Z.set($, J + c8));
    while (this.#Z.size > d8) this.#Z.delete(this.#Z.keys().next().value);
  }
  async #K($, J) {
    try {
      if ($.withdraw) return (await $.withdraw(), !0);
      return (
        await $.respond(
          {
            ok: !0,
            value: {
              sessionId: $.sessionId,
              approvalId: J.approvalId,
              outcome: "rejected",
            },
          },
          { signal: AbortSignal.timeout(5000) },
        ),
        !0
      );
    } catch (Z) {
      if (Z?.code === "interaction-not-pending") return !1;
      throw Z;
    }
  }
}
function f1($) {
  return typeof $ === "string" && $.trim() ? $.trim() : null;
}
function K3($) {
  return (
    $ &&
    typeof $.id === "string" &&
    typeof $.question === "string" &&
    ($.header === void 0 || typeof $.header === "string") &&
    ($.detail === void 0 || typeof $.detail === "string") &&
    ($.multiSelect === void 0 || typeof $.multiSelect === "boolean") &&
    ($.options === void 0 ||
      (Array.isArray($.options) &&
        $.options.every(
          (J) =>
            J &&
            typeof J.label === "string" &&
            (J.description === void 0 || typeof J.description === "string"),
        )))
  );
}
function F3($, J, Z) {
  let N = [],
    Y = Z > 1 ? `（${J + 1}/${Z}）` : "";
  if (
    (N.push(T("DeepSeek Harness 需要你补充信息{progress}：", { progress: Y })),
    f1($.header))
  )
    N.push("", $.header.trim());
  if ((N.push("", f1($.question) ?? T("请输入你的回答。")), f1($.detail)))
    N.push("", $.detail.trim());
  let _ = Array.isArray($.options) ? $.options : [];
  if (_.length > 0)
    (N.push(""),
      _.forEach((X, G) => {
        let U = typeof X?.label === "string" ? X.label : "",
          V = f1(X?.description);
        N.push(`${G + 1}. ${U}${V ? ` — ${V}` : ""}`);
      }),
      N.push(
        "",
        $.multiSelect === !0
          ? T("请回复选项序号或文字；多选用逗号分隔，也可补充其他内容。")
          : T("请回复一个选项序号或文字，也可直接输入其他答案。"),
      ));
  else N.push("", T("请直接回复你的答案。"));
  return N.join(`
`);
}
function D3($, J) {
  let Z = $.trim();
  if (!Z) return null;
  if (/^\d+$/.test(Z)) {
    let Y = J[Number(Z) - 1];
    return typeof Y?.label === "string" ? Y.label : null;
  }
  let N = J.find((Y) => Y?.label === Z);
  return typeof N?.label === "string" ? N.label : null;
}
function E3($, J) {
  let Z = Array.isArray($.options) ? $.options : [];
  if (Z.length === 0) return { id: $.id, selected: [], custom: J };
  let N = D3(J, Z);
  if ($.multiSelect !== !0)
    return N
      ? { id: $.id, selected: [N] }
      : { id: $.id, selected: [], custom: J };
  if (N) return { id: $.id, selected: [N] };
  let Y = [],
    _ = [];
  for (let X of J.split(/[,，、;；\n]+/)) {
    let G = X.trim();
    if (!G) continue;
    let U = D3(G, Z);
    if (U) {
      if (!Y.includes(U)) Y.push(U);
    } else _.push(G);
  }
  return {
    id: $.id,
    selected: Y,
    ...(_.length > 0 ? { custom: _.join("、") } : {}),
  };
}

export { E3, F3, K3, c2, i2 };
