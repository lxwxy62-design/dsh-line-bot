/**
 * Diagnostics overview, activity filter, operations audit & backup/restore UI
 */
import * as React from "react";
import {
  A,
  ConfirmBar,
  Ee,
  O,
  W,
  ge,
  ie,
  me,
  qe,
  re,
} from "./ui-primitives.js";
import { needsWeixinAuth } from "./qr-connect.js";
import { Qe } from "./workspace-section.js";
import { Ir } from "./reminders-view.js";

const e = React.createElement;
function wa({ data: r, action: a, busy: n }) {
  let [s, i] = React.useState(null),
    [o, t] = React.useState(!1),
    l = (s?.checkedAt ?? 0) >= (r.health?.checkedAt ?? 0) ? s : r.health,
    f = async () => {
      let u = await a("health.check", {});
      if (u) (i(u), t(!1));
      else t(!0);
    };
  return e(
    "section",
    { className: "sjr-route sjr-ops-section" },
    e(
      "div",
      { className: "sjr-global-mute-row" },
      e(
        "div",
        { className: "sjr-global-mute-copy" },
        e("strong", null, "全局静音"),
        e(
          "p",
          null,
          r.globalMute === !0
            ? "已暂停所有微信/QQ 桌面任务推送，点击右侧恢复。"
            : "暂停所有微信/QQ 桌面任务推送，消息仍会正常收发。",
        ),
      ),
      e(
        "button",
        {
          type: "button",
          className: "sjr-global-mute-toggle",
          "aria-pressed": r.globalMute === !0,
          disabled: n,
          onClick: () =>
            void a("notifications.global-mute", {
              muted: !r.globalMute,
            }),
          title:
            r.globalMute === !0
              ? "恢复所有微信/QQ 桌面任务推送"
              : "暂停所有微信/QQ 桌面任务推送",
        },
        e(re, {
          name: r.globalMute === !0 ? "bellOff" : "bell",
          size: 14,
          "aria-hidden": !0,
        }),
        r.globalMute === !0 ? "恢复推送" : "暂停推送",
      ),
    ),
    e(
      "div",
      { className: "sjr-route-heading" },
      e("div", null, e("strong", null, "启动自检")),
      e(
        "div",
        { className: "sjr-actions" },
        e(O, { disabled: n, "data-busy": n ? "true" : void 0, onClick: f }, "重新检查"),
      ),
    ),
    o ? e(W, { kind: "error" }, "自检未完成，请检查通道服务状态。") : null,
    !l
      ? e(
          "p",
          { className: "sjr-hint sjr-ops-gap" },
          "尚无检查结果，请点击重新检查。",
        )
      : e(
          React.Fragment,
          null,
          e(
            "div",
            { className: "sjr-health-summary" },
            e(
              "span",
              {
                className: `sjr-pill ${l.harness === "registered" ? "" : "warn"}`,
              },
              l.harness === "registered" ? "DSH 接口就绪" : "DSH 待确认",
            ),
            e(
              "span",
              { className: `sjr-pill ${l.storage === "ok" ? "" : "warn"}` },
              l.storage === "ok" ? "存储正常" : "存储待检查",
            ),
            e("span", { className: "sjr-muted" }, ie(l.checkedAt)),
          ),
          l.bots?.length
            ? l.bots.map((u) => {
                // Only surface what needs attention; a healthy account shows just its name and state.
                let issues = [];
                if (u.workspace !== "ready") issues.push("工作区不可用");
                if (!u.ownerBound) issues.push("本人未绑定");
                if (needsWeixinAuth(u))
                  issues.push("微信授权不可用，请返回账号卡重新扫码接入");
                else if (!u.credentialReferencePresent)
                  issues.push("缺少凭据引用");
                else if (u.connection !== "connected")
                  issues.push("通道未连接");
                else if (u.notificationsEnabled === !1)
                  issues.push("主动通知未开启");
                else if (
                  u.channel === "weixin" &&
                  u.ownerConversationReady === !1
                )
                  issues.push("需先在手机给机器人发一条消息");

                return e(
                  "div",
                  {
                    className: "sjr-check-row",
                    key: `${u.channel}:${u.botId}`,
                  },
                  e(
                    "div",
                    null,
                    e(
                      "strong",
                      null,
                      `${u.channel === "weixin" ? "微信" : "QQ"} · ${u.alias}`,
                    ),
                    issues.length
                      ? e(
                          "div",
                          { className: "sjr-check-facts" },
                          issues.map((t) =>
                            e("span", { className: "warning", key: t }, t),
                          ),
                        )
                      : null,
                  ),
                  e(
                    "span",
                    {
                      className: `sjr-pill ${u.connection === "connected" ? "" : "warn"}`,
                    },
                    qe[u.connection] ?? "状态未知",
                  ),
                );
              })
            : e("p", { className: "sjr-hint sjr-ops-gap" }, "尚未接入机器人。"),
        ),
  );
}
function ba({
  action: r,
  busy: a,
  filter: n,
  onClearFilter: s,
  openSession: i,
}) {
  let [cf, setCf] = React.useState(null);
  let [o, t] = React.useState(null),
    [l, f] = React.useState(!1),
    [u, m] = React.useState(!1),
    w = React.useCallback(async () => {
      let y = await r("reviews.list", {});
      if (y) (t(y), m(!1));
      else m(!0);
    }, [r]);
  React.useEffect(() => {
    w();
  }, [w]);
  let v = (y, C) => {
      setCf({
        text: C
          ? "将此记录重新标为待核对？不会发送或重发消息。"
          : "确认已经在 DSH 会话或平台核对这条记录？不会发送、重发或删除消息。",
        confirmLabel: C ? "标为待核对" : "确认已核对",
        onConfirm: async () => {
          let p = await r(C ? "reviews.undo" : "reviews.review", {
            id: y.id,
            kind: y.kind,
            status: y.status,
            confirm: !0,
          });
          if (p) t(p);
        },
      });
    },
    j = () => {
      setCf({
        text: n
          ? `确认将当前账号的全部待核对记录标为已核对？（当前列表展示 ${pendingItems.length} 条；操作覆盖该账号全部匹配记录，不会发送、重发或删除消息。）`
          : `确认将全部待核对记录标为已核对？（当前列表展示 ${pendingItems.length} 条；操作覆盖全部匹配记录，不会发送、重发或删除消息。）`,
        confirmLabel: "全部已核对",
        onConfirm: async () => {
          let y = await r("reviews.reviewAll", {
            ...(n ? { channel: n.channel, botId: n.botId } : {}),
            confirm: !0,
          });
          if (y) t(y);
        },
      });
    },
    filterList = (arr) =>
      n
        ? (arr ?? []).filter((y) => y.channel === n.channel && y.botId === n.botId)
        : (arr ?? []),
    pendingItems = filterList(o?.pending),
    reviewedItems = filterList(o?.reviewed),
    c = l ? o?.reviewed : o?.pending,
    d = n ? filterList(c) : c,
    b = (y) =>
      y.kind === "delivery"
        ? "通知投递结果未确认"
        : y.status === "interrupted"
          ? "消息处理中断"
          : "回复投递结果未确认",
    N = {
      completed: "会话已处理，手机是否收到仍需核对。",
      ended: "会话已结束，请核对处理结果和手机收件记录。",
      processing: "会话仍在处理。",
      unconfirmed: "暂时无法确认会话结果，请稍后刷新。系统不会自动重发。",
    };
  return e(
    "section",
    { className: "sjr-route sjr-ops-section" },
    e(
      "div",
      { className: "sjr-route-heading" },
      e("div", null, e("strong", { id: "sjr-ops-reviews-heading" }, "待核对记录")),
      e(
        "div",
        { className: "sjr-actions" },
        n ? e(A, { onClick: s }, "查看全部账号") : null,
        !l && (d?.length ?? 0) > 1
          ? e(O, { disabled: a, onClick: j }, "全部已核对")
          : null,
        e(O, { disabled: a, onClick: w }, "刷新"),
      ),
    ),
    e(ConfirmBar, { confirm: cf, busy: a, onCancel: () => setCf(null) }),
    o
      ? e(
          "div",
          { className: "sjr-activity-filters", "aria-label": "核对记录分类" },
          e(
            "button",
            {
              type: "button",
              "aria-label": l ? "查看待核对" : void 0,
              "aria-pressed": !l,
              onClick: () => {
                setCf(null);
                f(!1);
              },
            },
            `待核对 (${pendingItems.length})`,
          ),
          e(
            "button",
            {
              type: "button",
              "aria-label": !l ? "查看已核对" : void 0,
              "aria-pressed": l,
              onClick: () => {
                setCf(null);
                f(!0);
              },
            },
            `已核对 (${reviewedItems.length})`,
          ),
        )
      : null,
    u ? e(W, { kind: "error" }, "暂时无法读取待核对记录。") : null,
    !o && !u
      ? e("p", { className: "sjr-hint sjr-ops-gap" }, "正在读取记录…")
      : null,
    d?.length === 0
      ? e(
          "p",
          { className: "sjr-hint sjr-ops-gap" },
          l ? "暂无可撤销的核对记录。" : "暂无待核对记录。",
        )
      : null,
    d?.map((y) =>
      e(
        "div",
        { className: "sjr-review-row", key: `${y.kind}:${y.id}` },
        e(
          "div",
          null,
          e("strong", null, b(y)),
          e(
            "p",
            null,
            `${y.channel === "weixin" ? "微信" : y.channel === "qq" ? "QQ" : "来源未记录"}${y.alias ? ` · ${y.alias}` : ""}${y.targetAlias ? ` · ${y.targetAlias}` : ""} · ${ie(y.at)}`,
          ),
          y.outcome && Object.hasOwn(N, y.outcome)
            ? e("p", null, N[y.outcome])
            : null,
          !y.channel
            ? e("p", null, "旧记录没有保存账号信息，请结合时间查看 DSH 会话。")
            : null,
        ),
        e(
          "div",
          { className: "sjr-actions" },
          y.sessionId && typeof i === "function"
            ? e(
                O,
                {
                  disabled: a,
                  onClick: () => {
                    try {
                      i(y.sessionId);
                    } catch {}
                  },
                },
                "打开会话",
              )
            : null,
          e(
            O,
            { disabled: a, onClick: () => v(y, l) },
            l ? "撤销核对" : "已核对",
          ),
        ),
      ),
    ),
    e(
      "p",
      { className: "sjr-hint sjr-ops-gap" },
      "仅更新本机核对标记，不会自动重发消息。",
    ),
  );
}
function ya({ action: r, busy: a, backupError: n }) {
  let [cf, setCf] = React.useState(null);
  let [s, i] = React.useState(null),
    [listErr, setListErr] = React.useState(""),
    [listLoading, setListLoading] = React.useState(!1),
    [o, t] = React.useState(""),
    selected = s?.find((item) => item.id === o),
    [l, f] = React.useState(null),
    [u, m] = React.useState(""),
    w = React.useRef(null),
    selectedIdRef = React.useRef(o),
    previewRef = React.useRef(l),
    previewSeqRef = React.useRef(0),
    exportUrl = React.useRef(""),
    exportUrlTimer = React.useRef(null),
    mounted = React.useRef(!0);
  selectedIdRef.current = o;
  previewRef.current = l;
  let v = React.useCallback(async () => {
      setListLoading(!0);
      try {
        let p = await r("backups.list", {});
        if (p?.items) {
          setListErr("");
          i(p.items);
          t((z) =>
            p.items.some((R) => R.id === z) ? z : (p.items[0]?.id ?? ""),
          );
        } else {
          setListErr("备份列表暂不可用，请检查本机目录权限。");
        }
      } catch {
        setListErr("备份列表暂不可用，请检查本机目录权限。");
      } finally {
        if (mounted.current) setListLoading(!1);
      }
    }, [r]);
  React.useEffect(() => {
    v();
  }, [v]);
  React.useEffect(() => {
    mounted.current = !0;
    return () => {
      mounted.current = !1;
      if (exportUrlTimer.current !== null) {
        clearTimeout(exportUrlTimer.current);
        exportUrlTimer.current = null;
      }
      if (exportUrl.current) {
        URL.revokeObjectURL(exportUrl.current);
        exportUrl.current = "";
      }
    };
  }, []);
  let j = async () => {
      previewSeqRef.current++;
      setCf(null);
      if (await r("backups.create", {}))
        (m("备份已创建并校验。"), f(null), await v());
    },
    c = async (p) => {
      let z = p.target.files?.[0];
      if (((p.target.value = ""), !z)) return;
      setCf(null);
      if (z.size < 16 || z.size > 67108864) {
        m("请选择有效的 .sqlite3 备份文件（不超过 64 MB）。");
        return;
      }
      try {
        // Encode slices aligned to 3 bytes. The RPC still carries a single base64 value.
        const q = [];
        for (let offset = 0; offset < z.size; offset += 24576) {
          const data = new Uint8Array(
            await z.slice(offset, offset + 24576).arrayBuffer(),
          );
          q.push(btoa(String.fromCharCode(...data)));
        }
        let M = q.join(""),
          $ = z.name.replace(/\.sqlite3$/iu, "").slice(0, 80),
          E = await r("backups.import", { base64: M, note: $ });
        if (E?.items)
          (setListErr(""),
            i(E.items),
            t(E.id),
            f(null),
            m(
              E.reused
                ? "该备份文件内容已存在，已为您选中对应备份。"
                : "外部备份文件已校验并导入，可点击“预览恢复”核对后恢复。",
            ));
      } catch {
        m("读取备份文件失败，请重试。");
      }
    },
    d = () => {
      if (!o) return;
      let sel = o,
        selItem = s?.find((x) => x.id === sel),
        selDesc = selItem
          ? `${C(selItem.kind)} · ${ie(selItem.createdAt)}`
          : sel;
      setCf({
        text: selItem?.invalid
          ? "将损坏清单移出备份列表，原文件仍保留。继续吗？"
          : `删除备份「${selDesc}」？当前正在运行的通道数据与账号连接不会受影响。`,
        confirmLabel: selItem?.invalid ? "确认隔离" : "确认删除",
        danger: !0,
        onConfirm: async () => {
          let p = await r("backups.remove", {
            id: sel,
            confirm: !0,
            ...(selItem?.invalid ? { isolate: true } : {}),
          });
          if (p?.items)
            (i(p.items),
              t(p.items[0]?.id ?? ""),
              f(null),
              m(
                p.isolated
                  ? "已隔离损坏清单，原文件仍保留。"
                  : "已删除所选备份文件。",
              ));
        },
      });
    },
    b = async () => {
      if (!o) return;
      let p = await r("backups.export", { id: o });
      if (!p?.base64) return;
      try {
        const blocks = [];
        for (let off = 0; off < p.base64.length; off += 32768) {
          const raw = atob(p.base64.slice(off, off + 32768)),
            data = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
          blocks.push(data);
        }
        let q = new Blob(blocks, { type: "application/x-sqlite3" }),
          $ = document.createElement("a"),
          M = URL.createObjectURL(q);
        try {
          (($.href = M),
            ($.download = p.filename || `消息通道备份-${o}.sqlite3`),
            document.body.appendChild($),
            $.click());
        } finally {
          try {
            $.remove();
          } catch {}
          if (!mounted.current) {
            URL.revokeObjectURL(M);
          } else {
            if (exportUrlTimer.current !== null) {
              clearTimeout(exportUrlTimer.current);
              exportUrlTimer.current = null;
            }
            if (exportUrl.current) {
              URL.revokeObjectURL(exportUrl.current);
              exportUrl.current = "";
            }
            exportUrl.current = M;
            exportUrlTimer.current = setTimeout(() => {
              URL.revokeObjectURL(M);
              if (exportUrl.current === M) exportUrl.current = "";
              exportUrlTimer.current = null;
            }, 30000);
          }
        }
        if (mounted.current) m(`已导出备份文件：${p.filename || o}`);
      } catch {
        if (mounted.current) m("备份导出未完成，请稍后重试。");
      }
    },
    N = async () => {
      const targetId = o;
      const seq = ++previewSeqRef.current;
      setCf(null);
      let p = await r("backups.preview", { id: targetId });
      if (seq !== previewSeqRef.current || selectedIdRef.current !== targetId)
        return;
      if (p) (f(p), m(""));
    },
    y = () => {
      if (!l) return;
      let sel = o,
        ap = l.approvalId,
        selItem = s?.find((x) => x.id === sel),
        selDesc = selItem
          ? `${C(selItem.kind)} · ${ie(selItem.createdAt)}`
          : sel;
      setCf({
        text: `恢复备份「${selDesc}」前会先备份当前状态。恢复将合并历史记录并恢复备份中的机器人设置；工作区变更时业务授权会暂停。继续吗？`,
        confirmLabel: "确认恢复",
        danger: !0,
        onConfirm: async () => {
          if (selectedIdRef.current !== sel || previewRef.current?.approvalId !== ap)
            return;
          let p = await r("backups.restore", {
            id: sel,
            approvalId: ap,
            confirm: !0,
          });
          if ((f(null), p))
            (m(
              `恢复完成：补回 ${p.seenAdded} 条消息记录、${p.deliveriesAdded} 条投递记录${p.targetsAdded ? `、${p.targetsAdded} 个关闭的投递目标` : ""}${p.contactNotesAdded ? `、${p.contactNotesAdded} 条联系人备注` : ""}${p.remindersAdded ? `、${p.remindersAdded} 条暂停的提醒` : ""}；当前状态已另存备份。${p.authorizationDisabled ? "工作区变化，业务授权已暂停。" : ""}`,
            ),
              await v());
        },
      });
    },
    C = (p) =>
      p === "automatic"
        ? "自动备份"
        : p === "pre-restore"
          ? "恢复前备份"
          : "手动备份";
  return e(
    "section",
    { className: "sjr-route sjr-ops-section" },
    e(
      "div",
      { className: "sjr-route-heading" },
      e("div", null, e("strong", null, "备份与恢复")),
      e(
        "div",
        { className: "sjr-actions" },
        e("input", {
          ref: w,
          type: "file",
          accept: ".sqlite3,application/x-sqlite3",
          hidden: !0,
          onChange: c,
          "aria-hidden": !0,
          tabIndex: -1,
        }),
        e(O, { disabled: a, onClick: () => w.current?.click() }, "导入备份"),
        e(O, { kind: "primary", disabled: a, "data-busy": a ? "true" : void 0, onClick: j }, "立即备份"),
      ),
    ),
    n
      ? e(W, { kind: "error" }, "自动备份暂不可用，请检查本机权限或空间。")
      : null,
    listErr
      ? e(
          "div",
          { className: "sjr-error sjr-alert-dismissable", role: "alert" },
          e("span", null, listErr),
          e(O, { disabled: a || listLoading, onClick: () => void v() }, "重试"),
        )
      : null,
    u ? e(W, { kind: "notice" }, u) : null,
    s?.length
      ? e(
          React.Fragment,
          null,
          e(
            "p",
            { className: "sjr-hint sjr-ops-gap sjr-backup-meta" },
            `共 ${s.length} 份备份` +
              (s[0]?.invalid
                ? " · 暂无有效备份"
                : ` · 最近备份：${ie(s[0].createdAt)}`),
          ),
          e(
            "div",
            { className: "sjr-backup-select" },
            e(
              "label",
              { className: "sjr-label" },
              "选择备份",
              e(
                "select",
                {
                  value: o,
                  "aria-label": "选择备份",
                  onChange: (p) => {
                    previewSeqRef.current++;
                    (t(p.target.value), f(null), setCf(null));
                  },
                },
                s.map((p) =>
                  e(
                    "option",
                    { value: p.id, key: p.id },
                    p.invalid
                      ? `损坏备份 ${p.id.slice(0, 8)} · ${me(p.reason)}`
                      : `${C(p.kind)} · ${ie(p.createdAt)}${p.bytes ? ` · ${Math.max(1, Math.round(p.bytes / 1024))} KB` : ""}${p.note ? ` · ${p.note}` : ""}`,
                  ),
                ),
              ),
            ),
            e(
              O,
              { disabled: a || !o || selected?.invalid, onClick: N },
              "预览恢复",
            ),
            e(
              O,
              {
                disabled: a || !o || selected?.exportable === false,
                onClick: b,
              },
              "导出文件",
            ),
            selected?.exportable === false && !selected.invalid
              ? e(W, null, "超过 64 MiB，仅支持本机恢复。")
              : null,
            selected?.invalid || s.filter((x) => !x.invalid).length > 1
              ? e(
                  O,
                  { kind: "danger", disabled: a || !o, onClick: d },
                  selected?.invalid ? "隔离损坏清单" : "删除备份",
                )
              : null,
          ),
        )
      : listErr
        ? null
        : e(
            "p",
            { className: "sjr-hint sjr-ops-gap" },
            s ? "暂无备份。" : "正在读取备份…",
          ),
    l
      ? e(
          "div",
          { className: "sjr-preview" },
          e("strong", null, "恢复预览"),
          l.note
            ? e(
                "p",
                { className: "sjr-hint sjr-ops-gap" },
                `备份备注：${l.note}`,
              )
            : null,
          e(
            "p",
            { className: "sjr-ops-gap" },
            `更新设置 ${l.accountsUpdated ?? 0} 个；暂停恢复的账号 ${l.accountsPaused ?? 0} 个；补回会话绑定 ${l.bindingsAdded ?? 0} 条、消息记录 ${l.seenAdded ?? 0} 条、投递记录 ${l.deliveriesAdded ?? 0} 条${l.targetsAdded ? `、关闭的投递目标 ${l.targetsAdded} 个` : ""}${l.contactNotesAdded ? `、联系人备注 ${l.contactNotesAdded} 条` : ""}${l.remindersAdded ? `、暂停的提醒 ${l.remindersAdded} 条` : ""}。`,
          ),
          l.capacityShortfall
            ? e(
                W,
                null,
                `消息记录超出容量 ${l.capacityShortfall} 条。保留现有记录，跳过备份中较旧的普通记录 ${l.seenSkipped} 条。` +
                  (l.protectedShortfall
                    ? "待核对记录空间不足，请先核对后再预览。"
                    : ""),
              )
            : null,
          l.muteChanged
            ? e("p", null, l.toMuted ? "将开启全局静音" : "将关闭全局静音")
            : null,
          l.sameOwnerMerged
            ? e(
                "p",
                null,
                `同一微信主人合并 ${l.sameOwnerMerged} 个旧账号，仅恢复偏好，不重复接入。`,
              )
            : null,
          l.targetConflicts
            ? e(
                "p",
                { className: "sjr-hint" },
                `${l.targetConflicts} 个重复或超额的投递目标会跳过。`,
              )
            : null,
          l.accountChanges?.map((p, z) =>
            e(
              "div",
              { key: z, className: "sjr-ops-gap" },
              e(
                "p",
                null,
                `${p.channel === "weixin" ? "微信" : "QQ"}${p.alias ? ` · ${p.alias}` : ""}：${p.paused ? "恢复为暂停状态" : "恢复设置"}；工作区 ${p.fromWorkspace || "未设置"} → ${p.toWorkspace || "未设置"}。`,
              ),
              p.fromAlias !== p.toAlias
                ? e(
                    "p",
                    null,
                    `备注：${p.fromAlias || "未设置"} → ${p.toAlias || "未设置"}。`,
                  )
                : null,
              p.modelChanged
                ? e(
                    "p",
                    null,
                    `模型：${p.fromModel || "未设置"} → ${p.toModel || "未设置"}。`,
                  )
                : null,
              p.presetChanged
                ? e(
                    "p",
                    null,
                    `Agent 预设：${p.fromPreset || "未设置"} → ${p.toPreset || "未设置"}。`,
                  )
                : null,
              p.hiddenChanged || p.paused
                ? e(
                    "p",
                    null,
                    "静默后台会话将" + (p.hiddenSession ? "开启" : "关闭"),
                  )
                : null,
              p.fileChanged || p.paused
                ? e(
                    "p",
                    null,
                    "长回复附件将" + (p.longReplyAsFile ? "开启" : "关闭"),
                  )
                : null,
              p.notification
                ? e(
                    "p",
                    null,
                    "通知将" +
                      (p.notification.enabled ? "开启" : "关闭") +
                      (p.notification.bound ? "" : "，需重新确认绑定") +
                      (p.notification.quiet.enabled
                        ? "，免打扰 " +
                          p.notification.quiet.start +
                          "–" +
                          p.notification.quiet.end
                        : "，关闭免打扰") +
                      (p.notification.mode === "all"
                        ? "，同时推送"
                        : "，按优先顺序推送"),
                  )
                : null,
              p.promptPrefixChanged
                ? e("p", null, "预设前置词：将同步为备份中的设置。")
                : null,
            ),
          ),
          l.accountChanges?.length
            ? e(
                "p",
                { className: "sjr-ops-gap" },
                "现有凭据与启停状态不会被覆盖。",
              )
            : null,
          l.identityConflicts
            ? e("p", null, `${l.identityConflicts} 个身份不一致的账号会跳过。`)
            : null,
          l.authorizationDisabled
            ? e("p", null, "工作区变化会暂停业务授权。")
            : null,
          l.busy ? e("p", null, "当前有任务正在处理，请稍后重新预览。") : null,
          e(
            "div",
            { className: "sjr-actions sjr-ops-gap" },
            e(O, { disabled: a, onClick: () => (f(null), setCf(null)) }, "取消"),
            e(
              O,
              {
                kind: "primary",
                disabled: a || l.busy || !!l.protectedShortfall,
                onClick: y,
              },
              "确认恢复",
            ),
          ),
        )
      : null,
    e(ConfirmBar, { confirm: cf, busy: a, onCancel: () => setCf(null) }),
    e(
      "details",
      { className: "sjr-help" },
      e("summary", null, "备份说明", e(re, { name: "chevron", size: 13, "aria-hidden": !0 })),
      e(
        "p",
        { className: "sjr-hint" },
        "仅支持恢复到同一状态数据库（相同 databaseId）；重装后新生成的数据库无法直接导入旧备份，换机或重装保留数据请直接迁移 ~/.dsh/integrations/shuangjin-weixin/ 目录。自动备份保留最近 3 份；手动和恢复前备份不会自动删除。备份文件采用 SHA-256 完整性校验、未加密，导出时已自动剥离微信会话上下文令牌，不包含 DSH 凭据本体。文件可能含账号标识、工作区路径、前置词、任务摘要和提醒内容，请勿作为诊断包分享。",
      ),
    ),
  );
}
function Dr({
  data: r,
  action: a,
  rpc: n,
  busy: s,
  pickDirectory: i,
  onBack: o,
  tab: t = "overview",
  onTab: l,
  reviewFilter: f,
  onClearReviewFilter: u,
  openSession: m,
}) {
  let b =
    r.capabilities?.health &&
    r.capabilities?.reviews &&
    r.capabilities?.backups;
  if (t === "reminders" && r.capabilities?.reminders)
    return e(
      React.Fragment,
      null,
      e(
        "div",
        { className: "sjr-subpage-head" },
        e(
          "button",
          { type: "button", className: "sjr-back", onClick: o },
          e(re, { name: "chevronLeft", size: 13, "aria-hidden": !0 }),
          "返回机器人",
        ),
        e("span", { className: "sjr-subpage-sep", "aria-hidden": !0 }, "/"),
        e("div", { className: "sjr-details-title" }, e("h2", null, "定时提醒")),
      ),
      e(Ir, { action: a, rpc: n, busy: s.has("reminders") }),
    );
  return e(
    React.Fragment,
    null,
    e(
      "div",
      { className: "sjr-subpage-head" },
      e(
        "button",
        { type: "button", className: "sjr-back", onClick: o },
        e(re, { name: "chevronLeft", size: 13, "aria-hidden": !0 }),
        "返回机器人",
      ),
      e("span", { className: "sjr-subpage-sep", "aria-hidden": !0 }, "/"),
      e("div", { className: "sjr-details-title" }, e("h2", null, "状态与数据")),
    ),
    !b
      ? e(W, null, "当前服务暂不支持自检、核对和备份。")
      : e(
          React.Fragment,
          null,
          e(Qe, {
            id: "sjr-ops-tab",
            label: "状态与数据导航",
            items: [
              ["overview", "概览"],
              ["reviews", "核对"],
              ["backups", "备份"],
            ],
            value: t,
            onChange: l,
          }),
          e(
            "section",
            {
              id: "sjr-ops-tab-panel",
              className: "sjr-settings-panel",
              role: "tabpanel",
              "aria-labelledby": `sjr-ops-tab-${t}`,
            },
            t === "overview"
              ? e(wa, {
                  data: r,
                  action: a,
                  busy: s.has("health") || s.has("global"),
                  onTab: l,
                  pickDirectory: i,
                })
              : null,
            t === "reviews"
              ? e(ba, {
                  action: a,
                  busy: s.has("reviews"),
                  filter: f,
                  onClearFilter: u,
                  openSession: m,
                })
              : null,
            t === "backups"
              ? e(ya, {
                  action: a,
                  busy: s.has("backups"),
                  backupError: r.backupError,
                })
              : null,
          ),
        ),
  );
}
function Sa({
  page: r,
  channel: a,
  select: n,
  bots: s,
  loaded: i,
  openOperations: o,
  remindersSupported: t,
  operationsTab: l,
  interruptedMessages: f = 0,
  activeReminders: u = 0,
  globalMute: gm = !1,
  onToggleGlobalMute: tgm,
  busyGlobalMute: bgm = !1,
  pluginVersion,
  onAddAccount,
  addAccountDisabled: addDisabled = !1,
}) {
  let version = pluginVersion || Ee,
    versionLabel = `v${String(version).replace(/^v/i, "")}`;
  let channelBots = Array.isArray(s) ? s : [],
    countsFor = (w) => {
      let list = channelBots.filter((bot) => bot.channel === w),
        connected = list.filter((bot) => bot.state === "connected").length;
      return { connected, total: list.length };
    },
    m = (w, v, j) => {
      let { connected, total } = countsFor(w);
      return e(
        "button",
        {
          type: "button",
          className: "sjr-nav-button",
          "aria-label": v,
          "aria-current": r === "channel" && a === w ? "page" : void 0,
          disabled: !i,
          onClick: () => n(w),
        },
        e(re, { name: j, size: 16 }),
        e("span", null, v),
        i && total > 0
          ? e(
              "span",
              {
                className: "sjr-nav-count",
                "data-tone": connected === total ? "connected" : "warn",
                title: `已连接 ${connected} / ${total}`,
              },
              `${connected} / ${total}`,
            )
          : null,
      );
    };
  return e(
    "nav",
    { className: "sjr-navigation", "aria-label": "机器人设置导航" },
    e(
      "div",
      { className: "sjr-header" },
      e(
        "div",
        { className: "sjr-brand" },
        e(
          "div",
          { className: "sjr-brand-title" },
          e("h1", null, "消息通道"),
          e(
            "span",
            {
              className: "sjr-brand-version",
              title: `插件版本 ${versionLabel}`,
            },
            versionLabel,
          ),
        ),
        e(
          "p",
          { className: "sjr-brand-subtitle" },
          "让 DeepSeek Harness 触手可及",
        ),
      ),
      e(
        "div",
        { className: "sjr-nav-tools" },
        typeof tgm === "function" && gm === !0
          ? e(
              "button",
              {
                type: "button",
                className: "sjr-utility sjr-global-mute-btn active",
                "aria-label": "已全局静音，点击恢复推送",
                "aria-pressed": !0,
                disabled: !i || bgm,
                onClick: tgm,
                title: "当前已暂停所有微信/QQ 桌面任务推送，点击恢复",
              },
              e(re, { name: "bellOff", size: 15 }),
              "已全局静音",
            )
          : null,
        t
          ? e(
              "button",
              {
                type: "button",
                className: "sjr-icon-tool",
                "aria-label": i && u > 0 ? `定时提醒（${u} 条待提醒）` : "定时提醒",
                title: "定时提醒",
                "aria-pressed": r === "general" && l === "reminders",
                disabled: !i,
                onClick: () => o("reminders"),
              },
              e(re, { name: "clock", size: 16 }),
              i && u > 0
                ? e(
                    "span",
                    {
                      className: "sjr-icon-tool-badge",
                      "data-tone": "connected",
                      "aria-hidden": !0,
                    },
                    u > 99 ? "99+" : u,
                  )
                : null,
            )
          : null,
        e(
          "button",
          {
            type: "button",
            className: "sjr-icon-tool",
            "aria-label": i && f > 0 ? `状态与数据（${f} 条待核对）` : "状态与数据",
            title: "状态与数据",
            "aria-pressed": r === "general" && l !== "reminders",
            disabled: !i,
            onClick: () => o("overview"),
          },
          e(re, { name: "sliders", size: 16 }),
          i && f > 0
            ? e(
                "span",
                {
                  className: "sjr-icon-tool-badge",
                  "data-tone": "warn",
                  "aria-hidden": !0,
                },
                f > 99 ? "99+" : f,
              )
            : null,
        ),
      ),
    ),
    e(
      "div",
      { className: "sjr-nav" },
      e(
        "div",
        { className: "sjr-channel-tabs" },
        m("weixin", "微信", "weixin"),
        m("qq", "QQ", "qq"),
      ),
      r === "channel" &&
        i &&
        typeof onAddAccount === "function" &&
        countsFor(a).total > 0
        ? e(
            "button",
            {
              type: "button",
              className: "sjr-add-account-inline",
              "aria-label": "扫码接入机器人",
              title: "添加微信/QQ账号",
              disabled: addDisabled,
              onClick: onAddAccount,
            },
            "+ 添加",
          )
        : null,
    ),
  );
}

export { Dr, Sa, Sa as DiagnosticsDetailView };
