import { lookup } from 'node:dns/promises'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, readdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import ipaddr from 'ipaddr.js'
import type { Config } from './config'

const officialHosts = ['shallow.ink', 'skland.com', 'skport.com', 'hypergryph.com', 'hg-cdn.com', 'hypergryph.net', 'gryphline.com', 'gryphline.net', 'ak.hypergryph.com', 'static.prts.wiki', 'prts.wiki']
const matches = (host: string, allowed: string) => host === allowed || host.endsWith('.' + allowed)
export async function validateAssetUrl(raw: string, extraHosts: string[] = []): Promise<URL> {
  const u = new URL(raw)
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || ipaddr.isValid(u.hostname.replace(/^\[|\]$/g, ''))) throw new Error('素材地址不允许')
  const host = u.hostname.toLowerCase()
  if (![...officialHosts, ...extraHosts].some(h => matches(host, h.toLowerCase()))) throw new Error('素材域名不允许')
  const ips = await lookup(host, { all: true })
  if (!ips.length || ips.some(({ address }) => ipaddr.process(address).range() !== 'unicast')) throw new Error('素材地址指向非公网')
  return u
}
export class Assets {
  private pending = new Map<string, Promise<string>>()
  constructor(readonly directory: string, readonly config: Config, readonly signal: AbortSignal) {}
  async get(raw: string, taskSignal?: AbortSignal): Promise<string> {
    if (!raw || !/^https:\/\//i.test(raw)) return ''
    // A download is shared only within the same renderer task; cancellation never affects another task.
    const id = createHash('sha256').update(raw).digest('hex')
    const path = join(this.directory, id + '.asset')
    try { if (Date.now() - (await stat(path)).mtimeMs < this.config.cacheTtl) return await readFile(path, 'utf8') } catch {}
    try {
      let url = raw
      for (let redirects = 0; redirects < 5; redirects++) {
        const checked = await validateAssetUrl(url, this.config.assetHosts)
        const response = await fetch(checked, { redirect: 'manual', signal: AbortSignal.any([this.signal, AbortSignal.timeout(10000), ...(taskSignal ? [taskSignal] : [])]) })
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location'); await response.body?.cancel()
          if (!location) return ''; url = new URL(location, checked).href; continue
        }
        if (!response.ok || !/^image\/(png|jpeg|webp|gif|svg\+xml|avif)(?:;|$)/i.test(response.headers.get('content-type') ?? '')) { await response.body?.cancel(); return '' }
        const mime = response.headers.get('content-type')!.split(';')[0]
        if (Number(response.headers.get('content-length')) > 10 * 1024 * 1024) { await response.body?.cancel(); return '' }
        const chunks: Uint8Array[] = []; let size = 0
        const reader = response.body?.getReader()
        if (!reader) return ''
        try {
          while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 10 * 1024 * 1024) { await reader.cancel(); return '' }; chunks.push(part.value) }
        } finally { reader.releaseLock() }
        const result = `data:${mime};base64,${Buffer.concat(chunks).toString('base64')}`
        await mkdir(this.directory, { recursive: true })
        await writeFile(path, result)
        return result
      }
    } catch {}
    return ''
  }
  async cleanup() {
    await mkdir(this.directory, { recursive: true })
    for (const file of await readdir(this.directory)) {
      if (!/^[a-f0-9]{64}\.asset$/.test(file)) continue
      const path = join(this.directory, file)
      try { if (Date.now() - (await stat(path)).mtimeMs > this.config.cacheTtl) await unlink(path) } catch {}
    }
  }
}
