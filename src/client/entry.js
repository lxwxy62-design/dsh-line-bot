/**
 * Plugin client entrypoint: settings shell, navigation & DSH slot bindings
 */
import * as React from "react";
import { MAIN_SETTINGS_CSS, SIDEBAR_SETTINGS_CSS } from "./styles.js";
import { SettingsErrorBoundary } from "./error-boundary.js";
import { Ee, Ie, O, ToastHost, W, Xe, ge, me, re, we } from "./ui-primitives.js";
import { mr } from "./qr-connect.js";
import { oa } from "./workspace-section.js";
import { hr, zr } from "./account-cards.js";
import { Dr, Sa } from "./diagnostics-view.js";
import { _r } from "./sidebar-marks.js";
var e = React.createElement;
function tr() {
  let r = document.createElement("style");
  return (
    (r.dataset.shuangjinRedesign = "true"),
    (r.textContent = MAIN_SETTINGS_CSS),
    document.head.appendChild(r),
    () => r.remove()
  );
}

function Ea({ data: r, onReview: a }) {
  if (!r.interruptedMessages) return null;
  return e(
    "div",
    { className: "sjr-status-summary", "aria-label": "需要留意的状态" },
    r.interruptedMessages
      ? e(
          "button",
          {
            type: "button",
            className: "sjr-status-item pending",
            onClick: a,
            "aria-label": "查看待核对",
            title:
              "处理或投递结果尚未确认，请查看对应 DSH 会话后核对；不会自动重发。",
          },
          e("span", { className: "sjr-dot", "aria-hidden": !0 }),
          `${r.interruptedMessages} 条记录待核对`,
          e(re, { name: "chevronRight", size: 13, "aria-hidden": !0 }),
        )
      : null,
  );
}
function Tr({ rpc: r, pickDirectory: a, openSession: n }) {
  let [s, i] = React.useState("channel"),
    [o, t] = React.useState("weixin"),
    [l, f] = React.useState(null),
    [u, m] = React.useState("overview"),
    [w, v] = React.useState(null),
    [j, c] = React.useState({ bots: [] }),
    [d, b] = React.useState(!1),
    [N, y] = React.useState(new Set()),
    [C, p] = React.useState(""),
    [z, R] = React.useState(""),
    [q, M] = React.useState({}),
    [$, E] = React.useState(!1),
    [U, Q] = React.useState(null),
    [toast, setToast] = React.useState(null),
    T = React.useRef(!0),
    D = React.useRef(new Set()),
    _ = React.useRef(0),
    ne = React.useRef(0),
    ae = React.useRef(0),
    te = React.useRef(null),
    xe = React.useRef([]),
    lastJsonRef = React.useRef("");
  xe.current = j.bots ?? [];
  let applyStatus = React.useCallback((ee) => {
    let sig = "";
    try {
      sig = JSON.stringify(ee);
    } catch {}
    if (!sig || sig !== lastJsonRef.current) {
      lastJsonRef.current = sig;
      c(ee);
    }
    b(!0);
    R("");
  }, []);
  let scanActive = ["weixin", "qq"].some((ch) =>
    ["starting","waiting", "scanned", "needs_verification","saving"].includes(
      (ch === "weixin" ? j?.weixinScan : j?.qqScan)?.state,
    ),
  );
  let scanActiveRef = React.useRef(!1);
  scanActiveRef.current = scanActive;
  let rearmPollRef = React.useRef(null);
  let B = React.useCallback(async () => {
    let S = _.current,
      L = ++ne.current;
    try {
      let ee = await ge((fe) => r("status", {}, fe), { timeoutMs: 8000 });
      if (T.current && S === _.current && L > ae.current)
        ((ae.current = L), applyStatus(ee));
      return ee;
    } catch {
      if (T.current && S === _.current && L > ae.current)
        ((ae.current = L), R("无法读取通道状态，请检查 DSH 连接。"));
      return null;
    }
  }, [r, applyStatus]);
  React.useEffect(() => {
    T.current = !0;
    let S = null,
      arm = () => {
        clearTimeout(S);
        if (!T.current) return;
        S = setTimeout(
          () => {
            if (!T.current) return;
            if (document.visibilityState !== "hidden" && D.current.size === 0)
              B().finally(arm);
            else arm();
          },
          scanActiveRef.current ? 4000 : 15000,
        );
      };
    rearmPollRef.current = arm;
    B().finally(arm);
    let L = () => {
        if (document.visibilityState !== "hidden" && D.current.size === 0) B();
      },
      ee = () => void B();
    return (
      document.addEventListener("visibilitychange", L),
      window.addEventListener("online", ee),
      () => {
        ((T.current = !1),
          (rearmPollRef.current = null),
          clearTimeout(S),
          document.removeEventListener("visibilitychange", L),
          window.removeEventListener("online", ee));
      }
    );
  }, [B]);
  React.useEffect(() => {
    if (scanActive) rearmPollRef.current?.();
  }, [scanActive]);
  let g = React.useCallback(async () => {
    if (te.current) return te.current;
    // llm.models can exceed 30s on a cold harness start, and a single failure used to leave the
    // picker stuck on "模型列表不可用" until reload. Retry once with a wider budget.
    let S = (async () => {
      let attempt = (timeoutMs) =>
        ge((fe) => r("model.catalog", {}, fe), { timeoutMs });
      let L,
        ee = null;
      try {
        L = { status: "fulfilled", value: await attempt(35000) };
      } catch (err) {
        try {
          L = { status: "fulfilled", value: await attempt(60000) };
        } catch (err2) {
          L = { status: "rejected", reason: err2 };
        }
        ee = err;
      }
      let presets = await Promise.allSettled([
        ge((fe) => r("preset.catalog", {}, fe), { timeoutMs: 12000 }),
      ]).then((x) => x[0]);
      return [L, presets];
    })();
    te.current = S;
    let [L, ee] = await S;
    if (T.current)
      Q({
        models:
          L.status === "fulfilled" ? L.value : { groups: [], unavailable: !0 },
        presets:
          ee.status === "fulfilled" ? ee.value : { available: !1, items: [] },
      });
    if (te.current === S) te.current = null;
    return S;
  }, [r]);
  React.useEffect(() => {
    if (j.apiVersion === Xe && (j.bots?.length ?? 0) && !U) g();
  }, [j.apiVersion, j.bots?.length, U, g]);
  const scanIntent=React.useRef(null);
  let I = React.useCallback(
      async (S, L = {}) => {
        let ee = L.botId && xe.current.find((he) => he.botId === L.botId),
          fe = S.startsWith("reviews.")
            ? "reviews"
            : S.startsWith("backups.")
              ? "backups"
              : S === "health.check"
                ? "health"
                : S.startsWith("reminder.")
                  ? "reminders"
                  : S.startsWith("weixin.scan.")
                    ? "scan:weixin"
                    : S.startsWith("qq.scan.") || S === "qq.bind"
                      ? "scan:qq"
                      : L.botId
                        ? `${L.channel ?? ee?.channel ?? "weixin"}:${L.botId}`
                        : "global";
        if (D.current.has(fe)) return null;
      if(S.endsWith(".scan.start")) scanIntent.current=S.split(".")[0];
        (D.current.add(fe), y(new Set(D.current)), p(""), _.current++);
        try {
          let he = S.startsWith("backups.")
              ? 120000
              : [
                    "session.list",
                    "session.current",
                    "session.bind",
                    "health.check",
                  ].includes(S)
                ? 35000
                : S === "bot.diagnostic"
                  ? 9000
                  : 20000,
            Yr = await ge((Wr) => r(S, L, Wr), { timeoutMs: he });
          _.current++;
          if (Yr?.apiVersion === Xe && Array.isArray(Yr?.bots)) {
            ae.current = ++ne.current;
            applyStatus(Yr);
          } else {
            await B();
          }
          return Yr;
        } catch (he) {
          if (T.current)
            p(
              he?.name === "TimeoutError"
                ? "操作响应超时，请先检查当前状态再重试。"
                : me(he?.code) || "操作未完成，请重试。",
            );
          return null;
        } finally {
          if ((D.current.delete(fe), T.current)) y(new Set(D.current));
        }
      },
      [r, B, applyStatus],
    ),
    x = (S) => {
      (p(""), f(null), E(!1), i("channel"), t(S));
    },
    h = (S, L = "general") => {
      (p(""),
        t(S.channel),
        i("channel"),
        f({ channel: S.channel, botId: S.botId, tab: L }));
    },
    H = (S, L = null) => {
      (p(""), f(null), v(L), m(S), i("general"));
    },
    G = (S) => N.has(we(S)),
    le = j.bots ?? [],
    ue = le.filter((S) => S.channel === o),
    je = l && le.find((S) => S.channel === l.channel && S.botId === l.botId),
    F = o === "weixin" ? j.weixinScan : j.qqScan,
    ke = N.has(`scan:${o}`),
    er = F && !["idle", "succeeded", "cancelled"].includes(F.state),
    rr = (S, L) => (Object.hasOwn(q, we(S)) ? q[we(S)] : L === 0),
    Gr = (S, L) => M((ee) => ({ ...ee, [we(S)]: !rr(S, L) }));
  // Confirm a finished scan: the scan panel simply disappears on success, so without this
  // the user gets no positive acknowledgement.
  let scanPrev = React.useRef(null);
  React.useEffect(() => {
    const prev=scanPrev.current;
    const current=F ? {channel:o,state:F.state,id:F.attemptId} : null;
    scanPrev.current=current;
    if(F?.state!=="succeeded" || !prev || prev.channel!==o ||
        (prev.id!==F.attemptId && scanIntent.current!==o) ||
        (prev.state==="succeeded" && prev.id===F.attemptId)) return;
    scanIntent.current=null;
    const id=F.botId ?? F.botIds?.[0], bot=le.find(b=>b.botId===id && b.channel===o);
    const botLabel = bot ? [bot.alias, bot.accountMasked].filter(Boolean).join(" ") : "";
    setToast({text:(o==="weixin"?"微信":"QQ")+"账号已接入"+(botLabel?" · "+botLabel:""),tone:"neutral"});
  },[F,o,le]);
  let dismissToast = React.useCallback(() => setToast(null), []);
  let isSubpage = s === "general" || (s === "channel" && Boolean(l));
  return e(
    "main",
    { className: "sjr-page", "data-subpage": isSubpage ? "true" : void 0 },
    e(
      "div",
      { className: "sjr-layout" },
      e(Sa, {
        page: s,
        channel: o,
        select: x,
        bots: le,
        loaded: d,
        openOperations: H,
        operationsTab: u,
        remindersSupported: j.capabilities?.reminders === !0,
        interruptedMessages: j.interruptedMessages ?? 0,
        activeReminders: j.activeReminders ?? 0,
        globalMute: Boolean(j.globalMute),
        onToggleGlobalMute: () =>
          I("notifications.global-mute", { muted: !j.globalMute }),
        busyGlobalMute: N.has("global"),
        pluginVersion: j.pluginVersion,
        onAddAccount:
          s === "channel" && !l && d && ue.length > 0 && !er && !$
            ? () => {
                (E(!1), I(`${o}.scan.start`, {}));
              }
            : void 0,
        addAccountDisabled: ke || Boolean(z || j.startupError),
      }),
      e(
        "section",
        { className: "sjr-main" },
        j.startupError ? e(W, null, j.startupError) : null,
        d && z ? e(W, { kind: "error" }, z) : null,
        C
          ? e(
              "div",
              { className: "sjr-error sjr-alert-dismissable", role: "alert" },
              e("span", null, C),
              e(
                "button",
                {
                  type: "button",
                  className: "sjr-alert-dismiss",
                  "aria-label": "关闭错误提示",
                  onClick: () => p(""),
                },
                e(re, { name: "close", size: 13, "aria-hidden": !0 }),
              ),
            )
          : null,
        j.businessError ? e(W, null, me(j.businessError)) : null,
        s === "channel" && !l && j.sharedWorkspace
          ? e(
              "details",
              { className: "sjr-workspace-fold" },
              e(
                "summary",
                null,
                e(
                  "span",
                  {
                    className: "sjr-workspace-fold-path",
                    title: j.sharedWorkspace,
                  },
                  `工作区 · ${Ie(j.sharedWorkspace)}`,
                ),
                e(
                  "span",
                  { className: "sjr-workspace-fold-chevron", "aria-hidden": !0 },
                  e(re, { name: "chevron", size: 13 }),
                ),
              ),
              e(oa, {
                bot: { workspace: j.sharedWorkspace, alias: "共享" },
                busy: N.has("global"),
                action: I,
                pickDirectory: a,
                defaultWorkspace: j.defaultSharedWorkspace,
                candidateWorkspaces: j.recentWorkspaces ?? [],
                shared: !0,
                affectedBots:le,
                available: j.sharedWorkspaceAvailable,
                onToast: setToast,
              }),
            )
          : null,
        s !== "general"
          ? e(Ea, { data: j, onReview: () => H("reviews") })
          : null,
        s === "general"
          ? e(Dr, {
              data: j,
              action: I,
              rpc: r,
              busy: N,
              pickDirectory: a,
              tab: u,
              onTab: m,
              onBack: () => i("channel"),
              reviewFilter: w,
              onClearReviewFilter: () => v(null),
              openSession: n,
            })
          : null,
        s === "channel" && l
          ? je
            ? e(zr, {
                key: `${we(je)}:${l.tab}`,
                bot: je,
                initialTab: l.tab,
                action: I,
                busy: G(je),
                businessStatus:
                  j.capabilities?.statusDetails === !0
                    ? j.businessStatus
                    : void 0,
                openSession: n,
                onReview: () =>
                  H("reviews", {
                    channel: je.channel,
                    botId: je.botId,
                  }),
                modelCatalog: U?.models,
                presetCatalog: U?.presets,
                onToast: setToast,
                onBack: () => f(null),
              })
            : e(
                "div",
                { className: "sjr-empty" },
                e("h3", null, "机器人暂不可用"),
                e(O, { onClick: () => f(null) }, "返回机器人列表"),
              )
          : null,
        s === "channel" && !l
          ? e(
              React.Fragment,
              null,
              d && (er || $)
                ? e(
                    "div",
                    { className: "sjr-page-top" },
                    !er || $
                      ? e(
                          "div",
                          { className: "sjr-actions sjr-connect-actions" },
                          e(
                            O,
                            {
                              kind: ue.length ? void 0 : "primary",
                              "aria-label": "扫码接入机器人",
                              disabled:
                                !d || ke || Boolean(z || j.startupError),
                              onClick: () => {
                                (E(!1), I(`${o}.scan.start`, {}));
                              },
                            },
                            e(re, { name: "scan", size: 15 }),
                            "扫码接入",
                          ),
                        )
                      : null,
                  )
                : null,
              !$ ? e(mr, { channel: o, scan: F, busy: ke, action: I }) : null,
              !d
                ? z
                  ? e(
                      "div",
                      {
                        className: "sjr-empty sjr-reconnect-card",
                        role: "status",
                      },
                      e(
                        "div",
                        { className: "sjr-empty-icon reconnect" },
                        e(re, { name: o, size: 18 }),
                      ),
                      e("h3", null, "暂未连接到消息通道服务"),
                      e(
                        "p",
                        null,
                        "无法读取通道状态，请检查 DSH 连接。若刚安装或更新插件，请完全退出并重新打开 DeepSeek Harness 后重试。",
                      ),
                      e(
                        "div",
                        {
                          className: "sjr-actions",
                          style: {
                            justifyContent: "center",
                            marginTop: "14px",
                          },
                        },
                        e(
                          O,
                          { kind: "primary", onClick: () => void B() },
                          "重新连接",
                        ),
                      ),
                    )
                  : e(
                      "div",
                      {
                        className: "sjr-empty sjr-reconnect-card",
                        role: "status",
                        "aria-busy": !0,
                      },
                      e(
                        "div",
                        { className: "sjr-skeleton", "aria-hidden": !0 },
                        e("i"),
                        e("i"),
                        e("i"),
                      ),
                      e("span", { className: "sjr-sr-only" }, "正在读取账号…"),
                    )
                : ue.length
                  ? e(
                      "div",
                      { className: "sjr-cards" },
                      ue.map((S, L) =>
                        e(hr, {
                          key: we(S),
                          bot: S,
                          expanded: ue.length <= 1 || rr(S, L),
                          collapsible: ue.length > 1,
                          onToggle: () => Gr(S, L),
                          onReauthorize: ke || er || z || j.startupError ? null : () => {
                            E(!1);
                            I("weixin.scan.start", {botId:S.botId});
                          },
                          onSettings: (ee) => h(S, ee),
                          onSessions: () => h(S, "sessions"),
                          action: I,
                          busy: G(S),
                          pickDirectory: a,
                          openSession: n,
                          sharedWorkspace: j.sharedWorkspace,
                          defaultWorkspaces: j.defaultWorkspaces,
                          recentWorkspaces: j.recentWorkspaces,
                          allWorkspaces: le
                            .map((ee) => ee.workspace)
                            .filter(Boolean),
                          businessStatus:
                            j.capabilities?.statusDetails === !0
                              ? j.businessStatus
                              : void 0,
                          modelCatalog: U?.models,
                          presetCatalog: U?.presets,
                          onToast: setToast,
                        }),
                      ),
                    )
                  : !er && !$
                    ? e(
                        "div",
                        { className: "sjr-empty sjr-empty-connect" },
                        e(
                          "div",
                          { className: "sjr-empty-status" },
                          e("span", {
                            className: "sjr-empty-status-dot",
                            "aria-hidden": !0,
                          }),
                          `尚未绑定${o === "weixin" ? "微信" : "QQ"}`,
                        ),
                        e(
                          "h3",
                          null,
                          `扫一次码，就能在${o === "weixin" ? "微信" : "QQ"}里使用 Harness`,
                        ),
                        e(
                          "p",
                          null,
                          `用手机${o === "weixin" ? "微信" : "QQ"}扫描并确认后，即可直接驱动 DSH 会话与主动通知；凭据仅保存在本机。`,
                        ),
                        e(
                          O,
                          {
                            kind: "primary",
                            className: "sjr-empty-cta",
                            "aria-label": "扫码接入机器人",
                            disabled: !d || ke || Boolean(z || j.startupError),
                            onClick: () => {
                              (E(!1), I(`${o}.scan.start`, {}));
                            },
                          },
                          e(re, { name: "scan", size: 15 }),
                          "扫码接入",
                        ),
                      )
                    : null,
            )
          : null,
      ),
    ),
    e(ToastHost, { toast, onDismiss: dismissToast }),
  );
}
var Fe = "shuangjin-dsh-weixin";
var $a = SIDEBAR_SETTINGS_CSS;
function Ur(r, a, n) {
  (r.effect(() => {
    let s = document.createElement("style");
    return (
      (s.dataset.sjrSettings = ""),
      (s.textContent = $a),
      document.head.append(s),
      () => s.remove()
    );
  }, "sj-weixin: settings layout"),
    r.slots.inject("settings.section", () =>
      r.slots.register(
        {
          name: "settings.section",
          id: Fe,
          order: 18,
          label: () => "消息通道",
        },
        a,
      ),
    ),
    r.slots.inject("settings.section.icon", () =>
      r.slots.register(
        { name: "settings.section.icon", id: Fe },
        () => e(re, { name: "channels", size: 18 }),
      ),
    ),
    r.inject(["cordisInspect"], (s) =>
      s.effect(
        () =>
          s.cordisInspect.register({
            manifest: {
              id: "MessageChannels",
              description: "消息通道设置入口的只读诊断。",
              methods: [
                {
                  name: "navigation",
                  description: "当前界面版本及入口位置，不执行界面操作。",
                  inputSchema: {
                    type: "object",
                    properties: {},
                    additionalProperties: !1,
                  },
                  outputSchema: { type: "object" },
                },
              ],
            },
            query(i) {
              if (i !== "navigation")
                throw Error("Unknown navigation diagnostic");
              let o = [
                ...document.querySelectorAll(".sjr-session-mark"),
              ].flatMap((m) => {
                let w = m.querySelector("svg")?.getBoundingClientRect(),
                  v = getComputedStyle(m);
                if (
                  !w ||
                  w.width === 0 ||
                  w.height === 0 ||
                  v.visibility === "hidden"
                )
                  return [];
                let j = Math.max(0, w.left),
                  c = Math.max(0, w.top),
                  d = Math.min(innerWidth, w.right),
                  b = Math.min(innerHeight, w.bottom);
                for (let N = m.parentElement; N; N = N.parentElement) {
                  let y = getComputedStyle(N),
                    C = N.getBoundingClientRect();
                  if (/(hidden|clip|auto|scroll)/u.test(y.overflowX))
                    ((j = Math.max(j, C.left)), (d = Math.min(d, C.right)));
                  if (/(hidden|clip|auto|scroll)/u.test(y.overflowY))
                    ((c = Math.max(c, C.top)), (b = Math.min(b, C.bottom)));
                }
                if (d <= j || b <= c) return [];
                return [
                  {
                    channel: m.getAttribute("data-channel"),
                    clipped:
                      j > w.left + 1 ||
                      d < w.right - 1 ||
                      c > w.top + 1 ||
                      b < w.bottom - 1,
                  },
                ];
              });
              for (let m of document.querySelectorAll(
                '[role="treeitem"][data-sjr-channel-mark-fallback]',
              )) {
                let w = m.querySelector("[data-sjr-mark-target]"),
                  v = w?.getBoundingClientRect();
                if (
                  !w ||
                  !v ||
                  v.width === 0 ||
                  v.height === 0 ||
                  getComputedStyle(w).visibility === "hidden"
                )
                  continue;
                let attrs = (
                  m.getAttribute("data-sjr-channel-mark-fallback") ?? ""
                ).split(" ");
                let beforeOk =
                  attrs.includes("weixin") &&
                  getComputedStyle(w, "::before").content !== "none";
                let afterOk =
                  attrs.includes("qq") &&
                  getComputedStyle(w, "::after").content !== "none";
                if (!beforeOk && !afterOk) continue;
                let j = Math.max(0, v.left),
                  c = Math.max(0, v.top),
                  d = Math.min(innerWidth, v.right),
                  b = Math.min(innerHeight, v.bottom);
                for (let N = w.parentElement; N; N = N.parentElement) {
                  let y = getComputedStyle(N),
                    C = N.getBoundingClientRect();
                  if (/(hidden|clip|auto|scroll)/u.test(y.overflowX))
                    ((j = Math.max(j, C.left)), (d = Math.min(d, C.right)));
                  if (/(hidden|clip|auto|scroll)/u.test(y.overflowY))
                    ((c = Math.max(c, C.top)), (b = Math.min(b, C.bottom)));
                }
                if (d <= j || b <= c) continue;
                for (let [ch, ok] of [
                  ["weixin", beforeOk],
                  ["qq", afterOk],
                ])
                  if (ok)
                    o.push({
                      channel: ch,
                      clipped:
                        j > v.left + 1 ||
                        d < v.right - 1 ||
                        c > v.top + 1 ||
                        b < v.bottom - 1,
                    });
              }
              let t = o.filter((m) => m.clipped).length,
                l = n?.getSnapshot() ?? new Map(),
                f = [
                  ...document.querySelectorAll(
                    '[role="treeitem"][data-row-key^="session:"]',
                  ),
                ],
                u = (m) => {
                  let w = new Set(
                      [...l].filter(([, j]) => j.includes(m)).map(([j]) => j),
                    ),
                    v = f.filter((j) =>
                      w.has(j.getAttribute("data-row-key").slice(8)),
                    );
                  return {
                    matched: v.length,
                    annotated: v.filter((j) =>
                      (j.getAttribute("data-sjr-channel-mark") ?? "")
                        .split(" ")
                        .includes(m),
                    ).length,
                    onscreen: v.filter((j) => {
                      let c = j.getBoundingClientRect(),
                        d = getComputedStyle(j);
                      return (
                        c.width > 0 &&
                        c.height > 0 &&
                        c.bottom > 0 &&
                        c.top < innerHeight &&
                        c.right > 0 &&
                        c.left < innerWidth &&
                        d.visibility !== "hidden"
                      );
                    }).length,
                  };
                };
              return {
                clientVersion: Ee,
                location: "settings",
                sectionRegistered: r.slots
                  .entriesOfSlot("settings.section")
                  .some((m) => m.options.id === Fe),
                sidebarButtons:
                  document.querySelectorAll(".sjr-sidebar-entry").length,
                settingsPages:
                  document.querySelectorAll(".sjr-settings").length,
                sessionMarkRegistered: r.slots
                  .entriesOfSlot("sidebar.session.row.leading")
                  .some(
                    (m) => m.options.id === "shuangjin-channel-mark-leading",
                  ),
                markedSessions: n?.getSnapshot().size ?? 0,
                originHistoryStored: n?.historyPersisted() ?? !1,
                visibleChannelIcons: o.length,
                visiblyClippedIcons: t,
                visibleWeixinIcons: o.filter((m) => m.channel === "weixin")
                  .length,
                visibleQqIcons: o.filter((m) => m.channel === "qq").length,
                rows: { weixin: u("weixin"), qq: u("qq") },
              };
            },
          }),
        "sj-weixin: settings diagnostics",
      ),
    ));
}
var ze = React.createElement,
  Ma = "shuangjin-weixin-settings",
  Da = ["slots", "connection", "workspaces", "uiWorkspace"];
