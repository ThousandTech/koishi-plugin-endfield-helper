# 迁移与验收记录

对照源码：`../astrbot_plugin_endfield`，原仓库提交 `41482b7468dad6fa185e770d8d19cc56a4007a24`。原仓库未修改。本工程独立 Git 历史按工程初始化、登录、查询、定时任务和回归测试记录主要阶段；图片渲染、PowerShell 接口、素材安全与文档在后续提交补齐。

## 已交付

- Koishi 4.18.11 / TypeScript 插件、配置、客户端、数据库模型和构建配置；API 参数大小写、账号上下文、分页与授权失效分型保留。
- 网页授权、扫码、手机入口和国际服凭证交互；绑定管理、基础查询、面板及好友回退、建设、危机、抽卡和公告。
- 原活动页面显式转为 16 个 Nunjucks 模板；配套 CSS、中文字体及需要的资源一并打包。渲染只使用整理过的页面数据并禁用模板页脚本。
- 公告投递进度和重试、理智与调度券满值边沿提醒、按时区的每日全账号签到及重试。
- Puppeteer 页面并发限制、请求超时、页面释放、素材缓存与 HTTPS/域名/公网地址/重定向验证。
- PowerShell 测试脚本、CLI、配置/命令/验收说明和 AGPL 来源声明。

## 本机验证

- `npm run typecheck`、`npm run build`、`npm test` 和 `npm pack --dry-run` 已通过。
- 自动化测试 76 项通过，包含 Koishi Mock + 内存 SQLite、登录分支、协议隔离、任务重试、素材校验和渲染生命周期。
- Puppeteer 3.9.0 + 本机 Chrome 为 16 个模板及 normal/long/many/empty/broken 固定样例渲染了 80 张 PNG；干员列表尺寸为 3832 px，CSS 布局无页面脚本。图片样例在忽略的 `artifacts/render/`。
- 通过 CLI 的固定样例查询了理智和干员面板。没有调用真实账号后端。

## 尚未完成的外部验收

当前工作区没有真实协议 API Key、账号令牌或 NapCat 机器人连接。网页/扫码真实授权、OneBot 图片收发与撤回、生产宿主数据库、跨进程调度恢复及实际推送尚未联调。请按 [ACCEPTANCE.md](ACCEPTANCE.md) 在目标 Koishi + SQLite + Puppeteer + NapCat 主机逐项记录。

## 功能边界

未迁移 MaaEnd、模拟抽卡和 AstrBot 运行服务。账号绑定和用户偏好从空数据库开始，不导入旧数据。武器池指标维持原公式并在结果中解释统计口径；全服统计标为后端收录样本，不代表全体玩家。
