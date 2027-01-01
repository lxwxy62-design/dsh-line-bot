# Changelog

All notable changes to **DSH Line Bot (`@shuangjin/dsh-weixin`)** are documented here.

## [1.1.6] - 2027-01-01

### Security & Binding Integrity
- Added opaque `bindingVersion` tokens across `reminder-scheduler.mjs`, `channel-tools.mjs`, and `reminders-view.js` to block implicit rebinding when an account owner or workspace changes.
- Denied implicit notification rebinding by default in `notification-policy.mjs` (only explicit `confirmBinding: true` updates the bound identity; UI preference saves pass `confirmBinding: false`).
- Added enqueue-time identity snapshots, a 128-item pending queue cap, and a 15s send timeout (recording `UNKNOWN` instead of resending) in `v335-desktop-notify.mjs`.
- Wired `excludeBindings` end-to-end through `session-storage.mjs`, `backup-manager.mjs`, and `channel-manager.mjs`.
- Preserved existing binding guards and rejected `channels: null` or non-array payloads in reminder creation/update tools.

### Reliability & Compatibility
- Merged delivery receipts (`SENT`, `UNKNOWN`, `IN_FLIGHT`) across crashes and same-owner re-scans.
- Fixed QQ replacement socket observation/cleanup (`4914`/`4915`), decoupled IPC polling from reminder ticks, tracked/cleaned up reconciliation worker processes, filtered string `"2"` self messages in WeChat, and synced `DeepSeekHarness/1.1.6` user-agent.
- Declared DSH `0.4.0-rc.1` compatibility in `plugin/package/package.json` (`>=0.2.2-rc.1 <0.3.0 || >=0.3.0-rc.1 <0.4.0 || >=0.4.0-rc.1`; isolated live host smoke test pending).

### UI, Accessibility & Installer
- Split client CSS into `styles-{tokens,primitives,views,sidebar,responsive}.js` with WCAG AA contrast across light/dark and `dsh-ui-claude` themes, `prefers-reduced-motion` gating, custom chevron icons, 320px responsive grids, and second-level reminder editing (`step: 1`).
- Added permanent Diagnostics `"核对"` tab, dynamic `aria-label` counts, `ConfirmBar` stack-top/IME Escape handling, and immediate detached-node pruning in `sidebar-marks.js`.
- Hardened `installer/Launcher.cs` with per-`DSH_HOME` profile isolation, backup `profile` ownership checks, full plugin-tree SHA-256 verification, durable `.dsh/packages` tarball restore on failed same-version reinstall and explicit `--rollback`, and three-stage uninstall recovery.
- Made `scripts/build.py` deterministic and isolated `scripts/run-tests.mjs` per run (`24` test files, `215/215` passing offline).

### Public Release Packaging
- Added bilingual `README.md` / `README.en.md`, `LICENSE`, `assets/icon-180.png`, `assets/logo.png`, 6 headless-rendered UI screenshots (`assets/screenshots/`), and `screenshots.json`.
- Distributed prebuilt GitHub Release tarball without bundled third-party `node_modules/`.

## [1.1.5] - 2026-12-28
- Hardened WeChat and QQ private-chat authorization, message delivery, session handling, and backup recovery (24 reliability fixes).

## [1.1.4] - 2026-12-25
- Deduplicated same-owner WeChat re-scans atomically while preserving account configuration, notification routes, and cleanup of stale credentials.
