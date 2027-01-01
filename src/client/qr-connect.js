/**
 * WeChat/QQ QR scan flow, pairing code, readiness hints & manual credentials
 */
import * as React from "react";
import { A, O, isImeComposing, me, re } from "./ui-primitives.js";

const e = React.createElement;

var cr = 60;
function ur() {
  let r = new Map(),
    a = (s, i) =>
      s &&
      s.attemptId === i.attemptId &&
      s.qr === i.qrDataUrl &&
      s.expiresAt === i.expiresAt;
  return {
    seconds: (s, i, o = Date.now()) => {
      if (!i?.qrDataUrl) return null;
      let t = r.get(s),
        l = a(t, i),
        f = l
          ? t
          : {
              attemptId: i.attemptId,
              qr: i.qrDataUrl,
              expiresAt: i.expiresAt,
              startedAt: o,
            };
      if (!l) r.set(s, f);
      if (Number.isFinite(f.expiresAt) && f.expiresAt > 0) {
        return Math.max(0, Math.ceil((f.expiresAt - o) / 1000));
      }
      return Math.max(
        0,
        Math.min(60, Math.ceil(60 - (o - f.startedAt) / 1000)),
      );
    },
    claimRefresh(s, i) {
      let o = r.get(s);
      if (!a(o, i) || o.refreshed) return !1;
      return ((o.refreshed = !0), !0);
    },
  };
}
function fr(r) {
  return `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`;
}
function De(r) {
  if (r === "saving") return 2;
  if (r === "scanned" || r === "needs_verification") return 1;
  return 0;
}
function gr(r, a) {
  if (
    !r.notifications?.enabled ||
    !r.notifications.bound ||
    r.state !== "connected"
  )
    return "";
  if (a === null) return "业务通知状态待确认";
  if (a?.enabled === !1)
    return a.scopeBound
      ? "外部业务通知暂不可用"
      : a.configured
        ? "外部业务授权已暂停"
        : "";
  if (canActivateWeixin(r))
    return "等待首次私聊激活本人微信会话";
  return "";
}
export function needsWeixinAuth(bot) {
  return bot.channel === "weixin" &&
    ["credential-unavailable", "weixin-stale-token"].includes(bot.error);
}
export function canActivateWeixin(bot) {
  return bot.channel === "weixin" && bot.enabled !== false &&
    bot.state === "connected" && !bot.error && bot.ownerBound &&
    bot.business?.ownerConversationReady === false;
}
function xr(r, a) {
  if (needsWeixinAuth(r))
    return { text: "微信授权不可用，请返回账号卡重新扫码接入。" };
  if (!r.enabled)
    return {
      text: "机器人已暂停，请先启用连接。",
      action: "settings",
      label: "打开设置",
    };
  if (a.connection !== "connected")
    return {
      text: "账号尚未连接，可尝试重新连接。",
      action: "reconnect",
      label: "重新连接",
    };
  if (!r.ownerBound)
    return {
      text: "本人身份尚未确认，请检查账号绑定。",
      action: "settings",
      label: "打开设置",
    };
  if (a.harness !== "ready")
    return { text: "DSH 会话接口暂不可用，请稍后重新检查。" };
  if (r.needsAdoption)
    return {
      text: "工作区已变更，请选择当前工作区的会话。",
      action: "sessions",
      label: "选择会话",
    };
  if (r.notifications && !r.notifications.bound)
    return {
      text: "通知绑定已变化，请确认当前账号和工作区。",
      action: "notifications",
      label: "通知设置",
    };
  if (r.notifications && !r.notifications.enabled) return null;
  if (a.business === "unavailable")
    return { text: "外部业务通知服务异常，请检查本机权限与连接状态。" };
  if (r.channel === "weixin" && !r.error && a.ownerConversationReady === !1)
    return {
      text: "请用手机微信给机器人发送任意消息，激活本人微信会话后即可推送主动通知。",
    };
  return null;
}
var jr = ur(),
  aa = new Set(["expired", "qq-scan-expired", "weixin-qr-expired"]);
