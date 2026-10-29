import { createHash, randomUUID } from 'node:crypto'
import { Context } from 'koishi'
import { KeyLock } from './lifecycle'
import type { Attendance, Binding, Delivery, Subscription, SubscriptionKind, Target } from './types'

declare module 'koishi' {
  interface Tables {
    endfield_binding: Binding
    endfield_subscription: Subscription
    endfield_delivery: Delivery
    endfield_attendance: Attendance
  }
}
export const key = (...parts: unknown[]): string => createHash('sha256').update(JSON.stringify(parts)).digest('hex')
export function defineModels(ctx: Context) {
  ctx.model.extend('endfield_binding', {
    id: 'string', platform: 'string', userId: 'string', botId: 'string', provider: 'string',
    serverId: 'integer', roleId: 'string', backendId: 'string', token: 'text', nickname: 'string',
    serverName: 'string', primary: 'boolean', createdAt: 'unsigned(8)',
  }, { primary: 'id', unique: [['platform', 'userId', 'provider', 'serverId', 'roleId']] })
  ctx.model.extend('endfield_subscription', {
    id: 'string', userId: 'string', type: 'string', platform: 'string', botId: 'string',
    kind: 'string', targetId: 'string', guildId: 'string', since: 'unsigned(8)',
    bindingId: 'string', armed: 'boolean', states: 'json', revision: 'string',
  }, { primary: 'id' })
  ctx.model.extend('endfield_delivery', {
    id: 'string', subscriptionId: 'string', announcementId: 'string', publishedAt: 'unsigned(8)', sentAt: 'unsigned(8)',
  }, { primary: 'id' })
  ctx.model.extend('endfield_attendance', {
    id: 'string', bindingId: 'string', date: 'string', attempts: 'integer', success: 'boolean',
    lastAttempt: 'unsigned(8)', message: 'text',
  }, { primary: 'id' })
}
export class Store {
  readonly lock = new KeyLock()
  constructor(readonly ctx: Context) {}
  get db() { return this.ctx.database }
  list(platform: string, userId: string) { return this.db.get('endfield_binding', { platform, userId }, { sort: { createdAt: 'asc', id: 'asc' } }) }
  async primary(platform: string, userId: string) { const rows = await this.list(platform, userId); return rows.find(r => r.primary) ?? rows[0] }
  async save(binding: Binding) {
    return this.lock.run(key(binding.platform, binding.userId), async () => {
      await this.db.set('endfield_binding', { platform: binding.platform, userId: binding.userId }, { primary: false })
      await this.db.upsert('endfield_binding', [{ ...binding, primary: true }])
      await this.resetEdges(binding.platform, binding.userId)
    })
  }
  async setPrimary(b: Binding) {
    return this.lock.run(key(b.platform, b.userId), async () => {
      await this.db.set('endfield_binding', { platform: b.platform, userId: b.userId }, { primary: false })
      await this.db.set('endfield_binding', { id: b.id }, { primary: true })
      await this.resetEdges(b.platform, b.userId)
    })
  }
  async remove(b: Binding) {
    return this.lock.run(key(b.platform, b.userId), async () => {
      await this.db.remove('endfield_binding', { id: b.id })
      const rows = await this.list(b.platform, b.userId)
      if (rows.length && !rows.some(r => r.primary)) await this.db.set('endfield_binding', { id: rows[0].id }, { primary: true })
      await this.db.remove('endfield_attendance', { bindingId: b.id })
      await this.resetEdges(b.platform, b.userId)
    })
  }
  async invalidToken(token: string) { for (const b of await this.db.get('endfield_binding', { token })) await this.remove(b) }
  private async resetEdges(platform: string, userId: string) {
    for (const type of ['stamina', 'ticket'] as const) await this.db.set('endfield_subscription', { platform, userId, type }, { bindingId: '', armed: false, states: {}, revision: randomUUID() })
  }
  subscriptionId(type: SubscriptionKind, target: Target, userId: string) {
    return type === 'announcement' ? key(type, target.platform, target.botId, target.kind, target.targetId)
      : key(type, target.platform, userId)
  }
  async subscribe(type: SubscriptionKind, target: Target, userId: string, now = Date.now()) {
    const id = this.subscriptionId(type, target, userId)
    // Re-subscribing to announcements retains existing delivery history and original start time.
    const old = (await this.db.get('endfield_subscription', { id }))[0]
    if (old && type === 'announcement') return
    await this.db.upsert('endfield_subscription', [{ id, ...target, userId, type, since: now,
      bindingId: '', armed: false, states: {}, revision: randomUUID() }])
  }
  async unsubscribe(type: SubscriptionKind, target: Target, userId: string) {
    const id = this.subscriptionId(type, target, userId)
    await this.db.remove('endfield_subscription', { id })
    await this.db.remove('endfield_delivery', { subscriptionId: id })
  }
}
