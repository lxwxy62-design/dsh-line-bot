import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeTmpHome } from "./helpers/common.mjs";
import { MAIN_SETTINGS_CSS } from "../src/client/styles.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(HERE, "..");

test("V376-01: notifications.global-mute 持久化并抑制 desktopNotifyTargets，关闭后无损恢复原路由", async (t) => {
  const { ChannelManager } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "channel-manager.mjs")).href
  );
  const { x3: openStateStore } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "state-store.mjs")).href
  );

  const workDir = makeTmpHome(".dsh-lb-v376-01-");
  const wsDir = path.join(workDir, "ws");
  const intRoot = path.join(workDir, "integrations");
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(intRoot, { recursive: true });

  let opened = null;
  let manager = null;
  t.after(async () => {
    try { await manager?.close?.(); } catch {}
    try { await opened?.close?.(); } catch {}
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  opened = await openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });

  await opened.store.put("qq-account:qq1", {
    botId: "qq1",
    appId: "100001",
    secretRef: "SJ_QQ_REWRITE_00000000000000000000000000000002",
    workspace: wsDir,
    ownerId: "qq-owner-1",
    enabled: true,
  });
  await opened.store.put("notification-route:qq:qq1", {
    enabled: true,
    explicit: true,
    quiet: { enabled: false, start: "22:00", end: "08:00" },
    mergeSeconds: 30,
    minDurationSeconds: 15,
    multiChannelMode: "primary-fallback",
    events: { completed: true, failed: true, decision: true, progress: false, unclassified: false },
  });

  manager = new ChannelManager({
    store: opened.store,
    harness: {},
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    defaultWorkspace: wsDir,
    businessRoot: path.join(intRoot, "shuangjin-weixin", "business-bridge"),
    businessTaskRoot: path.join(intRoot, "shuangjin-weixin", "tasks"),
  });

  assert.equal(manager.status().globalMute, false);
  assert.equal(manager.desktopNotifyTargets().length, 1);

  const mutedStatus = await manager.call("notifications.global-mute", { muted: true });
  assert.equal(mutedStatus.globalMute, true);
  assert.deepEqual(manager.desktopNotifyTargets(), []);

  const unmutedStatus = await manager.call("notifications.global-mute", { muted: false });
  assert.equal(unmutedStatus.globalMute, false);
  const restored = manager.desktopNotifyTargets();
  assert.equal(restored.length, 1);
  assert.equal(restored[0].route.enabled, true);
});

test("V376-02: bot.long-reply-file 持久化与 formatLongReplySummary 摘要格式", async (t) => {
  const { ChannelManager } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "channel-manager.mjs")).href
  );
  const { x3: openStateStore } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "state-store.mjs")).href
  );
  const { formatLongReplySummary } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "session-bridge.mjs")).href
  );

  const summary = formatLongReplySummary("# 月度经营分析\n\n本月营收同比增长 18%，现金流保持稳健。\n\n以下为详细拆解...", "reply-123.md");
  assert.match(summary, /# 月度经营分析/);
  assert.match(summary, /reply-123\.md/);

  const workDir = makeTmpHome(".dsh-lb-v376-02-");
  const wsDir = path.join(workDir, "ws");
  const intRoot = path.join(workDir, "integrations");
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(intRoot, { recursive: true });

  let opened = null;
  let manager = null;
  t.after(async () => {
    try { await manager?.close?.(); } catch {}
    try { await opened?.close?.(); } catch {}
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  opened = await openStateStore({
    integrationRoot: intRoot,
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    harness: {},
    defaultQqWorkspace: wsDir,
  });

  await opened.store.put("qq-account:qq1", {
    botId: "qq1",
    appId: "100001",
    secretRef: "SJ_QQ_REWRITE_00000000000000000000000000000003",
    workspace: wsDir,
    ownerId: "qq-owner-1",
    enabled: true,
  });

  manager = new ChannelManager({
    store: opened.store,
    harness: {},
    credentials: { resolve: async () => null, list: async () => [], set: async () => {}, unset: async () => {} },
    defaultWorkspace: wsDir,
    businessRoot: path.join(intRoot, "shuangjin-weixin", "business-bridge"),
    businessTaskRoot: path.join(intRoot, "shuangjin-weixin", "tasks"),
  });

  assert.equal(manager.status().bots[0].longReplyAsFile, false);
  const s1 = await manager.call("bot.long-reply-file", { channel: "qq", botId: "qq1", longReplyAsFile: true });
  assert.equal(s1.bots[0].longReplyAsFile, true);
  const s2 = await manager.call("bot.long-reply-file", { channel: "qq", botId: "qq1", longReplyAsFile: false });
  assert.equal(s2.bots[0].longReplyAsFile, false);
});

test("V376-03: 源码结构校验——主卡片移除模型选择并迁入通用设置，工作区折叠与全局静音入口迁移", async () => {
  const accountCards = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "account-cards.js"), "utf8");
  const workspaceSection = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "workspace-section.js"), "utf8");
  const entry = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "entry.js"), "utf8");
  const diagnostics = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "diagnostics-view.js"), "utf8");

  assert.ok(!accountCards.includes("e(wr,"), "Main AccountCard must not render wr directly");
  assert.ok(workspaceSection.includes("e(wr,"), "General settings (ca) must render wr");
  assert.ok(workspaceSection.includes("bot.long-reply-file"), "General settings must include long-reply-file switch");
  assert.ok(entry.includes("sjr-workspace-fold"), "Shared workspace must be wrapped in sjr-workspace-fold");
  assert.ok(!entry.includes("更改"), "Shared workspace fold must not render the blue 更改 action");
  assert.ok(entry.includes('className: "sjr-workspace-fold-chevron"'), "Workspace fold must keep the rotating chevron");
  assert.ok(diagnostics.includes("sjr-global-mute-btn"), "Top nav must keep the compact muted-state restore button");
  assert.match(
    diagnostics,
    /typeof tgm === "function" && gm === !0/,
    "Top nav mute button must render only while globalMute is true",
  );
  assert.match(diagnostics, /className: "sjr-global-mute-row"/, "Overview must expose the global mute row");
  assert.match(
    diagnostics,
    /notifications\.global-mute",\s*\{\s*muted: !r\.globalMute/,
    "Overview mute row must call the real notifications.global-mute RPC",
  );
});

