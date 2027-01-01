import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

const sharedKey = "settings:shared-workspace";
const defaultsKey = "settings:default-workspaces";
const recentKey = "settings:recent-workspaces";
const channels = ["weixin", "qq"];

export function normalizeWorkspace(value) {
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    /[\p{Cc}\p{Cf}]/u.test(value) ||
    !isAbsolute(value.trim())
  ) {
    return null;
  }
  return resolve(value.trim());
}

function workspaceKey(value) {
  const normalized = normalizeWorkspace(value);
  return process.platform === "win32" ? normalized?.toLowerCase() : normalized;
}

function channelAccounts(store) {
  return channels.flatMap((channel) =>
    Object.entries(store.records(`${channel}-account:`)).map(
      ([key, account]) => ({ key, channel, account }),
    ),
  );
}

export function storedSharedWorkspace(store, fallback) {
  return normalizeWorkspace(store.record?.(sharedKey)?.workspace) ?? fallback;
}

export function workspaceDirectoryExists(workspace) {
  try {
    return Boolean(
      workspace &&
      statSync(workspace, { throwIfNoEntry: false })?.isDirectory(),
    );
  } catch {
    return false;
  }
}

export async function selectSharedWorkspace(store, fallback) {
  const shared = storedSharedWorkspace(store, null);
  if (shared) return shared;

  const builtIn = new Set(
    [fallback, join(fallback, "weixin"), join(fallback, "qq")].map(
      workspaceKey,
    ),
  );
  function customPaths(values) {
    const unique = new Map();
    for (const value of values) {
      const path = normalizeWorkspace(value);
      if (!path) continue;
      const key = workspaceKey(path);
      if (!builtIn.has(key)) unique.set(key, path);
    }
    return [...unique.values()];
  }

  const accounts = customPaths(
    channelAccounts(store).map(({ account }) => account?.workspace),
  );
  const defaults = store.record(defaultsKey);
  const candidates = accounts.length
    ? accounts
    : customPaths(channels.map((channel) => defaults?.[channel]));
  if (
    candidates.length === 1 &&
    (await stat(candidates[0]).catch(() => null))?.isDirectory()
  ) {
    return candidates[0];
  }
  return fallback;
}

export function sharedWorkspaceUpdate(
  store,
  workspace,
  routeKey,
  clearModelFor,
) {
  const entries = [];
  const existing = storedSharedWorkspace(store, null);
  if (existing && workspaceKey(existing) === workspaceKey(workspace))
    workspace = existing;
  if (store.record(sharedKey)?.workspace !== workspace)
    entries.push([sharedKey, { workspace }]);

  const defaults = store.record(defaultsKey);
  if (defaults?.weixin !== workspace || defaults?.qq !== workspace) {
    entries.push([defaultsKey, { weixin: workspace, qq: workspace }]);
  }

  const accounts = channelAccounts(store);
  const previous = accounts.map(({ account }) => account?.workspace);
  const recent = store.record(recentKey)?.items;
  const recentItems = [];
  const seen = new Set();
  for (const path of [
    workspace,
    ...previous,
    ...(Array.isArray(recent) ? recent : []),
  ]) {
    const normalized = normalizeWorkspace(path);
    if (!normalized) continue;
    const key = workspaceKey(normalized);
    if (!seen.has(key)) {
      seen.add(key);
      recentItems.push(normalized);
    }
    if (recentItems.length === 6) break;
  }
  if (JSON.stringify(recent) !== JSON.stringify(recentItems))
    entries.push([recentKey, { items: recentItems }]);

  const policy = store.record("business:policy");
  for (const { key, channel, account } of accounts) {
    if (!account || typeof account !== "object") continue;
    if (account.workspace !== workspace) {
      const scopeKey = routeKey(channel, account);
      const binding = scopeKey ? store.binding(scopeKey) : null;
      const bindingWorkspace = workspaceKey(binding?.workspace);
      if (
        binding?.sessionId &&
        bindingWorkspace &&
        bindingWorkspace !== workspaceKey(workspace)
      ) {
        const id = createHash("sha256")
          .update(JSON.stringify([scopeKey, bindingWorkspace]))
          .digest("hex");
        entries.push([`workspace-binding:${id}`, { scopeKey, binding }]);
      }
    }
    if (
      account.workspace !== workspace ||
      (key === clearModelFor &&
        (account.confirmedSessionModel || account.lastSessionModelFailure))
    ) {
      entries.push([
        key,
        {
          ...account,
          workspace,
          confirmedSessionModel: null,
          lastSessionModelFailure: null,
        },
      ]);
    }
  }

  if (policy?.enabled && policy.workspace !== workspace) {
    entries.push(["business:policy", { ...policy, enabled: false }]);
  }
  return entries;
}
