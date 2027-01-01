/**
 * DSH HTTP gateway, JSON-RPC router & chat media/file return tools (P9, X1, q9)
 */
import { lstat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join as RZ } from "node:path";
import { S5, y$ } from "./harness-core.mjs";
import { s } from "./session-storage.mjs";
var x4 = ($) => $ && typeof $ === "object" && !Array.isArray($);
async function qZ($, W = 65536) {
  let J = $.headers.get("content-length");
  if (J !== null && (!/^\d+$/u.test(J) || Number(J) > W))
    throw Error("body-size");
  let Z = $.body?.getReader();
  if (!Z) throw Error("body-empty");
  let N = [],
    Y = 0;
  try {
    for (;;) {
      $.signal?.throwIfAborted();
      let { done: G, value: U } = await Z.read();
      if (G) break;
      if (((Y += U.byteLength), Y > W)) throw Error("body-size");
      N.push(U);
    }
    let _ = new Uint8Array(Y),
      X = 0;
    for (let G of N) (_.set(G, X), (X += G.byteLength));
    return JSON.parse(new TextDecoder("utf-8", { fatal: !0 }).decode(_));
  } finally {
    Z.releaseLock();
  }
}
function q9($, J) {
  if (typeof $?.connection?.fetch?.register !== "function")
    throw TypeError("DSH connection is required");
  let W = (B, O, K) =>
    $.connection.fetch.register({
      path: B,
      methods: ["POST"],
      requestBody: "buffered",
      async fetch(Z) {
        if (Z.method !== "POST")
          return new Response("method not allowed", { status: 405 });
        if (
          Z.headers
            .get("content-type")
            ?.split(";", 1)[0]
            .trim()
            .toLowerCase() !== "application/json"
        )
          return new Response("invalid content type", { status: 415 });
        let N;
        try {
          N = await qZ(Z, O);
        } catch {
          return new Response("invalid request body", { status: 400 });
        }
        let Y = typeof N?.rpcId === "string" ? N.rpcId : "invalid-request",
          _ = (G) =>
            Response.json({ type: "server-response", rpcId: Y, result: G }),
          X = N?.payload;
        if (
          !x4(N) ||
          N.type !== "client-request" ||
          N.method !== B.slice(5) ||
          !x4(X) ||
          typeof X.method !== "string" ||
          !x4(X.payload) ||
          (K && !K(X.method))
        )
          return _({
            ok: !1,
            error: {
              code: "bad-request",
              message: "请求格式不正确。",
              details: {},
            },
          });
        try {
          let G = await J(X.method, X.payload, Z.signal);
          return _({ ok: !0, value: G });
        } catch (G) {
          let U =
            typeof G?.code === "string" && /^[a-z0-9-]{1,80}$/iu.test(G.code)
              ? G.code
              : "operation-failed";
          return _({
            ok: !1,
            error: {
              code: U,
              message: "操作未完成，请检查连接状态后重试。",
              details: {},
            },
          });
        }
      },
    });
  let D = [
    W("/api/shuangjin-weixin", 65536),
    W(
      "/api/shuangjin-weixin-backup-import",
      100663296,
      (B) => B === "backups.import",
    ),
  ];
  return () => {
    for (let B of D) typeof B === "function" ? B() : B?.dispose?.();
  };
}
var z$ = null;
async function X1($, J = "desktop") {
  if (typeof J !== "string" || !/^[A-Za-z0-9_-]{1,64}$/u.test(J)) return null;
  try {
    let Z = RZ(
        $,
        "profiles",
        J,
        "node_modules",
        "@shuangjin",
        "dsh-weixin",
        "package.json",
      ),
      N = await lstat(Z, { bigint: !0 });
    if (!N.isFile() || N.isSymbolicLink()) return null;
    if (
      z$ &&
      z$.path === Z &&
      z$.mtimeNs === N.mtimeNs &&
      z$.ctimeNs === N.ctimeNs &&
      z$.size === N.size
    )
      return z$.version;
    let Y = await s(Z, 65536),
      _ =
        Y?.name === "@shuangjin/dsh-weixin" &&
        typeof Y.version === "string" &&
        /^[A-Za-z0-9.+-]{1,80}$/u.test(Y.version)
          ? Y.version
          : null;
    return (
      (z$ = {
        path: Z,
        mtimeNs: N.mtimeNs,
        ctimeNs: N.ctimeNs,
        size: N.size,
        version: _,
      }),
      _
    );
  } catch {
    return null;
  }
}
function k4($) {
  if (typeof $ !== "string") return null;
  let J =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/u.exec(
      $,
    );
  if (!J) return null;
  let [, Z, N, Y, _, X, G = "0", U = "", V] = J,
    [Q, L, H, z, D, W] = [Z, N, Y, _, X, G].map(Number),
    B = Number(U.padEnd(3, "0"));
  if (Q < 1000 || L < 1 || L > 12 || z > 23 || D > 59 || W > 59) return null;
  let O = new Date(Date.UTC(Q, L - 1, H, z, D, W, B));
  if (
    O.getUTCFullYear() !== Q ||
    O.getUTCMonth() !== L - 1 ||
    O.getUTCDate() !== H
  )
    return null;
  let K = 0;
  if (V !== "Z") {
    let M = Number(V.slice(1, 3)),
      F = Number(V.slice(4, 6));
    if (M > 14 || F > 59 || (M === 14 && F !== 0)) return null;
    K = (M * 60 + F) * (V[0] === "+" ? 1 : -1);
  }
  return O.getTime() - K * 60000;
}
function recipientRef({ channel, botId, bindingVersion }) {
  return { channel, botId, ...(bindingVersion !== undefined ? { bindingVersion } : {}) };
}
function b4(choices, channels, activeOrigin = null) {
  const selected = [];
  for (const channel of channels) {
    const owners = choices.filter((a) => a?.owner === true && a.channel === channel && a.botId);
    if (channel === activeOrigin?.channel) {
      const self = owners.find((a) => a.botId === activeOrigin.botId);
      if (!self) return [];
      selected.push(self);
    } else {
      const available = owners.filter((a) => a.enabled !== false);
      if (available.length > 1) return null;
      if (available.length) selected.push(available[0]);
    }
  }
  return selected.map(recipientRef);
}
const ambiguousOwners = "另一平台有多个可用本人账号，请仅选择当前平台，或在设置中指定收件账号。";
var fZ = ($, J) => [{ type: "text", text: JSON.stringify(J) }],
  xZ = {
    type: "object",
    properties: {
      id: { type: "string" },
      text: { type: "string" },
      dueAt: { type: "number" },
      repeat: { type: "string" },
      status: { type: "string" },
      lastStatus: { type: "string" },
      recipients: { type: "array", items: { type: "string" } },
    },
    required: ["id"],
    additionalProperties: !1,
  },
  kZ = {
    type: "object",
    properties: {
      ok: { type: "boolean" },
      message: { type: "string" },
      items: { type: "array", items: xZ },
      total: { type: "integer" },
      offset: { type: "integer" },
      hasMore: { type: "boolean" },
      nextOffset: { type: "integer" },
    },
    required: ["ok", "message"],
    additionalProperties: !1,
  },
  o = ($) => ({ ok: !1, message: $ }),
  bZ = ($) => () => ({ card: "generic", title: $, kind: "other" });
