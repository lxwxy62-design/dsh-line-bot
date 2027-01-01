<p align="center">
  <img src="assets/logo.png" width="96" height="96" alt="DSH Line Bot logo">
</p>

<h1 align="center">DSH Line Bot (<code>@shuangjin/dsh-weixin</code>)</h1>

<p align="center">
  <a href="README.md">中文</a> | <strong>English</strong>
</p>

<p align="center">
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/powered__by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white" alt="Powered by DSH"></a>
  <a href="https://github.com/lxwxy62-design/dsh-line-bot/releases/tag/v1.1.6"><img src="https://img.shields.io/badge/version-v1.1.6-16A34A?style=flat-square" alt="Version v1.1.6"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-339933?style=flat-square" alt="Node >= 22.19">
  <img src="https://img.shields.io/badge/channels-WeChat_%26_QQ-1A8A52?style=flat-square" alt="WeChat & QQ">
</p>

WeChat (iLink) and QQ private-chat channel plugin for **DeepSeek Harness (DSH)** with a native Web/Desktop settings UI, scheduled reminders, quiet-hours desktop notifications, SQLite delivery-receipt storage, redacted backup/restore, and a Windows transactional installer.

## Screenshots

Captured in headless Chromium directly from the compiled `v1.1.6` client bundle using neutral sample data:

| WeChat Channel & Workspace (Light) | QQ Channel (Dark Theme) |
| :---: | :---: |
| ![WeChat channel and workspace](assets/screenshots/01-accounts-light.png) | ![QQ channel dark theme](assets/screenshots/02-accounts-dark.png) |
| **Scheduled Reminders** | **Proactive Notifications & Quiet Hours** |
| ![Scheduled reminders view](assets/screenshots/03-reminders.png) | ![Notifications and quiet hours](assets/screenshots/04-notifications.png) |
| **Diagnostics & Redacted Backups** | **Sidebar Session Channel Marks** |
| ![Backup and restore](assets/screenshots/05-diagnostics-backups.png) | ![Sidebar channel marks](assets/screenshots/06-sidebar-marks.png) |

## Features

- **WeChat & QQ private-chat bridges**: WeChat iLink QR-code login with same-owner re-scan deduplication (preserving settings and notification routes), plus QQ Bot SDK gateway and private-chat delivery receipts.
- **Workspaces & session routing**: Shared or per-channel default workspaces, custom prompt prefixes, silent background sessions, long-reply `.md` attachment summaries, and sidebar session channel badges.
- **Scheduled reminders with binding guards**: One-time, daily, and weekly schedules with second-level editing, shared across the local owner's WeChat and QQ accounts, protected by opaque `bindingVersion` tokens against implicit rebinding.
- **Proactive notifications & quiet hours**: Forward task completion, failure, and approval prompts to the bound phone channel with global mute, quiet-hours windows, minimum duration thresholds, and merge windows; non-confirmation preference saves never overwrite an existing binding.
- **Reliable SQLite storage & receipt reconciliation**: Uses `synchronous=EXTRA` with `DELETE` journal mode, an interrupted-delivery review queue (no blind resend), cross-process file leases, and an optional reconciliation worker.
- **Redacted backups & restore**: Physical credential redaction during backup export, restore preview with optional binding exclusions, plus full plugin-tree SHA-256 verification and transactional rollback in the Windows installer.
- **Multi-theme & accessible UI**: Adapts to DSH light/dark and `dsh-ui-claude` themes, respects `prefers-reduced-motion`, and maintains WCAG AA text contrast.

## Installation

### 1. Install the prebuilt release tarball via DSH CLI (Recommended)

The GitHub Release tarball intentionally omits bundled third-party `node_modules/`. Your package manager fetches `@tencent-connect/qqbot-connector`, `@tencent-connect/qqbot-nodejs`, and `qrcode` directly from npm:

```bash
dsh plugin --profile web add https://github.com/lxwxy62-design/dsh-line-bot/releases/download/v1.1.6/shuangjin-dsh-weixin-1.1.6-dsh.tgz
```

> On **DSH Desktop**, install via the in-app **Plugins → Add plugin** screen rather than targeting `profiles/web`.

### 2. Build from source & run tests

This repository holds the engineering source tree; the installable DSH bundle lives in `plugin/package/` (with `dsh.bundle.patch`).

```powershell
npm ci
npm ci --prefix plugin/package
python -B scripts/build.py
npm test
```

- `python -B scripts/build.py` builds `build/plugin.tgz` and the Windows native installer `build/DSH-Line-Bot-1.1.6-Setup.exe`, then runs deep-path (~340 chars) install, upgrade, and rollback verification.
- By default, the installer stores state under `%LOCALAPPDATA%\DSH-Line-Bot`; custom `DSH_HOME` paths are isolated under `profiles/<path-hash>` (reuse the same `DSH_HOME` for `--recover`, `--rollback`, or `--uninstall`).
- To promote artifacts to a target release folder, pass the path explicitly: `python scripts/build.py --release "<output-dir>"`.

## Compatibility

| DSH Version | Status |
| --- | --- |
| `0.2.2-rc.1` | Declared compatible (legacy baseline) |
| `0.3.0-rc.4` | Declared compatible and verified in offline/isolated checks |
| `0.4.0-rc.1` | Declared compatible in `package.json` (`>=0.2.2-rc.1 <0.3.0 \|\| >=0.3.0-rc.1 <0.4.0 \|\| >=0.4.0-rc.1`); live isolated host smoke test pending |

Requires **Node.js >= 22.19**.

## Repository Layout

32 server modules (31 JS + 1 Python worker), 16 client modules, and 24 test files (215 offline tests).

- `src/server/`: Shared utilities and file leases, SQLite storage/migrations, Harness protocol/RPC adapters, WeChat & QQ runtimes, reminder scheduler, notification policy, backup manager, and IPC.
- `src/client/`: React settings UI (`styles-{tokens,primitives,views,sidebar,responsive}.js`) and sidebar channel marks.
- `src/shared/`: Shared presets and delivery reason codes.
- `plugin/package/`: DSH bundle manifest (`package.json`, `cordis.patch.yml`, `locale/`, prebuilt `lib/`, `LICENSE`, `THIRD_PARTY_NOTICES.md`).
- `installer/`: .NET Framework 4.8 Windows installer (long-path `\\?\`, full-tree SHA-256 checks, theme-aware UI, transactional rollback).
- `scripts/`: `build-bundles.mjs`, `build.py`, `check-undef.mjs`, `run-tests.mjs`.
- `tests/`: Installer recovery, concurrency stress, binding/security hardening, UI/WCAG checks, and architecture constraints.

## License & Third-Party Notices

- Released under the [MIT License](LICENSE) (original copyright notice preserved).
- See [plugin/package/THIRD_PARTY_NOTICES.md](plugin/package/THIRD_PARTY_NOTICES.md):
  - DSH host compatibility and approval/question adapters originate from `@shuangjin/dsh-weixin` 1.0.1 / `@xmanrui/dsh-im` (MIT).
  - WeChat and QQ SVG channel marks come from [Simple Icons](https://simpleicons.org/) (CC0 1.0); trademarks belong to their respective owners.
  - The GitHub Release tarball **does not bundle** third-party `node_modules/`; `@tencent-connect/qqbot-connector` (marked `UNLICENSED` upstream), `@tencent-connect/qqbot-nodejs`, and `qrcode` are installed from npm by the user's package manager.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).
