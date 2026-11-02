import type { Config } from './config'
import { array, backendUser, object, type Caller, type Data, type GachaRecord, type Page } from './types'

export class ApiError extends Error {
  constructor(readonly kind: 'network' | 'auth' | 'business' | 'empty' | 'aborted', message: string, readonly status = 0) { super(message) }
}
export function unwrap(value: unknown): any {
  let v = value
  for (let i = 0; i < 4; i++) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) break
    const d = object(v)
    if ('code' in d) {
      if (d.code !== 0 && d.code !== '0') {
        const code = typeof d.code === 'number' || typeof d.code === 'string' ? String(d.code) : '未知'
        const detail = typeof d.message === 'string' ? d.message : typeof d.msg === 'string' ? d.msg : ''
        const hint = detail.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 240)
        throw new ApiError('business', hint ? `后端业务请求失败（${code}）：${hint}` : `后端业务请求失败（错误码 ${code}）`)
      }
      if ('data' in d) { v = d.data; continue }
    } else if ('data' in d && Object.keys(d).every(k => ['data', 'message', 'msg', 'success'].includes(k))) {
      v = d.data; continue
    }
    break
  }
  if (v == null) throw new ApiError('empty', '后端暂无数据')
  return v
}
export class EndfieldClient {
  constructor(readonly config: Config, readonly signal: AbortSignal,
    private invalid: (token: string) => Promise<void> = async () => {},
    private transport: typeof fetch = fetch) {}
  async request<T = Data>(c: Caller, method: 'GET' | 'POST' | 'DELETE', path: string, params?: Data, body?: Data, signal?: AbortSignal): Promise<T> {
    const url = new URL(this.config.backendUrl.replace(/\/$/, '') + path)
    for (const [key, value] of Object.entries(params ?? {})) if (value !== undefined && value !== '') url.searchParams.set(key, String(value))
    const headers: Record<string, string> = { 'Content-Type': 'application/json', platform: 'bot', client_id: c.botId, platform_id: backendUser(c) }
    if (this.config.apiKey) headers['X-API-Key'] = this.config.apiKey
    if (c.token) headers['X-Framework-Token'] = c.token
    const combined = AbortSignal.any([this.signal, AbortSignal.timeout(this.config.requestTimeout), ...(signal ? [signal] : [])])
    try {
      const response = await this.transport(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: combined, redirect: 'error' })
      const raw = await response.json().catch(() => { throw new ApiError('business', `后端返回非 JSON 数据（HTTP ${response.status}）`, response.status) })
      const hint = String(object(raw).message ?? object(raw).msg ?? '')
      // A generic 401/403 (API key/subscription/role permissions) must never erase bindings.
      if ((response.status === 403 || [401, 403].includes(Number(object(raw).code))) && c.token && /无效的\s*framework token|framework token\s*无效|invalid framework token|会话已?过期|session (?:has )?expired/i.test(hint)) {
        await this.invalid(c.token)
        throw new ApiError('auth', '该授权已失效，关联绑定已清理，请重新绑定。', response.status)
      }
      if (!response.ok) throw new ApiError('business', `后端请求失败（HTTP ${response.status}）`, response.status)
      return unwrap(raw) as T
    } catch (e) {
      if (e instanceof ApiError) throw e
      if (this.signal.aborted || signal?.aborted) throw new ApiError('aborted', '操作已取消')
      throw new ApiError('network', combined.aborted ? '后端请求超时' : '后端网络请求失败')
    }
  }
  get<T = Data>(c: Caller, path: string, params?: Data, signal?: AbortSignal) { return this.request<T>(c, 'GET', path, params, undefined, signal) }
  post<T = Data>(c: Caller, path: string, body?: Data, params?: Data, signal?: AbortSignal) { return this.request<T>(c, 'POST', path, params, body, signal) }
  game(c: Caller, route: string, roleId: string, serverId: number, extra: Data = {}) {
    return this.get(c, `/api/endfield/${route}`, { roleId, serverId, ...extra })
  }
  async optional<T>(work: Promise<T>): Promise<T | undefined> {
    try { return await work } catch (e) { if (e instanceof ApiError && ['auth', 'aborted'].includes(e.kind)) throw e; return undefined }
  }
  async pages<T = Data>(c: Caller, path: string, key: string, params: Data = {}, maxPages = 1000): Promise<Page<T>> {
    const records: T[] = []
    const seen = new Set<string>()
    let expected: number | undefined
    for (let page = 1; page <= maxPages; page++) {
      try {
        const data = await this.get(c, path, { ...params, page })
        const rows = array<T>(Array.isArray(data) ? data : data[key])
        if (!Array.isArray(data) && !Array.isArray(data[key])) throw new ApiError('business', '分页数据格式缺失')
        const fingerprint = JSON.stringify(rows)
        if (rows.length && seen.has(fingerprint)) throw new ApiError('business', '后端重复返回同一页')
        seen.add(fingerprint)
        records.push(...rows)
        const meta = object(data)
        const total = Number(meta.total ?? meta.total_count)
        if (Number.isFinite(total)) expected = total
        const pages = Number(meta.pages ?? meta.total_pages)
        const size = Number(params.limit ?? params.page_size ?? 20)
        if (records.length >= (expected ?? Infinity) || (Number.isFinite(pages) && page >= pages) || (!rows.length || (!Number.isFinite(pages) && expected === undefined && rows.length < size))) {
          const complete = expected === undefined || records.length >= expected
          return { records, complete, pages: page, ...(!complete ? { error: '分页提前结束' } : {}) }
        }
      } catch (e) {
        if (e instanceof ApiError && ['auth', 'aborted'].includes(e.kind)) throw e
        return { records, complete: false, pages: page - 1, error: e instanceof Error ? e.message : '分页失败' }
      }
    }
    return { records, complete: false, pages: maxPages, error: '达到安全分页上限' }
  }
  gachaRecords(c: Caller, pools = '') { return this.pages<GachaRecord>(c, '/api/endfield/gacha/records', 'records', { pools, limit: 500 }) }
}
