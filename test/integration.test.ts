import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { harness } from './harness'
import { binding, mockTransport } from './fixtures'
import { commands } from '../src/commands'
import { key } from '../src/store'
let h: Awaited<ReturnType<typeof harness>>
beforeEach(async () => { h = await harness() })
afterEach(async () => { await h?.close() })
describe('Koishi + real SQLite', () => {
  it('registers all aliases, exercises commands and returns readable render fallback', async () => {
    expect(commands.length).toBeGreaterThan(30)
    for (const command of ['理智', '便签', '成就列表', '干员列表', '干员面板 莱万汀', '危机 指标', '帝江号建设', '地区建设', '抽卡记录 1', '抽卡分析', '全服统计 国际服', '卡池信息', '公告', '公告详情 a1', '公告最新', '日历', '绑定列表', 'zmd']) {
      const replies = await h.client.receive(command)
      expect(replies.join('\n'), command).not.toBe('')
      expect(replies.join('\n'), command).not.toMatch(/unknown|未知指令|业务请求失败|Cannot read|parse|Error|Unable to call/)
    }
  })
  it('does not let management commands enter panel quick matching', async () => {
    const spy = vi.spyOn(h.service.panels, 'panel')
    await h.client.receive('绑定面板')
    expect(spy).not.toHaveBeenCalled()
    const response = await h.client.receive('莱万汀面板')
    expect(spy).toHaveBeenCalledOnce()
    expect(response.join('\n')).toContain('莱万汀')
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
})
