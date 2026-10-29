# 命令与接口对照

插件注册 `endfield` 根命令，默认帮助别名为 `zmd`、`终末地帮助`。以下命令同时接受表中的中文别名；`<...>` 表示必填参数，`[...]` 表示可选参数。

| Koishi 子命令 | 中文别名 | 参数 | 功能 |
|---|---|---|---|
| `help` | `zmd`、`终末地帮助` | - | 图片帮助和全部命令 |
| `login` | `授权登陆`、`授权登录` | - | 网页授权绑定 |
| `qr` | `扫码绑定` | - | 森空岛扫码绑定 |
| `phone` | `手机绑定` | `[phone]` | 手机验证码入口；仅私聊，后端支持时可用 |
| `skport` | `国际服登录` | - | 邮箱密码登录；仅私聊 |
| `cancel` | `取消登录` | - | 取消当前登录交互 |
| `bindings` | `绑定列表` | - | 查看当前平台绑定 |
| `primary` / `unbind` | `切换绑定` / `删除绑定` | `<index>` | 选择或移除绑定 |
| `stamina` / `note` | `理智` / `便签` | - | 理智活跃度 / 档案便签 |
| `attendance` | `签到` | - | 手动触发全部绑定签到，遵守三次和五分钟限制 |
| `crisis` | `危机合约`、`危机`、`合约` | `[名称或ID] [指标]` | 危机合约成绩或指标详情 |
| `achievements` | `成就列表`、`成就查询`、`成就`、`成就一览` | - | 成就徽章 |
| `operators` / `panel` / `panel-sync` | `干员列表` / `干员面板` / `同步面板` | 面板需 `<name>` | 干员列表、完整面板、同步及回退 |
| `records` | `抽卡记录` | `[page]` | 抽卡记录分页 |
| `analysis` / `gacha-sync` / `gacha-status` | `抽卡分析` / `抽卡分析同步`、`同步抽卡` / `抽卡同步状态` | - | 个人分析、同步、同步状态 |
| `pools` | `卡池信息` | `[type]` | 卡池 UP 信息；type 为 limited/joint/standard/weapon/beginner |
| `global` | `全服统计` | `[干员或卡池] [国际服]` | 后端收录样本统计 |
| `spaceship` / `area` / `calendar` | `帝江号建设`、`帝江号` / `地区建设`、`建设` / `日历` | - | 建设查询与活动日历 |
| `announcements` / `announcement-page` / `announcement-detail` / `announcement-latest` | `公告` / `公告列表` / `公告详情` / `公告最新`、`最新公告` | 按入口可选页码、ID 或 `最新` | 公告列表与详情 |
| `subscribe-0` / `unsubscribe-0` | `订阅公告` / `取消订阅公告` | - | 按当前会话订阅公告 |
| `subscribe-1` / `unsubscribe-1` | `订阅理智` / `取消订阅理智` | - | 当前会话订阅理智边沿提醒 |
| `subscribe-2` / `unsubscribe-2` | `订阅调度券` / `取消订阅调度券` | - | 当前会话订阅调度券边沿提醒 |

`endfield.panel <name>` 和 `endfield.panel name:<name>` 按 Koishi 命令语法解析。无命令前缀的角色快捷输入为 `<角色名>面板`，仅在查询角色目录确认精确匹配后触发；像 `同步面板` 的管理命令排除在快捷入口之外。

客户端保留原后端路径、调用头和参数键。游戏查询发送 `roleId`、`serverId`；签到发送 `role_id`、`server_id`；面板详情额外发送 `instId`；同步缓存详情以模板 ID 构造路径。QQ OneBot 用户 ID 传后端时保持纯数字。各请求显式附带对应平台、机器人、用户和绑定令牌。
