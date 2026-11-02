import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { harness } from './harness'
import { binding, mockTransport } from './fixtures'
import type { Session } from 'koishi'
let h: Awaited<ReturnType<typeof harness>>
beforeEach(async () => { h = await harness() })
afterEach(async () => { vi.useRealTimers(); await h?.close() })
function loginTransport(state = 'approved', onRequest?: (path: string, init: RequestInit) => void, qrWaitScans = 0): typeof fetch {
  const fallback = mockTransport()
  return (async (url: any, init: RequestInit = {}) => {
    const requestUrl = new URL(String(url))
    const p = requestUrl.pathname
    onRequest?.(p, init)
    let data: any
    if (p === '/api/v1/authorization/requests') data = { request_id: 'auth-1', auth_url: '/auth/fixture' }
    else if (p.endsWith('/auth-1/status')) data = { status: state, framework_token: 'new-token', available_roles: [{ role_id: '12345', server_id: 1, nickname: '新绑定', is_default: true }] }
    else if (p === '/login/endfield/qr') data = { framework_token: 'qr-ticket', qrcode: 'data:image/png;base64,aGVsbG8=' }
    else if (p === '/login/endfield/qr/status') {
      if (qrWaitScans > 0) { qrWaitScans--; return new Response('{"code":1,"message":"等待扫码"}') }
      data = { status: state === 'approved' ? 'done' : state, framework_token: 'qr-approved-ticket' }
    }
    else if (p === '/login/endfield/qr/confirm' || p === '/login/skport/password' || p === '/login/endfield/phone/verify') data = { framework_token: 'new-token', available_roles: [{ role_id: '12345', server_id: 1, nickname: '新绑定' }] }
    else if (p === '/login/endfield/phone/send') return new Response('{"code":501,"message":"unsupported"}', { status: 501 })
    else return fallback(url, init)
    return new Response(JSON.stringify({ code: 0, data }))
  }) as typeof fetch
}
async function setup(state = 'approved') { await h.close(); h = await harness({}, loginTransport(state)); return h }
describe('login branches', () => {
  it.each(['auth', 'qr'] as const)('%s creates a binding despite failed message recall', async mode => {
    await setup(); const session = h.session(); vi.spyOn(session, 'send').mockResolvedValue(['sent-1']); session.bot.deleteMessage = vi.fn().mockRejectedValue(Error('unsupported'))
    vi.useFakeTimers()
    const result = h.service.logins.start(session, mode)
    await vi.advanceTimersByTimeAsync(2100)
    expect(await result).toContain('绑定成功')
    expect((await h.service.store.primary('mock', '1001'))?.token).toBe('new-token')
  })
  it('confirms QR login with the framework token only, matching the web flow', async () => {
    const calls: { path: string; body?: string }[] = []
    await h.close()
    h = await harness({}, loginTransport('approved', (path, init) => calls.push({ path, body: init.body as string | undefined })))
    const session = h.session()
    vi.spyOn(session, 'send').mockResolvedValue([])
    vi.useFakeTimers()
    const result = h.service.logins.start(session, 'qr')
    await vi.advanceTimersByTimeAsync(2100)
    expect(await result).toContain('绑定成功')
    const confirm = calls.find(call => call.path === '/login/endfield/qr/confirm')
    expect(confirm?.body).toBe(JSON.stringify({ framework_token: 'qr-approved-ticket' }))
  })
  it('keeps the QR message while the backend reports waiting for a scan', async () => {
    await h.close()
    h = await harness({}, loginTransport('approved', undefined, 1))
    const recall = vi.fn().mockResolvedValue(undefined)
    const session = {
      platform: 'mock', userId: '1001', channelId: 'private:1001', selfId: '514', isDirect: true,
      send: async () => ['qr-message'], bot: { deleteMessage: recall },
    } as unknown as Session
    vi.useFakeTimers()

    let settled = false
    const result = h.service.logins.start(session, 'qr').then(value => { settled = true; return value })
    await vi.advanceTimersByTimeAsync(2000)
    expect(settled).toBe(false)
    expect(recall).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(2000)
    expect(await result).toContain('绑定成功')
    expect(recall).toHaveBeenCalledWith(session.channelId, 'qr-message')
  })
  it.each(['rejected', 'expired', 'failed'])("keeps the %s branch without saving a token", async state => {
    await setup(state); const session = h.session(); vi.spyOn(session, 'send').mockResolvedValue([])
    vi.useFakeTimers(); const result = h.service.logins.start(session, 'auth'); await vi.advanceTimersByTimeAsync(2100)
    expect(await result).toMatch(/拒绝|过期|失败/)
    expect((await h.service.store.primary('mock', '1001'))?.token).toBe(binding.token)
  })
  it('has a total deadline and does not reset it after each poll', async () => {
    await h.close(); h = await harness({ loginTimeout: 50 }, loginTransport('pending'))
    const session = h.session(); vi.spyOn(session, 'send').mockResolvedValue([])
    expect(await h.service.logins.start(session, 'auth')).toContain('超时')
  })
  it('expires an unattended QR login at the default deadline and recalls its message', async () => {
    await setup('pending')
    const recall = vi.fn().mockResolvedValue(undefined)
    const session = {
      platform: 'mock', userId: '1001', channelId: 'private:1001', selfId: '514', isDirect: true,
      send: async () => ['qr-message'], bot: { deleteMessage: recall },
    } as unknown as Session
    vi.useFakeTimers()
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('The operation timed out', 'TimeoutError')), ms)
      return controller.signal
    })

    try {
      let settled = false
      const result = h.service.logins.start(session, 'qr').then(value => { settled = true; return value })
      await vi.advanceTimersByTimeAsync(95_000)

      expect(timeout).toHaveBeenCalledWith(95_000)
      expect(settled).toBe(true)
      expect(await result).toContain('超时')
      expect(recall).toHaveBeenCalledWith(session.channelId, 'qr-message')
      expect((await h.service.store.primary('mock', '1001'))?.token).toBe(binding.token)
    } finally {
      timeout.mockRestore()
    }
  })
  it('rejects duplicate starts and cancels through the Koishi conversation middleware', async () => {
    await setup('pending'); const session = h.session(); vi.spyOn(session, 'send').mockResolvedValue([])
    const result = h.service.logins.start(session, 'auth')
    expect(await h.service.logins.start(session, 'auth')).toContain('已有登录')
    await h.client.receive('取消登录')
    expect(await result).toContain('取消')
  })
  it('does not store or log international password', async () => {
    await setup(); const session = h.session(); vi.spyOn(session, 'send').mockResolvedValue([])
    vi.spyOn(h.service.logins, 'ask').mockResolvedValueOnce('test@example.invalid').mockResolvedValueOnce('secret-test-password')
    expect(await h.service.logins.start(session, 'skport')).toContain('绑定成功')
    const saved = JSON.stringify(await h.app.database.get('endfield_binding', {}))
    expect(saved).not.toContain('secret-test-password'); expect(saved).not.toContain('test@example.invalid')
    expect((await h.service.store.primary('mock', '1001'))?.provider).toBe('skport')
  })
  it('reports unsupported phone backend rather than pretending a code was sent', async () => {
    await setup(); const session = h.session(); const send = vi.spyOn(session, 'send').mockResolvedValue([])
    expect(await h.service.logins.start(session, 'phone', '13800138000')).toContain('不支持')
    expect(send).not.toHaveBeenCalled()
  })
  it('selects a role explicitly when multiple servers are returned', async () => {
    const session = h.session(); vi.spyOn(session, 'send').mockResolvedValue([])
    const original = h.service.client.post.bind(h.service.client)
    vi.spyOn(h.service.client, 'post').mockImplementation(async (c, path, body, params, signal) => path === '/login/skport/password' ? { framework_token: 'multi', available_roles: [{ role_id: 'cn', server_id: 1 }, { role_id: 'global', server_id: 3 }] } as any : path === '/api/v1/bindings' ? { id: 'selected', role_id: body?.role_id, server_id: body?.server_id } as any : original(c, path, body, params, signal))
    vi.spyOn(h.service.logins, 'ask').mockResolvedValueOnce('test@example.invalid').mockResolvedValueOnce('secret').mockResolvedValueOnce('2')
    expect(await h.service.logins.start(session, 'skport')).toContain('绑定成功')
    expect(await h.service.store.primary('mock', '1001')).toMatchObject({ provider: 'skport', roleId: 'global', serverId: 3 })
  })
  it('unload aborts a pending login before saving a binding', async () => {
    await setup('pending'); const session = h.session(); vi.spyOn(session, 'send').mockResolvedValue([])
    const result = h.service.logins.start(session, 'auth'); h.service.life.close()
    expect(await result).toMatch(/卸载|终止/)
  })
})
