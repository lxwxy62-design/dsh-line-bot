/**
 * Persistent integration state store & atomic backup manager
 */
import { spawn as UJ } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir as LJ } from "node:fs/promises";
import { dirname as QJ, isAbsolute as o$, join } from "node:path";
import { M1 } from "./file-lease.mjs";
import { f0 } from "./media-artifacts.mjs";
import { withTimeout as u } from "./shared-utils.mjs";
import { R1, S, f, l$, s, v2 } from "./session-storage.mjs";
import { Q0, v1 } from "./session-bridge.mjs";

const T3 = join,
  G0 = join;

var r2 = ($) => createHash("sha256").update($).digest("hex"),
  l0 = ($) => typeof $ === "string" && /^[A-Za-z0-9_-]{1,128}$/u.test($),
  q3 = ($) =>
    typeof $ === "string" &&
    $.trim() &&
    $.isWellFormed() &&
    Array.from($).length <= 500 &&
    Buffer.byteLength($, "utf8") <= 2000,
  $0 = ($, J, Z = {}) => ({ status: $, reason: J, retryable: !1, ...Z }),
  P0 = ($) => r2(JSON.stringify({ exports: [], text: $ })),
  W0 = ($, J) => r2(JSON.stringify([$, J])),
  P3 = ($, J, Z) => `n-${r2(JSON.stringify([$, J, Z]))}`;
