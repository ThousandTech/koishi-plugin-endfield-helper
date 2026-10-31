# 干员主页展示与面板同步实测

测试日期：2026-10-31（Asia/Shanghai）。使用本地 `.env` 中的现有绑定访问真实后端，CLI 绑定仅存于内存；未向 QQ 发送消息，未修改 Koishi 宿主绑定数据库或游戏主页展示设置。本文不记录账号标识或凭证。

## 对比结果

| 干员 | 游戏主页展示 | 本次同步缓存 | 等级、技能、装备 | 最终战斗属性 |
| --- | --- | --- | --- | --- |
| 陈千语 | 是，真实好友资料接口已确认 | 有 | 可读取，Lv.90、潜能 5 | 为空，后端缺少计算资源表 |
| 汤汤 | 否，真实好友资料接口未列出 | 无 | 可读取，Lv.90、潜能 0 | 为空，尚未取得展示同步数据 |

通过现有 CLI 提交 `POST /api/panel/sync`，轮询结果从 `syncing` 到 `completed`，总数 4、失败数 0。同步缓存为管理员（模板 ID `chr_9000_endmin`，缓存名称为空）、陈千语、余烬、骏卫；通过鉴权自动解析的主页展示列表与其一致。

当前接入路径只为主页展示角色提供同步面板数据。等级、技能、装备等详情来自独立的角色详情接口，未放到主页也可以显示。因此“能显示装备”不代表“最终属性已同步或计算成功”。

## 已确认的两个问题

1. 插件原先将绑定中的游戏账号 `roleId` 传入好友接口的 `role_id`。真实请求返回 HTTP 200、业务码 0，但 `role_profile` 为空；省略该参数，由后端根据 Framework Token 自动解析后，正常得到 4 名展示角色。两种 ID 在此测试账号上不相等。已修正 `Panels.available()`，后续单角色好友查询使用解析到的好友角色 ID。
2. 对陈千语调用同步缓存查询，以及使用正确好友角色 ID 的好友单角色查询，均返回空的 `panel` 和 `processed`，并携带如下 `compute_error`：

```text
panel runtime tables missing: char_attr_table, weapon_basic_table, weapon_attr_curve_table, weapon_skill_table, weapon_upgrade_table, equip_table, equip_suit_table, item_display_table, gem2term_table, char_growth_table, talent_effect_table, battle_const_table
```

这是当前远程后端的计算资源缺失。同步完成不代表属性计算完成，反复发送同步命令无法补齐这些服务器资源。插件已为该错误增加明确提示：

> 后端缺少面板属性计算资源表，已获取展示数据但暂时无法计算属性。

## 验证与范围

- `npm run typecheck`：通过。
- `npm run build`：通过，更新本地 `lib` 构建产物。
- `npm test`：9 个测试文件、80 项测试全部通过，含新增的 3 项面板回归测试。
- 修正后重新查询真实后端并用本机 Chrome 生成、检查两张截图：`artifacts/panel-homepage-comparison-20261031/chen-qianyu.png` 和 `artifacts/panel-homepage-comparison-20261031/tangtang.png`。
- 本次未部署或重启用户的 Koishi 宿主，未更新已有的 tgz 安装包；未修复远程后端资源。汤汤换入主页后的同步还未实测，当前对照保留用户给出的原始展示状态。

复现截图命令：

```powershell
npm run cli -- --live --command '陈千语面板' --render artifacts/panel-homepage-comparison-20261031/chen-qianyu.png
npm run cli -- --live --command '汤汤面板' --render artifacts/panel-homepage-comparison-20261031/tangtang.png
```
