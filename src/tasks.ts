import type { Context } from 'koishi'
import { EndfieldClient, ApiError } from './client'
import type { Config } from './config'
import { sleep } from './lifecycle'
import { key, Store } from './store'
import { announcementView } from './views'
import { announcementItemId, array, callerFor, number as n, object as o, string as s, type Attendance, type Binding, type Caller, type Data, type Subscription, type Target, type View } from './types'

export function zonedClock(now: number, timezone: string) {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  const p = Object.fromEntries(parts.map(p => [p.type, p.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}
export type Send = (target: Target, content: string | View) => Promise<void>
export class Tasks {
  private running = new Set<string>()
  private jobs = new Set<Promise<unknown>>()
  constructor(readonly ctx: Context, readonly store: Store, readonly client: EndfieldClient,
    readonly config: Config, readonly signal: AbortSignal, readonly send: Send,
    readonly now: () => number = Date.now) {}
  private async single(name: string, work: () => Promise<void>) {
    if (this.running.has(name) || this.signal.aborted) return
    this.running.add(name)
    try { await work() } finally { this.running.delete(name) }
  }
  start() {
    const launch = (name: string, interval: number, fn: () => Promise<void>) => {
      const tick = () => {
        const job = this.single(name, fn).catch(e => { if (!this.signal.aborted) this.ctx.logger('endfield').warn(`${name} 任务失败：${e instanceof ApiError ? e.kind : '内部错误'}`) })
        this.jobs.add(job); void job.finally(() => this.jobs.delete(job))
      }
      tick(); this.ctx.setInterval(tick, interval)
    }
    launch('announcement', this.config.announcementPollInterval * 60000, () => this.announcements())
    launch('stamina', this.config.staminaPollInterval * 60000, () => this.edges('stamina'))
    launch('ticket', this.config.ticketPollInterval * 60000, () => this.edges('ticket'))
    if (this.config.autoSignIn) launch('attendance', 60000, () => this.signInBatch())
  }
  async close() { await Promise.allSettled([...this.jobs]) }
  async announcements() {
    const subs = await this.store.db.get('endfield_subscription', { type: 'announcement' })
    if (!subs.length) return
    const cutoff = Math.min(...subs.map(s => s.since))
    const caller: Caller = { platform: subs[0].platform, botId: subs[0].botId, userId: subs[0].userId }
    const all: Data[] = []; const seen = new Set<string>(); let covered = false
    for (let page = 1; page <= 1000; page++) {
      const response = await this.client.get(caller, '/api/announcements', { page, page_size: 100 })
      const rawRows = response.list ?? response.announcements ?? response.items
      if (!Array.isArray(rawRows)) throw new Error('公告分页格式缺失')
      const rows = array(rawRows), fingerprint = JSON.stringify(rows.map(announcementItemId))
      if (rows.length && seen.has(fingerprint)) throw new Error('公告分页重复')
      seen.add(fingerprint); all.push(...rows)
      const oldest = Math.min(...rows.map(r => n(r.published_at_ts) * 1000))
      const totalPages = n(response.pages ?? response.total_pages)
      const total = Number(response.total)
      if (oldest < cutoff || !rows.length || totalPages > 0 && page >= totalPages || Number.isFinite(total) && all.length >= total || !totalPages && !Number.isFinite(total) && rows.length < 100) { covered = true; break }
    }
    if (!covered) throw new Error('公告补取未覆盖投递进度，保留重试')
    const rows = [...new Map(all.filter(r => announcementItemId(r)).map(r => [announcementItemId(r), r])).values()].sort((a, b) => n(a.published_at_ts) - n(b.published_at_ts) || announcementItemId(a).localeCompare(announcementItemId(b), undefined, { numeric: true }))
    for (const sub of subs) {
      const delivered = new Set((await this.store.db.get('endfield_delivery', { subscriptionId: sub.id })).map(r => r.announcementId))
      for (const item of rows) {
        this.signal.throwIfAborted()
        const itemId = announcementItemId(item)
        const publishedAt = n(item.published_at_ts) * 1000
        if (!publishedAt || publishedAt < sub.since || delivered.has(itemId)) continue
        const current = (await this.store.db.get('endfield_subscription', { id: sub.id, revision: sub.revision }))[0]
        if (!current) break
        try {
          const detail = await this.client.get({ platform: sub.platform, botId: sub.botId, userId: sub.userId }, `/api/announcements/${encodeURIComponent(itemId)}`)
          await this.send(sub, announcementView(detail, this.config.timezone))
          this.signal.throwIfAborted()
          await this.store.db.upsert('endfield_delivery', [{ id: key(sub.id, itemId), subscriptionId: sub.id, announcementId: itemId, publishedAt, sentAt: this.now() }])
          await this.store.db.set('endfield_subscription', { id: sub.id, revision: sub.revision }, { since: publishedAt })
          delivered.add(itemId)
        } catch { break } // Do not advance past a failed send. Retried at the next poll.
      }
    }
  }
  async edges(type: 'stamina' | 'ticket') {
    for (const sub of await this.store.db.get('endfield_subscription', { type })) {
      this.signal.throwIfAborted()
      const b = await this.store.primary(sub.platform, sub.userId)
      if (!b) continue
      try {
        // Bind subscriptions to their most recently selected conversation/bot, not a historical login bot.
        const c = { ...callerFor(b), botId: sub.botId }
        const raw = await this.client.game(c, type === 'stamina' ? 'stamina' : 'domain', b.roleId, b.serverId)
        const same = sub.bindingId === b.id
        const states: Record<string, boolean> = same ? { ...sub.states } : {}
        const values: [string, boolean, string][] = []
        if (type === 'stamina') {
          const st = o(raw.stamina)
          if (!Number.isFinite(Number(st.current)) || !Number.isFinite(Number(st.max)) || n(st.max) <= 0) continue
          values.push(['stamina', n(st.current) >= n(st.max), `理智 ${st.current}/${st.max}`])
        } else {
          for (const [zi, zone] of array(raw.domain).entries()) for (const [si, settlement] of array(zone.settlements).entries()) {
            if (!Number.isFinite(Number(settlement.remainMoney)) || n(settlement.moneyMax) <= 0) continue
            values.push([`${zone.id || zone.name || zi}:${settlement.id || settlement.name || si}`, n(settlement.remainMoney) >= n(settlement.moneyMax), `${settlement.name || '聚落'} 调度券 ${settlement.remainMoney}/${settlement.moneyMax}`])
          }
        }
        const triggered = values.filter(([id, full]) => full && states[id] === true)
        for (const [id, full] of values) if (!full) states[id] = true
        const current = (await this.store.db.get('endfield_subscription', { id: sub.id, revision: sub.revision }))[0]
        const primary = await this.store.primary(sub.platform, sub.userId)
        if (!current || primary?.id !== b.id) continue
        if (triggered.length) {
          try {
            await this.send(sub, `【${type === 'stamina' ? '理智' : '调度券'}已满】${b.nickname}\n${triggered.map(([, , text]) => text).join('\n')}`)
            for (const [id] of triggered) states[id] = false
          } catch { /* Preserve the armed state when sending fails. */ }
        }
        this.signal.throwIfAborted()
        await this.store.db.set('endfield_subscription', { id: sub.id, revision: sub.revision }, { bindingId: b.id, states, armed: Object.values(states).some(Boolean) })
      } catch (e) { if (this.signal.aborted) throw e }
    }
  }
  async signOne(b: Binding, now = this.now()): Promise<Attendance> {
    const date = zonedClock(now, this.config.timezone).date, id = key(b.id, date)
    return this.store.lock.run(id, async () => {
      let state = (await this.store.db.get('endfield_attendance', { id }))[0]
      if (state?.success || state && (state.attempts >= 3 || now - state.lastAttempt < 300000)) return state
      this.signal.throwIfAborted()
      state = { id, bindingId: b.id, date, success: false, attempts: (state?.attempts ?? 0) + 1, lastAttempt: now, message: '签到请求中' }
      await this.store.db.upsert('endfield_attendance', [state])
      try {
        const response = await this.client.post(callerFor(b), '/api/endfield/attendance', undefined, { role_id: b.roleId, server_id: b.serverId })
        state.success = true
        state.message = response.already_signed ? '今日已签到' : `签到成功${array(response.awardIds).map(a => { const r = response.resourceInfoMap?.[s(a.id)] || a; return ` ${r.name || '奖励'} ×${r.count ?? a.count ?? 0}` }).join('')}`
      } catch (e) {
        if (this.signal.aborted) throw e
        state.message = e instanceof ApiError ? e.message : '签到失败'
      }
      // The request may have invalidated and removed this binding in the meantime.
      if ((await this.store.db.get('endfield_binding', { id: b.id })).length) await this.store.db.upsert('endfield_attendance', [state])
      return state
    })
  }
  async signInBatch() {
    await this.single('sign-in-batch', async () => {
      if (!this.config.autoSignIn || zonedClock(this.now(), this.config.timezone).time < this.config.autoSignInTime) return
      const rows = await this.store.db.get('endfield_binding', {})
      const results: string[] = []
      let attempted = false
      for (const b of rows) {
        this.signal.throwIfAborted()
        const now = this.now(), date = zonedClock(now, this.config.timezone).date, id = key(b.id, date)
        const state = (await this.store.db.get('endfield_attendance', { id }))[0]
        if (state?.success || state && (state.attempts >= 3 || now - state.lastAttempt < 300000)) continue
        if (attempted) await sleep(this.config.signInInterval, this.signal)
        const result = await this.signOne(b)
        attempted = true; results.push(`${b.nickname}：${result.message}（${result.attempts}/3）`)
      }
      if (results.length) for (const target of this.config.signInNotify) {
        try { await this.send(target, `森空岛自动签到\n${results.join('\n')}`) } catch { this.ctx.logger('endfield').warn('自动签到汇总发送失败') }
      }
    })
  }
}
