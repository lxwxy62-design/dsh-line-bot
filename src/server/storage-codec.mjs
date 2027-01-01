/**
 * Shared storage error mapping, validation predicates & JSON codec
 */
var d6 = Object.freeze({
    "workspace-missing": "工作区不可用，请检查桌面端设置。",
    "workspace-changed-needs-adoption":
      "工作区已变更，请在桌面端重新绑定或新建会话。",
    "session-workspace-changed":
      "当前会话与工作区不匹配，请在桌面端重新选择或新建会话。",
    "session-in-use": "另一个账号正在使用此会话，请稍后再试或切换会话。",
    "session-archived": "当前会话已归档，请在桌面端切换或新建会话。",
    "session-unreadable": "当前会话暂时无法读取，请在桌面端查看。",
    "session-not-found": "当前会话不可用，请在桌面端切换或新建会话。",
    "model-selection-unavailable": "当前暂不支持切换模型，请在桌面端设置。",
    "model-selection-mismatch": "模型切换未确认，请在桌面端查看。",
    "harness-unavailable": "DSH 服务暂不可用，请检查桌面端状态。",
    "store-io-failed": "本地数据读写失败，请检查磁盘和权限。",
    "store-backpressure": "待核对消息较多，请到桌面端查看。",
    "store-disappeared": "本地数据暂不可访问，请检查存储位置。",
    "lease-lost": "连接正在恢复，请稍后再试。",
    "timeout-or-cancelled": "处理超时或已取消。",
    "answer-empty": "未返回完整回复，可在桌面端查看记录。",
    "assistant-outcome-unconfirmed": "处理结果未确认，请查看桌面端当前会话。",
    "inbound-file-download-failed": "附件下载失败，请重新发送后再试。",
    "inbound-file-data-invalid": "附件内容无法读取，请重新发送后再试。",
    "media-too-large": "附件超过 15 MiB 大小限制，无法接收。",
    "weixin-media-decrypt-failed":
      "微信附件解密失败，请重新发送或改发其他格式。",
    "weixin-media-url-invalid": "附件链接无效或已过期，请重新发送后再试。",
    "weixin-media-key-invalid": "微信附件密钥无效，请重新发送。",
    "model-service-failed": "模型服务异常，请稍后重试或换个模型。",
    "reply-delivery-unknown": "回复送达未确认（不自动重发），请在桌面端核对。",
    "interaction-failed": "交互未确认，请查看桌面端当前会话。",
    "operation-failed": "处理未完成，请到桌面端查看状态。",
  }),
  K8 = new Set([
    "workspace",
    "session",
    "model",
    "assistant",
    "reply",
    "interaction",
  ]),
  F8 = new Set([
    "harness-auth-required",
    "harness-loopback-forbidden",
    "harness-request-forbidden",
    "harness-proxy-auth-required",
    "harness-response-invalid",
    "harness-timeout",
    "harness-transport-failed",
    "ECONNREFUSED",
    "ECONNRESET",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "ETIMEDOUT",
  ]);
export function interruptedStatus(record) {
  return record?.replyStarted===true ? "delivery-unknown" : "interrupted";
}
function D$($) {
  return typeof $ === "string" && Object.hasOwn(d6, $) ? $ : void 0;
}
function w2($) {
  let J = D$($);
  return J ? d6[J] : "";
}
function l6($) {
  return K8.has($) ? $ : void 0;
}
function i6($, J, Z) {
  if (J === "reply") return "reply-delivery-unknown";
  if (J === "assistant") {
    if ($?.code === "answer-empty") return "answer-empty";
    let __mediaCode = D$($?.code) || D$($?.cause?.code);
    if (__mediaCode) return __mediaCode;
    if (
      $?.code === "harness-turn-failed" &&
      ["SERVER", "upstream_unavailable"].includes($?.providerCode)
    )
      return "model-service-failed";
    return "assistant-outcome-unconfirmed";
  }
  if (Z?.aborted) return "timeout-or-cancelled";
  if (D$($?.code)) return $.code;
  if ($?.code === "session-in-other-workspace" || $?.code === "session-busy")
    return "session-workspace-changed";
  if (F8.has($?.code)) return "harness-unavailable";
  return "operation-failed";
}
var S = ($) => Object.assign(Error($), { code: $ }),
  L0 = ($) => $ !== null && typeof $ === "object" && !Array.isArray($),
  w = ($) => typeof $ === "string" && $.trim().length > 0 && $.length <= 4096,
  v0 = ($) => w($) && !["__proto__", "constructor", "prototype"].includes($);
function _0($) {
  let J = Array.from($);
  for (let Z = J.length - 1; Z >= 0; Z--) {
    let N = J[Z].codePointAt(0);
    if (N < 1114111)
      return (
        J.slice(0, Z).join("") +
        String.fromCodePoint(N === 55295 ? 57344 : N + 1)
      );
  }
  return null;
}
function y($) {
  let J;
  try {
    J = JSON.stringify($);
  } catch {
    throw S("store-value-invalid");
  }
  if (typeof J !== "string") throw S("store-value-invalid");
  if (Buffer.byteLength(J, "utf8") > 33554432) throw S("store-value-too-large");
  return J;
}
function f($) {
  try {
    return JSON.parse($);
  } catch {
    throw S("store-invalid");
  }
}

export { D$, L0, S, _0, f, i6, l6, v0, w, w2, y };
