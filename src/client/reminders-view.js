/**
 * Scheduled reminders composer & delivery log view (Ir)
 */
import * as React from "react";
import {
  ConfirmBar,
  O,
  W,
  ge,
  isImeComposing,
  prefersReducedMotionNow,
  re,
} from "./ui-primitives.js";

const e = React.createElement;
function Pe(r) {
  if (typeof r !== "string") return null;
  let a =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/u.exec(
      r,
    );
  if (!a) return null;
  let [, n, s, i, o, t, l = "0", f = "", u] = a,
    [m, w, v, j, c, d] = [n, s, i, o, t, l].map(Number),
    b = Number(f.padEnd(3, "0"));
  if (m < 1000 || w < 1 || w > 12 || j > 23 || c > 59 || d > 59) return null;
  let N = new Date(Date.UTC(m, w - 1, v, j, c, d, b));
  if (
    N.getUTCFullYear() !== m ||
    N.getUTCMonth() !== w - 1 ||
    N.getUTCDate() !== v
  )
    return null;
  let y = 0;
  if (u !== "Z") {
    let C = Number(u.slice(1, 3)),
      p = Number(u.slice(4, 6));
    if (C > 14 || p > 59 || (C === 14 && p !== 0)) return null;
    y = (C * 60 + p) * (u[0] === "+" ? 1 : -1);
  }
  return N.getTime() - y * 60000;
}
function Rr(r, a = ["weixin", "qq"]) {
  if (!Array.isArray(r) || !Array.isArray(a)) return [];
  return a.flatMap((n) => {
    let s = r.filter(
        (o) =>
          o?.owner === !0 && o.channel === n && typeof o.botId === "string",
      ),
      i =
        s.find((o) => o.enabled && o.ready) ?? s.find((o) => o.enabled) ?? s[0];
    return i ? [i] : [];
  });
}

