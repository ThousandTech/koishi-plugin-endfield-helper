export class Lifetime {
  private controller = new AbortController()
  get signal() { return this.controller.signal }
  close() { this.controller.abort(new Error('插件已卸载')) }
}
export async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  await new Promise<void>((resolve, reject) => {
    const finish = () => { signal?.removeEventListener('abort', abort); resolve() }
    const timer = setTimeout(finish, Math.max(0, ms))
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(signal?.reason ?? new Error('已取消')) }
    signal?.addEventListener('abort', abort, { once: true })
  })
}
/** Serialize modifications per owner, without blocking unrelated users. */
export class KeyLock {
  private tails = new Map<string, Promise<unknown>>()
  async run<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve()
    const next = previous.catch(() => {}).then(work)
    this.tails.set(key, next)
    try { return await next } finally { if (this.tails.get(key) === next) this.tails.delete(key) }
  }
}
