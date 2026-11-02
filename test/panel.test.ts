import { describe, expect, it } from 'vitest'
import { EndfieldClient } from '../src/client'
import { defaults } from '../src/config'
import { Panels } from '../src/panel'
import { binding, fullChar, processed } from './fixtures'

function panels(computeError = '') {
  const requests: URL[] = []
  const transport: typeof fetch = async (input) => {
    const url = new URL(String(input))
    requests.push(url)
    let data: unknown
    if (url.pathname === '/api/endfield/note') data = { chars: [{ id: 'chen-instance', name: '陈千语' }, { id: 'tang-instance', name: '汤汤' }] }
    else if (url.pathname === '/api/endfield/card/char') data = fullChar
    else if (url.pathname === '/api/panel/chars') data = { synced_chars: [{ template_id: 'chr_0005_chen', name_cn: '陈千语' }], total: 1 }
    else if (url.pathname === '/api/friend/detail') data = { role_profile: url.searchParams.has('role_id') ? null : { role_id: 'friend-role', char_data: [{ template: { id: 'chr_0005_chen', name_cn: '陈千语' } }] } }
    else if (url.pathname === '/api/panel/char/chr_0005_chen') data = { panel: {}, compute_error: computeError }
    else if (url.pathname === '/api/friend/char') data = computeError ? { panel: {}, compute_error: computeError } : { processed }
    else return new Response(JSON.stringify({ code: 404 }), { status: 404 })
    return new Response(JSON.stringify({ code: 0, data }))
  }
  return { service: new Panels(new EndfieldClient(defaults, new AbortController().signal, undefined, transport)), requests }
}

describe('operator showcase panels', () => {
  it('resolves the friend role using the token and uses that role for combat stats', async () => {
    const { service, requests } = panels()
    const view = await service.panel(binding, '陈千语')
    const detail = requests.find(url => url.pathname === '/api/friend/detail')!
    const char = requests.find(url => url.pathname === '/api/friend/char')!
    expect(detail.searchParams.has('role_id')).toBe(false)
    expect(char.searchParams.get('role_id')).toBe('friend-role')
    expect(char.searchParams.get('template_id')).toBe('chr_0005_chen')
    expect(char.searchParams.get('char_id')).toBe('chr_0005_chen')
    expect(view.data.panelStats.summary.hp).toBe(18000)
    expect(view.data.panelStats.hint).toBeUndefined()
  })

  it('keeps the showcase instruction for an operator absent from both cache and homepage', async () => {
    const { service, requests } = panels()
    const view = await service.panel(binding, '汤汤')
    expect(view.data.panelStats.summary.hp).toBeUndefined()
    expect(view.data.panelStats.hint).toContain('同步面板')
    expect(view.data.panelStats.hint).toContain('主页展示')
    expect(requests.some(url => url.pathname.startsWith('/api/panel/char/') || url.pathname === '/api/friend/char')).toBe(false)
  })

  it('explains missing backend calculation tables for an already synced operator', async () => {
    const { service } = panels('panel runtime tables missing: char_attr_table, weapon_basic_table')
    const view = await service.panel(binding, '陈千语')
    expect(view.data.panelStats.summary.hp).toBeFalsy()
    expect(view.data.panelStats.hint).toContain('后端缺少面板属性计算资源表')
    expect(view.data.panelStats.hint).not.toContain('数据未同步')
  })

  it.each(['', 'panel runtime tables missing: char_attr_table, weapon_basic_table'])(
    'resolves the unnamed administrator without template IDs in game data (compute error: %s)', async computeError => {
    const requests: URL[] = []
    const transport: typeof fetch = async input => {
      const url = new URL(String(input))
      requests.push(url)
      let data: unknown
      if (url.pathname === '/api/endfield/note') data = { chars: [{ id: 'endmin-instance', name: '管理员', wikiItemId: '156' }] }
      else if (url.pathname === '/api/endfield/card/char') data = { detail: { id: 'endmin-instance', wikiItemId: '156', level: 90, charData: { id: 'endmin-character', name: '管理员', skills: [] } } }
      else if (url.pathname === '/api/panel/chars') data = { synced_chars: [{ template_id: 'chr_9000_endmin', name: '', name_cn: '' }], total: 1 }
      else if (url.pathname === '/api/friend/detail') data = { role_profile: { role_id: 'friend-role', char_data: [{ template_id: 'chr_9000_endmin', template: { id: 'chr_9000_endmin', name: '', name_cn: '', raw_name: '' } }] } }
      else if (url.pathname === '/api/panel/char/chr_9000_endmin') data = { panel: {}, processed: {}, compute_error: computeError }
      else if (url.pathname === '/api/friend/char') data = computeError ? { panel: {}, processed: {}, compute_error: computeError } : { processed }
      else return new Response(JSON.stringify({ code: 404 }), { status: 404 })
      return new Response(JSON.stringify({ code: 0, data }))
    }
    const service = new Panels(new EndfieldClient(defaults, new AbortController().signal, undefined, transport))
    const view = await service.panel(binding, '管理员')
    expect(requests.some(url => url.pathname === '/api/panel/char/chr_9000_endmin')).toBe(true)
    expect(requests.find(url => url.pathname === '/api/friend/char')?.searchParams.get('template_id')).toBe('chr_9000_endmin')
    if (computeError) {
      expect(view.data.panelStats.summary.hp).toBeFalsy()
      expect(view.data.panelStats.hint).toContain('后端缺少面板属性计算资源表')
      expect(view.data.panelStats.hint).not.toContain('数据未同步')
    } else {
      expect(view.data.panelStats.summary.hp).toBe(18000)
      expect(view.data.panelStats.hint).toBeUndefined()
    }
  })
})
