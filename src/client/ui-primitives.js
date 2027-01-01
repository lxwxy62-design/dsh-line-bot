/**
 * Shared UI primitives, SVG channel icons, ConfirmBar & abortable async helper
 */
import * as React from "react";

const e = React.createElement;

function O({ children: r, kind: a = "", className: n = "", ...s }) {
  return e(
    "button",
    { type: "button", ...s, className: `sjr-button ${a} ${n}`.trim() },
    r,
  );
}
function A({ children: r, className: n = "", ...a }) {
  return e("button", { type: "button", ...a, className: `sjr-link ${n}`.trim() }, r);
}
function W({ children: r, kind: a = "alert" }) {
  return r
    ? e(
        "div",
        { className: `sjr-${a}`, role: a === "error" ? "alert" : "status" },
        r,
      )
    : null;
}

var WEIXIN_ICON_COLOR = "#248c59",
  QQ_ICON_COLOR = "#3b74d9",
  Le =
    "M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z",
  Ve =
    "M21.395 15.035a40 40 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a39 39 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673";
function Oe({ size: r = 18, ...a }) {
  return e(
    "svg",
    {
      width: r,
      height: r,
      viewBox: "0 0 24 24",
      "aria-hidden": !0,
      focusable: !1,
      ...a,
    },
    e("path", { "data-weixin-body": "", fill: WEIXIN_ICON_COLOR, d: Le }),
  );
}
function Me({ size: r = 18, ...a }) {
  return e(
    "svg",
    {
      width: r,
      height: r,
      viewBox: "0 0 24 24",
      "aria-hidden": !0,
      focusable: !1,
      ...a,
    },
    e("path", { "data-qq-body": "", fill: QQ_ICON_COLOR, d: Ve }),
  );
}
var pr = {
  chat: [
    "M4 3h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H9l-5 4v-4a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z",
    "M6 8h8M6 12h5",
  ],
  sliders: [
    "M4 6h7M15 6h5M4 12h2M10 12h10M4 18h10M18 18h2",
    "M11 3v6M6 9v6M14 15v6",
  ],
  plus: ["M12 5v14M5 12h14"],
  scan: [
    "M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5",
    "M7 7h3v3H7ZM14 7h3v3h-3ZM7 14h3v3H7ZM14 14h3v3h-3Z",
  ],
  check: ["m5 12 4 4L19 6"],
  chevron: ["m8 10 4 4 4-4"],
  chevronLeft: ["m14 8-4 4 4 4"],
  chevronRight: ["m10 8 4 4-4 4"],
  close: ["M6 6l12 12M18 6 6 18"],
  folder: ["M3 6h6l2 2h10v11H3V6Z", "M3 6V4h6l2 2"],
  clock: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", "M12 7v5l3 2"],
  refresh: ["M20 12a8 8 0 1 1-2.6-5.9", "M20 4v4h-4"],
  copy: ["M9 9h10v10H9z", "M5 15V5h10"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
  bell: ["M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z", "M10 21h4"],
  bellOff: [
    "M6 16V11a6 6 0 0 1 9.3-5",
    "M18 11v5l1.5 2h-15L6 16",
    "M10 21h4",
    "M4 4l16 16",
  ],
  alert: ["M12 4 2.5 20h19L12 4Z", "M12 10v4M12 17.5v.5"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"],
  search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z", "m20 20-3.5-3.5"],
  // Settings-section glyph (was a separate 16x16 / stroke 1.2 svg in entry.js)
  channels: [
    "M4 4h10a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H9l-4 3v-3a3 3 0 0 1-3-3V7a3 3 0 0 1 2-3Z",
    "M11 13h5a3 3 0 0 1 3 3v3l3 2v-2a3 3 0 0 0 2-3v-2",
  ],
};
function re({ name: r = "chat", size: a = 18, ...n }) {
  if (r === "qq") return e(Me, { size: a, ...n });
  if (r === "weixin") return e(Oe, { size: a, ...n });
  return e(
    "svg",
    {
      width: a,
      height: a,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.75,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": !0,
      ...n,
    },
    (pr[r] ?? pr.chat).map((s, i) => e("path", { key: i, d: s })),
  );
}

function isImeComposing(ev) {
  return Boolean(
    ev?.nativeEvent?.isComposing || ev?.isComposing || ev?.keyCode === 229,
  );
}
function prefersReducedMotionNow() {
  try {
    if (
      typeof document !== "undefined" &&
      document.body?.getAttribute?.("data-dsh-claude-motion") === "reduced"
    )
      return !0;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return !0;
  } catch {}
  return !1;
}

/**
 * Transient toast host. Pure CSS + minimal JS: no animation library.
 * Keeps onDismiss in a ref so parent re-renders never reset the timer.
 * Hovering pauses the dismiss timer; the newest toast replaces older ones.
 */
function ToastHost({ toast: t, onDismiss: d }) {
  let paused = React.useRef(!1),
    timer = React.useRef(null),
    onDismissRef = React.useRef(d);
  onDismissRef.current = d;
  React.useEffect(() => {
    if (!t) return;
    paused.current = !1;
    let arm = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (!paused.current) onDismissRef.current?.();
      }, t.duration ?? 2600);
    };
    arm();
    return () => clearTimeout(timer.current);
  }, [t]);
  if (!t) return null;
  return e(
    "div",
    { className: "sjr-toast-host" },
    e(
      "div",
      {
        className: "sjr-toast",
        "data-tone": t.tone || "neutral",
        role: t.tone === "error" ? "alert" : "status",
        "aria-live": "polite",
        onMouseEnter: () => {
          paused.current = !0;
          clearTimeout(timer.current);
        },
        onMouseLeave: () => {
          paused.current = !1;
          timer.current = setTimeout(() => onDismissRef.current?.(), 1200);
        },
      },
      t.text,
    ),
  );
}

