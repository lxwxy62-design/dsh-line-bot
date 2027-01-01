import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import path from "node:path";
import { clipTextShared } from "./shared-utils.mjs";

export const DEFAULT_WEIXIN_CDN_BASE = "https://novac2c.cdn.weixin.qq.com/c2c";
export const MAX_OUTBOUND_ARTIFACT_BYTES = 20 * 1024 * 1024; // 20 MiB safe limit for WeChat/QQ outbound attachments

const TRUSTED_WEIXIN_CDN_SUFFIXES = [".weixin.qq.com", ".qpic.cn"];

/** Ensure an outbound WeChat CDN URL uses HTTPS on a trusted Tencent CDN hostname (prevents SSRF). */
export function assertTrustedWeixinCdnUrl(
  rawUrl,
  { trustedTestOrigins = null } = {},
) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl));
  } catch {
    throw Object.assign(new Error("weixin-cdn-untrusted-url"), {
      code: "weixin-cdn-untrusted-url",
    });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error("weixin-cdn-untrusted-url"), {
      code: "weixin-cdn-untrusted-url",
    });
  }
  const host = parsed.hostname.toLowerCase();
  const testLoopback =
    parsed.protocol === "http:" && (host === "127.0.0.1" || host === "[::1]");
  if (
    testLoopback &&
    Array.isArray(trustedTestOrigins) &&
    trustedTestOrigins.includes(parsed.origin)
  ) {
    return parsed.toString();
  }
  if (parsed.protocol !== "https:" || parsed.port) {
    throw Object.assign(new Error("weixin-cdn-untrusted-url"), {
      code: "weixin-cdn-untrusted-url",
    });
  }
  const trusted = TRUSTED_WEIXIN_CDN_SUFFIXES.some(
    (sfx) => host === sfx.slice(1) || host.endsWith(sfx),
  );
  if (!trusted) {
    throw Object.assign(new Error("weixin-cdn-untrusted-url"), {
      code: "weixin-cdn-untrusted-url",
    });
  }
  return parsed.toString();
}

/** Verify that resolvedFile is strictly inside resolvedWorkspace (no symlink/parent escape). */
function isPathInsideRoot(resolvedRoot, resolvedFile) {
  if (
    typeof resolvedRoot !== "string" ||
    !resolvedRoot ||
    typeof resolvedFile !== "string" ||
    !resolvedFile
  ) {
    return false;
  }
  const rootNorm = path.resolve(resolvedRoot);
  const fileNorm = path.resolve(resolvedFile);
  const cmpRoot =
    process.platform === "win32" ? rootNorm.toLowerCase() : rootNorm;
  const cmpFile =
    process.platform === "win32" ? fileNorm.toLowerCase() : fileNorm;
  const rel = path.relative(cmpRoot, cmpFile);
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel)
  );
}

function sameFileVersion(a, b) {
  return (
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mtimeNs === b.mtimeNs &&
    a.ctimeNs === b.ctimeNs
  );
}

function artifactError(code, message) {
  return Object.assign(new Error(message), { code });
}

/** Read and verify one bounded snapshot from the opened file handle. */
export async function readOutboundArtifact(
  filePath,
  { workspace, expected, signal } = {},
) {
  signal?.throwIfAborted();
  const root = workspace ? await realpath(workspace) : null;
  const resolved = await realpath(filePath);
  if (root && !isPathInsideRoot(root, resolved)) {
    throw artifactError(
      "artifact-outside-workspace",
      "仅允许发送当前工作区内的文件。",
    );
  }
  const before = await lstat(resolved, { bigint: true });
  if (!before.isFile())
    throw artifactError("artifact-not-file", "只能发送普通文件。");
  if (before.size > BigInt(MAX_OUTBOUND_ARTIFACT_BYTES)) {
    throw artifactError("artifact-too-large", "文件超过 20 MiB 传输上限。");
  }
  if (before.size === 0n)
    throw artifactError("artifact-empty", "文件内容为空。");
  const changed = () =>
    artifactError(
      "artifact-unavailable",
      "文件在读取过程中发生变化，请重新选择文件。",
    );
  if (expected && before.size !== BigInt(expected.size)) throw changed();
  const file = await open(
    resolved,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const opened = await file.stat({ bigint: true });
    if (!opened.isFile() || !sameFileVersion(before, opened)) throw changed();
    const verified = await realpath(filePath);
    if (root && !isPathInsideRoot(root, verified)) {
      throw artifactError(
        "artifact-outside-workspace",
        "仅允许发送当前工作区内的文件。",
      );
    }
    if (
      verified !== resolved ||
      !sameFileVersion(opened, await lstat(verified, { bigint: true }))
    ) {
      throw changed();
    }

    const bytes = Buffer.allocUnsafe(Number(opened.size));
    let offset = 0;
    while (offset < bytes.length) {
      signal?.throwIfAborted();
      const { bytesRead } = await file.read(
        bytes,
        offset,
        Math.min(bytes.length - offset, 65536),
        offset,
      );
      if (bytesRead === 0) throw changed();
      offset += bytesRead;
    }
    signal?.throwIfAborted();
    if (!sameFileVersion(opened, await file.stat({ bigint: true })))
      throw changed();
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (expected && expected.digest !== digest) throw changed();
    return { bytes, digest, resolved };
  } finally {
    await file.close();
  }
}

