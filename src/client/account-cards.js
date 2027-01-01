/**
 * Channel account cards, connection controls, notification switches & channel panels
 */
import * as React from "react";
import {
  A,
  ConfirmBar,
  Ie,
  O,
  W,
  copyTextSafe,
  formatBytes,
  ie,
  me,
  qe,
  re,
  taskStateMeta,
} from "./ui-primitives.js";
import { gr, needsWeixinAuth, canActivateWeixin } from "./qr-connect.js";
import { Ze, _e, wr } from "./account-config.js";
import { Qe, be, ca, da, oa, pa } from "./workspace-section.js";

const e = React.createElement;

function hr({
  bot: r,
  expanded: a,
  collapsible: collapsible = !0,
  onToggle: n,
  onReauthorize,
  onSettings: s,
  onSessions: i,
  action: t,
  busy: l,
  pickDirectory: f,
  openSession: u,
  sharedWorkspace: sharedWorkspace,
  defaultWorkspaces: w,
  recentWorkspaces: v = [],
  allWorkspaces: j = [],
  businessStatus: c,
  modelCatalog: d,
  presetCatalog: b,
  onToast: ot,
}) {
  let [N, y] = React.useState(null),
    [z, R] = React.useState(""),
    [diagBusy, setDiagBusy] = React.useState(!1),
    Q = `${r.channel}:${r.botId}`;
  let T = async (forceRefresh = !1) => {
      if (N && !forceRefresh) {
        y(null);
        return;
      }
      setDiagBusy(!0);
      try {
        let h = await t("bot.diagnostic", { channel: r.channel, botId: r.botId });
        if (h) y(h);
      } finally {
        setDiagBusy(!1);
      }
    },
    D = async () => {
      R("");
      let h = await t("session.current", {
        channel: r.channel,
        botId: r.botId,
      });
      if (!h) return;
      if (!h.sessionId) {
        R("暂无当前会话");
        return;
      }
      if (typeof u !== "function") {
        R("当前界面暂不支持打开会话");
        return;
      }
      try {
        await u(h.sessionId);
      } catch {
        R("无法打开会话，请在会话管理中检查");
      }
    },
    te = gr(r, c),
    B = [
      `${r.channel === "weixin" ? "微信账号" : "QQ AppID"} ${r.accountMasked || "已安全保存"}`,
    ];
  if (r.currentSessionTitle) B.push(`会话「${r.currentSessionTitle}」`);
  if (!a && r.workspace) B.push(Ie(r.workspace));
  if (r.lastPing && r.lastPing.ok === !1) B.push("连接待排查");
  let g = B.join(" · "),
    I = w?.[r.channel],
    x = [...v, ...j],
    tm =
      r.taskStatus?.state &&
      ["running", "waiting", "waiting-approval", "waiting-question","interrupted","failed", "delivery-unknown"].includes(
        r.taskStatus.state,
      )
        ? taskStateMeta(r.taskStatus.state)
        : null;
  return e(
    "article",
    {
      className: "sjr-card",
      "aria-label": `${r.alias}设置`,
      "data-bot-key": Q,
      "data-collapsed": collapsible && !a ? "true" : void 0,
    },
    e(
      "div",
      {
        className: "sjr-card-head",
        "data-collapsible": collapsible ? "true" : void 0,
        onClick: collapsible
          ? (h) => {
              if (!h.target.closest("button,input,a")) n();
            }
          : void 0,
      },
      e(
        "span",
        { className: `sjr-avatar ${r.channel}`, "aria-hidden": "true" },
        e(re, { name: r.channel, size: 20 }),
      ),
      e(
        "div",
        { className: "sjr-identity" },
        e("strong", { title: r.alias }, r.alias),
        e("small", { title: g }, g),
      ),
      e(
        "div",
        { className: "sjr-health", "data-state": r.state },
        e(
          "div",
          { className: "sjr-health-pills" },
          r.state === "connected" && !needsWeixinAuth(r)
            ? e(
                "button",
                {
                  type: "button",
                  className: "sjr-card-quick-test",
                  disabled: l || canActivateWeixin(r),
                  title:
                    canActivateWeixin(r)
                      ? "请先在手机微信给机器人发任意消息完成激活"
                      : "发送一条测试通知到手机",
                  onClick: async (h) => {
                    h.stopPropagation();
                    const result=await t("bot.test-notify",{channel:r.channel,botId:r.botId,confirm:true});
                    if(result?.sent && result.notificationBound===false) ot?.({text:"通道可发送，自动推送仍需确认绑定",tone:"neutral"});
                    else if(result?.sent)
                      ot?.({
                        text: "已发送测试通知，请查看手机",
                        tone: "neutral",
                      });
                  },
                },
                "测试",
              )
            : null,
          tm && !a
            ? e(
                "span",
                {
                  className: "sjr-task-pill",
                  "data-tone": tm.tone,
                  "data-running": r.taskStatus.state === "running" || void 0,
                  title: r.taskStatus.promptSnippet
                    ? `任务：${r.taskStatus.promptSnippet}`
                    : void 0,
                },
                e("span", { className: "sjr-dot" }),
                tm.label,
              )
            : null,
          // When expanded the full task strip below owns the task badge; in collapsed cards
          // the connection pill compacts to a dot so it never competes with the task badge.
          e(
            "strong",
            {
              "data-compact": tm && !a ? "true" : void 0,
              title: tm && !a ? `连接状态：${qe[r.state] ?? "状态未知"}` : void 0,
            },
            e("span", { className: "sjr-dot" }),
            tm && !a
              ? e("span", { className: "sjr-sr-only" }, qe[r.state] ?? "状态未知")
              : qe[r.state] ?? "状态未知",
          ),
        ),
      ),
      collapsible
        ? e(
            "button",
            {
              type: "button",
              className: "sjr-expand",
              onClick: n,
              "aria-expanded": a,
              "aria-label": `${a ? "收起" : "展开"}${r.alias}设置`,
            },
            e(re, { name: "chevron", size: 17 }),
          )
        : null,
    ),
    a
      ? e(
          "div",
          { className: "sjr-card-body" },
          sharedWorkspace
            ? null
            : e(
                "div",
                { className: "sjr-fields" },
                e(oa, {
                  bot: r,
                  busy: l,
                  action: t,
                  pickDirectory: f,
                  defaultWorkspace: I,
                  candidateWorkspaces: x,
                  readOnly: !1,
                }),
              ),
          r.needsAdoption
            ? e(
                W,
                null,
                "工作区已变更，原会话保留。请新建或选择该工作区的会话后继续。 ",
                e(A, { onClick: i }, "会话管理"),
              )
            : null,
          r.error || (r.enabled && ["failed", "idle"].includes(r.state))
            ? e(
                "div",
                { className: "sjr-connection-issue" },
                e(
                  "span",
                  null,
                  needsWeixinAuth(r) ? "微信授权不可用，需重新扫码。" : r.error ? me(r.error) : "连接中断，正在自动恢复。",
                ),
                needsWeixinAuth(r)
                  ? e(O, { disabled: l || !onReauthorize, onClick: onReauthorize }, "重新扫码接入")
                  : r.enabled && r.state !== "connected"
                  ? e(
                      A,
                      {
                        disabled: l,
                        onClick: () =>
                          t("bot.reconnect", {
                            channel: r.channel,
                            botId: r.botId,
                          }),
                      },
                      "重新连接",
                    )
                  : null,
              )
            : null,
          r.inboundStatus &&
            ![
              "replied",
              "ignored",
              "interaction",
              "attached",
              "cancelled",
            ].includes(r.inboundStatus)
            ? e(W, null, `最近消息未完成：${me(r.inboundStatus)}`)
            : null,
          tm
            ? e(
                "div",
                { className: "sjr-task-strip", role: "status" },
                e(
                  "div",
                  { className: "sjr-task-strip-copy" },
                  e(
                    "span",
                    {
                      className: "sjr-task-pill",
                      "data-tone": tm.tone,
                      "data-running":
                        r.taskStatus.state === "running" || void 0,
                    },
                    e("span", { className: "sjr-dot" }),
                    tm.label,
                  ),
                  r.taskStatus.promptSnippet
                    ? e(
                        "span",
                        {
                          className: "sjr-task-strip-snippet",
                          title: r.taskStatus.promptSnippet,
                        },
                        r.taskStatus.promptSnippet,
                      )
                    : null,
                  r.taskStatus.reason
                    ? e(
                        "span",
                        { className: "sjr-muted" },
                        me(r.taskStatus.reason),
                      )
                    : null,
                  r.taskStatus.artifacts?.length
                    ? e(
                        "span",
                        { className: "sjr-muted" },
                        `已关联 ${r.taskStatus.artifacts.length} 个文件`,
                      )
                    : null,
                ),
                r.taskStatus.updatedAt
                  ? e(
                      "small",
                      { className: "sjr-muted" },
                      `更新于 ${ie(r.taskStatus.updatedAt)}`,
                    )
                  : null,
              )
            : null,
          r.notifications
            ? e(
                "div",
                { className: "sjr-notification-row" },
                e(pa, { bot: r, busy: l, action: t }),
              )
            : null,
          r.lastPing && r.lastPing.ok === !1
            ? e(
                "div",
                {
                  className: "sjr-ping-strip",
                  "data-tone": "warn",
                  role: "status",
                },
                e(
                  "span",
                  null,
                  `上次连接检查未通过：${r.lastPing.reason ? me(r.lastPing.reason) : "请检查通道连接或重试"}`,
                ),
                e(
                  A,
                  {
                    disabled: l || diagBusy,
                    onClick: () => void T(!0),
                  },
                  N ? "复查" : "检查连接",
                ),
                N
                  ? e(
                      A,
                      {
                        disabled: l || diagBusy,
                        onClick: () => y(null),
                      },
                      "收起",
                    )
                  : null,
              )
            : null,
          te
            ? e(
                "p",
                {
                  className: "sjr-hint sjr-notification-warning",
                  role: "status",
                },
                te,
                " ",
                e(
                  A,
                  {
                    disabled: l || diagBusy,
                    onClick: () => void T(!0),
                  },
                  N ? "复查" : "检查状态",
                ),
                N
                  ? e(
                      A,
                      {
                        disabled: l || diagBusy,
                        onClick: () => y(null),
                      },
                      "收起",
                    )
                  : null,
              )
            : null,
          r.state === "connected" && !r.ownerBound
            ? e("p", { className: "sjr-hint" }, "已连接；本人身份尚待确认。")
            : null,
          z ? e("p", { className: "sjr-hint", role: "status" }, z) : null,
          e(
            "div",
            { className: "sjr-card-footer" },
            e(
              "div",
              { className: "sjr-actions" },
              r.currentSessionId
                ? e(
                    O,
                    {
                      disabled: l,
                      onClick: D,
                      title: r.currentSessionTitle
                        ? `打开会话：${r.currentSessionTitle}`
                        : `打开会话：${r.currentSessionId}`,
                    },
                    "打开会话",
                  )
                : e(
                    O,
                    {
                      disabled: l,
                      onClick: i,
                      title: "当前未绑定会话，点击新建或选择 DSH 会话",
                    },
                    "新建会话",
                  ),
              sharedWorkspace
                ? (() => {
                    const sessionTurns =
                      r.currentSessionId &&
                      Number.isInteger(r.taskStatus?.sessionTurns)
                        ? r.taskStatus.sessionTurns
                        : 0;
                    const displaySession =
                      r.currentSessionTitle || r.currentSessionId;
                    const sessionTitle = r.currentSessionId
                      ? sessionTurns > 0
                        ? `已绑定会话：${displaySession}（已对话 ${sessionTurns} 轮${sessionTurns >= 20 ? "，建议新开会话" : ""}，点击切换或新建会话）`
                        : `已绑定会话：${displaySession}（点击切换或新建会话）`
                      : "下次收到本人消息时自动新建 DSH 会话（点击管理会话）";
                    const sessionLabel =
                      r.currentSessionId && sessionTurns >= 20
                        ? `切换 · ${sessionTurns}轮`
                        : "切换";
                    return e(
                      "button",
                      {
                        type: "button",
                        className: `sjr-session-badge ${r.currentSessionId ? "bound" : "auto"}`,
                        disabled: l,
                        onClick: i,
                        title: sessionTitle,
                      },
                      sessionLabel,
                    );
                  })()
                : null,
            ),
            e(
              "div",
              { className: "sjr-actions" },
              e(A, { onClick: () => s() }, "设置"),
            ),
          ),
          N
            ? e(da, {
                bot: r,
                value: N,
                onSettings: s,
                onSessions: i,
                action: t,
                busy: l,
              })
            : null,
        )
      : null,
  );
}

