/** Untyped backend extensions are confined to wire/display objects. Stable identifiers stay explicit. */
export type Data = Record<string, any>
export type Provider = 'skland' | 'skport'
export interface Caller { platform: string; userId: string; botId: string; token?: string }
export interface Role { role_id: string; server_id: number; nickname: string; provider?: Provider; is_default?: boolean; channel_name?: string; server_name?: string; level?: number }
export interface LoginResult { framework_token: string; available_roles?: Role[]; provider?: Provider }
export interface Binding {
  id: string; platform: string; userId: string; botId: string; provider: Provider;
  serverId: number; roleId: string; backendId: string; token: string;
  nickname: string; serverName: string; primary: boolean; createdAt: number
}
export interface Target { platform: string; botId: string; kind: 'private' | 'channel'; targetId: string; guildId: string }
export type SubscriptionKind = 'announcement' | 'stamina' | 'ticket'
export interface Subscription extends Target {
  id: string; userId: string; type: SubscriptionKind; since: number;
  bindingId: string; armed: boolean; states: Record<string, boolean>; revision: string
}
export interface Delivery { id: string; subscriptionId: string; announcementId: string; publishedAt: number; sentAt: number }
export interface Attendance { id: string; bindingId: string; date: string; attempts: number; success: boolean; lastAttempt: number; message: string }
export interface Character extends Data { id?: string; name?: string; template_id?: string; templateId?: string }
export interface PanelResult extends Data { panel?: { summary: Data; hint?: string }; processed?: Data; compute_error?: string }
export interface GachaRecord extends Data { seq_id: string | number; pool_type: string; pool_name: string; rarity: number; is_free?: boolean; char_name?: string; item_name?: string; gacha_ts?: number }
export interface Announcement extends Data { id: string; title: string; published_at_ts: number }
export interface Page<T> { records: T[]; complete: boolean; pages: number; error?: string }
export interface View { template: string; data: Data; text: string }
export const object = (v: unknown): Data => v && typeof v === 'object' && !Array.isArray(v) ? v as Data : {}
export const array = <T = Data>(v: unknown): T[] => Array.isArray(v) ? v : []
export const number = (v: unknown, fallback = 0): number => Number.isFinite(Number(v)) ? Number(v) : fallback
export const string = (v: unknown, fallback = ''): string => v == null ? fallback : String(v)
export const announcementItemId = (item: Data): string => string(item.item_id ?? item.id)
export function backendUser(c: Caller): string {
  // OneBot QQ IDs must remain bare numeric identifiers for this backend.
  return ['onebot', 'qq', 'qqguild'].includes(c.platform) && /^\d+$/.test(c.userId)
    ? c.userId : `${c.platform}:${c.userId}`
}
export const callerFor = (b: Binding): Caller => ({ platform: b.platform, userId: b.userId, botId: b.botId, token: b.token })
