import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { harness } from './harness'
import { binding, mockTransport } from './fixtures'
import { commands } from '../src/commands'
import { key } from '../src/store'
import { defaults } from '../src/config'
let h: Awaited<ReturnType<typeof harness>>
beforeEach(async () => { h = await harness() })
afterEach(async () => { await h?.close() })
describe('Koishi + real SQLite', () => {
  it('registers all aliases, exercises commands and returns readable render fallback', async () => {
    expect(commands.length).toBeGreaterThan(30)
    expect(commands.find(command => command.name === 'card')).toMatchObject({ alias: ['名片'], desc: '角色档案名片与探索进度' })
    expect(commands.some(command => command.name === 'note' || command.alias.includes('便签'))).toBe(false)
    for (const command of ['理智', '名片', 'endfield.card', '成就列表', '干员列表', '干员面板 莱万汀', '危机 指标', '帝江号建设', '地区建设', '抽卡记录 1', '抽卡分析', '卡池信息', '公告', '公告详情 a1', '公告最新', '日历', '绑定列表', 'zmd']) {
      const replies = await h.client.receive(command)
      expect(replies[0], command).toBe(defaults.commandReply)
      expect(replies.length, command).toBeGreaterThan(1)
      expect(replies.join('\n'), command).not.toMatch(/unknown|未知指令|业务请求失败|Cannot read|parse|Error|Unable to call/)
    }
  })
  it('removes global statistics while keeping personal gacha queries independent of its endpoint', async () => {
    const urls: URL[] = []
    await h.close()
    h = await harness({}, mockTransport(url => urls.push(url)))
    expect(commands.some(command => command.name === 'global' || command.alias.includes('全服统计'))).toBe(false)
    expect(await h.client.receive('全服统计')).toEqual([])
    const help = await h.service.execute('help', h.session()) as any
    expect(help.text).not.toContain('全服统计')
    const records = await h.service.execute('records', h.session(), 1) as any
    const analysis = await h.service.execute('analysis', h.session()) as any
    expect(records.text).toContain('莱万汀 UP')
    expect(analysis.data.upPools.find((pool: any) => pool.poolName === '热烈色彩').images[0].tag).toBe('UP')
    expect(urls.some(url => url.pathname === '/api/endfield/gacha/global-stats')).toBe(false)
  })
  it('does not let management commands enter panel quick matching', async () => {
    const spy = vi.spyOn(h.service.panels, 'panel')
    await h.client.receive('绑定面板')
    expect(spy).not.toHaveBeenCalled()
    const response = await h.client.receive('莱万汀面板')
    expect(response[0]).toBe(defaults.commandReply)
    expect(response.filter(reply => reply === defaults.commandReply)).toHaveLength(1)
    expect(spy).toHaveBeenCalledOnce()
    expect(response.join('\n')).toContain('莱万汀')
  })
  it.each(['莱万汀面板', '/莱万汀面板', '/终末地莱万汀面板'])('recognizes panel shortcut %s', async message => {
    const panel = vi.spyOn(h.service.panels, 'panel')
    const replies = await h.client.receive(message)
    expect(replies[0]).toBe(defaults.commandReply)
    expect(replies.join('\n')).toContain('莱万汀')
    expect(panel).toHaveBeenCalledOnce()
    expect(panel).toHaveBeenCalledWith(expect.anything(), '莱万汀')
  })
  it.each([
    ['/干员面板 莱万汀', 'panel', '莱万汀'],
    ['/同步面板', 'panel-sync', undefined],
  ])('keeps %s routed through its registered command', async (message, command, arg) => {
    const execute = vi.spyOn(h.service, 'execute').mockResolvedValue('处理完成。')
    expect(await h.client.receive(message!)).toEqual([defaults.commandReply, '处理完成。'])
    expect(execute).toHaveBeenCalledOnce()
    expect(execute).toHaveBeenCalledWith(command, expect.anything(), arg)
  })
  it('includes the unnamed administrator after a completed panel sync', async () => {
    vi.spyOn(h.service.client, 'post').mockResolvedValue({})
    const get = vi.spyOn(h.service.client, 'get').mockResolvedValue({ status: 'completed', total: 2 })
    vi.spyOn(h.service.panels, 'available').mockResolvedValue({
      cached: { records: [{ template_id: 'chr_9000_endmin', name_cn: '' }, { template_id: 'chen', name_cn: '陈千语' }], complete: true, pages: 1 },
      friend: { roleId: 'friend-role', chars: [{ template: { id: 'chr_9000_endmin' } }, { template: { id: 'chen', name_cn: '陈千语' } }] },
    })
    vi.useFakeTimers()
    try {
      const result = h.service.sync(binding, 'panel')
      await vi.advanceTimersByTimeAsync(3000)
      const message = await result
      expect(message).toContain('缓存 2 名，好友展示 2 名')
      expect(message).toContain('管理员')
      expect(message).toContain('陈千语')
      expect(message).not.toContain('chr_9000_endmin')
      expect(get).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
  it('reads pool UP from flagged characters and keeps missing weapon UP unknown', async () => {
    const get = vi.spyOn(h.service.client, 'get').mockResolvedValueOnce({ pools: [
      { pool_name: '限定池', pool_type: 'limited', up_char_names: [], star6_chars: [
        { char_id: 'chr_0036_jsspsi', name: '祀', rarity: 6, is_up: true },
        { name: '非UP角色', rarity: 6, is_up: false },
        { name: '未标记角色', rarity: 6 },
      ] },
      { pool_name: '武器池', pool_type: 'weapon', star6_weapons: [{ name: '武器', rarity: 6 }] },
    ] })
    const replies = await h.client.receive('/endfield pools limited')
    expect(get).toHaveBeenCalledWith(expect.any(Object), '/api/endfield/gacha/pool-chars', { pool_type: 'limited' })
    expect(replies).toEqual([defaults.commandReply, '限定池 [limited]\nUP：祀\n武器池 [weapon]\nUP：资料未知'])
  })
  it.each(['endfield', 'endfield.stamina', 'endfield stamina', '/理智'])('acknowledges %s before returning its result', async command => {
    vi.spyOn(h.service, 'execute').mockResolvedValue('处理完成。')
    expect(await h.client.receive(command)).toEqual([defaults.commandReply, '处理完成。'])
  })
  it('sends the configured reply as plain text before executing or rendering', async () => {
    h.service.config.commandReply = '收到 <请稍候> & 正在处理'
    let release!: () => void
    const send = vi.fn((_content: unknown) => new Promise<string[]>(resolve => { release = () => resolve(['ack']) }))
    const session = { send } as unknown as ReturnType<typeof h.session>
    const execute = vi.spyOn(h.service, 'execute').mockResolvedValue({ template: 'help/help', data: {}, text: '处理完成。' })
    const render = vi.spyOn(h.service.renderer, 'render').mockResolvedValue(Buffer.from('png'))
    const result = h.service.safe('help', session)
    expect(send).toHaveBeenCalledOnce()
    expect(String(send.mock.calls[0][0])).toBe('收到 &lt;请稍候&gt; &amp; 正在处理')
    expect(execute).not.toHaveBeenCalled()
    expect(render).not.toHaveBeenCalled()
    release()
    expect(await result).toContain('<img')
    expect(execute).toHaveBeenCalledOnce()
    expect(render).toHaveBeenCalledOnce()
  })
  it.each(['', '   '])('allows disabling the initial reply with %j', async commandReply => {
    h.service.config.commandReply = commandReply
    vi.spyOn(h.service, 'execute').mockResolvedValue('处理完成。')
    expect(await h.client.receive('理智')).toEqual(['处理完成。'])
  })
  it('returns execution errors after the initial reply', async () => {
    vi.spyOn(h.service, 'execute').mockRejectedValue(new Error('后端暂时不可用'))
    expect(await h.client.receive('理智')).toEqual([defaults.commandReply, '后端暂时不可用'])
  })
  it('does not acknowledge unrelated messages or unmatched panel shortcuts', async () => {
    for (const message of ['你好', '绑定面板', '/绑定面板', '不存在的干员面板', '/不存在的干员面板']) {
      expect(await h.client.receive(message)).toEqual([])
    }
  })
  it('separates multi-provider, server, user and platform bindings and repairs primary after removal', async () => {
    const b2 = { ...binding, id: key('second'), serverId: 2, roleId: 'other-role', token: 'second-token', backendId: 'b2' }
    await h.service.store.save(b2)
    await h.service.store.save({ ...binding, id: key('third'), provider: 'skport', roleId: b2.roleId, token: 'third-token' })
    await h.service.store.save({ ...binding, id: key('other-platform'), platform: 'discord' })
    expect(await h.service.store.list('mock', '1001')).toHaveLength(3)
    expect(await h.service.store.list('mock', 'other-user')).toHaveLength(0)
    await h.service.store.invalidToken('second-token')
    expect(await h.service.store.list('mock', '1001')).toHaveLength(2)
    const remaining = await h.service.store.list('mock', '1001')
    expect(remaining.filter(b => b.primary)).toHaveLength(1)
    expect(await h.service.store.list('discord', '1001')).toHaveLength(1)
  })
  it('moves edge subscriptions to latest target and switches primary cleanly', async () => {
    const privateTarget = { platform: 'mock', botId: '514', kind: 'private' as const, targetId: '1001', guildId: '' }
    await h.service.store.subscribe('stamina', privateTarget, '1001')
    await h.service.store.subscribe('stamina', { ...privateTarget, kind: 'channel', targetId: 'group1' }, '1001')
    const subs = await h.app.database.get('endfield_subscription', {})
    expect(subs).toHaveLength(1); expect(subs[0].targetId).toBe('group1')
    await h.app.database.set('endfield_subscription', { id: subs[0].id }, { bindingId: binding.id, states: { stamina: true } })
    await h.service.store.setPrimary(binding)
    expect((await h.app.database.get('endfield_subscription', {}))[0].states).toEqual({})
  })
  it('rejects phone and password flows in groups before any credential prompt', async () => {
    const group = h.app.mock.client('1001', 'group1')
    expect((await group.receive('国际服登录')).join('')).toContain('私聊')
    expect((await group.receive('手机绑定 13800138000')).join('')).toContain('私聊')
  })
  it('keeps request spelling for concrete character and friend fallback routes', async () => {
    const urls: URL[] = []
    await h.close()
    h = await harness({}, mockTransport(u => urls.push(u)))
    await h.service.execute('panel', h.session(), '莱万汀')
    const full = urls.find(u => u.pathname === '/api/endfield/card/char')!
    expect(full.searchParams.get('instId')).toBe('instance-17')
    expect(full.searchParams.get('roleId')).toBe('12345')
    expect(urls.some(u => u.pathname.endsWith('/template-17'))).toBe(true)
  })
  it('loads weapon icons from the weapon catalogue for gacha analysis', async () => {
    const view = await h.service.execute('analysis', h.session()) as any
    const weaponPool = view.data.weaponPools.find((pool: any) => pool.poolName === '武库')
    expect(weaponPool.images[0]).toMatchObject({ name: '熔铸之刃', url: expect.stringContaining('help/img/icon.png') })
  })
})