/** Truncate cleanly without breaking UTF-16 surrogate pairs. */
export function clipText(value, maxChars = 60) {
  return clipTextShared(value, maxChars, { collapseWhitespace: false });
}

/** Persist structured task lifecycle status in SQLite records table (`task-status:<key>`). */
export async function saveTaskStatus(store, key, patch) {
  if (
    !store ||
    typeof store.record !== "function" ||
    typeof store.put !== "function" ||
    !key
  )
    return;
  try {
    const recKey = `task-status:${key}`;
    const prev = store.record(recKey);
    const next = {
      ...(prev && typeof prev === "object" ? prev : {}),
      ...patch,
      key,
      updatedAt: Date.now(),
    };
    await store.put(recKey, next);
  } catch {
    // Non-fatal: task execution must not fail because status telemetry could not persist
  }
}

export function readPingReceipt(store, channel, botId) {
  if (!store || typeof store.record !== "function" || !channel || !botId)
    return null;
  const r = store.record(`ping-receipt:${channel}:${botId}`);
  return r && typeof r === "object" ? r : null;
}

/** Encrypt buffer using AES-128-ECB + PKCS7 for WeChat iLink CDN upload. */
export function encryptWeixinCdnBuffer(plaintext, keyBuf) {
  const cipher = createCipheriv("aes-128-ecb", keyBuf, null);
  return Buffer.concat([cipher.update(plaintext), cipher.final()]);
}

function classifyWeixinMediaType(mediaType) {
  const lower = typeof mediaType === "string" ? mediaType.toLowerCase() : "";
  if (lower.startsWith("image/")) return 1; // UploadMediaType.IMAGE
  if (lower.startsWith("video/")) return 2; // UploadMediaType.VIDEO
  return 3; // UploadMediaType.FILE
}

/**
 * Upload and deliver a real file / image / video over Tencent iLink Bot API:
 * getuploadurl -> AES-128-ECB CDN POST -> sendmessage (file_item / image_item / video_item).
 */
