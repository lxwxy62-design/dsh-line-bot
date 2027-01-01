import { createDecipheriv } from "node:crypto";
import { extname, isAbsolute } from "node:path";
import {
  assertTrustedWeixinCdnUrl,
  clipText,
  DEFAULT_WEIXIN_CDN_BASE,
} from "./v331-features.mjs";

export const DEFAULT_INBOUND_MEDIA_MAX_BYTES = 15 * 1024 * 1024;
export const DEFAULT_LONG_TASK_NOTICE_MS = 25000;

const MIME_BY_EXT = Object.freeze({
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
});

function guessMimeFromFilename(fileName) {
  if (typeof fileName !== "string" || !fileName.trim())
    return "application/octet-stream";
  const ext = extname(fileName.trim()).toLowerCase();
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

function sanitizeInboundName(fileName, fallback) {
  if (typeof fileName !== "string" || !fileName.trim()) return fallback;
  const clean = fileName.replaceAll("\\", "/").split("/").at(-1)?.trim();
  return clean || fallback;
}

/**
 * Parse a WeChat iLink AES-128 key from either 32-char hex string,
 * base64-encoded 16 raw bytes, or base64-encoded 32-char ASCII hex (matching upload format).
 */
export function decodeWeixinAesKey(rawKey) {
  if (typeof rawKey !== "string" || !rawKey.trim()) {
    throw Object.assign(new Error("weixin-media-key-missing"), {
      code: "weixin-media-key-missing",
    });
  }
  const trimmed = rawKey.trim();
  if (/^[0-9a-f]{32}$/iu.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  const decoded = Buffer.from(trimmed, "base64");
  if (decoded.length === 16) return decoded;
  const ascii = decoded.toString("utf8").trim();
  if (/^[0-9a-f]{32}$/iu.test(ascii)) {
    return Buffer.from(ascii, "hex");
  }
  throw Object.assign(new Error("weixin-media-key-invalid"), {
    code: "weixin-media-key-invalid",
  });
}

/** Decrypt AES-128-ECB + PKCS7 buffer downloaded from WeChat iLink CDN. */
export function decryptWeixinCdnBuffer(ciphertext, keyBuf) {
  try {
    const decipher = createDecipheriv("aes-128-ecb", keyBuf, null);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (err) {
    throw Object.assign(
      new Error("weixin-media-decrypt-failed", { cause: err }),
      {
        code: "weixin-media-decrypt-failed",
      },
    );
  }
}

const EXTRA_TENCENT_MEDIA_HOSTS = [
  "qq.com",
  "qq.com.cn",
  "qpic.cn",
  "myqcloud.com",
  "gtimg.com",
  "wechat.com",
];

/** Build and allowlist-validate a WeChat iLink CDN download URL. */
export function resolveWeixinMediaDownloadUrl({
  url,
  encryptQueryParam,
  cdnBaseUrl = DEFAULT_WEIXIN_CDN_BASE,
  trustedTestOrigins = null,
} = {}) {
  const param =
    typeof encryptQueryParam === "string" ? encryptQueryParam.trim() : "";
  let candidate = "";
  if (param) {
    candidate = `${String(cdnBaseUrl || DEFAULT_WEIXIN_CDN_BASE).replace(/\/+$/u, "")}/download?encrypted_query_param=${encodeURIComponent(param)}`;
  } else if (typeof url === "string" && url.trim()) {
    candidate = url.startsWith("//") ? `https:${url}` : url.trim();
  }
  if (!candidate || candidate.length > 4096) return null;
  try {
    return assertTrustedWeixinCdnUrl(candidate, { trustedTestOrigins });
  } catch {
    try {
      const parsed = new URL(candidate);
      const host = parsed.hostname.toLowerCase().replace(/\.$/u, "");
      if (
        parsed.protocol !== "https:" ||
        (parsed.port && parsed.port !== "443") ||
        parsed.username ||
        parsed.password
      ) {
        return null;
      }
      return EXTRA_TENCENT_MEDIA_HOSTS.some(
        (sfx) => host === sfx || host.endsWith(`.${sfx}`),
      )
        ? parsed.toString()
        : null;
    } catch {
      return null;
    }
  }
}

async function fetchBoundedBytes(
  url,
  {
    signal,
    maxBytes = DEFAULT_INBOUND_MEDIA_MAX_BYTES,
    timeoutMs = 25000,
    fetchImpl = fetch,
  },
) {
  const timeoutSig = AbortSignal.timeout(timeoutMs);
  const effSig = signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;
  const res = await fetchImpl(url, {
    method: "GET",
    redirect: "error",
    signal: effSig,
  });
  if (!res.ok) {
    throw Object.assign(new Error(`media-http-${res.status}`), {
      code: "media-http-error",
      status: res.status,
    });
  }
  const cl = Number(res.headers?.get?.("content-length"));
  if (Number.isFinite(cl) && cl > maxBytes) {
    throw Object.assign(new Error("media-too-large"), {
      code: "media-too-large",
    });
  }
  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) {
      throw Object.assign(new Error("media-too-large"), {
        code: "media-too-large",
      });
    }
    return buf;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    effSig.throwIfAborted();
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += b.length;
    if (total > maxBytes) {
      throw Object.assign(new Error("media-too-large"), {
        code: "media-too-large",
      });
    }
    chunks.push(b);
  }
  return Buffer.concat(chunks, total);
}

/** Download an inbound WeChat image or file from CDN and decrypt AES-128-ECB when keyed. */
export async function downloadWeixinInboundMedia({
  url,
  encryptQueryParam,
  rawKey,
  signal,
  maxBytes = DEFAULT_INBOUND_MEDIA_MAX_BYTES,
  fetchImpl = fetch,
  cdnBaseUrl = DEFAULT_WEIXIN_CDN_BASE,
  trustedTestOrigins = null,
}) {
  const safeUrl = resolveWeixinMediaDownloadUrl({
    url,
    encryptQueryParam,
    cdnBaseUrl,
    trustedTestOrigins,
  });
  if (!safeUrl) {
    throw Object.assign(new Error("weixin-media-url-invalid"), {
      code: "weixin-media-url-invalid",
    });
  }
  // Encrypted ciphertext includes <=16 bytes PKCS7 padding.
  const fetchLimit = rawKey ? maxBytes + 32 : maxBytes;
  const raw = await fetchBoundedBytes(safeUrl, {
    signal,
    maxBytes: fetchLimit,
    fetchImpl,
  });
  if (!rawKey) return raw;
  const keyBuf = decodeWeixinAesKey(rawKey);
  const plain = decryptWeixinCdnBuffer(raw, keyBuf);
  if (plain.length > maxBytes) {
    throw Object.assign(new Error("media-too-large"), {
      code: "media-too-large",
    });
  }
  return plain;
}

function extractRefQuote(refMsg) {
  if (!refMsg || typeof refMsg !== "object") return "";
  const raw =
    refMsg.message_item?.text_item?.text ??
    refMsg.message_item?.voice_item?.text ??
    refMsg.content ??
    refMsg.title ??
    "";
  return clipText(raw, 240);
}

function resolveItemMediaSpec(item, cdnBaseUrl, trustedTestOrigins) {
  if (!item || typeof item !== "object") return null;
  const rawKey =
    item.media?.aes_key ??
    item.aes_key ??
    item.aeskey ??
    item.encrypt_key ??
    null;
  const encParam =
    item.media?.encrypt_query_param ?? item.encrypt_query_param ?? null;
  const directUrl = item.media?.full_url ?? item.url ?? item.pic_url ?? null;
  const safeUrl = resolveWeixinMediaDownloadUrl({
    url: directUrl,
    encryptQueryParam: encParam,
    cdnBaseUrl,
    trustedTestOrigins,
  });
  if (!safeUrl) return null;
  return {
    safeUrl,
    url: directUrl,
    encryptQueryParam: encParam,
    rawKey: typeof rawKey === "string" && rawKey.trim() ? rawKey.trim() : null,
  };
}

/**
 * Parse a WeChat iLink inbound message into the normalized bridge envelope.
 * Supports text, voice ASR text, plain/AES-encrypted images, and AES-encrypted/plain files.
 */
export function isWeixinPrivateInbound(msg) {
  return Boolean(msg && msg.message_type !== 2 && msg.message_type !== "2" &&
    typeof msg.from_user_id==="string" && msg.from_user_id.trim() &&
    !msg.group_id && !msg.group_openid && !msg.chatroom_id);
}
export function parseWeixinInboundMessage(botId, msg, opts = {}) {
  if (!isWeixinPrivateInbound(msg)) return null;
  const {
    fetchImpl,
    cdnBaseUrl = DEFAULT_WEIXIN_CDN_BASE,
    trustedTestOrigins = null,
  } = opts;
  const messageId =
    msg.message_id == null ? msg.client_id : String(msg.message_id);
  const items = Array.isArray(msg.item_list) ? msg.item_list : [];
  const texts = [];
  const images = [];
  const files = [];
  let unsupported = null;

  for (const item of items) {
    if (
      item?.type === 1 &&
      typeof item.text_item?.text === "string" &&
      item.text_item.text.trim()
    ) {
      texts.push(item.text_item.text);
      continue;
    }
    if (item?.type === 3) {
      const voiceText =
        typeof item.voice_item?.text === "string"
          ? item.voice_item.text.trim()
          : "";
      if (voiceText) texts.push(voiceText);
      else unsupported ??= "voice";
      continue;
    }
    if (item?.type === 2 || item?.image_item) {
      const img = item.image_item ?? item;
      const spec = resolveItemMediaSpec(img, cdnBaseUrl, trustedTestOrigins);
      if (spec) {
        const idx = images.length + 1;
        const sizeVal = Number(img.mid_size ?? img.size);
        images.push({
          name: `weixin-image-${idx}`,
          ...(Number.isFinite(sizeVal) && sizeVal > 0 ? { size: sizeVal } : {}),
          load: ({ signal, maxBytes }) =>
            downloadWeixinInboundMedia({
              ...spec,
              signal,
              maxBytes: maxBytes ?? DEFAULT_INBOUND_MEDIA_MAX_BYTES,
              fetchImpl,
              cdnBaseUrl,
              trustedTestOrigins,
            }),
        });
      } else {
        unsupported ??= "image";
      }
      continue;
    }
    if (
      item?.file_item ||
      item?.type === 5 ||
      (item?.type === 4 && !item?.video_item)
    ) {
      const fItem = item.file_item ?? item;
      const spec = resolveItemMediaSpec(fItem, cdnBaseUrl, trustedTestOrigins);
      if (spec) {
        const idx = files.length + 1;
        const name = sanitizeInboundName(
          fItem.file_name ?? fItem.fileName ?? fItem.name,
          `weixin-file-${idx}`,
        );
        const mediaType =
          typeof fItem.media_type === "string" && fItem.media_type.trim()
            ? fItem.media_type.trim()
            : guessMimeFromFilename(name);
        files.push({
          name,
          mediaType,
          load: async ({ signal }) => ({
            data: await downloadWeixinInboundMedia({
              ...spec,
              signal,
              maxBytes: DEFAULT_INBOUND_MEDIA_MAX_BYTES,
              fetchImpl,
              cdnBaseUrl,
              trustedTestOrigins,
            }),
            name,
            mediaType,
          }),
        });
      } else {
        unsupported ??= "file";
      }
      continue;
    }
    if (item?.video_item || item?.type === 4) {
      unsupported ??= "video";
      continue;
    }
    if (item && typeof item.type === "number" && item.type !== 1) {
      unsupported ??= "media";
    }
  }

  let text = texts.join("\n");
  if (!text.trim()) {
    if (images.length > 0 && files.length > 0)
      text = "请查看我发送的图片和文件并处理。";
    else if (images.length > 0) text = "请查看我发送的图片并处理。";
    else if (files.length > 0) text = "请查看我发送的文件并处理。";
  }
  const quotedText = extractRefQuote(msg.ref_msg);

  return {
    channel: "weixin",
    botId,
    scope: "direct",
    conversationId: msg.from_user_id,
    senderId: msg.from_user_id,
    messageId,
    text: text || null,
    contextToken: msg.context_token,
    ...(quotedText ? { quotedText } : {}),
    ...(images.length ? { images } : {}),
    ...(files.length ? { files } : {}),
    ...(!text.trim() && !images.length && !files.length && unsupported
      ? { unsupportedMedia: unsupported }
      : {}),
  };
}

/**
 * Schedule at most one concise progress hint for channels without native typing indicators
 * (such as WeChat) when a turn runs past `delayMs`. Pauses automatically during approval/question prompts.
 */
export function startLongTaskNoticeTimer({
  delayMs = DEFAULT_LONG_TASK_NOTICE_MS,
  sendNotice,
  signal,
  noticeText = "正在处理中，稍候发你结果。",
} = {}) {
  if (
    !Number.isFinite(delayMs) ||
    delayMs <= 0 ||
    typeof sendNotice !== "function"
  ) {
    return {
      pause() {},
      resume() {},
      cancel() {},
      get sent() {
        return false;
      },
    };
  }
  let timer = null;
  let cancelled = false;
  let paused = false;
  let sent = false;

  const clear = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const arm = () => {
    clear();
    if (cancelled || paused || sent || signal?.aborted) return;
    timer = setTimeout(() => {
      timer = null;
      if (cancelled || paused || sent || signal?.aborted) return;
      sent = true;
      Promise.resolve(sendNotice(noticeText)).catch(() => {});
    }, delayMs);
    timer.unref?.();
  };
  const onAbort = () => cancel();
  if (signal?.aborted) {
    cancelled = true;
  } else {
    signal?.addEventListener?.("abort", onAbort, { once: true });
    arm();
  }

  function cancel() {
    cancelled = true;
    clear();
    signal?.removeEventListener?.("abort", onAbort);
  }

  return {
    pause() {
      paused = true;
      clear();
    },
    resume() {
      paused = false;
      arm();
    },
    cancel,
    get sent() {
      return sent;
    },
  };
}

/**
 * Remove stale `settings:recent-workspaces` entries pointing to retired per-channel subdirs
 * (`<shared>/weixin`, `<shared>/qq`) or invalid/non-existent paths.
 */
export async function pruneObsoleteRecentWorkspaces(
  store,
  sharedWorkspace,
  existsSyncFn,
) {
  if (
    !store ||
    typeof store.record !== "function" ||
    typeof store.put !== "function"
  )
    return false;
  const rec = store.record("settings:recent-workspaces");
  if (!rec || !Array.isArray(rec.items)) return false;

  const norm = (p) =>
    String(p ?? "")
      .trim()
      .replace(/[\\/]+$/u, "")
      .toLowerCase();
  const baseNorm = norm(sharedWorkspace);
  const retired = new Set(
    baseNorm
      ? [
          `${baseNorm}\\weixin`,
          `${baseNorm}\\qq`,
          `${baseNorm}/weixin`,
          `${baseNorm}/qq`,
        ]
      : [],
  );

  const filtered = [];
  for (const raw of rec.items) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed || !isAbsolute(trimmed)) continue;
    const key = norm(trimmed);
    if (retired.has(key)) continue;
    if (typeof existsSyncFn === "function" && !existsSyncFn(trimmed)) continue;
    if (!filtered.some((existing) => norm(existing) === key)) {
      filtered.push(trimmed);
    }
  }

  if (
    filtered.length === rec.items.length &&
    filtered.every((v, i) => v === rec.items[i])
  ) {
    return false;
  }
  await store.put("settings:recent-workspaces", {
    items: filtered.slice(0, 6),
  });
  return true;
}

