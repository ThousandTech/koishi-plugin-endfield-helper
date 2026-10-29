import { beforeAll, describe, expect, it, afterAll } from 'vitest'
import { harness } from './harness'
import { templates, richText } from '../src/render'
import { validateAssetUrl } from '../src/assets'
import type { View } from '../src/types'
const cases: [string, string, any?][] = [
  ['achievement/achievement', 'achievements'], ['announcement/detail', 'announcement-latest'], ['announcement/list', 'announcements'], ['area/area', 'area'], ['area/spaceship', 'spaceship'], ['calendar/calendar', 'calendar'],
  ['crisis-contract/crisis-contract', 'crisis', '指标'], ['enduid/bind-list', 'bindings'], ['gacha/gacha-analysis', 'analysis'], ['gacha/gacha-record', 'records', 1], ['gacha/global-stats', 'global'], ['help/help', 'help'], ['note/note', 'note'], ['operator/list', 'operators'], ['operator/operator', 'panel', '莱万汀'], ['stamina/stamina', 'stamina'],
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
