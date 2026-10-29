import { App } from 'koishi'
import SQLite from '@koishijs/plugin-database-sqlite'
import Mock from '@koishijs/plugin-mock'
import Puppeteer from 'koishi-plugin-puppeteer'
import { HTTP as Http } from '@koishijs/plugin-http'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { Endfield } from '../src'
import { defaults } from '../src/config'
import { binding, mockTransport } from '../test/fixtures'
import type { Data, View } from '../src/types'

const cases: [string, any?][] = [['achievements'], ['announcement-latest'], ['announcements'], ['area'], ['spaceship'], ['calendar'], ['crisis', '指标'], ['bindings'], ['analysis'], ['records', 1], ['global'], ['help'], ['note'], ['operators'], ['panel', '莱万汀'], ['stamina']]
function variant(data: Data, mode: string): Data {
  const visit = (v: any): any => {
    if (Array.isArray(v)) return mode === 'empty' ? [] : mode === 'many' && v.length && typeof v[0] === 'object' ? Array.from({ length: Math.min(24, v.length * 4) }, (_, i) => visit(v[i % v.length])) : v.map(visit)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mode === 'broken' && typeof x === 'string' && /(?:Url|url|avatar|icon|image|cover|illustration)/i.test(k) ? 'https://127.0.0.1/not-allowed.png' : mode === 'long' && typeof x === 'string' && /^(?:name|title|userNickname|userName|roomName|zoneName|poolName|label)$/.test(k) ? x + '·这是用于检查中文超长名称换行的固定测试样例' : visit(x)]))
    return v
  }
  return visit(data)
}
async function main() {
  const { values } = parseArgs({ options: { output: { type: 'string', default: 'artifacts/render' }, variants: { type: 'string', default: 'normal,long,many,empty,broken' } } })
  const output = resolve(values.output!), modes = values.variants!.split(',')
  await mkdir(output, { recursive: true })
  const app = new App({ autoAuthorize: 1 })
  app.plugin(SQLite, { path: ':memory:' }); app.plugin(Mock, { selfId: '514' })
  app.plugin(Http, {})
  app.plugin(Puppeteer, { executablePath: process.env.CHROME_PATH, headless: true, args: ['--disable-gpu'] })
  let service!: Endfield
  app.plugin({ name: 'endfield-render-fixtures', inject: ['database', 'puppeteer'], apply: ctx => { service = new Endfield(ctx, { ...defaults, enableTasks: false, apiKey: 'fixture', renderTimeout: 60000 }, mockTransport()) } })
  await app.start()
  const manifest: Data[] = []
  try {
    await service.store.save(binding)
    const session = app.mock.session({ user: { id: '1001' }, channel: { id: 'private:1001', type: 1 } })
    for (const [command, arg] of cases) {
      const view = await service.execute(command, session, arg) as View
      for (const mode of modes) {
        const data = mode === 'normal' ? view.data : variant(view.data, mode)
        const current = { ...view, data }, filename = view.template.replaceAll('/', '-') + '-' + mode + '.png'
        const before = Date.now()
        const image = await service.renderer.render(current)
        const width = image.readUInt32BE(16), height = image.readUInt32BE(20)
        if (width < 10 || height < 10) throw Error(`Invalid image ${filename}`)
        await writeFile(join(output, filename), image)
        manifest.push({ template: view.template, variant: mode, file: filename, width, height, bytes: image.length, ms: Date.now() - before })
        console.log(`${filename}: ${width}x${height}, ${image.length} bytes`)
      }
    }
    await writeFile(join(output, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), runtime: process.version, fixtures: manifest }, null, 2))
    console.log(`Rendered ${manifest.length} fixture images: ${output}`)
  } finally {
    // This script owns its host. Stop the upstream canvas page before the shared
    // browser service, avoiding their concurrent dispose race in Puppeteer 3.9.0.
    await (app.get('canvas') as unknown as { stop(): Promise<void> } | undefined)?.stop()
    await app.stop()
  }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Render failed'); process.exitCode = 1 })