function Qa(r) {
  r.effect(() => tr(), "sj-weixin: styles");
  let a = async (t, l, f) => {
      let u = await r.connection.rpc.call(
        "/api",
        t === "backups.import"
          ? "shuangjin-weixin-backup-import"
          : "shuangjin-weixin",
        { method: t, payload: l },
        f,
      );
      if (!u?.ok)
        throw Object.assign(Error(u?.error?.message ?? "请求失败"), {
          code: u?.error?.code,
        });
      return u.value;
    },
    n = () => {
      let t = typeof r.get === "function" ? r.get("uiWorkspace") : null,
        l = typeof t?.pickDirectory === "function" ? t : r.workspaces;
      if (typeof l?.pickDirectory !== "function")
        throw Error("directory picker unavailable");
      return l.pickDirectory();
    },
    s = _r(r, a),
    i = async (t, l, f) => {
      let u = await a(t, l, f);
      if (
        (t === "status" || (u?.apiVersion === Xe && Array.isArray(u?.bots))) &&
        u
      )
        s?.ingestStatus?.(u);
      return u;
    };
  Ur(
    r,
    ({ close: t } = {}) =>
      ze(
        "div",
        { className: "sjr-settings" },
        ze(
          SettingsErrorBoundary,
          null,
          ze(Tr, {
            rpc: i,
            pickDirectory: n,
            openSession: (l) => {
              (r.uiWorkspace.openSession(l), t?.());
            },
          }),
        ),
      ),
    s,
  );
}

export { Ma as name, Da as inject, Qa as apply };