var ce = (r) => `${r.channel}:${r.botId}`,
  ga = {
    ACTIVE: "等待提醒",
    FIRING: "等待投递",
    COMPLETED: "已完成",
    CANCELLED: "已取消",
    PAUSED: "已暂停",
  },
  $r = {
    SENT: "平台已接收",
    UNKNOWN: "结果待核对",
    PARTIAL: "部分已接收",
    NOT_READY: "未送达",
    SKIPPED: "已跳过",
    PENDING: "等待中",
    REJECTED: "未送达",
  },
  qr = {
    "recipient-changed": "接收账号已变化",
    "notification-disabled": "通道开关已关闭",
    "reminder-expired": "已超过补发时限",
    "delivery-result-unknown": "结果待核对",
    "quiet-hours": "免打扰时段",
    "channel-not-ready": "等待连接",
    "cancelled-before-dispatch": "等待恢复",
    "automatic-policy-hourly-limit": "发送频率限制，稍后重试",
  },
  xa = { once: "一次", daily: "每天", weekly: "每周", workdays: "工作日" },
  Sr = (r) =>
    Number.isFinite(r) && Number.isFinite(new Date(r).valueOf())
      ? new Intl.DateTimeFormat("zh-CN", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(new Date(r))
      : "时间未知";
function localTzLabel() {
  let off = -new Date().getTimezoneOffset(),
    sign = off >= 0 ? "+" : "-",
    abs = Math.abs(off),
    hh = String(Math.floor(abs / 60)).padStart(2, "0"),
    mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}
function parseLocalDateTime(r) {
  if (typeof r !== "string") return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/u.exec(
    r.trim(),
  );
  if (!m) return Pe(r);
  let [y, mo, d, h, mi] = m.slice(1, 6).map(Number),
    s = m[6] === void 0 ? 0 : Number(m[6]);
  if (y < 1000 || mo < 1 || mo > 12 || h > 23 || mi > 59 || s > 59) return null;
  let dt = new Date(y, mo - 1, d, h, mi, s, 0);
  return dt.getFullYear() === y &&
    dt.getMonth() === mo - 1 &&
    dt.getDate() === d
    ? dt.getTime()
    : null;
}
function ja(r, a = Date.now()) {
  if (!Number.isFinite(r)) return "";
  let n = r - a;
  if (n <= 60000) return "即将触发";
  let totalMin = Math.round(n / 60000);
  if (totalMin < 60) return `${totalMin} 分钟后`;
  if (totalMin < 1440) {
    let s = Math.floor(totalMin / 60),
      i = totalMin % 60;
    return i ? `${s} 小时 ${i} 分后` : `${s} 小时后`;
  }
  return `${Math.round(totalMin / 1440)} 天后`;
}
var Ae = "shuangjin-weixin:reminder-create:v1";
function ye(r) {
  let a = new Date(r),
    n = (s) => String(s).padStart(2, "0"),
    base = `${a.getFullYear()}-${n(a.getMonth() + 1)}-${n(a.getDate())}T${n(a.getHours())}:${n(a.getMinutes())}`;
  return a.getSeconds() ? `${base}:${n(a.getSeconds())}` : base;
}
function Ge(r, a = Date.now()) {
  if (r === "+15m") return ye(a + 900000);
  if (r === "+30m") return ye(a + 1800000);
  if (r === "+1h") return ye(a + 3600000);
  let n = new Date(a);
  if (r === "evening") {
    let o = n.getHours() >= 18 ? 21 : 18;
    if (n.getHours() >= 21) n.setDate(n.getDate() + 1);
    return (n.setHours(o, 0, 0, 0), ye(n.getTime()));
  }
  if ((n.setHours(9, 0, 0, 0), r === "tomorrow9"))
    return (n.setDate(n.getDate() + 1), ye(n.getTime()));
  let s = n.getDay(),
    i = (8 - s) % 7 || 7;
  return (n.setDate(n.getDate() + i), ye(n.getTime()));
}
async function Er(r) {
  let a = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(r));
  return [...new Uint8Array(a)]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
function Cr({ routes: r }) {
  return e(
    "div",
    { className: "sjr-reminder-results" },
    r.map((a, n) =>
      e(
        "span",
        {
          className: "sjr-reminder-result",
          key: `${a.channel}:${a.label}:${n}`,
          "data-result": a.status,
        },
        ["weixin", "qq"].includes(a.channel)
          ? e(re, {
              name: a.channel,
              size: 13,
              className: `sjr-reminder-logo ${a.channel}`,
            })
          : null,
        e(
          "span",
          null,
          `${a.label} · ${$r[a.status] ?? "状态未知"}${qr[a.reason] ? `（${qr[a.reason]}）` : ""}`,
        ),
      ),
    ),
  );
}
function Ir({ action: r, rpc: a, busy: n }) {
  let [cf, setCf] = React.useState(null);
  let [loadErr, setLoadErr] = React.useState("");
  let [loading, setLoading] = React.useState(!1);
  let [s, i] = React.useState(null),
    [o, t] = React.useState(""),
    [l, f] = React.useState(""),
    [u, m] = React.useState("once"),
    [w, v] = React.useState(null),
    [j, c] = React.useState(""),
    [d, b] = React.useState("all"),
    [N, y] = React.useState(null),
    [editNeedsRebind, setEditNeedsRebind] = React.useState(!1),
    [rebindExplicit, setRebindExplicit] = React.useState(!1),
    C = React.useRef(null),
    p = React.useRef(!1),
    z = React.useRef(!1),
    R = React.useRef(0),
    q = React.useRef(!1),
    M = React.useRef(null),
    $ = React.useRef(null),
    focusTimer = React.useRef(null),
    editingIdRef = React.useRef(N),
    editSnapshotRef = React.useRef(null),
    selectionRef = React.useRef(w),
    selectionVersionsRef = React.useRef(new Map());
  editingIdRef.current = N;
  selectionRef.current = w;
  let E = React.useCallback((g) => {
      if (!q.current || !g) return;
      let x = g.choices ?? [];
      let byKey = new Map(x.map((item) => [ce(item), item]));
      let snap = editingIdRef.current ? editSnapshotRef.current : null;
      let droppedChanged = !1;
      let prevSel = selectionRef.current;
      let nextSel;
      if (prevSel === null) {
        const defaults = x.length ? Rr(x) : null;
        selectionVersionsRef.current = new Map(
          (defaults ?? []).map((item) => [ce(item), item.bindingVersion]),
        );
        nextSel = defaults ? defaults.map(ce) : null;
      } else {
        nextSel = prevSel.filter((H) => {
          const live = byKey.get(H);
          if (!live) {
            if (selectionVersionsRef.current.has(H) || snap?.has(H)) {
              selectionVersionsRef.current.delete(H);
              droppedChanged = !0;
            }
            return !1;
          }
          const expectedVer = selectionVersionsRef.current.has(H)
            ? selectionVersionsRef.current.get(H)
            : snap?.get(H);
          if (expectedVer !== void 0 && live.bindingVersion !== expectedVer) {
            selectionVersionsRef.current.delete(H);
            droppedChanged = !0;
            return !1;
          }
          if (live.bindingVersion !== void 0 && !selectionVersionsRef.current.has(H)) {
            selectionVersionsRef.current.set(H, live.bindingVersion);
          }
          return !0;
        });
      }
      selectionRef.current = nextSel;
      (setLoadErr(""), i(g), v(nextSel));
      if (droppedChanged) {
        if (editingIdRef.current) {
          setEditNeedsRebind(!0);
          setRebindExplicit(!1);
          c("原接收账号已变化，请重新选择接收通道后再保存修改。");
        } else {
          c("接收账号身份已变化，已取消旧勾选，请核对后重新选择。");
        }
      }
    }, []),
    U = React.useCallback(async () => {
      if (p.current) return;
      ((p.current = !0), R.current++);
      if (q.current) (setLoadErr(""), setLoading(!0));
      try {
        const res = await r("reminder.list", {});
        if (res) E(res);
        else if (q.current) setLoadErr("读取定时提醒失败，请重试。");
      } catch {
        if (q.current) setLoadErr("读取定时提醒失败，请重试。");
      } finally {
        p.current = !1;
        if (q.current) setLoading(!1);
      }
    }, [r, E]),
    Q = React.useCallback(async () => {
      if (
        !q.current ||
        p.current ||
        z.current ||
        document.visibilityState === "hidden" ||
        typeof a !== "function"
      )
        return;
      z.current = !0;
      let g = ++R.current;
      try {
        let I = await ge((x) => a("reminder.list", {}, x), { timeoutMs: 8000 });
        if (g === R.current && !p.current) E(I);
      } catch {
      } finally {
        z.current = !1;
      }
    }, [a, E]);
  React.useEffect(() => {
    ((q.current = !0), U());
    let g = setInterval(() => void Q(), 30000);
    return () => {
      ((q.current = !1),
        R.current++,
        clearInterval(g),
        clearTimeout(focusTimer.current));
    };
  }, [U, Q]);
  let T = w ?? [],
    D = async () => {
      if (p.current) return;
      let g = parseLocalDateTime(l);
      if (!o.trim() || !g || g < Date.now() + 5000 || !T.length) {
        c("请填写提醒内容、未来时间并选择本人通道。");
        return;
      }
      ((p.current = !0), R.current++);
      try {
        let I = (s?.choices ?? [])
          .filter((F) => T.includes(ce(F)))
          .map(({ channel: F, botId: ke, bindingVersion: bv }) => {
            const key = `${F}:${ke}`;
            const selectedVer = selectionVersionsRef.current.has(key)
              ? selectionVersionsRef.current.get(key)
              : bv;
            return {
              channel: F,
              botId: ke,
              ...(typeof selectedVer === "string" ? { bindingVersion: selectedVer } : {}),
            };
          });
        if (N) {
          const snap = editSnapshotRef.current;
          const matchesOriginal =
            Boolean(snap) &&
            I.length === snap.size &&
            I.every((it) => {
              const origVer = snap.get(ce(it));
              return snap.has(ce(it)) && (origVer === void 0 || it.bindingVersion === origVer);
            });
          const preserveBinding = !editNeedsRebind && (!rebindExplicit || matchesOriginal);
          let F = await r("reminder.update", {
            id: N,
            text: o,
            dueAt: g,
            repeat: u,
            recipients: I,
            confirm: !0,
            preserveBinding,
            allowRebind: editNeedsRebind,
          });
          if (F?.updated) {
            (E(F),
              t(""),
              f(""),
              y(null),
              (editSnapshotRef.current = null),
              setEditNeedsRebind(!1),
              setRebindExplicit(!1),
              c("提醒已更新。"));
          } else {
            let latest = await r("reminder.list", {});
            if (latest) {
              E(latest);
              let cur = latest.items?.find((it) => it.id === N);
              if (cur?.needsRebind) {
                (selectionRef.current = [],
                  selectionVersionsRef.current.clear(),
                  setEditNeedsRebind(!0),
                  setRebindExplicit(!1),
                  v([]),
                  c("原接收账号已变化，请重新选择接收通道后再保存修改。"));
                return;
              }
              if (!cur || !["ACTIVE", "PAUSED"].includes(cur.status)) {
                c("原提醒已变更或结束，当前内容已保留，可取消编辑后重新创建。");
                return;
              }
            }
            c("修改未完成，请核对提醒列表与接收账号后重试。");
          }
          return;
        }
        let x = JSON.stringify([o.trim(), g, u, I.map(ce).sort()]),
          h = null;
        try {
          h = await Er(x);
        } catch {}
        let H = C.current;
        if (!H && h)
          try {
            H = JSON.parse(localStorage.getItem(Ae) || "null");
          } catch {}
        if (!H || (h ? H.fingerprint !== h : H.signature !== x)) {
          if (
            ((H = {
              requestId: crypto.randomUUID(),
              fingerprint: h,
              signature: x,
            }),
            h)
          )
            try {
              localStorage.setItem(
                Ae,
                JSON.stringify({ requestId: H.requestId, fingerprint: h }),
              );
            } catch {}
        }
        C.current = H;
        let G = () => {
            C.current = null;
            try {
              if (
                JSON.parse(localStorage.getItem(Ae) || "null")?.requestId ===
                H.requestId
              )
                localStorage.removeItem(Ae);
            } catch {}
          },
          le = await r("reminder.create", {
            text: o,
            dueAt: g,
            repeat: u,
            recipients: I,
            confirm: !0,
            requestId: H.requestId,
          });
        if (le?.retired) {
          (E(le),
            c("这次请求对应的提醒已结束；如需再次提醒，请重新创建。"),
            G());
          return;
        }
        if (le) {
          (E(le),
            t(""),
            f(""),
            c(le.reused ? "相同提醒已存在，不会重复创建。" : "提醒已创建。"),
            G());
          return;
        }
        let ue = await r("reminder.list", {});
        E(ue);
        let je = null;
        try {
          je = `r_${(await Er(H.requestId)).slice(0, 32)}`;
        } catch {}
        if (je && ue?.items?.some((F) => F.id === je))
          (t(""), f(""), c("提醒已创建，不会重复提交。"), G());
        else c("创建结果待核对，请先刷新提醒列表；相同内容重试不会重复创建。");
      } finally {
        p.current = !1;
      }
    },
    _ = async (g) => {
      if (p.current) return;
      ((p.current = !0), R.current++);
      try {
        let I = await r("reminder.cancel", { id: g, confirm: !0 });
        if (I)
          (E(I),
            c(
              I.cancelled
                ? "已取消后续投递，已发出的消息无法撤回。"
                : "提醒已结束，请查看记录。",
            ));
        else c("取消结果待核对，请刷新提醒列表。");
      } finally {
        p.current = !1;
      }
    },
    ne = async (g) => {
      if (p.current) return;
      ((p.current = !0), R.current++);
      try {
        let I = await r("reminder.pause", { id: g, confirm: !0 });
        if (I)
          (E(I),
            c(
              I.paused
                ? "提醒已暂停，可随时恢复。"
                : "提醒已结束，请查看记录。",
            ));
        else c("操作结果待核对，请刷新提醒列表。");
      } finally {
        p.current = !1;
      }
    },
    ae = async (g) => {
      if (p.current) return;
      ((p.current = !0), R.current++);
      try {
        let I = await r("reminder.resume", { id: g, confirm: !0 });
        if (I)
          (E(I), c(I.resumed ? "提醒已恢复。" : "提醒无法恢复，请重新创建。"));
        else c("恢复结果待核对，请刷新提醒列表。");
      } finally {
        p.current = !1;
      }
    },
    te = () => {
      if (p.current) return;
      setCf({
        text: "清理已完成和已取消的提醒记录？待发送和结果待核对的提醒会保留。",
        confirmLabel: "确定清理",
        danger: !0,
        onConfirm: async () => {
          if (p.current) return;
          ((p.current = !0), R.current++);
          try {
            let g = await r("reminder.clearHistory", { confirm: !0 });
            if (g) (E(g), c(`已清理 ${g.removed} 条提醒记录。`));
            else c("清理结果待核对，请刷新提醒列表。");
          } finally {
            p.current = !1;
          }
        },
      });
    },
    matchRecipients = (g) => {
      let x = s?.choices ?? [],
        raw = Array.isArray(g?.recipients) ? g.recipients : [];
      if (!raw.length) return { matched: [], missing: 0, versionMismatch: !1 };
      let matched = [],
        missing = 0,
        versionMismatch = !1;
      for (const G of raw) {
        const H = x.find(
          (item) =>
            G.channel === item.channel &&
            (G.botId ? G.botId === item.botId : G.label === item.label),
        );
        if (!H) {
          missing += 1;
          continue;
        }
        if (
          typeof G.bindingVersion === "string" &&
          typeof H.bindingVersion === "string" &&
          G.bindingVersion !== H.bindingVersion
        ) {
          missing += 1;
          versionMismatch = !0;
          continue;
        }
        const key = ce(H);
        if (!matched.includes(key)) matched.push(key);
      }
      return { matched, missing, versionMismatch };
    },
    scrollBehavior = () => (prefersReducedMotionNow() ? "auto" : "smooth"),
    xe = (g) => {
      (y(null),
        (editSnapshotRef.current = null),
        setEditNeedsRebind(!1),
        setRebindExplicit(!1),
        t(g.text ?? ""),
        m(g.repeat ?? "once"));
      let I = l ? parseLocalDateTime(l) : null;
      if (!I || I < Date.now() + 60000) f(Ge("+1h"));
      let { matched, missing } = matchRecipients(g);
      let nextVers = new Map();
      for (const ch of s?.choices ?? []) {
        const key = ce(ch);
        if (matched.includes(key)) nextVers.set(key, ch.bindingVersion);
      }
      selectionVersionsRef.current = nextVers;
      selectionRef.current = matched;
      v(matched);
      let msg =
        missing > 0 || !matched.length
          ? matched.length
            ? `已填入提醒内容，原接收账号有 ${missing} 个已失效，请核对接收通道后创建。`
            : "已填入提醒内容，原接收账号已失效，请重新选择本人通道。"
          : "已填入提醒内容与周期，请确认时间后点击创建提醒。";
      (c(msg),
        M.current?.scrollIntoView?.({ behavior: scrollBehavior(), block: "nearest" }),
        clearTimeout(focusTimer.current),
        (focusTimer.current = setTimeout(() => $.current?.focus?.(), 60)));
    },
    B = (g) => {
      let { matched, missing, versionMismatch } = matchRecipients(g);
      const needsRebind = Boolean(g.needsRebind) || versionMismatch;
      (y(g.id),
        setEditNeedsRebind(needsRebind),
        setRebindExplicit(!1),
        t(g.text ?? ""),
        m(g.repeat ?? "once"));
      let I = g.currentAt ?? g.dueAt;
      let nearOrPast = Boolean(I && I <= Date.now() + 60000);
      f(I ? ye(I) : Ge("+1h"));
      let byKey = new Map((s?.choices ?? []).map((ch) => [ce(ch), ch]));
      let snap = new Map();
      for (const rec of Array.isArray(g?.recipients) ? g.recipients : []) {
        if (!rec?.botId) continue;
        const key = ce(rec);
        snap.set(key, rec.bindingVersion ?? byKey.get(key)?.bindingVersion);
      }
      editSnapshotRef.current = snap;
      let nextVers = new Map();
      if (!needsRebind) {
        for (const key of matched) {
          nextVers.set(key, snap.get(key) ?? byKey.get(key)?.bindingVersion);
        }
      }
      selectionVersionsRef.current = nextVers;
      const nextEditSel = needsRebind ? [] : matched;
      selectionRef.current = nextEditSel;
      v(nextEditSel);
      let msg =
        needsRebind || !matched.length
          ? "原接收账号已变化或失效，请重新选择接收通道后再保存修改。"
          : missing > 0
            ? `正在编辑提醒，原接收账号有 ${missing} 个已失效，请核对后再保存修改。`
            : nearOrPast
              ? "原提醒时间已过期或临近触发，已保留原时间，请调整后再保存。"
              : "正在编辑提醒，调整时间或内容后点击“保存修改”即可替换原提醒。";
      (c(msg),
        M.current?.scrollIntoView?.({ behavior: scrollBehavior(), block: "nearest" }),
        clearTimeout(focusTimer.current),
        (focusTimer.current = setTimeout(() => $.current?.focus?.(), 60)));
    };
  return e(
    "section",
    { className: "sjr-reminders" },
    s?.invalidCount
      ? e(
          W,
          { kind: "error" },
          "部分提醒记录无法读取，已暂停处理，请检查备份。",
        )
      : null,
    s?.error
      ? e(
          W,
          { kind: "error" },
          "提醒处理暂时异常，系统会重试；结果不明的消息不会自动重发。",
        )
      : null,
    j ? e(W, { kind: "notice" }, j) : null,
    e(
      "div",
      { className: "sjr-reminder-composer", ref: M },
      e(
        "div",
        { className: "sjr-reminder-heading" },
        e("strong", null, N ? "编辑提醒" : "新建提醒"),
      ),
      e(
        "div",
        { className: "sjr-reminder-form" },
        e(
          "label",
          { className: "sjr-label" },
          "提醒内容",
          e("textarea", {
            ref: $,
            className: "sjr-input",
            value: o,
            maxLength: 500,
            rows: 2,
            disabled: n,
            onChange: (g) => t(g.target.value),
            onKeyDown: (g) => {
              if (!isImeComposing(g) && (g.ctrlKey || g.metaKey) && g.key === "Enter")
                (g.preventDefault(), D());
            },
            "aria-label": "提醒内容",
            placeholder: "输入要提醒的内容（Ctrl+Enter 快速提交）",
          }),
        ),
        e(
          "div",
          { className: "sjr-reminder-grid" },
          e(
            "label",
            { className: "sjr-label" },
            `时间（${localTzLabel()}）`,
            e("input", {
              className: "sjr-input",
              type: "datetime-local",
              step: l.length > 16 ? 1 : void 0,
              lang: "zh-CN",
              value: l,
              disabled: n,
              onChange: (g) => f(g.target.value),
              "aria-label": "提醒时间",
            }),
          ),
          e(
            "label",
            { className: "sjr-label" },
            "重复",
            e(
              "select",
              {
                value: u,
                disabled: n,
                onChange: (g) => m(g.target.value),
                "aria-label": "重复方式",
              },
              e("option", { value: "once" }, "一次"),
              e("option", { value: "daily" }, "每天"),
              e("option", { value: "workdays" }, "工作日（北京时间周一至周五）"),
              e("option", { value: "weekly" }, "每周"),
            ),
          ),
        ),
        e(
          "div",
          { className: "sjr-reminder-presets", "aria-label": "快捷时间" },
          [
            ["+30m", "+30分钟"],
            ["+1h", "+1小时"],
            ["tomorrow9", "明天 09:00"],
            ["monday9", "下周一 09:00"],
          ].map(([g, I]) => {
            let x = Ge(g);
            return e(
              "button",
              {
                type: "button",
                key: g,
                className: "sjr-preset-chip",
                "data-active": l === x || void 0,
                disabled: n,
                onClick: () => f(x),
              },
              I,
            );
          }),
        ),
        e(
          "fieldset",
          { className: "sjr-reminder-recipients" },
          e("legend", null, "发送给本人"),
          s?.choices?.length
            ? s.choices.map((g) =>
                e(
                  "label",
                  { key: ce(g), className: "sjr-reminder-choice" },
                  e("input", {
                    type: "checkbox",
                    disabled: n,
                    checked: T.includes(ce(g)),
                    onChange: (I) => {
                      const key = ce(g);
                      const prev = selectionRef.current ?? [];
                      let next;
                      if (I.target.checked) {
                        selectionVersionsRef.current.set(key, g.bindingVersion);
                        next = prev.includes(key) ? prev : [...prev, key];
                      } else {
                        selectionVersionsRef.current.delete(key);
                        next = prev.filter((h) => h !== key);
                      }
                      selectionRef.current = next;
                      setRebindExplicit(!0);
                      v(next);
                    },
                  }),
                  e(re, {
                    name: g.channel,
                    size: 15,
                    className: `sjr-reminder-logo ${g.channel}`,
                  }),
                  e("span", null, g.label),
                  !g.enabled
                    ? e("small", null, "开关已关闭")
                    : !g.ready
                      ? e("small", null, "未连接")
                      : null,
                ),
              )
            : e(
                "span",
                { className: "sjr-muted" },
                s
                  ? "请先接入本人账号"
                  : loadErr
                    ? "接收账号列表暂不可用"
                    : "正在读取…",
              ),
        ),
        e(
          "div",
          { className: "sjr-reminder-submit" },
          e("p", { className: "sjr-hint" }, "仅本人 · 遵循通道开关与免打扰"),
          e(
            "div",
            { className: "sjr-actions" },
            N
              ? e(
                  O,
                  {
                    disabled: n,
                    onClick: () => {
                      (y(null),
                        (editSnapshotRef.current = null),
                        setEditNeedsRebind(!1),
                        setRebindExplicit(!1),
                        t(""),
                        f(""),
                        c(""));
                    },
                  },
                  "取消编辑",
                )
              : null,
            e(
              O,
              {
                kind: "primary",
                disabled: n || !s?.choices?.length || !T.length,
                "data-busy": n ? "true" : void 0,
                onClick: D,
              },
              N ? "保存修改" : "创建提醒",
            ),
          ),
        ),
      ),
    ),
    e(
      "div",
      { className: "sjr-reminder-list" },
      e(
        "div",
        { className: "sjr-reminder-list-head" },
        e("strong", null, "提醒记录"),
        e(
          "div",
          { className: "sjr-actions" },
          s?.historyCount
            ? e(O, { disabled: n, onClick: te }, "清理记录")
            : null,
          e(O, { disabled: n, onClick: U }, "刷新"),
        ),
      ),
      e(ConfirmBar, { confirm: cf, busy: n, onCancel: () => setCf(null) }),
      loadErr
        ? e(
            "div",
            { className: "sjr-reminder-empty", role: "alert" },
            e("p", null, loadErr),
            e(O, { disabled: n || loading, onClick: () => void U() }, "重试"),
          )
        : null,
      (s?.items?.length ?? 0) > 1 &&
        new Set(
          s.items.map((g) =>
            ["ACTIVE", "FIRING"].includes(g.status)
              ? "active"
              : g.status === "PAUSED"
                ? "paused"
                : "done",
          ),
        ).size > 1
        ? e(
            "div",
            { className: "sjr-activity-filters", "aria-label": "提醒状态筛选" },
            [
              ["all", "全部", () => !0],
              [
                "active",
                "待提醒",
                (g) => ["ACTIVE", "FIRING"].includes(g.status),
              ],
              ["paused", "已暂停", (g) => g.status === "PAUSED"],
              [
                "done",
                "已结束",
                (g) => ["COMPLETED", "CANCELLED"].includes(g.status),
              ],
            ].map(([g, I, x]) => {
              let h = s.items.filter(x).length;
              return e(
                "button",
                {
                  type: "button",
                  key: g,
                  "aria-label": I,
                  "aria-pressed": d === g,
                  onClick: () => b(g),
                },
                h ? `${I} (${h})` : I,
              );
            }),
          )
        : null,
      s?.items?.length
        ? (() => {
            const hasMultiCategory =
              s.items.length > 1 &&
              new Set(
                s.items.map((g) =>
                  ["ACTIVE", "FIRING"].includes(g.status)
                    ? "active"
                    : g.status === "PAUSED"
                      ? "paused"
                      : "done",
                ),
              ).size > 1;
            const activeFilter = hasMultiCategory ? d : "all";
            const visibleItems = s.items.filter((g) =>
              activeFilter === "all"
                ? !0
                : activeFilter === "active"
                  ? ["ACTIVE", "FIRING"].includes(g.status)
                  : activeFilter === "paused"
                    ? g.status === "PAUSED"
                    : ["COMPLETED", "CANCELLED"].includes(g.status),
            );
            if (!visibleItems.length) {
              return e(
                "p",
                { className: "sjr-reminder-empty" },
                "当前筛选条件下暂无提醒。",
              );
            }
            return visibleItems.map((g) =>
              e(
                "article",
                { className: "sjr-reminder-item", key: g.id },
                e(
                  "div",
                  { className: "sjr-reminder-copy" },
                  e(
                    "div",
                    { className: "sjr-reminder-item-head" },
                    e("strong", null, g.text),
                    e(
                      "span",
                      {
                        className: "sjr-reminder-status",
                        "data-status": g.status,
                      },
                      ga[g.status] ?? "状态未知",
                    ),
                  ),
                  e(
                    "p",
                    { className: "sjr-reminder-time" },
                    `${g.status === "ACTIVE" && g.repeat !== "once" ? "下次" : "计划"} ${Sr(g.currentAt ?? g.dueAt)}${g.status === "ACTIVE" ? `（${ja(g.currentAt ?? g.dueAt)}）` : ""} · ${xa[g.repeat] ?? "一次"}${g.needsRebind?" · 需编辑并重新绑定接收人":g.status === "PAUSED" ? " · 可恢复或重新创建" : ""}`,
                  ),
                  g.currentDeliveries
                    ? e(Cr, { routes: g.currentDeliveries })
                    : null,
                  g.lastResult
                    ? e(
                        React.Fragment,
                        null,
                        e(
                          "p",
                          null,
                          `上次 ${Sr(g.lastResult.at)} · ${$r[g.lastResult.status] ?? "状态未知"}`,
                        ),
                        e(Cr, { routes: g.lastResult.deliveries }),
                      )
                    : null,
                  !g.lastResult && !g.currentDeliveries
                    ? e(
                        "p",
                        null,
                        `发送给 ${g.recipients.map((I) => I.label).join("、")}`,
                      )
                    : null,
                ),
                ["ACTIVE", "FIRING", "PAUSED"].includes(g.status)
                  ? e(
                      "div",
                      { className: "sjr-reminder-actions" },
                      ["ACTIVE", "PAUSED"].includes(g.status)
                        ? e(O, { disabled: n, onClick: () => B(g) }, "编辑")
                        : null,
                      g.status === "ACTIVE"
                        ? e(O, { disabled: n, onClick: () => ne(g.id) }, "暂停")
                        : null,
                      g.status === "PAUSED" && !g.needsRebind
                        ? e(
                            O,
                            {
                              kind: "primary",
                              disabled: n,
                              onClick: () => ae(g.id),
                            },
                            "恢复提醒",
                          )
                        : null,
                      e(
                        O,
                        {
                          disabled: n,
                          onClick: () =>
                            setCf({
                              text: `确定取消提醒「${g.text}」吗？取消后不再按计划发送。`,
                              danger: !0,
                              confirmLabel: "取消提醒",
                              onConfirm: () => _(g.id),
                            }),
                        },
                        "取消提醒",
                      ),
                    )
                  : ["COMPLETED", "CANCELLED"].includes(g.status)
                    ? e(
                        "div",
                        { className: "sjr-reminder-actions" },
                        e(O, { disabled: n, onClick: () => xe(g) }, "再次提醒"),
                      )
                    : null,
              ),
            );
          })()
        : loadErr
          ? null
          : e(
              "p",
              { className: "sjr-reminder-empty" },
              s ? "暂无提醒" : "正在读取…",
            ),
      s?.hasMore
        ? e(
            "p",
            { className: "sjr-hint" },
            `还有 ${Math.max(0, s.total - s.items.length)} 条历史，可在聊天中继续查看。`,
          )
        : null,
    ),
    e(
      "p",
      { className: "sjr-hint" },
      "离线后 24 小时内恢复，会补发尚未尝试的提醒。",
    ),
  );
}

export { Ir, parseLocalDateTime, localTzLabel };
