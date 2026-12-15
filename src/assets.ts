import { lookup } from 'node:dns/promises'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, readdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { request } from 'node:https'
import type { IncomingMessage } from 'node:http'
import ipaddr from 'ipaddr.js'
import { type Config, maxImageConcurrency } from './config'
import { ConcurrencyLimit } from './lifecycle'

const officialHosts = ['shallow.ink', 'skland.com', 'skport.com', 'hypergryph.com', 'hg-cdn.com', 'hypergryph.net', 'gryphline.com', 'gryphline.net', 'ak.hypergryph.com', 'bbs.hycdn.cn', 'static.prts.wiki', 'prts.wiki']
const matches = (host: string, allowed: string) => host === allowed || host.endsWith('.' + allowed)
export function assetMime(contentType: string, data: Uint8Array): string {
  const declared = contentType.split(';', 1)[0].trim().toLowerCase()
  if (/^image\/(png|jpeg|webp|gif|svg\+xml|avif)$/.test(declared)) return declared
  if (declared !== 'application/octet-stream') return ''
  const bytes = Buffer.from(data)
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return ''
}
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
  private readonly downloads = new ConcurrencyLimit(maxImageConcurrency)
  constructor(readonly directory: string, readonly config: Config, readonly signal: AbortSignal) {}
  async get(raw: string, taskSignal?: AbortSignal): Promise<string> {
    if (!raw || !/^https:\/\//i.test(raw)) return ''
    const id = createHash('sha256').update(raw).digest('hex')
    const path = join(this.directory, id + '.asset')
    try { if (Date.now() - (await stat(path)).mtimeMs < this.config.cacheTtl) return await readFile(path, 'utf8') } catch {}
    const task = AbortSignal.any(taskSignal ? [this.signal, taskSignal] : [this.signal])
    try { await this.downloads.acquire(task) } catch { return '' }
    try {
      let url = raw
      for (let redirects = 0; redirects < 5; redirects++) {
        task.throwIfAborted()
        const checked = await validateAssetUrl(url, this.config.assetHosts)
        // Pin the checked public address on the actual socket, preventing DNS-rebinding
        // between validation and connection. TLS still verifies the original hostname.
        const addresses = await lookup(checked.hostname, { all: true })
        if (!addresses.length || addresses.some(a => ipaddr.process(a.address).range() !== 'unicast')) return ''
        const address = addresses[0]
        const signal = AbortSignal.any([task, AbortSignal.timeout(20000)])
        signal.throwIfAborted()
        const response = await new Promise<IncomingMessage>((resolve, reject) => {
          const req = request(checked, { signal, family: address.family,
            lookup: (_host, _options, callback) => callback(null, address.address, address.family),
          }, resolve)
          req.on('error', reject); req.end()
        })
        if ([301, 302, 303, 307, 308].includes(response.statusCode || 0)) {
          const location = response.headers.location; response.destroy()
          if (!location) return ''; url = new URL(location, checked).href; continue
        }
        const contentType = response.headers['content-type'] ?? ''
        if (response.statusCode !== 200 || (!/^image\/(png|jpeg|webp|gif|svg\+xml|avif)(?:;|$)/i.test(contentType) && !/^application\/octet-stream(?:;|$)/i.test(contentType))) { response.destroy(); return '' }
        if (Number(response.headers['content-length']) > 10 * 1024 * 1024) { response.destroy(); return '' }
        const chunks: Uint8Array[] = []; let size = 0
        try {
          for await (const chunk of response) { size += chunk.length; if (size > 10 * 1024 * 1024) return ''; chunks.push(chunk) }
        } finally { response.destroy() }
        const data = Buffer.concat(chunks)
        const mime = assetMime(contentType, data)
        if (!mime) return ''
        const result = `data:${mime};base64,${data.toString('base64')}`
        await mkdir(this.directory, { recursive: true })
        await writeFile(path, result)
        return result
      }
    } catch {} finally { this.downloads.release() }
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