function Ja({
  bot: r,
  action: a,
  busy: n,
  onReview: o,
  openSession: s,
  onSessions: sessions,
}) {
  let [items, setItems] = React.useState(null),
    [loading, setLoading] = React.useState(!0),
    [filter, setFilter] = React.useState("all"),
    load = React.useCallback(async () => {
      setLoading(!0);
      let h = await a("activity.recent", {
        channel: r.channel,
        botId: r.botId,
      });
      if (h) setItems(Array.isArray(h.items) ? h.items : []);
      setLoading(!1);
    }, [a, r.channel, r.botId]);
  React.useEffect(() => {
    void load();
  }, [load]);
  if (!items)
    return e(
      "div",
      { className: "sjr-activity sjr-activity-panel", "aria-label": "最近收发结果" },
      e(
        "div",
        { className: "sjr-activity-heading" },
        e("strong", null, "最近收发结果"),
        e(
          "div",
          { className: "sjr-actions" },
          e(A, { disabled: n || loading, onClick: () => void load() }, "刷新"),
        ),
      ),
      e(
        "p",
        { className: "sjr-muted", role: "status" },
        loading ? "正在读取最近收发…" : "暂时无法读取最近收发记录。",
      ),
    );
  let list = items,
    shown = _e(list, filter);
  return e(
    "div",
    { className: "sjr-activity sjr-activity-panel", "aria-label": "最近收发结果" },
    e(
      "div",
      { className: "sjr-activity-heading" },
      e("strong", null, `最近收发结果${list.length ? ` (${list.length})` : ""}`),
      e(
        "div",
        { className: "sjr-actions" },
        list.some(
          (h) =>
            h.reviewable !== !1 &&
            ["UNKNOWN", "delivery-unknown", "interrupted"].includes(h.status),
        )
          ? e(A, { onClick: () => o?.() }, "去核对")
          : null,
        e(A, { disabled: n || loading, onClick: () => void load() }, "刷新"),
      ),
    ),
    e(
      "div",
      { className: "sjr-activity-filters", "aria-label": "记录类型" },
      [
        ["all", "全部"],
        ["message", "对话"],
        ["file", "文件"],
        ["notification", "通知"],
        ["attention", "待处理"],
      ].map(([h, H]) => {
        let G = _e(list, h).length;
        return e(
          "button",
          {
            type: "button",
            key: h,
            "aria-label": H,
            "aria-pressed": filter === h,
            onClick: () => setFilter(h),
          },
          G ? `${H} (${G})` : H,
        );
      }),
    ),
    shown.length
      ? e(
          "div",
          { className: "sjr-activity-list" },
          shown.map((h, H) => {
            let G = Ze(h),
              le = [
                "workspace-changed-needs-adoption",
                "workspace-missing",
                "session-not-in-workspace",
                "session-archived",
                "session-workspace-changed",
              ].includes(h.error);
            return e(
              "div",
              { className: "sjr-activity-item", key: H },
              e(
                "div",
                { className: "sjr-activity-copy" },
                e(
                  "div",
                  { className: "sjr-activity-line" },
                  e(
                    "span",
                    null,
                    h.kind === "artifact"
                      ? `手机交付 · ${h.fileName || "附件"}${Number.isFinite(h.bytes) ? ` · ${formatBytes(h.bytes)}` : ""}`
                      : `${h.kind === "notification" ? "主动通知" : h.kind === "ping" ? "连接检查" : "收到消息"}${h.targetAlias ? ` · ${h.targetAlias}` : h.kind === "ping" && h.latencyMs ? ` · ${h.latencyMs}ms` : ""}`,
                  ),
                  e(
                    "span",
                    {
                      className: "sjr-activity-state",
                      "data-tone": G.tone,
                    },
                    G.status,
                  ),
                ),
                G.reason ? e("small", null, G.reason) : null,
              ),
              e(
                "div",
                { className: "sjr-activity-meta" },
                e("time", null, ie(h.at)),
                h.kind === "artifact" && h.path
                  ? e(
                      A,
                      {
                        onClick: () => void copyTextSafe(h.path),
                        title: h.path,
                      },
                      "复制路径",
                    )
                  : null,
                h.sessionId && typeof s === "function"
                  ? e(
                      A,
                      {
                        onClick: () => {
                          try {
                            s(h.sessionId);
                          } catch {}
                        },
                      },
                      "打开会话",
                    )
                  : null,
                le && typeof sessions === "function"
                  ? e(A, { onClick: sessions }, "会话管理")
                  : null,
                h.reviewable !== !1 &&
                ["UNKNOWN", "delivery-unknown", "interrupted"].includes(h.status)
                  ? e(A, { onClick: () => o?.() }, "待核对")
                  : null,
              ),
            );
          }),
        )
      : e(
          "p",
          { className: "sjr-muted" },
          filter === "notification"
            ? "暂无通知记录"
            : filter === "file"
              ? "暂无文件交付记录"
              : filter === "attention"
                ? "暂无待处理记录"
                : "暂无记录",
        ),
    list.some((h) => h.kind === "notification" && h.status === "SENT")
      ? e("p", { className: "sjr-hint" }, "平台已接受不代表对方已读。")
      : null,
  );
}

