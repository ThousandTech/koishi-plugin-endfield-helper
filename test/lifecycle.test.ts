import { describe, expect, it, vi } from 'vitest'
import { Renderer } from '../src/render'
import { defaults } from '../src/config'
import type { Assets } from '../src/assets'
import type { View } from '../src/types'

const view: View = { template: 'stamina/stamina', data: {}, text: '理智查询' }
function setup(renderConcurrency = 2) {
  const controller = new AbortController(), releases: (() => void)[] = [], pages: any[] = []
  const browser = { close: vi.fn() }
  const service = { browser, page: vi.fn(async () => {
    const page = {
      setViewport: vi.fn(async () => {}), setJavaScriptEnabled: vi.fn(async () => {}), setRequestInterception: vi.fn(async () => {}),
      on: vi.fn(), setContent: vi.fn(async () => {}), evaluate: vi.fn(async () => {}), $: vi.fn(async () => null),
      screenshot: vi.fn(() => new Promise<Buffer>(resolve => releases.push(() => resolve(Buffer.from('png'))))), close: vi.fn(async () => {}),
    }
    pages.push(page); return page
  }) }
  const renderer = new Renderer(service as any, {} as Assets, { ...defaults, renderTimeout: 1000, renderConcurrency }, controller.signal)
  vi.spyOn(renderer, 'html').mockResolvedValue('<html><body><div>理智</div></body></html>')
  return { renderer, service, controller, releases, pages }
}
describe('renderer concurrency and unload', () => {
  it('caps both default and legacy configurations at six pages', async () => {
    for (const concurrency of [defaults.renderConcurrency, 8]) {
      const r = setup(concurrency)
      const tasks = Array.from({ length: 7 }, () => r.renderer.render(view))
      await vi.waitFor(() => expect(r.releases).toHaveLength(6))
      expect(r.service.page).toHaveBeenCalledTimes(6)
      r.releases.shift()!()
      await vi.waitFor(() => expect(r.service.page).toHaveBeenCalledTimes(7))
      for (const release of r.releases) release()
      await Promise.all(tasks)
    }
  })
  it('runs at most two pages and releases the queue after completion', async () => {
    const r = setup(), a = r.renderer.render(view), b = r.renderer.render(view), c = r.renderer.render(view)
    await vi.waitFor(() => expect(r.releases).toHaveLength(2))
    expect(r.service.page).toHaveBeenCalledTimes(2)
    r.releases.shift()!(); await a
    await vi.waitFor(() => expect(r.service.page).toHaveBeenCalledTimes(3))
    for (const release of r.releases) release()
    await Promise.all([b, c]); expect(r.pages.every(p => p.close.mock.calls.length >= 1)).toBe(true)
    expect(r.service.browser.close).not.toHaveBeenCalled()
  })
  it('includes queue waiting in the total timeout', async () => {
    const r = setup(), active = Promise.allSettled([r.renderer.render(view), r.renderer.render(view)])
    await vi.waitFor(() => expect(r.releases).toHaveLength(2))
    r.renderer.config.renderTimeout = 30
    await expect(r.renderer.render(view)).rejects.toThrow('排队超时')
    expect(r.service.page).toHaveBeenCalledTimes(2)
    r.controller.abort(); await active
    expect(r.pages.every(p => p.close.mock.calls.length >= 1)).toBe(true)
  })
  it('aborts pending screenshots and queued work on unload without closing the host browser', async () => {
    const r = setup(), results = Promise.allSettled([r.renderer.render(view), r.renderer.render(view), r.renderer.render(view)])
    await vi.waitFor(() => expect(r.releases).toHaveLength(2))
    r.controller.abort(); await r.renderer.close()
    expect((await results).every(x => x.status === 'rejected')).toBe(true)
    expect(r.service.page).toHaveBeenCalledTimes(2)
    expect(r.service.browser.close).not.toHaveBeenCalled()
    expect(r.pages.every(p => p.close.mock.calls.length >= 1)).toBe(true)
  })
})
