import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from 'koishi'
import { harness } from './harness'
import type { Data, View } from '../src/types'

let h: Awaited<ReturnType<typeof harness>>
let pages: Record<number, Data[]>
let paths: string[]

beforeEach(async () => {
  h = await harness()
  pages = {
    1: [{ id: 'db-first-one', item_id: 'first/one', title: '第一页第一条' }, { id: 'db-first-two', item_id: '7351', title: '第一页第二条' }],
    2: [{ id: 'db-second-one', item_id: 'second-one', title: '第二页第一条' }, { id: 'db-second-two', item_id: 'second-two', title: '第二页第二条' }],
    3: [],
  }
  paths = []
  vi.spyOn(h.service.client, 'get').mockImplementation(async (_caller, path, params) => {
    paths.push(path)
    if (path === '/api/announcements') return { list: pages[Number(params?.page ?? 1)], total: 4 } as any
    if (path === '/api/announcements/latest') return { id: 'latest', title: '最新公告' } as any
    if (path.startsWith('/api/announcements/')) return { id: decodeURIComponent(path.slice('/api/announcements/'.length)), title: '公告正文' } as any
    throw new Error('Unexpected route: ' + path)
  })
})
afterEach(async () => { await h?.close() })

describe('announcement list indices', () => {
  it('maps the displayed row to its ID and encodes the detail route', async () => {
    const list = await h.service.execute('announcements', h.session()) as View
    expect(list.data.list.map((item: Data) => item.index)).toEqual([1, 2])
    expect(list.data.list.map((item: Data) => item.id)).toEqual(['first/one', '7351'])
    expect(list.text).toContain('ID：first/one')
    expect(list.text).toContain('1. 第一页第一条')
    expect(list.text).toContain('2. 第一页第二条')
    expect(list.text).toContain('公告 <本页序号>')
    expect(h.service.renderer.compile(list)).toContain('本页序号')
    await h.service.execute('announcements', h.session(), '1')
    expect(paths.at(-1)).toBe('/api/announcements/first%2Fone')
    await h.service.execute('announcements', h.session(), '2')
    expect(paths.at(-1)).toBe('/api/announcements/7351')
  })

  it('uses the last viewed page and resets numbering on each page', async () => {
    await h.service.execute('announcements', h.session())
    const list = await h.service.execute('announcement-page', h.session(), 2) as View
    expect(list.data.list[0]).toMatchObject({ index: 1, id: 'second-one' })
    await h.service.execute('announcements', h.session(), '1')
    expect(paths.at(-1)).toBe('/api/announcements/second-one')
    await h.service.execute('announcements', h.session())
    await h.service.execute('announcements', h.session(), '1')
    expect(paths.at(-1)).toBe('/api/announcements/first%2Fone')
  })

  it('freezes the viewed IDs when new announcements change the backend list', async () => {
    await h.service.execute('announcements', h.session())
    pages[1].unshift({ id: 'newest', title: '新发布' })
    pages[1][1].item_id = 'changed-id'
    await h.service.execute('announcements', h.session(), '1')
    expect(paths).toEqual(['/api/announcements', '/api/announcements/first%2Fone'])
  })

  it('keeps different users in the same group on their own viewed page', async () => {
    await h.service.execute('announcements', h.session('1001', 'group1'))
    await h.service.execute('announcement-page', h.session('1002', 'group1'), 2)
    await h.service.execute('announcements', h.session('1001', 'group1'), '1')
    expect(paths.at(-1)).toBe('/api/announcements/first%2Fone')
    await h.service.execute('announcements', h.session('1002', 'group1'), '1')
    expect(paths.at(-1)).toBe('/api/announcements/second-one')
  })

  it('keeps private chats and group conversations separate', async () => {
    await h.service.execute('announcements', h.session())
    await h.service.execute('announcement-page', h.session('1001', 'group1'), 2)
    await h.service.execute('announcements', h.session(), '1')
    expect(paths.at(-1)).toBe('/api/announcements/first%2Fone')
    await h.service.execute('announcements', h.session('1001', 'group1'), '1')
    expect(paths.at(-1)).toBe('/api/announcements/second-one')
    expect(await h.service.execute('announcements', h.session('1001', 'group2'), '1')).toContain('请先在当前会话')
  })

  it.each([{ selfId: 'other-bot' }, { platform: 'other-platform' }])('separates bot and platform scopes: %j', async overrides => {
    const session = h.session()
    const other = { platform: session.platform, selfId: session.selfId, userId: session.userId, isDirect: session.isDirect, channelId: session.channelId, guildId: session.guildId, ...overrides } as Session
    await h.service.execute('announcements', session)
    expect(await h.service.execute('announcements', other, '1')).toContain('请先在当前会话')
    await h.service.execute('announcement-page', other, 2)
    await h.service.execute('announcements', session, '1')
    expect(paths.at(-1)).toBe('/api/announcements/first%2Fone')
    await h.service.execute('announcements', other, '1')
    expect(paths.at(-1)).toBe('/api/announcements/second-one')
  })

  it('asks for a list before resolving a number instead of treating it as an ID', async () => {
    expect(await h.service.execute('announcements', h.session(), '1')).toContain('请先在当前会话')
    expect(paths).toEqual([])
  })

  it.each(['0', '-1', '1.5', '9007199254740992', '1e309'])('rejects invalid index %s without querying a detail', async query => {
    await h.service.execute('announcements', h.session())
    expect(await h.service.execute('announcements', h.session(), query)).toContain('公告序号不正确')
    expect(paths).toEqual(['/api/announcements'])
  })

  it('reports out-of-range indices without falling back to a numeric ID', async () => {
    await h.service.execute('announcements', h.session())
    expect(await h.service.execute('announcements', h.session(), '3')).toContain('当前列表共有 2 条')
    expect(paths).toEqual(['/api/announcements'])
  })

  it('replaces a previous page with an empty list and reports it clearly', async () => {
    await h.service.execute('announcements', h.session())
    await h.service.execute('announcement-page', h.session(), 3)
    expect(await h.service.execute('announcements', h.session(), '1')).toContain('当前公告列表为空')
    expect(paths).toEqual(['/api/announcements', '/api/announcements'])
  })

  it('does not shift row numbering or query an empty ID when a row has no ID', async () => {
    pages[1] = [{ title: '缺少 ID' }, { id: 'db-second-row', item_id: 'second-row', title: '有效条目' }]
    await h.service.execute('announcements', h.session())
    expect(await h.service.execute('announcements', h.session(), '1')).toContain('缺少 ID')
    expect(paths).toEqual(['/api/announcements'])
    await h.service.execute('announcements', h.session(), '2')
    expect(paths.at(-1)).toBe('/api/announcements/second-row')
  })

  it('preserves explicit numeric ID lookup, nonnumeric shorthand, and latest without changing the viewed page', async () => {
    await h.service.execute('announcement-detail', h.session(), '12345')
    expect(paths.at(-1)).toBe('/api/announcements/12345')
    await h.service.execute('announcement-page', h.session(), 2)
    await h.service.execute('announcements', h.session(), 'existing-id')
    expect(paths.at(-1)).toBe('/api/announcements/existing-id')
    await h.service.execute('announcements', h.session(), '最新')
    expect(paths.at(-1)).toBe('/api/announcements/latest')
    await h.service.execute('announcement-latest', h.session())
    expect(paths.at(-1)).toBe('/api/announcements/latest')
    await h.service.execute('announcements', h.session(), '1')
    expect(paths.at(-1)).toBe('/api/announcements/second-one')
  })

  it('keeps the previous snapshot when loading another page fails', async () => {
    await h.service.execute('announcements', h.session())
    vi.mocked(h.service.client.get).mockRejectedValueOnce(new Error('列表暂时不可用'))
    await expect(h.service.execute('announcement-page', h.session(), 2)).rejects.toThrow('列表暂时不可用')
    await h.service.execute('announcements', h.session(), '1')
    expect(paths.at(-1)).toBe('/api/announcements/first%2Fone')
  })

  it('resolves numbered selection through actual Koishi command dispatch', async () => {
    const list = await h.client.receive('公告列表 2')
    expect(list.join('\n')).toContain('1. 第二页第一条')
    await h.client.receive('/公告 2')
    expect(paths.at(-1)).toBe('/api/announcements/second-two')
    await h.client.receive('公告详情 12345')
    expect(paths.at(-1)).toBe('/api/announcements/12345')
  })
})
