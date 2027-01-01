<p align="center">
  <img src="assets/logo.png" width="96" height="96" alt="DSH Line Bot logo">
</p>

<h1 align="center">DSH Line Bot (<code>@shuangjin/dsh-weixin</code>)</h1>

<p align="center">
  <strong>中文</strong> | <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/powered__by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white" alt="Powered by DSH"></a>
  <a href="https://github.com/lxwxy62-design/dsh-line-bot/releases/tag/v1.1.6"><img src="https://img.shields.io/badge/version-v1.1.6-16A34A?style=flat-square" alt="Version v1.1.6"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-339933?style=flat-square" alt="Node >= 22.19">
  <img src="https://img.shields.io/badge/channels-WeChat_%26_QQ-1A8A52?style=flat-square" alt="WeChat & QQ">
</p>

面向 **DeepSeek Harness (DSH)** 的微信（iLink）与 QQ 私聊双通道插件及 Windows 原生安装器。在 DSH Web/Desktop 设置页内提供扫码绑定、工作区会话接管、定时提醒、免打扰桌面通知、投递回执核对与脱敏备份恢复能力。

## 界面预览

以下截图均由 `v1.1.6` 构建产物在无头浏览器中注入示例数据实拍生成：

| 微信通道与工作区（浅色） | QQ 通道与深色主题 |
| :---: | :---: |
| ![微信通道与工作区](assets/screenshots/01-accounts-light.png) | ![QQ 通道与深色主题](assets/screenshots/02-accounts-dark.png) |
| **定时提醒与多通道管理** | **主动通知与免打扰时段** |
| ![定时提醒面板](assets/screenshots/03-reminders.png) | ![主动通知与免打扰](assets/screenshots/04-notifications.png) |
| **状态自检与脱敏备份恢复** | **侧边栏会话通道徽标** |
| ![备份与恢复](assets/screenshots/05-diagnostics-backups.png) | ![侧边栏通道徽标](assets/screenshots/06-sidebar-marks.png) |

## 核心功能

- **微信与 QQ 双通道私聊**：微信支持 iLink 扫码登录、同主人重扫码去重并继承配置与通知路由；QQ 基于官方机器人 SDK 网关与私聊回执投递。
- **工作区与会话接管**：支持共享或独立默认工作区、自定义预设前置词、静默后台会话、长回复自动转 `.md` 附件摘要，以及侧边栏会话微信/QQ 通道徽标。
- **定时提醒（防错投绑定）**：支持单次 / 每日 / 每周提醒与秒级时间编辑，跨微信和 QQ 本人账号共享管理，通过 `bindingVersion` 不透明令牌防止换绑后隐式重绑。
- **主动通知与免打扰**：任务完成、失败或待审批事件推送至绑定手机端，支持全局静音、免打扰时段（如 23:00–07:00）、时长阈值与合并窗口；非显式确认操作默认不覆盖既有绑定。
- **可靠存储与回执核对**：使用 SQLite（`synchronous=EXTRA` + `DELETE` 日志模式）存储会话与回执，提供中断消息待核对队列（不盲目重发）与对账 Worker，支持跨进程文件租约锁。
- **脱敏备份与恢复**：备份导出时对敏感凭据做物理脱敏，支持恢复预览与排除绑定项，以及安装器端整树 SHA-256 校验与事务回滚。
- **多主题与无障碍**：适配 DSH 浅色/深色与 `dsh-ui-claude` 皮肤，遵循 `prefers-reduced-motion` 并校验关键文字对比度。

## 安装方式

### 1. 通过 DSH CLI 安装预构建包（推荐）

Release 附带的预构建包不包含第三方 `node_modules/`，由 `dsh plugin add` 依赖包管理器从 npm 安装所需依赖（`@tencent-connect/qqbot-connector`、`@tencent-connect/qqbot-nodejs`、`qrcode`）：

```bash
dsh plugin --profile web add https://github.com/lxwxy62-design/dsh-line-bot/releases/download/v1.1.6/shuangjin-dsh-weixin-1.1.6-dsh.tgz
```