/**
 * Attach any ungrouped DSH sessions whose `cwd` matches a registered workspace via `samePath`
 * using `harness.listSessionsForGrouping()` (avoiding raw `.rpc` calls on the frozen adapter).
 */
export async function groupUnattachedSessions({
  harness,
  registry,
  samePath,
  retrySchedule,
  allowedSessionIds = null,
  excludeSessionIds = null,
} = {}) {
  if (!registry || typeof registry.list !== "function") {
    retrySchedule?.();
    return { ready: false, moved: 0, error: "" };
  }
  if (!harness || typeof harness.listSessionsForGrouping !== "function") {
    return { ready: true, moved: 0, error: "grouping-api-missing" };
  }
  const allowSet = allowedSessionIds ? new Set(allowedSessionIds) : null;
  const denySet = excludeSessionIds ? new Set(excludeSessionIds) : null;
  let moved = 0;
  let errMsg = "";
  try {
    const workspaces = await registry.list();
    if (Array.isArray(workspaces) && workspaces.length > 0) {
      const ownedIds = new Set();
      for (const w of workspaces) {
        for (const id of w?.sessionIds || []) ownedIds.add(id);
      }
      const { sessions } = await harness.listSessionsForGrouping();
      for (const sess of Array.isArray(sessions) ? sessions : []) {
        const sid = sess?.sessionId;
        const cwd = sess?.cwd;
        if (
          typeof sid !== "string" ||
          !sid ||
          sess.origin==="subagent" || sess.archived ||
          ownedIds.has(sid) ||
          (allowSet && !allowSet.has(sid)) ||
          (denySet && denySet.has(sid)) ||
          typeof cwd !== "string" ||
          !cwd
        )
          continue;
        let hit = null;
        for (const w of workspaces) {
          if (w && typeof w.path === "string") {
            try {
              if (await samePath(w.path, cwd)) {
                hit = w;
                break;
              }
            } catch {}
          }
        }
        if (!hit || typeof hit.attachSession !== "function") continue;
        try {
          await hit.attachSession(sid);
          ownedIds.add(sid);
          moved += 1;
        } catch {}
      }
    }
  } catch (err) {
    errMsg = String(err?.code || err?.message || "grouping-failed");
  }
  return { ready: true, moved, error: errMsg };
}

/**
 * Losslessly tidy mobile AI replies outside fenced code blocks:
 * collapse 3+ consecutive blank lines to 2 newlines and strip trailing spaces on non-code lines.
 */
export function formatMobileReplyText(text) {
  if (typeof text !== "string" || !text.trim()) return text;
  const lines = text.replace(/\r\n?/gu, "\n").split("\n");
  const out = [];
  let inFence = false;
  let blankRun = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^(`{3,}|~{3,})/u.test(trimmed)) {
      inFence = !inFence;
      blankRun = 0;
      out.push(rawLine);
      continue;
    }
    if (inFence) {
      out.push(rawLine);
      continue;
    }
    const cleanLine = rawLine.replace(/[ \t]+$/gu, "");
    if (!cleanLine) {
      blankRun += 1;
      if (blankRun <= 1) out.push("");
      continue;
    }
    blankRun = 0;
    out.push(cleanLine);
  }

  return out.join("\n").trim();
}
