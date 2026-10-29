import { readFile } from 'node:fs/promises'
import { resolve, dirname, extname, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import nunjucks from 'nunjucks'
import sanitizeHtml from 'sanitize-html'
import type { Page } from 'puppeteer-core'
import type Puppeteer from 'koishi-plugin-puppeteer'
import { Assets } from './assets'
import type { Config } from './config'
import { type Data, type View } from './types'

export const resourceRoot = resolve(__dirname, '../resources')
export const templates = ['achievement/achievement', 'announcement/detail', 'announcement/list', 'area/area', 'area/spaceship', 'calendar/calendar', 'crisis-contract/crisis-contract', 'enduid/bind-list', 'gacha/gacha-analysis', 'gacha/gacha-record', 'gacha/global-stats', 'help/help', 'note/note', 'operator/list', 'operator/operator', 'stamina/stamina'] as const
export const richText = (text: string) => sanitizeHtml(text, { allowedTags: ['p', 'br', 'div', 'span', 'b', 'strong', 'em', 'ul', 'li', 'ol', 'img'], allowedAttributes: { img: ['src', 'alt'] }, allowedSchemes: ['https'], disallowedTagsMode: 'discard' })
const mime: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2' }
export class Renderer {
  readonly env = new nunjucks.Environment(new nunjucks.FileSystemLoader(resourceRoot, { noCache: true }), { autoescape: true })
  private pages = new Set<Page>()
  private active = 0
  private waiters = new Set<() => void>()
  private locals = new Map<string, Promise<string>>()
  constructor(readonly service: Pick<Puppeteer, 'page'>, readonly assets: Assets, readonly config: Config, readonly signal: AbortSignal) {
    this.env.addFilter('take', (v, end) => v?.slice(0, end) ?? [])
  }
  private async local(url: string): Promise<string> {
    let path: string
    try { path = fileURLToPath(url) } catch { return '' }
    path = resolve(path)
    if (!path.startsWith(resourceRoot + sep)) return ''
    if (!this.locals.has(path)) this.locals.set(path, readFile(path).then(data => `data:${mime[extname(path)] || 'application/octet-stream'};base64,${data.toString('base64')}`).catch(() => ''))
    return this.locals.get(path)!
  }
  private async css(url: string): Promise<string> {
    const path = fileURLToPath(url)
    if (!resolve(path).startsWith(resourceRoot + sep)) return ''
    let css = this.env.renderString(await readFile(path, 'utf8'), { _res_path: pathToFileURL(resourceRoot).href + '/', pluResPath: pathToFileURL(resourceRoot).href + '/' })
    for (const match of [...css.matchAll(/url\(\s*['"]?([^'"\)]+)['"]?\s*\)/g)]) {
      const asset = new URL(match[1].trim(), url).href
      const value = asset.startsWith('file:') ? await this.local(asset) : ''
      css = css.replace(match[0], `url("${value}")`)
    }
    return css
  }
  compile(view: View): string {
    if (!templates.includes(view.template as typeof templates[number])) throw new Error('未知渲染模板')
    const pluResPath = pathToFileURL(resourceRoot).href + '/'
    return this.env.render(view.template + '.njk', { copyright: 'Endfield Plugin | Koishi', ...view.data, pluResPath, _res_path: pluResPath }).replace(/\s+on[a-z]+="[^"]*"/gi, '')
  }
  async html(view: View, signal = this.signal): Promise<string> {
    let html = this.compile(view)
    for (const m of [...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)">/g)]) html = html.replace(m[0], `<style>${await this.css(m[1])}</style>`)
    // Resolve all URLs outside Chromium; the screenshot page cannot perform network or file IO.
    const urls = [...new Set([...html.matchAll(/\bsrc\s*=\s*["']([^"']*)["']|url\(\s*["']?([^"'\)]*?)["']?\s*\)/g)].map(m => (m[1] ?? m[2]).trim()).filter(Boolean))]
    const replacements = await Promise.all(urls.map(async url => [url, url.startsWith('file:') ? await this.local(url) : url.startsWith('https:') ? await this.assets.get(url.replaceAll('&amp;', '&'), signal) : url.startsWith('data:') ? url : ''] as const))
    for (const [url, value] of replacements) html = html.split(url).join(value || 'data:image/png;base64,')
    return html
  }
  private async acquire(signal: AbortSignal) {
    while (this.active >= this.config.renderConcurrency) {
      signal.throwIfAborted()
      await new Promise<void>((resolve, reject) => {
        const ready = () => { this.waiters.delete(ready); signal.removeEventListener('abort', abort); resolve() }
        const abort = () => { this.waiters.delete(ready); reject(new Error('渲染排队超时或已取消')) }
        this.waiters.add(ready); signal.addEventListener('abort', abort, { once: true })
      })
    }
    signal.throwIfAborted(); this.active++
  }
  async render(view: View): Promise<Buffer> {
    const signal = AbortSignal.any([this.signal, AbortSignal.timeout(this.config.renderTimeout)])
    await this.acquire(signal)
    let page: Page | undefined
    let rejectAbort: (() => void) | undefined
    const onAbort = () => { void page?.close().catch(() => {}) }
    signal.addEventListener('abort', onAbort, { once: true })
    try {
      const result = await Promise.race([
        (async () => {
          const html = await this.html(view, signal)
          signal.throwIfAborted()
          page = await this.service.page()
          if (signal.aborted) { await page.close(); throw new Error('渲染已取消') }
          this.pages.add(page)
          await page.setViewport({ width: Number(view.data.pageWidth) || 1300, height: 800, deviceScaleFactor: view.template.startsWith('announcement') ? 1 : 2 })
          await page.setJavaScriptEnabled(false)
          await page.setRequestInterception(true)
          page.on('request', req => { void (req.url().startsWith('data:') ? req.continue() : req.abort()).catch(() => {}) })
          await page.setContent(html, { waitUntil: 'load', timeout: this.config.renderTimeout })
          await page.evaluate(async () => {
            await document.fonts.ready
            await Promise.all(Array.from(document.images, img => img.decode().catch(() => {})))
            // Fixed DOM fallbacks replace the original inline onerror scripts. Only this
            // trusted function runs; templates and remote content cannot execute script.
            for (const img of Array.from(document.images)) {
              if (img.naturalWidth) continue
              img.style.display = 'none'
              const next = img.nextElementSibling as HTMLElement | null
              if (/^(zone|room|stamina)-bg-img$/.test(img.className)) {
                if (next) next.style.display = 'none'
                img.parentElement?.classList.remove('has-bg')
              }
              if (img.classList.contains('officer-avatar')) img.parentElement?.classList.add('no-avatar')
              if (img.classList.contains('bind-avatar') && next) next.style.display = 'flex'
              if (img.classList.contains('zone-pin-icon')) {
                const fallback = document.createElement('span'); fallback.className = 'zone-pin-text'; fallback.textContent = '◎'; img.replaceWith(fallback)
              }
            }
          })
          const element = await page.$('body > div, body > main, body > section')
          const box = await element?.boundingBox()
          return Buffer.from(await page.screenshot({ type: 'png', ...(box ? { clip: box } : { fullPage: true }), captureBeyondViewport: true }))
        })(),
        new Promise<never>((_, reject) => {
          rejectAbort = () => reject(new Error('渲染超时或已取消'))
          if (signal.aborted) rejectAbort()
          else signal.addEventListener('abort', rejectAbort, { once: true })
        }),
      ])
      return result
    } finally {
      signal.removeEventListener('abort', onAbort)
      if (rejectAbort) signal.removeEventListener('abort', rejectAbort)
      if (page) { await page.close().catch(() => {}); this.pages.delete(page) }
      this.active--; this.waiters.values().next().value?.()
    }
  }
  async close() { await Promise.allSettled([...this.pages].map(p => p.close())); this.pages.clear(); this.locals.clear() }
}
