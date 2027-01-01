/**
 * Outbound artifact staging, image validation/compression & MIME helpers
 */
import { randomUUID } from "node:crypto";
import {
  mkdtemp,
  open as openStagedArtifact,
  readFile as G5,
  rm as u4,
  unlink as D2,
} from "node:fs/promises";
import { tmpdir as E5 } from "node:os";
import { basename, extname as C5, isAbsolute, join, resolve } from "node:path";
import { formatTemplate as T, recordRuntimeFault } from "./shared-utils.mjs";
import { readOutboundArtifact } from "./v331-features.mjs";

const D5 = mkdtemp,
  j5 = isAbsolute,
  V5 = join,
  Q6 = join,
  A5 = resolve,
  U5 = basename,
  M5 = basename;

var n4 =
  "当前会话模型不支持直接接收图片输入。用户发送的图片已作为文件保存到工作区（见下方文件清单）。请使用可用工具分析这些图片文件后回答，例如 run_code 或 pwsh 读取字节、解析元数据、调用图像处理或 OCR 库；不要假设自己能直接看到图片内容。";
function o4($) {
  return T(
    "图片超过原图接收上限 {maxMb} MB，请压缩后重试，或在通用设置的附件中调整上限。",
    { maxMb: Math.round(($ / 1048576) * 100) / 100 },
  );
}
class p0 extends Error {
  constructor($, J, Z, N = {}) {
    super(J, N);
    ((this.name = "ImagePromptError"), (this.code = $), (this.userMessage = Z));
  }
}
function N5($) {
  if (typeof $ !== "string") return;
  return (
    $.replaceAll("\\", "/")
      .split("/")
      .at(-1)
      ?.replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, 255) || void 0
  );
}
function r4($) {
  if (
    $.length >= 8 &&
    $[0] === 137 &&
    $[1] === 80 &&
    $[2] === 78 &&
    $[3] === 71 &&
    $[4] === 13 &&
    $[5] === 10 &&
    $[6] === 26 &&
    $[7] === 10
  )
    return "image/png";
  if ($.length >= 3 && $[0] === 255 && $[1] === 216 && $[2] === 255)
    return "image/jpeg";
  if ($.length >= 6) {
    let J = $.subarray(0, 6).toString("ascii");
    if (J === "GIF87a" || J === "GIF89a") return "image/gif";
  }
  if (
    $.length >= 12 &&
    $.subarray(0, 4).toString("ascii") === "RIFF" &&
    $.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return "image/webp";
  return null;
}
function s4($) {
  if (Buffer.isBuffer($) || $ instanceof Uint8Array)
    return { data: Buffer.from($) };
  let J = $?.data ?? $?.buffer;
  if (Buffer.isBuffer(J) || J instanceof Uint8Array)
    return { data: Buffer.from(J), name: $?.name ?? $?.filename };
  return null;
}
var Y5 = new Map([
    ["image/png", ".png"],
    ["image/jpeg", ".jpg"],
    ["image/gif", ".gif"],
    ["image/webp", ".webp"],
  ]),
  _5 = /\.(?:png|jpe?g|gif|webp)$/i;
function L1($, J, Z) {
  let N = Y5.get(J) ?? ".img",
    Y = N5($);
  if (Y && _5.test(Y)) return Y;
  return `${Y ?? `image-${Z + 1}`}${N}`;
}
function t4($) {
  if (!Array.isArray($)) return [];
  return $.filter((J) => J?.type === "image").map((J, Z) => ({
    name: L1(J.name, J.mediaType, Z),
    ...(typeof J.mediaType === "string" && J.mediaType.trim()
      ? { mediaType: J.mediaType.trim() }
      : {}),
    data: Buffer.from(typeof J.data === "string" ? J.data : "", "base64"),
  }));
}
function a4($) {
  return Array.isArray($) ? $.filter((J) => J?.type !== "image") : $;
}
function L2($) {
  return (
    $?.code === "attachment-error" &&
    $?.details?.reason === "MODEL_DOES_NOT_SUPPORT_IMAGES"
  );
}
var e4 = Object.freeze({
  maxDownloadMb: 30,
  maxImageMb: 5,
  maxTotalMb: 20,
  maxImages: 20,
});
function X5($) {
  if (!$ || typeof $ !== "object" || Array.isArray($)) return null;
  let J = {};
  for (let Z of Object.keys(e4)) {
    let N = $[Z],
      Y =
        typeof N === "string" && /^\d+$/.test(N.trim()) ? Number(N.trim()) : N;
    if (!Number.isSafeInteger(Y) || Y < 1 || !Number.isSafeInteger(Y * 1048576))
      return null;
    J[Z] = Y;
  }
  if (J.maxDownloadMb < J.maxImageMb || J.maxTotalMb < J.maxImageMb)
    return null;
  return Object.freeze(J);
}
function $6($ = e4) {
  let J = X5($);
  if (!J) throw TypeError("Invalid image input settings");
  return Object.freeze({
    maxDownloadBytes: J.maxDownloadMb * 1048576,
    maxImageBytes: J.maxImageMb * 1048576,
    maxTotalImageBytes: J.maxTotalMb * 1048576,
    maxImages: J.maxImages,
  });
}
var H2 = 64000000,
  Q5 = [
    [2048, 80],
    [1536, 70],
    [1024, 60],
  ],
  J6;
async function L5() {
  return (
    (J6 ??= import("sharp").then(($) => $.default).catch(() => null)),
    J6
  );
}
var H5 =
    "图片原文件已保存到工作区，文件清单中的图片序号与本条消息一致。图片内容块可能经过缩放或压缩；需要查看细节时可用工具读取原文件。",
  z5 =
    "部分图片未直接提供给模型，图片序号：{indexes}。原文件已保存，请使用可用工具读取或分析；不要假设自己已看到这些图片。",
  Z6 =
    "宿主拒绝了本次图片输入。原图已保存到工作区，请根据文件清单使用可用工具读取或分析，不要假设自己已看到图片。";
function N6($, J) {
  if ($.length > J.maxImages)
    throw new p0(
      "too-many-images",
      "Too many inbound images",
      T("一次最多只能处理 {maxImages} 张图片。", { maxImages: J.maxImages }),
    );
  let Z = () =>
    new p0(
      "image-too-large",
      `Image exceeds ${J.maxDownloadBytes} bytes`,
      o4(J.maxDownloadBytes),
    );
  for (let N of $)
    if (Number.isFinite(N?.size) && N.size > J.maxDownloadBytes) throw Z();
  return $.map((N, Y) => ({
    async load({ signal: _ } = {}) {
      _?.throwIfAborted();
      let X;
      try {
        X =
          N.data === void 0
            ? await N.load?.({ signal: _, maxBytes: J.maxDownloadBytes })
            : N.data;
      } catch (V) {
        if (_?.aborted) throw _.reason ?? V;
        if (V?.code === "image-too-large") throw Z();
        if (V instanceof p0 || ["AbortError", "TimeoutError"].includes(V?.name))
          throw V;
        throw new p0(
          "image-download-failed",
          "Unable to download image",
          T("图片下载失败，请重新发送后再试。"),
          { cause: V },
        );
      }
      _?.throwIfAborted();
      let G = s4(X);
      if (!G?.data.length)
        throw new p0(
          "invalid-image-data",
          "Empty image",
          T("未能读取图片内容，请重新发送。"),
        );
      if (G.data.length > J.maxDownloadBytes) throw Z();
      let U = r4(G.data);
      if (!U)
        throw new p0(
          "unsupported-image-type",
          "Unsupported image",
          T("暂不支持该图片格式，请发送 JPEG、PNG、WebP 或 GIF 图片。"),
        );
      return {
        data: G.data,
        mediaType: U,
        name: `${Y + 1}-${L1(G.name ?? N.name, U, Y)}`,
      };
    },
  }));
}
async function O5($, J, Z, { signal: N, sharpLoader: Y = L5 } = {}) {
  if ((N?.throwIfAborted(), Z <= 0)) return null;
  let _ = await Y();
  if ((N?.throwIfAborted(), !_))
    return $.length <= Z ? { data: $, mediaType: J } : null;
  try {
    let X = await _($, { limitInputPixels: H2 }).metadata();
    if ((N?.throwIfAborted(), X.width * X.height > H2)) return null;
    if ((X.pages ?? 1) > 1 || J === "image/gif")
      return $.length <= Z ? { data: $, mediaType: J } : null;
    if ($.length <= Z && X.width <= 2048 && X.height <= 2048)
      return { data: $, mediaType: J };
    for (let [G, U] of Q5) {
      N?.throwIfAborted();
      let V = _($, { limitInputPixels: H2 }).rotate().resize({
          width: G,
          height: G,
          fit: "inside",
          withoutEnlargement: !0,
        }),
        Q = X.hasAlpha
          ? await V.png({ compressionLevel: 9 }).toBuffer()
          : await V.jpeg({ quality: U }).toBuffer();
      if ((N?.throwIfAborted(), Q.length <= Z))
        return { data: Q, mediaType: X.hasAlpha ? "image/png" : "image/jpeg" };
    }
  } catch (X) {
    N?.throwIfAborted();
    recordRuntimeFault("harness:image-compress", X);
  }
  return null;
}
async function Y6($, J, { signal: Z, sharpLoader: N } = {}) {
  let Y = [],
    _ = [],
    X = J.maxTotalImageBytes;
  for (let [G, U] of $.files.entries()) {
    Z?.throwIfAborted();
    let V = await G5(V5($.directory, U5(U.path)), { signal: Z }),
      Q = await O5(V, U.mediaType, Math.min(J.maxImageBytes, X), {
        signal: Z,
        sharpLoader: N,
      });
    if (!Q) {
      _.push(G + 1);
      continue;
    }
    ((X -= Q.data.length),
      Y.push(
        {
          type: "text",
          text: T("图片 {index}（原图文件：{name}）", {
            index: G + 1,
            name: U.name,
          }),
        },
        {
          type: "image",
          mediaType: Q.mediaType,
          data: Q.data.toString("base64"),
          name: L1(U.name.replace(/\.[^.]+$/, ""), Q.mediaType, G),
        },
      ));
  }
  if ((Y.push({ type: "text", text: T(H5) }), _.length))
    Y.push({ type: "text", text: T(z5, { indexes: _.join(", ") }) });
  return Y;
}
function _6($) {
  return (
    ["attachment-error", "session/attachment-invalid"].includes($?.code) &&
    [
      "MODEL_DOES_NOT_SUPPORT_IMAGES",
      "IMAGE_TOO_LARGE",
      "IMAGES_TOO_LARGE",
      "IMAGE_TOO_MANY_PIXELS",
      "TOO_MANY_IMAGES",
    ].includes($?.details?.reason)
  );
}
var S5 = "weixin_return_file",
  z2 = "sj-weixin-outbound-artifact",
  P5 = new Map([
    [".csv", "text/csv"],
    [".doc", "application/msword"],
    [
      ".docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    [".gif", "image/gif"],
    [".html", "text/html"],
    [".jpeg", "image/jpeg"],
    [".jpg", "image/jpeg"],
    [".json", "application/json"],
    [".md", "text/markdown"],
    [".pdf", "application/pdf"],
    [".png", "image/png"],
    [".rar", "application/vnd.rar"],
    [".txt", "text/plain"],
    [".webp", "image/webp"],
    [".xls", "application/vnd.ms-excel"],
    [
      ".xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
    [".xml", "application/xml"],
    [".zip", "application/zip"],
  ]),
  w$ = new WeakMap();
var U6 = new WeakMap(),
  O2;
function R5() {
  return (
    (O2 ??= D5(Q6(E5(), "sj-weixin-outbound-")).catch(($) => {
      throw ((O2 = void 0), $);
    })),
    O2
  );
}
async function cleanupOutboundStaging() {
  let pending = O2;
  if (!pending) return;
  O2 = void 0;
  try {
    let dir = await pending;
    if (dir) await u4(dir, { recursive: !0, force: !0 });
  } catch {}
}
function I$($, J, Z) {
  let N = Error(J, Z === void 0 ? void 0 : { cause: Z });
  return ((N.code = $), N);
}
function T5($) {
  let J =
    typeof $?.session?.snapshotEvents === "function"
      ? $.session.snapshotEvents()
      : $?.session?.events;
  if (!Array.isArray(J)) return null;
  let Z = null;
  for (let N of J)
    if (N?.type === "turn/start")
      Z = Number.isInteger(N.data?.turn) ? N.data.turn : null;
    else if (N?.type === "turn/end" && N.data?.turn === Z) Z = null;
  return Number.isInteger(Z) && Z >= 0 ? Z : null;
}
function b$($) {
  let J = $?.id ?? $?.header?.id;
  return typeof J === "string" && J ? J : null;
}
function f0($, J) {
  return `${$}\x00${J}`;
}
function B2($, J) {
  return `${$}\x00${J}`;
}
function f5($) {
  let J = String($ ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\p{Cf}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!J) return "result.bin";
  return [...J].slice(0, 255).join("");
}
function x5($) {
  return P5.get(C5($).toLowerCase()) ?? "application/octet-stream";
}
async function b5(workspace, cwd, filePath, signal) {
  let storagePath;
  try {
    const source = j5(filePath) ? filePath : A5(cwd, filePath);
    const { bytes, digest, resolved } = await readOutboundArtifact(source, {
      workspace,
      signal,
    });
    signal?.throwIfAborted();
    const candidate = Q6(await R5(), `${randomUUID()}.artifact`);
    const file = await openStagedArtifact(candidate, "wx", 0o600);
    storagePath = candidate;
    try {
      await file.writeFile(bytes, { signal });
    } finally {
      await file.close();
    }
    signal?.throwIfAborted();
    const fileName = f5(M5(source));
    return Object.freeze({
      fileName,
      mediaType: x5(fileName),
      size: bytes.length,
      digest,
      storagePath,
      sourcePath: resolved,
    });
  } catch (err) {
    if (storagePath) await D2(storagePath).catch(() => {});
    if (!signal?.aborted) recordRuntimeFault("harness:artifact-stage", err);
    if (err?.code?.startsWith?.("artifact-")) throw err;
    if (signal?.aborted) throw signal.reason ?? err;
    throw I$("artifact-unavailable", "The requested file is unavailable.", err);
  }
}
function w5($) {
  return Object.freeze({
    artifactId: $.artifactId,
    fileName: $.fileName,
    size: $.size,
  });
}
function H1($) {
  return $.artifactId;
}
function t0($) {
  let J = w$.get($);
  if (!J) return;
  if (((J.releaseRequested = !0), J.materializing > 0)) {
    J.cleanupRequested = !0;
    return;
  }
  let Z = [...(U6.get($) ?? [])];
  if (Z.length > 0) {
    if (!J.cleanupDeferred)
      ((J.cleanupDeferred = !0),
        Promise.allSettled(Z).finally(() => {
          ((J.cleanupDeferred = !1), t0($));
        }));
    return;
  }
  (w$.delete($),
    U6.delete($),
    J.onCleanup?.(),
    D2(J.path).catch(() => {
      return;
    }));
}

export {
  $6,
  B2,
  H1,
  I$,
  L2,
  N6,
  S5,
  T5,
  Y6,
  _6,
  a4,
  b$,
  b5,
  cleanupOutboundStaging,
  f0,
  f5,
  n4,
  r4,
  t0,
  t4,
  w$,
  w5,
  z2,
};
