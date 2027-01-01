/**
 * Sidebar settings wrapper & resilient session channel-mark CSS
 * Avoids fragile direct-child (> span:first-child) selectors for DSH 0.3.x / 0.4.0-rc.1 slot wrappers.
 */
export const SIDEBAR_SETTINGS_CSS = `
.sjr-settings{min-width:0}
.sjr-settings .sjr-page{max-width:none;padding:0}
`;

function svgMaskUrl(pathData) {
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${pathData}"/></svg>`)}")`;
}

export function buildSidebarMarksCss({ weixinPath, qqPath, wxColor, qqColor }) {
  return `
.sjr-session-marks{display:inline-flex;align-items:center;justify-content:center;gap:2px;flex:none;vertical-align:middle;white-space:nowrap}
.sjr-session-mark{display:inline-flex;align-items:center;justify-content:center;width:19px;height:19px;flex:none;overflow:visible;opacity:.88;transition:opacity .12s ease}
.sjr-session-mark svg{display:block;width:18px;height:18px;flex:none;overflow:visible}
.sjr-session-mark[data-channel=qq] svg{width:15px;height:15px}
.sjr-session-mark,[role=treeitem][data-sjr-channel-mark-fallback]{--sj-wx:${wxColor};--sj-qq:${qqColor}}
:is(body[data-ds-dark-theme],[data-theme=dark]) :is(.sjr-session-mark,[role=treeitem][data-sjr-channel-mark-fallback]){--sj-wx:#57c48d;--sj-qq:#7cb2ff}
@media(prefers-color-scheme:dark){body:not([data-dsh-ui-claude]) :is(.sjr-session-mark,[role=treeitem][data-sjr-channel-mark-fallback]){--sj-wx:#57c48d;--sj-qq:#7cb2ff}}
[role=treeitem]:is(:hover,[aria-selected=true]) .sjr-session-mark{opacity:1}
.sjr-session-mark[data-channel=weixin]{color:var(--sj-wx)}
.sjr-session-mark[data-channel=qq]{color:var(--sj-qq)}
.sjr-session-mark svg path[data-weixin-body]{fill:var(--sj-wx)}
.sjr-session-mark svg path[data-qq-body]{fill:var(--sj-qq)}
[role=treeitem]:has(.sjr-session-marks--leading) .sjr-session-marks--rest,
[role=treeitem]:has(.sjr-session-marks--leading) .sjr-session-marks--action{display:none!important}
@media(hover:none){.sjr-session-marks--action{display:none}}
[role=treeitem][data-sjr-channel-mark-fallback] [data-sjr-mark-target]{width:max-content;min-width:19px;height:20px;flex:none;display:inline-flex;align-items:center;gap:2px;overflow:visible}
[role=treeitem][data-sjr-channel-mark-fallback] [data-sjr-mark-target]::before,
[role=treeitem][data-sjr-channel-mark-fallback] [data-sjr-mark-target]::after{flex:none;width:17px;height:17px;display:block;mask-repeat:no-repeat;mask-position:center;mask-size:contain}
[role=treeitem][data-sjr-channel-mark-fallback~="weixin"] [data-sjr-mark-target]::before{content:"";background:var(--sj-wx);opacity:.88;mask-image:${svgMaskUrl(weixinPath)}}
[role=treeitem][data-sjr-channel-mark-fallback~="qq"] [data-sjr-mark-target]::after{content:"";width:15px;height:15px;background:var(--sj-qq);opacity:.88;mask-image:${svgMaskUrl(qqPath)}}
[role=treeitem][data-sjr-channel-mark-fallback]:is(:hover,[aria-selected=true]) [data-sjr-mark-target]::before,
[role=treeitem][data-sjr-channel-mark-fallback]:is(:hover,[aria-selected=true]) [data-sjr-mark-target]::after{opacity:1}
`;
}
