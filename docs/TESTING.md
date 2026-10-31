# 测试与验收

## PowerShell 快速检查

```powershell
cd D:\code\endfield\koishi-plugin-endfield
.\scripts\Test-Endfield.ps1 -Mode check
.\scripts\Test-Endfield.ps1 -Mode unit
.\scripts\Test-Endfield.ps1 -Mode mock -Command "理智"
.\scripts\Test-Endfield.ps1 -Mode mock -Command "干员面板 莱万汀" -Output artifacts\cli-panel.png
.\scripts\Test-Endfield.ps1 -Mode render
```

`check` 依次运行类型检查、生产构建、自动化测试和 npm dry-run 打包。`render` 启动 SQLite 样例、Koishi Puppeteer 插件与本机 Chrome，为 16 个活动模板生成 normal、long、many、empty、broken 共 80 张 PNG，结果位于 `artifacts/render`，含尺寸和耗时清单。`artifacts` 不进入 npm 包或 Git。

CLI 固定样例只有一组不含真实账号资料的 fixture；它适合验证命令分派、文本回退和单张真实截图，不模拟登录会话。自动化登录分支由 `npm test` 中的 Koishi Mock 和内存 SQLite 验证。完整的功能场景由各测试文件覆盖。

每次单独运行 CLI 都会创建新的插件实例，退出时丢弃内存中的公告序号映射。因此分两次执行「公告」和「公告 10」不能共享列表。需要依赖前一条结果时，将命令一次传入同一进程，按顺序执行：

```powershell
.\scripts\Test-Endfield.ps1 -Mode live -Command '公告','公告 10' -Output 'artifacts\announcement-check.png'
# 或直接使用 CLI：
npm run cli -- --live --command '公告列表 2' --command '公告 10' --render artifacts/announcement-check.png
```

以上两条命令分别输出 `announcement-check-1.png`（列表）和 `announcement-check-2.png`（本页第 10 条正文）。多命令模式为图片文件追加命令位置编号；单命令仍使用原输出路径。若本页不足 10 条，则输出序号越界提示。正常 Koishi 宿主内连续聊天会共享插件实例，不需要此 CLI 多命令参数；插件重启后仍需重新查看列表。

## 可选真实只读请求

CLI 的 `--live` 只运行查询命令，并在进程内创建临时绑定；它不更改 Koishi 宿主数据库，也不支持绑定增删/切换及登录。先在当前 PowerShell 进程安全设置环境变量，再运行：

```powershell
$env:END_API_KEY = Read-Host 'API Key'
$env:END_FRAMEWORK_TOKEN = Read-Host 'Framework token'
$env:END_ROLE_ID = Read-Host 'Role ID'
$env:END_USER_ID = Read-Host 'OneBot QQ user ID'
$env:END_BOT_ID = Read-Host 'Koishi bot ID'
$env:END_SERVER_ID = '1'
$env:END_PROVIDER = 'skland'
.\scripts\Test-Endfield.ps1 -Mode live -Command '理智'
```

可选设置 `$env:END_BACKEND_URL`、`$env:END_PLATFORM` 和 `$env:CHROME_PATH`。不要将实际凭证写进命令历史、仓库文件、截图清单或工单。`-Output artifacts\result.png` 可对查询结果输出图片。清理当前 PowerShell 进程变量：

```powershell
Remove-Item Env:END_API_KEY, Env:END_FRAMEWORK_TOKEN, Env:END_ROLE_ID, Env:END_USER_ID, Env:END_BOT_ID, Env:END_SERVER_ID, Env:END_PROVIDER -ErrorAction SilentlyContinue
```

## 真实面板同步调试

面板同步会向后端提交写操作，并轮询最多 90 秒。CLI 默认从插件目录的 `.env` 读取 `apiKey`、`token`、`roleId`、`userId`、`botId`、`platform`、`provider`、`serverId` 和可选的 `backendUrl`；同名 `END_*` 环境变量优先。`.env` 不会被打印或修改。同步成功后会输出后端同步结果，以及缓存/好友展示角色名单。请先把要验证的干员放到游戏个人主页展示位：

```powershell
cd D:\code\endfield\koishi-plugin-endfield
.\scripts\Test-Endfield.ps1 -Mode live-sync-panel
```

也可以直接运行 `npm run cli -- --live --sync-panel`。该模式只触发面板同步，不发送消息、不更改宿主绑定数据库。

## 自动化覆盖

- `client.test.ts`：协议路径、大小写参数、每请求调用者隔离、响应包装、认证与分页。
- `integration.test.ts`：Koishi 指令路由、绑定隔离、主绑定和快捷面板查询。
- `announcements.test.ts`：公告序号映射、分页快照、用户/会话隔离、异常提示与 ID 查询兼容。
- `cli.test.ts`：单进程连续命令、独立进程映射重置和执行前参数检查。
- `login.test.ts`：网页授权、扫码、取消、过期、超时、拒绝、重复流程、多角色选择、消息撤回失败和密钥不落库。
- `domain.test.ts`：抽卡继承与免费记录、未知历史 UP、危机表达式、成就优先级和时区。
- `tasks.test.ts`：公告分页/重试、满值边沿、主绑定切换、签到跨日/上限/重试。
- `assets.test.ts`：素材 HTTPS/主机/DNS 校验、公网 IP 固定、重定向、缓存和清理。
- `lifecycle.test.ts`：渲染并发上限、总超时、卸载页面释放及共享浏览器保留。
- `render.test.ts`：活动模板 Nunjucks 编译、路径内联、布局数据与安全约束。

## NapCat 实际验收记录

本源码树包含协议与渲染自动测试，但当前没有有效 API Key/账号令牌或实际 NapCat 机器人可用。因此真实登录授权、QQ 收发图片/撤回、跨重启部署数据库、实际消息投递和线上定时任务尚未联调。通过 Mock 或本机 Chrome 的结果不代表这些外部联调已通过。接入真实宿主后按 [验收清单](ACCEPTANCE.md) 记录版本、日期、测试账号范围、结果和脱敏日志。
