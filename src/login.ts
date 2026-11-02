import { h, type Context, type Session } from 'koishi'
import { ApiError, EndfieldClient } from './client'
import type { Config } from './config'
import { sleep } from './lifecycle'
import { key, Store } from './store'
import { array, backendUser, number, string, type Binding, type Caller, type Data, type LoginResult, type Provider, type Role } from './types'

interface Flow { controller: AbortController; channel: string; botId: string; reply?: (text: string) => void }
export const sessionCaller = (s: Session): Caller => ({ platform: s.platform, userId: s.userId!, botId: s.selfId })
export class Logins {
  private flows = new Map<string, Flow>()
  constructor(ctx: Context, readonly client: EndfieldClient, readonly store: Store, readonly config: Config, readonly lifetime: AbortSignal) {
    ctx.middleware(async (s, next) => {
      const f = this.flows.get(key(s.platform, s.userId))
      if (!f || f.channel !== s.channelId || s.selfId !== f.botId) return next()
      const text = (s.content ?? '').trim()
      if (/^(?:endfield[.\s])?(?:取消登录|取消)$/.test(text)) { f.controller.abort(new Error('已取消登录')); return }
      if (f.reply) { f.reply(text); return }
      return next()
    }, true)
  }
  close() { for (const f of this.flows.values()) f.controller.abort(); this.flows.clear() }
  async ask(s: Session, f: Flow, signal: AbortSignal, prompt: string): Promise<string> {
    signal.throwIfAborted()
    // Install waiter before sending the prompt, so a fast response cannot be lost.
    const promise = new Promise<string>((resolve, reject) => {
      const abort = () => { f.reply = undefined; reject(new Error(f.controller.signal.aborted ? '已取消登录' : '登录超时或插件已卸载')) }
      signal.addEventListener('abort', abort, { once: true })
      f.reply = value => { f.reply = undefined; signal.removeEventListener('abort', abort); resolve(value) }
    })
    // Consume rejection even if a transport error occurs while sending.
    promise.catch(() => {})
    await s.send(prompt)
    return promise
  }
  async start(s: Session, mode: 'auth' | 'qr' | 'phone' | 'skport', phone = ''): Promise<string> {
    if (!s.userId) return '无法识别用户。'
    if ((mode === 'phone' || mode === 'skport') && !s.isDirect) return '手机验证码及国际服密码登录请在私聊中进行。'
    if (!this.config.apiKey) return '请先在插件配置中填写协议终端 API Key。'
    const owner = key(s.platform, s.userId)
    if (this.flows.has(owner)) return '已有登录正在进行，请完成或发送「取消登录」。'
    const f: Flow & { botId: string } = { controller: new AbortController(), channel: s.channelId!, botId: s.selfId }
    this.flows.set(owner, f)
    const signal = AbortSignal.any([this.lifetime, f.controller.signal, AbortSignal.timeout(this.config.loginTimeout)])
    const c = sessionCaller(s)
    const recalls: string[] = []
    try {
      let login: LoginResult
      if (mode === 'auth' || mode === 'qr') {
        const initial = mode === 'auth'
          ? await this.client.post(c, '/api/v1/authorization/requests', { client_id: backendUser(c), client_name: this.config.authClientName, client_type: 'bot', scopes: ['user_info', 'binding_info', 'game_data', 'attendance'] }, undefined, signal)
          : await this.client.get(c, '/login/endfield/qr', undefined, signal)
        if (mode === 'auth' && (!initial.request_id || !initial.auth_url)) throw new Error('授权服务未返回请求 ID 或链接。')
        if (mode === 'qr' && (!initial.framework_token || !initial.qrcode)) throw new Error('二维码服务未返回有效二维码。')
        let content: string
        if (mode === 'auth') {
          const url = new URL(initial.auth_url, this.config.authFrontendUrl)
          if (url.protocol !== 'https:' && url.origin !== new URL(this.config.authFrontendUrl).origin) throw new Error('授权链接协议异常。')
          content = `请在网页中完成授权：\n${url.href}\n发送「取消登录」退出。`
        } else {
          if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(initial.qrcode)) throw new Error('二维码格式异常。')
          content = h.image(initial.qrcode).toString() + '请使用森空岛 App 扫码。发送「取消登录」退出。'
        }
        recalls.push(...await s.send(content))
        login = await this.poll(c, mode, initial, signal)
      } else if (mode === 'phone') {
        if (!/^1\d{10}$/.test(phone)) phone = await this.ask(s, f, signal, '请输入 11 位手机号（发送「取消」退出）：')
        if (!/^1\d{10}$/.test(phone)) throw new Error('手机号格式不正确。')
        try { await this.client.post(c, '/login/endfield/phone/send', { phone }, undefined, signal) }
        catch (e) { if (e instanceof ApiError && e.kind === 'business') throw new Error('后端当前不支持手机验证码登录或发送失败，请使用网页授权或扫码绑定。'); throw e }
        const code = await this.ask(s, f, signal, '验证码已发送，请输入 6 位验证码（仅用于本次验证，不保存）：')
        if (!/^\d{6}$/.test(code)) throw new Error('验证码必须为 6 位数字。')
        login = await this.client.post<LoginResult>(c, '/login/endfield/phone/verify', { phone, code }, undefined, signal)
      } else {
        const email = await this.ask(s, f, signal, '请输入国际服 skport 邮箱（发送「取消」退出）：')
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('邮箱格式不正确。')
        const password = await this.ask(s, f, signal, '请输入密码（仅用于本次登录，不保存或记录；验证后请自行撤回密码消息）：')
        login = await this.client.post<LoginResult>(c, '/login/skport/password', { email, password }, undefined, signal)
      }
      if (!login.framework_token) throw new Error('后端未返回授权令牌，未创建绑定。')
      const roles = array<Role>(login.available_roles)
      let role = roles.find(r => r.is_default) ?? roles[0]
      if (roles.length > 1) {
        const answer = await this.ask(s, f, signal, roles.map((r, i) => `${i + 1}. ${r.nickname} / ${r.server_name || r.channel_name || r.server_id} / ${r.role_id}`).join('\n') + '\n请选择本次绑定的角色序号：')
        if (!/^\d+$/.test(answer) || !roles[Number(answer) - 1]) throw new Error('角色序号不正确。')
        role = roles[Number(answer) - 1]
      }
      const provider: Provider = mode === 'skport' || login.provider === 'skport' || role?.provider === 'skport' ? 'skport' : 'skland'
      const body: Data = { framework_token: login.framework_token, user_identifier: backendUser(c), client_type: 'bot', client_id: `bot-${backendUser(c)}`, is_primary: true, provider }
      for (const field of ['role_id', 'server_id', 'nickname', 'skland_uid', 'channel_name', 'server_name', 'level']) if (role?.[field as keyof Role] !== undefined) body[field] = role[field as keyof Role]
      const created = await this.client.post(c, '/api/v1/bindings', body, undefined, signal)
      signal.throwIfAborted()
      const b: Binding = {
        id: '', platform: c.platform, userId: c.userId, botId: c.botId, provider,
        serverId: number(created.server_id ?? role?.server_id, 1), roleId: string(created.role_id ?? role?.role_id),
        backendId: string(created.id ?? created.binding_id), token: login.framework_token,
        nickname: string(created.nickname || role?.nickname, '未知'),
        serverName: string(created.server_name || created.channel_name || role?.server_name || role?.channel_name, provider === 'skport' ? '国际服' : '国服'), primary: true, createdAt: Date.now(),
      }
      if (!b.roleId || !b.backendId) throw new Error('后端绑定缺少角色 ID 或绑定 ID，请在网页检查后重新绑定。')
      b.id = key(b.platform, b.userId, b.provider, b.serverId, b.roleId)
      await this.store.save(b)
      return `绑定成功！${b.nickname}（${b.serverName}，UID ${b.roleId}）。现有 ${(await this.store.list(c.platform, c.userId)).length} 个绑定。`
    } catch (e) {
      if (f.controller.signal.aborted) return '已取消登录。'
      if (signal.aborted) return this.lifetime.aborted ? '插件已卸载，登录终止。' : '登录超时，请重新发起。'
      return e instanceof Error ? e.message : '登录失败，请重新发起。'
    } finally {
      this.flows.delete(owner)
      f.controller.abort()
      await Promise.allSettled(recalls.map(async id => { try { await s.bot.deleteMessage?.(s.channelId!, id) } catch {} }))
    }
  }
  async poll(c: Caller, mode: 'auth' | 'qr', initial: Data, signal: AbortSignal): Promise<LoginResult> {
    while (!signal.aborted) {
      await sleep(2000, signal)
      let state: Data
      try { state = await this.client.get(c, mode === 'auth' ? `/api/v1/authorization/requests/${encodeURIComponent(initial.request_id)}/status` : '/login/endfield/qr/status', mode === 'qr' ? { framework_token: initial.framework_token } : undefined, signal) }
      catch (e) {
        if (e instanceof ApiError && !signal.aborted && (e.kind === 'network' || mode === 'qr' && e.kind === 'business' && e.message.includes('等待扫码'))) continue
        throw e
      }
      if (['rejected', 'denied'].includes(state.status)) throw new Error('授权已被拒绝。')
      if (['expired', 'failed', 'cancelled', 'canceled'].includes(state.status)) throw new Error('授权已过期、取消或失败，请重新发起。')
      if (mode === 'auth' && ['used', 'approved'].includes(state.status) && state.framework_token) return state as LoginResult
      if (mode === 'qr' && state.status === 'done') return this.client.post<LoginResult>(c, '/login/endfield/qr/confirm', { framework_token: state.framework_token || initial.framework_token }, undefined, signal)
    }
    throw new Error('登录超时。')
  }
}
