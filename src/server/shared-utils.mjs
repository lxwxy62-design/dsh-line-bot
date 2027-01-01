import { appendFile, mkdir, rename, stat } from "node:fs/promises";
import { dirname, join as joinPath, resolve as resolvePath } from "node:path";

const DEFAULT_FAULT_LIMIT = 50;
const _runtimeFaults = [];

/**
 * Truncate text safely for desktop notification and reminder summaries.
 *
 * @param {unknown} value
 * @param {number} [maxChars=160]
 * @param {{ collapseWhitespace?: boolean }} [options]
 * @returns {string}
 */
export function clipTextShared(
  value,
  maxChars = 60,
  { collapseWhitespace = false } = {},
) {
  if (typeof value !== "string") return "";
  let cleaned = value.replace(/[\p{Cc}\p{Cf}]/gu, " ");
  if (collapseWhitespace) {
    cleaned = cleaned.replace(/\s+/gu, " ");
  }
  const chars = [...cleaned.trim()];
  const limit =
    Number.isFinite(maxChars) && maxChars >= 0 ? Math.floor(maxChars) : 60;
  if (chars.length <= limit) return chars.join("");
  return `${chars.slice(0, limit).join("")}…`;
}

/**
 * Compare two local filesystem paths canonically across Windows case/trailing-slash differences.
 *
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function sameLocalPath(a, b) {
  const valid = (p) =>
    typeof p === "string" && p.trim().length > 0 && p.length <= 4096;
  if (!valid(a) || !valid(b)) return false;
  const resolvedA = resolvePath(a);
  const resolvedB = resolvePath(b);
  return process.platform === "win32"
    ? resolvedA.toLowerCase() === resolvedB.toLowerCase()
    : resolvedA === resolvedB;
}

/**
 * Record a sanitized runtime fault in an in-memory ring buffer (zero disk writes).
 * Surfaces in ChannelManager.diagnosticReport().recentFaults for production troubleshooting.
 *
 * @param {string} scope
 * @param {unknown} err
 * @returns {{ scope: string, code: string, message: string, at: string } | null}
 */
const SAFE_FAULT_CODES = new Set([
  "AbortError",
  "TimeoutError",
  "TypeError",
  "Error",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENOSPC",
  "EPERM",
  "EACCES",
  "ENOENT",
  "weixin-stale-token",
  "weixin-invalid-updates",
  "weixin-poll-watchdog-timeout",
  "weixin-network-error",
  "weixin-http-error",
  "weixin-wake-reconnect",
  "weixin-timeout-or-cancelled",
  "weixin-provider-rejected",
  "weixin-invalid-response",
  "qq-delivery-unknown",
  "qq-not-connected",
  "qq-connect-timeout",
  "qq-gateway-error",
  "qq-gateway-ended",
  "qq-cancelled",
  "store-backpressure",
  "store-closed",
  "lease-lost",
  "store-invalid",
  "store-conflict",
  "store-disappeared",
  "store-io-failed",
  "credential-unavailable",
  "credential-timeout",
  "message-tracking-stale",
  "backup-invalid",
  "backup-manifest-invalid",
]);
export function safeFault(scope, rawCode, at) {
  const code =
    typeof rawCode === "string" &&
    (SAFE_FAULT_CODES.has(rawCode) || /^E_\d{1,5}$/u.test(rawCode))
      ? rawCode
      : "error";
  return {
    scope:
      typeof scope === "string" &&
      /^(?:scope-\d{1,5}|(?:weixin|qq|accounts|business-ipc|harness|channel-manager|session-bridge|desktop-notify|reminder|delivery-reconcile):[a-zA-Z-]{1,40})$/u.test(
        scope,
      )
        ? scope
        : "unknown",
    code,
    message: code,
    at:
      typeof at === "string" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(at)
        ? at
        : "",
  };
}
export function recordRuntimeFault(scope, err) {
  try {
    const entry = Object.freeze(
      safeFault(scope, err?.code ?? err?.name, new Date().toISOString()),
    );
    _runtimeFaults.push(entry);
    if (_runtimeFaults.length > DEFAULT_FAULT_LIMIT) {
      _runtimeFaults.splice(0, _runtimeFaults.length - DEFAULT_FAULT_LIMIT);
    }
    return entry;
  } catch {
    return null;
  }
}

