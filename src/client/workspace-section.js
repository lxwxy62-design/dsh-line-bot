/**
 * Shared workspace selector, session adoption modal & onboarding wizard
 */
import * as React from "react";
import {
  A,
  ConfirmBar,
  Ie,
  O,
  Ue,
  W,
  compactPath,
  copyTextSafe,
  ie,
  isImeComposing,
  qe,
  re,
} from "./ui-primitives.js";
import { xr, needsWeixinAuth, canActivateWeixin } from "./qr-connect.js";
import { wr } from "./account-config.js";

const e = React.createElement;
function Qe({ id: r, label: a, items: n, value: s, onChange: i }) {
  return e(
    "div",
    {
      className: "sjr-tabs",
      role: "tablist",
      "aria-label": a,
      "data-sjr-tabs": r === "sjr-bot-tab" ? "bot-settings" : void 0,
      onKeyDown: (t) => {
        let l = n.findIndex(([u]) => u === s),
          f =
            t.key === "Home"
              ? 0
              : t.key === "End"
                ? n.length - 1
                : t.key === "ArrowRight"
                  ? (l + 1) % n.length
                  : t.key === "ArrowLeft"
                    ? (l + n.length - 1) % n.length
                    : null;
        if (f === null) return;
        (t.preventDefault(),
          i(n[f][0]),
          t.currentTarget.querySelectorAll('[role="tab"]')[f]?.focus());
      },
    },
    n.map(([t, l]) =>
      e(
        "button",
        {
          type: "button",
          role: "tab",
          className: "sjr-tab",
          key: t,
          id: `${r}-${t}`,
          "aria-selected": s === t,
          "aria-controls": `${r}-panel`,
          tabIndex: s === t ? 0 : -1,
          onClick: () => i(t),
        },
        l,
      ),
    ),
  );
}
function be({ title: r, detail: a, children: n }) {
  return e(
    "div",
    { className: "sjr-row" },
    e(
      "div",
      { className: "sjr-row-copy" },
      e("strong", null, r),
      a ? e("p", null, a) : null,
    ),
    n,
  );
}
function ca({
  bot: r,
  action: a,
  busy: n,
  onBack: s,
  modelCatalog: mc,
  presetCatalog: pc,
  onToast: ot,
}) {
  let [cf, setCf] = React.useState(null);
  let [i, o] = React.useState(r.alias),
    [t, l] = React.useState(r.promptPrefix ?? ""),
    aliasDirtyRef = React.useRef(!1),
    aliasSeqRef = React.useRef(0),
    prefixDirtyRef = React.useRef(!1),
    prefixSeqRef = React.useRef(0);
  (React.useEffect(() => {
    if (!aliasDirtyRef.current) o(r.alias);
  }, [r.alias]),
    React.useEffect(() => {
      if (!prefixDirtyRef.current) l(r.promptPrefix ?? "");
    }, [r.promptPrefix]));
  let f = { channel: r.channel, botId: r.botId },
    u = async () => {
      if (r.enabled) {
        setCf({
          text: "暂停连接可能中止正在处理的消息。确定暂停此机器人吗？",
          confirmLabel: "暂停连接",
          danger: !0,
          onConfirm: () => a("bot.enabled", { ...f, enabled: !1 }),
        });
        return;
      }
      await a("bot.enabled", { ...f, enabled: !0 });
    },
    m = () => {
      setCf({
        text: "移除此机器人会断开连接并关闭主动通知与定时提醒；已经创建的 DSH 会话会保留。确定移除吗？",
        confirmLabel: "确定移除",
        danger: !0,
        onConfirm: async () => {
          if (await a("bot.remove", { ...f, confirm: !0 })) s();
        },
      });
    },
    skipAliasBlurRef = React.useRef(!1),
    saveAlias = async () => {
      const next = i.trim();
      if (next === r.alias) return;
      const seq = ++aliasSeqRef.current;
      const ok = await a("bot.alias", { ...f, alias: next });
      if (seq !== aliasSeqRef.current) return;
      if (ok) {
        aliasDirtyRef.current = !1;
        o(next || (r.channel==="weixin"?"微信机器人":"QQ 机器人"));
        ot?.({ text: "备注已保存", tone: "neutral" });
      } else if (!aliasDirtyRef.current) {
        o(r.alias);
      }
    },
    savePrefix = async (nextVal, msg) => {
      const seq = ++prefixSeqRef.current;
      const ok = await a("bot.prompt-prefix", { ...f, promptPrefix: nextVal });
      if (seq !== prefixSeqRef.current) return;
      if (ok) {
        prefixDirtyRef.current = !1;
        ot?.({ text: msg, tone: "neutral" });
      } else if (!prefixDirtyRef.current) {
        l(r.promptPrefix??"");
      }
    };
  return e(
    React.Fragment,
    null,
    e(
      "section",
      {
        className: "sjr-settings-group",
        "aria-labelledby": "sjr-settings-group-basic",
      },
      e(
        "h3",
        {
          className: "sjr-settings-group-title",
          id: "sjr-settings-group-basic",
        },
        "基础与模型",
      ),
      e(
        be,
        { title: "本机备注" },
        e(
          "div",
          { className: "sjr-row-control" },
          e("input", {
            className: "sjr-input",
            value: i,
            maxLength: 120,
            placeholder: "输入备注（回车或失焦自动保存）",
            onChange: (w) => {
              aliasDirtyRef.current = w.target.value.trim() !== r.alias;
              o(w.target.value);
            },
            onBlur: () => {
              if (skipAliasBlurRef.current) {
                skipAliasBlurRef.current = !1;
                return;
              }
              if (!n && i.trim() !== r.alias) void saveAlias();
            },
            onKeyDown: (w) => {
              if (isImeComposing(w)) return;
              if (w.key === "Enter" && !n && i.trim() !== r.alias) {
                skipAliasBlurRef.current = !0;
                void saveAlias();
                w.currentTarget.blur();
              } else if (w.key === "Escape") {
                skipAliasBlurRef.current = !0;
                aliasDirtyRef.current = !1;
                o(r.alias);
                w.currentTarget.blur();
              }
            },
            "data-sjr-field": "alias",
            "aria-label": "机器人备注",
          }),
        ),
      ),
      e(
        be,
        { title: "默认模型与预设" },
        e(wr, {
          bot: r,
          busy: n,
          action: a,
          modelCatalog: mc,
          presetCatalog: pc,
        }),
      ),
      e(
        "details",
        { className: "sjr-prompt-fold" },
        e(
          "summary",
          null,
          e("span", { className: "sjr-prompt-fold-title" }, "预设前置词"),
          e(
            "span",
            {
              className: "sjr-prompt-fold-value",
              "data-empty": t.trim() ? void 0 : "true",
              title: t.trim() ? t.trim() : void 0,
            },
            t.trim() ? t.trim().replace(/\s+/g, " ") : "未设置",
          ),
          e(re, { name: "chevron", size: 13, "aria-hidden": !0 }),
        ),
        e(
          "div",
          { className: "sjr-prompt-fold-body" },
          e(
            "div",
            { className: "sjr-reminder-presets" },
            Ue.map(([w, v]) =>
              e(
                "button",
                {
                  type: "button",
                  key: w,
                  className: "sjr-preset-chip",
                  "data-active": t.trim() === v || void 0,
                  disabled: n,
                  onClick: () => {
                    prefixDirtyRef.current = v.trim() !== (r.promptPrefix ?? "");
                    l(v);
                  },
                },
                w,
              ),
            ),
          ),
          e("textarea", {
            className: "sjr-input",
            rows: 3,
            maxLength: 1000,
            disabled: n,
            value: t,
            placeholder:
              "例如：始终先给结论，再列最多 3 条要点（Ctrl+Enter 保存）…",
            "aria-label": "预设前置词",
            onChange: (w) => {
              prefixDirtyRef.current = w.target.value.trim() !== (r.promptPrefix ?? "");
              l(w.target.value);
            },
            onKeyDown: (w) => {
              if (
                !isImeComposing(w) &&
                (w.ctrlKey || w.metaKey) &&
                w.key === "Enter" &&
                !n &&
                t.trim() !== (r.promptPrefix ?? "")
              )
                (w.preventDefault(), void savePrefix(t.trim(), "前置词已保存"));
            },
          }),
          e(
            "div",
            { className: "sjr-actions" },
            e(
              O,
              {
                kind: "primary",
                disabled: n || t.trim() === (r.promptPrefix ?? ""),
                onClick: () => void savePrefix(t.trim(), "前置词已保存"),
              },
              "保存前置词",
            ),
            t.trim()
              ? e(
                  O,
                  {
                    disabled: n,
                    onClick: () => {
                      if ((l(""), r.promptPrefix))
                        void savePrefix("", "前置词已清空");
                    },
                  },
                  "清空",
                )
              : null,
          ),
        ),
      ),
    ),
    e(
      "section",
      {
        className: "sjr-settings-group",
        "aria-labelledby": "sjr-settings-group-behavior",
      },
      e(
        "h3",
        {
          className: "sjr-settings-group-title",
          id: "sjr-settings-group-behavior",
        },
        "行为偏好",
      ),
      e(
        be,
        {
          title: "静默后台会话",
          detail: "新会话不在侧边栏显示",
        },
        e(
          "label",
          { className: "sjr-notify-toggle" },
          e("input", {
            type: "checkbox",
            role: "switch",
            checked: Boolean(r.hiddenSession),
            disabled: n,
            "aria-label": "静默后台会话",
            onChange: (w) =>
              a("bot.hidden-session", {
                ...f,
                hiddenSession: Boolean(w.target.checked),
              }),
          }),
        ),
      ),
      e(
        be,
        {
          title: "长回复转 .md 附件",
          detail: "超过 1800 字时附摘要发送",
        },
        e(
          "label",
          { className: "sjr-notify-toggle" },
          e("input", {
            type: "checkbox",
            role: "switch",
            checked: Boolean(r.longReplyAsFile),
            disabled: n,
            "aria-label": "长回复转 .md 附件",
            onChange: (w) =>
              a("bot.long-reply-file", {
                ...f,
                longReplyAsFile: Boolean(w.target.checked),
              }),
          }),
        ),
      ),
    ),
    e(
      "section",
      {
        className: "sjr-settings-group",
        "aria-labelledby": "sjr-settings-group-connection",
      },
      e(
        "h3",
        {
          className: "sjr-settings-group-title",
          id: "sjr-settings-group-connection",
        },
        "连接与危险操作",
      ),
      r.lastConnectedAt || r.reconnectFailures ? e("p",{className:"sjr-hint sjr-connection-meta"},
        [r.lastConnectedAt?"上次连接 "+ie(r.lastConnectedAt):"",
         r.lastResumedAt?"最近恢复 "+ie(r.lastResumedAt):"",
         r.reconnectFailures?"连续失败 "+r.reconnectFailures+" 次":""].filter(Boolean).join(" · ")):null,
      e(
        be,
        {
          title: "连接管理",
          detail: needsWeixinAuth(r)
            ? "微信授权不可用，请返回账号卡重新扫码接入"
            : r.ownerBound
            ? "已绑定本人私聊权限"
            : "等待首次私聊确认本人",
        },
        e(
          "div",
          { className: "sjr-actions" },
          e(
            O,
            { disabled: n, onClick: u },
            r.enabled ? "暂停连接" : "连接机器人",
          ),
          r.enabled && !needsWeixinAuth(r) ? e(O, {disabled:n,onClick:()=>a("bot.reconnect",{...f,force:true})},"强制重连"):null,
        ),
      ),
      e(
        be,
        {
          title: "移除机器人",
          detail: "移除后需重新扫码；已创建的 DSH 会话保留",
        },
        e(
          "button",
          {
            type: "button",
            className: "sjr-danger-link",
            disabled: n,
            onClick: m,
          },
          "移除",
        ),
      ),
    ),
    e(ConfirmBar, { confirm: cf, busy: n, onCancel: () => setCf(null) }),
  );
}

