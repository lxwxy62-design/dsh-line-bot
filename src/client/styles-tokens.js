/**
 * Theme tokens, dark mode & Claude skin isolation for @shuangjin/dsh-weixin
 */
export const TOKENS_CSS = `
.sjr-page {
  --sj-ink:var(--dsh-claude-ink-strong,var(--dsw-alias-label-primary,#141413));
  --sj-muted:var(--dsw-alias-label-secondary,#5e5a51);
  --sj-faint:var(--dsw-alias-label-tertiary,#767168);
  --sj-line:var(--dsw-alias-border-l1,var(--dsw-alias-border-l2,#e5e7eb));
  --sj-control-line:var(--dsw-alias-border-l2,#8f96a3);
  --sj-bg:var(--dsw-alias-bg-layer-1,#ffffff);
  --sj-popover-bg:var(--dsw-alias-bg-layer-1,#ffffff);
  --sj-input-bg:var(--dsw-specific-input-major,var(--sj-bg));
  --sj-soft:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-body,#f5f6f8));
  --sj-hover:var(--dsw-alias-interactive-bg-hover,rgba(20,20,19,.05));
  --sj-blue:#1677ff;
  --sj-primary-fill:#125ec8;
  --sj-primary-fill-hover:#0958d9;
  --sj-blue-fill:var(--sj-primary-fill);
  --sj-blue-hover:var(--sj-primary-fill-hover);
  --sj-blue-soft:color-mix(in srgb,#1677ff 10%,var(--sj-bg));
  --sj-on-accent:#ffffff;
  --sj-green:var(--dsh-claude-meter-valley,var(--dsw-alias-state-success-primary,#168351));
  --sj-green-soft:color-mix(in srgb,var(--sj-green) 11%,var(--sj-bg));
  --sj-amber:#b45309;
  --sj-amber-soft:color-mix(in srgb,var(--sj-amber) 10%,var(--sj-bg));
  --sj-red:var(--dsh-claude-tone-red,var(--dsw-alias-state-error-primary,#b2413e));
  --sj-red-fill:#b2413e;
  --sj-red-soft:color-mix(in srgb,var(--sj-red) 11%,var(--sj-bg));
  --sj-faint-ink:#5f5a52;
  --sj-green-ink:#0f6b42;
  --sj-amber-ink:#8a4208;
  --sj-blue-ink:#1d4ed8;
  --sj-red-ink:#8f2926;
  --sj-wx-ink:#16653d;
  --sj-qq-ink:#1d4ed8;
  --sj-wx:#1a8a52;
  --sj-qq:#2b66d4;
  --sj-r-xs:4px;
  --sj-r-sm:6px;
  --sj-r-md:10px;
  --sj-r-lg:12px;
  --sj-r-xl:16px;
  --sj-r-pill:99px;
  --sj-fs-body:14px;
  --sj-fs-strong:15px;
  --sj-fs-title:15px;
  --sj-fs-display:19px;
  --sj-lh-tight:1.35;
  --sj-lh-body:1.6;
  --sj-lh-row-title:22px;
  --sj-lh-row-desc:20px;
  --sj-ease:cubic-bezier(.22,1,.36,1);
  --sj-t-fast:120ms;
  --sj-t-mid:200ms;
  --sj-shadow-card:0 1px 3px rgba(20,20,19,.035);
  --sj-shadow-raised:0 1px 3px rgba(20,20,19,.08),0 0 0 1px color-mix(in srgb,var(--sj-line) 65%,transparent);
  --sj-accent-shadow:0 1px 2px color-mix(in srgb,var(--sj-blue) 14%,transparent);
  --sj-switch-off:#8a8579;
  --sj-switch-border:rgba(20,20,19,.34);
  --sj-link-hover:var(--dsh-claude-link-hover,var(--dsh-claude-link,var(--sj-blue-ink)));
  --sj-focus-soft:color-mix(in srgb,var(--sj-blue-ink) 22%,transparent);
  --sj-focus-ring:color-mix(in srgb,var(--sj-blue-ink) 85%,transparent);
  container:sjr-workbench / inline-size;
  width:100%;
  max-width:1080px;
  min-width:0;
  margin:0 auto;
  padding:0 0 20px;
  color:var(--sj-ink);
  font-family:var(--dsw-font-family,inherit);
  font-size:var(--sj-fs-body);
  line-height:var(--sj-lh-body);
}
body[data-dsh-ui-claude] .sjr-page {
  --sj-bg:var(--dsh-claude-card,var(--dsh-claude-raised,#ffffff));
  --sj-popover-bg:var(--dsh-claude-raised,var(--dsh-claude-card,#ffffff));
  --sj-input-bg:var(--dsw-specific-input-major,var(--sj-bg));
  --sj-soft:var(--dsh-claude-chip,color-mix(in srgb,var(--sj-ink) 5%,var(--sj-bg)));
  --sj-hover:var(--dsh-claude-hover-bg,color-mix(in srgb,var(--sj-ink) 6%,transparent));
  --sj-blue:var(--dsh-claude-accent,#D97757);
  --sj-primary-fill:color-mix(in srgb,var(--sj-blue) 76%,#000);
  --sj-primary-fill-hover:color-mix(in srgb,var(--sj-primary-fill) 86%,#000);
  --sj-blue-fill:var(--sj-primary-fill);
  --sj-blue-hover:var(--sj-primary-fill-hover);
  --sj-blue-soft:color-mix(in srgb,var(--sj-blue) 12%,var(--sj-bg));
  --sj-blue-ink:var(--dsh-claude-accent-ink,#B05030);
  --sj-link-hover:var(--dsh-claude-accent-ink,#983f22);
  --sj-on-accent:#ffffff;
}
body[data-dsh-ui-claude][data-we-wallpaper] .sjr-page {
  --sj-bg:color-mix(in srgb,var(--dsh-claude-card,var(--dsh-claude-raised,#ffffff)) 90%,transparent);
}
@media(prefers-color-scheme:dark) {
  body:not([data-dsh-ui-claude]) .sjr-page {
    --sj-ink:var(--dsw-alias-label-primary,#edf0f4);
    --sj-muted:var(--dsw-alias-label-secondary,#b8bec8);
    --sj-faint:var(--dsw-alias-label-tertiary,#9ea6b2);
    --sj-line:var(--dsw-alias-border-l1,var(--dsw-alias-border-l2,#41464f));
    --sj-control-line:var(--dsw-alias-border-l2,#6b7280);
    --sj-switch-off:rgba(255,255,255,.36);
    --sj-switch-border:rgba(255,255,255,.46);
    --sj-bg:var(--dsh-claude-card,var(--dsw-alias-bg-layer-1,#202329));
    --sj-popover-bg:var(--dsh-claude-raised,var(--dsw-alias-bg-layer-1,#262930));
    --sj-input-bg:var(--dsw-specific-input-major,var(--sj-bg));
    --sj-soft:var(--dsh-claude-chip,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-body,#2b2f36)));
    --sj-blue:#4096ff;
    --sj-primary-fill:#185eb8;
    --sj-primary-fill-hover:#104d9e;
    --sj-blue-fill:var(--sj-primary-fill);
    --sj-blue-hover:var(--sj-primary-fill-hover);
    --sj-on-accent:#ffffff;
    --sj-green:var(--dsh-claude-meter-valley,var(--dsw-alias-state-success-primary,#72c49c));
    --sj-amber:#f5be71;
    --sj-red:var(--dsw-alias-state-error-primary,#f09b96);
    --sj-red-fill:#b2413e;
    --sj-hover:color-mix(in srgb,var(--sj-ink) 7%,var(--sj-bg));
    --sj-blue-soft:color-mix(in srgb,var(--sj-blue) 16%,var(--sj-bg));
    --sj-green-soft:color-mix(in srgb,var(--sj-green) 16%,var(--sj-bg));
    --sj-amber-soft:color-mix(in srgb,var(--sj-amber) 14%,var(--sj-bg));
    --sj-red-soft:color-mix(in srgb,var(--sj-red) 16%,var(--sj-bg));
    --sj-wx:#57c48d;
    --sj-qq:#7cb2ff;
    --sj-faint-ink:var(--sj-faint);
    --sj-green-ink:var(--sj-green);
    --sj-amber-ink:var(--sj-amber);
    --sj-blue-ink:#7cc0ff;
    --sj-red-ink:#ffb3ae;
    --sj-wx-ink:var(--sj-wx);
    --sj-qq-ink:var(--sj-qq);
    color-scheme:dark;
  }
  body:not([data-dsh-ui-claude]) .sjr-page select { background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' stroke='%23b8bec8' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") }
  body:not([data-dsh-ui-claude]) .sjr-page .sjr-health[data-state=connected] strong { background:rgba(34,197,94,0.16); color:#4ade80; border:1px solid rgba(34,197,94,0.30) }
  body:not([data-dsh-ui-claude]) .sjr-page .sjr-health[data-state=connected] strong .sjr-dot { background:#22c55e; box-shadow:0 0 0 3px rgba(34,197,94,0.24) }
  body:not([data-dsh-ui-claude]) .sjr-reminder-form input[type=datetime-local]{color-scheme:dark}
}
:where(body[data-dsh-ui-claude]:not([data-ds-dark-theme],[data-theme=dark])) .sjr-page { color-scheme:light }
:is(body[data-ds-dark-theme],[data-theme=dark],html[data-ds-dark-theme],html[data-theme=dark]) .sjr-page {
  --sj-ink:var(--dsh-claude-ink-strong,var(--dsw-alias-label-primary,#edf0f4));
  --sj-muted:var(--dsw-alias-label-secondary,#b8bec8);
  --sj-faint:var(--dsw-alias-label-tertiary,#9ea6b2);
  --sj-line:var(--dsw-alias-border-l1,var(--dsw-alias-border-l2,#41464f));
  --sj-control-line:var(--dsw-alias-border-l2,#6b7280);
  --sj-switch-off:rgba(255,255,255,.36);
  --sj-switch-border:rgba(255,255,255,.46);
  --sj-bg:var(--dsh-claude-card,var(--dsh-claude-raised,var(--dsw-alias-bg-layer-1,#202329)));
  --sj-popover-bg:var(--dsh-claude-raised,var(--dsw-alias-bg-layer-1,#262930));
  --sj-input-bg:var(--dsw-specific-input-major,var(--sj-bg));
  --sj-soft:var(--dsh-claude-chip,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-body,#2b2f36)));
  --sj-blue:#4096ff;
  --sj-primary-fill:#185eb8;
  --sj-primary-fill-hover:#104d9e;
  --sj-blue-fill:var(--sj-primary-fill);
  --sj-blue-hover:var(--sj-primary-fill-hover);
  --sj-on-accent:#ffffff;
  --sj-green:var(--dsh-claude-meter-valley,var(--dsw-alias-state-success-primary,#72c49c));
  --sj-amber:#f5be71;
  --sj-red:var(--dsh-claude-tone-red,var(--dsw-alias-state-error-primary,#f09b96));
  --sj-red-fill:#b2413e;
  --sj-hover:var(--dsh-claude-hover-bg,color-mix(in srgb,var(--sj-ink) 7%,var(--sj-bg)));
  --sj-blue-soft:color-mix(in srgb,var(--sj-blue) 16%,var(--sj-bg));
  --sj-green-soft:color-mix(in srgb,var(--sj-green) 16%,var(--sj-bg));
  --sj-amber-soft:color-mix(in srgb,var(--sj-amber) 14%,var(--sj-bg));
  --sj-red-soft:color-mix(in srgb,var(--sj-red) 16%,var(--sj-bg));
  --sj-wx:#57c48d;
  --sj-qq:#7cb2ff;
  --sj-faint-ink:var(--sj-faint);
  --sj-green-ink:var(--sj-green);
  --sj-amber-ink:var(--sj-amber);
  --sj-blue-ink:#7cc0ff;
  --sj-red-ink:#ffb3ae;
  --sj-wx-ink:var(--sj-wx);
  --sj-qq-ink:var(--sj-qq);
  color-scheme:dark;
}
:is(body[data-ds-dark-theme],[data-theme=dark],html[data-ds-dark-theme],html[data-theme=dark]) .sjr-page select { background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' stroke='%23b8bec8' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") }
:is(body[data-ds-dark-theme],[data-theme=dark],html[data-ds-dark-theme],html[data-theme=dark]) .sjr-page .sjr-health[data-state=connected] strong { background:rgba(34,197,94,0.16); color:#4ade80; border:1px solid rgba(34,197,94,0.30) }
:is(body[data-ds-dark-theme],[data-theme=dark],html[data-ds-dark-theme],html[data-theme=dark]) .sjr-page .sjr-health[data-state=connected] strong .sjr-dot { background:#22c55e; box-shadow:0 0 0 3px rgba(34,197,94,0.24) }
:is(body[data-ds-dark-theme],[data-theme=dark],html[data-ds-dark-theme],html[data-theme=dark]) .sjr-reminder-form input[type=datetime-local]{color-scheme:dark}
:is(body[data-ds-dark-theme],[data-theme=dark],html[data-ds-dark-theme],html[data-theme=dark])[data-dsh-ui-claude] .sjr-page,
:is(html[data-ds-dark-theme],html[data-theme=dark]) body[data-dsh-ui-claude] .sjr-page {
  --sj-blue:var(--dsh-claude-accent,#E28C6E);
  --sj-primary-fill:color-mix(in srgb,var(--sj-blue) 68%,#000);
  --sj-primary-fill-hover:color-mix(in srgb,var(--sj-primary-fill) 86%,#000);
  --sj-blue-fill:var(--sj-primary-fill);
  --sj-blue-hover:var(--sj-primary-fill-hover);
  --sj-blue-soft:color-mix(in srgb,var(--sj-blue) 16%,var(--sj-bg));
  --sj-blue-ink:#f5b097;
  --sj-link-hover:#ffc3ad;
  --sj-on-accent:#ffffff;
}
body[data-dsh-ui-claude][data-we-wallpaper]:is([data-ds-dark-theme],[data-theme=dark]) .sjr-page {
  --sj-bg:color-mix(in srgb,var(--dsh-claude-card,var(--dsh-claude-raised,#262624)) 88%,transparent);
}
.sjr-page *,.sjr-page *:before,.sjr-page *:after { box-sizing:border-box }
.sjr-page :is(h1,h2,h3,p) { margin:0 }
.sjr-page :is(button,input,select,textarea) { font:inherit; font-family:inherit; letter-spacing:normal }
.sjr-page button { appearance:none; -webkit-appearance:none; background-image:none; cursor:pointer; transition:background-color var(--dsh-claude-duration-feedback,.12s) var(--dsh-claude-ease,ease),color var(--dsh-claude-duration-feedback,.12s) var(--dsh-claude-ease,ease),border-color var(--dsh-claude-duration-feedback,.12s) var(--dsh-claude-ease,ease),box-shadow var(--dsh-claude-duration-feedback,.12s) var(--dsh-claude-ease,ease) }
.sjr-page button svg { flex:none }
.sjr-page :is(button,input,select,textarea,summary):focus-visible { outline:2px solid var(--sj-focus-ring); outline-offset:2px }
.sjr-sr-only { position:absolute; width:1px; height:1px; margin:-1px; padding:0; overflow:hidden; clip-path:inset(50%); white-space:nowrap; border:0 }
`;