var activeConfirmStack = [];
function ConfirmBar({ confirm: c, busy: b, onCancel: k }) {
  const cancelBtnRef = React.useRef(null);
  const prevFocusRef = React.useRef(null);
  const tokenRef = React.useRef(null);
  const onCancelRef = React.useRef(k);
  const busyRef = React.useRef(b);
  const descId = React.useId();
  onCancelRef.current = k;
  busyRef.current = b;
  React.useEffect(() => {
    if (!c) return;
    const token = {};
    tokenRef.current = token;
    activeConfirmStack.push(token);
    try {
      const ae = typeof document !== "undefined" ? document.activeElement : null;
      if (ae && typeof ae.focus === "function") prevFocusRef.current = ae;
    } catch {}
    cancelBtnRef.current?.focus?.();
    const onKey = (ev) => {
      if (
        ev.key === "Escape" &&
        !isImeComposing(ev) &&
        !busyRef.current &&
        activeConfirmStack[activeConfirmStack.length - 1] === token
      ) {
        ev.stopPropagation?.();
        onCancelRef.current?.();
      }
    };
    const hasWin =
      typeof window !== "undefined" &&
      typeof window.addEventListener === "function";
    if (hasWin) window.addEventListener("keydown", onKey);
    return () => {
      if (hasWin) window.removeEventListener("keydown", onKey);
      const idx = activeConfirmStack.lastIndexOf(token);
      if (idx >= 0) activeConfirmStack.splice(idx, 1);
      tokenRef.current = null;
      try {
        const prev = prevFocusRef.current;
        prevFocusRef.current = null;
        if (prev && prev.isConnected !== !1 && !prev.disabled && typeof prev.focus === "function") {
          prev.focus();
        } else if (typeof document !== "undefined") {
          const fallback = document.querySelector?.(".sjr-page button:not(:disabled), .sjr-page [tabindex]");
          if (fallback && typeof fallback.focus === "function") fallback.focus();
        }
      } catch {}
    };
  }, [c]);
  if (!c) return null;
  return e(
    "div",
    {
      className: "sjr-confirm-bar",
      role: "region",
      "aria-label": "操作确认",
      "aria-describedby": descId,
      "data-sjr-confirm": "true",
      "data-tone": c.danger ? "danger" : "neutral",
      onKeyDown: (ev) => {
        if (
          ev.key === "Escape" &&
          !isImeComposing(ev) &&
          !busyRef.current &&
          activeConfirmStack[activeConfirmStack.length - 1] === tokenRef.current
        ) {
          ev.stopPropagation?.();
          onCancelRef.current?.();
        }
      },
    },
    e("p", { id: descId }, c.text),
    e(
      "div",
      { className: "sjr-actions" },
      e(
        "button",
        { ref: cancelBtnRef, type: "button", className: "sjr-button", disabled: b, onClick: k },
        "取消",
      ),
      e(
        O,
        {
          kind: c.danger ? "danger" : "primary",
          disabled: b,
          "data-busy": b ? "true" : void 0,
          onClick: () => {
            let fn = c.onConfirm;
            k();
            return fn?.();
          },
        },
        c.confirmLabel || "确认",
      ),
    ),
  );
}

