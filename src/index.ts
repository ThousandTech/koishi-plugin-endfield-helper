import { Context, h, type Session } from 'koishi'
import 'koishi-plugin-puppeteer'
import { join } from 'node:path'
import { EndfieldClient, ApiError } from './client'
import { Config, defaults } from './config'
import { commands, helpText } from './commands'
import { Assets } from './assets'
import { Lifetime, sleep } from './lifecycle'
import { Logins, sessionCaller } from './login'
import { Panels } from './panel'
import { Renderer } from './render'
import { defineModels, Store } from './store'
import { Tasks, type Send } from './tasks'
import { contracts, crisisView, pickContract } from './crisis'
import { analysisView, globalView, names, poolTypes, recordView, upInfo } from './gacha'
import { achievementView, announcementListView, announcementView, areaView, calendarView, formatTime, noteView, spaceshipView, staminaView } from './views'
import { array, backendUser, callerFor, number as n, object as o, string as s, type Binding, type Caller, type Data, type GachaRecord, type Page, type SubscriptionKind, type Target, type View } from './types'

export { Config } from './config'
export const name = 'endfield-helper'
export const inject = ['database', 'puppeteer']
export const usage = '终末地协议终端。配置 API Key 后发送 zmd 查看帮助；密码/验证码仅在私聊交互中使用。默认每日 00:05（Asia/Shanghai）为全部绑定签到。'

