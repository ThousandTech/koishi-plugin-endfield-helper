import { Schema } from 'koishi'
import type { Target } from './types'
export interface Config {
  apiKey: string; backendUrl: string; authFrontendUrl: string; authClientName: string;
  commandReply: string;
  operatorListBg: 'random' | 'bg1.png' | 'bg2.png'; renderTimeout: number; renderConcurrency: number;
  requestTimeout: number; loginTimeout: number; announcementPollInterval: number;
  staminaPollInterval: number; ticketPollInterval: number; autoSignIn: boolean;
  autoSignInTime: string; timezone: string; signInInterval: number;
  signInNotify: Target[]; cacheTtl: number; cacheCleanupInterval: number;
  assetHosts: string[]; enableTasks: boolean
}
export const maxImageConcurrency = 6
export const defaults: Config = {
  apiKey: '', backendUrl: 'https://end-api.shallow.ink', authFrontendUrl: 'https://end.shallow.ink',
  commandReply: '收到，正在处理，请稍候。',
  authClientName: '终末地机器人', operatorListBg: 'random', renderTimeout: 60000, renderConcurrency: maxImageConcurrency,
  requestTimeout: 25000, loginTimeout: 95000, announcementPollInterval: 10,
  staminaPollInterval: 20, ticketPollInterval: 20, autoSignIn: true, autoSignInTime: '00:05',
  timezone: 'Asia/Shanghai', signInInterval: 3000, signInNotify: [], cacheTtl: 300000,
  cacheCleanupInterval: 60000, assetHosts: [], enableTasks: true,
}
export const Config: Schema<Config> = Schema.object({
  apiKey: Schema.string().role('secret').default('').description('协议终端 API Key；用于访问后端服务，需按后端要求填写。'),
  backendUrl: Schema.string().default(defaults.backendUrl).description('协议终端后端 API 地址，支持 HTTP 或 HTTPS。'),
  authFrontendUrl: Schema.string().default(defaults.authFrontendUrl).description('网页授权前端地址；后端返回相对授权链接时以此地址为基准。'),
  authClientName: Schema.string().default(defaults.authClientName).description('发起网页授权时显示给用户的客户端名称。'),
  commandReply: Schema.string().default(defaults.commandReply).description('收到命令后、开始查询前立即发送的文字；留空或只填空白可关闭。'),
  operatorListBg: Schema.union([
    Schema.const('random').description('随机选择背景'),
    Schema.const('bg1.png').description('背景一'),
    Schema.const('bg2.png').description('背景二'),
  ]).default('random').description('干员列表图片使用的背景。'),
  renderTimeout: Schema.number().min(1000).default(defaults.renderTimeout).description('单张图片渲染的总超时时间（毫秒），包含排队和素材加载。'),
  renderConcurrency: Schema.number().min(1).max(maxImageConcurrency).step(1).default(defaults.renderConcurrency).description('同时执行的图片渲染数量，范围为 1 到 6。内存有限时可调低。'),
  requestTimeout: Schema.number().min(100).default(25000).description('单次后端网络请求的超时时间（毫秒）。'),
  loginTimeout: Schema.number().min(1000).max(300000).default(95000).description('一次登录流程的总时限（毫秒），包括等待扫码或用户输入。'),
  announcementPollInterval: Schema.number().min(1).default(10).description('检查公告并处理公告订阅的间隔（分钟）。'),
  staminaPollInterval: Schema.number().min(1).default(20).description('检查理智满值订阅的间隔（分钟）。'),
  ticketPollInterval: Schema.number().min(1).default(20).description('检查聚落调度券满值订阅的间隔（分钟）。'),
  autoSignIn: Schema.boolean().default(true).description('是否为已绑定账号启用每日自动签到。'),
  autoSignInTime: Schema.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).default('00:05').description('每天开始检查并执行自动签到的时间，格式为 24 小时制 HH:mm，按「签到与显示时区」解释；后台每分钟检查一次。'),
  timezone: Schema.string().default('Asia/Shanghai').description('签到日期、自动签到时间、定时任务和图片日期显示使用的 IANA 时区，例如 Asia/Shanghai。'),
  signInInterval: Schema.number().min(0).default(3000).description('批量签到时相邻账号请求之间的等待时间（毫秒），手动批量签到也使用此间隔。'),
  signInNotify: Schema.array(Schema.object({
    platform: Schema.string().required().description('Koishi 平台标识，例如 onebot。'),
    botId: Schema.string().required().description('接收签到汇总的机器人 ID。'),
    kind: Schema.union([
      Schema.const('private').description('私聊'),
      Schema.const('channel').description('频道或群聊'),
    ]).required().description('投递会话类型。'),
    targetId: Schema.string().required().description('目标 ID：私聊填写用户 ID，频道或群聊填写频道 ID。'),
    guildId: Schema.string().default('').description('适配器需要的群组或服务器 ID；不需要时留空。'),
  })).default([]).description('自动签到汇总的投递目标列表；每项指定平台、机器人和接收会话。'),
  cacheTtl: Schema.number().min(1000).default(300000).description('远程图片素材缓存的有效时间（毫秒）；过期后会重新获取。'),
  cacheCleanupInterval: Schema.number().min(1000).default(60000).description('检查并清理过期图片素材缓存的间隔（毫秒）。'),
  assetHosts: Schema.array(String).default([]).description('额外允许获取图片素材的主机名列表；只允许 HTTPS 和公网地址，重定向也会重新校验。请填写主机名，不要填写 IP 或私网地址。'),
  enableTasks: Schema.boolean().default(true).description('是否启动公告、理智、调度券提醒和自动签到等后台定时任务；关闭时素材缓存清理仍会运行。'),
})