> 使用 **DSH Desktop** 桌面端时，请把目标安装动作放在桌面端内的 **插件 → 添加插件** 页面完成，不要直接往 `profiles/web` 安装。

### 2. 从源码构建与运行测试

本仓为工程源码仓，可安装插件包目录为 `plugin/package/`（含 `dsh.bundle.patch`）。

```powershell
npm ci
npm ci --prefix plugin/package
python -B scripts/build.py
npm test
```

- `python -B scripts/build.py` 会在本地 `build/` 生成 `plugin.tgz` 与 Windows 原生安装器 `DSH-Line-Bot-1.1.6-Setup.exe`，并自动执行深路径（约 340 字符）首次安装、升级与回滚校验。
- 安装器默认数据目录为 `%LOCALAPPDATA%\DSH-Line-Bot`；传入自定义 `DSH_HOME` 时自动按配置路径哈希隔离备份、离线包、事务日志与安装锁（执行 `--recover`、`--rollback` 或 `--uninstall` 时沿用相同 `DSH_HOME`）。
- 仅在需要输出到指定发布目录时手动传入：`python scripts/build.py --release "<output-dir>"`。

## 兼容性说明

| DSH 版本 | 状态 |
| --- | --- |
| `0.2.2-rc.1` | 声明兼容（沿用历史兼容基线） |
| `0.3.0-rc.4` | 声明兼容并已完成离线/隔离验证 |
| `0.4.0-rc.1` | 已在 `package.json` 声明兼容（`>=0.2.2-rc.1 <0.3.0 \|\| >=0.3.0-rc.1 <0.4.0 \|\| >=0.4.0-rc.1`），隔离宿主实机冒烟待复验 |

运行环境要求：**Node.js >= 22.19**。

## 目录结构

服务端共 32 个模块（31 个 JS 模块 + 1 个 Python 对账工作进程），客户端共 16 个模块，测试套件共 24 份文件（215 项离线测试）。

- `src/server/`：共享工具与文件租约、SQLite 存储迁移、Harness 协议/RPC 适配、微信/QQ 通道运行时、定时提醒、通知策略、备份与业务 IPC。
- `src/client/`：React 设置面板源码（样式拆分为 `styles-{tokens,primitives,views,sidebar,responsive}.js`）与侧边栏通道徽标注入。
- `src/shared/`：内置预设与投递原因共享定义。
- `plugin/package/`：DSH 插件包清单（`package.json`、`cordis.patch.yml`、`locale/`、`lib/` 预构建产物、`LICENSE`、`THIRD_PARTY_NOTICES.md`）。
- `installer/`：.NET Framework 4.8 Windows 安装器（长路径 `\\?\`、整树哈希校验、深浅色界面与事务回滚）。
- `scripts/`：`build-bundles.mjs`、`build.py`、`check-undef.mjs`、`run-tests.mjs`。
- `tests/`：安装恢复、并发压测、安全性与绑定校验、前端视觉/WCAG 及架构约束测试。

## 开源许可与第三方说明

- 本仓库按 [MIT License](LICENSE) 开源（原作者版权声明保留于 `LICENSE`）。
- 详细来源与依赖说明见 [plugin/package/THIRD_PARTY_NOTICES.md](plugin/package/THIRD_PARTY_NOTICES.md)：
  - DSH 宿主兼容层和审批/提问适配器源自 `@shuangjin/dsh-weixin` 1.0.1 / `@xmanrui/dsh-im`（MIT）。
  - 微信与 QQ 通道标识 SVG 路径来自 [Simple Icons](https://simpleicons.org/)（CC0 1.0）；相关名称与商标归各自权利人所有。
  - GitHub Release 分发的预构建包 **不捆绑** 第三方 `node_modules/`；`@tencent-connect/qqbot-connector`（包声明为 `UNLICENSED`）、`@tencent-connect/qqbot-nodejs` 与 `qrcode` 均由用户端包管理器在安装时直接从 npm 获取。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。