test("V376-04: pruneReplyArchiveDir 自动清理超额长回复 .md 附件，只保留最新 N 份", async (t) => {
  const { pruneReplyArchiveDir } = await import(
    pathToFileURL(path.join(SRC_ROOT, "src", "server", "session-bridge.mjs")).href
  );
  const dir = makeTmpHome(".dsh-lb-v376-04-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

  const base = Date.now() - 10_000;
  for (let i = 1; i <= 5; i += 1) {
    const p = path.join(dir, `reply-${i}.md`);
    fs.writeFileSync(p, `content ${i}`, "utf8");
    const ts = new Date(base + i * 1000);
    fs.utimesSync(p, ts, ts);
  }
  pruneReplyArchiveDir(dir, 3);
  const remaining = fs.readdirSync(dir).sort();
  assert.deepEqual(remaining, ["reply-3.md", "reply-4.md", "reply-5.md"]);
});

test("V376-05: UI 精修——紧凑通道标签、工作区折叠、通知开关右对齐与免打扰 chip 降噪", async () => {
  const styles = MAIN_SETTINGS_CSS;
  const entry = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "entry.js"), "utf8");
  const workspaceSection = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "workspace-section.js"), "utf8");

  // 1. Channel tabs are snug and flush-left with the card edge.
  assert.match(styles, /\.sjr-channel-tabs \{[^}]*padding:2px/, "Channel tabs must use 2px padding");
  assert.match(styles, /\.sjr-nav-button \{[^}]*padding:5px 11px/, "Channel tab buttons must keep the shared compact base padding");
  assert.match(
    styles,
    /\.sjr-channel-tabs \.sjr-nav-button \{ min-height:29px; padding:4px 10px; font-size:13px \}/,
    "The segmented channel bar must use the slimmer 29px/13px treatment",
  );

  // 3. Workspace fold: no 更改 copy, full-row summary, 8px gap to the cards.
  assert.ok(!entry.includes("更改"), "Workspace fold must not render 更改");
  assert.match(styles, /\.sjr-workspace-fold \{ min-width:0; max-width:100%; margin-bottom:8px \}/);
  assert.match(styles, /\.sjr-workspace-fold > summary \{[^}]*display:flex;[^}]*width:100%/, "Summary must span the full row so the whole row toggles");
  assert.match(styles, /@media\(prefers-reduced-motion:no-preference\)[\s\S]*\.sjr-workspace-fold-chevron[\s\S]*transition:transform/, "Chevron must keep its rotation transition under prefers-reduced-motion");

  // 4. Notification switch sits in a right-aligned control group with the quiet chip.
  assert.match(workspaceSection, /className: "sjr-quick-notify-controls"/, "Quick notify must render the right-aligned control group");
  assert.ok(!workspaceSection.includes("style: { flex: 1, minWidth: 0 }"), "Switch must not stretch the left copy");
  assert.match(styles, /\.sjr-quick-notify-controls \{ display:flex;[^}]*justify-content:flex-end/, "Control group must be right-aligned");

  // v1.1.6 separates amber warnings clearly from red errors across light and dark themes.
  assert.match(styles, /--sj-amber-ink:#8a4208/);
  assert.match(styles, /--sj-amber:#f5be71/);
  assert.doesNotMatch(styles, /--sj-amber:var\(--dsh-claude-meter-peak/);
  // 5. Resting quiet chip is a crisp hairline, warning tint only while pressed.
  assert.match(styles, /\.sjr-quiet-chip \{[^}]*border:1px solid color-mix\(in srgb,var\(--sj-control-line\) 75%,transparent\);[^}]*background:transparent/);
  assert.match(styles, /\.sjr-quiet-chip\[aria-pressed=true\] \{[^}]*background:var\(--sj-amber-soft\)/);
  assert.match(styles, /\.sjr-global-mute-btn\.active:disabled \{[^}]*background:var\(--sj-amber-soft\)!important/, "Muted restore button must keep its warning tint while busy");
  assert.match(styles, /body\[data-dsh-ui-claude\] \.sjr-page \.sjr-quiet-chip \{ background:transparent!important/);
  assert.doesNotMatch(styles, /body\[data-dsh-ui-claude\] \.sjr-page :is\(\.sjr-quiet-chip,\.sjr-preset-chip\) \{ background:color-mix/);
  assert.match(styles, /\.sjr-global-mute-toggle\[aria-pressed=true\] \{[^}]*background:var\(--sj-amber-soft\)!important/);
});

test("V376-06: 多账号折叠卡头紧凑化，通知激活提示收敛并保留完整说明", () => {
  const accountCards = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "account-cards.js"), "utf8");
  const workspaceSection = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "workspace-section.js"), "utf8");
  const styles = MAIN_SETTINGS_CSS;

  assert.ok(
    accountCards.includes('"data-collapsed": collapsible && !a ? "true" : void 0'),
    "Collapsed multi-account cards must expose the compact modifier",
  );
  assert.match(
    styles,
    /\.sjr-card\[data-collapsed=true\] \.sjr-card-head \{ padding:11px 16px \}/,
    "Collapsed card headers must use the compact padding",
  );
  assert.match(workspaceSection, /"已开启 · 待激活"/, "Visible activation hint must stay short");
  assert.match(
    workspaceSection,
    /title:\s*"已开启；请先在手机给机器人发送一条私聊消息以激活主动通知"/,
    "The full activation explanation must live in the title attribute",
  );
});

