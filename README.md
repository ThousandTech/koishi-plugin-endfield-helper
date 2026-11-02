# Koishi 终末地协议终端

原 AstrBot 终末地协议终端的 Koishi 原生 TypeScript 插件。保留已接入的绑定、查询、干员面板、抽卡、建设、公告和提醒功能，以及中文命令和原版 HTML/CSS 视觉资源。插件不包含 MaaEnd、模拟抽卡、AstrBot 运行环境或原账号数据导入。

## 环境

- Node.js 22 或更新的 LTS 版本。
- Koishi 4.18.11；宿主安装 `koishi-plugin-puppeteer` 3.9.0，并提供 Puppeteer 服务和可启动的 Chrome/Chromium。
- Koishi `database` 服务。SQLite 可用于单机；生产环境可使用宿主已配置的 Koishi 数据库驱动。
- Puppeteer 插件依赖 Koishi HTTP 服务；在宿主启用 Puppeteer 所需的 HTTP 服务。
- QQ 使用宿主配置的 OneBot 11 适配器连接 NapCat。适配器和 NapCat 属于宿主部署，不由本插件启动或管理。

## 安装

从源码构建并打包：

```powershell
cd D:\code\endfield\koishi-plugin-endfield
npm ci
npm run check
npm pack
```

在 Koishi 插件管理器安装生成的 `koishi-plugin-endfield-1.0.0.tgz`，或将插件工程放入 Koishi 的本地插件目录并启用 `endfield`。生产 Koishi 需已有兼容版本的 Puppeteer 插件、HTTP 服务和数据库服务。插件要求 `database` 和 `puppeteer` 服务，启动顺序由 Koishi 服务依赖处理。部署机需安装 Chrome/Chromium；在 Puppeteer 服务配置中设定浏览器可执行文件路径（若自动发现失败）。

开发验收使用内存 SQLite：

```powershell
npm install
npm run cli -- --mock --command "理智"
npm run test:render
```

## 配置

在 Koishi 插件配置中填写 `apiKey`。默认协议后端为 `https://end-api.shallow.ink`，授权前端为 `https://end.shallow.ink`。SQLite、Puppeteer 和 OneBot 适配器的配置由 Koishi 宿主管理。字段默认值、单位和任务行为见 [配置及行为](docs/CONFIGURATION.md)。

收到命令后默认先回复「收到，正在处理，请稍候。」，再发送处理结果。可在插件配置的 `commandReply` 中修改回复文本，留空可关闭。

首次安装后用户需重新网页授权或扫码绑定。密码和验证码只用于本次私聊流程，不写入数据库或插件日志。国际服密码消息仍保留在聊天平台历史中，用户需要按提示自行撤回。手机绑定入口保留；后端未提供支持时会明确报错。

## 命令

发送 `zmd` 或 `endfield help` 查看完整命令与参数。Koishi 命令为 `endfield.<name>`，同时注册中文别名，如 `理智`、`名片`、`扫码绑定`、`干员列表`、`抽卡记录 1`、`公告最新`、`订阅调度券`。角色快捷方式 `莱万汀面板` 或 `/莱万汀面板` 会在名称匹配后查询角色面板；`同步面板` 等管理指令不会进入快捷匹配。

所有指令、别名、参数和说明见 [命令与接口对照](docs/API-MAP.md)。

公告按列表序号查看：先发送 `公告` 或 `公告列表 2`，再发送 `公告 3` 查看刚才那一页的第 3 条。序号按用户、机器人和会话独立记录；其他人的翻页不会影响你的查询，新公告发布也不会改变已查看列表的对应关系。插件重启后需重新查看列表。直接按公告 ID 查询使用 `公告详情 <ID>`，最新一条使用 `公告最新`。

## 测试

使用 PowerShell 接口：

```powershell
.\scripts\Test-Endfield.ps1 -Mode check
.\scripts\Test-Endfield.ps1 -Mode mock -Command "干员面板 莱万汀"
.\scripts\Test-Endfield.ps1 -Mode render
```

固定样例模式不访问真实服务。真实请求参数、NapCat 实际验收边界和凭证设置见 [测试与验收](docs/TESTING.md)。

## 来源与许可

源码及对应 HTML/CSS、字体和图片来自 [Entropy-Increase-Team/astrbot_plugin_endfield](https://github.com/Entropy-Increase-Team/astrbot_plugin_endfield)，对照提交 `41482b7468dad6fa185e770d8d19cc56a4007a24`。模板在迁移期转换为显式 Nunjucks，运行时不依赖 AstrBot 或 Python。见 [NOTICE.md](NOTICE.md) 和 [LICENSE](LICENSE)。插件以 AGPL-3.0-only 发布；复用资源仍可能受到各自权利人的额外权利约束。