/**
 * Return recent sanitized runtime faults (most recent last), capped to a safe count.
 *
 * @param {number} [limit=25]
 * @returns {Array<{ scope: string, code: string, message: string, at: string }>}
 */
export function getRecentRuntimeFaults(limit = 25) {
  const n = Number.isFinite(limit)
    ? Math.max(0, Math.min(DEFAULT_FAULT_LIMIT, Math.floor(limit)))
    : 25;
  if (n === 0) return [];
  return _runtimeFaults.slice(-n);
}

/** Reset the in-memory runtime fault ring buffer (primarily for test isolation). */
export function clearRuntimeFaults() {
  _runtimeFaults.length = 0;
}

/**
 * Interpolate `{key}` placeholders in localized templates.
 *
 * @param {string} template
 * @param {Record<string, unknown> | null | undefined} vars
 * @returns {string}
 */
export function formatTemplate(template, vars) {
  if (typeof template !== "string" || vars == null) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    Object.hasOwn(vars, key) ? String(vars[key]) : match,
  );
}

/**
 * Run an abort-aware async factory under an AbortSignal + timeout ceiling.
 *
 * @template TResult
 * @param {(signal: AbortSignal) => Promise<TResult>} fn
 * @param {{ signal?: AbortSignal, timeoutMs?: number }} [options]
 * @returns {Promise<TResult>}
 */
export function withTimeout(fn, { signal, timeoutMs = 10000 } = {}) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combined = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;
  return new Promise((resolve, reject) => {
    if (combined.aborted) {
      reject(combined.reason);
      return;
    }
    const onAbort = () => {
      combined.removeEventListener("abort", onAbort);
      reject(combined.reason);
    };
    combined.addEventListener("abort", onAbort, { once: true });
    Promise.resolve()
      .then(() => {
        combined.throwIfAborted();
        return fn(combined);
      })
      .then(
        (val) => {
          combined.removeEventListener("abort", onAbort);
          resolve(val);
        },
        (err) => {
          combined.removeEventListener("abort", onAbort);
          reject(err);
        },
      );
  });
}

/**
 * Encode a URL/payload string as a base64 PNG QR data URL.
 *
 * @param {string} text
 * @returns {Promise<string>}
 */
export async function encodeQrDataUrl(text) {
  const mod = await import("qrcode");
  return (mod.default ?? mod).toDataURL(text, {
    errorCorrectionLevel: "M",
    margin: 4,
    scale: 5,
    type: "image/png",
  });
}

/**
 * Append a line to a size-rotated debug log under ~/.dsh/integrations/shuangjin-weixin/
 * only when DSH_WEIXIN_DEBUG=1 is explicitly enabled.
 *
 * @param {string} fileName
 * @param {string} line
 * @param {number} [maxBytes=200000]
 */
export function appendDebugLog(fileName, line, maxBytes = 200000) {
  if (process.env.DSH_WEIXIN_DEBUG !== "1") return Promise.resolve();
  try {
    const safeName = String(fileName || "debug.log").replace(/[\\/]/gu, "_");
    const dshHome =
      process.env.DSH_HOME ||
      joinPath(process.env.USERPROFILE || process.env.HOME || ".", ".dsh");
    const logPath = joinPath(
      dshHome,
      "integrations",
      "shuangjin-weixin",
      safeName,
    );
    const payload = `${new Date().toISOString()} ${String(line ?? "")}\n`;
    return mkdir(dirname(logPath), { recursive: true })
      .then(async () => {
        try {
          if ((await stat(logPath)).size > maxBytes) {
            await rename(logPath, `${logPath}.1`);
          }
        } catch {}
        await appendFile(logPath, payload);
      })
      .catch(() => {});
  } catch {
    return Promise.resolve();
  }
}