function oa({
  bot: r,
  busy: a,
  action: n,
  pickDirectory: s,
  defaultWorkspace: o,
  candidateWorkspaces: t = [],
  shared: sharedWorkspaceEditor = !1,
  affectedBots=[],
  readOnly: readOnlyWorkspace = !1,
  available: workspaceAvailable,
  onToast: ot,
}) {
  let [l, f] = React.useState(!1),
    [u, m] = React.useState(r.workspace ?? ""),
    [cp, setCp] = React.useState(!1),
    [cf, setCf] = React.useState(null),
    cpTimer = React.useRef(null),
    pathRef = React.useRef(u);
  pathRef.current = u;
  React.useEffect(() => () => clearTimeout(cpTimer.current), []);
  React.useEffect(() => {
    if (!l) (m(r.workspace ?? ""), setCf(null));
  }, [r.workspace, l]);
  let updateDraftPath = (next) => {
      m(next);
      setCf(null);
    },
    w = async () => {
      try {
        let d = await s?.();
        if (typeof d === "string") updateDraftPath(d);
      } catch {}
    },
    v = () => {
      let d = u.trim();
      if (!d || (d === r.workspace && workspaceAvailable !== !1)) {
        f(!1);
        setCf(null);
        return;
      }
      setCf({
        text: sharedWorkspaceEditor
          ? `将微信和 QQ 切换至「${d}」。原会话和文件保留在原目录，后续任务使用新工作区。` +
            affectedBots
              .map(
                (b) =>
                  b.alias +
                  "（" +
                  (b.currentSessionTitle ||
                    (b.currentSessionId ? "已绑定会话" : "未绑定")) +
                  "）",
              )
              .join("、")
          : `更换工作区至「${d}」会保留原有 DSH 会话。后续消息需新建或选择会话。继续吗？`,
        confirmLabel: "确认更换",
        onConfirm: async () => {
          if (pathRef.current.trim() !== d) return;
          let method = sharedWorkspaceEditor
              ? "channel.default-workspace"
              : "bot.workspace",
            params = sharedWorkspaceEditor
              ? { channel: "weixin", workspace: d }
              : { channel: r.channel, botId: r.botId, workspace: d };
          if (await n(method, params)) (f(!1), setCf(null));
        },
      });
    },
    j = [];
  for (let d of [o, ...t]) {
    if (
      typeof d === "string" &&
      d.trim() &&
      !j.some((b) => b.toLowerCase() === d.trim().toLowerCase())
    )
      j.push(d.trim());
    if (j.length >= 5) break;
  }
  let c = (d) =>
    Boolean(o && d && o.trim().toLowerCase() === d.trim().toLowerCase());
  return e(
    "div",
    { className: "sjr-field sjr-workspace" },
    e(
      "div",
      { className: "sjr-workspace-row" },
      e(
        "span",
        { className: "sjr-workspace-icon", "aria-hidden": !0 },
        e(re, { name: "folder", size: 16 }),
      ),
      e(
        "div",
        {
          className: "sjr-workspace-copy",
          title: sharedWorkspaceEditor
            ? "工作区目录"
            : r.configuredWorkspace && r.configuredWorkspace !== r.workspace
              ? `新建会话默认目录：${r.configuredWorkspace}`
              : void 0,
        },
        sharedWorkspaceEditor
          ? null
          : e(
              "div",
              { className: "sjr-workspace-head" },
              e("span", { className: "sjr-label" }, "会话工作区"),
            ),
        e(
          "span",
          { className: "sjr-path", title: r.workspace || "" },
          compactPath(r.workspace),
        ),
      ),
      e(
        "div",
        { className: "sjr-actions" },
        r.workspace
          ? e(
              A,
              {
                className: "sjr-copy-btn",
                "data-copied": cp || void 0,
                onClick: async () => {
                  if (await copyTextSafe(r.workspace)) {
                    clearTimeout(cpTimer.current);
                    setCp(!0);
                    cpTimer.current = setTimeout(() => setCp(!1), 1600);
                  } else {
                    ot?.({ text: "复制失败，请手动选中路径复制", tone: "error" });
                  }
                },
                "aria-label": `复制 ${r.alias} 工作区路径`,
              },
              cp ? "已复制" : "复制",
            )
          : null,
        readOnlyWorkspace
          ? null
          : e(
              A,
              { disabled: a || l, onClick: () => f(!0) },
              sharedWorkspaceEditor ? "修改目录" : "修改",
            ),
      ),
    ),
    sharedWorkspaceEditor && workspaceAvailable === !1
      ? e(
          W,
          { kind: "warning" },
          "当前目录不可访问。可在修改时选择默认工作区 line bot。",
        )
      : null,
    l
      ? e(
          React.Fragment,
          null,
          e(
            "div",
            { className: "sjr-edit-row" },
            e("input", {
              className: "sjr-input",
              value: u,
              onChange: (d) => updateDraftPath(d.target.value),
              onKeyDown: (d) => {
                if (isImeComposing(d)) return;
                if (d.key === "Enter") v();
                if (d.key === "Escape")
                  (updateDraftPath(r.workspace ?? ""), f(!1));
              },
              "aria-label": `${r.alias}工作区路径`,
            }),
            e(O, { disabled: a, onClick: w }, "选择目录"),
            e(O, { kind: "primary", disabled: a, "data-busy": a ? "true" : void 0, onClick: v }, "保存"),
            e(
              O,
              {
                disabled: a,
                onClick: () => {
                  (updateDraftPath(r.workspace ?? ""), f(!1));
                },
              },
              "取消",
            ),
          ),
          e(ConfirmBar, { confirm: cf, busy: a, onCancel: () => setCf(null) }),
          j.length > 0
            ? e(
                "div",
                { className: "sjr-workspace-quick" },
                j.map((d) =>
                  e(
                    "button",
                    {
                      type: "button",
                      key: d,
                      className: "sjr-preset-chip",
                      "data-active":
                        u.trim().toLowerCase() === d.toLowerCase() || void 0,
                      disabled: a,
                      title: d,
                      onClick: () => updateDraftPath(d),
                    },
                    c(d) ? `默认 · ${Ie(d)}` : Ie(d),
                  ),
                ),
              )
            : null,
        )
      : null,
  );
}
function da({
  bot: r,
  value: a,
  onSettings: n,
  onSessions: s,
  action: i,
  busy: o,
}) {
  let t = {
      observed: "收到过本人消息",
      waiting: "等待首次消息",
      unavailable: "暂不可用",
    },
    l = xr(r, a),
    f = () =>
      l.action === "sessions"
        ? s()
        : l.action === "reconnect"
          ? i("bot.reconnect", { channel: r.channel, botId: r.botId })
          : n(l.action === "notifications" ? "notifications" : "general");
  return e(
    "div",
    { className: "sjr-diagnostic", role: "status" },
    e(
      "div",
      { className: "sjr-activity-heading" },
      e("strong", null, "只读检查 · 不发送消息"),
    ),
    e(
      "div",
      { className: "sjr-checks" },
      e(
        "div",
        { className: "sjr-check" },
        e("span", null, "平台连接"),
        e("strong", null, qe[a.connection] ?? "状态未知"),
      ),
      e(
        "div",
        { className: "sjr-check" },
        e("span", null, "消息接收"),
        e("strong", null, t[a.inbound] ?? "未知"),
      ),
      e(
        "div",
        { className: "sjr-check" },
        e("span", null, "DSH 会话接口"),
        e("strong", null, a.harness === "ready" ? "可用" : "暂不可用"),
      ),
      e(
        "div",
        { className: "sjr-check" },
        e("span", null, "外部业务 IPC"),
        e(
          "strong",
          null,
          a.businessSourceKnown !== !0
            ? "待确认"
            : a.business === "enabled"
              ? "已授权"
              : a.business === "unavailable"
                ? "服务异常"
                : "未启用（不影响私聊与提醒）",
        ),
      ),
      e(
        "div",
        { className: "sjr-check" },
        e("span", null, "通知开关"),
        e(
          "strong",
          null,
          {
            enabled: "已开启",
            disabled: "已关闭",
            "binding-changed": "绑定待确认",
            unknown: "待确认",
          }[a.notificationSwitch] ?? "待确认",
        ),
      ),
      r.channel === "weixin"
        ? e(
            "div",
            { className: "sjr-check" },
            e("span", null, "本人微信会话"),
            e(
              "strong",
              null,
              needsWeixinAuth(r) ? "需重新接入" : a.ownerConversationReady === !0
                ? "可用于投递"
                : a.ownerConversationReady === !1
                  ? "等待建立"
                  : "待确认",
            ),
          )
        : null,
    ),
    l
      ? e(
          "div",
          { className: "sjr-diagnostic-next" },
          e("span", null, l.text),
          l.action ? e(A, { disabled: o, onClick: f }, l.label) : null,
        )
      : null,
    e("p", { className: "sjr-hint" }, `检查时间：${ie(a.checkedAt)}。`),
  );
}
function pa({ bot: r, busy: a, action: n }) {
  let s = r.notifications;
  if (!s) return null;
  let i = Boolean(s.bound && s.enabled),
    o = s.quiet ?? { enabled: !1, start: "22:00", end: "08:00" },
    hh = /^(?:[01]\d|2[0-3]):[0-5]\d$/u,
    qs = typeof o.start === "string" && hh.test(o.start) ? o.start : "22:00",
    qe =
      typeof o.end === "string" && hh.test(o.end) && o.end !== qs
        ? o.end
        : qs === "08:00"
          ? "09:00"
          : "08:00",
    ms = [0, 30, 60, 120].includes(s.mergeSeconds) ? s.mergeSeconds : 0,
    mds = [0, 15, 60].includes(s.minDurationSeconds)
      ? s.minDurationSeconds
      : 15,
    mcm = s.multiChannelMode === "all" ? "all" : "primary-fallback",
    ev =
      s.events && typeof s.events === "object" && !Array.isArray(s.events)
        ? s.events
        : void 0,
    base = {
      channel: r.channel,
      botId: r.botId,
      mergeSeconds: ms,
      minDurationSeconds: mds,
      multiChannelMode: mcm,
      ...(ev ? { events: ev } : {}),
    },
    t = () =>
      void n("notification.settings", {
        ...base,
        enabled: !0,
        confirmBinding: !0,
        quiet: { start: qs, end: qe, enabled: o.enabled === !0 },
      });
  return e(
    "div",
    { className: "sjr-quick-notify" },
    e(
      "span",
      { className: "sjr-notify-copy" },
      e("span", null, "主动通知"),
      !s.enabled
        ? e("small", null, "已关闭")
        : needsWeixinAuth(r)
          ? e("small", { className: "warn" }, "需重新接入")
          : !s.bound
          ? e("small", null, "需确认工作区绑定")
          : canActivateWeixin(r)
            ? e(
                "small",
                {
                  className: "warn",
                  title:
                    "已开启；请先在手机给机器人发送一条私聊消息以激活主动通知",
                },
                "已开启 · 待激活",
              )
            : e("small", null, r.state === "connected" ? "已开启 · 推送桌面任务状态" : "已开启 · 未连接"),
    ),
    e(
      "div",
      { className: "sjr-quick-notify-controls" },
      i && Boolean(o.enabled)
        ? e(
            "button",
            {
              type: "button",
              className: "sjr-quiet-chip",
              "aria-pressed": !0,
              disabled: a,
              title: `免打扰已开启（北京时间 ${qs}–${qe} 期间暂停主动通知），点击关闭`,
              onClick: () =>
                void n("notification.settings", {
                  ...base,
                  enabled: !0,
                  confirmBinding: !1,
                  quiet: { start: qs, end: qe, enabled: !1 },
                }),
            },
            `免打扰 ${qs}–${qe} · 已开`,
          )
        : null,
      s.enabled && !s.bound
        ? e(
            "button",
            {
              type: "button",
              className: "sjr-preset-chip",
              disabled: a,
              onClick: t,
              title: "确认绑定当前工作区",
            },
            "确认绑定",
          )
        : null,
      e(
        "label",
        { className: "sjr-notify-toggle" },
        e("input", {
          type: "checkbox",
          role: "switch",
          checked: i,
          disabled: a,
          "aria-label": `${r.alias}主动通知`,
          onChange: (l) =>
            n("notification.settings", {
              ...base,
              enabled: l.target.checked,
              confirmBinding: !1,
              quiet: { start: qs, end: qe, enabled: o.enabled === !0 },
            }),
        }),
      ),
    ),
    s.enabled && s.bound && canActivateWeixin(r)
      ? e(
          "p",
          { className: "sjr-notify-activate-hint" },
          "用手机微信给机器人发任意消息即可激活推送",
        )
      : null,
  );
}

export { Qe, be, ca, da, oa, pa };
