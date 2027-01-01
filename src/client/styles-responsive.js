/**
 * Container-query responsive rules & coarse-pointer touch sizing
 */
export const RESPONSIVE_CSS = `
@container sjr-workbench (max-width:500px) {
  .sjr-header { align-items:flex-start; flex-wrap:wrap; gap:8px; padding-bottom:10px }
  .sjr-brand p { max-width:100%; font-size:12px }
  .sjr-empty { padding:24px 20px }
  .sjr-empty.sjr-reconnect-card { padding:32px 20px }
  .sjr-utility { font-size:12px; padding-inline:6px }
  .sjr-utility svg { display:none }
  .sjr-nav { flex-wrap:wrap; gap:10px 12px }
  .sjr-nav-button { gap:6px; font-size:13px }
  .sjr-main { padding-top:12px }
  .sjr-settings-group,.sjr-route { padding-inline:12px }
  .sjr-settings-panel:not(:has(>.sjr-route)) { padding:12px }
  .sjr-field-grid,.sjr-field-grid[data-cols="3"] { grid-template-columns:minmax(0,1fr) }
  .sjr-settings-group .sjr-row:has(input[data-sjr-field="alias"]) { display:grid; grid-template-columns:minmax(0,1fr) }
  .sjr-row>.sjr-row-control { flex:1 1 100% }
  .sjr-row-control input[data-sjr-field="alias"] { width:100% }
  .sjr-row>select { width:100% }
  .sjr-details-title { flex-wrap:wrap }
  .sjr-tabs { max-width:100% }
  .sjr-tab { padding-inline:10px }
  .sjr-check-row,.sjr-health-summary,.sjr-activity-filters { flex-wrap:wrap }
  .sjr-check-facts { overflow-wrap:anywhere }
  .sjr-card-head { gap:8px; padding:12px }
  .sjr-card-body { padding:0 12px 12px }
  .sjr-health small { display:none }
  .sjr-avatar { width:32px; height:32px }
  .sjr-avatar svg { width:19px; height:19px }
  .sjr-workspace-row { padding:8px; gap:8px }
  .sjr-workspace-icon { display:none }
  .sjr-checks { grid-template-columns:1fr }
  .sjr-scan { flex-direction:column; align-items:center; gap:16px; padding:20px 16px }
  .sjr-qr-frame { flex-basis:auto }
  .sjr-scan-copy { flex-basis:auto; width:100%; text-align:center }
  .sjr-countdown { margin:16px auto }
  .sjr-countdown-top,.sjr-scan .sjr-actions { justify-content:center }
  .sjr-row { flex-wrap:wrap; row-gap:10px }
  .sjr-row-control { flex:1 1 100%; justify-content:flex-start }
  .sjr-row-control>.sjr-select { flex:1 1 auto; width:auto; max-width:none }
  .sjr-row-control>.sjr-input { flex:1 1 auto }
  .sjr-backup-select { flex-wrap:wrap }
  .sjr-backup-select label { flex-basis:100% }
}
@container sjr-workbench (max-width:460px) {
  .sjr-reminder-grid { grid-template-columns:minmax(0,1fr) }
  .sjr-reminder-item { flex-wrap:wrap; row-gap:8px }
  .sjr-reminder-copy { flex:1 1 100% }
  .sjr-reminder-item>:is(.sjr-button,.sjr-reminder-actions) { margin-left:auto }
  .sjr-activity-filters { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px; max-width:100% }
  .sjr-activity-filters button { min-width:0; text-align:center; padding-inline:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
}
@container sjr-workbench (max-width:380px) {
  .sjr-tabs[data-sjr-tabs="bot-settings"] { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); width:100% }
  .sjr-tab { min-width:0; padding-inline:6px }
  .sjr-card-footer .sjr-actions { flex-wrap:wrap }
  .sjr-notify-times { flex-wrap:wrap }
  .sjr-page .sjr-empty-connect { padding:20px 16px }
  .sjr-empty-connect h3 { font-size:17px; overflow-wrap:anywhere }
  .sjr-channel-tabs { max-width:100% }
  .sjr-channel-tabs .sjr-nav-button { min-width:0; padding-inline:7px }
}
@container sjr-workbench (max-width:360px) {
  .sjr-reminder-presets { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px }
  .sjr-reminders .sjr-activity-filters { grid-template-columns:repeat(2,minmax(0,1fr)) }
}
@container sjr-workbench (max-width:340px) {
  .sjr-nav { flex-wrap:wrap; gap:8px }
  .sjr-channel-tabs { grid-auto-columns:auto }
  .sjr-channel-tabs .sjr-nav-button { gap:4px; padding-inline:6px }
  .sjr-add-account-inline { padding-inline:7px }
  .sjr-nav-tools { gap:5px; margin-left:auto; padding:5px 5px 0 0 }
  .sjr-nav-button svg { width:15px; height:15px }
  .sjr-card-head { display:grid; grid-template-columns:32px minmax(0,1fr) 26px; column-gap:8px; row-gap:3px }
  .sjr-avatar { grid-column:1; grid-row:1 / 3; align-self:start }
  .sjr-identity { grid-column:2; grid-row:1; min-width:0 }
  .sjr-health { grid-column:2; grid-row:2; justify-items:start; font-size:12px }
  .sjr-expand { grid-column:3; grid-row:1; align-self:start }
  .sjr-card-footer { gap:8px }
  .sjr-card-footer .sjr-actions { gap:10px }
  .sjr-settings-panel .sjr-notify-times { display:grid; grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr); width:100% }
  .sjr-settings-panel .sjr-notify-times input[type=time] { width:100%; min-width:0 }
  .sjr-reminder-composer { padding:12px }
}
@media(pointer:coarse) {
  .sjr-page :is(.sjr-button,.sjr-utility,.sjr-expand) { min-height:40px }
  .sjr-page .sjr-empty-connect .sjr-button { height:38px; min-height:38px }
  .sjr-page :is(input,select,textarea) { font-size:16px }
}
`;
