/**
 * Account model/effort/preset selector, quiet hours & delivery policy editor
 */
import * as React from "react";
import { $e, or } from "./ui-primitives.js";

const e = React.createElement;
import { BUILTIN_PRESETS } from "../shared/builtin-presets.mjs";
import { DELIVERY_REASONS } from "../shared/delivery-reasons.mjs";
function sa(r) {
  return r ? JSON.stringify({ provider: r.provider, model: r.model }) : "";
}
var BUILTIN_PRESET_UI = BUILTIN_PRESETS;
function formatModelOptionLabel(pName, mName, grouped) {
  let p = (pName ?? "").trim(),
    m = (mName ?? "").trim();
  if (!p || !m) return m || p;
  if (grouped) return m;
  let np = p.toLowerCase().replace(/[\s_-]+/g, ""),
    nm = m.toLowerCase().replace(/[\s_-]+/g, "");
  return nm.startsWith(np) ? m : `${p} · ${m}`;
}
function wr({ bot: r, modelCatalog: a, presetCatalog: n, busy: s, action: i }) {
  let o = { channel: r.channel, botId: r.botId },
    t = sa(r.model),
    groups = a?.groups ?? [],
    multiGroup = groups.length > 1,
    l = groups.flatMap((c) =>
      (c.models ?? []).map((d) => {
        let gName = c.name ?? c.id,
          mName = d.name ?? d.id;
        return {
          value: JSON.stringify({ provider: c.id, model: d.id }),
          groupId: c.id,
          groupName: gName,
          label: formatModelOptionLabel(gName, mName, multiGroup),
          fullLabel: `${gName} / ${mName}`,
          model: d,
        };
      }),
    ),
    missingModel = Boolean(t && !l.some((c) => c.value === t)),
    selectedItem = l.find((c) => c.value === t),
    u = selectedItem?.model?.reasoning?.efforts ?? [],
    m = r.model?.reasoningEffort ?? "",
    w = Boolean(r.model && (u.length > 0 || m)),
    v = r.agentPreset ?? "",
    j = (n?.items ?? []).map((c) => {
      let bi = Object.hasOwn(BUILTIN_PRESET_UI, c.id)
          ? BUILTIN_PRESET_UI[c.id]
          : null,
        lbl =
          c.label && c.label !== c.id
            ? c.label
            : (bi?.label ?? c.label ?? c.id),
        desc = c.description || (lbl === bi?.label ? bi?.description : "");
      return { ...c, label: lbl, ...(desc ? { description: desc } : {}) };
    });
  if (v && !j.some((c) => c.id === v)) {
    let bi = Object.hasOwn(BUILTIN_PRESET_UI, v) ? BUILTIN_PRESET_UI[v] : null;
    j.push({
      id: v,
      label: bi ? bi.label : `${v}（暂不可用）`,
      ...(bi ? { description: bi.description } : {}),
    });
  }
  let modelFail = Boolean(
      r.currentSessionId &&
      r.lastSessionModelFailure &&
      r.lastSessionModelFailure.sessionId === r.currentSessionId,
    ),
    modelNote = r.modelPending
      ? "已保存新会话默认模型，当前会话未切换。" +
        (r.confirmedSessionModel?.model
          ? "最近确认使用 " + r.confirmedSessionModel.model
          : "")
      : r.currentSessionId &&
          r.confirmedSessionModel?.sessionId === r.currentSessionId
        ? "当前会话已确认使用 " + r.confirmedSessionModel.model
        : "",
    activePreset = v ? j.find((c) => c.id === v) : null,
    presetDesc = activePreset?.description ?? "",
    selectTitle =
      selectedItem?.fullLabel ||
      (missingModel
        ? "当前模型（列表暂不可用）"
        : "新会话默认模型偏好；若当前工作区已有绑定会话将同步尝试切换");
  return e(
    "div",
    { className: "sjr-fields-block" },
    e(
      "div",
      {
        className: "sjr-field-grid",
        "data-cols": w ? "3" : "2",
        title: "新会话默认模型偏好；若当前工作区已有绑定会话将同步尝试切换",
      },
      e(
        "div",
        { className: "sjr-field" },
        e("label", { htmlFor: `sjr-model-${r.botId}` }, "新会话默认模型"),
        e(
          "select",
          {
            id: `sjr-model-${r.botId}`,
            value: t,
            disabled: s || !a,
            title: selectTitle,
            onChange: (c) => {
              let d = c.target.value,
                parsed = null;
              if (d) {
                try {
                  parsed = JSON.parse(d);
                } catch {
                  return;
                }
              }
              i("bot.model", { ...o, model: parsed });
            },
          },
          e(
            "option",
            { value: "" },
            a?.unavailable ? "跟随默认（模型列表不可用）" : "跟随 DSH 默认",
          ),
          missingModel
            ? e(
                "option",
                { key: t, value: t },
                a && !a.unavailable
                  ? `已失效（${r.model?.model ?? "未知"}）· 请重选`
                  : "当前模型（列表暂不可用）",
              )
            : null,
          multiGroup
            ? groups.map((c) =>
                e(
                  "optgroup",
                  { key: c.id, label: c.name ?? c.id },
                  (c.models ?? []).map((d) => {
                    let val = JSON.stringify({ provider: c.id, model: d.id }),
                      gName = c.name ?? c.id,
                      mName = d.name ?? d.id;
                    return e(
                      "option",
                      { key: val, value: val, title: `${gName} / ${mName}` },
                      formatModelOptionLabel(gName, mName, !0),
                    );
                  }),
                ),
              )
            : l.map((c) =>
                e(
                  "option",
                  { key: c.value, value: c.value, title: c.fullLabel },
                  c.label,
                ),
              ),
        ),
        missingModel && a && !a.unavailable
          ? e(
              "small",
              {
                className: "sjr-field-note",
                style: { color: "var(--sj-amber)" },
              },
              `原模型「${r.model?.model ?? ""}」不在当前列表中，建议重选或改回跟随默认`,
            )
          : null,
      ),
      w
        ? e(
            "div",
            { className: "sjr-field" },
            e("label", { htmlFor: `sjr-effort-${r.botId}` }, "思考强度"),
            e(
              "select",
              {
                id: `sjr-effort-${r.botId}`,
                value: m,
                disabled: s,
                onChange: (c) => {
                  let d = c.target.value,
                    b = {
                      provider: r.model.provider,
                      model: r.model.model,
                      ...(d ? { reasoningEffort: d } : {}),
                    };
                  i("bot.model", { ...o, model: b });
                },
              },
              e("option", { value: "" }, "跟随模型默认"),
              u.map((c) =>
                e("option", { key: c.id, value: c.id }, c.name ?? c.id),
              ),
              m && !u.some((c) => c.id === m)
                ? e("option", { value: m }, "当前强度（暂不可用）")
                : null,
            ),
          )
        : null,
      e(
        "div",
        { className: "sjr-field" },
        e("label", { htmlFor: `sjr-preset-${r.botId}` }, "Agent 预设"),
        e(
          "select",
          {
            id: `sjr-preset-${r.botId}`,
            value: v,
            disabled: s || !n,
            title:
              presetDesc ||
              (activePreset?.label
                ? `当前预设：${activePreset.label}`
                : "新会话默认 Agent 预设"),
            onChange: (c) => {
              i("bot.preset", { ...o, agentPreset: c.target.value || null });
            },
          },
          e(
            "option",
            { value: "" },
            n && !n.available ? "跟随默认（预设列表不可用）" : "跟随 DSH 默认",
          ),
          j.map((c) =>
            e(
              "option",
              {
                key: c.id,
                value: c.id,
                title:
                  c.description || (c.label !== c.id ? `ID：${c.id}` : void 0),
              },
              `${c.label}${n?.defaultId && n.defaultId === c.id ? "（DSH 默认）" : ""}`,
            ),
          ),
        ),
      ),
    ),
    modelFail || modelNote
      ? e(
          "div",
          { className: "sjr-fields-notes" },
          modelFail
            ? e(
                "p",
                { className: "sjr-field-note warn", role: "status" },
                "当前会话切换模型未生效（仍保留原模型），后续新会话将使用所选模型。",
              )
            : null,
          modelNote ? e("p", { className: "sjr-field-note" }, modelNote) : null,
        )
      : null,
  );
}
var br = DELIVERY_REASONS;
function ia(r) {
  return typeof r === "string" && Object.hasOwn(br, r) ? r : void 0;
}
function yr(r) {
  return ia(r) ? br[r] : "";
}
var kr = {
    accepted: "处理中",
    replied: "回复已提交",
    failed: "处理失败",
    interrupted: "处理中断",
    "delivery-unknown": "回复结果未确认",
    interaction: "已处理",
    attached: "已转入会话",
    cancelled: "已中止",
    "rate-limited": "已限流",
    "too-long": "消息过长",
    PING_OK: "平台已接受连通回执",
    PING_FAIL: "探测发送失败",
    ARTIFACT_OK: "文件已发送",
    ARTIFACT_FALLBACK: "转由桌面取件",
    ARTIFACT_FAIL: "文件发送失败",
    SENT: "平台已接受",
    UNKNOWN: "结果未确认",
    IN_FLIGHT: "发送中",
    PROCESSING: "处理中",
    REJECTED: "未发送",
    QUEUED: "排队中",
    SKIPPED: "已跳过",
    NOT_READY: "未就绪",
    SUPERSEDED: "已合并",
  },
  ta = new Set([
    "accepted",
    "failed",
    "interrupted",
    "delivery-unknown",
    "rate-limited",
    "UNKNOWN",
    "IN_FLIGHT",
    "PROCESSING",
    "REJECTED",
    "QUEUED",
    "SKIPPED",
    "NOT_READY",
    "ARTIFACT_FALLBACK",
    "ARTIFACT_FAIL",
  ]),
  la = new Set([
    "failed",
    "interrupted",
    "delivery-unknown",
    "rate-limited",
    "UNKNOWN",
    "REJECTED",
    "SKIPPED",
    "NOT_READY",
    "PING_FAIL",
    "ARTIFACT_FAIL",
  ]);
function Ze(r) {
  let a = Object.hasOwn(kr, r?.status) ? kr[r.status] : "状态未知",
    n =
      (r?.kind === "message"
        ? $e(r?.reason)
        : r?.kind === "artifact"
          ? r?.reason || ""
          : yr(r?.reason)) ||
      (r?.status === "UNKNOWN" ? "请先核对，不会自动重发" : "");
  return {
    status: a,
    reason: n,
    attention: ta.has(r?.status),
    tone: la.has(r?.status) ? "warning" : "neutral",
  };
}
function _e(r, a) {
  return r.filter(
    (n) =>
      a === "all" ||
      (a === "attention"
        ? Ze(n).attention
        : a === "message"
          ? n.kind === "message" || n.kind === "ping"
          : a === "file"
            ? n.kind === "artifact"
            : n.kind === a),
  );
}

export {
  BUILTIN_PRESET_UI,
  Ze,
  _e,
  br,
  formatModelOptionLabel,
  ia,
  kr,
  sa,
  wr,
  yr,
};
