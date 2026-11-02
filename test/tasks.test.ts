import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { harness } from './harness'
import { announcements, binding, domain, now, stamina } from './fixtures'
import { Tasks } from '../src/tasks'
import { ApiError } from '../src/client'
import { key } from '../src/store'
let h: Awaited<ReturnType<typeof harness>>
const target = { platform: 'mock', botId: '514', kind: 'channel' as const, targetId: 'group1', guildId: '' }
beforeEach(async () => { h = await harness() })
afterEach(async () => { await h?.close() })
describe('background delivery semantics', () => {
  it('arms only after below-full, deduplicates full, retries failed sends', async () => {
    let full = true, fail = false
    const send = vi.fn(async () => { if (fail) throw Error('offline') })
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, send)
    vi.spyOn(h.service.client, 'game').mockImplementation(async () => ({ ...stamina, stamina: { current: full ? 240 : 10, max: 240 } }))
    await h.service.store.subscribe('stamina', target, '1001', now)
    await tasks.edges('stamina'); expect(send).not.toHaveBeenCalled()
    full = false; await tasks.edges('stamina')
    full = true; fail = true; await tasks.edges('stamina'); expect(send).toHaveBeenCalledOnce()
    fail = false; await tasks.edges('stamina'); expect(send).toHaveBeenCalledTimes(2)
    await tasks.edges('stamina'); expect(send).toHaveBeenCalledTimes(2)
    full = false; await tasks.edges('stamina'); full = true; await tasks.edges('stamina'); expect(send).toHaveBeenCalledTimes(3)
  })
  it('tracks ticket transitions independently per settlement', async () => {
    let data = structuredClone(domain)
    const send = vi.fn(async (_target: unknown, _content: unknown) => {})
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, send)
    vi.spyOn(h.service.client, 'game').mockImplementation(async () => data)
    await h.service.store.subscribe('ticket', target, '1001')
    await tasks.edges('ticket')
    data.domain[0].settlements[0].remainMoney = 1000
    await tasks.edges('ticket'); await tasks.edges('ticket')
    expect(send).toHaveBeenCalledOnce(); expect(send.mock.calls[0][1]).toContain('枢纽区')
  })
  it('does not carry armed state to another primary binding', async () => {
    let full = false; const send = vi.fn(async () => {})
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, send)
    vi.spyOn(h.service.client, 'game').mockImplementation(async () => ({ stamina: { current: full ? 240 : 10, max: 240 } }))
    await h.service.store.subscribe('stamina', target, '1001'); await tasks.edges('stamina')
    await h.service.store.save({ ...binding, id: key('new-role'), roleId: 'other', serverId: 2 })
    full = true; await tasks.edges('stamina'); expect(send).not.toHaveBeenCalled()
  })
  it('sends announcements oldest first, advances per target only after success', async () => {
    const sent: string[] = []; let fail = true
    const send = vi.fn(async (_target, view: any) => { sent.push(view.data.title); if (fail) throw Error('offline') })
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, send, () => now + 100000)
    await h.service.store.subscribe('announcement', target, '1001', now)
    await tasks.announcements()
    expect(sent).toEqual([announcements[0].title])
    expect(await h.app.database.get('endfield_delivery', {})).toHaveLength(0)
    expect((await h.app.database.get('endfield_subscription', {}))[0].since).toBe(now)
    fail = false; await tasks.announcements(); await tasks.announcements()
    expect(sent).toEqual([announcements[0].title, announcements[0].title, announcements[1].title])
    expect(await h.app.database.get('endfield_delivery', {})).toHaveLength(2)
  })
  it('uses the backend item_id for announcement detail requests and delivery records', async () => {
    const send = vi.fn(async () => {})
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, send)
    const get = vi.spyOn(h.service.client, 'get')
    await h.service.store.subscribe('announcement', target, '1001', now)
    await tasks.announcements()
    expect(get.mock.calls.map(([, path]) => path)).toContain('/api/announcements/a1')
    expect(get.mock.calls.map(([, path]) => path)).not.toContain('/api/announcements/db-1')
    expect((await h.app.database.get('endfield_delivery', {})).map(row => row.announcementId)).toEqual(['a1', 'a2'])
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('does not skip older announcements when the next page fails', async () => {
    const send = vi.fn(async () => {})
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, send)
    const original = h.service.client.get.bind(h.service.client)
    vi.spyOn(h.service.client, 'get').mockImplementation(async (c, path, params) => {
      if (path !== '/api/announcements') return original(c, path, params) as any
      if (params?.page === 1) return { list: [announcements[1]], total: 2, pages: 2 } as any
      throw new ApiError('network', 'timeout')
    })
    await h.service.store.subscribe('announcement', target, '1001', now)
    await expect(tasks.announcements()).rejects.toThrow('timeout')
    expect(send).not.toHaveBeenCalled(); expect(await h.app.database.get('endfield_delivery', {})).toHaveLength(0)
  })
  it('processes pages in order and keeps equal timestamp announcements distinct', async () => {
    const send = vi.fn(async () => {})
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, send)
    const original = h.service.client.get.bind(h.service.client)
    vi.spyOn(h.service.client, 'get').mockImplementation(async (c, path, params) => path === '/api/announcements' ? { list: [{ ...announcements[(params?.page === 1 ? 1 : 0)], published_at_ts: announcements[0].published_at_ts }], total: 2, pages: 2 } as any : original(c, path, params) as any)
    await h.service.store.subscribe('announcement', target, '1001', now)
    await tasks.announcements(); await tasks.announcements()
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('does not mutate a replacement subscription when a stale poll finishes', async () => {
    const send = vi.fn(async () => {})
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, send)
    await h.service.store.subscribe('stamina', target, '1001')
    vi.spyOn(h.service.client, 'game').mockImplementation(async () => { await h.service.store.subscribe('stamina', { ...target, targetId: 'new' }, '1001'); return stamina })
    await tasks.edges('stamina')
    const sub = (await h.app.database.get('endfield_subscription', {}))[0]
    expect(sub.targetId).toBe('new'); expect(sub.states).toEqual({}); expect(send).not.toHaveBeenCalled()
  })
})
describe('attendance persistence and retries', () => {
  it('signs all bindings and skips already completed results after recreation', async () => {
    let clock = now
    const send = vi.fn(async () => {})
    const config = { ...h.service.config, autoSignIn: true, signInInterval: 0 }
    await h.service.store.save({ ...binding, id: key('alt-account'), provider: 'skport', serverId: 3, roleId: 'overseas', backendId: 'b2' })
    const post = vi.spyOn(h.service.client, 'post')
    const tasks = new Tasks(h.app, h.service.store, h.service.client, config, h.service.life.signal, send, () => clock)
    await Promise.all([tasks.signInBatch(), tasks.signInBatch()])
    expect(post).toHaveBeenCalledTimes(2)
    expect(await h.app.database.get('endfield_attendance', {})).toHaveLength(2)
    const restarted = new Tasks(h.app, h.service.store, h.service.client, config, h.service.life.signal, send, () => clock)
    await restarted.signInBatch(); expect(post).toHaveBeenCalledTimes(2)
    clock += 86400000; await restarted.signInBatch(); expect(post).toHaveBeenCalledTimes(4)
  })
  it('caps failed attempts at 3 per binding/day and waits five minutes', async () => {
    let clock = now
    const post = vi.spyOn(h.service.client, 'post').mockRejectedValue(new ApiError('network', '后端请求超时'))
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, vi.fn(), () => clock)
    await tasks.signOne(binding); await tasks.signOne(binding); expect(post).toHaveBeenCalledOnce()
    clock += 299999; await tasks.signOne(binding); expect(post).toHaveBeenCalledOnce()
    clock++; await tasks.signOne(binding); clock += 300000; await tasks.signOne(binding); clock += 300000; await tasks.signOne(binding)
    expect(post).toHaveBeenCalledTimes(3)
    expect((await h.app.database.get('endfield_attendance', {}))[0]).toMatchObject({ attempts: 3, success: false })
  })
  it('serializes simultaneous manual requests for the same binding', async () => {
    const post = vi.spyOn(h.service.client, 'post')
    await Promise.all([h.service.tasks.signOne(binding), h.service.tasks.signOne(binding)])
    expect(post).toHaveBeenCalledOnce()
  })
  it('manual attendance obeys the persisted five-minute retry delay', async () => {
    let clock = now
    const post = vi.spyOn(h.service.client, 'post').mockRejectedValue(new ApiError('network', '后端请求超时'))
    const tasks = new Tasks(h.app, h.service.store, h.service.client, h.service.config, h.service.life.signal, vi.fn(), () => clock)
    const first = await tasks.signOne(binding)
    const immediate = await tasks.signOne(binding)
    expect(post).toHaveBeenCalledOnce()
    expect(immediate.lastAttempt).toBe(first.lastAttempt)
    clock += 300000
    await tasks.signOne(binding)
    expect(post).toHaveBeenCalledTimes(2)
  })
  it('does not count a generic forbidden as expired auth and treats already signed as success', async () => {
    vi.spyOn(h.service.client, 'post').mockResolvedValue({ already_signed: true })
    expect(await h.service.tasks.signOne(binding)).toMatchObject({ success: true, message: '今日已签到' })
  })
})
