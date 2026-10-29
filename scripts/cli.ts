import { App, h, type Session } from 'koishi'
import SQLite from '@koishijs/plugin-database-sqlite'
import { parseArgs } from 'node:util'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { HTTP as Http } from '@koishijs/plugin-http'
import Puppeteer from 'koishi-plugin-puppeteer'
import { Endfield } from '../src'
import { commands, helpText } from '../src/commands'
import { defaults } from '../src/config'
import { key } from '../src/store'
import { binding, mockTransport } from '../test/fixtures'
import type { Binding } from '../src/types'

async function main() {
  const { values } = parseArgs({ options: {
    command: { type: 'string', short: 'c', default: 'zmd' }, live: { type: 'boolean', default: false }, mock: { type: 'boolean', default: false },
    render: { type: 'string' }, platform: { type: 'string', default: process.env.END_PLATFORM || 'onebot' }, user: { type: 'string', default: process.env.END_USER_ID || '' }, bot: { type: 'string', default: process.env.END_BOT_ID || '' },
    help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) { console.log('PowerShell: npm run cli -- --mock --command "理智"\nLive: END_API_KEY, END_FRAMEWORK_TOKEN, END_ROLE_ID, END_USER_ID, END_BOT_ID 环境变量；--live --command "理智"\n图片：--render artifacts/result.png\n' + helpText()); return }
  if (values.live && values.mock) throw Error('--live 与 --mock 不能同时设置')
  const live = values.live, content = values.command!.trim().replace(/^\//, '').replace(/^endfield(?:\.|\s+)(?=\S)/, '')
  const head = content.split(/\s+/)[0], argument = content.slice(content.search(/\s/) + 1).trim()
  let selected = commands.find(c => c.name === head || c.alias.includes(head))
  let arg: string | number | undefined = content.includes(' ') ? argument : undefined
  if (!selected && /面板$/.test(content)) { selected = commands.find(c => c.name === 'panel'); arg = content.replace(/面板$/, '') }
  if (!selected) throw Error('未知命令，请用 --help 查看全部入口')
  if (['login', 'qr', 'phone', 'skport'].includes(selected.name)) throw Error('CLI 不采集登录密码或验证码；登录分支可通过 npm test 验证，真实登录请在 Koishi 会话中执行。')
  if (live && (!process.env.END_API_KEY || !values.user || !values.bot)) throw Error('真实请求需要 END_API_KEY、END_USER_ID、END_BOT_ID（也可用 --user/--bot）。')
  const app = new App()
  app.plugin(SQLite, { path: ':memory:' })
  if (values.render) { app.plugin(Http, {}); app.plugin(Puppeteer, { executablePath: process.env.CHROME_PATH, headless: true }) }
  else app.set('puppeteer', { page: async () => { throw Error('Text CLI') } } as any)
  let service!: Endfield
  const config = { ...defaults, apiKey: live ? process.env.END_API_KEY! : 'fixture', backendUrl: process.env.END_BACKEND_URL || defaults.backendUrl, enableTasks: false, signInInterval: 0 }
  app.plugin({ name: 'endfield-cli', inject: ['database', 'puppeteer'], apply: ctx => { service = new Endfield(ctx, config, live ? fetch : mockTransport()) } })
  await app.start()
  if (!service) { await app.stop(); throw Error('Puppeteer/数据库服务未启动，请检查 Chrome 与宿主依赖。') }
  const platform = live ? values.platform! : binding.platform, userId = live ? values.user! : binding.userId, botId = live ? values.bot! : binding.botId
  const session = { platform, userId, selfId: botId, isDirect: true, channelId: `private:${userId}`, guildId: '', send: async (content: any) => { console.log(h.parse(String(content)).map(e => e.type === 'text' ? e.toString() : `[${e.type}]`).join('')); return [] } } as unknown as Session
  try {
    if (!live) await service.store.save(binding)
    else if (process.env.END_FRAMEWORK_TOKEN && process.env.END_ROLE_ID) {
      const provider = process.env.END_PROVIDER === 'skport' ? 'skport' : 'skland', serverId = Number(process.env.END_SERVER_ID || '1')
      if (!Number.isInteger(serverId)) throw Error('END_SERVER_ID 必须为整数')
      const b: Binding = { ...binding, id: key(platform, userId, provider, serverId, process.env.END_ROLE_ID), platform, userId, botId, provider, roleId: process.env.END_ROLE_ID, serverId, token: process.env.END_FRAMEWORK_TOKEN, backendId: '', nickname: 'CLI测试账号', serverName: provider === 'skport' ? '国际服' : '国服' }
      await service.store.save(b)
    }
    if (selected.args.includes('posint') && arg !== undefined) { arg = Number(arg); if (!Number.isInteger(arg) || arg < 1) throw Error('序号/页码必须是正整数') }
    if (['unbind', 'primary'].includes(selected.name) && live) throw Error('绑定变更请在 Koishi 会话中执行。CLI 临时数据库不修改宿主绑定。')
    const result = await service.execute(selected.name, session, arg)
    if (values.render && typeof result !== 'string') {
      const output = resolve(values.render); await mkdir(dirname(output), { recursive: true }); await writeFile(output, await service.renderer.render(result)); console.log(`Image: ${output}`)
    } else console.log(typeof result === 'string' ? result : result.text)
    console.log(live ? '[真实后端请求；CLI绑定仅存于内存，不修改宿主数据库]' : '[固定样例测试；未请求真实后端]')
  } finally { if (values.render) await (app.get('canvas') as unknown as { stop(): Promise<void> } | undefined)?.stop(); await app.stop() }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'CLI failed'); process.exitCode = 1 })