test("V376-07: 官方 DSH 主色、实心渠道徽标与空状态单扫码按钮", () => {
  const styles = MAIN_SETTINGS_CSS;
  const entry = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "entry.js"), "utf8");

  assert.match(styles, /--sj-blue:#1677ff/, "Light theme must use the explicit vivid blue");
  assert.match(styles, /--sj-on-accent:#ffffff/, "Primary button text token must be white");
  assert.match(
    styles,
    /\.sjr-button\.primary \{[^}]*color:var\(--sj-on-accent,#ffffff\)!important/,
    "Primary buttons must isolate white text from host brand tokens",
  );
  assert.match(
    styles,
    /\.sjr-notify-toggle input\[role=switch\]:checked \{ background:var\(--sj-blue-fill\)/,
    "Checked switches must use the high-contrast accent fill token",
  );

  assert.match(styles, /\.sjr-avatar\.weixin[^{]*\{[^}]*background:#07c160[^}]*color:#ffffff/);
  assert.match(styles, /\.sjr-empty-icon\.weixin[^{]*\{[^}]*background:#07c160[^}]*color:#ffffff/);
  assert.match(styles, /\.sjr-avatar\.qq[^{]*\{[^}]*background:#1677ff[^}]*color:#ffffff/);
  assert.match(styles, /\.sjr-empty-icon\.qq[^{]*\{[^}]*background:#1677ff[^}]*color:#ffffff/);
  assert.match(
    styles,
    /\.sjr-avatar\.weixin svg path\[data-weixin-body\][^{]*\{[^}]*fill:#ffffff/,
    "WeChat badge glyph must be white",
  );
  assert.match(
    styles,
    /\.sjr-empty-icon\.qq svg path\[data-qq-body\][^{]*\{[^}]*fill:#ffffff/,
    "QQ empty-state glyph must be white",
  );

  assert.match(entry, /d && \(er \|\| \$\)/, "Top scan bar must be limited to active scan/manual flow");
  assert.doesNotMatch(entry, /d && \(ue\.length === 0 \|\| er \|\| \$\)/, "Empty state must not render the top scan bar");
  assert.match(entry, /className: "sjr-empty-status"/, "Empty state must render the subtle status line");
  assert.match(entry, /尚未绑定\$\{o === "weixin" \? "微信" : "QQ"\}/, "Empty status must say 尚未绑定");
  assert.match(entry, /扫一次码，就能在\$\{o === "weixin" \? "微信" : "QQ"\}里使用 Harness/);
  assert.match(
    entry,
    /用手机\$\{o === "weixin" \? "微信" : "QQ"\}扫描并确认后，即可直接驱动 DSH 会话与主动通知；凭据仅保存在本机。/,
    "Empty state must explain the local-only credential security model",
  );

  const emptyStart = entry.indexOf('className: "sjr-empty sjr-empty-connect"');
  const emptyEnd = entry.indexOf('e(ToastHost', emptyStart);
  assert.ok(emptyStart >= 0 && emptyEnd > emptyStart, "Empty-state branch must be present");
  assert.equal(
    (entry.slice(emptyStart, emptyEnd).match(/"aria-label": "扫码接入机器人"/g) || []).length,
    1,
    "Empty state must render exactly one scan button",
  );
  assert.match(entry.slice(emptyStart, emptyEnd), /className: "sjr-empty-cta"/, "The single CTA must carry its own layout class");
});

test("V376-08: DSH-IM 品牌头、30x30 图标工具与左对齐空状态", () => {
  const styles = MAIN_SETTINGS_CSS;
  const entry = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "entry.js"), "utf8");
  const diagnostics = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "diagnostics-view.js"), "utf8");
  const primitives = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "ui-primitives.js"), "utf8");

  // 1. Header hierarchy: nav tools on the brand row, quiet borderless mono version tag.
  assert.match(diagnostics, /className: "sjr-brand-title"/, "Brand title must group h1 and version");
  assert.match(diagnostics, /className: "sjr-brand-version"/, "Version tag must render next to h1");
  assert.match(diagnostics, /pluginVersion \|\| Ee/, "Use the generated package version");
  assert.match(diagnostics, /让 DeepSeek Harness 触手可及/, "Brand subtitle must render");
  const headerStart = diagnostics.indexOf('className: "sjr-header"');
  const toolsStart = diagnostics.indexOf('className: "sjr-nav-tools"');
  const navStart = diagnostics.indexOf('className: "sjr-nav"');
  assert.ok(headerStart >= 0 && toolsStart > headerStart && navStart > toolsStart, "Icon tools must move into the brand header");
  assert.match(diagnostics.slice(headerStart, navStart), /className: "sjr-nav-tools"/, "Header must own the icon-tool group");
  const navBlock = diagnostics.slice(navStart, diagnostics.indexOf("export {", navStart));
  assert.doesNotMatch(navBlock, /className: "sjr-nav-tools"/, "Icon tools must not leak into the channel nav row");
  assert.match(navBlock, /className: "sjr-channel-tabs"/, "Channel nav must keep the segmented tabs");
  assert.match(styles, /\.sjr-brand-title \{[^}]*align-items:baseline/, "Version must sit on the h1 baseline");
  assert.match(styles, /\.sjr-brand-version \{[^}]*font-family:var\(--dsh-claude-font-code/, "Version tag must be monospace");
  assert.match(styles, /\.sjr-brand-version \{[^}]*padding:0;[^}]*border:0;[^}]*background:transparent;[^}]*color:var\(--sj-muted\);[^}]*font-size:12px/, "Version must be plain 12px secondary text without a pill");

  // 2. Square 30x30 icon tools and corner badges; the manual refresh tool is intentionally gone.
  assert.match(
    styles,
    /\.sjr-icon-tool \{[^}]*width:30px; height:30px;[^}]*min-height:30px;[^}]*border:1px solid var\(--sj-line\)!important;[^}]*border-radius:8px; background:var\(--sj-bg\)!important/,
    "Icon tools must be 30x30 outlined squares",
  );
  assert.match(styles, /\.sjr-icon-tool svg \{ width:15px; height:15px \}/, "Icon tools must draw 15px glyphs");
  assert.equal((diagnostics.match(/className: "sjr-icon-tool"/g) || []).length, 2, "Only reminders and status remain as icon tools");
  assert.match(diagnostics, /"aria-label": i && u > 0 \? `定时提醒（\$\{u\} 条待提醒）` : "定时提醒"/);
  assert.match(diagnostics, /"aria-label": i && f > 0 \? `状态与数据（\$\{f\} 条待核对）` : "状态与数据"/);
  assert.doesNotMatch(diagnostics, /"aria-label": "刷新状态"/, "Manual refresh button must be removed");
  assert.doesNotMatch(diagnostics, /sjr-icon-refresh/, "Refresh-specific icon class must be removed");
  assert.doesNotMatch(entry, /onRefresh:/, "Entry must no longer pass an onRefresh handler");
  assert.match(diagnostics, /className: "sjr-icon-tool-badge"/, "Icon tools must render corner badges");
  assert.match(primitives, /refresh: \[/, "The shared refresh SVG icon primitive can remain for other surfaces");

  // 3. Left-aligned editorial empty state with a single crisp blue CTA.
  assert.match(entry, /className: "sjr-empty sjr-empty-connect"/, "Unconnected empty state must use the editorial modifier");
  assert.match(styles, /\.sjr-empty \{ padding:28px 32px; text-align:left; border:1px solid var\(--sj-line\); border-radius:var\(--sj-r-xl\)/, "Empty state must be a left-aligned 28/32 card");
  assert.match(styles, /\.sjr-empty-connect h3 \{[^}]*font-size:19px/, "Empty-state heading must be 19px");
  assert.match(styles, /\.sjr-empty-connect \.sjr-button \{[^}]*height:38px;[^}]*padding:0 18px;[^}]*border-radius:var\(--sj-r-md\);[^}]*font-size:14px/, "Use shared themed primary actions for onboarding");
  assert.doesNotMatch(styles, /\.sjr-empty-connect \.sjr-button[^{]*\{[^}]*background:#1677ff/);
  assert.match(styles, /\.sjr-empty\.sjr-reconnect-card \{[^}]*text-align:center/, "Reconnect card must keep its centered treatment");

  // 4. Crisp segmented tabs and blue-tinted interaction feedback.
  assert.match(styles, /\.sjr-channel-tabs \{[^}]*background:color-mix\(in srgb,var\(--sj-ink\) 4\.5%,transparent\); border:1px solid var\(--sj-line\)/, "Segmented bar must use a crisp hairline");
  assert.match(styles, /\.sjr-nav-button\[aria-current=page\] \{[^}]*border:1px solid color-mix\(in srgb,var\(--sj-line\) 90%,transparent\)/, "Active pill must have a crisp border");
  assert.match(styles, /\.sjr-channel-tabs \.sjr-nav-button svg path\[data-weixin-body\] \{ fill:#07c160 \}/);
  assert.match(styles, /\.sjr-channel-tabs \.sjr-nav-button svg path\[data-qq-body\] \{ fill:#1677ff \}/);
  assert.match(styles, /\.sjr-button:not\(\.primary\):not\(\.danger\):hover:not\(:disabled\)[^\{]*\{[^}]*background:var\(--sj-blue-soft\)!important;[^}]*color:var\(--sj-blue-ink\)!important/, "Secondary hover must warm to accent");
  assert.match(styles, /body\[data-dsh-ui-claude\] \.sjr-page \.sjr-button:not\(\.primary\):not\(\.danger\):hover:not\(:disabled\)/, "Secondary hover must stay isolated under the Claude skin");
  assert.match(styles, /\.sjr-icon-tool:hover:not\(:disabled\),\.sjr-icon-tool\[aria-pressed=true\][^\{]*\{[^}]*background:var\(--sj-blue-soft\)!important/, "Icon tools must highlight on hover/press");
});

test("V376-09: 发布表格按文件角色匹配，版本漂移时仍能回写并同步当前版本", () => {
  const buildPy = fs.readFileSync(path.join(SRC_ROOT, "scripts", "build.py"), "utf8");

  assert.match(buildPy, /def classify_release_file\(/, "Release table rows must be classified by role");
  assert.match(buildPy, /re\.compile\(r"\^DSH-Line-Bot-\.\+-Setup/, "Setup rows must match version-agnostically");
  assert.match(buildPy, /re\.compile\(r"\^shuangjin-dsh-weixin-\.\+-standalone/, "TGZ rows must match version-agnostically");
  assert.match(buildPy, /re\.compile\(r"\^DSH-Line-Bot-\.\+-Installer-Source/, "Source rows must match version-agnostically");
  assert.match(buildPy, /sync_doc_current_version/, "Current-release references must be synchronized");
  assert.match(buildPy, /seen_roles/, "All three release roles must be verified");
  assert.match(buildPy, /发布文件表格缺少/, "Missing release roles must fail with a precise error");
});

test("V376-10: 备份导出与审批超时计时器在重排、卸载和路由关闭时清理", () => {
  const diagnostics = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "diagnostics-view.js"), "utf8");
  assert.match(diagnostics, /exportUrlTimer = React\.useRef\(null\)/, "Export timer must live in a ref");
  assert.match(diagnostics, /clearTimeout\(exportUrlTimer\.current\)/, "Export timer must be cleared before re-arming and on unmount");
  assert.match(diagnostics, /exportUrlTimer\.current = setTimeout/, "Export timer must be stored after arming");
  assert.match(diagnostics, /mounted\.current = !1/, "Unmount must be tracked");
  assert.match(diagnostics, /URL\.revokeObjectURL\(exportUrl\.current\)/, "Pending object URL must be revoked on unmount");

  const formatting = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "message-formatting.mjs"), "utf8");
  assert.match(formatting, /#C\(\$\) \{[\s\S]*?clearTimeout\(\$\.timeoutTimer\)/, "Approval timer cleanup helper must exist");
  assert.match(formatting, /this\.#C\(V\),\s*\(V\.timeoutTimer = setTimeout/, "Initial approval timer must be cleared before arming");
  assert.match(formatting, /async #Y\(\$\) \{[\s\S]{0,120}this\.#C\(\$\)/, "Expiry path must clear a pending retry timer");
  assert.match(formatting, /this\.#C\(\$\),\s*\(\$\.expiryAttempts/, "Retry timer must be cleared before re-arming");
  assert.match(formatting, /\(\$\.inactive = !0\), this\.#C\(\$\)/, "Route teardown must clear the timer");
});

test("V376-11: 免打扰关态隐藏、页脚/开关/分段条瘦身与亮绿连接胶囊", () => {
  const styles = MAIN_SETTINGS_CSS;
  const workspaceSection = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "workspace-section.js"), "utf8");

  // 1. The main card only shows the quiet chip while quiet hours are active.
  assert.match(
    workspaceSection,
    /i && Boolean\(o\.enabled\)\s*\? e\(/,
    "Quiet chip must render only when quiet hours are enabled",
  );
  assert.ok(!workspaceSection.includes("免打扰 · 已关"), "Off-state quiet chip copy must be removed from the main card");
  assert.match(workspaceSection, /免打扰 \$\{qs\}–\$\{qe\} · 已开/, "Active quiet chip must show its amber window");
  assert.match(styles, /\.sjr-quiet-chip\[aria-pressed=true\] \{[^}]*background:var\(--sj-amber-soft\)/, "Active quiet chip must keep its warning tint");

  // 2. Slim card-footer actions, notification switch and segmented channel bar.
  assert.match(
    styles,
    /\.sjr-card-footer \.sjr-button \{ min-height:30px; padding:3px 10px; border-radius:7px; font-size:13px/,
    "Card footer buttons must slim to compact rhythm",
  );
  assert.match(
    styles,
    /\.sjr-notify-toggle input\[role=switch\] \{[^}]*width:32px; height:18px/,
    "Notification switch must slim to 32x18px",
  );
  assert.match(
    styles,
    /\.sjr-notify-toggle input\[role=switch\]:before \{[^}]*left:2px; top:2px; width:12px; height:12px/,
    "Switch knob must stay 12px inside the bordered track",
  );
  assert.match(styles, /\.sjr-notify-toggle input\[role=switch\]:checked:before \{ transform:translateX\(14px\) \}/, "Checked knob must animate via GPU transform");
  assert.match(
    styles,
    /\.sjr-channel-tabs \.sjr-nav-button \{ min-height:29px; padding:4px 10px; font-size:13px \}/,
    "Segmented channel tabs must use the slim 29px treatment",
  );

  // 3. Connected status is an accessible high-contrast emerald pill in light mode and luminous in both dark blocks.
  assert.match(
    styles,
    /\.sjr-health strong \{[^}]*padding:2px 9px;[^}]*border-radius:99px;[^}]*font-size:12px;[^}]*font-weight:500/,
    "Health badge must be a full 12px pill",
  );
  assert.match(
    styles,
    /\.sjr-health\[data-state=connected\] strong \{ background:#e8f8ef; color:#0c6d3c; border:1px solid rgba\(18,128,74,0\.28\) \}/,
    "Connected badge must use the accessible emerald tint",
  );
  assert.match(styles, /\.sjr-health\[data-state=connected\] strong \.sjr-dot \{ background:#12804a[^}]*\}/);
  const darkMedia = styles.slice(
    styles.indexOf("@media(prefers-color-scheme:dark)"),
    styles.indexOf(":where(body[data-dsh-ui-claude]"),
  );
  const explicitDark = styles.slice(
    styles.indexOf(":is(body[data-ds-dark-theme]"),
    styles.indexOf("body[data-dsh-ui-claude][data-we-wallpaper]:is"),
  );
  for (const [label, block] of [
    ["prefers-color-scheme", darkMedia],
    ["explicit dark theme", explicitDark],
  ]) {
    assert.match(
      block,
      /\.sjr-health\[data-state=connected\] strong \{ background:rgba\(34,197,94,0\.16\); color:#4ade80; border:1px solid rgba\(34,197,94,0\.30\) \}/,
      `Connected badge must be luminous in the ${label} block`,
    );
    assert.match(
      block,
      /\.sjr-health\[data-state=connected\] strong \.sjr-dot \{ background:#22c55e[^}]*\}/,
      `Connected dot must brighten in the ${label} block`,
    );
  }

  // 4. Dark-mode rules must not regress the Claude-skin primary-button isolation.
  assert.match(styles, /\.sjr-button\.primary \{[^}]*color:var\(--sj-on-accent,#ffffff\)!important/);
  assert.match(
    styles,
    /body\[data-dsh-ui-claude\] \.sjr-page \{[^}]*--sj-blue:var\(--dsh-claude-accent[^}]*--sj-on-accent:#ffffff;/,
    "Claude skin must keep the white on-accent token",
  );
});

test("V376-12: 主页面入口重排与设置内页分栏", () => {
  const styles = MAIN_SETTINGS_CSS;
  const entry = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "entry.js"), "utf8");
  const diagnostics = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "diagnostics-view.js"), "utf8");
  const accountCards = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "account-cards.js"), "utf8");
  const workspaceSection = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "workspace-section.js"), "utf8");

  // 1. Manual refresh is gone; status still reloads through the background lifecycle.
  assert.doesNotMatch(diagnostics, /"aria-label": "刷新状态"/, "Topbar manual refresh button must be removed");
  assert.doesNotMatch(entry, /onRefresh:/, "Entry must not wire a topbar refresh handler");

  // 2. + 添加 lives on the channel tab row and keeps its compact 28px control treatment.
  assert.doesNotMatch(entry, /sjr-add-account-bar/, "Standalone bottom add-account bar must be removed");
  const navStart = diagnostics.indexOf('className: "sjr-nav"');
  const navBlock = diagnostics.slice(navStart, diagnostics.indexOf("export {", navStart));
  assert.match(navBlock, /className: "sjr-channel-tabs"/, "Channel tabs must remain in the nav row");
  assert.match(navBlock, /className: "sjr-add-account-inline"/, "+ 添加 must render inside the channel nav row");
  assert.ok(
    navBlock.indexOf('className: "sjr-add-account-inline"') > navBlock.indexOf('className: "sjr-channel-tabs"'),
    "+ 添加 must sit after the channel tabs in the same nav row",
  );
  assert.match(entry, /s === "channel" && !l && d && ue\.length > 0 && !er && !\$/, "Add entry must stay gated to the idle account list");
  assert.match(entry, /onAddAccount:/, "Entry must pass the scan-start handler down to Sa");
  assert.match(
    styles,
    /\.sjr-add-account-inline \{[^}]*margin-left:auto;[^}]*min-height:30px;[^}]*padding:3px 10px;[^}]*border-radius:7px;[^}]*font-size:13px/,
    "Inline add button must be right-aligned with the compact 30px/13px treatment",
  );

  // 3. Bot settings has four tabs and the activity viewer now lives in 记录.
  for (const [id, label] of [
    ["general", "通用"],
    ["notifications", "主动通知"],
    ["sessions", "会话"],
    ["activity", "记录"],
  ])
    assert.ok(accountCards.includes(`["${id}", "${label}"]`), `Settings tab ${label} must exist`);
  assert.match(accountCards, /f === "activity"/, "记录 tab panel must render the activity viewer");
  assert.match(accountCards, /sjr-activity-panel/, "Activity viewer must expose its settings-panel class");
  assert.match(accountCards, /a\("activity\.recent"/, "Activity viewer must auto-load activity.recent");
  assert.doesNotMatch(accountCards, /C \? "收起记录" : "最近收发"/, "Main card footer must drop the old 最近收发 toggle");

  // 4. 通用 is grouped and the prompt prefix is folded with a one-line value.
  assert.equal(
    (workspaceSection.match(/className: "sjr-settings-group"/g) || []).length,
    3,
    "General settings must render exactly three bordered groups",
  );
  assert.match(workspaceSection, /className: "sjr-prompt-fold"/, "Prompt prefix must be folded in details");
  assert.doesNotMatch(workspaceSection, /className: "sjr-prompt-fold",\s*open:/, "Prompt prefix must start collapsed");
  assert.match(workspaceSection, /"未设置"/, "Folded prompt prefix must show 未设置 when empty");
  assert.match(workspaceSection, /"data-empty": t\.trim\(\) \? void 0 : "true"/, "Folded value must expose its empty state");
  assert.ok(!workspaceSection.includes("系统级角色与回复偏好，不影响消息原文"), "Verbose prompt subtitle must be removed");
  assert.match(
    styles,
    /\.sjr-settings-group \{ border:1px solid var\(--sj-line\); border-radius:var\(--sj-r-lg\); padding:4px 16px; background:var\(--sj-bg\) \}/,
    "Settings groups must use the crisp bordered block treatment",
  );

  // 5. Quiet hours use the unified pill switch; filler test hint is removed and times dim when off.
  assert.ok(!accountCards.includes("测试消息将发送到本人微信/QQ。"), "Always-visible test hint must be removed");
  assert.match(
    accountCards,
    /e\(\s*"label",\s*\{\s*className: "sjr-notify-toggle"\s*\},\s*e\("input",\s*\{[\s\S]{0,240}?role: "switch",[\s\S]{0,240}?"aria-label": "启用免打扰"/,
    "Quiet hours must use the 32x18 pill switch",
  );
  assert.match(styles, /\.sjr-notify-times input\[type=time\]:disabled \{ opacity:\.55/, "Quiet time inputs must dim when disabled");

  // 6. Session rows follow the tighter card rhythm.
  assert.match(styles, /\.sjr-session-row \{[^}]*padding:8px 0/, "Session rows must tighten to 8px vertical padding");
  assert.match(styles, /\.sjr-session-row \.sjr-button \{[^}]*min-height:27px/, "Session row buttons must match the 27px card rhythm");
});

test("V376-13: 未绑定会话显示新建会话、微信待激活内联提示与保存/测试通知 Toast 反馈", () => {
  const manager = fs.readFileSync(path.join(SRC_ROOT, "src", "server", "channel-manager.mjs"), "utf8");
  const accountCards = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "account-cards.js"), "utf8");
  const workspaceSection = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "workspace-section.js"), "utf8");
  const entry = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "entry.js"), "utf8");
  const styles = MAIN_SETTINGS_CSS;

  // 1. Server exposes currentSessionTitle & client switches between 打开会话 and 新建会话
  assert.match(manager, /currentSessionTitle:/, "ChannelManager.status must expose currentSessionTitle");
  assert.match(accountCards, /"新建会话"/, "Unbound session must render 新建会话 instead of 打开会话");
  assert.match(accountCards, /r\.currentSessionTitle\s*\?\s*`打开会话：\$\{r\.currentSessionTitle\}`/, "Bound session button must surface session title");

  // 2. Actionable inline WeChat activation hint
  assert.match(workspaceSection, /className: "sjr-notify-activate-hint"/, "Unbound WeChat card must render inline activation hint");
  assert.match(workspaceSection, /用手机微信给机器人发任意消息即可激活推送/, "Inline hint must tell user how to activate push");
  assert.match(styles, /\.sjr-notify-activate-hint \{ flex:1 0 100%; margin:4px 0 0; padding-left:8px; border-left:2px solid var\(--sj-amber\); font-size:13px;/, "Inline activation hint must use 13px full-width wrap with amber left accent");

  // 3. Unified ToastHost feedback for alias, prompt prefix, and test notify
  assert.match(entry, /onToast: setToast/, "Entry must pass setToast into settings view");
  assert.match(accountCards, /text: "已发送测试通知，请查看手机"/, "Test notify must trigger Toast feedback");
  assert.match(workspaceSection, /text: "备注已保存"/, "Saving alias must trigger Toast feedback");
  assert.match(workspaceSection, /savePrefix\(t\.trim\(\), "前置词已保存"\)/, "Saving prompt prefix must trigger Toast feedback");
});

test("V376-14: 方案 A 保留分割线并融合微光泽徽标、绿点光晕、悬停快捷测试与副标题会话名", () => {
  const styles = MAIN_SETTINGS_CSS;
  const accountCards = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "account-cards.js"), "utf8");
  const entry = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "entry.js"), "utf8");

  assert.match(styles, /\.sjr-avatar\.weixin[^{]*\{[^}]*linear-gradient\(155deg,#0ad16a/, "WeChat badge must use glossy subtle gradient");
  assert.match(styles, /\.sjr-avatar\.qq[^{]*\{[^}]*linear-gradient\(155deg,#338cff/, "QQ badge must use glossy subtle gradient");
  assert.match(styles, /\.sjr-health\[data-state=connected\] strong \.sjr-dot \{[^}]*box-shadow:0 0 0 3px rgba\(18,128,74,0\.18\)/, "Connected dot must render soft halo");
  assert.match(styles, /\.sjr-card-quick-test \{[^}]*opacity:0/, "Quick test button must stay hidden until card hover/focus");
  assert.match(styles, /body\[data-dsh-ui-claude\] \.sjr-page \.sjr-card-quick-test \{[^}]*background:var\(--sj-bg\)!important/, "Quick test button must stay isolated under Claude skin");
  assert.match(styles, /\.sjr-notification-row \{[^}]*border-top:1px solid/, "Notification row must keep A-plan hairline divider");
  assert.match(accountCards, /className: "sjr-card-quick-test"/, "Card header must render hover-reveal quick test button");
  assert.match(accountCards, /`会话「\$\{r\.currentSessionTitle\}」`/, "Card subtitle must surface bound session title");
  assert.match(entry, /onToast: setToast,/, "Entry must pass onToast to main card");
});

test("V376-15: 本机备注失焦/回车自动保存、移除机器人红字降噪与预设前置词行字号对齐", () => {
  const workspaceSection = fs.readFileSync(path.join(SRC_ROOT, "src", "client", "workspace-section.js"), "utf8");
  const styles = MAIN_SETTINGS_CSS;

  assert.match(workspaceSection, /onBlur:\s*\(\) => \{/, "Alias input must auto-save on blur");
  assert.match(workspaceSection, /placeholder: "输入备注（回车或失焦自动保存）"/, "Alias input must explain auto-save");
  assert.doesNotMatch(workspaceSection, /"保存",\s*\)\s*,\s*\)\s*,\s*\)\s*,\s*e\(\s*be,\s*\{\s*title: "默认模型与预设"/, "Alias row must drop redundant 保存 button");

  assert.match(workspaceSection, /className: "sjr-danger-link"/, "Remove bot must use discreet red text action");
  assert.doesNotMatch(workspaceSection, /sjr-danger-zone/, "Legacy danger disclosure wrapper must be removed");
  assert.match(styles, /body\[data-dsh-ui-claude\] \.sjr-page \.sjr-danger-link \{/, "Danger link must stay isolated under Claude skin");
  assert.doesNotMatch(styles, /\.sjr-danger-zone/, "Unused danger-zone CSS must be cleaned up");

  assert.match(styles, /\.sjr-prompt-fold > summary \{[^}]*font-size:14px; font-weight:400;/, "Prompt fold summary must align with 14px/400 row-title typography");
});