function ge(r, { signal: a, timeoutMs: n = 1e4 } = {}) {
  let s = AbortSignal.timeout(n),
    i = a ? AbortSignal.any([a, s]) : s;
  return new Promise((o, t) => {
    if (i.aborted) {
      t(i.reason);
      return;
    }
    let l = () => {
      (i.removeEventListener("abort", l), t(i.reason));
    };
    (i.addEventListener("abort", l, { once: !0 }),
      Promise.resolve()
        .then(() => {
          return (i.throwIfAborted(), r(i));
        })
        .then(
          (f) => {
            (i.removeEventListener("abort", l), o(f));
          },
          (f) => {
            (i.removeEventListener("abort", l), t(f));
          },
        ));
  });
}

var Ee = "1.1.6";
var Xe = 3;
var lr = Object.freeze({
  "workspace-missing": "当前工作区不可用，请在消息通道检查配置。",
  "workspace-changed-needs-adoption":
    "工作区已变更，请先在 DSH 中检查当前会话或新建会话。",
  "session-workspace-changed": "会话与工作区暂时无法核实，请先查看当前会话。",
  "session-archived": "当前会话已归档，请在 DSH 中查看。",
  "session-unreadable": "当前会话暂时无法读取，请在 DSH 中检查。",
  "session-not-found": "当前会话暂时不可用，请在 DSH 中检查。",
  "model-selection-unavailable": "当前模型设置暂不可用，请在消息通道检查。",
  "model-selection-mismatch": "当前模型设置未能确认，请在消息通道检查。",
  "harness-unavailable": "DSH 会话服务暂不可用，请检查状态。",
  "store-io-failed": "通道数据暂时无法读写，请检查磁盘和权限。",
  "store-backpressure": "待核对的消息较多，请先在消息通道检查。",
  "store-disappeared": "通道数据暂时不可访问，请检查状态。",
  "lease-lost": "通道正在恢复，请稍后检查状态。",
  "timeout-or-cancelled": "处理超时或已取消，请先查看当前会话。",
  "answer-empty": "会话没有返回完整回复，请先查看当前会话。",
  "assistant-outcome-unconfirmed":
    "本次处理结果未确认，请先查看 DSH 当前会话。",
  "model-service-failed": "模型服务暂时异常，请先查看 DSH 当前会话。",
  "reply-delivery-unknown": "回复是否送达未确认，请先核对，不会自动重发。",
  "interaction-failed": "会话交互未能确认，请先查看当前会话。",
  "operation-failed": "消息处理未完成，请在 DSH 的消息通道查看状态。",
});
function ra(r) {
  return typeof r === "string" && Object.hasOwn(lr, r) ? r : void 0;
}
function $e(r) {
  let a = ra(r);
  return a ? lr[a] : "";
}
var Ue = [
  [
    "精简结论",
    "请始终先给核心结论，再列最多 3 条关键要点，整体尽量控制在 150 字以内，适合手机快速阅读。",
  ],
  [
    "代码专家",
    "请以资深架构与全栈工程师视角回答：优先定位根因、给出可直接落地的修复方案与关键路径，少说客套话。",
  ],
  [
    "执行管家",
    "请像高效私人助理一样处理请求：明确下一步行动、时间节点与注意事项，信息齐全且已授权的任务直接推进。",
  ],
  [
    "中英双语",
    "重要专业术语保留英文原词，主体使用自然精炼的中文；若我发英文内容，请附上简明中文要点。",
  ],
  [
    "行动清单",
    "将复杂回复整理为结构化行动清单（核心结论 / 立即执行 / 后续跟进），每条保持简短清晰。",
  ],
];
var qe = {
    connected: "已连接",
    connecting: "连接中",
    failed: "连接异常",
    idle: "未连接",
    disabled: "已暂停",
  },
  or = {
    "workspace-missing": "请先选择有效工作区。",
    "workspace-invalid": "请输入有效的绝对路径。",
    "workspace-not-directory": "所选路径不是文件夹。",
    "workspace-changed-needs-adoption":
      "工作区已变更，原会话保留。请新建或选择该工作区的会话。",
    "qq-owner-missing": "缺少本人身份，请重新绑定。",
    "channel-paused": "机器人已暂停，请先启用连接。",
    "qq-owner-confirmation-required": "请确认填写的是本人的 OpenID。",
    "target-invalid": "请输入备注和有效的用户 ID。",
    "target-is-owner": "该账号已是默认接收人。",
    "target-duplicate": "该接收人已添加。",
    "target-capacity": "目标数量已达上限。",
    "target-stale": "目标已变化，请重新读取。",
    "target-confirmation-required": "账号或工作区已变化，请重新添加目标。",
    "qq-credentials-invalid": "请检查 AppID、AppSecret 和本人 OpenID。",
    "qq-not-connected": "QQ 尚未连接，请连接后重新确认。",
    "owner-conversation-not-ready":
      "请先在手机微信向机器人发送一条消息以建立本人会话。",
    "qq-delivery-unknown": "平台投递结果未确认，请查看手机是否已收到。",
    "account-or-workspace-changed": "账号或工作区已变化，请重新预览。",
    "credential-unavailable": "账号凭据不可用，请重新接入。",
    "credential-timeout": "读取账号凭据超时，正在尝试恢复。",
    "qq-gateway-error": "QQ 连接中断，正在尝试恢复。",
    "qq-gateway-ended": "QQ 连接已结束，正在尝试恢复。",
    "qq-connect-timeout": "QQ 连接超时，正在尝试恢复。",
    "qq-qr-invalid": "二维码生成失败，请重试。",
    "qq-scan-unavailable": "暂时无法生成 QQ 二维码，请重试。",
    "qq-scan-failed": "QQ 接入中断，请重新扫码。",
    "qq-save-failed": "账号保存未完成，请重试。",
    "qq-owner-not-provided": "未取得本人身份，请重新扫码。",
    "weixin-qr-unavailable": "暂时无法生成微信二维码，请重试。",
    "weixin-scan-failed": "微信接入中断，请重新扫码。",
    verify_code_blocked: "配对码验证次数过多，请重新扫码。",
    binded_redirect: "账号已在其他位置绑定，请重新扫码。",
    "weixin-network-error": "微信网络连接异常，正在尝试恢复。",
    "weixin-stale-token": "微信授权已失效，请重新扫码接入。",
    "business-ipc-unavailable": "业务通知暂不可用，请检查本机权限与连接状态。",
    "business-ipc-starting": "业务通知正在启动，微信和 QQ 可独立连接。",
    "reminder-invalid": "请检查提醒内容、时间和接收通道。",
    "reminder-recipient-invalid": "接收账号已变化，请刷新后重新选择。",
    "reminder-rebind-required": "接收账号已变化，请刷新后重新选择并保存。",
    "reminder-request-conflict": "该请求已变化，请刷新提醒列表后重新创建。",
    "reminder-capacity": "提醒数量已达上限，请清理已完成和已取消的记录。",
    "reminder-confirmation-required": "请确认后再清理提醒记录。",
    "reminder-record-invalid": "该提醒记录无法读取，请检查备份。",
    "reminder-not-found": "未找到该提醒，请刷新后查看。",
    "reply-delivery-unknown": "回复的投递结果未确认，可能已收到部分内容。",
    "session-busy": "该会话正在处理消息，请等任务完成后再切换。",
    "session-list-unavailable": "暂时无法读取 DSH 会话，请稍后重试。",
    "session-not-in-workspace": "该会话不可用或不属于当前工作区，请重新选择。",
    "preset-unavailable": "当前预设不可用，请刷新列表后重试。",
    "model-unavailable": "当前模型或思考强度不可用，请重新选择。",
    "store-io-failed": "状态存储读写失败，请检查磁盘空间和访问权限。",
    "store-backpressure":
      "待核对的消息过多，已暂停接收。请先核对并处理未确认记录。",
    "store-disappeared": "状态数据库不可访问，请检查数据位置。",
    "lease-lost": "通道所有权已失效，正在尝试恢复。",
    "review-stale": "记录状态已变化，请刷新后重新核对。",
    "backup-unavailable": "自动备份暂不可用，请检查本机目录权限和空间。",
    "backup-invalid": "备份文件无法通过校验，未执行恢复。",
    "backup-export-size":"此备份超过 64 MiB，可在本机恢复。",
    "backup-file-missing":"文件缺失",
    "backup-file-unavailable":"文件不可读或未通过权限验证",
    "workspace-active-task":"有任务待处理或待审批，请结束任务后切换共享工作区。",
    "weixin-account-mismatch":"本次扫码与所选微信账号不一致，原绑定未变。",
    "qq-permission-denied":"QQ 平台拒绝连接，请检查机器人权限后手动重连。",
    "backup-checksum-mismatch": "备份内容已变化，未执行恢复。",
    "backup-wrong-database":
      "该备份不属于当前状态数据库（仅支持还原到同一数据库，重装或换机保留数据请直接迁移 ~/.dsh/integrations/shuangjin-weixin/ 目录）。",
    "backup-restore-busy": "当前有消息或通知正在处理，请稍后重新预览。",
    "backup-restore-capacity": "合并后的消息记录超出容量，请先处理待核对记录。",
    "backup-preview-required": "请先预览并确认当前备份。",
    "backup-preview-stale": "当前状态已变化，请重新预览恢复内容。",
    "backup-keep-latest": "至少需要保留最近 1 份备份文件。",
    "backup-list-too-large": "备份文件数量超出上限，请先清理旧备份。",
    "backup-manifest-invalid": "备份元数据无法通过校验，未执行操作。",
    "alias-invalid": "请输入有效的备注名称（不超过 120 字，不含控制字符）。",
    "session-mark-limit": "手动标记的会话数量已达上限（500 条）。",
    "outbound-send-failed": "发送未完成，请检查通道连接后重试。",
    "host-timeout": "DSH 会话服务响应超时，请稍后重试。",
    "harness-not-ready": "DSH 会话服务尚未就绪。",
    "account-missing": "未找到账号配置，请重新扫码接入。",
    "account-paused": "当前账号已暂停，请先启用连接。",
    "channel-disconnected": "通道已断开连接，请检查网络或重新连接。",
    "weixin-send-failed": "微信消息发送失败，请重试。",
    "weixin-poll-watchdog-timeout": "微信长轮询响应超时，已自动重置重连。",
    "weixin-wake-reconnect": "系统唤醒后正在重新建立微信连接。",
    "weixin-timeout-or-cancelled": "微信请求超时或已取消，正在重试。",
    "weixin-invalid-updates": "微信返回消息格式异常，正在自动恢复。",
    "weixin-invalid-response": "微信服务返回格式异常，请稍后重试。",
    "weixin-connection-failed": "微信连接暂时失败，正在自动重试。",
    "weixin-http-error": "微信接口响应异常，正在自动重试。",
    "weixin-provider-rejected": "微信平台拒绝了本次请求，请检查登录状态。",
    "channel-start-failed": "消息通道启动失败，正在自动重试。",
    "weixin-start-failed": "微信通道启动失败，正在自动重试。",
    "qq-start-failed": "QQ 通道启动失败，正在自动重试。",
    "qq-connect-failed": "QQ 连接失败，请检查网络或配置。",
    "qq-not-configured": "QQ 账号尚未完成配置，请重新接入。",
    "notification-settings-invalid": "通知设置参数无效，请检查免打扰时间段。",
    "turn-stopped": "已按您的指令中止任务。",
  };
