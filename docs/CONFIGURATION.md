# 配置及行为

## Koishi 宿主服务

开发测试在 SQLite 内存数据库和本机 Chrome 中运行。生产部署可用宿主已配置的 SQLite、MySQL 或 PostgreSQL 等 Koishi 数据库驱动。插件创建四张 Koishi 模型表：账号绑定、通知订阅、公告投递记录和每日签到状态；不会导入 AstrBot 数据。

Koishi 宿主需启用 Puppeteer 插件、它所需的 HTTP 服务和浏览器。插件通过 Koishi 共享 Puppeteer 服务创建及释放自己的页面，不会关闭浏览器。QQ OneBot/NapCat 连接、适配器监听地址、鉴权和反向 WebSocket 地址由宿主与 NapCat 配置；命令发送依赖 Koishi `Session`/`Bot` 消息接口。

## 插件字段

| 字段 | 默认 | 说明 |
|---|---:|---|
| `apiKey` | 空 | 协议终端 API Key；需设置后才能使用后端功能 |
| `backendUrl` | `https://end-api.shallow.ink` | 协议终端 API 地址 |
| `authFrontendUrl` | `https://end.shallow.ink` | 网页授权入口 |
| `authClientName` | `终末地机器人` | 授权申请显示名称 |
| `commandReply` | `收到，正在处理，请稍候。` | 命令开始执行时先发送的文字回复，在查询、同步和图片渲染前发送；设为空字符串或纯空白可关闭 |
| `operatorListBg` | `random` | 干员列表背景：`random`、`bg1.png`、`bg2.png` |
| `renderTimeout` | 60000 ms | 每张图片渲染总时限，包含排队和素材加载 |
| `renderConcurrency` | 6 | 同时渲染的页面数，可设为 1–6；内存有限时可调低 |
| `requestTimeout` | 25000 ms | 单次后端请求超时 |
| `loginTimeout` | 95000 ms | 登录交互总时限，非每一步独立时限 |
| `announcementPollInterval` | 10 分钟 | 公告补取/投递间隔 |
| `staminaPollInterval` | 20 分钟 | 理智满值边沿检查间隔 |
| `ticketPollInterval` | 20 分钟 | 聚落调度券满值边沿检查间隔 |
| `autoSignIn` | true | 开启所有绑定的每日自动签到 |
| `autoSignInTime` | `00:05` | 自动签到开始时间，使用下方 `timezone` |
| `timezone` | `Asia/Shanghai` | 定时任务、日期和图片时间显示时区 |
| `signInInterval` | 3000 ms | 批量签到账号之间的间隔 |
| `signInNotify` | 空数组 | 自动签到汇总目标。每项填写 `platform`、`botId`、`kind` (`private`/`channel`)、`targetId`；群目标可带 `guildId` |
| `cacheTtl` | 300000 ms | 远程图像缓存有效期 |
| `cacheCleanupInterval` | 60000 ms | 过期素材清理间隔 |
| `assetHosts` | 空数组 | 可附加的远程图片主机名；仍强制 HTTPS、公网 DNS 和重定向重新校验 |
| `enableTasks` | true | 是否启动公告、理智、调度券和签到定时任务；适合本地验收时关闭 |

每个插件实例的所有页面共享 6 个远程图片下载名额，单次 HTTPS 请求超时为 20 秒。渲染总时限包含排队、加载素材及截图，先到期的时限生效。

渲染素材缓存位于 Koishi `baseDir/data/endfield/assets`。不可达、过期或不受允许的远程素材会在图片中省略；完整指令仍返回可读文字。

## 持久化与投递

绑定唯一键为平台、用户、登录提供方、服务器和角色；每个用户在同一平台维护一个主绑定。通知目标还包括机器人、会话种类、会话 ID 和群 ID，避免投递到错误的机器人或会话。切换/删除主绑定后，理智与调度券提醒会重新观察状态；公告投递进度按订阅目标独立保存。

公告首次订阅从当下开始。新公告按发布时间顺序投递，获取发送成功回执后记录进度；失败项保留给下一轮重试。理智/调度券需先观察到未满，随后满值才通知；持续满值不会重复发送。签到使用本地日期对应的配置时区，每个绑定每天最多请求三次，失败尝试至少间隔五分钟；重启后会继续检查当天尚未成功的账号。
