import { describe, expect, it, vi } from 'vitest'
import { EndfieldClient, ApiError, unwrap } from '../src/client'
import { defaults } from '../src/config'
import { backendUser, type Caller } from '../src/types'
const c: Caller = { platform: 'onebot', userId: '123', botId: '456', token: 'token-a' }
describe('backend protocol', () => {
  it('unwraps supported nested envelopes and preserves empty collections', () => {
    expect(unwrap({ code: 0, data: { data: { detail: { x: 1 } } } })).toEqual({ detail: { x: 1 } })
    expect(unwrap({ code: 0, data: [] })).toEqual([])
    expect(() => unwrap({ code: 8, message: '扫码会话已过期' })).toThrow('后端业务请求失败（8）：扫码会话已过期')
    expect(() => unwrap({ code: 0, data: null })).toThrow('暂无数据')
  })
  it('keeps parallel caller, token and parameter spelling isolated', async () => {
    const calls: { url: URL; headers: Headers; body?: string }[] = []
    const fetcher = vi.fn(async (input, init) => { calls.push({ url: new URL(String(input)), headers: new Headers(init?.headers), body: init?.body as string }); await new Promise(r => setTimeout(r, 2)); return new Response('{"code":0,"data":{}}') })
    const api = new EndfieldClient({ ...defaults, apiKey: 'key' }, new AbortController().signal, undefined, fetcher as typeof fetch)
    await Promise.all([api.game(c, 'card/char', 'role-a', 1, { instId: 'instance-a' }), api.game({ ...c, userId: '987', botId: '654', token: 'token-b' }, 'card/char', 'role-b', 2, { instId: 'instance-b' })])
    expect(calls[0].headers.get('platform_id')).toBe('123'); expect(calls[1].headers.get('platform_id')).toBe('987')
    expect(calls.map(x => x.headers.get('X-Framework-Token'))).toEqual(['token-a', 'token-b'])
    expect(calls[0].url.searchParams.get('instId')).toBe('instance-a')
    expect(calls[0].url.searchParams.get('roleId')).toBe('role-a')
    await api.post(c, '/api/endfield/attendance', undefined, { role_id: 'role-a', server_id: 1 })
    expect(calls[2].url.searchParams.get('role_id')).toBe('role-a'); expect(calls[2].body).toBeUndefined()
    expect(backendUser({ ...c, platform: 'discord' })).toBe('discord:123')
  })
  it('only invalid framework-token errors remove associated bindings', async () => {
    const invalid = vi.fn(async () => {})
    const response = (message: string) => new Response(JSON.stringify({ message }), { status: 403 })
    const fetcher = vi.fn().mockResolvedValueOnce(response('API key rejected')).mockResolvedValueOnce(response('invalid framework token'))
    const api = new EndfieldClient(defaults, new AbortController().signal, invalid, fetcher)
    await expect(api.get(c, '/test')).rejects.toMatchObject({ kind: 'business' }); expect(invalid).not.toHaveBeenCalled()
    await expect(api.get(c, '/test')).rejects.toMatchObject({ kind: 'auth' }); expect(invalid).toHaveBeenCalledExactlyOnceWith('token-a')
  })
  it('marks pagination failure/repeated pages incomplete instead of silently returning full stats', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { records: [{ seq_id: '1' }], pages: 2, total: 2 } }))).mockRejectedValueOnce(new Error('network'))
    const api = new EndfieldClient(defaults, new AbortController().signal, undefined, fetcher)
    expect(await api.gachaRecords(c)).toMatchObject({ records: [{ seq_id: '1' }], complete: false, pages: 1 })
  })
  it('network error and unload never disclose request credentials', async () => {
    const controller = new AbortController(); const api = new EndfieldClient(defaults, controller.signal, undefined, (async () => { throw Error('password=secret') }) as typeof fetch)
    await expect(api.post(c, '/login/skport/password', { password: 'secret' })).rejects.toMatchObject({ kind: 'network', message: '后端网络请求失败' })
    controller.abort(); await expect(api.get(c, '/x')).rejects.toMatchObject({ kind: 'aborted' })
  })
})
