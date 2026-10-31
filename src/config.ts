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
export const defaults: Config = {
  apiKey: '', backendUrl: 'https://end-api.shallow.ink', authFrontendUrl: 'https://end.shallow.ink',
  commandReply: '收到，正在处理，请稍候。',
  authClientName: '终末地机器人', operatorListBg: 'random', renderTimeout: 30000, renderConcurrency: 2,
  requestTimeout: 25000, loginTimeout: 95000, announcementPollInterval: 10,
  staminaPollInterval: 20, ticketPollInterval: 20, autoSignIn: true, autoSignInTime: '00:05',
  timezone: 'Asia/Shanghai', signInInterval: 3000, signInNotify: [], cacheTtl: 300000,
  cacheCleanupInterval: 60000, assetHosts: [], enableTasks: true,
}
export const Config: Schema<Config> = Schema.object({
  apiKey: Schema.string().role('secret').default('').description('协议终端 API Key'),
  backendUrl: Schema.string().default(defaults.backendUrl).description('后端地址'),
  authFrontendUrl: Schema.string().default(defaults.authFrontendUrl).description('授权前端地址'),
  authClientName: Schema.string().default(defaults.authClientName),
  commandReply: Schema.string().default(defaults.commandReply).description('收到命令后立即发送的回复文本；留空关闭'),
  operatorListBg: Schema.union(['random', 'bg1.png', 'bg2.png']).default('random'),
  renderTimeout: Schema.number().min(1000).default(30000).description('总渲染超时（含排队，毫秒）'),
  renderConcurrency: Schema.number().min(1).max(8).step(1).default(2),
  requestTimeout: Schema.number().min(100).default(25000),
  loginTimeout: Schema.number().min(1000).max(300000).default(95000),
  announcementPollInterval: Schema.number().min(1).default(10).description('公告轮询（分钟）'),
  staminaPollInterval: Schema.number().min(1).default(20).description('理智轮询（分钟）'),
  ticketPollInterval: Schema.number().min(1).default(20).description('调度券轮询（分钟）'),
  autoSignIn: Schema.boolean().default(true),
  autoSignInTime: Schema.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).default('00:05'),
  timezone: Schema.string().default('Asia/Shanghai'),
  signInInterval: Schema.number().min(0).default(3000).description('签到账号间隔（毫秒）'),
  signInNotify: Schema.array(Schema.object({
    platform: Schema.string().required(), botId: Schema.string().required(),
    kind: Schema.union(['private', 'channel']).required(), targetId: Schema.string().required(),
    guildId: Schema.string().default(''),
  })).default([]).description('签到汇总投递目标'),
  cacheTtl: Schema.number().min(1000).default(300000),
  cacheCleanupInterval: Schema.number().min(1000).default(60000),
  assetHosts: Schema.array(String).default([]).description('额外素材域名（不允许私网或 IP 地址）'),
  enableTasks: Schema.boolean().default(true).description('测试时可关闭所有后台任务'),
})
