import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile, utimes, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const mocks = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }))
vi.mock('node:dns/promises', () => ({ lookup: mocks.lookup }))
vi.mock('node:https', () => ({ request: mocks.request }))
import { Assets, validateAssetUrl } from '../src/assets'
import { defaults } from '../src/config'

describe('material fetch boundaries', () => {
  let directory: string
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'endfield-assets-'))
    mocks.lookup.mockReset().mockResolvedValue([{ address: '93.184.216.34', family: 4 }])
    mocks.request.mockReset()
  })
  afterEach(async () => { await rm(directory, { recursive: true, force: true }) })
  const assets = () => new Assets(directory, defaults, new AbortController().signal)
  function reply(headers: Record<string, string | undefined>, status = 200, body = 'image') {
    mocks.request.mockImplementationOnce((_url, options, callback) => {
      const req = new EventEmitter() as EventEmitter & { end(): void }
      req.end = () => { const response = Readable.from([Buffer.from(body)]) as any; response.statusCode = status; response.headers = headers; callback(response) }
      return req
    })
  }
  it('shares six download slots across renders and skips cancelled waiters', async () => {
    const a = assets(), cancelled = new AbortController()
    const finishes: (() => void)[] = []
    mocks.request.mockImplementation((_url, _options, callback) => {
      const req = new EventEmitter()
      return Object.assign(req, { end() {
        finishes.push(() => callback(Object.assign(Readable.from([Buffer.from('image')]), {
          statusCode: 200, headers: { 'content-type': 'image/png' },
        })))
      } })
    })
    const get = (i: number, signal?: AbortSignal) => a.get(`https://static.skland.com/${i}.png`, signal)
    const active = Array.from({ length: 6 }, (_, i) => get(i))
    await vi.waitFor(() => expect(finishes).toHaveLength(6))
    const dropped = get(6, cancelled.signal), last = get(7)
    cancelled.abort()
    expect(await dropped).toBe('')
    expect(mocks.request).toHaveBeenCalledTimes(6)
    finishes.shift()!()
    await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(7))
    for (const finish of finishes) finish()
    expect((await Promise.all([...active, last])).every(Boolean)).toBe(true)
  })
  it('pins a validated public address and caches successful images', async () => {
    reply({ 'content-type': 'image/png' })
    const a = assets(), url = 'https://static.skland.com/test.png'
    expect(await a.get(url)).toBe('data:image/png;base64,aW1hZ2U=')
    expect(await a.get(url)).toBe('data:image/png;base64,aW1hZ2U=')
    expect(mocks.request).toHaveBeenCalledOnce()
    const opts = mocks.request.mock.calls[0][1], callback = vi.fn()
    opts.lookup('static.skland.com', {}, callback)
    expect(callback).toHaveBeenCalledWith(null, '93.184.216.34', 4)
  })
  it('accepts a WebP signature when the asset host sends a generic content type', async () => {
    const webp = Buffer.from('524946460000000057454250', 'hex')
    reply({ 'content-type': 'application/octet-stream' }, 200, webp.toString('binary'))
    expect(await assets().get('https://bbs.hycdn.cn/asset/sticker/test.webp'))
      .toBe(`data:image/webp;base64,${webp.toString('base64')}`)
  })
  it('allows the Endfield image host returned by the game API', async () => {
    await expect(validateAssetUrl('https://bbs.hycdn.cn/image/test.png')).resolves.toMatchObject({ hostname: 'bbs.hycdn.cn' })
  })
  it('rejects a redirect to a private target before another socket is created', async () => {
    reply({ location: 'https://127.0.0.1/private.png' }, 302)
    expect(await assets().get('https://static.skland.com/test.png')).toBe('')
    expect(mocks.request).toHaveBeenCalledOnce()
  })
  it('rechecks allowed redirect hosts and rejects mixed public/private DNS', async () => {
    mocks.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }, { address: '192.168.1.1', family: 4 }])
    await expect(validateAssetUrl('https://static.skland.com/test.png')).rejects.toThrow('非公网')
    expect(mocks.request).not.toHaveBeenCalled()
  })
  it.each([{ 'content-type': 'text/html' }, { 'content-type': 'image/png', 'content-length': '10485761' }])('does not cache unacceptable responses %j', async headers => {
    reply(headers)
    expect(await assets().get('https://static.skland.com/test.png')).toBe('')
    expect(await readdir(directory)).toEqual([])
  })
  it('cleans expired cache entries without touching unrelated files', async () => {
    const old = join(directory, 'a'.repeat(64) + '.asset'), keep = join(directory, 'keep.txt')
    await writeFile(old, 'old'); await writeFile(keep, 'keep'); await utimes(old, 0, 0)
    await assets().cleanup()
    expect(await readdir(directory)).toEqual(['keep.txt'])
  })
})
