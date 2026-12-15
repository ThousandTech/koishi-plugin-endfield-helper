<div align="center">

# 🌌 Koishi 终末地协议终端助手

### 将终末地协议终端能力带入 Koishi 的原生 TypeScript 插件

[![Koishi](https://img.shields.io/badge/Koishi-4.18.11-2d8cf0?style=for-the-badge)](https://koishi.chat/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![License](https://img.shields.io/badge/License-AGPL--3.0--only-blue?style=for-the-badge)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-native-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

**账号绑定 · 游戏数据查询 · 干员面板 · 抽卡分析 · 公告订阅 · 自动签到**

以 Koishi 服务、数据库和 Puppeteer 为基础，提供中文指令与图片渲染。

</div>

---

## 📑 目录

- [✨ 功能特色](#-功能特色)
- [📸 功能预览](#-功能预览)
- [🧰 环境要求](#-环境要求)
- [🚀 安装与启用](#-安装与启用)
- [⚙️ 配置](#-配置)
- [🎮 常用指令](#-常用指令)
- [🖼️ 图片渲染与自动任务](#-图片渲染与自动任务)
- [🛠️ 开发与测试](#-开发与测试)
- [📁 项目结构](#-项目结构)
- [🔐 隐私与安全](#-隐私与安全)
- [📜 来源与许可](#-来源与许可)

---

## ✨ 功能特色

- **账号绑定**：网页授权、森空岛扫码绑定；查看、切换和删除绑定。另提供手机绑定入口及国际服登录流程。
- **状态与档案**：理智、名片、干员列表与详情面板、成就、危机合约、帝江号及地区建设。
- **抽卡工具**：抽卡记录、抽卡分析、同步状态和卡池信息。
- **公告与日历**：公告分页、详情与最新公告，支持会话订阅；提供活动日历。
- **提醒与签到**：公告、理智满值、调度券满值提醒，以及定时自动签到。
- **图片输出**：沿用迁移的 HTML/CSS、字体和图片资源，由 Koishi Puppeteer 服务渲染；不支持图片时仍会返回可读文本。
- **原生 Koishi 集成**：使用 Koishi 命令、数据库与生命周期服务；不依赖 AstrBot 或 Python 运行环境，也不负责启动或管理 Koishi、OneBot/NapCat 等宿主服务。

> 功能可用性取决于协议后端支持、账号绑定状态及宿主配置。

## 📸 功能预览

以下是用 Koishi Puppeteer 渲染的 14 种指令回复。点击预览图可查看完整截图，图下方是对应的指令。

| 理智与日常活跃度 | 地区建设与调度券 |
|:---:|:---:|
| [![理智与回满时间](docs/images/stamina.jpg)](docs/images/stamina.jpg) | [![地区建设进度](docs/images/area.jpg)](docs/images/area.jpg) |
| `理智` | `地区建设` |

| 帮助菜单 | 账号与主绑定 | 档案与探索进度 |
|:---:|:---:|:---:|
| [![帮助菜单](docs/images/help-thumb.jpg)](docs/images/help.jpg) | [![账号与主绑定](docs/images/bindings-thumb.jpg)](docs/images/bindings.jpg) | [![档案与探索进度](docs/images/card-thumb.jpg)](docs/images/card.jpg) |
| `zmd` | `绑定列表` | `名片` |

| 持有干员与潜能 | 干员属性与装备 | 成就徽章 |
|:---:|:---:|:---:|
| [![持有干员与潜能](docs/images/operators-thumb.jpg)](docs/images/operators.jpg) | [![干员属性与装备](docs/images/panel-thumb.jpg)](docs/images/panel.jpg) | [![成就徽章](docs/images/achievements-thumb.jpg)](docs/images/achievements.jpg) |
| `干员列表` | `莱万汀面板` | `成就列表` |

| 最近寻访记录 | 分卡池统计 | 舱室与入驻干员 |
|:---:|:---:|:---:|
| [![最近寻访记录](docs/images/records-thumb.jpg)](docs/images/records.jpg) | [![分卡池统计](docs/images/analysis-thumb.jpg)](docs/images/analysis.jpg) | [![舱室与入驻干员](docs/images/spaceship-thumb.jpg)](docs/images/spaceship.jpg) |
| `抽卡记录 1` | `抽卡分析` | `帝江号建设` |

| 版本活动时间轴 | 公告列表 | 最新公告正文 |
|:---:|:---:|:---:|
| [![版本活动时间轴](docs/images/calendar-thumb.jpg)](docs/images/calendar.jpg) | [![公告列表](docs/images/announcements-thumb.jpg)](docs/images/announcements.jpg) | [![最新公告正文](docs/images/article-thumb.jpg)](docs/images/article.jpg) |
| `日历` | `公告` | `公告最新` |

## 🧰 环境要求

| 组件 | 要求 |
|---|---|
| Node.js | 22 或更新版本 |
| Koishi | 4.18.11 |
| Koishi Puppeteer 插件 | 3.9.0，并提供 `puppeteer` 服务 |
| Koishi 服务 | `database`、HTTP 服务；Puppeteer 使用可启动的 Chrome/Chromium |
| 协议终端 | 有效 API Key；具体接口由协议终端服务提供 |

生产环境需在 Koishi 中启用数据库驱动、HTTP 和 Puppeteer，并确保浏览器可执行文件可用。若无法自动发现 Chrome/Chromium，请在 Puppeteer 服务配置中指定浏览器路径。数据库和聊天平台适配器（例如 OneBot 11/NapCat）由 Koishi 宿主管理。

## 🚀 安装与启用

### 通过 Koishi 插件管理器安装

在 Koishi 插件管理器中安装发布的 `koishi-plugin-endfield-helper`，启用插件 `endfield-helper`，并按下方说明配置 `apiKey`。同时确认宿主已安装并启用兼容版本的 `koishi-plugin-puppeteer`、HTTP 服务和数据库服务。

### 从源码构建

```powershell
git clone https://github.com/ThousandTech/koishi-plugin-endfield-helper.git
cd koishi-plugin-endfield-helper
npm ci
npm run check
npm pack
```

然后在 Koishi 插件管理器中安装生成的 `.tgz` 包，或按 Koishi 的本地插件方式加载项目。启用后在插件配置中填写 API Key 并保存。

> 首次安装此 Koishi 版本后，用户需要重新进行网页授权或扫码绑定。本插件不会导入 AstrBot 的绑定数据。

## ⚙️ 配置

在 Koishi 插件配置页面中设置。`apiKey` 是使用协议后端的必填项；其余字段可按需调整。

| 配置项 | 默认值 | 说明 |
|---|---:|---|
| `apiKey` | 空 | 协议终端 API Key。 |
| `backendUrl` | `https://end-api.shallow.ink` | 协议终端 API 地址。 |
| `authFrontendUrl` | `https://end.shallow.ink` | 网页授权入口。 |
| `authClientName` | `终末地机器人` | 授权申请中显示的客户端名称。 |
| `commandReply` | `收到，正在处理，请稍候。` | 命令处理前发送的提示；设为空白可关闭。 |
| `operatorListBg` | `random` | 干员列表背景，可选 `random`、`bg1.png`、`bg2.png`。 |
| `renderTimeout` | 60000 ms | 单张图片总时限，包含排队、素材加载与截图。 |
| `renderConcurrency` | 6 | 同时渲染的页面数，可设为 1–6。 |
| `requestTimeout` | 25000 ms | 单次后端请求超时。 |
| `loginTimeout` | 95000 ms | 登录交互总时限。 |
| `autoSignIn` | `true` | 是否启用每日自动签到。 |
| `autoSignInTime` | `00:05` | 自动签到时间，使用 `timezone`。 |
| `timezone` | `Asia/Shanghai` | 定时任务、日期及图片时间显示时区。 |
| `enableTasks` | `true` | 是否启用公告、理智、调度券和签到定时任务。 |

公告、理智及调度券轮询间隔、签到通知目标、缓存与素材主机等高级字段见[配置及行为](docs/CONFIGURATION.md)。

## 🎮 常用指令

插件注册 `endfield` 根命令，也提供中文别名。发送 `zmd` 或 `endfield help` 查看图片帮助及完整指令。实际可用前缀由 Koishi 宿主决定。

| 指令示例 | 功能 |
|---|---|
| `授权登录`、`扫码绑定` | 网页授权或扫码绑定账号 |
| `绑定列表`、`切换绑定 1`、`删除绑定 1` | 管理当前平台的绑定 |
| `理智`、`名片` | 查询理智或角色档案 |
| `签到` | 手动触发绑定账号签到（遵守次数与间隔限制） |
| `干员列表`、`干员面板 莱万汀`、`同步面板` | 查询干员或同步面板数据 |
| `危机合约`、`成就列表` | 查询合约成绩或成就 |
| `抽卡记录 1`、`抽卡分析`、`卡池信息` | 抽卡记录、分析及卡池信息 |
| `帝江号建设`、`地区建设`、`日历` | 查询建设进度和活动日历 |
| `公告`、`公告列表 2`、`公告最新` | 浏览公告、翻页或查看最新公告 |
| `订阅公告`、`订阅理智`、`订阅调度券` | 订阅当前会话提醒 |

取消订阅可使用对应的 `取消订阅公告`、`取消订阅理智` 或 `取消订阅调度券`。角色也可通过 `<角色名>面板` 快捷查询（例如 `莱万汀面板`）。公告详情序号对应当前用户、机器人和会话最近查看的列表页；重启插件后需重新查看公告列表。

全部子命令、参数、别名与公告序号行为见[命令与接口对照](docs/API-MAP.md)。

## 🖼️ 图片渲染与自动任务

图片由 Koishi 的 Puppeteer 服务渲染。每个插件实例最多同时下载 6 张远程图片，单次素材请求超时为 20 秒。请确保宿主启用了 HTTP 服务、Puppeteer 服务及其可用的 Chrome/Chromium。素材缓存保存在 Koishi `baseDir/data/endfield/assets`。远程素材会经过 HTTPS、主机和公网 DNS 等校验；不可用素材可能从图片中省略，文字查询结果仍可用。

启用 `enableTasks` 后，插件可按配置轮询公告并发送订阅提醒、检查理智和调度券满值边沿，以及执行每日自动签到。提醒按订阅会话隔离；理智和调度券需先观察到未满、随后达到满值才会提醒，避免持续满值时重复通知。签到遵守每日请求上限和重试间隔。配置细节见[配置及行为](docs/CONFIGURATION.md)。

## 🛠️ 开发与测试

```powershell
npm ci
npm run typecheck
npm run build
npm test
npm run test:render
npm run check
```

本地模拟命令示例：

```powershell
npm run cli -- --mock --command "理智"
```

真实账号测试可能会向协议后端发送请求；面板同步会触发后端写操作。测试模式、凭证设置、验收边界和已知限制请先阅读[测试与验收](docs/TESTING.md)及[验收清单](docs/ACCEPTANCE.md)。请勿将真实凭证写入命令历史或提交到仓库。

## 📁 项目结构

```text
src/          Koishi 插件入口、命令、API 客户端、渲染、登录及定时任务
resources/    图片模板、HTML/CSS、字体和静态素材
docs/         命令、配置、迁移与测试说明
scripts/      CLI、渲染测试及开发辅助脚本
test/         自动化测试
NOTICE.md     来源与第三方资源说明
LICENSE       AGPL-3.0-only 许可文本
```

## 🔐 隐私与安全

- 登录密码和验证码用于当前私聊登录流程，不写入插件数据库或插件日志。
- 国际服登录密码消息仍可能保留在聊天平台的历史记录中；按提示在平台撤回敏感消息。
- API Key 应仅保存在 Koishi 插件配置中，不要写入公开仓库、截图或日志。
- 账号绑定信息保存在 Koishi 数据库中；请按部署环境的备份与访问控制策略保护数据库。

## 📜 来源与许可

本项目是 [`astrbot_plugin_endfield`](https://github.com/Entropy-Increase-Team/astrbot_plugin_endfield) 的 Koishi 原生 TypeScript 迁移，迁移过程中复用了对应功能的业务规则及部分 HTML/CSS、字体和图片资源。对照提交：`41482b7468dad6fa185e770d8d19cc56a4007a24`。运行时不依赖 AstrBot 或 Python。

本项目以 **AGPL-3.0-only** 发布，详见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。原作者及贡献者的著作权保留；游戏名称、图像和字体等第三方素材仍归各自权利人所有。网络提供本插件服务或分发修改版时，请履行 AGPL 第 13 条等对应源码提供义务。

---

<div align="center">

**如果这个插件对你有帮助，欢迎给项目点 ⭐！**

</div>