function P9($, { harness: J, call: Z, authorize: N }) {
  let Y = (U) => J.channelOriginFor(U?.session?.id, U),
    _ = async (U) => {
      let V = Y(U);
      if (V?.scope !== "direct" || !N(V)) return null;
      let Q = await Z("reminder.list", { offset: 0, limit: 1 });
      if (Y(U) !== V || !N(V)) return null;
      return Q.choices?.some(
        (L) => L.owner && L.channel === V.channel && L.botId === V.botId,
      )
        ? { active: V, value: Q }
        : null;
    },
    X = {
      when: ({ agent: U }) => {
        try {
          let V = Y(U);
          return V?.scope === "direct" && N(V) === !0;
        } catch {
          return !1;
        }
      },
    },
    G = (U, V, Q, L) =>
      $.tools.register(
        {
          name: U,
          description: V,
          parameters: Q,
          output: { schema: kZ, render: fZ },
          execute: L,
          presentCall: bZ("定时提醒"),
        },
        X,
      );
  (G(
    "channel_reminder_create",
    "Only when the verified user explicitly requests a future reminder or scheduled message to themselves, schedule the exact text to their bound WeChat and QQ owners by default. Never target contacts or groups. Respect the separate channel switches. Ask for any missing time or text. Use an ISO 8601 timestamp with timezone, e.g. +08:00. Do not claim the message has already been delivered.",
    {
      type: "object",
      properties: {
        text: { type: "string" },
        at: { type: "string" },
        repeat: {
          type: "string",
          enum: ["once", "daily", "weekly", "workdays"],
        },
        channels: {
          type: "array",
          items: { type: "string", enum: ["weixin", "qq"] },
        },
      },
      required: ["text", "at"],
      additionalProperties: !1,
    },
    async (U, V) => {
      let Q = !1;
      try {
        let L = await _(V?.agent);
        if (!L) return o("当前对话未通过本人通道校验。");
        if (
          typeof V?.callId !== "string" ||
          !V.callId ||
          typeof V?.agent?.session?.id !== "string"
        )
          return o("无法核实这次创建请求。");
        if (
          !U ||
          typeof U !== "object" ||
          Object.keys(U).some(
            (M) => !["text", "at", "repeat", "channels"].includes(M),
          )
        )
          return o("提醒参数无效。");
        if (U.channels !== undefined && !Array.isArray(U.channels))
          return o("提醒时间或通道无效。");
        let H = k4(U.at),
          z = U.repeat ?? "once",
          D = U.channels ?? ["weixin", "qq"];
        if (
          !H ||
          !["once", "daily", "weekly", "workdays"].includes(z) ||
          !Array.isArray(D) ||
          !D.length ||
          D.some((M) => !["weixin", "qq"].includes(M)) ||
          new Set(D).size !== D.length
        )
          return o("提醒时间或通道无效。");
        let W = b4(L.value.choices, D, L.active);
        if (!W) return o(ambiguousOwners);
        if (!W.length) return o("没有可用的本人通道。");
        let B = `tool_${createHash("sha256")
          .update(JSON.stringify([V.agent.session.id, V.callId]))
          .digest("hex")}`;
        Q = !0;
        let O = await Z("reminder.create", {
          text: U.text,
          dueAt: H,
          repeat: z,
          recipients: W,
          confirm: !0,
          requestId: B,
        });
        if (O.retired)
          return o("这次请求的提醒已结束；需要再次提醒时请重新提出。");
        let K = O.createdItem ?? O.items?.find((M) => M.id === O.createdId);
        if (!K) return o("提醒状态无法确认，请在设置中查看。");
        return {
          ok: !0,
          message: O.reused
            ? "相同提醒已存在；不会重复创建。"
            : "提醒已创建；到时按本人通道开关投递。",
          items: [
            {
              id: K.id,
              dueAt: K.dueAt,
              repeat: K.repeat,
              recipients: K.recipients.map((M) => M.label),
            },
          ],
        };
      } catch (err) {
        if (err?.code === "reminder-rebind-required")
          return o("接收账号身份已变化，请刷新后重新选择通道。");
        return o(
          Q
            ? "创建结果待核对，请先查看定时提醒列表，不要重复创建。"
            : "暂时无法检查提醒，请稍后查看列表。",
        );
      }
    },
  ),
    G(
      "channel_reminder_list",
      "List the verified user’s own channel reminders and delivery results. Use nextOffset to retrieve additional pages when hasMore is true.",
      {
        type: "object",
        properties: { offset: { type: "integer" }, limit: { type: "integer" } },
        additionalProperties: !1,
      },
      async (U, V) => {
        try {
          let Q = await _(V?.agent);
          if (!Q) return o("当前对话未通过本人通道校验。");
          if (
            !U ||
            typeof U !== "object" ||
            Object.keys(U).some((O) => !["offset", "limit"].includes(O))
          )
            return o("分页参数无效。");
          let L = U.offset ?? 0,
            H = U.limit ?? 30;
          if (
            !Number.isSafeInteger(L) ||
            L < 0 ||
            !Number.isSafeInteger(H) ||
            H < 1 ||
            H > 30
          )
            return o("分页参数无效。");
          let z = await Z("reminder.list", { offset: L, limit: H });
          if (Y(V?.agent) !== Q.active || !N(Q.active))
            return o("当前对话未通过本人通道校验。");
          let D = z.items.slice(0, H).map((O) => ({
              id: O.id,
              text: O.text,
              dueAt: O.dueAt,
              repeat: O.repeat,
              status: O.status,
              ...(O.lastResult?.status
                ? { lastStatus: O.lastResult.status }
                : {}),
              recipients: O.recipients.map((K) => K.label),
            })),
            W = Number.isSafeInteger(z.total) ? z.total : L + D.length,
            B = z.hasMore === !0;
          return {
            ok: !0,
            message: B ? "本人定时提醒，还有更多记录。" : "本人定时提醒。",
            items: D,
            total: W,
            offset: L,
            hasMore: B,
            ...(B ? { nextOffset: L + D.length } : {}),
          };
        } catch {
          return o("暂时无法读取提醒。");
        }
      },
    ),
    G(
      "channel_reminder_cancel",
      "Cancel, pause, or resume an existing channel reminder only when the verified user explicitly asks. If the target is ambiguous, list reminders and ask which one first.",
      {
        type: "object",
        properties: {
          id: { type: "string" },
          action: { type: "string", enum: ["cancel", "pause", "resume"] },
        },
        required: ["id"],
        additionalProperties: !1,
      },
      async (U, V) => {
        try {
          if (!(await _(V?.agent))) return o("当前对话未通过本人通道校验。");
          if (
            typeof U?.id !== "string" ||
            Object.keys(U).some((z) => !["id", "action"].includes(z))
          )
            return o("提醒编号无效。");
          let L = U.action ?? "cancel";
          if (L === "pause")
            return (await Z("reminder.pause", { id: U.id, confirm: !0 })).paused
              ? { ok: !0, message: "提醒已暂停；可随时恢复。" }
              : o("提醒无法暂停，请查看记录。");
          if (L === "resume")
            return (await Z("reminder.resume", { id: U.id, confirm: !0 }))
              .resumed
              ? { ok: !0, message: "提醒已恢复。" }
              : o("提醒无法恢复，请重新创建。");
          return (await Z("reminder.cancel", { id: U.id, confirm: !0 }))
            .cancelled
            ? { ok: !0, message: "提醒已取消；已发出的消息无法撤回。" }
            : o("提醒已结束，请查看记录。");
        } catch {
          return o("操作结果待核对，请先查看定时提醒列表。");
        }
      },
    ),
    G(
      "channel_reminder_update",
      "Update the text, future time, repeat schedule, or owner channels of an existing active or paused reminder in-place only when the verified user explicitly asks.",
      {
        type: "object",
        properties: {
          id: { type: "string" },
          text: { type: "string" },
          at: { type: "string" },
          repeat: {
            type: "string",
            enum: ["once", "daily", "weekly", "workdays"],
          },
          channels: {
            type: "array",
            items: { type: "string", enum: ["weixin", "qq"] },
          },
        },
        required: ["id", "text", "at"],
        additionalProperties: !1,
      },
      async (U, V) => {
        try {
          let Q = await _(V?.agent);
          if (!Q) return o("当前对话未通过本人通道校验。");
          if (
            !U ||
            typeof U !== "object" ||
            typeof U.id !== "string" ||
            Object.keys(U).some(
              (O) => !["id", "text", "at", "repeat", "channels"].includes(O),
            )
          )
            return o("提醒参数无效。");
          if (U.channels !== undefined && !Array.isArray(U.channels))
            return o("提醒时间或通道无效。");
          let L = k4(U.at),
            H = U.repeat,
            z = U.channels ?? ["weixin", "qq"];
          if (
            !L ||
            (H !== undefined && !["once", "daily", "weekly", "workdays"].includes(H)) ||
            !Array.isArray(z) ||
            !z.length ||
            z.some((O) => !["weixin", "qq"].includes(O)) ||
            new Set(z).size !== z.length
          )
            return o("提醒时间或通道无效。");
          let D;
          const preserveBinding = U.channels === undefined;
          if (!preserveBinding) {
            D = b4(Q.value.choices, z, Q.active);
            if (!D) return o(ambiguousOwners);
          }
          if (preserveBinding || H === undefined) {
            let original;
            for (let offset = 0; offset < 2000; offset += 200) {
              const page = await Z("reminder.list", { offset, limit: 200 });
              if (Y(V?.agent) !== Q.active || !N(Q.active))
                return o("当前对话未通过本人通道校验。");
              original = page.items.find((item) => item.id === U.id);
              if (original) {
                if (H === undefined) H = original.repeat;
                if (!preserveBinding) break;
                if (original.needsRebind)
                  return o("原接收账号已变化，请明确指定 channels 重新选择接收通道后再更新。");
                D = original.recipients.filter((r) => page.choices.some((a) =>
                  a.owner && a.channel === r.channel && a.botId === r.botId
                )).map(recipientRef);
                if (!D.length || D.length !== original.recipients.length)
                  return o("原接收账号已变化或不可用，请明确指定 channels 重新选择接收通道后再更新。");
                break;
              }
              if (!page.hasMore) break;
            }
            if (!original) return o("未找到原提醒。");
          }
          if (!D.length) return o("没有可用的本人通道。");
          let W = await Z("reminder.update", {
              id: U.id,
              text: U.text,
              dueAt: L,
              repeat: H,
              recipients: D,
              confirm: !0,
              ...(preserveBinding ? { preserveBinding: !0 } : {}),
            }),
            B = W.updatedItem ?? W.items?.find((O) => O.id === W.updatedId);
          return B
            ? {
                ok: !0,
                message: "提醒已原位更新；到时按本人通道开关投递。",
                items: [
                  {
                    id: B.id,
                    dueAt: B.dueAt,
                    repeat: B.repeat,
                    recipients: B.recipients.map((O) => O.label),
                  },
                ],
              }
            : o("提醒无法更新，请查看记录。");
        } catch (err) {
          if (err?.code === "reminder-rebind-required")
            return o("原接收账号已变化，请明确指定 channels 重新选择接收通道后再更新。");
          return o("修改未完成，请先查看定时提醒列表。");
        }
      },
    ));
  $.tools.register(
    {
      name: S5,
      description:
        "Send a generated file or image from the workspace to the verified user on their bound WeChat or QQ chat (e.g. PDF, Excel, CSV, PNG).",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
        additionalProperties: !1,
      },
      output: {
        schema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            message: { type: "string" },
            items: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  artifactId: { type: "string" },
                  fileName: { type: "string" },
                  size: { type: "integer", minimum: 0 },
                },
                required: ["artifactId", "fileName", "size"],
                additionalProperties: !1,
              },
            },
          },
          required: ["ok", "message"],
          additionalProperties: !1,
        },
        render: fZ,
      },
      execute: async (U, V) => {
        try {
          const origin = Y(V?.agent);
          if (origin?.scope !== "direct" || !N(origin))
            return o("当前对话未通过本人通道校验。");
          if (!U || typeof U.path !== "string" || !U.path.trim())
            return o("请提供有效的文件路径。");
          if (!J.attachArtifactConsumer(V?.agent, origin))
            return o("当前任务没有可用的本人文件交付通道。");
          let L = await y$.stage(
            { path: U.path },
            { agent: V?.agent, callId: V?.callId, signal: V?.signal },
          );
          if (!N(origin) || Y(V?.agent) !== origin)
            return (y$.release(L), o("通道授权已变化，文件未发送。"));
          let H = y$.commit(L);
          if (!H) return (y$.release(L), o("文件交付准备失败，请重试。"));
          return {
            ok: !0,
            message: `文件「${H.fileName}」已排队准备发送到手机端（${H.size} 字节）。`,
            items: [H],
          };
        } catch (Q) {
          return o(
            Q?.message || "文件未能准备就绪，请检查路径是否在工作区内。",
          );
        }
      },
      presentCall: bZ("手机文件交付"),
    },
    X,
  );
}

export {
  P9,
  P9 as registerChannelTools,
  X1,
  X1 as registerChannelRpc,
  q9,
  q9 as registerHttpGateway,
};