export function sessionTarget(session: Session): Target {
  return { platform: session.platform, botId: session.selfId, kind: session.isDirect ? 'private' : 'channel', targetId: session.isDirect ? session.userId! : session.channelId!, guildId: session.guildId || '' }
}
export class Endfield {
  readonly life = new Lifetime()
  readonly store: Store
  readonly client: EndfieldClient
  readonly renderer: Renderer
  readonly panels: Panels
  readonly tasks: Tasks
  readonly logins: Logins
  private readonly announcementLists = new Map<string, string[]>()
  constructor(readonly ctx: Context, readonly config: Config, transport: typeof fetch = fetch) {
    new Intl.DateTimeFormat('en', { timeZone: config.timezone }).format()
    for (const address of [config.backendUrl, config.authFrontendUrl]) if (!['https:', 'http:'].includes(new URL(address).protocol)) throw new Error('后端/授权前端必须为 HTTP(S) 地址')
    defineModels(ctx)
    this.store = new Store(ctx)
    this.client = new EndfieldClient(config, this.life.signal, token => this.store.invalidToken(token), transport)
    this.panels = new Panels(this.client)
    const baseDir = (ctx as Context & { baseDir?: string }).baseDir || process.cwd()
    const assets = new Assets(join(baseDir, 'data', 'endfield', 'assets'), config, this.life.signal)
    this.renderer = new Renderer(ctx.puppeteer, assets, config, this.life.signal)
    this.logins = new Logins(ctx, this.client, this.store, config, this.life.signal)
    this.tasks = new Tasks(ctx, this.store, this.client, config, this.life.signal, this.send)
    this.register()
    ctx.on('ready', async () => {
      if (this.life.signal.aborted) return
      await assets.cleanup()
      ctx.setInterval(() => void assets.cleanup().catch(() => {}), config.cacheCleanupInterval)
      if (config.enableTasks) this.tasks.start()
    })
    ctx.on('dispose', async () => { this.life.close(); this.logins.close(); this.announcementLists.clear(); await this.renderer.close(); await this.tasks.close() })
  }
  async respond(result: string | View): Promise<string> {
    if (typeof result === 'string') return h.text(result).toString()
    try { return h.image(await this.renderer.render(result), 'image/png').toString() }
    catch { return h.text(result.text + '\n（图片渲染失败，已返回文字结果）').toString() }
  }
  readonly send: Send = async (target, content) => {
    this.life.signal.throwIfAborted()
    const bot = this.ctx.bots.find(b => b.platform === target.platform && b.selfId === target.botId)
    if (!bot) throw new Error('目标机器人不在线或未配置')
    const message = await this.respond(content)
    this.life.signal.throwIfAborted()
    const ids = target.kind === 'private' ? await bot.sendPrivateMessage(target.targetId, message, target.guildId || undefined) : await bot.sendMessage(target.targetId, message, target.guildId || undefined)
    if (!ids?.length) throw new Error('消息发送未获得成功回执')
  }
  private async primary(c: Caller) { const binding = await this.store.primary(c.platform, c.userId); if (!binding) throw new Error('未绑定账号，请发送「授权登陆」或「扫码绑定」。'); return binding }
  private async account(c: Caller) { const b = await this.primary(c); return { b, c: { ...c, token: b.token } } }
  private async up(c: Caller) {
    const [pools, acts, global] = await Promise.all([
      this.client.optional(this.client.get(c, '/api/endfield/gacha/pool-chars')),
      this.client.optional(this.client.get(c, '/api/wiki/activities')),
      this.client.optional(this.client.get(c, '/api/endfield/gacha/global-stats')),
    ])
    return upInfo(pools || {}, acts || [], global || {})
  }
  async sync(b: Binding, mode: 'panel' | 'gacha'): Promise<string> {
    const c = callerFor(b), panel = mode === 'panel'
    const startPath = panel ? '/api/panel/sync' : '/api/endfield/gacha/fetch', statusPath = panel ? '/api/panel/sync/status' : '/api/endfield/gacha/sync/status'
    const signal = AbortSignal.any([this.life.signal, AbortSignal.timeout(90000)])
    try {
      await this.client.post(c, startPath, panel ? undefined : { role_id: b.roleId }, undefined, signal)
      while (!signal.aborted) {
        await sleep(3000, signal)
        const status = await this.client.get(c, statusPath, undefined, signal)
        if (['completed', 'idle', 'done', 'success'].includes(status.status)) {
          let message = `${panel ? '面板' : '抽卡'}同步完成。${status.total ? `共 ${status.total} 项。` : ''}${status.failed_ids?.length ? ` ${status.failed_ids.length} 项失败。` : ''}`
          if (panel) { const a = await this.panels.available(b); message += `\n缓存 ${a.cached.records.length} 名，好友展示 ${a.friend.chars.length} 名。\n` + [...new Set([...a.cached.records.map(ch => ch.name_cn || ch.name), ...a.friend.chars.map(ch => ch.template?.name_cn || ch.template?.name || ch.name)])].filter(Boolean).join('、') }
          return message
        }
        if (['failed', 'error', 'cancelled'].includes(status.status)) throw new Error('同步失败')
      }
      throw new Error('同步超时')
    } catch (e) {
      if (e instanceof ApiError && ['auth', 'aborted'].includes(e.kind)) throw e
      if (this.life.signal.aborted) throw new Error('插件已卸载')
      if (!panel) throw new Error(signal.aborted ? '抽卡同步等待超时，请用「抽卡同步状态」查看后端进度。' : '抽卡同步失败，请稍后重试。')
      const a = await this.panels.available(b)
      const chars = [...a.cached.records, ...a.friend.chars].map(ch => ch.name_cn || ch.name || ch.template?.name_cn || ch.template?.name || ch.template_id).filter(Boolean)
      return chars.length ? `面板同步未完成，已降级读取缓存/好友展示：\n${[...new Set(chars)].join('、')}` : '面板同步未完成，且无可用缓存/好友展示。请将干员放到主页展示。'
    }
  }
  private async analysis(b: Binding): Promise<View> {
    const c = callerFor(b)
    const [info, stats, note, pages] = await Promise.all([
      this.up(c), this.client.optional(this.client.get(c, '/api/endfield/gacha/stats')),
      this.client.optional(this.client.game(c, 'note', b.roleId, b.serverId)),
      Promise.all(poolTypes.map(async ([type]) => [type, await this.client.gachaRecords(c, type)] as const)),
    ])
    const icons: Record<string, string> = {}
    for (const ch of array(note?.chars)) if (ch.name && ch.avatarSqUrl) icons[ch.name] = ch.avatarSqUrl
    const [catalogue, weaponCatalogue] = await Promise.all([
      this.client.optional(this.client.get(c, '/api/endfield/search/chars')),
      this.client.optional(this.client.get(c, '/api/endfield/search/weapons')),
    ])
    for (const ch of array(Array.isArray(catalogue) ? catalogue : catalogue?.chars ?? catalogue?.list)) if (ch.name && (ch.avatarSqUrl || ch.icon)) icons[ch.name] = ch.avatarSqUrl || ch.icon
    for (const weapon of array(Array.isArray(weaponCatalogue) ? weaponCatalogue : weaponCatalogue?.weapons ?? weaponCatalogue?.list)) {
      const name = s(weapon.name || weapon.name_cn || weapon.weapon_name || weapon.weaponName || weapon.item_name)
      const icon = s(weapon.icon || weapon.iconUrl || weapon.icon_url || weapon.avatarSqUrl)
      if (name && icon) icons[name] = icon
    }
    return analysisView(b, Object.fromEntries(pages), stats || {}, info, icons, this.config.timezone)
  }
  async execute(name: string, session: Session, arg?: any): Promise<string | View> {
    const c = sessionCaller(session), tz = this.config.timezone
    if (name === 'help') {
      const groups = [...new Set(commands.map(c => c.group))].map(group => ({ group, list: commands.filter(c => c.group === group).map(c => ({ title: c.alias.join(' / ') + (c.args ? ` ${c.args}` : ''), desc: c.desc, icon: true })) }))
      return { template: 'help/help', data: { helpCfg: { title: '终末地协议终端', subTitle: 'Koishi 原生版 · zmd / endfield' }, helpGroup: groups }, text: helpText() }
    }
    if (['login', 'qr', 'phone', 'skport'].includes(name)) return this.logins.start(session, name === 'login' ? 'auth' : name as 'qr' | 'phone' | 'skport', s(arg))
    if (name === 'cancel') return '当前会话没有进行中的登录。'
    if (name === 'bindings') {
      const bindings = (await this.store.list(c.platform, c.userId)).map((b, i) => ({ index: i + 1, nickname: b.nickname, role_id: b.roleId, server_label: b.serverName, type_label: b.provider, isPrimary: b.primary, created_at: formatTime(b.createdAt, tz) }))
      return { template: 'enduid/bind-list', data: { title: '终末地绑定列表', subtitle: `共 ${bindings.length} 个绑定`, bindings }, text: bindings.map(b => `${b.index}. ${b.nickname}${b.isPrimary ? ' ⭐主账号' : ''} / ${b.server_label} / UID ${b.role_id}`).join('\n') || '暂无绑定。' }
    }
    if (name === 'primary' || name === 'unbind') {
      const rows = await this.store.list(c.platform, c.userId), b = rows[n(arg) - 1]
      if (!Number.isInteger(n(arg)) || n(arg) < 1 || !b) return '绑定序号不正确，请先查看「绑定列表」。'
      if (name === 'primary') { await this.store.setPrimary(b); return `已切换至 ${b.nickname}（${b.serverName}，${b.roleId}）。` }
      await this.client.request(c, 'DELETE', `/api/v1/bindings/${encodeURIComponent(b.backendId)}`, { user_identifier: backendUser(c), client_type: 'bot' })
      await this.store.remove(b); return `已删除绑定 ${b.nickname}。`
    }
    if (name.startsWith('subscribe-') || name.startsWith('unsubscribe-')) {
      const index = n(name.split('-')[1]), type: SubscriptionKind = (['announcement', 'stamina', 'ticket'] as const)[index], target = sessionTarget(session)
      if (!type) throw new Error('未知订阅类型')
      if (name.startsWith('unsubscribe')) { await this.store.unsubscribe(type, target, c.userId); return '已取消订阅。' }
      if (type !== 'announcement') await this.primary(c)
      await this.store.subscribe(type, target, c.userId)
      return type === 'announcement' ? '已订阅公告，从当前时间开始推送。' : '订阅成功，跟随当前主绑定；观察到未满后，下一次满值时通知。通知发送到本会话。'
    }
    if (['announcements', 'announcement-page', 'announcement-detail', 'announcement-latest'].includes(name)) {
      const query = s(arg).trim()
      if (name === 'announcement-latest' || name === 'announcements' && query === '最新') return announcementView(await this.client.get(c, '/api/announcements/latest'), tz)
      // Each user's last viewed page is frozen within this bot and conversation.
      const scope = JSON.stringify([sessionTarget(session), c.userId])
      if (name === 'announcement-detail' || name === 'announcements' && query) {
        let id = query
        if (name === 'announcements' && !Number.isNaN(Number(query))) {
          const index = Number(query)
          if (!Number.isSafeInteger(index) || index < 1) return '公告序号不正确，请输入列表中从 1 开始的整数；按 ID 查询请用「公告详情 <ID>」。'
          const ids = this.announcementLists.get(scope)
          if (!ids) return '请先在当前会话发送「公告」或「公告列表 <页码>」查看列表，再发送「公告 <本页序号>」。'
          if (!ids.length) return '当前公告列表为空，请发送「公告」或「公告列表 <页码>」重新查看。'
          if (index > ids.length) return `公告序号超出范围，当前列表共有 ${ids.length} 条，请输入 1～${ids.length}；按 ID 查询请用「公告详情 <ID>」。`
          id = ids[index - 1]
          if (!id) return '该条公告缺少 ID，请重新查看公告列表后重试。'
        }
        return announcementView(await this.client.get(c, `/api/announcements/${encodeURIComponent(id)}`), tz)
      }
      const page = name === 'announcement-page' ? n(arg, 1) : 1
      const view = announcementListView(await this.client.get(c, '/api/announcements', { page, page_size: 20 }), tz, page)
      this.announcementLists.set(scope, array(view.data.list).map(item => s(item.id)))
      return view
    }
    if (name === 'calendar') return calendarView(await this.client.get(c, '/api/wiki/activities'), tz)
    if (name === 'pools') {
      const raw = await this.client.get(c, '/api/endfield/gacha/pool-chars', { pool_type: arg })
      return array(raw.pools).map(p => `${p.pool_name || p.name} [${p.pool_type}]${p.is_current || p.is_active ? ' 当前' : ''}\nUP：${names(p.up_char_names || p.up_weapon_names || p.up_char_name || p.up_weapon_name || p.up_chars || p.up_weapons).join('、') || '资料未知'}`).join('\n') || '暂无卡池资料。'
    }
    if (name === 'global') {
      const provider = s(arg).includes('国际服') ? 'skport' : '', query = s(arg).replaceAll('国际服', '').trim()
      let raw = await this.client.get(c, '/api/endfield/gacha/global-stats', { pool_period: query, provider })
      let period = query
      if (query && array(raw.stats?.pool_periods).length) {
        const hit = array(raw.stats.pool_periods).find(p => s(p.pool_name).includes(query) || names(p.up_char_names).some(name => name.includes(query)))
        if (!hit) return `未找到包含「${query}」的统计期数。`
        period = hit.pool_name; raw = await this.client.get(c, '/api/endfield/gacha/global-stats', { pool_period: period, provider })
      }
      return globalView(raw, provider, period, tz)
    }
    if (name === 'attendance') {
      const rows = await this.store.list(c.platform, c.userId); if (!rows.length) return '未绑定账号。'
      const out: string[] = []
      for (const b of rows) { if (out.length) await sleep(this.config.signInInterval, this.life.signal); const result = await this.tasks.signOne({ ...b, botId: c.botId }); out.push(`${b.nickname}：${result.message}${!result.success ? `（今日尝试 ${result.attempts}/3；重试间隔至少五分钟）` : ''}`) }
      return out.join('\n')
    }
    const account = await this.account(c), b = { ...account.b, botId: c.botId }, auth = account.c
    const game = (route: string) => this.client.game(auth, route, b.roleId, b.serverId)
    if (name === 'panel') return this.panels.panel(b, s(arg).trim())
    if (name === 'operators') return this.panels.list(b, this.config.operatorListBg)
    if (name === 'panel-sync') return this.sync(b, 'panel')
    if (name === 'gacha-status') { const r = await this.client.get(auth, '/api/endfield/gacha/sync/status'); return `抽卡同步状态：${r.status || '未知'}\n完成 ${r.total ?? r.count ?? '—'}，失败 ${r.failed_ids?.length ?? r.failed ?? 0}` }
    if (name === 'gacha-sync') { await session.send(h.text('正在提交抽卡同步，等待后端完成后生成分析。')); const message = await this.sync(b, 'gacha'); const view = await this.analysis(b); view.text = `${message}\n${view.text}`; return view }
    if (name === 'analysis') return this.analysis(b)
    if (name === 'records') { const page = n(arg, 1); const [raw, stats, info] = await Promise.all([this.client.get(auth, '/api/endfield/gacha/records', { page, limit: 10 }), this.client.get(auth, '/api/endfield/gacha/stats'), this.up(auth)]); return recordView(b, raw, stats, page, info) }
    if (name === 'crisis') {
      const query = s(arg).replace(/(?:指标|词条)/g, '').trim(), full = /指标|词条/.test(s(arg))
      const card = await this.client.game(auth, 'card/detail', b.roleId, b.serverId, { userId: b.roleId }), rows = contracts(card)
      const chosen = pickContract(rows, query) ?? (query ? { id: query, name: query } : undefined)
      if (!chosen?.id) return '当前账号暂无危机合约。'
      const raw = await this.client.game(auth, 'card/crisis-contract', b.roleId, b.serverId, { contractId: chosen.id, userId: b.roleId })
      return crisisView(b, raw, chosen, card, full, tz)
    }
    const primaryRoute = ({ stamina: 'stamina', note: 'note', achievements: 'achieve', spaceship: 'spaceship', area: 'domain' } as Record<string, string>)[name]
    if (!primaryRoute) throw new Error('未知指令')
    const raw = await game(primaryRoute)
    const note = name === 'note' ? raw : await this.client.optional(game('note')) || {}
    if (name === 'stamina') return staminaView(b, raw, note, tz)
    if (name === 'note') return noteView(b, raw, await this.client.optional(game('stamina')) || {}, tz)
    if (name === 'achievements') return achievementView(b, raw, note, tz)
    if (name === 'spaceship') return spaceshipView(b, raw, note)
    return areaView(b, raw, note)
  }
  private register() {
    this.ctx.command('endfield', '终末地协议终端').action(({ session }) => session ? this.safe('help', session) : '')
    for (const c of commands) {
      const command = this.ctx.command(`endfield.${c.name}${c.args ? ' ' + c.args : ''}`, c.desc)
      for (const alias of c.alias) command.alias(alias)
      command.action(({ session }, arg) => session ? this.safe(c.name, session, arg) : '')
    }
    this.ctx.middleware(async (session, next) => {
      const match = (session.stripped?.content || session.content || '').trim().match(/^\*?(?:终末地)?\s*(.+?)\s*(?:终末地)?面板$/)
      if (!match || /^(同步|绑定|理智|便签|签到|日历|公告|菜单|帮助|干员)$/.test(match[1].trim())) return next()
      const query = match[1].trim()
      const c = sessionCaller(session), b = await this.store.primary(c.platform, c.userId)
      if (!b) return next()
      let catalogue: Data | undefined
      try { catalogue = await this.client.optional(this.client.get({ ...c, token: b.token }, '/api/endfield/search/chars')) }
      catch (e) { return h.text(e instanceof Error ? e.message : '角色名称查询失败').toString() }
      const chars = array(Array.isArray(catalogue) ? catalogue : catalogue?.chars ?? catalogue?.list)
      if (!chars.some(ch => ch.name === query || ch.name_cn === query || array<string>(ch.aliases).includes(query))) return next()
      return this.safe('panel', session, query)
    })
  }
  async safe(name: string, session: Session, arg?: any): Promise<string> {
    try {
      if (this.config.commandReply.trim()) await session.send(h.text(this.config.commandReply))
      return await this.respond(await this.execute(name, session, arg))
    }
    catch (error) { return h.text(error instanceof ApiError ? error.message : error instanceof Error ? error.message : '查询失败，请稍后重试。').toString() }
  }
}
export function apply(ctx: Context, config: Config) { return new Endfield(ctx, { ...defaults, ...config }) }
