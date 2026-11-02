import { beforeAll, describe, expect, it, afterAll } from 'vitest'
import { harness } from './harness'
import { templates, richText } from '../src/render'
import { validateAssetUrl } from '../src/assets'
import { operatorView } from '../src/panel'
import { binding, character, fullChar } from './fixtures'
import type { View } from '../src/types'
const cases: [string, string, any?][] = [
  ['achievement/achievement', 'achievements'], ['announcement/detail', 'announcement-latest'], ['announcement/list', 'announcements'], ['area/area', 'area'], ['area/spaceship', 'spaceship'], ['calendar/calendar', 'calendar'],
  ['crisis-contract/crisis-contract', 'crisis', '指标'], ['enduid/bind-list', 'bindings'], ['gacha/gacha-analysis', 'analysis'], ['gacha/gacha-record', 'records', 1], ['gacha/global-stats', 'global'], ['help/help', 'help'], ['note/note', 'card'], ['operator/list', 'operators'], ['operator/operator', 'panel', '莱万汀'], ['stamina/stamina', 'stamina'],
]
export { cases }
describe('committed Nunjucks templates and material rules', () => {
  let h: Awaited<ReturnType<typeof harness>>
  beforeAll(async () => { h = await harness() })
  afterAll(async () => { await h.close() })
  it.each(cases)('compiles %s with actual view data', async (template, command, arg) => {
    const result = await h.service.execute(command, h.session(), arg) as View
    expect(result.template).toBe(template)
    const html = h.service.renderer.compile(result)
    expect(html).toContain('<html'); expect(html).not.toMatch(/{{|{%|<script|\sonerror=/)
  })
  it('keeps all 16 supported templates accounted for', () => { expect(cases.map(c => c[0]).sort()).toEqual([...templates].sort()) })
  it('prepares operator list geometry and colors without page scripts', async () => {
    const result = await h.service.execute('operators', h.session()) as View
    const html = h.service.renderer.compile(result)
    expect(result.data.pageWidth).toBe(1916)
    expect(html).toContain('grid-template-columns: repeat(6, 300px)')
    expect(html).toContain('--tri1-color: #FF623D')
  })
  it('renders structured equipment labels as text instead of object strings', async () => {
    const full: any = structuredClone(fullChar)
    const detail = full.detail
    detail.weapon.weaponData.name = { value: { name: '熔铸之刃' } }
    detail.weapon.weaponData.skills[0].value = { text: '攻击力提升' }
    detail.weapon.gem.gemData.name = { name_cn: '力量基质' }
    detail.weapon.gem.gemData.skills[0].value = { value: '力量 +20' }
    detail.bodyEquip.equipData.name = { value: '重工护甲' }
    detail.bodyEquip.equipData.suit = { name: { value: '重工套装' } }
    detail.armEquip = { level: 70, equipData: { name: { name: '合金护手' }, iconUrl: character.avatarSqUrl, rarity: { value: 5 }, equipSuitData: { name_cn: '重工套装' } } }
    detail.firstAccessory = { level: 60, equipData: { name: { text: '精密配件' }, iconUrl: character.avatarSqUrl, rarity: { value: 4 } } }
    detail.secondAccessory = { level: 60, equipData: { name: { value: '备用配件' }, iconUrl: character.avatarSqUrl, rarity: { value: 4 } } }
    detail.tacticalItem = { tacticalItemData: {
      name: { value: '战术无人机' }, iconUrl: character.avatarSqUrl,
      activeEffect: '使用后，立刻回复<@ba.vup>{value2:0%}</>最大生命值，再回复<@ba.vup>{value:0}</>点生命值。',
      activeEffectParams: { value: '1480', value2: '0.2' },
    } }

    const view = operatorView(binding, full, character, { summary: {} })
    const html = h.service.renderer.compile(view)
    expect(html).not.toContain('[object Object]')
    expect(html).not.toContain('ba.vup')
    expect(html).not.toContain('{value2:0%}')
    for (const label of ['熔铸之刃', '攻击力提升', '力量基质', '力量 +20', '重工护甲', '重工套装', '合金护手', '精密配件', '备用配件', '战术无人机', '使用后，立刻回复20%最大生命值，再回复1480点生命值。']) {
      expect(html).toContain(label)
    }
  })
  it('inlines local material paths containing spaces and never exposes file URLs', async () => {
    const result = await h.service.execute('operators', h.session()) as View
    const html = await h.service.renderer.html(result)
    expect(html).not.toContain('file:///')
    expect(html).toContain('data:image/svg+xml;base64,')
    expect(html).not.toContain(' logo.svg')
  })
  it.each(['http://127.0.0.1/x.png', 'https://127.0.0.1/x.png', 'file:///etc/passwd', 'https://[::1]/x.png', 'https://metadata.google.internal/x.png', 'https://example.com/x.png', 'https://skland.com@localhost/x.png'])('rejects unsafe material URL %s', async url => {
    await expect(validateAssetUrl(url)).rejects.toThrow()
  })
  it('sanitizes remote rich content', () => { const result = richText('<script>secret()</script><img src="file:///etc/passwd" onerror="alert(1)"><iframe src="https://localhost"></iframe><b>有效正文</b>'); expect(result).not.toMatch(/script|onerror|file:|iframe/); expect(result).toContain('有效正文') })
})