function ua({
  bot: r,
  action: a,
  busy: n,
  businessStatus: bs,
  onToast: ot,
}) {
  let o = r.notifications,
    [t, l] = React.useState(o),
    [f, u] = React.useState(""),
    m = JSON.stringify(o),
    validPair = (q) =>
      Boolean(q?.start && q?.end && q.start !== q.end),
    quietDirtyRef = React.useRef(!1),
    quietSeqRef = React.useRef(0),
    lastValidQuietRef = React.useRef({
      start: validPair(o?.quiet) ? o.quiet.start : "22:00",
      end: validPair(o?.quiet)
        ? o.quiet.end
        : (o?.quiet?.start === "08:00" ? "09:00" : "08:00"),
    });
  if (
    (React.useEffect(() => {
      if (!quietDirtyRef.current) l(o);
      if (validPair(o?.quiet))
        lastValidQuietRef.current = { start: o.quiet.start, end: o.quiet.end };
    }, [m]),
    !o || !t)
  )
    return e("p", { className: "sjr-muted" }, "当前服务尚不支持通知设置。");
  let w = {
      completed: !0,
      failed: !0,
      decision: !0,
      progress: !1,
      unclassified: !1,
      ...t.events,
    },
    quietInvalid = Boolean(
      t.quiet?.enabled && !validPair(t.quiet),
    ),
    evItems = [
      ["completed", "完成"],
      ["failed", "失败"],
      ["decision", "待审批"],
      ...(bs?.configured
        ? [
            ["progress", "进展"],
            ["unclassified", "其他"],
          ]
        : []),
    ],
    curMin = [0, 15, 60].includes(t.minDurationSeconds)
      ? t.minDurationSeconds
      : 15,
    curMode = t.multiChannelMode === "all" ? "all" : "primary-fallback",
    v = async (d, { draftOnly = !1, confirmBinding } = {}) => {
      const prev = t;
      if (draftOnly && d.quiet?.enabled && !validPair(d.quiet)) {
        quietDirtyRef.current = !0;
        l(d);
        return;
      }
      const seq = ++quietSeqRef.current;
      const nextQuiet = validPair(d.quiet)
        ? { ...d.quiet }
        : {
            ...d.quiet,
            start: lastValidQuietRef.current.start,
            end: lastValidQuietRef.current.end,
          };
      const normalized = { ...d, quiet: nextQuiet };
      if (validPair(d.quiet)) quietDirtyRef.current = !1;
      l(normalized);
      const shouldConfirm = confirmBinding === !0;
      const res = await a("notification.settings", {
        channel: r.channel,
        botId: r.botId,
        enabled: normalized.enabled,
        quiet: normalized.quiet,
        mergeSeconds: normalized.mergeSeconds,
        minDurationSeconds: [0, 15, 60].includes(normalized.minDurationSeconds)
          ? normalized.minDurationSeconds
          : curMin,
        multiChannelMode:
          normalized.multiChannelMode === "all" ||
          normalized.multiChannelMode === "primary-fallback"
            ? normalized.multiChannelMode
            : curMode,
        events: {
          completed: !0,
          failed: !0,
          decision: !0,
          progress: !1,
          unclassified: !1,
          ...normalized.events,
        },
        confirmBinding: shouldConfirm,
      });
      if (seq !== quietSeqRef.current) return;
      if (!res) l(prev);
      else if (validPair(nextQuiet))
        lastValidQuietRef.current = { start: nextQuiet.start, end: nextQuiet.end };
    },
    j = (d, b) =>
      v(
        { ...t, quiet: { ...t.quiet, [d]: b } },
        { draftOnly: d === "start" || d === "end" },
      ),
    c = async () => {
      u("");
      const result=await a("bot.test-notify",{channel:r.channel,botId:r.botId,confirm:true});
      if(result?.sent) {
        u(result.notificationBound===false?"通道可发送，自动推送仍需确认绑定。":"测试通知已发送，请查看手机微信/QQ。");
        ot?.({ text: "已发送测试通知，请查看手机", tone: "neutral" });
      }
    };
  return e(
    React.Fragment,
    null,
    e(
      be,
      {
        title: "主动通知",
        detail: "任务完成、失败或待审批时推送到手机",
      },
      e(
        "div",
        { className: "sjr-actions" },
        r.state === "connected" && !needsWeixinAuth(r)
          ? e(
              O,
              {
                disabled: n || canActivateWeixin(r),
                title: canActivateWeixin(r) ? "请先激活微信会话" : "发送一条测试消息到本人微信/QQ",
                onClick: c,
              },
              "发送测试通知",
            )
          : null,
        e(
          "label",
          { className: "sjr-notify-toggle" },
          e("input", {
            type: "checkbox",
            role: "switch",
            checked: t.enabled,
            disabled: n,
            onChange: (d) => v({ ...t, enabled: d.target.checked }),
          }),
          `发送到${r.channel === "weixin" ? "微信" : "QQ"}`,
        ),
      ),
    ),
    f
      ? e("p", { className: "sjr-hint", role: "status" }, f)
      : needsWeixinAuth(r)
        ? e("p", { className: "sjr-hint", role: "status" }, "微信授权不可用。请返回账号卡重新扫码接入，通知设置已保留。")
        : t.enabled && t.bound && canActivateWeixin(r)
        ? e(
            "p",
            {
              className: "sjr-hint sjr-notification-warning",
              style: { margin: "4px 0 6px" },
            },
            "首次使用微信推送，请在手机微信向机器人发送一条私聊消息。",
          )
        : null,
      !o.bound
        ? e(
            W,
            null,
            "工作区或绑定已变化。 ",
            e(A, { disabled: n, onClick: () => v(t, { confirmBinding: !0 }) }, "确认绑定当前工作区"),
          )
        : null,
    e(
      be,
      { title: "免打扰", detail: "北京时间" },
      e(
        "div",
        { className: "sjr-notify-times" },
        e(
          "label",
          { className: "sjr-notify-toggle" },
          e("input", {
            type: "checkbox",
            role: "switch",
            checked: t.quiet.enabled,
            disabled: n,
            "aria-label": "启用免打扰",
            onChange: (d) => j("enabled", d.target.checked),
          }),
        ),
        e("input", {
          type: "time",
          value: t.quiet.start,
          disabled: n || !t.quiet.enabled,
          "aria-label": "免打扰开始",
          onChange: (d) => j("start", d.target.value),
        }),
        e("span", null, "至"),
        e("input", {
          type: "time",
          value: t.quiet.end,
          disabled: n || !t.quiet.enabled,
          "aria-label": "免打扰结束",
          onChange: (d) => j("end", d.target.value),
        }),
      ),
    ),
    quietInvalid
      ? e(
          "p",
          { className: "sjr-field-note warn", role: "status" },
          "免打扰开始与结束时间不能相同，当前时间修改未保存；其他设置仍会立即生效。",
        )
      : null,
    e(
      "details",
      { className: "sjr-notification-advanced" },
      e(
        "summary",
        null,
        "高级设置",
        e(re, { name: "chevron", size: 13, "aria-hidden": !0 }),
      ),
      e(
        be,
        {
          title: "最短耗时",
          detail: "低于该时长的任务不推送",
        },
        e(
          "select",
          {
            className: "sjr-select",
            value: curMin,
            disabled: n,
            "aria-label": "完成推送耗时门槛",
            onChange: (d) =>
              v({ ...t, minDurationSeconds: Number(d.target.value) }),
          },
          [
            [15, "15 秒（推荐）"],
            [60, "60 秒"],
            [0, "不限"],
          ].map(([d, lbl]) => e("option", { key: d, value: d }, lbl)),
        ),
      ),
      e(
        be,
        { title: "推送通道",detail:"优先组只发一个可用账号。选为同时推送的账号会另收一份。" },
        e(
          "select",
          {
            className: "sjr-select",
            value: curMode,
            disabled: n,
            "aria-label": "多端路由策略",
            onChange: (d) => v({ ...t, multiChannelMode: d.target.value }),
          },
          e("option", { value: "primary-fallback" }, "微信优先，失败时改用 QQ"),
          e("option", { value: "all" }, "此账号同时推送"),
        ),
      ),
      e(
        be,
        { title: "合并间隔" },
        e(
          "select",
          {
            className: "sjr-select",
            "data-width": "compact",
            value: t.mergeSeconds,
            disabled: n,
            "aria-label": "进展合并间隔",
            onChange: (d) => v({ ...t, mergeSeconds: Number(d.target.value) }),
          },
          [0, 30, 60, 120].map((d) =>
            e("option", { key: d, value: d }, d ? `${d} 秒` : "不合并"),
          ),
        ),
      ),
      e(
        be,
        {
          title: "通知类型",
        },
        e(
          "div",
          { className: "sjr-event-options" },
          evItems.map(([d, b]) =>
            e(
              "label",
              { key: d },
              e("input", {
                type: "checkbox",
                checked: w[d],
                disabled: n,
                "aria-label": `${b}通知`,
                onChange: (N) =>
                  v({ ...t, events: { ...w, [d]: N.target.checked } }),
              }),
              b,
            ),
          ),
        ),
      ),
    ),
  );
}
function fa({ bot: r, action: a, busy: n, openSession: s }) {
  let [cf, setCf] = React.useState(null);
  let [i, o] = React.useState(null),
    [t, l] = React.useState(!1),
    [f, u] = React.useState(""),
    m = React.useMemo(
      () => ({ channel: r.channel, botId: r.botId }),
      [r.channel, r.botId],
    ),
    w = React.useCallback(async () => {
      let b = await a("session.list", m);
      if (b) (o(b), l(!1));
      else l(!0);
    }, [a, m]);
  React.useEffect(() => {
    w();
  }, [w]);
  let v = () => {
      setCf({
        text: "后续消息将新建 DSH 会话；原会话和历史都会保留。继续吗？",
        confirmLabel: "新建会话",
        onConfirm: async () => {
          if (await a("bot.new-conversation", m)) await w();
        },
      });
    },
    j = (b) => {
      setCf({
        text: "将本人私聊绑定到所选 DSH 会话？后续消息会使用该会话的已有上下文，原会话不会删除。",
        confirmLabel: "确认绑定",
        onConfirm: async () => {
          if (
            await a("session.bind", {
              ...m,
              sessionId: b.sessionId,
              confirm: !0,
            })
          )
            await w();
        },
      });
    },
    c = f.trim().toLocaleLowerCase(),
    sessList = Array.isArray(i?.sessions) ? i.sessions : [],
    d = c
      ? sessList.filter((b) =>
          `${b.title ?? ""} ${b.sessionId}`.toLocaleLowerCase().includes(c),
        )
      : sessList;
  return e(
    React.Fragment,
    null,
    e(
      be,
      {
        title: "本人私聊",
        detail: i?.needsAdoption
          ? "工作区已变更，请重新选择会话"
          : i?.current?.sessionId
            ? `当前会话：${i.current.sessionId}`
            : "收到消息时自动新建会话",
      },
      e(O, { disabled: n, onClick: v }, "新建会话"),
    ),
    e(ConfirmBar, { confirm: cf, busy: n, onCancel: () => setCf(null) }),
    e(
      "div",
      { className: "sjr-section-heading", style: { marginTop: 16 } },
      e("h3", null, "当前工作区的 DSH 会话"),
      e(A, { disabled: n, onClick: w }, "刷新"),
    ),
    sessList.length >= 5
      ? e(
          "div",
          { style: { marginBottom: 10 } },
          e("input", {
            className: "sjr-input",
            value: f,
            onChange: (b) => u(b.target.value),
            placeholder: "搜索会话标题或 ID…",
            "aria-label": "搜索会话",
          }),
        )
      : null,
    t
      ? e(W, { kind: "error" }, "会话列表暂时不可用，请检查 DSH 连接后重试。")
      : null,
    !i && !t ? e("p", { className: "sjr-muted" }, "正在读取会话…") : null,
    i && !sessList.length
      ? e("p", { className: "sjr-muted" }, "当前工作区没有可绑定的会话。")
      : null,
    i && sessList.length && !d.length
      ? e("p", { className: "sjr-muted" }, "没有匹配的会话。")
      : null,
    d.map((b) =>
      e(
        "div",
        { className: "sjr-session-row", key: b.sessionId },
        e(
          "div",
          null,
          e("strong", null, b.title || "未命名会话"),
          e(
            "p",
            { className: "sjr-hint" },
            `${b.sessionId}${b.time ? ` · ${ie(b.time)}` : ""}`,
          ),
        ),
        e(
          "div",
          { className: "sjr-actions" },
          typeof s === "function"
            ? e(
                A,
                {
                  disabled: n,
                  onClick: () => {
                    try {
                      s(b.sessionId);
                    } catch {}
                  },
                },
                "打开",
              )
            : null,
          e(
            O,
            {
              disabled:
                n || (i.current?.sessionId === b.sessionId && !i.needsAdoption),
              onClick: () => j(b),
            },
            i.current?.sessionId === b.sessionId && !i.needsAdoption
              ? "当前会话"
              : "绑定",
          ),
        ),
      ),
    ),
  );
}
function zr({
  bot: r,
  initialTab: a = "general",
  action: n,
  busy: s,
  onBack: i,
  businessStatus: bs,
  openSession: l,
  onReview: review,
  modelCatalog: mc,
  presetCatalog: pc,
  onToast: ot,
}) {
  let [f, u] = React.useState(a),
    m = [
      ["general", "通用"],
      ["notifications", "主动通知"],
      ["sessions", "会话"],
      ["activity", "记录"],
    ];
  return e(
    React.Fragment,
    null,
    e(
      "div",
      { className: "sjr-subpage-head" },
      e(
        "button",
        { type: "button", className: "sjr-back", onClick: i },
        e(re, { name: "chevronLeft", size: 13, "aria-hidden": !0 }),
        `返回${r.channel === "weixin" ? "微信" : "QQ"}机器人`,
      ),
      e("span", { className: "sjr-subpage-sep", "aria-hidden": !0 }, "/"),
      e(
        "div",
        { className: "sjr-details-title" },
        e("h2", null, `${r.alias} · 更多设置`),
      ),
    ),
    e(Qe, {
      id: "sjr-bot-tab",
      label: "机器人设置",
      items: m,
      value: f,
      onChange: u,
    }),
    e(
      "section",
      {
        id: "sjr-bot-tab-panel",
        className: "sjr-settings-panel",
        role: "tabpanel",
        "aria-labelledby": `sjr-bot-tab-${f}`,
      },
      f === "general"
        ? e(ca, {
            bot: r,
            action: n,
            busy: s,
            onBack: i,
            onTab: u,
            modelCatalog: mc,
            presetCatalog: pc,
            onToast: ot,
          })
        : null,
      f === "notifications"
        ? e(ua, {
            bot: r,
            action: n,
            busy: s,
            businessStatus: bs,
            onToast: ot,
          })
        : null,
      f === "sessions"
        ? e(fa, { bot: r, action: n, busy: s, openSession: l })
        : null,
      f === "activity"
        ? e(Ja, {
            bot: r,
            action: n,
            busy: s,
            onReview: review,
            openSession: l,
            onSessions: () => u("sessions"),
          })
        : null,
    ),
  );
}

export {
  fa,
  hr,
  hr as AccountCard,
  ua,
  ua as ChannelPanel,
  zr,
  zr as QuickSetupView,
};