function na({ busy: r, submit: a }) {
  let [n, s] = React.useState(""),
    i = /^\d{4,8}$/u.test(n);
  return e(
    "div",
    { className: "sjr-edit-row" },
    e("input", {
      className: "sjr-input",
      value: n,
      onChange: (o) => s(o.target.value),
      onKeyDown: (o) => {
        if (!isImeComposing(o) && o.key === "Enter" && i && !r) a(n);
      },
      placeholder: "4–8 位配对码",
      inputMode: "numeric",
      "aria-label": "微信配对码",
    }),
    e(O, { disabled: r || !i, onClick: () => a(n) }, "提交配对码"),
  );
}
function mr({ channel: r, scan: a, busy: n, action: s }) {
  let [, i] = React.useReducer((c) => c + 1, 0),
    o = ["waiting", "scanned", "needs_verification"].includes(a?.state),
    t = o ? jr.seconds(r, a) : null,
    l = t !== null && t > 0;
  if (
    (React.useEffect(() => {
      if (!o) return;
      let c = l ? setInterval(i, 1000) : null,
        d = () => {
          if (!document.hidden) i();
        };
      return (
        document.addEventListener("visibilitychange", d),
        () => {
          (clearInterval(c),
            document.removeEventListener("visibilitychange", d));
        }
      );
    }, [o, l]),
    React.useEffect(() => {
      if (
        t === 0 &&
        a?.state === "waiting" &&
        !n &&
        !document.hidden &&
        jr.claimRefresh(r, a)
      )
        Promise.resolve(
          s(`${r}.scan.start`, { automatic: !0, attemptId: a.attemptId,botId:a.targetBotId }),
        ).catch(() => {});
    }, [t, a, n, r, s]),
    !a || ["idle", "succeeded", "cancelled"].includes(a.state))
  )
    return null;
  let f = `${r === "weixin" ? "微信" : "QQ"}扫码接入`,
    u = a.state === "failed" && aa.has(a.error),
    m = a.state === "saving",
    w = a.state === "failed",
    v = n && t === 0 && a.state === "waiting",
    j = m
      ? "正在连接账号…"
      : u
        ? "二维码已过期"
        : w
          ? "接入未完成"
          : a.state === "scanned"
            ? "已扫码，请在手机上确认"
            : a.state === "needs_verification"
              ? "输入手机上的配对码"
              : v
                ? "正在刷新二维码…"
                : a.qrDataUrl
                  ? "打开手机扫一扫"
                  : "正在生成二维码…";
  return e(
    "section",
    {
      className: "sjr-scan",
      "data-channel": r,
      "data-state": a.state,
      "aria-label": f,
    },
    e(
      "div",
      { className: "sjr-qr-frame" },
      a.qrDataUrl && !w && !m && !v
        ? e("img", {
            className: "sjr-qr",
            src: a.qrDataUrl,
            alt: `${f}的二维码`,
          })
        : e(
            "div",
            { className: "sjr-qr-placeholder", "aria-hidden": !0 },
            e(re, { name: m ? "check" : "scan", size: 36 }),
            e(
              "span",
              null,
              u ? "已过期" : w ? "请重试" : m ? "已确认" : "准备中",
            ),
          ),
    ),
    e(
      "div",
      { className: "sjr-scan-copy" },
      e("h3", null, f),
      e("p", { className: "sjr-scan-status", role: "status" }, j),
      !w
        ? e(
            "ol",
            { className: "sjr-scan-steps", "aria-label": "接入进度" },
            ["扫码", "手机确认", "连接账号"].map((c, d) =>
              e(
                "li",
                {
                  key: c,
                  "aria-current": d === De(a.state) ? "step" : void 0,
                  "data-complete": d < De(a.state),
                },
                e(
                  "span",
                  { "aria-hidden": !0 },
                  d < De(a.state) ? e(re, { name: "check", size: 11 }) : d + 1,
                ),
                c,
              ),
            ),
          )
        : null,
      t !== null
        ? e(
            "div",
            { className: "sjr-countdown", "data-ending": t <= 10 },
            e(
              "div",
              { className: "sjr-countdown-top" },
              e(
                "strong",
                {
                  role: "timer",
                  "aria-live": "off",
                  "aria-label": "扫码倒计时",
                },
                fr(t),
              ),
              e(
                "span",
                null,
                a.state !== "waiting"
                  ? "等待手机确认"
                  : t === 0
                    ? v
                      ? "正在换码"
                      : "可重新刷新"
                    : "后自动换码",
              ),
            ),
            e("progress", {
              max: cr,
              value: t,
              "aria-label": "扫码倒计时进度",
            }),
          )
        : null,
      w && !u
        ? e(
            "p",
            { className: "sjr-scan-error", role: "alert" },
            me(a.error) || "请重新生成二维码。",
          )
        : null,
      a.state === "needs_verification"
        ? e(na, {
            busy: n,
            submit: (c) => s("weixin.scan.verify", { code: c }),
          })
        : null,
      e(
        "div",
        { className: "sjr-actions" },
        !m
          ? e(
              O,
              {
                kind: w ? "primary" : "",
                disabled: n,
                onClick: () => s(`${r}.scan.start`, a.targetBotId ? {botId:a.targetBotId} : {}),
              },
              w ? "重新生成" : "刷新二维码",
            )
          : null,
        e(
          A,
          { disabled: n || m, onClick: () => s(`${r}.scan.cancel`, {}) },
          "取消",
        ),
      ),
    ),
  );
}
function vr({ action: r, busy: a, onClose: n }) {
  let [s, i] = React.useState(""),
    [o, t] = React.useState(""),
    [l, f] = React.useState(""),
    [u, m] = React.useState(!1);
  return e(
    "form",
    {
      className: "sjr-manual-credentials",
      onSubmit: async (v) => {
        v.preventDefault();
        let j = await r("qq.bind", {
          appId: s.trim(),
          appSecret: o,
          userOpenid: l.trim(),
          confirmOwner: u,
        });
        if ((t(""), j?.botIds?.length)) n();
      },
      onKeyDown: (v) => {
        if (v.key === "Escape" && !a) n();
      },
      "aria-label": "手动接入 QQ 机器人",
    },
    e("strong", null, "手动接入 QQ 机器人"),
    e(
      "label",
      null,
      e("span", { className: "sjr-label" }, "AppID"),
      e("input", {
        className: "sjr-input",
        value: s,
        onChange: (v) => i(v.target.value),
        inputMode: "numeric",
        autoComplete: "off",
        "aria-label": "QQ AppID",
      }),
    ),
    e(
      "label",
      null,
      e("span", { className: "sjr-label" }, "AppSecret"),
      e("input", {
        className: "sjr-input",
        type: "password",
        value: o,
        onChange: (v) => t(v.target.value),
        autoComplete: "new-password",
        "aria-label": "QQ AppSecret",
      }),
    ),
    e(
      "label",
      null,
      e("span", { className: "sjr-label" }, "本人 OpenID"),
      e("input", {
        className: "sjr-input",
        value: l,
        onChange: (v) => f(v.target.value),
        autoComplete: "off",
        "aria-label": "本人 OpenID",
      }),
    ),
    e(
      "label",
      { className: "sjr-muted" },
      e("input", {
        type: "checkbox",
        checked: u,
        onChange: (v) => m(v.target.checked),
      }),
      " 我确认这是本人的 OpenID",
    ),
    e(
      "div",
      { className: "sjr-actions" },
      e(
        "button",
        {
          type: "submit",
          className: "sjr-button primary",
          disabled: a || !u || !s.trim() || !o.trim() || !l.trim(),
        },
        "保存并连接",
      ),
      e(O, { disabled: a, onClick: n }, "取消"),
    ),
  );
}

export { De, aa, cr, fr, gr, jr, mr, na, ur, vr, xr };
