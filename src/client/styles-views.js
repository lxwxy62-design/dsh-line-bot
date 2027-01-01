/**
 * Header, navigation, account cards, settings groups, activity, reminders, diagnostics & scan views
 */
export const VIEWS_CSS = `
.sjr-header { display:flex; align-items:center; justify-content:space-between; gap:12px; min-width:0; padding:0 0 10px }
.sjr-page[data-subpage=true] .sjr-header { padding-bottom:6px }
.sjr-page[data-subpage=true] .sjr-brand-subtitle { display:none }
.sjr-brand { min-width:0 }
.sjr-brand-title { display:flex; align-items:baseline; gap:8px; min-width:0 }
.sjr-brand h1 { font-size:var(--sj-fs-display); font-weight:600; letter-spacing:-.015em; line-height:var(--sj-lh-tight) }
.sjr-brand-version { flex:none; padding:0; border:0; background:transparent; color:var(--sj-muted); font-family:var(--dsh-claude-font-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace); font-size:12px; font-weight:500; line-height:1.5; letter-spacing:.02em; font-variant-numeric:tabular-nums }
body[data-dsh-ui-claude][data-dsh-claude-typeface=claude] .sjr-page :is(.sjr-brand h1,.sjr-details-title h2) { font-family:var(--dsh-claude-font-serif,var(--dsw-font-family,inherit)); font-weight:600; letter-spacing:-.01em }
.sjr-brand p { margin-top:3px; max-width:42ch; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--sj-muted); font-size:13px; line-height:1.5 }
.sjr-nav-count,.sjr-countdown-top strong,.sjr-activity-item time,.sjr-muted,.sjr-reminder-result,.sjr-check-facts,.sjr-backup-meta,.sjr-reminder-time,.sjr-connection-meta { font-variant-numeric:tabular-nums }
.sjr-layout { min-width:0 }
.sjr-nav { display:flex; align-items:center; gap:12px; padding:0 0 10px; border-bottom:1px solid color-mix(in srgb,var(--sj-line) 50%,transparent) }
.sjr-channel-tabs { display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; align-items:center; gap:3px; padding:2px; border-radius:var(--sj-r-md); background:color-mix(in srgb,var(--sj-ink) 4.5%,transparent); border:1px solid var(--sj-line); flex:none }
.sjr-nav-tools { display:flex; align-items:center; justify-content:flex-end; gap:6px; flex:none; min-width:0; margin-left:auto; padding:5px 5px 0 0 }
.sjr-nav-tools .sjr-global-mute-btn { height:30px; min-height:30px; padding:0 10px; border-radius:8px }
.sjr-nav-button { display:inline-flex; align-items:center; justify-content:center; gap:7px; min-height:32px; padding:5px 11px; border:1px solid transparent; border-radius:7px; background:transparent; box-shadow:none; color:var(--sj-muted); white-space:nowrap; font-size:13px; font-weight:500; line-height:1.4 }
.sjr-nav-button svg { opacity:.84; transition:opacity var(--sj-t-fast) var(--sj-ease); flex:none; width:18px; height:18px }
.sjr-nav-button:hover svg,.sjr-nav-button[aria-current=page] svg { opacity:1 }
.sjr-nav-button:hover { color:var(--sj-ink); background:color-mix(in srgb,var(--sj-ink) 4%,transparent) }
.sjr-nav-button[aria-current=page] { color:var(--sj-ink); background:var(--sj-bg); font-weight:600; border:1px solid color-mix(in srgb,var(--sj-line) 90%,transparent); box-shadow:0 1px 2px rgba(20,20,19,.06) }
.sjr-channel-tabs .sjr-nav-button svg path[data-weixin-body] { fill:#07c160 }
.sjr-channel-tabs .sjr-nav-button svg path[data-qq-body] { fill:#1677ff }
.sjr-channel-tabs .sjr-nav-button { min-height:29px; padding:4px 10px; font-size:13px }
.sjr-nav-count { display:inline-flex; align-items:center; justify-content:center; flex:none; min-width:18px; height:18px; padding:0 5px; border:0; border-radius:var(--sj-r-pill); font-size:12px; font-weight:600; line-height:1; letter-spacing:.01em; color:var(--sj-muted); background:color-mix(in srgb,var(--sj-ink) 5%,transparent) }
.sjr-nav-count[data-tone=connected] { color:var(--sj-green-ink); background:var(--sj-green-soft) }
.sjr-nav-count[data-tone=warn] { color:var(--sj-amber-ink); background:var(--sj-amber-soft) }
.sjr-add-account-inline { display:inline-flex; align-items:center; justify-content:center; flex:none; margin-left:auto; min-height:30px; padding:3px 10px; border:1px solid var(--sj-control-line); border-radius:7px; background:var(--sj-bg); color:var(--sj-muted); white-space:nowrap; font-size:13px; font-weight:500; line-height:1.4; box-shadow:none }
.sjr-add-account-inline:hover:not(:disabled),body[data-dsh-ui-claude] .sjr-page .sjr-add-account-inline:hover:not(:disabled) { background:var(--sj-blue-soft)!important; border-color:color-mix(in srgb,var(--sj-blue) 42%,var(--sj-control-line)); color:var(--sj-blue-ink) }
.sjr-main { min-width:0; padding:12px 0 0 }
.sjr-status-summary { display:flex; align-items:center; flex-wrap:wrap; gap:5px 18px; margin:-2px 0 10px; padding:0; font-size:12px }
.sjr-status-item { display:inline-flex; align-items:center; gap:6px; min-height:24px; padding:1px 0; border:0; background:transparent; color:var(--sj-muted); font-size:12px }
.sjr-status-item.pending { color:var(--sj-amber-ink); font-weight:500 }
.sjr-status-item:hover { text-decoration:underline; text-underline-offset:3px }
.sjr-status-item .sjr-dot { width:5px; height:5px }
.sjr-page-top { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin:4px 0 8px }
.sjr-page-top:empty { display:none }
.sjr-page-top h2,.sjr-details-title h2 { font-size:var(--sj-fs-title); font-weight:600; line-height:22px }
.sjr-page-top p,.sjr-details-title p { margin-top:3px; color:var(--sj-muted); font-size:13px }
.sjr-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap }
.sjr-connect-actions { gap:6px }
.sjr-connect-actions .sjr-button { min-height:29px; padding:4px 10px; font-size:12px }
.sjr-subpage-head { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin:0 0 12px }
.sjr-subpage-head .sjr-back { margin:0; padding:3px 6px 3px 0 }
.sjr-subpage-head .sjr-details-title { margin:0; min-width:0; flex:1 1 auto }
.sjr-subpage-sep { color:var(--sj-line); user-select:none; flex:none }
.sjr-cards { display:grid; gap:14px }
.sjr-card { min-width:0; border:1px solid var(--sj-line); border-radius:var(--sj-r-xl); background:var(--sj-bg); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08),0 1px 2px rgba(20,20,19,0.04),0 8px 20px -12px rgba(20,20,19,0.12); overflow:visible; contain:style; transition:border-color var(--dsh-claude-duration-surface,.15s) var(--dsh-claude-ease,ease) }
.sjr-card:hover { border-color:color-mix(in srgb,var(--sj-control-line) 78%,var(--sj-line)) }
.sjr-card-head { display:flex; align-items:center; gap:12px; padding:16px 16px 12px; user-select:none }
.sjr-card-head[data-collapsible=true] { cursor:pointer }
.sjr-card[data-collapsed=true] .sjr-card-head { padding:11px 16px }
.sjr-avatar { display:grid; place-items:center; flex:none; width:36px; height:36px; border:0; border-radius:var(--sj-r-lg); background:var(--sj-green-soft); color:var(--sj-green-ink) }
.sjr-avatar.weixin,body[data-dsh-ui-claude] .sjr-avatar.weixin { background:#07c160; background-image:linear-gradient(155deg,#0ad16a 0%,#07c160 52%,#05a852 100%); box-shadow:inset 0 1px 0 rgba(255,255,255,0.28),0 2px 6px rgba(7,193,96,0.22); color:#ffffff; border:0 }
.sjr-avatar.qq,body[data-dsh-ui-claude] .sjr-avatar.qq { background:#1677ff; background-image:linear-gradient(155deg,#338cff 0%,#1677ff 52%,#0d62df 100%); box-shadow:inset 0 1px 0 rgba(255,255,255,0.28),0 2px 6px rgba(22,119,255,0.22); color:#ffffff; border:0 }
.sjr-page svg path[data-weixin-body] { fill:var(--sj-wx) }
.sjr-page svg path[data-qq-body] { fill:var(--sj-qq) }
.sjr-identity { min-width:0; flex:1 }
.sjr-identity strong { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:var(--sj-fs-strong); font-weight:600 }
.sjr-identity small { display:block; margin-top:2px; color:var(--sj-muted); font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.sjr-health { display:grid; justify-items:end; gap:2px; min-width:0; font-size:12px; white-space:nowrap }
.sjr-health strong { display:flex; align-items:center; gap:5px; padding:2px 9px; border:1px solid transparent; border-radius:99px; color:var(--sj-muted); background:color-mix(in srgb,var(--sj-ink) 5%,transparent); font-size:12px; font-weight:500 }
.sjr-health small { color:var(--sj-muted); font-size:12px }
.sjr-health[data-state=connected] strong { background:#e8f8ef; color:#0c6d3c; border:1px solid rgba(18,128,74,0.28) }
.sjr-health[data-state=connected] strong .sjr-dot { background:#12804a; box-shadow:0 0 0 3px rgba(18,128,74,0.18) }
.sjr-health[data-state=failed] strong,.sjr-health[data-state=connecting] strong { color:var(--sj-amber-ink); background:var(--sj-amber-soft) }
.sjr-health[data-state=disabled] strong,.sjr-health[data-state=idle] strong { color:var(--sj-muted) }
.sjr-health strong[data-compact=true] { gap:0; padding:3px 7px }
.sjr-card-quick-test { display:inline-flex; align-items:center; justify-content:center; min-height:22px; padding:0 8px; border:1px solid var(--sj-control-line); border-radius:6px; background:var(--sj-bg); color:var(--sj-muted); font-size:12px; font-weight:500; opacity:0; transform:translateX(4px); pointer-events:none; cursor:pointer }
.sjr-card-quick-test:hover:not(:disabled) { border-color:color-mix(in srgb,var(--sj-blue) 42%,var(--sj-control-line)); color:var(--sj-blue-ink); background:var(--sj-blue-soft) }
.sjr-card-quick-test:disabled { opacity:.45; cursor:not-allowed }
body[data-dsh-ui-claude] .sjr-page .sjr-card-quick-test { min-height:22px; padding:0 8px; border:1px solid var(--sj-control-line); background:var(--sj-bg)!important; color:var(--sj-muted); box-shadow:none }
body[data-dsh-ui-claude] .sjr-page .sjr-card-quick-test:hover:not(:disabled) { border-color:color-mix(in srgb,var(--sj-blue) 42%,var(--sj-control-line)); color:var(--sj-blue-ink); background:var(--sj-blue-soft)!important }
.sjr-card:hover .sjr-card-quick-test,.sjr-card:focus-within .sjr-card-quick-test { opacity:1; transform:translateX(0); pointer-events:auto }
@media(hover:none) { .sjr-card-quick-test { opacity:1; transform:none; pointer-events:auto } }
.sjr-expand { display:grid; place-items:center; width:26px; height:26px; flex:none; border:0; border-radius:var(--sj-r-sm); background:transparent; color:var(--sj-muted) }
.sjr-expand:hover { background:var(--sj-hover); color:var(--sj-ink) }
.sjr-expand[aria-expanded=true] svg { transform:rotate(180deg) }
.sjr-card-body { padding:0 16px 16px }
.sjr-fields { display:grid; gap:12px }
.sjr-field { min-width:0 }
.sjr-path { display:block; font-family:var(--dsh-claude-font-code,inherit); font-size:12px; color:var(--sj-ink); overflow-wrap:anywhere; line-height:1.45 }
.sjr-workspace-row { display:flex; align-items:center; gap:10px; padding:2px 0 12px; margin-bottom:12px; border:0; border-bottom:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent); border-radius:0; background:transparent }
.sjr-workspace-row>.sjr-actions { gap:6px; margin-right:0 }
.sjr-workspace-icon { display:grid; place-items:center; flex:none; color:var(--sj-muted) }
.sjr-workspace-copy { flex:1; min-width:0 }
.sjr-workspace-copy .sjr-label { margin-bottom:1px; font-size:12px }
.sjr-workspace-head { display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin-bottom:1px }
.sjr-workspace-head .sjr-label { margin-bottom:0; white-space:nowrap }
.sjr-workspace-head .sjr-link { padding:1px 5px; font-size:12px }
.sjr-session-badge { display:inline-flex; align-items:center; gap:5px; flex:none; max-width:100%; min-height:30px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; vertical-align:middle; padding:3px 6px; border:0; border-radius:var(--sj-r-sm); font-size:12px; line-height:1.4; color:var(--sj-ink); background:transparent; cursor:pointer }
.sjr-session-badge:hover:not(:disabled) { text-decoration:underline; text-underline-offset:3px; color:var(--sj-blue-ink) }
.sjr-session-badge.bound:hover:not(:disabled) { color:var(--sj-blue-ink) }
.sjr-session-badge.auto { color:var(--sj-muted) }
.sjr-field-note { display:block; margin-top:4px; color:var(--sj-faint-ink); font-size:12px; line-height:1.45 }
.sjr-field-note.warn { color:var(--sj-amber-ink) }
.sjr-workspace-quick { display:flex; align-items:center; flex-wrap:wrap; gap:6px 8px; margin-top:7px; font-size:12px }
.sjr-workspace-row>.sjr-link { flex:none }
.sjr-field-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; align-items:start }
.sjr-field-grid[data-cols="3"] { grid-template-columns:minmax(0,1.45fr) minmax(0,1fr) minmax(0,.95fr) }
.sjr-fields-notes { display:grid; gap:3px; margin-top:5px }
.sjr-fields-notes .sjr-field-note { margin-top:0 }
.sjr-field label,.sjr-label { display:block; margin-bottom:6px; color:var(--sj-muted); font-size:13px; line-height:1.4 }
.sjr-edit-row { display:flex; gap:7px; flex-wrap:wrap; margin-top:8px }
.sjr-edit-row input { flex:1 1 180px }
.sjr-hint { color:var(--sj-muted); font-size:13px; line-height:1.6; margin:8px 0 0 }
.sjr-card-footer { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px 10px; margin-top:12px; padding-top:12px; border-top:1px solid color-mix(in srgb,var(--sj-line) 32%,transparent) }
.sjr-card-footer .sjr-button { min-height:30px; padding:3px 10px; border-radius:7px; font-size:13px; line-height:1.4 }
.sjr-card-footer>.sjr-actions:last-child { margin-left:auto }
.sjr-card-footer .sjr-actions { gap:8px }
.sjr-card-footer .sjr-link { min-height:30px; padding-inline:5px; font-size:13px; line-height:1.4 }
.sjr-activity { margin:10px 0 8px; padding:12px 14px; border-radius:var(--sj-r-lg); background:color-mix(in srgb,var(--sj-ink) 3.5%,transparent); font-size:13px }
.sjr-activity-heading { display:flex; align-items:center; justify-content:space-between; gap:10px }
.sjr-activity-heading strong { font-size:13px }
.sjr-activity-filters { display:flex; flex-wrap:wrap; gap:4px; margin:8px 0 6px; padding:0; border-bottom:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent); padding-bottom:6px }
.sjr-activity-filters button { border:0; border-radius:var(--sj-r-sm); padding:4px 9px; background:transparent; color:var(--sj-muted); font:inherit; font-size:12px; font-weight:500; cursor:pointer }
.sjr-activity-filters button:hover { color:var(--sj-ink); background:var(--sj-hover) }
.sjr-activity-filters button[aria-pressed=true],body[data-dsh-ui-claude] .sjr-page .sjr-activity-filters button[aria-pressed=true] { background:var(--sj-blue-soft); color:var(--sj-blue-ink); font-weight:600 }
.sjr-activity-list { max-height:240px; overflow-y:auto }
.sjr-activity-item { display:flex; justify-content:space-between; gap:8px 12px; flex-wrap:wrap; padding:8px 0; border-top:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent) }
.sjr-activity-copy { display:grid; gap:2px; min-width:0; flex:1 1 200px; overflow-wrap:anywhere }
.sjr-activity-copy small { color:var(--sj-muted); font-size:12px }
.sjr-activity-line { display:flex; align-items:baseline; gap:6px 10px; flex-wrap:wrap }
.sjr-activity-state { color:var(--sj-muted); font-size:12px }
.sjr-activity-state[data-tone=warning] { color:var(--sj-amber-ink) }
.sjr-activity-item time { color:var(--sj-muted); font-size:12px; white-space:nowrap }
.sjr-activity-meta { display:flex; align-items:center; flex-wrap:wrap; gap:6px 12px; flex:0 1 auto; min-width:0 }
.sjr-activity-meta .sjr-link { color:var(--sj-blue-ink); padding:0 }
.sjr-activity-panel { margin:0; padding:0; background:transparent; border-radius:0 }
.sjr-activity-panel .sjr-activity-list { max-height:min(48vh,420px) }
.sjr-activity-panel .sjr-activity-heading strong { font-size:14px }
.sjr-connection-issue { display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px 12px; align-items:center; margin:4px 0 12px; padding:10px 12px; border-radius:var(--sj-r-lg); background:var(--sj-amber-soft); color:var(--sj-amber-ink); font-size:13px }
.sjr-connection-issue>span { flex:1 1 180px }
.sjr-connection-issue>button { margin-left:auto }
.sjr-event-options { display:flex; flex-wrap:wrap; gap:8px 14px; font-size:13px }
.sjr-event-options label { display:inline-flex; align-items:center; gap:5px; white-space:nowrap }
.sjr-event-options input { accent-color:var(--sj-blue-fill) }
.sjr-notification-warning { color:var(--sj-amber-ink) }
.sjr-notification-warning .sjr-link { color:var(--sj-blue-ink); font-size:12px }
.sjr-notification-advanced { padding:12px 0; border-bottom:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent) }
.sjr-notification-advanced>summary { list-style:none; display:inline-flex; align-items:center; gap:5px; cursor:pointer; color:var(--sj-muted); font-size:13px; font-weight:500; border-radius:var(--sj-r-sm); padding:2px 4px; margin-left:-4px }
.sjr-notification-advanced>summary::-webkit-details-marker { display:none }
.sjr-notification-advanced>summary:hover { color:var(--sj-ink) }
.sjr-notification-advanced>summary svg { flex:none }
.sjr-notification-advanced[open]>summary svg { transform:rotate(180deg) }
.sjr-diagnostic { margin-top:12px; padding:12px 14px; background:color-mix(in srgb,var(--sj-ink) 3.5%,transparent); border-radius:var(--sj-r-lg); font-size:12px }
.sjr-checks { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px 16px; margin-top:9px }
.sjr-check { display:flex; justify-content:space-between; gap:8px; color:var(--sj-muted); font-size:12px }
.sjr-check strong { color:var(--sj-ink); font-weight:500 }
.sjr-diagnostic-next { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-top:10px; padding-top:8px; border-top:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent); color:var(--sj-ink); font-size:12px }
.sjr-diagnostic-next .sjr-link { flex:none; color:var(--sj-blue-ink) }
.sjr-scan { display:flex; align-items:center; gap:24px; flex-wrap:wrap; padding:20px; margin-bottom:16px; border:1px solid var(--sj-line); border-radius:var(--sj-r-xl); background:var(--sj-bg); box-shadow:var(--sj-shadow-card) }
.sjr-qr-frame { flex:0 1 176px; width:176px; max-width:100%; aspect-ratio:1; border:1px solid color-mix(in srgb,var(--sj-line) 45%,transparent); border-radius:var(--sj-r-lg); overflow:hidden; background:var(--sj-bg) }
.sjr-qr { display:block; width:100%; height:100%; object-fit:contain; padding:8px; background:#fff }
.sjr-qr-placeholder { height:100%; min-height:160px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; color:var(--sj-muted); font-size:12px }
.sjr-scan[data-state=saving] .sjr-qr-placeholder { color:var(--sj-green-ink) }
.sjr-scan-copy { min-width:0; flex:1 1 200px }
.sjr-scan h3,.sjr-empty h3 { font-size:14px; margin-bottom:5px }
.sjr-scan p,.sjr-empty p { color:var(--sj-muted); font-size:12px; margin-bottom:8px }
.sjr-scan-steps { display:flex; align-items:center; flex-wrap:wrap; gap:6px 14px; list-style:none; padding:0; margin:12px 0 0; color:var(--sj-muted); font-size:12px }
.sjr-scan-steps li { display:inline-flex; align-items:center; gap:5px }
.sjr-scan-steps li span { display:grid; place-items:center; width:18px; height:18px; border-radius:50%; background:var(--sj-line); font-size:12px }
.sjr-scan-steps li[aria-current=step],.sjr-scan-steps li[data-complete=true] { color:var(--sj-blue-ink) }
.sjr-scan-steps li[aria-current=step] span,.sjr-scan-steps li[data-complete=true] span { background:var(--sj-blue-soft); color:var(--sj-blue-ink) }
.sjr-countdown { max-width:240px; margin:18px 0 }
.sjr-countdown-top { display:flex; align-items:baseline; gap:12px }
.sjr-countdown-top strong { font-size:26px; font-weight:600; line-height:1.2; color:var(--sj-ink) }
.sjr-countdown-top span { font-size:12px; color:var(--sj-muted) }
.sjr-countdown progress { display:block; appearance:none; width:100%; height:3px; margin-top:10px; border:0; border-radius:var(--sj-r-xs); overflow:hidden; background:var(--sj-line); color:var(--sj-blue-fill) }
.sjr-countdown progress::-webkit-progress-bar { background:var(--sj-line) }
.sjr-countdown progress::-webkit-progress-value { background:var(--sj-blue-fill) }
.sjr-countdown progress::-moz-progress-bar { background:var(--sj-blue-fill) }
.sjr-countdown[data-ending=true] progress::-webkit-progress-value { background:var(--sj-muted) }
.sjr-countdown[data-ending=true] progress::-moz-progress-bar { background:var(--sj-muted) }
.sjr-scan p.sjr-scan-error { color:var(--sj-red-ink) }
.sjr-scan .sjr-actions { gap:18px; margin-top:14px }
.sjr-manual-credentials { display:grid; gap:12px; padding:18px 20px; margin-bottom:14px; border:1px solid color-mix(in srgb,var(--sj-line) 58%,transparent); border-radius:var(--sj-r-xl); background:var(--sj-bg); box-shadow:var(--sj-shadow-card) }
.sjr-empty { padding:28px 32px; text-align:left; border:1px solid var(--sj-line); border-radius:var(--sj-r-xl); background:var(--sj-bg); box-shadow:var(--sj-shadow-card) }
.sjr-empty.sjr-reconnect-card { padding:40px 24px; margin-top:4px; text-align:center }
.sjr-empty.sjr-reconnect-card p { max-width:460px; margin:8px auto 0; line-height:1.6 }
.sjr-empty.sjr-reconnect-card .sjr-button { margin-top:0 }
.sjr-empty.sjr-reconnect-card .sjr-skeleton { justify-items:center }
.sjr-workspace-fold { min-width:0; max-width:100%; margin-bottom:8px }
.sjr-workspace-fold > summary { list-style:none; display:flex; align-items:center; gap:7px; width:100%; max-width:100%; cursor:pointer; font-size:12px; color:var(--sj-muted); padding:3px 4px; border-radius:var(--sj-r-sm); user-select:none; white-space:nowrap }
.sjr-workspace-fold > summary::-webkit-details-marker { display:none }
.sjr-workspace-fold > summary:hover { color:var(--sj-ink); background:color-mix(in srgb,var(--sj-ink) 4%,transparent) }
.sjr-workspace-fold-path { min-width:0; overflow:hidden; text-overflow:ellipsis }
.sjr-workspace-fold-chevron { display:inline-flex; align-items:center; flex:none; color:var(--sj-muted) }
.sjr-workspace-fold-chevron svg { flex:none }
.sjr-workspace-fold[open] .sjr-workspace-fold-chevron svg { transform:rotate(180deg) }
.sjr-workspace-fold[open] > summary { margin-bottom:8px }
.sjr-global-mute-btn.active,.sjr-global-mute-btn.active:hover { gap:5px; padding-inline:9px; color:var(--sj-amber-ink); background:var(--sj-amber-soft); border-color:color-mix(in srgb,var(--sj-amber) 36%,transparent) }
.sjr-global-mute-btn.active:disabled { color:var(--sj-amber-ink); background:var(--sj-amber-soft)!important; opacity:.72 }
body[data-dsh-ui-claude] .sjr-page .sjr-global-mute-btn.active { color:var(--sj-amber-ink); background:var(--sj-amber-soft); border-color:color-mix(in srgb,var(--sj-amber) 36%,transparent) }
.sjr-global-mute-row { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px 12px; padding:0 0 12px; margin-bottom:12px; border-bottom:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent) }
.sjr-global-mute-copy { min-width:0; flex:1 1 200px }
.sjr-global-mute-copy strong { display:block; font-size:13px; font-weight:600; line-height:1.35 }
.sjr-global-mute-copy p { margin-top:3px; color:var(--sj-muted); font-size:12px; line-height:1.45; overflow-wrap:anywhere }
.sjr-global-mute-toggle { display:inline-flex; align-items:center; justify-content:center; gap:6px; flex:none; margin-left:auto; min-height:30px; padding:4px 10px; border:1px solid var(--sj-control-line); border-radius:8px; background:var(--sj-bg); color:var(--sj-muted); font-size:12px; font-weight:500; white-space:nowrap; box-shadow:none }
.sjr-global-mute-toggle:hover:not(:disabled) { border-color:var(--sj-control-line); color:var(--sj-ink); background:var(--sj-hover) }
.sjr-global-mute-toggle[aria-pressed=true] { background:var(--sj-amber-soft)!important; border-color:color-mix(in srgb,var(--sj-amber) 36%,transparent); color:var(--sj-amber-ink)!important }
.sjr-global-mute-toggle[aria-pressed=true]:disabled { background:var(--sj-amber-soft); color:var(--sj-amber-ink); opacity:.72 }
.sjr-empty-icon { display:grid; place-items:center; width:36px; height:36px; margin:0 auto 10px; border-radius:var(--sj-r-lg); background:var(--sj-green-soft); color:var(--sj-green-ink) }
.sjr-empty-icon.weixin,body[data-dsh-ui-claude] .sjr-empty-icon.weixin { background:#07c160; color:#ffffff; border:0 }
.sjr-empty-icon.qq,body[data-dsh-ui-claude] .sjr-empty-icon.qq { background:#1677ff; color:#ffffff; border:0 }
.sjr-empty-icon.reconnect { background:var(--sj-amber-soft); color:var(--sj-amber-ink) }
.sjr-avatar.weixin svg path[data-weixin-body],.sjr-empty-icon.weixin svg path[data-weixin-body],.sjr-avatar.qq svg path[data-qq-body],.sjr-empty-icon.qq svg path[data-qq-body] { fill:#ffffff }
.sjr-empty-status { display:inline-flex; align-items:center; gap:6px; margin-bottom:8px; color:var(--sj-faint-ink); font-size:12px; line-height:1.4 }
.sjr-empty-status-dot { width:6px; height:6px; flex:none; border-radius:50%; background:currentColor; opacity:.65 }
.sjr-empty h3 { font-size:var(--sj-fs-title); font-weight:600; line-height:1.35; margin-bottom:6px }
.sjr-empty-connect .sjr-empty-status { margin:0 0 10px }
.sjr-empty-connect h3 { margin:0 0 8px; font-size:19px; font-weight:600; line-height:1.35; letter-spacing:-.015em }
.sjr-empty .sjr-button { margin-top:12px }
.sjr-empty-connect .sjr-button { height:38px; min-height:38px; margin-top:16px; padding:0 18px; border-radius:var(--sj-r-md); font-size:14px; font-weight:500 }
.sjr-empty-connect .sjr-button:focus-visible { outline:2px solid var(--sj-ink); outline-offset:3px }
.sjr-empty p { max-width:420px; margin:0; line-height:1.6 }
.sjr-empty-connect p { max-width:42ch; margin:0; color:var(--sj-muted); font-size:14px; line-height:1.65; text-align:left }
.sjr-back { display:inline-flex; align-items:center; gap:4px; margin:0 0 8px; padding:2px 0; border:0; background:transparent; color:var(--sj-muted); font-size:12px; white-space:nowrap }
.sjr-back svg { opacity:.75 }
.sjr-back:hover svg { transform:translateX(-1px); opacity:1 }
.sjr-back:hover { color:var(--sj-link-hover) }
.sjr-details-title { margin-bottom:12px }
.sjr-section-heading { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:10px }
.sjr-section-heading h3 { font-size:13px }
.sjr-help { margin-top:12px; color:var(--sj-muted); font-size:12px }
.sjr-help>summary { list-style:none; display:inline-flex; align-items:center; gap:5px; cursor:pointer; border-radius:var(--sj-r-sm); padding:2px 4px; margin-left:-4px }
.sjr-help>summary::-webkit-details-marker { display:none }
.sjr-help>summary:hover { color:var(--sj-ink) }
.sjr-help>summary svg { flex:none }
.sjr-help[open]>summary svg { transform:rotate(180deg) }
.sjr-tabs { display:inline-flex; flex-wrap:wrap; align-items:center; gap:3px; padding:3px; border-radius:var(--sj-r-lg); background:color-mix(in srgb,var(--sj-ink) 5%,transparent); border:1px solid color-mix(in srgb,var(--sj-line) 55%,transparent); max-width:100% }
.sjr-tab { min-height:32px; padding:5px 14px; border:0; border-radius:var(--sj-r-md); background:transparent; color:var(--sj-muted); font-size:13px; font-weight:500; white-space:nowrap }
.sjr-tab:hover { color:var(--sj-ink); background:color-mix(in srgb,var(--sj-ink) 4%,transparent) }
.sjr-tab[aria-selected=true],body[data-dsh-ui-claude] .sjr-page .sjr-tabs button[aria-selected=true] { color:var(--sj-ink); background:var(--sj-bg); font-weight:600; box-shadow:var(--sj-shadow-raised) }
.sjr-settings-panel { padding-top:12px; min-width:0; overflow-wrap:anywhere }
.sjr-settings-panel .sjr-hint[role=status] { margin:8px 0; color:var(--sj-amber-ink) }
.sjr-page .sjr-settings-panel:has(.sjr-settings-group) { padding:0; border:0; box-shadow:none; background:transparent }
.sjr-settings-panel:not(:has(>.sjr-route)) { margin-top:12px; padding:16px 18px; border:1px solid color-mix(in srgb,var(--sj-line) 58%,transparent); border-radius:var(--sj-r-xl); background:var(--sj-bg); box-shadow:var(--sj-shadow-card) }
.sjr-page .sjr-settings-panel :is(.sjr-actions,.sjr-row-control) { max-width:100%; flex-wrap:wrap }
.sjr-row { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:16px 0; border-bottom:.5px solid color-mix(in srgb,var(--sj-line) 62%,transparent) }
.sjr-row:first-child { padding-top:2px }
.sjr-row:last-child,.sjr-check-row:last-child,.sjr-review-row:last-child,.sjr-session-row:last-child { border-bottom:0; padding-bottom:2px }
.sjr-settings-group { border:1px solid var(--sj-line); border-radius:var(--sj-r-lg); padding:4px 16px; background:var(--sj-bg) }
.sjr-settings-group + .sjr-settings-group { margin-top:12px }
.sjr-settings-group-title { margin:12px 0 0; color:var(--sj-muted); font-size:13px; font-weight:600; line-height:1.4; letter-spacing:0 }
.sjr-settings-group .sjr-row { padding:12px 0 }
.sjr-settings-group > .sjr-row:last-child { padding-bottom:12px }
.sjr-prompt-fold > summary { list-style:none; display:flex; align-items:center; gap:8px; padding:12px 0; cursor:pointer; user-select:none; color:var(--sj-ink); font-size:14px; font-weight:400; line-height:var(--sj-lh-row-title) }
.sjr-prompt-fold > summary::-webkit-details-marker { display:none }
.sjr-prompt-fold > summary:hover .sjr-prompt-fold-title { color:var(--sj-blue-ink) }
.sjr-prompt-fold-title { flex:none }
.sjr-prompt-fold-value { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--sj-muted); font-size:12px; font-weight:400; text-align:right }
.sjr-prompt-fold-value[data-empty=true] { color:var(--sj-faint-ink) }
.sjr-prompt-fold > summary svg { flex:none; color:var(--sj-muted) }
.sjr-prompt-fold[open] > summary svg { transform:rotate(180deg) }
.sjr-prompt-fold-body { display:grid; gap:10px; padding:0 0 12px }
.sjr-row-copy { min-width:0; flex:1 1 auto }
.sjr-row:has(.sjr-fields-block) { display:grid; grid-template-columns:minmax(0,1fr); gap:8px }
.sjr-fields-block,.sjr-row:has(.sjr-fields-block) .sjr-row-control { width:100%; min-width:0 }
.sjr-row-copy strong { display:block; font-size:14px; font-weight:500; line-height:var(--sj-lh-row-title); overflow-wrap:anywhere }
.sjr-row-copy p { margin-top:4px; color:var(--sj-faint-ink); font-size:13px; font-weight:400; line-height:var(--sj-lh-row-desc); overflow-wrap:anywhere }
.sjr-row-control { display:flex; align-items:center; gap:8px; flex:0 1 auto; min-width:0 }
.sjr-row>select { flex:0 0 auto; width:220px; max-width:100% }
.sjr-row>.sjr-row-control { flex:0 1 auto; min-width:0 }
.sjr-muted { color:var(--sj-muted); font-size:13px }
.sjr-route { padding:16px 18px; border:1px solid color-mix(in srgb,var(--sj-line) 58%,transparent); border-radius:var(--sj-r-xl); min-width:0; background:var(--sj-bg); box-shadow:var(--sj-shadow-card) }
.sjr-route+.sjr-route { margin-top:12px }
.sjr-route-heading { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap }
.sjr-route-heading strong { font-size:13px; font-weight:600 }
.sjr-route-heading p { margin-top:4px; color:var(--sj-muted); font-size:12px }
.sjr-session-row { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 0; border-bottom:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent); font-size:12px }
.sjr-session-row>div { min-width:0; overflow-wrap:anywhere }
.sjr-session-row .sjr-actions { gap:6px; flex:none }
.sjr-session-row .sjr-button { min-height:27px; padding:3px 10px; border-radius:7px; font-size:12px; line-height:1.4 }
.sjr-session-row .sjr-link { padding:2px 5px; font-size:12px }
.sjr-preview { margin-top:10px; padding:11px 13px; border-radius:var(--sj-r-md); background:var(--sj-popover-bg); border:1px solid color-mix(in srgb,var(--sj-line) 65%,transparent); white-space:pre-wrap; overflow-wrap:anywhere; font-size:12px }
.sjr-ops-section { margin-bottom:12px }
.sjr-ops-gap { margin-top:10px }
.sjr-health-summary { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:4px 0 }
.sjr-health-summary>.sjr-muted { margin-left:auto; font-size:12px }
.sjr-check-facts { display:flex; gap:6px 12px; flex-wrap:wrap; color:var(--sj-muted); font-size:13px; margin:7px 0 }
.sjr-check-facts .warning { color:var(--sj-amber-ink) }
.sjr-check-row,.sjr-review-row { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; padding:12px 0; border-bottom:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent); font-size:12px }
.sjr-check-row>div,.sjr-review-row>div { min-width:0; overflow-wrap:anywhere }
.sjr-check-row p,.sjr-review-row p { margin-top:4px; color:var(--sj-muted); font-size:12px; overflow-wrap:anywhere }
.sjr-backup-select { display:flex; align-items:end; flex-wrap:wrap; gap:8px 10px; margin-top:14px }
.sjr-backup-select label { flex:1 1 240px; min-width:0 }
.sjr-backup-select select { width:100% }
.sjr-quick-notify .sjr-notify-toggle { justify-content:flex-end; gap:0; width:auto; flex:none }
.sjr-quick-notify-controls { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; flex:none; margin-left:auto; min-width:0 }
.sjr-notification-row { display:flex; align-items:center; min-height:34px; margin-top:10px; padding:10px 0 2px; border-top:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent) }
.sjr-quick-notify { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px 12px; width:100%; font-size:14px; color:var(--sj-ink); min-height:34px }
.sjr-notify-copy { display:inline-flex; align-items:center; flex-wrap:wrap; gap:4px 8px; min-width:0; flex:1 1 auto; line-height:1.4 }
.sjr-notify-copy small { color:var(--sj-muted); font-size:13px; line-height:1.4 }
.sjr-notify-copy small.warn { color:var(--sj-amber-ink) }
.sjr-notify-activate-hint { flex:1 0 100%; margin:4px 0 0; padding-left:8px; border-left:2px solid var(--sj-amber); font-size:13px; line-height:1.45; color:var(--sj-amber-ink) }
.sjr-reminders { min-width:0 }
.sjr-reminder-composer { border:1px solid var(--sj-line); border-radius:var(--sj-r-xl); background:var(--sj-bg); box-shadow:var(--sj-shadow-card); padding:16px 18px }
.sjr-reminder-heading strong,.sjr-reminder-list-head strong { font-size:13px; font-weight:600 }
.sjr-reminder-form { display:grid; gap:11px; margin-top:11px }
.sjr-reminder-form label { display:grid; gap:5px; margin:0 }
.sjr-reminder-form textarea { resize:vertical; min-height:68px }
.sjr-reminder-grid { display:grid; grid-template-columns:minmax(0,1.4fr) minmax(110px,1fr); gap:10px }
.sjr-reminder-grid select { width:100% }
.sjr-reminder-presets { display:flex; flex-wrap:wrap; gap:6px }
.sjr-reminder-actions { display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:none }
.sjr-reminder-recipients { display:flex; flex-wrap:wrap; gap:7px; border:0; padding:0; margin:0; min-width:0 }
.sjr-reminder-recipients legend { color:var(--sj-muted); font-size:12px; margin-bottom:6px }
.sjr-reminder-recipients label { display:inline-flex; align-items:center; gap:6px; min-height:32px; max-width:100%; padding:5px 10px; border:1px solid color-mix(in srgb,var(--sj-control-line) 68%,transparent); border-radius:8px; background:var(--sj-bg); color:var(--sj-ink); font-size:13px; overflow-wrap:anywhere }
.sjr-reminder-recipients input { accent-color:var(--sj-blue-fill); width:14px; height:14px; flex:none; margin:0 }
.sjr-reminder-choice small { color:var(--sj-amber-ink); font-size:12px }
.sjr-reminder-logo { flex:none }
.sjr-reminder-logo.weixin { color:var(--sj-wx-ink) }
.sjr-reminder-logo.qq { color:var(--sj-qq-ink) }
.sjr-reminder-submit { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap }
.sjr-reminder-submit .sjr-hint { margin:0 }
.sjr-reminder-list { margin-top:14px; padding:16px 18px; border:1px solid var(--sj-line); border-radius:var(--sj-r-xl); background:var(--sj-bg); box-shadow:var(--sj-shadow-card) }
.sjr-reminder-list-head { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px 10px; margin-bottom:8px }
@media(prefers-reduced-motion:no-preference) {
  body:not([data-dsh-claude-motion=reduced]) .sjr-card-quick-test { transition:opacity .15s ease,transform .15s ease,border-color .15s ease,color .15s ease,background-color .15s ease }
  body:not([data-dsh-claude-motion=reduced]) :is(.sjr-back,.sjr-notification-advanced>summary,.sjr-workspace-fold-chevron,.sjr-prompt-fold>summary,.sjr-help>summary,.sjr-expand) svg { transition:transform var(--sj-t-fast) var(--sj-ease) }
}
.sjr-reminder-list-head .sjr-button { min-height:30px; font-size:12px }
.sjr-reminder-item { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; padding:12px 0; border-top:1px solid color-mix(in srgb,var(--sj-line) 42%,transparent) }
.sjr-reminder-copy { flex:1; min-width:0; overflow-wrap:anywhere }
.sjr-reminder-copy strong { font-size:13px; white-space:pre-wrap }
.sjr-reminder-copy p { color:var(--sj-muted); font-size:12px; margin-top:4px }
.sjr-reminder-item-head { display:flex; align-items:center; gap:8px; flex-wrap:wrap }
.sjr-reminder-status { flex:none; padding:2px 8px; border-radius:var(--sj-r-sm); background:color-mix(in srgb,var(--sj-ink) 5%,transparent); font-size:12px; color:var(--sj-muted) }
.sjr-reminder-status[data-status=ACTIVE],.sjr-reminder-status[data-status=FIRING] { color:var(--sj-blue-ink); background:var(--sj-blue-soft) }
.sjr-reminder-status[data-status=PAUSED] { color:var(--sj-amber-ink); background:var(--sj-amber-soft) }
.sjr-reminder-results { display:flex; gap:5px 12px; flex-wrap:wrap; margin-top:5px }
.sjr-reminder-result { display:inline-flex; align-items:center; gap:5px; max-width:100%; color:var(--sj-muted); font-size:12px }
.sjr-reminder-result[data-result=UNKNOWN],.sjr-reminder-result[data-result=NOT_READY],.sjr-reminder-result[data-result=REJECTED] { color:var(--sj-amber-ink) }
.sjr-reminder-empty { padding:10px 0 2px; border-top:0; color:var(--sj-muted); font-size:12px }
.sjr-health-pills { display:flex; align-items:center; gap:6px; flex-wrap:wrap; justify-content:flex-end }
.sjr-task-pill { display:inline-flex; align-items:center; gap:5px; padding:2px 8px; border-radius:var(--sj-r-sm); font-size:12px; font-weight:500; background:var(--sj-blue-soft); color:var(--sj-blue-ink); white-space:nowrap }
.sjr-task-pill .sjr-dot { width:6px; height:6px; border-radius:50%; background:currentColor }
.sjr-task-pill[data-tone=warn] { background:var(--sj-amber-soft); color:var(--sj-amber-ink) }
.sjr-task-pill[data-tone=error] { background:var(--sj-red-soft); color:var(--sj-red-ink) }
.sjr-task-pill[data-tone=done] { background:var(--sj-green-soft); color:var(--sj-green-ink) }
.sjr-task-pill[data-tone=neutral] { background:var(--sj-soft); color:var(--sj-muted) }
.sjr-task-strip { display:flex; align-items:center; justify-content:space-between; gap:8px 12px; flex-wrap:wrap; margin-top:8px; padding:7px 11px; border:0; border-radius:8px; background:color-mix(in srgb,var(--sj-ink) 4.5%,transparent); font-size:12px }
.sjr-task-strip-copy { display:flex; align-items:center; gap:8px; min-width:0; flex:1; flex-wrap:wrap }
.sjr-task-strip-snippet { color:var(--sj-muted); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:100%; flex:1 1 160px }
.sjr-ping-strip { display:flex; align-items:center; justify-content:space-between; gap:8px 12px; flex-wrap:wrap; margin-top:8px; padding:7px 11px; border:0; border-radius:8px; background:color-mix(in srgb,var(--sj-ink) 4%,transparent); font-size:12px; color:var(--sj-muted) }
.sjr-ping-strip[data-tone=ok] { background:color-mix(in srgb,var(--sj-green) 8%,transparent); color:var(--sj-ink) }
.sjr-ping-strip[data-tone=ok] .sjr-dot { color:var(--sj-green-ink); flex:none }
.sjr-ping-strip[data-tone=warn] { background:var(--sj-amber-soft); color:var(--sj-ink) }
`;