export function deliveryRecordKey(namespace, botId, ownerUserId, operationId) {
  return `${namespace}:${P3(botId, ownerUserId, operationId)}`;
}
class i0 {
  #$;
  #J;
  #N;
  #Z;
  #_;
  #Q;
  #Y = new Map();
  #H = Promise.resolve();
  constructor({
    store: $,
    account: J,
    policy: Z,
    now: N = Date.now,
    namespace: Y = "business-delivery",
    usageKey: _ = "business:usage",
  }) {
    if (!$ || typeof J !== "function" || typeof Z !== "function")
      throw TypeError("Notification dependencies required");
    ((this.#$ = $),
      (this.#J = J),
      (this.#N = Z),
      (this.#Z = N),
      (this.#_ = Y),
      (this.#Q = _));
  }
  #z($) {
    let J = this.#H.then($);
    return ((this.#H = J.catch(() => {})), J);
  }
  #L($) {
    let J = this.#J($);
    return J?.ownerUserId && J?.workspace
      ? { account: J, binding: W0($, J.ownerUserId) }
      : null;
  }
  readiness($) {
    let J = this.#L($);
    return $0(
      "READINESS",
      J?.account.ready
        ? "owner-conversation-ready"
        : "owner-conversation-not-ready",
      { ready: J?.account.ready === !0 },
    );
  }
  #X($, J, Z) {
    let N = P3($, Z.account.ownerUserId, J),
      Y = this.#$.record(`${this.#_}:${N}`);
    if (!Y && this.#_ === "business-delivery") {
      let G = this.#$.record(`legacy-wx-delivery:${$}:${N}`);
      if (
        G &&
        G.key === Z.account.ownerUserId &&
        (G.payload?.kind === "notification" || G.kind === "notification")
      )
        Y = {
          status: G.status ?? "SENT",
          sourceRevision: G.payload?.sourceRevision ?? G.sourceRevision,
          createdAt: G.createdAt,
          completedAt: G.completedAt,
        };
    }
    let _ = { botId: $, ownerBinding: Z.binding, operationId: J };
    if (!Y) return $0("NOT_FOUND", "operation-not-found", _);
    let X =
      Y.status === "IN_FLIGHT" || Y.status === "DISPATCHING"
        ? "UNKNOWN"
        : Y.status;
    return $0(
      X,
      X === "SENT"
        ? "provider-confirmed-not-recipient-read"
        : "no-automatic-replay",
      {
        ..._,
        deliveryId: N,
        sourceRevision: Y.sourceRevision,
        createdAt: Y.createdAt,
        ...(Y.completedAt ? { completedAt: Y.completedAt } : {}),
        dispatched: ["SENT", "UNKNOWN"].includes(X),
        confirmed: X === "SENT",
      },
    );
  }
  status({ botId: $, operationId: J }) {
    if (!l0($) || !l0(J)) return $0("REJECTED", "invalid-operation");
    let Z = this.#L($);
    return Z ? this.#X($, J, Z) : $0("NOT_READY", "account-unavailable");
  }
  history($) {
    let J = this.#L($);
    if (!J) return $0("NOT_READY", "account-unavailable");
    let Z = new Map();
    for (let Y of Object.values(this.#$.records(`${this.#_}:`)))
      if (Y.botId === $ && Y.ownerBinding === J.binding && l0(Y.operationId))
        Z.set(
          Y.operationId,
          Math.max(Z.get(Y.operationId) ?? 0, Y.createdAt ?? 0),
        );
    for (let Y of this.#_ === "business-delivery"
      ? Object.values(this.#$.records(`legacy-wx-delivery:${$}:`))
      : []) {
      let _ = Y.payload?.operationId ?? Y.operationId;
      if (
        Y.key === J.account.ownerUserId &&
        l0(_) &&
        (Y.payload?.kind === "notification" || Y.kind === "notification")
      )
        Z.set(_, Math.max(Z.get(_) ?? 0, Y.createdAt ?? 0));
    }
    let N = [...Z.entries()]
      .sort((Y, _) => _[1] - Y[1])
      .slice(0, 20)
      .map(([Y]) => this.#X($, Y, J));
    return $0("HISTORY", "recent-notifications", { items: N });
  }
  async automatic($, J) {
    return this.#z(async () => {
      let Z = this.#N($?.botId),
        N = this.#L($?.botId),
        Y = {
          botId: $?.botId,
          operationId: $?.operationId,
          sourceRevision: $?.sourceRevision,
          ...(N ? { ownerBinding: N.binding } : {}),
        };
      if (
        !l0($?.botId) ||
        !l0($?.operationId) ||
        !q3($?.text) ||
        $.sourceRevision !== P0($.text) ||
        !Number.isFinite($.expiresAt) ||
        $.expiresAt <= this.#Z() ||
        $.expiresAt > this.#Z() + 5000
      )
        return $0("REJECTED", "invalid-automatic-notification", Y);
      if (
        !N ||
        !Z ||
        Z.enabled !== !0 ||
        Z.policyId !== $.policyId ||
        Z.botId !== $.botId ||
        Z.ownerBinding !== N.binding ||
        Z.workspace !== N.account.workspace
      )
        return $0("REJECTED", "host-automatic-policy-required", Y);
      return this.#U($, N, J, !0);
    });
  }
  preview({ botId: $, operationId: J, text: Z }) {
    if (!l0($) || !l0(J) || !q3(Z))
      return $0("REJECTED", "invalid-notification");
    let N = this.#L($);
    if (!N) return $0("REJECTED", "explicit-owner-account-required");
    let Y = this.#Z();
    for (let [U, V] of this.#Y) if (V.expiresAt <= Y) this.#Y.delete(U);
    if (this.#Y.size >= 128) return $0("NOT_READY", "approval-capacity");
    let _ = randomUUID(),
      X = P0(Z),
      G = Y + 120000;
    return (
      this.#Y.set(_, {
        botId: $,
        operationId: J,
        text: Z,
        sourceRevision: X,
        expiresAt: G,
        owner: N.account.ownerUserId,
        workspace: N.account.workspace,
        scopeRevision: N.account.scopeRevision ?? null,
      }),
      $0("PREVIEW", "owner-only-confirmation-required", {
        botId: $,
        operationId: J,
        approvalId: _,
        sourceRevision: X,
        expiresAt: G,
        text: Z,
        target: "扫码绑定的本人",
        ready: N.account.ready === !0,
      })
    );
  }
  confirm($, J) {
    return this.#z(async () => {
      let Z = this.#Y.get($?.approvalId);
      if (
        !Z ||
        $.confirm !== !0 ||
        Z.expiresAt <= this.#Z() ||
        $.botId !== Z.botId ||
        $.operationId !== Z.operationId ||
        $.sourceRevision !== Z.sourceRevision
      )
        return $0("REJECTED", "current-host-approval-required");
      this.#Y.delete($.approvalId);
      let N = this.#L(Z.botId);
      if (
        !N ||
        N.account.ownerUserId !== Z.owner ||
        N.account.workspace !== Z.workspace ||
        (N.account.scopeRevision ?? null) !== Z.scopeRevision
      )
        return $0("REJECTED", "account-or-workspace-changed");
      return this.#U({ ...Z, expiresAt: Z.expiresAt }, N, J, !1);
    });
  }
  async #U($, J, Z, N) {
    let { botId: Y, operationId: _, sourceRevision: X, text: G } = $,
      U = {
        botId: Y,
        operationId: _,
        sourceRevision: X,
        ownerBinding: J.binding,
      },
      V = this.#X(Y, _, J);
    if (V.status !== "NOT_FOUND")
      return V.sourceRevision === X
        ? V
        : $0("REJECTED", "operation-content-conflict", U);
    if (!J.account.ready || typeof J.account.send !== "function")
      return $0("NOT_READY", "owner-conversation-not-ready", U);
    if (Z?.aborted || this.#Z() >= $.expiresAt)
      return $0("NOT_READY", "cancelled-before-dispatch", U);
    if (N) {
      let D = this.#$.record(this.#Q) ?? { times: [] };
      if (!Array.isArray(D.times) || D.times.some((B) => !Number.isFinite(B)))
        return $0("NOT_READY", "business-usage-invalid", U);
      let W = D.times.filter((B) => this.#Z() - B < 3600000 && B <= this.#Z());
      if (W.length >= 20)
        return $0("NOT_READY", "automatic-policy-hourly-limit", U);
      (W.push(this.#Z()), await this.#$.put(this.#Q, { times: W }));
    }
    let Q = P3(Y, J.account.ownerUserId, _),
      L = `${this.#_}:${Q}`,
      H = {
        status: "IN_FLIGHT",
        botId: Y,
        operationId: _,
        sourceRevision: X,
        ownerBinding: J.binding,
        createdAt: this.#Z(),
        ...(J.account.parentBotId
          ? {
              parentBotId: J.account.parentBotId,
              targetAlias: J.account.targetAlias,
            }
          : {}),
      };
    if (!(await this.#$.putIfAbsent(L, H))) return this.#X(Y, _, J);
    let z = "UNKNOWN";
    try {
      (Z?.throwIfAborted(), this.#$.verify());
      let D = this.#L(Y),
        W = this.#N(Y);
      if (
        !D?.account.ready ||
        D.binding !== J.binding ||
        D.account.workspace !== J.account.workspace ||
        (D.account.scopeRevision ?? null) !==
          (J.account.scopeRevision ?? null) ||
        (N && (!W?.enabled || W.policyId !== $.policyId))
      )
        throw Error("scope-changed");
      (await u((B) => D.account.send(G, B), {
        signal: Z,
        timeoutMs: Math.max(1, Math.min(15000, $.expiresAt - this.#Z())),
      }),
        (z = "SENT"));
    } catch {}
    return (
      await this.#$.put(L, { ...H, status: z, completedAt: this.#Z() }),
      this.#X(Y, _, J)
    );
  }
  async recover() {
    let $ = [];
    for (let [J, Z] of Object.entries(this.#$.records(`${this.#_}:`)))
      if (Z.status === "IN_FLIGHT")
        $.push([J, { ...Z, status: "UNKNOWN", completedAt: this.#Z() }]);
    if ($.length) await this.#$.putMany($);
  }
}
var s2 = ($) =>
  typeof $ === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
    $,
  );
function g1({ grant: $, policy: J, botId: Z, ownerId: N, workspace: Y }) {
  if (
    !$ ||
    $.version !== 1 ||
    !s2($.id) ||
    !s2($.newPolicyId) ||
    !J ||
    J.enabled !== !0 ||
    !s2(J.policyId) ||
    $.newPolicyId === J.policyId ||
    $.sourcePolicyId !== J.policyId ||
    $.sid !== J.sid ||
    $.botId !== Z ||
    J.botId !== Z ||
    !N ||
    $.ownerBinding !== J.ownerBinding ||
    J.ownerBinding !== W0(Z, N) ||
    $.sourceWorkspace !== J.workspace ||
    $.workspace !== Y ||
    typeof Y !== "string" ||
    !Y.trim() ||
    !i($.sourceRoot) ||
    J.sourceRoot !== $.sourceRoot ||
    $.maxPerHour !== 20 ||
    J.maxPerHour !== $.maxPerHour
  )
    return null;
  return {
    ...structuredClone(J),
    policyId: $.newPolicyId,
    workspace: Y,
    enabled: !0,
  };
}
function m1($) {
  return { applied: !0, approvedAt: $.approvedAt, workspace: $.workspace };
}
var t = ($) => Object.assign(Error($), { code: $ }),
  i = ($) => typeof $ === "string" && $.trim() && $.length <= 4096,
  H0 = ($) => $ && typeof $ === "object" && !Array.isArray($),
  t2 = ($) => createHash("sha256").update($).digest("hex"),
  p1 = ($, J, Z, N) => l$([$, J, "direct", Z, String(N)]);
async function R3({
  weixinConfig: $,
  weixinSettings: J,
  weixinStates: Z = {},
  transports: N = {},
  qqState: Y,
  businessPolicy: _,
  businessUsage: X,
  businessAuthorization: G,
  resolveCredential: U,
  verifySessionWorkspace: V,
  defaultQqWorkspace: Q,
}) {
  if (typeof U !== "function" || typeof V !== "function")
    throw TypeError("Migration verification callbacks are required");
  let L = { version: 1, bindings: {}, seen: {}, records: {} },
    H = $?.accounts ?? [];
  if (!Array.isArray(H) || H.length > 2000 || ($ && $.version !== 1))
    throw t("migration-config-invalid");
  if (H.length && (!J || J.version !== 1 || !H0(J.bots)))
    throw t("migration-settings-missing");
  for (let z of H) {
    if (
      !H0(z) ||
      !/^wx_[a-f0-9]{24}$/u.test(z.botId ?? "") ||
      !i(z.ownerUserId) ||
      !i(z.tokenRef) ||
      !i(z.baseUrl)
    )
      throw t("migration-account-invalid");
    let D = J.bots[z.botId];
    if (!H0(D) || !i(D.workspace) || !o$(D.workspace))
      throw t("migration-workspace-missing");
    let W = await U(z.tokenRef);
    if (!i(W)) throw t("migration-credential-missing");
    let B = Z[z.botId] ?? null,
      O = N[z.botId] ?? null;
    if (
      B &&
      (B.version !== 1 || !H0(B.sessions) || !Array.isArray(B.seenMessageIds))
    )
      throw t("migration-weixin-state-invalid");
    if (O && (O.version !== 1 || !H0(O.inbox) || !H0(O.outbox)))
      throw t("migration-transport-invalid");
    L.records[`weixin-account:${z.botId}`] = {
      ...z,
      workspace: D.workspace,
      model: D.model ?? null,
      alias: D.alias ?? "",
      enabled: !0,
    };
    let K = `p2p:${z.ownerUserId}`,
      M = B?.sessions?.[K];
    if (M !== void 0) {
      if (!i(M)) throw t("migration-session-invalid");
      let j = B?.sessionWorkspaces?.[K] ?? D.workspace;
      if (!i(j) || !o$(j) || !(await V(M, j)))
        throw t("migration-session-workspace-unverified");
      let C = Q0({
        channel: "weixin",
        botId: z.botId,
        scope: "direct",
        conversationId: z.ownerUserId,
        senderId: z.ownerUserId,
      });
      L.bindings[C] = { sessionId: M, workspace: j };
    }
    for (let j of B?.seenMessageIds ?? []) {
      if (!i(j)) throw t("migration-message-id-invalid");
      L.seen[p1("weixin", z.botId, z.ownerUserId, j)] = {
        at: 0,
        status: "legacy",
      };
    }
    for (let [j, C] of Object.entries(O?.inbox ?? {})) {
      if (!i(j) || !H0(C)) throw t("migration-message-id-invalid");
      let q = [
        "RECEIVED",
        "PROCESSING",
        "SUBMITTING",
        "SUBMITTED",
        "UNKNOWN",
      ].includes(C.status);
      L.seen[p1("weixin", z.botId, z.ownerUserId, j)] = {
        at: C.createdAt ?? 0,
        status: q ? "interrupted" : "legacy",
      };
    }
    for (let [j, C] of Object.entries(O?.archived?.inbox ?? {})) {
      if (!i(j) || !H0(C)) throw t("migration-message-id-invalid");
      L.seen[p1("weixin", z.botId, z.ownerUserId, j)] ??= {
        at: C.createdAt ?? 0,
        status: "legacy",
      };
    }
    let F = O?.cursor ?? B?.getUpdatesBuf ?? "";
    if (typeof F !== "string") throw t("migration-cursor-invalid");
    if (
      ((L.records[`weixin-cursor:${z.botId}`] = { cursor: F }),
      B?.contextTokens?.credentialHash === t2(W))
    ) {
      let j = B.contextTokens.users?.[z.ownerUserId]?.token;
      if (i(j))
        L.records[`weixin-context:${z.botId}`] = {
          owner: z.ownerUserId,
          token: j,
        };
    }
    for (let [j, C] of Object.entries(O?.outbox ?? {})) {
      if (!i(j) || !H0(C)) throw t("migration-delivery-invalid");
      L.records[`legacy-wx-delivery:${z.botId}:${j}`] = [
        "QUEUED",
        "DISPATCHING",
      ].includes(C.status)
        ? { ...structuredClone(C), status: "UNKNOWN" }
        : structuredClone(C);
    }
    for (let [j, C] of Object.entries(O?.archived?.outbox ?? {})) {
      if (!i(j) || !H0(C)) throw t("migration-delivery-invalid");
      L.records[`legacy-wx-delivery:${z.botId}:${j}`] ??= structuredClone(C);
    }
  }
  if (Y) {
    if (Y.schema !== 1 || !H0(Y.operations)) throw t("migration-qq-invalid");
    let z = Y.config;
    if (z) {
      if (
        !H0(z) ||
        !i(z.appId) ||
        !i(z.secretRef) ||
        !i(z.targetId) ||
        !["c2c", "group"].includes(z.kind) ||
        typeof z.enabled !== "boolean"
      )
        throw t("migration-qq-invalid");
      if (!i(await U(z.secretRef))) throw t("migration-credential-missing");
      let D = `qq_${t2(z.appId).slice(0, 24)}`,
        W = z.kind === "c2c" ? Y.chats?.[`c2c:${z.targetId}`] : null,
        B = z.workspace ?? W?.workspace ?? Q;
      if (!i(B) || !o$(B)) throw t("migration-workspace-missing");
      L.records[`qq-account:${D}`] = {
        ...z,
        botId: D,
        ownerId: z.kind === "c2c" ? z.targetId : null,
        workspace: B,
        needsOwnerBinding: z.kind !== "c2c",
      };
      for (let [O, K] of Object.entries(Y.chats ?? {})) {
        if (!O.startsWith("c2c:") || !H0(K) || !i(K.sessionId)) continue;
        let M = O.slice(4);
        if (M !== z.targetId || z.kind !== "c2c") continue;
        let F = K.workspace ?? B;
        if (!i(F) || !o$(F) || !(await V(K.sessionId, F)))
          throw t("migration-session-workspace-unverified");
        L.bindings[
          Q0({
            channel: "qq",
            botId: D,
            scope: "direct",
            conversationId: M,
            senderId: M,
          })
        ] = { sessionId: K.sessionId, workspace: F };
      }
      for (let O of Y.seenIds ?? []) {
        if (!i(O) || z.kind !== "c2c") continue;
        L.seen[p1("qq", D, z.targetId, O)] = { at: 0, status: "legacy" };
      }
      for (let [O, K] of Object.entries(Y.operations)) {
        if (!i(O) || !H0(K)) throw t("migration-delivery-invalid");
        L.records[`legacy-qq-delivery:${D}:${O}`] = {
          ...K,
          state: K.state === "IN_FLIGHT" ? "UNKNOWN" : K.state,
        };
      }
    }
  }
  if (_) {
    let z = H.find((B) => B.botId === _.botId);
    if (
      !z ||
      _.version !== 1 ||
      typeof _.enabled !== "boolean" ||
      !i(_.sid) ||
      !i(_.policyId) ||
      !i(_.sourceRoot) ||
      _.maxPerHour !== 20 ||
      !i(_.workspace) ||
      !o$(_.workspace) ||
      _.ownerBinding !== t2(JSON.stringify([z.botId, z.ownerUserId]))
    )
      throw t("migration-business-policy-invalid");
    let D = J.bots[z.botId].workspace,
      W = g1({
        grant: G,
        policy: _,
        botId: z.botId,
        ownerId: z.ownerUserId,
        workspace: D,
      });
    if (
      ((L.records["business:policy"] = W ?? {
        ...structuredClone(_),
        enabled: _.workspace === D && _.enabled,
      }),
      W)
    )
      L.records[`business:authorization:${G.id}`] = m1(G);
  }
  if (X) {
    if (
      !Array.isArray(X.times) ||
      X.times.length > 100 ||
      X.times.some((z) => !Number.isFinite(z))
    )
      throw t("migration-business-usage-invalid");
    L.records["business:usage"] = structuredClone(X);
  }
  return ((L.records["migration:original"] = { version: 1, completed: !0 }), L);
}
var VJ = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$profile = [IO.Path]::GetFullPath($env:USERPROFILE).TrimEnd('\')
$trusted = @($sid.Value,'S-1-5-18','S-1-5-32-544','S-1-3-0')
$write = [Security.AccessControl.FileSystemRights]'Write,Delete,ChangePermissions,TakeOwnership,DeleteSubdirectoriesAndFiles'

function Verify-Paths($dirs, $files, $init) {
  $root = [IO.Path]::GetFullPath($dirs[0])
  if (-not $root.StartsWith($profile+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'profile-scope' }
  $parent = [IO.Directory]::GetParent($root)
  while ($parent -and ($parent.FullName -eq $profile -or $parent.FullName.StartsWith($profile+'\',[StringComparison]::OrdinalIgnoreCase))) {
    $item = Get-Item -LiteralPath $parent.FullName -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'linked-parent' }
    $acl = Get-Acl -LiteralPath $parent.FullName
    if ($trusted -notcontains $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value) { throw 'parent-owner' }
    foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
      if ($rule.AccessControlType -eq 'Allow' -and ($rule.FileSystemRights -band $write) -ne 0 -and $trusted -notcontains $rule.IdentityReference.Value) { throw 'parent-writable' }
    }
    $parent = $parent.Parent
  }
  foreach ($dir in $dirs) {
    $item = Get-Item -LiteralPath $dir -Force
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'invalid-directory' }
    $acl = Get-Acl -LiteralPath $dir
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid.Value) { throw 'owner' }
    if ($init) {
      $acl.SetAccessRuleProtection($true,$false)
      foreach ($rule in @($acl.GetAccessRules($true,$false,[Security.Principal.SecurityIdentifier]))) { $acl.RemoveAccessRuleSpecific($rule) }
      $full = [Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
      $acl.AddAccessRule($full)
      [IO.Directory]::SetAccessControl($dir,$acl)
      $acl = Get-Acl -LiteralPath $dir
    }
    $rules = @($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
    if (-not $acl.AreAccessRulesProtected -or $rules.Count -ne 1 -or $rules[0].IdentityReference.Value -ne $sid.Value -or $rules[0].AccessControlType -ne 'Allow' -or $rules[0].IsInherited -or ($rules[0].FileSystemRights -band [Security.AccessControl.FileSystemRights]::FullControl) -ne [Security.AccessControl.FileSystemRights]::FullControl) { throw 'directory-acl' }
  }
  foreach ($path in $files) {
    $item = Get-Item -LiteralPath $path -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'invalid-file' }
    $acl = Get-Acl -LiteralPath $path
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid.Value) { throw 'file-owner' }
    $rules = @($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
    if ($rules.Count -ne 1 -or $rules[0].IdentityReference.Value -ne $sid.Value -or $rules[0].AccessControlType -ne 'Allow' -or ($rules[0].FileSystemRights -band [Security.AccessControl.FileSystemRights]::FullControl) -ne [Security.AccessControl.FileSystemRights]::FullControl) { throw 'file-acl' }
  }
  return $sid.Value
}

while (($line = [Console]::In.ReadLine()) -ne $null) {
  if (-not $line.Trim()) { continue }
  $req = ConvertFrom-Json $line
  try {
    $resSid = Verify-Paths @($req.dirs) @($req.files) ([bool]$req.init)
    [Console]::Out.WriteLine((ConvertTo-Json @{ id = $req.id; ok = $true; sid = $resSid } -Compress))
  } catch {
    [Console]::Out.WriteLine((ConvertTo-Json @{ id = $req.id; ok = $false; error = [string]$_.Exception.Message } -Compress))
  }
}
`,
  S$ = null;
function f3() {
  if (S$?.alive) return S$;
  let $ = process.env.SystemRoot || "C:\\Windows",
    J = Object.fromEntries(
      Object.entries(process.env).filter(([Q]) =>
        [
          "SYSTEMROOT",
          "WINDIR",
          "USERPROFILE",
          "TEMP",
          "TMP",
          "PATH",
          "APPDATA",
          "LOCALAPPDATA",
        ].includes(Q.toUpperCase()),
      ),
    );
  J.PSModulePath = T3($, "System32", "WindowsPowerShell", "v1.0", "Modules");
  let Z = T3($, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    N = UJ(
      Z,
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        Buffer.from(VJ, "utf16le").toString("base64"),
      ],
      { env: J, windowsHide: !0, stdio: ["pipe", "pipe", "ignore"] },
    ),
    Y = new Map(),
    _ = 0,
    X = "",
    G = null,
    U = () => {
      if ((clearTimeout(G), !V.alive || Y.size > 0)) return;
      ((G = setTimeout(() => {
        if (((G = null), Y.size === 0)) V.kill();
      }, 20000)),
        G.unref?.());
    },
    V = {
      alive: !0,
      call(Q, L, H) {
        if (!V.alive) return Promise.reject(Error("worker-closed"));
        (clearTimeout(G), (G = null));
        let z = ++_;
        return new Promise((D, W) => {
          let B = setTimeout(() => {
            (Y.delete(z), V.kill(), W(Error("acl-timeout")));
          }, 5000);
          Y.set(z, {
            resolve(O) {
              (clearTimeout(B), U(), D(O));
            },
            reject(O) {
              (clearTimeout(B), U(), W(O));
            },
          });
          try {
            N.stdin
              .write(`${JSON.stringify({ id: z, dirs: Q, files: H, init: Boolean(L) })}
`);
          } catch (O) {
            (Y.delete(z), clearTimeout(B), U(), W(O));
          }
        });
      },
      kill() {
        if ((clearTimeout(G), (G = null), (V.alive = !1), S$ === V)) S$ = null;
        try {
          N.stdin.end();
        } catch {}
        try {
          N.kill();
        } catch {}
        for (let [, Q] of Y) Q.reject(Error("worker-terminated"));
        Y.clear();
      },
    };
  return (
    N.once("exit", () => V.kill()),
    N.on("error", () => V.kill()),
    N.stdin.on("error", () => V.kill()),
    N.stdout.on("error", () => V.kill()),
    N.stdout.setEncoding("utf8"),
    N.stdout.on("data", (Q) => {
      if (((X += Q), X.length > 65536)) {
        V.kill();
        return;
      }
      let L;
      while (
        (L = X.indexOf(`
`)) !== -1
      ) {
        let H = X.slice(0, L).replace(/\r$/u, "");
        if (((X = X.slice(L + 1)), !H)) continue;
        let z;
        try {
          z = JSON.parse(H);
        } catch {
          continue;
        }
        let D = Y.get(z?.id);
        if (D)
          if ((Y.delete(z.id), z.ok)) D.resolve(z.sid);
          else D.reject(Error(z.error || "acl-check-failed"));
      }
    }),
    N.unref(),
    N.stdin.unref?.(),
    N.stdout.unref?.(),
    (S$ = V),
    V
  );
}
async function u1($, J = !1, Z = []) {
  if (
    process.platform !== "win32" ||
    !Array.isArray($) ||
    !$.length ||
    !Array.isArray(Z)
  )
    throw Error("business-private-ipc-required");
  let N;
  try {
    try {
      N = String(await f3().call($, J, Z)).trim();
    } catch (Y) {
      if (Y?.message === "worker-terminated" || Y?.message === "worker-closed")
        N = String(await f3().call($, J, Z)).trim();
      else throw Y;
    }
  } catch (Y) {
    throw Object.assign(Error("business-private-ipc-unverified"), {
      code: "business-private-ipc-unverified",
      cause: Y,
    });
  }
  if (!/^S-1-5-21-(\d+-){2}\d+-\d+$/u.test(N))
    throw Error("business-principal-unverified");
  return N;
}
function c1() {
  S$?.kill();
}
async function HJ($, J) {
  let Z = G0($, "workspace-authorization-v2.json"),
    N = G0($, "policy.json");
  try {
    let Y = await s(Z, 16384);
    if (!Y) return null;
    let _ = [
      $,
      ...["requests", "processing", "receipts", "archive"].map((X) => G0($, X)),
    ];
    return (await J(_, !1, [Z, N])) === Y.sid ? Y : null;
  } catch {
    return null;
  }
}
async function x3({
  integrationRoot: $,
  credentials: J,
  harness: Z,
  defaultQqWorkspace: N = G0(QJ($), "line bot"),
  leaseFactory: Y = M1,
  secureBusiness: _ = u1,
}) {
  let X = G0($, "shuangjin-weixin"),
    G = G0($, "shuangjin-qq"),
    U = [],
    V,
    Q = async (L) => {
      let H = await Y(L);
      U.push(H);
    };
  try {
    (await Q(G0(X, "config.json.management.lock")),
      await Q(G0(G, "controller.lock")),
      (V = await R1.open(G0(X, "rewrite-state-v2.json"), { leaseFactory: Y })));
    let L = Boolean(V.record("migration:original")),
      H = L ? null : await s(G0(X, "config.json")),
      z = L ? Object.values(V.records("weixin-account:")) : (H?.accounts ?? []);
    if (!Array.isArray(z) || z.length > 2000)
      throw Error("legacy-config-invalid");
    let D = {},
      W = {};
    for (let j of z) {
      if (!/^wx_[a-f0-9]{24}$/u.test(j?.botId ?? ""))
        throw Error("legacy-account-invalid");
      let C = G0(X, "accounts", j.botId, "state.json");
      if ((await Q(`${C}.transport.lock`), !L)) {
        if (((D[j.botId] = await s(C)), !D[j.botId]))
          throw Error("legacy-state-missing");
        W[j.botId] = await s(`${C}.transport`, 16777216);
      }
    }
    let B = G0(X, "business-bridge"),
      O = await HJ(B, _),
      K = G0(B, "policy.json"),
      M = !L ? await s(K) : O ? await s(K).catch(() => null) : null;
    if (!L) {
      let j = await R3({
        weixinConfig: H,
        weixinSettings: await s(G0(X, "settings.json")),
        weixinStates: D,
        transports: W,
        qqState: await s(G0(G, "state.json")),
        defaultQqWorkspace: N,
        businessPolicy: M,
        businessAuthorization: O,
        businessUsage: await s(G0(B, "usage.json")),
        resolveCredential: async (C) => (await J.resolve(C))?.value,
        verifySessionWorkspace: (C, q) => Z.sessionInWorkspace(C, q),
      });
      if (
        Object.entries(j.records).some(
          ([C, q]) => C.startsWith("qq-account:") && q.workspace === N,
        )
      )
        await LJ(N, { recursive: !0 });
      await V.importInitial(j);
    } else if (O && !V.record(`business:authorization:${O.id}`)) {
      let j = V.record("business:policy"),
        C = V.record(`weixin-account:${O.botId}`),
        k =
          j?.enabled === !1 &&
          j.policyId === M?.policyId &&
          j.workspace === M?.workspace &&
          j.ownerBinding === M?.ownerBinding &&
          j.sid === M?.sid &&
          g1({
            grant: O,
            policy: M,
            botId: C?.botId,
            ownerId: C?.ownerUserId,
            workspace: C?.workspace,
          });
      if (k)
        await V.putMany([
          ["business:policy", k],
          [`business:authorization:${O.id}`, m1(O)],
        ]);
    }
    await V.recoverPending();
    let F = !1;
    return {
      store: V,
      async close() {
        if (F) return;
        await V.close();
        for (let j of U.reverse()) await j.release();
        F = !0;
      },
    };
  } catch (L) {
    await V?.close().catch(() => {});
    for (let H of U.reverse()) await H.release().catch(() => {});
    throw L;
  }
}

export { P0, W0, c1, i, i0, t, u1, x3 };
