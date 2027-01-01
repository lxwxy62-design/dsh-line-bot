/**
 * Shared control primitives, switches, badges, alerts, ConfirmBar, Toast & motion
 */
export const PRIMITIVES_CSS = `
.sjr-utility { display:inline-flex; align-items:center; justify-content:center; gap:6px; flex:none; min-height:32px; padding:5px 11px; border:1px solid transparent; border-radius:8px; background:transparent; box-shadow:none; color:var(--sj-muted); font-size:12px; font-weight:500; line-height:1.4 }
.sjr-utility:hover,.sjr-utility[aria-pressed=true],body[data-dsh-ui-claude] .sjr-page .sjr-utility:hover,body[data-dsh-ui-claude] .sjr-page .sjr-utility[aria-pressed=true] { background:var(--sj-hover); border-color:color-mix(in srgb,var(--sj-line) 60%,transparent); color:var(--sj-ink) }
.sjr-icon-tool { position:relative; display:inline-grid; place-items:center; width:30px; height:30px; min-width:30px; min-height:30px; flex:none; padding:0; border:1px solid var(--sj-line)!important; border-radius:8px; background:var(--sj-bg)!important; box-shadow:none; color:var(--sj-muted) }
.sjr-icon-tool svg { width:15px; height:15px }
.sjr-icon-tool:hover:not(:disabled),.sjr-icon-tool[aria-pressed=true],body[data-dsh-ui-claude] .sjr-page .sjr-icon-tool:hover:not(:disabled),body[data-dsh-ui-claude] .sjr-page .sjr-icon-tool[aria-pressed=true] { border-color:color-mix(in srgb,var(--sj-blue) 48%,var(--sj-control-line))!important; background:var(--sj-blue-soft)!important; color:var(--sj-blue-ink); box-shadow:var(--sj-accent-shadow) }
.sjr-icon-tool[aria-pressed=true] { box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--sj-blue) 18%,transparent) }
.sjr-icon-tool-badge { position:absolute; top:-6px; right:-6px; display:inline-flex; align-items:center; justify-content:center; min-width:16px; height:16px; padding:0 4px; border:0; box-shadow:0 0 0 2px var(--sj-bg); border-radius:var(--sj-r-pill); background:var(--sj-amber-soft); color:var(--sj-amber-ink); font-size:12px; font-weight:600; line-height:1; font-variant-numeric:tabular-nums }
.sjr-icon-tool-badge[data-tone=connected] { background:var(--sj-green-soft); color:var(--sj-green-ink) }
.sjr-icon-tool-badge[data-tone=warn] { background:var(--sj-amber-soft); color:var(--sj-amber-ink) }
.sjr-button { display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:33px; padding:5px 12px; border:1px solid var(--sj-control-line); border-radius:8px; background:var(--sj-bg); color:var(--sj-ink); white-space:nowrap; font-size:13px; font-weight:500; box-shadow:0 1px 1px rgba(20,20,19,.025) }
.sjr-button:not(.primary):not(.danger):hover:not(:disabled),body[data-dsh-ui-claude] .sjr-page .sjr-button:not(.primary):not(.danger):hover:not(:disabled) { background:var(--sj-blue-soft)!important; border-color:color-mix(in srgb,var(--sj-blue) 42%,var(--sj-control-line))!important; color:var(--sj-blue-ink)!important; box-shadow:var(--sj-accent-shadow) }
.sjr-button.primary { border-color:var(--sj-blue-fill)!important; background:var(--sj-blue-fill)!important; color:var(--sj-on-accent,#ffffff)!important; box-shadow:none }
.sjr-button.primary:hover:not(:disabled) { border-color:var(--sj-blue-hover)!important; background:var(--sj-blue-hover)!important }
.sjr-button.danger { color:var(--sj-red-ink)!important; border-color:transparent; background:var(--sj-red-soft); box-shadow:none }
.sjr-button.danger:hover:not(:disabled) { background:color-mix(in srgb,var(--sj-red) 18%,transparent); color:var(--sj-red-ink)!important }
.sjr-page button:disabled,.sjr-page :is(select,input,textarea):disabled { cursor:not-allowed; color:var(--sj-muted); background-color:var(--sj-soft); opacity:.78 }
.sjr-button.primary:disabled { opacity:.55; border-color:color-mix(in srgb,var(--sj-control-line) 68%,transparent)!important; background:var(--sj-soft)!important; color:var(--sj-muted)!important }
.sjr-page .sjr-link { display:inline-flex; align-items:center; gap:4px; padding:3px 7px; border:0; border-radius:var(--sj-r-sm); background:transparent; color:var(--sj-muted); font-size:13px; font-weight:500; box-shadow:none }
.sjr-page .sjr-link:hover:not(:disabled) { background:color-mix(in srgb,var(--sj-ink) 6%,transparent); color:var(--sj-link-hover) }
.sjr-page .sjr-link:disabled { background:transparent; opacity:.55 }
.sjr-danger-link { display:inline-flex; align-items:center; justify-content:center; min-height:28px; padding:4px 10px; border:0; border-radius:var(--sj-r-sm); background:transparent; color:var(--sj-red-ink); font-size:13px; font-weight:500; cursor:pointer; box-shadow:none }
.sjr-danger-link:hover:not(:disabled) { background:var(--sj-red-soft); color:var(--sj-red-ink) }
.sjr-danger-link:disabled { opacity:.45; cursor:not-allowed }
body[data-dsh-ui-claude] .sjr-page :is(.sjr-link,.sjr-back,.sjr-expand,.sjr-session-badge,.sjr-status-item,.sjr-alert-dismiss,.sjr-danger-link,.sjr-activity-filters button,.sjr-tabs button) { background:transparent; border-color:transparent; box-shadow:none }
body[data-dsh-ui-claude] .sjr-page .sjr-button:not(.primary):not(.danger):not(:disabled) { background:var(--sj-bg); border:1px solid var(--sj-control-line); color:var(--sj-ink) }
body[data-dsh-ui-claude] .sjr-page .sjr-button:disabled { background:var(--sj-soft); color:var(--sj-muted) }
body[data-dsh-ui-claude] .sjr-page .sjr-danger-link { background:transparent; border:0; color:var(--sj-red-ink) }
body[data-dsh-ui-claude] .sjr-page .sjr-danger-link:hover:not(:disabled) { background:var(--sj-red-soft); color:var(--sj-red-ink) }
body[data-dsh-ui-claude] .sjr-page .sjr-icon-tool:not(:disabled):not(:hover):not([aria-pressed=true]) { background:var(--sj-bg)!important; border:1px solid var(--sj-line)!important; color:var(--sj-muted) }
body[data-dsh-ui-claude] .sjr-page :is(.sjr-link,.sjr-expand,.sjr-activity-filters button):hover:not(:disabled) { background:var(--sj-hover); color:var(--sj-ink) }
.sjr-dot { display:inline-block; width:6px; height:6px; border-radius:50%; background:currentColor }
.sjr-pill { display:inline-flex; align-items:center; gap:5px; padding:3px 8px; border-radius:var(--sj-r-sm); background:var(--sj-green-soft); color:var(--sj-green-ink); font-size:12px; font-weight:500; white-space:nowrap }
.sjr-pill.warn { background:var(--sj-amber-soft); color:var(--sj-amber-ink) }
.sjr-pill.neutral { background:var(--sj-soft); color:var(--sj-muted) }
.sjr-input,.sjr-page select,.sjr-page textarea { display:block; width:100%; min-width:0; max-width:100%; min-height:35px; padding:5px 10px; border:1px solid var(--sj-control-line); border-radius:var(--sj-r-md); background-color:var(--sj-input-bg); color:var(--sj-ink); font-size:13px; line-height:1.4; box-shadow:none; transition:border-color var(--sj-t-fast) var(--sj-ease),box-shadow var(--sj-t-fast) var(--sj-ease) }
.sjr-page select { display:inline-block; appearance:none; -webkit-appearance:none; -moz-appearance:none; padding-right:30px; background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' stroke='%235e5a51' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E"); background-repeat:no-repeat; background-position:right 10px center; background-size:12px 12px }
.sjr-page select::picker-icon { display:none }
.sjr-page :is(input,select,textarea):hover:not(:disabled) { border-color:color-mix(in srgb,var(--sj-ink) 32%,transparent) }
.sjr-page :is(.sjr-input,select,textarea):focus-visible { border-color:var(--sj-blue-ink); box-shadow:0 0 0 3px var(--sj-focus-soft); outline:1px solid var(--sj-blue-ink); outline-offset:0 }
.sjr-page textarea { resize:vertical; min-height:90px }
.sjr-select { width:220px; max-width:100% }
.sjr-select[data-width=compact] { width:180px }
.sjr-notify-toggle,.sjr-notify-times { display:flex; align-items:center; gap:10px; flex-wrap:wrap }
.sjr-notify-toggle { cursor:pointer }
.sjr-notify-times { gap:8px }
.sjr-notify-times .sjr-notify-toggle { gap:0; flex:none }
.sjr-notify-times input[type=time] { max-width:112px; padding:6px; border:1px solid var(--sj-control-line); border-radius:var(--sj-r-md); background:var(--sj-input-bg); color:inherit }
.sjr-notify-times input[type=time]:disabled { opacity:.55; border-color:color-mix(in srgb,var(--sj-control-line) 55%,transparent); background:var(--sj-soft); color:var(--sj-muted) }
.sjr-notify-toggle input[role=switch] { appearance:none; position:relative; flex:none; display:block; width:32px; height:18px; min-height:0; padding:0; margin:0; border:1px solid var(--sj-switch-border); border-radius:var(--sj-r-pill); background:var(--sj-switch-off); cursor:pointer; transition:background-color var(--sj-t-fast) var(--sj-ease),border-color var(--sj-t-fast) var(--sj-ease) }
.sjr-notify-toggle input[role=switch]:before { content:''; position:absolute; left:2px; top:2px; width:12px; height:12px; border-radius:50%; background:#fff; box-shadow:0 1px 2px rgba(20,20,19,.24); transform:translateX(0) }
.sjr-notify-toggle input[role=switch]:checked { background:var(--sj-blue-fill)!important; border-color:var(--sj-blue-fill)!important }
.sjr-notify-toggle input[role=switch]:checked:before { transform:translateX(14px) }
.sjr-notify-toggle input[role=switch]:focus-visible { outline:2px solid var(--sj-focus-ring); outline-offset:2px }
.sjr-notify-toggle input[role=switch]:disabled { opacity:.5; cursor:wait }
.sjr-alert,.sjr-error,.sjr-notice,.sjr-warning { display:block; padding:10px 12px; margin:10px 0; border-radius:var(--sj-r-lg); font-size:12px; line-height:1.6; overflow-wrap:anywhere }
.sjr-alert,.sjr-warning { background:var(--sj-amber-soft); color:var(--sj-amber-ink) }
.sjr-error { background:var(--sj-red-soft); color:var(--sj-red-ink) }
.sjr-notice { background:var(--sj-blue-soft); color:var(--sj-blue-ink) }
.sjr-alert-dismissable { display:flex; align-items:center; justify-content:space-between; gap:10px }
.sjr-alert-dismiss { flex:none; display:grid; place-items:center; width:22px; height:22px; padding:0; border:0; border-radius:var(--sj-r-sm); background:transparent; color:inherit; font-size:15px; line-height:1; opacity:.75 }
.sjr-alert-dismiss:hover { opacity:1; background:color-mix(in srgb,currentColor 12%,transparent) }
.sjr-confirm-bar { display:flex; align-items:center; justify-content:space-between; gap:10px 14px; flex-wrap:wrap; margin:8px 0 4px; padding:10px 12px; border:0; border-radius:var(--sj-r-md); background:var(--sj-blue-soft); color:var(--sj-ink); font-size:12px; line-height:1.5 }
.sjr-confirm-bar[data-tone=danger] { background:var(--sj-red-soft) }
.sjr-confirm-bar[data-tone=danger] .sjr-button.danger { background:var(--sj-red-fill)!important; border-color:var(--sj-red-fill)!important; color:#fff!important }
.sjr-confirm-bar[data-tone=danger] .sjr-button.danger:hover:not(:disabled) { filter:brightness(.92) }
.sjr-confirm-bar p { margin:0; flex:1 1 220px; min-width:0; overflow-wrap:anywhere }
.sjr-copy-btn[data-copied=true] { color:var(--sj-green-ink); font-weight:500 }
.sjr-toast-host { position:fixed; z-index:999; left:50%; bottom:calc(20px + env(safe-area-inset-bottom,0px)); transform:translateX(-50%); display:grid; gap:8px; justify-items:center; pointer-events:none; max-width:min(520px,calc(100vw - 24px)) }
.sjr-toast { display:inline-flex; align-items:center; gap:8px; max-width:100%; padding:8px 14px; border-radius:var(--sj-r-lg); background:var(--sj-ink); color:var(--sj-bg); font-size:13px; line-height:1.5; box-shadow:0 6px 20px rgba(0,0,0,.18); pointer-events:auto; overflow-wrap:anywhere }
.sjr-toast[data-tone=error] { background:var(--sj-red-fill); color:#fff }
.sjr-skeleton { display:grid; gap:10px; padding:24px 18px }
.sjr-skeleton i { display:block; height:10px; border-radius:var(--sj-r-sm); background:color-mix(in srgb,var(--sj-ink) 8%,transparent) }
.sjr-skeleton i:nth-child(1) { width:45% }
.sjr-skeleton i:nth-child(2) { width:85% }
.sjr-skeleton i:nth-child(3) { width:62% }
.sjr-button[data-busy=true] { cursor:progress; opacity:.8 }
.sjr-button[data-busy=true]:before { content:''; width:11px; height:11px; flex:none; border-radius:50%; border:1.75px solid currentColor; border-top-color:transparent; opacity:.85 }
.sjr-preset-chip { min-height:27px; min-width:0; max-width:100%; padding:3px 10px; border:0; border-radius:8px; background:color-mix(in srgb,var(--sj-ink) 5%,transparent); color:var(--sj-muted); font-size:12px; font-weight:500; overflow-wrap:anywhere }
.sjr-preset-chip:hover:not(:disabled),.sjr-preset-chip[data-active=true] { color:var(--sj-blue-ink); background:var(--sj-blue-soft) }
.sjr-quiet-chip { display:inline-flex; align-items:center; gap:5px; flex:none; min-height:28px; padding:3px 10px; border:1px solid color-mix(in srgb,var(--sj-control-line) 75%,transparent); border-radius:8px; background:transparent; color:var(--sj-muted); font-size:12px; white-space:nowrap; box-shadow:none }
.sjr-quiet-chip:hover:not(:disabled) { background:color-mix(in srgb,var(--sj-ink) 4%,transparent); border-color:color-mix(in srgb,var(--sj-line) 58%,transparent); color:var(--sj-ink) }
.sjr-quiet-chip[aria-pressed=true] { background:var(--sj-amber-soft); border-color:color-mix(in srgb,var(--sj-amber) 36%,transparent); color:var(--sj-amber-ink); font-weight:500 }
.sjr-quiet-chip[aria-pressed=true]:disabled { background:var(--sj-amber-soft)!important; border-color:color-mix(in srgb,var(--sj-amber) 36%,transparent); color:var(--sj-amber-ink)!important; opacity:.72 }
.sjr-quiet-chip[aria-pressed=true]:before { content:""; width:6px; height:6px; border-radius:50%; background:currentColor }
body[data-dsh-ui-claude] .sjr-page .sjr-preset-chip { background:color-mix(in srgb,var(--sj-ink) 5%,transparent); color:var(--sj-muted); border:0 }
body[data-dsh-ui-claude] .sjr-page .sjr-preset-chip[data-active=true] { background:var(--sj-blue-soft); color:var(--sj-blue-ink) }
body[data-dsh-ui-claude] .sjr-page .sjr-quiet-chip { background:transparent!important; color:var(--sj-muted); border:1px solid color-mix(in srgb,var(--sj-control-line) 75%,transparent) }
body[data-dsh-ui-claude] .sjr-page .sjr-quiet-chip[aria-pressed=true] { background:var(--sj-amber-soft)!important; color:var(--sj-amber-ink)!important; border-color:color-mix(in srgb,var(--sj-amber) 36%,transparent) }
@keyframes sjr-rise { from { opacity:0; transform:translateY(4px) } to { opacity:1; transform:none } }
@keyframes sjr-shimmer { 0%,100% { opacity:.45 } 50% { opacity:.9 } }
@keyframes sjr-spin { to { transform:rotate(360deg) } }
@keyframes sjr-pulse { 0%,100%{ opacity:1 } 50%{ opacity:.35 } }
@media(prefers-reduced-motion:no-preference) {
  body:not([data-dsh-claude-motion=reduced]) :is(.sjr-button,.sjr-icon-tool,.sjr-tab,.sjr-preset-chip,.sjr-quiet-chip):active:not(:disabled) { transform:translateY(.5px) }
  body:not([data-dsh-claude-motion=reduced]) .sjr-page [data-running=true] .sjr-dot { animation:sjr-pulse 1.4s ease-in-out infinite }
  body:not([data-dsh-claude-motion=reduced]) :is(.sjr-card-body,.sjr-scan,.sjr-empty,.sjr-route,.sjr-reminder-composer,.sjr-reminder-list,.sjr-settings-panel,.sjr-manual-credentials) { animation:sjr-rise var(--sj-t-mid) var(--sj-ease) both }
  body:not([data-dsh-claude-motion=reduced]) .sjr-toast { animation:sjr-rise 180ms var(--sj-ease) both }
  body:not([data-dsh-claude-motion=reduced]) .sjr-skeleton i { animation:sjr-shimmer 1.4s ease-in-out infinite }
  body:not([data-dsh-claude-motion=reduced]) .sjr-button[data-busy=true]:before { animation:sjr-spin .8s linear infinite }
  body:not([data-dsh-claude-motion=reduced]) .sjr-notify-toggle input[role=switch]:before { transition:transform var(--sj-t-fast) var(--sj-ease) }
}
body[data-dsh-claude-motion=reduced] .sjr-page [data-running=true] .sjr-dot { animation:none }
`;
