import { App, h, type Session } from 'koishi'
import SQLite from '@koishijs/plugin-database-sqlite'
import { parseArgs, parseEnv } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, dirname, parse, join } from 'node:path'
import { HTTP as Http } from '@koishijs/plugin-http'
import Puppeteer from 'koishi-plugin-puppeteer'
import { Endfield } from '../src'
import { commands, helpText } from '../src/commands'
import { defaults } from '../src/config'
import { key } from '../src/store'
import { callerFor } from '../src/types'
import { characterName, templateId } from '../src/panel'
import { sleep } from '../src/lifecycle'
import { binding, mockTransport } from '../test/fixtures'
import type { Binding } from '../src/types'

async function main() {
  const envFile = resolve(process.cwd(), '.env')
  try {
    const fileEnv = parseEnv(await readFile(envFile, 'utf8'))
    const aliases: Record<string, string> = {
      apiKey: 'END_API_KEY', token: 'END_FRAMEWORK_TOKEN', roleId: 'END_ROLE_ID',
      userId: 'END_USER_ID', botId: 'END_BOT_ID', platform: 'END_PLATFORM',
      provider: 'END_PROVIDER', serverId: 'END_SERVER_ID', backendUrl: 'END_BACKEND_URL',
    }
    for (const [source, target] of Object.entries(aliases)) {
      if (!process.env[target] && fileEnv[source]) process.env[target] = fileEnv[source]
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const { values } = parseArgs({ options: {
    command: { type: 'string', short: 'c', multiple: true, default: ['zmd'] }, live: { type: 'boolean', default: false }, mock: { type: 'boolean', default: false }, 'sync-panel': { type: 'boolean', default: false },
    render: { type: 'string' }, platform: { type: 'string', default: process.env.END_PLATFORM || 'onebot' }, user: { type: 'string', default: process.env.END_USER_ID || '' }, bot: { type: 'string', default: process.env.END_BOT_ID || '' },
    help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) { console.log('PowerShell: npm run cli -- --mock --command "理智"\nSame session: npm run cli -- --mock --command "公告" --command "公告 2"\nLive read-only: .env credentials or END_API_KEY, END_FRAMEWORK_TOKEN, END_ROLE_ID, END_USER_ID, END_BOT_ID; --live --command "理智"\nLive panel sync: npm run cli -- --live --sync-panel\nImage: --render artifacts/result.png (multiple commands: result-1.png, result-2.png, ...)\n' + helpText()); return }
  if (values.live && values.mock) throw Error('--live 与 --mock 不能同时设置')
  if (values['sync-panel'] && !values.live) throw Error('--sync-panel 需要同时指定 --live')
  if (values['sync-panel'] && values.mock) throw Error('--sync-panel 不能用于 mock 模式')
  const live = values.live
  const requests = (values['sync-panel'] ? ['同步面板'] : values.command!).map(raw => {
    const content = raw.trim().replace(/^\//, '').replace(/^endfield(?:\.|\s+)(?=\S)/, '')
    const head = content.split(/\s+/)[0], argument = content.slice(content.search(/\s/) + 1).trim()
    let selected = commands.find(c => c.name === head || c.alias.includes(head))
    let arg: string | number | undefined = /\s/.test(content) ? argument : undefined
    if (!selected && /面板$/.test(content)) { selected = commands.find(c => c.name === 'panel'); arg = content.replace(/面板$/, '') }
    if (!selected) throw Error('未知命令，请用 --help 查看全部入口')
    if (['login', 'qr', 'phone', 'skport'].includes(selected.name)) throw Error('CLI 不采集登录密码或验证码；登录分支可通过 npm test 验证，真实登录请在 Koishi 会话中执行。')
    if (selected.args.includes('posint') && arg !== undefined) { arg = Number(arg); if (!Number.isInteger(arg) || arg < 1) throw Error('序号/页码必须是正整数') }
    if (['unbind', 'primary'].includes(selected.name) && live) throw Error('绑定变更请在 Koishi 会话中执行。CLI 临时数据库不修改宿主绑定。')
    return { content, selected, arg }
  })
  if (live && (!process.env.END_API_KEY || !values.user || !values.bot)) throw Error('真实请求需要 END_API_KEY、END_USER_ID、END_BOT_ID（也可用 --user/--bot）。')
  const app = new App()
  app.plugin(SQLite, { path: ':memory:' })
  if (values.render) { app.plugin(Http, {}); app.plugin(Puppeteer, { executablePath: process.env.CHROME_PATH, headless: true }) }
  else app.set('puppeteer', { page: async () => { throw Error('Text CLI') } } as any)
  let service!: Endfield
  let liveBinding: Binding | undefined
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
      liveBinding = b
      await service.store.save(b)
    }
    if (values['sync-panel']) {
      if (!liveBinding) throw Error('真实面板同步需要 END_FRAMEWORK_TOKEN 和 END_ROLE_ID，或在 .env 中配置 token 与 roleId。')
      const caller = callerFor(liveBinding)
      try {
        await service.client.post(caller, '/api/panel/sync')
        console.log('同步提交：已接受')
      } catch (error) {
        console.error(`同步提交失败：${error instanceof Error ? error.message : '未知错误'}`)
        throw new Error('面板同步未能提交')
      }
      let finished = false
      for (let attempt = 0; attempt < 30; attempt++) {
        await sleep(3000)
        const status = await service.client.get(caller, '/api/panel/sync/status')
        const state = String(status.status || 'unknown')
        console.log(`同步状态：${state}；总数 ${Number(status.total || 0)}；失败 ${Array.isArray(status.failed_ids) ? status.failed_ids.length : 0}`)
        if (['completed', 'idle', 'done', 'success'].includes(state)) {
          finished = true
          break
        }
        if (['failed', 'error', 'cancelled'].includes(state)) throw new Error('后端报告面板同步失败')
      }
      if (!finished) throw new Error('面板同步轮询超时（90 秒）')
      const available = await service.panels.available(liveBinding)
      const cachedNames = available.cached.records.map(ch => characterName(ch) || templateId(ch)).filter(Boolean)
      const friendNames = available.friend.chars.map(ch => characterName(ch) || templateId(ch)).filter(Boolean)
      console.log(`同步缓存：${available.cached.records.length} 名；列表完整：${available.cached.complete ? '是' : '否'}`)
      console.log(`主页展示：${available.friend.chars.length} 名`)
      if (cachedNames.length) console.log(`缓存角色：${[...new Set(cachedNames)].join('、')}`)
      if (friendNames.length) console.log(`展示角色：${[...new Set(friendNames)].join('、')}`)
      console.log('[真实后端同步请求；CLI绑定仅存于内存，不修改宿主数据库]')
      return
    }
    for (const [index, request] of requests.entries()) {
      if (requests.length > 1) console.log(`Command ${index + 1}/${requests.length}: ${request.content}`)
      const result = await service.execute(request.selected.name, session, request.arg)
      if (values.render && typeof result !== 'string') {
        const parts = parse(values.render)
        const output = resolve(requests.length === 1 ? values.render : join(parts.dir, parts.name + '-' + (index + 1) + parts.ext))
        await mkdir(dirname(output), { recursive: true }); await writeFile(output, await service.renderer.render(result)); console.log(`Image: ${output}`)
      } else console.log(typeof result === 'string' ? result : result.text)
    }
    console.log(live ? '[真实后端请求；CLI绑定仅存于内存，不修改宿主数据库]' : '[固定样例测试；未请求真实后端]')
  } finally { if (values.render) await (app.get('canvas') as unknown as { stop(): Promise<void> } | undefined)?.stop(); await app.stop() }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'CLI failed'); process.exitCode = 1 })
