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
/** FIFO slots for work that can expire while waiting. */
export class ConcurrencyLimit {
  private waiters = new Set<() => void>()
  constructor(private available: number) {}
  async acquire(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    if (this.available > 0) { this.available--; return }
    return new Promise<void>((resolve, reject) => {
      const ready = () => { this.waiters.delete(ready); signal.removeEventListener('abort', abort); resolve() }
      const abort = () => { this.waiters.delete(ready); reject(new Error('渲染排队超时或已取消')) }
      this.waiters.add(ready)
      signal.addEventListener('abort', abort, { once: true })
    })
  }
  release() {
    const next = this.waiters.values().next().value
    if (next) next()
    else this.available++
  }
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