export async function sendWeixinMediaFile({
  requestApi,
  baseUrl,
  token,
  toUserId,
  contextToken,
  fileName,
  mediaType,
  bytes,
  signal,
  fetchImpl = fetch,
  cdnBaseUrl = DEFAULT_WEIXIN_CDN_BASE,
  trustedTestOrigins = null,
  baseInfo,
}) {
  if (typeof toUserId !== "string" || !toUserId.trim()) {
    throw Object.assign(new Error("weixin-target-invalid"), {
      code: "weixin-target-invalid",
    });
  }
  const plaintext = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes ?? []);
  const rawsize = plaintext.length;
  if (rawsize <= 0) {
    throw Object.assign(new Error("artifact-empty"), {
      code: "artifact-empty",
    });
  }
  if (rawsize > MAX_OUTBOUND_ARTIFACT_BYTES) {
    throw Object.assign(new Error("artifact-too-large"), {
      code: "artifact-too-large",
    });
  }

  const rawfilemd5 = createHash("md5").update(plaintext).digest("hex");
  const filesize = Math.ceil((rawsize + 1) / 16) * 16;
  const filekey = randomBytes(16).toString("hex");
  const aeskey = randomBytes(16);
  const aeskeyHex = aeskey.toString("hex");
  const uploadMediaType = classifyWeixinMediaType(mediaType);

  const uploadMeta = await requestApi({
    baseUrl,
    token,
    signal,
    timeoutMs: 20000,
    endpoint: "ilink/bot/getuploadurl",
    body: {
      filekey,
      media_type: uploadMediaType,
      to_user_id: toUserId,
      rawsize,
      rawfilemd5,
      filesize,
      no_need_thumb: true,
      aeskey: aeskeyHex,
      ...(baseInfo ? { base_info: baseInfo } : {}),
    },
  });

  const uploadFullUrl =
    typeof uploadMeta?.upload_full_url === "string"
      ? uploadMeta.upload_full_url.trim()
      : "";
  const uploadParam =
    typeof uploadMeta?.upload_param === "string"
      ? uploadMeta.upload_param.trim()
      : "";
  if (!uploadFullUrl && !uploadParam) {
    throw Object.assign(new Error("weixin-upload-url-missing"), {
      code: "weixin-upload-url-missing",
    });
  }

  const rawCdnUrl =
    uploadFullUrl ||
    `${cdnBaseUrl.replace(/\/+$/u, "")}/upload?encrypted_query_param=${encodeURIComponent(uploadParam)}&filekey=${encodeURIComponent(filekey)}`;
  const cdnUrl = assertTrustedWeixinCdnUrl(rawCdnUrl, { trustedTestOrigins });
  const ciphertext = encryptWeixinCdnBuffer(plaintext, aeskey);

  const cdnTimeout = AbortSignal.timeout(60000);
  const cdnSignal = signal ? AbortSignal.any([signal, cdnTimeout]) : cdnTimeout;
  let cdnRes;
  try {
    cdnRes = await fetchImpl(cdnUrl, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array(ciphertext),
      redirect: "error",
      signal: cdnSignal,
    });
  } catch (err) {
    throw Object.assign(new Error("weixin-cdn-network-error", { cause: err }), {
      code: "weixin-cdn-network-error",
    });
  }
  if (!cdnRes.ok) {
    throw Object.assign(new Error(`weixin-cdn-http-${cdnRes.status}`), {
      code: "weixin-cdn-http-error",
      status: cdnRes.status,
    });
  }
  const downloadEncryptedParam =
    cdnRes.headers?.get?.("x-encrypted-param") ?? "";
  if (!downloadEncryptedParam) {
    throw Object.assign(new Error("weixin-cdn-missing-param"), {
      code: "weixin-cdn-missing-param",
    });
  }

  const mediaRef = {
    encrypt_query_param: downloadEncryptedParam,
    aes_key: Buffer.from(aeskeyHex, "utf8").toString("base64"),
    encrypt_type: 1,
  };
  let messageItem;
  if (uploadMediaType === 1) {
    messageItem = {
      type: 2,
      image_item: { media: mediaRef, mid_size: filesize },
    };
  } else if (uploadMediaType === 2) {
    messageItem = {
      type: 5,
      video_item: { media: mediaRef, video_size: filesize },
    };
  } else {
    messageItem = {
      type: 4,
      file_item: {
        media: mediaRef,
        file_name: fileName || "result.bin",
        len: String(rawsize),
      },
    };
  }

  const sendResp = await requestApi({
    baseUrl,
    token,
    signal,
    timeoutMs: 20000,
    endpoint: "ilink/bot/sendmessage",
    body: {
      msg: {
        from_user_id: "",
        to_user_id: toUserId,
        client_id: `sj-weixin-file-${randomBytes(8).toString("hex")}`,
        message_type: 2,
        message_state: 2,
        item_list: [messageItem],
        ...(typeof contextToken === "string" && contextToken
          ? { context_token: contextToken }
          : {}),
      },
      ...(baseInfo ? { base_info: baseInfo } : {}),
    },
  });

  return {
    status: "submitted",
    channel: "weixin",
    fileName: fileName || "result.bin",
    bytes: rawsize,
    messageId: sendResp?.message_id ?? null,
  };
}
