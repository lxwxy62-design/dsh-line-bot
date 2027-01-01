/**
 * Windows cross-process Mutex file lease supervisor (M1)
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

const leaseError = (code) => Object.assign(Error(code), { code });

const MUTEX_HOST_PS = String.raw`
$ErrorActionPreference = 'Stop'
$held = @{}
try {
  while (($line = [Console]::In.ReadLine()) -ne $null) {
    $parts = $line.Split(' ', 3)
    if ($parts.Length -lt 3) { continue }
    $id = $parts[0]; $cmd = $parts[1]; $name = $parts[2]
    if ($cmd -eq 'ACQUIRE') {
      if ($held.ContainsKey($name)) {
        [Console]::Out.WriteLine("$id BUSY")
        continue
      }
      $m = [Threading.Mutex]::new($false, $name)
      $owned = $false
      try {
        try { $owned = $m.WaitOne(0) }
        catch [Threading.AbandonedMutexException] { $owned = $true }
        if (-not $owned) {
          $m.Dispose()
          [Console]::Out.WriteLine("$id BUSY")
        } else {
          $held[$name] = $m
          [Console]::Out.WriteLine("$id ACQUIRED")
        }
      } catch {
        if ($owned) { try { $m.ReleaseMutex() } catch {} }
        $m.Dispose()
        [Console]::Out.WriteLine("$id ERROR")
      }
    } elseif ($cmd -eq 'RELEASE') {
      $m = $held[$name]
      if ($null -ne $m) {
        $held.Remove($name)
        try { $m.ReleaseMutex() } catch {}
        $m.Dispose()
        [Console]::Out.WriteLine("$id RELEASED")
      } else {
        [Console]::Out.WriteLine("$id MISSING")
      }
    }
  }
} finally {
  foreach ($m in $held.Values) {
    try { $m.ReleaseMutex() } catch {}
    $m.Dispose()
  }
  $held.Clear()
}
`;

let activeSupervisor = null;

function ensureSupervisor() {
  if (activeSupervisor?.alive) return activeSupervisor;
  const sysRoot = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
  const pwsh = join(
    sysRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const env = { SystemRoot: sysRoot, WINDIR: sysRoot };
  if (process.env.TEMP) env.TEMP = process.env.TEMP;
  if (process.env.TMP) env.TMP = process.env.TMP;
  const child = spawn(
    pwsh,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(MUTEX_HOST_PS, "utf16le").toString("base64"),
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"], env },
  );
  const pending = new Map();
  let seq = 0;
  let buffer = "";
  const exited = new Promise((res) =>
    child.once("exit", (code, signal) => {
      failAll("lease-unavailable");
      res({ code, signal });
    }),
  );
  const sup = {
    child,
    exited,
    alive: true,
    leases: new Set(),
    hasPending: () => pending.size > 0,
    send(cmd, mutexName, timeoutMs) {
      if (!sup.alive) return Promise.reject(leaseError("lease-unavailable"));
      const id = String(++seq);
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          const errCode =
            cmd === "ACQUIRE" ? "lease-timeout" : "lease-release-timeout";
          failAll(errCode);
          try {
            child.kill();
          } catch {}
          rej(leaseError(errCode));
        }, timeoutMs);
        timer.unref?.();
        pending.set(id, {
          resolve(reply) {
            clearTimeout(timer);
            res(reply);
          },
          reject(err) {
            clearTimeout(timer);
            rej(err);
          },
        });
        try {
          child.stdin.write(`${id} ${cmd} ${mutexName}\n`);
        } catch {
          pending.delete(id);
          clearTimeout(timer);
          rej(leaseError("lease-unavailable"));
        }
      });
    },
  };
  const failAll = (code) => {
    sup.alive = false;
    if (activeSupervisor === sup) activeSupervisor = null;
    for (const lease of sup.leases) lease.alive = false;
    for (const [, waiter] of pending) waiter.reject(leaseError(code));
    pending.clear();
  };
  child.on("error", () => failAll("lease-unavailable"));
  child.stdin.on("error", () => failAll("lease-unavailable"));
  child.stdout.on("error", () => failAll("lease-unavailable"));
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    if (buffer.length > 65536) {
      failAll("lease-protocol-error");
      try {
        child.kill();
      } catch {}
      return;
    }
    let nl;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).replace(/\r$/u, "");
      buffer = buffer.slice(nl + 1);
      const sp = line.indexOf(" ");
      if (sp === -1) continue;
      const id = line.slice(0, sp);
      const status = line.slice(sp + 1).trim();
      const waiter = pending.get(id);
      if (waiter) {
        pending.delete(id);
        waiter.resolve(status);
      }
    }
  });
  child.unref();
  child.stdin.unref?.();
  child.stdout.unref?.();
  activeSupervisor = sup;
  return sup;
}

/**
 * Acquire an exclusive cross-process Windows named Mutex lease for a lock file path.
 *
 * @param {string} lockPath
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<{ verify: () => void, release: () => Promise<void> }>}
 */
export async function acquireFileLease(lockPath, { timeoutMs = 8000 } = {}) {
  if (process.platform !== "win32") throw leaseError("lease-windows-required");
  const abs = resolve(lockPath);
  await mkdir(dirname(abs), { recursive: true });
  const realDir = await realpath(dirname(abs));
  const canonical = join(realDir, basename(abs)).toLowerCase();
  const mutexName = `Global\\DSH-Shuangjin-Lease-${createHash("sha256").update(canonical).digest("hex")}`;
  let sup = ensureSupervisor();
  let reply;
  try {
    reply = await sup.send("ACQUIRE", mutexName, timeoutMs);
  } catch (err) {
    if (
      (err?.code === "lease-unavailable" || err?.code === "lease-timeout") &&
      sup.leases.size === 0
    ) {
      sup = ensureSupervisor();
      reply = await sup.send("ACQUIRE", mutexName, timeoutMs);
    } else {
      throw err;
    }
  }
  if (reply === "BUSY") throw leaseError("lease-busy");
  if (reply !== "ACQUIRED" || !sup.alive) throw leaseError("lease-unavailable");
  const token = { alive: true, released: false };
  sup.leases.add(token);
  return Object.freeze({
    verify() {
      if (token.released || !token.alive || !sup.alive)
        throw leaseError("lease-lost");
    },
    async release() {
      if (token.released) return;
      token.released = true;
      sup.leases.delete(token);
      let releaseErr = null;
      try {
        if (!token.alive || !sup.alive) {
          releaseErr = leaseError("lease-lost");
        } else if (
          (await sup.send("RELEASE", mutexName, 3000)) !== "RELEASED"
        ) {
          releaseErr = leaseError("lease-release-failed");
        }
      } catch (err) {
        releaseErr = err;
      } finally {
        if (sup.leases.size === 0 && !sup.hasPending()) {
          if (activeSupervisor === sup) activeSupervisor = null;
          sup.alive = false;
          try {
            sup.child.stdin.end();
          } catch {}
          let exitTimer;
          const exited = await Promise.race([
            sup.exited,
            new Promise((res) => {
              exitTimer = setTimeout(() => res(null), 3000);
              exitTimer.unref?.();
            }),
          ]);
          clearTimeout(exitTimer);
          if (!exited) {
            try {
              sup.child.kill();
            } catch {}
          }
        }
      }
      if (releaseErr) throw releaseErr;
    },
  });
}

export { acquireFileLease as M1 };