function me(r) {
  if (!r) return "";
  let a = $e(r);
  if (a) return a;
  return Object.hasOwn(or, r)
    ? or[r]
    : `操作未完成（${String(r).slice(0, 80)}）。`;
}
function we(r) {
  return `${r.channel}:${r.botId}`;
}
function Ie(r) {
  if (typeof r !== "string" || !r.trim()) return "";
  let a = r.trim().replace(/[\\/]+$/u, ""),
    n = Math.max(a.lastIndexOf("\\"), a.lastIndexOf("/"));
  return n >= 0 ? a.slice(n + 1) || a : a;
}
function ie(r) {
  if (!r) return "尚无记录";
  let a = new Date(r);
  return Number.isNaN(a.valueOf())
    ? "时间未知"
    : a.toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });
}
function compactPath(p, max = 42) {
  if (typeof p !== "string" || !p.trim()) return "尚未设置";
  let s = p.trim();
  if (s.length <= max) return s;
  let parts = s.split(/[\\/]+/).filter(Boolean);
  if (parts.length >= 4) {
    let sep = s.includes("\\") ? "\\" : "/";
    let candidate = parts[0] + sep + "..." + sep + parts.slice(-2).join(sep);
    if (candidate.length <= max) return candidate;
  }
  let head = Math.max(12, Math.floor((max - 3) / 2));
  let tail = Math.max(12, max - 3 - head);
  return s.slice(0, head) + "..." + s.slice(-tail);
}
function formatBytes(b) {
  if (!Number.isFinite(b) || b < 0) return "";
  if (b < 1024) return b + " B";
  if (b < 1048576) return (b / 1024).toFixed(1).replace(/\.0$/, "") + " KB";
  return (b / 1048576).toFixed(1).replace(/\.0$/, "") + " MB";
}
async function copyTextSafe(text) {
  if (typeof text !== "string" || !text) return !1;
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(text);
      return !0;
    }
  } catch {}
  try {
    if (typeof document !== "undefined" && document.body) {
      let ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let ok = document.execCommand?.("copy") === !0;
      ta.remove();
      if (ok) return !0;
    }
  } catch {}
  return !1;
}
function taskStateMeta(st) {
  switch (st) {
    case "running":
      return { label: "执行中", tone: "running" };
    case "waiting-approval":
      return { label: "待确认授权", tone: "warn" };
    case "waiting-question":
      return { label: "待回答问题", tone: "warn" };
    case "delivery-unknown":
      return { label: "投递待核对", tone: "warn" };
    case "completed":
      return { label: "已完成", tone: "done" };
    case "failed":
      return { label: "已失败", tone: "error" };
    case "interrupted":
      return { label: "已中断", tone: "warn" };
    case "cancelled":
      return { label: "已中止", tone: "neutral" };
    case "attached":
      return { label: "已并入队列", tone: "neutral" };
    default:
      return null;
  }
}

export {
  $e,
  A,
  ConfirmBar,
  Ee,
  Ie,
  Le,
  Me,
  O,
  Oe,
  QQ_ICON_COLOR,
  ToastHost,
  Ue,
  Ve,
  W,
  WEIXIN_ICON_COLOR,
  Xe,
  compactPath,
  copyTextSafe,
  formatBytes,
  ge,
  ie,
  isImeComposing,
  me,
  or,
  prefersReducedMotionNow,
  qe,
  re,
  taskStateMeta,
  we,
};
