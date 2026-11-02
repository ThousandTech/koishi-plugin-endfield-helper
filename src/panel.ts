import { EndfieldClient, unwrap } from './client'
import { array, callerFor, number as n, object as o, string as s, type Binding, type Data, type View } from './types'
import { detailOf, label, localAsset, rarity, user } from './views'

export const templateId = (...items: Data[]): string => {
  for (const item of items) { const id = item?.template_id ?? item?.templateId ?? item?.char_id ?? item?.charId ?? item?.template?.id ?? item?.template?.template_id ?? item?.template?.raw_name ?? item?.raw_name; if (id) return s(id) }
  return ''
}
export const characterName = (...items: Data[]): string => {
  for (const item of items) {
    const name = [item?.name_cn, item?.nameCn, item?.name, item?.template?.name_cn, item?.template?.nameCn, item?.template?.name]
      .map(value => s(value).trim()).find(Boolean)
    if (name) return name
  }
  // The backend currently omits the administrator's name from synced/showcase records.
  return items.some(item => templateId(item) === 'chr_9000_endmin') ? '管理员' : ''
}
export function showcase(raw: Data | undefined): { roleId: string; chars: Data[] } {
  const d = o(raw?.data ?? raw); const role = o(d.role_profile ?? d.role ?? d.role_info ?? d.roleInfo)
  return { roleId: s(role.role_id ?? role.roleId ?? d.role_id ?? d.roleId), chars: array(role.char_data ?? d.chars ?? d.showcase_chars ?? d.showcaseChars ?? role.chars) }
}
export function processedStats(processed: Data): Data {
  const agg = array(processed.aggregated_attributes), core = o(processed.core_stats)
  const find = (key: string) => agg.find(a => a.attr_type?.raw_name === key)?.final
  const derived = o(processed.derived_stats ?? processed.summary_stats ?? processed.ui)
  const pct = (v: any, fraction = true) => typeof v === 'number' ? `${Math.round(v * (fraction ? 100 : 1) * 10) / 10}%` : ''
  return { summary: { hp: Math.round(n(core.hp)) || '', atk: Math.round(n(core.atk)) || '', def: Math.round(n(core.def)) || '', strength: Math.round(n(find('Str'))) || '', agility: Math.round(n(find('Agi'))) || '', wisdom: Math.round(n(find('Wisd'))) || '', will: Math.round(n(find('Will'))) || '', critical_rate_pct: pct(find('CriticalRate')), critical_damage_pct: pct(derived.critical_damage_pct ?? derived.critical_damage, false) } }
}
export function panelStats(raw: Data): Data {
  if (raw.panel?.summary && Object.keys(raw.panel.summary).length) {
    const summary = { ...raw.panel.summary }
    for (const key of ['critical_rate_pct', 'critical_damage_pct']) if (typeof summary[key] === 'number') summary[key] = `${Math.round(summary[key] * (summary[key] <= 1 ? 100 : 1) * 10) / 10}%`
    return { ...raw.panel, summary, hint: raw.panel.hint || '' }
  }
  return processedStats(o(raw.processed))
}
function displayText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ''
  const item = o(value)
  for (const key of ['name', 'name_cn', 'nameCn', 'zh_CN', 'zh-CN', 'zh', 'cn', 'value', 'text', 'label', 'description', 'desc', 'displayName', 'display_name', 'url', 'src', 'raw_name']) {
    const text = displayText(item[key])
    if (text) return text
  }
  return ''
}
const firstText = (...values: unknown[]) => values.map(displayText).find(Boolean) || ''
const displayNumber = (value: unknown, fallback = 0) => n(o(value).value ?? value, fallback)
function formatEffect(effect: unknown, params: unknown): string {
  const values = o(params)
  return displayText(effect).replace(/\{([a-zA-Z0-9_]+)(?::(0(?:\.0+)?%?))?\}/g, (token, key: string, format?: string) => {
    const value = values[key]
    if (value == null) return token
    const text = displayText(value)
    if (!format) return text
    const spec = /^0(?:\.(0+))?(%)?$/.exec(format)
    const number = Number(text)
    if (!spec || !Number.isFinite(number)) return text
    const precision = spec[1]?.length ?? 0
    return `${(spec[2] ? number * 100 : number).toFixed(precision)}${spec[2] ? '%' : ''}`
  }).replace(/<@[^>]+>|<\/>/g, '')
}
function equipment(raw: Data | undefined): Data | null {
  if (!raw) return null
  const e = raw.equipData ?? raw.weaponData ?? raw.tacticalItemData ?? raw
  const name = displayText(e.name)
  if (!name) return null
  const gemRaw = raw.gem ?? e.gem, gemData = gemRaw?.gemData ?? gemRaw
  const r = rarity(e.rarity), gRarity = rarity(gemData?.rarity ?? s(gemData?.templateId).match(/\d+$/)?.[0])
  const gemName = displayText(gemData?.name)
  return { name, iconUrl: firstText(e.iconUrl, e.icon), level: displayNumber(raw.level ?? e.level, 1), stars: Array.from({ length: r }, (_, i) => i + 1),
    suitName: firstText(raw.equipSuitData, raw.suit, e.equipSuitData, e.suit), suitCount: 1,
    breakthroughLevel: raw.breakthroughLevel == null ? null : displayNumber(raw.breakthroughLevel), refineLevel: raw.refineLevel == null ? null : displayNumber(raw.refineLevel) + 1,
    passiveSkills: array(e.skills).map(x => firstText(x?.value, x?.name, x)).filter(Boolean),
    gem: gemName ? { name: gemName, icon: firstText(gemData.iconUrl, gemData.icon), rarity: gRarity, stars: Array.from({ length: gRarity }, (_, i) => i + 1), level: displayNumber(gemRaw.level, 1), gemSkills: array(gemData.skills).map(x => firstText(x?.value, x?.name, x)).filter(Boolean) } : null }
}
export function operatorView(b: Binding, full: Data, matched: Data, stats: Data): View {
  const detail = detailOf(full), char = o(detail.charData), level = n(detail.level, 1), potential = Math.max(0, Math.min(5, n(detail.potentialLevel))), r = rarity(char.rarity)
  const skills = array(char.skills).map(sk => ({ name: sk.name || '未知', iconUrl: sk.iconUrl || '', typeLabel: label(sk.type), level: detail.userSkills?.[sk.id]?.level ?? 1, maxLevel: detail.userSkills?.[sk.id]?.maxLevel ?? '' }))
  while (skills.length < 4) skills.push({ empty: true } as any)
  const equips = Object.fromEntries(['weapon', 'bodyEquip', 'armEquip', 'firstAccessory', 'secondAccessory'].map(k => [k, equipment(detail[k])]))
  const suitCounts: Record<string, number> = {}
  for (const k of ['bodyEquip', 'armEquip', 'firstAccessory', 'secondAccessory']) { const e = equips[k]; if (e?.suitName) suitCounts[e.suitName] = (suitCounts[e.suitName] || 0) + 1 }
  for (const k of ['bodyEquip', 'armEquip', 'firstAccessory', 'secondAccessory']) { const e = equips[k]; if (e?.suitName) e.suitCount = suitCounts[e.suitName] }
  const tactical = detail.tacticalItem?.tacticalItemData ?? detail.tacticalItem
  const data = { ...equips, name: char.name || matched.name || '未知', level, stars: Array.from({ length: r }), rarity: r, potentialLevel: potential,
    potentialStars: Array.from({ length: 5 }, (_, i) => ({ active: i < potential, index: i + 1 })), evolvePhase: n(detail.evolvePhase), displaySkills: skills.slice(0, 4),
    illustrationUrl: char.illustrationUrl || char.fullAvatarUrl || matched.illustrationUrl || matched.fullAvatarUrl || '',
    ...user(b), profession: label(char.profession), property: label(char.property), weaponTypeName: label(char.weaponType),
    tagsList: array<any>(char.tags).map(t => typeof t === 'string' ? t : t.name).filter(Boolean), panelStats: stats,
    tacticalItem: displayText(tactical?.name) ? { name: displayText(tactical.name), iconUrl: firstText(tactical.iconUrl, tactical.icon), activeEffect: formatEffect(tactical.activeEffect, tactical.activeEffectParams) } : null }
  return { template: 'operator/operator', data, text: `【${data.name}】Lv.${level} 潜能 ${potential}\n${Object.entries(stats.summary ?? {}).map(([k, v]) => `${k}: ${v || '—'}`).join('\n')}\n${stats.hint || ''}\n武器：${equips.weapon?.name || '无'}\n技能：${skills.filter(x => !(x as any).empty).map(x => `${x.name} Lv.${x.level}`).join(' / ')}` }
}
export class Panels {
  constructor(readonly client: EndfieldClient) {}
  async available(b: Binding) {
    const c = callerFor(b)
    const [cached, friend] = await Promise.all([
      this.client.pages(c, '/api/panel/chars', 'synced_chars', { page_size: 50 }),
      // Let the backend resolve the friend role ID from the token; it differs from the game account role ID.
      this.client.optional(this.client.get(c, '/api/friend/detail')),
    ])
    return { cached, friend: showcase(friend) }
  }
  async panel(b: Binding, name: string): Promise<View> {
    const c = callerFor(b), note = await this.client.game(c, 'note', b.roleId, b.serverId)
    const chars = array(note.chars)
    let matched = chars.find(ch => ch.name === name)
    if (!matched) { const matches = chars.filter(ch => s(ch.name).includes(name)); if (matches.length > 1) throw new Error(`名称不唯一：${matches.map(ch => ch.name).join('、')}`); matched = matches[0] }
    if (!matched) throw new Error(`当前角色未持有干员「${name}」。`)
    if (!matched.id) throw new Error('干员缺少实例 ID，无法获取完整面板。')
    const full = await this.client.game(c, 'card/char', b.roleId, b.serverId, { instId: matched.id })
    const available = await this.available(b)
    const fullChar = o(detailOf(full).charData)
    const matchedId = templateId(matched, fullChar)
    const matches = (ch: Data) => (matchedId && templateId(ch) === matchedId) || characterName(ch) === matched!.name
    const friendHit = available.friend.chars.find(matches)
    const cachedHit = available.cached.records.find(matches)
    const id = templateId(matched) || (cachedHit || friendHit ? templateId(fullChar, cachedHit ?? {}, friendHit ?? {}) : '')
    const unsynced = '数据未同步，请发送「同步面板」，并将干员放到主页展示。'
    let stats: Data = { summary: {}, hint: unsynced }
    let computeError = ''
    if (id) {
      const cached = await this.client.optional(this.client.get(c, `/api/panel/char/${encodeURIComponent(id)}`))
      if (cached) { stats = panelStats(cached); computeError = s(cached.compute_error) }
      if (!stats.summary?.hp) {
        const friendId = templateId(friendHit ?? {}) || id
        const result = await this.client.optional(this.client.get(c, '/api/friend/char', { role_id: available.friend.roleId || b.roleId, template_id: friendId, char_id: friendId }))
        if (result) { const fallback = panelStats(result); if (fallback.summary?.hp) stats = fallback; computeError ||= s(result.compute_error) }
      }
    }
    if (!stats.summary?.hp) stats.hint = /panel runtime tables missing/i.test(computeError) ? '后端缺少面板属性计算资源表，已获取展示数据但暂时无法计算属性。' : computeError ? '面板属性计算异常，后端无法计算此干员属性，请等待修复。' : id && !friendHit ? '未找到好友展示角色，请将干员放到主页展示后同步。' : unsynced
    if (!available.cached.complete) stats.hint = `${stats.hint || ''} 同步缓存列表不完整。`.trim()
    const view = operatorView(b, full, matched, stats)
    Object.assign(view.data, user(b, note))
    return view
  }
  async list(b: Binding, bg: string): Promise<View> {
    const detail = detailOf(await this.client.game(callerFor(b), 'card/detail', b.roleId, b.serverId, { userId: b.roleId }))
    const available = await this.available(b)
    const synced = new Map(available.cached.records.map((ch, i) => [templateId(ch), i]))
    const friends = new Set(available.friend.chars.map(ch => templateId(ch)))
    const colors: Data = { 物理: 'PHY', 灼热: 'FIRE', 寒冷: 'ICE', 电磁: 'ELEC', 自然: 'NATURE' }
    const palette: Record<string, [string, string]> = { PHY: ['#888888', 'rgba(136,136,136,0.5)'], FIRE: ['#FF623D', 'rgba(255,98,61,0.5)'], ELEC: ['#FFC000', 'rgba(255,192,0,0.5)'], ICE: ['#21C6D0', 'rgba(33,198,208,0.5)'], NATURE: ['#9EDC23', 'rgba(158,220,35,0.5)'] }
    const operators = array(detail.chars).map(c => {
      const d = o(c.charData ?? c), id = templateId(c, d), name = s(d.name, '未知'), profession = label(d.profession), property = label(d.property)
      return { name, nameChars: Array.from(name), level: n(c.level), rarity: rarity(d.rarity), templateId: id, profession, property, imageUrl: d.avatarRtUrl || d.illustrationUrl || '',
        professionIcon: profession ? localAsset(`meta/class/${profession}.jpg`) : '', propertyIcon: property ? localAsset(`meta/attrpanle/${property}.jpg`) : '',
        phaseIcon: localAsset(`meta/phases/phase-${n(c.evolvePhase)}.png`), potentialLevel: n(c.potentialLevel), evolvePhase: n(c.evolvePhase), colorCode: colors[property] || 'PHY',
        accent: palette[colors[property] || 'PHY'][0], accentSemi: palette[colors[property] || 'PHY'][1],
        isFriendShowcase: synced.has(id) || friends.has(id), syncOrder: synced.get(id) ?? Infinity }
    }).sort((a, b) => Number(b.isFriendShowcase) - Number(a.isFriendShowcase) || a.syncOrder - b.syncOrder || b.rarity - a.rarity || b.level - a.level)
    return { template: 'operator/list', data: { ...user(b, detail), totalCount: operators.length, operators, listBgFile: bg === 'random' ? (Math.random() > .5 ? 'bg1.png' : 'bg2.png') : bg,
      pageWidth: 1916, listCardWidthPx: 300, listColumnCount: 6, listGapPx: 12, listContentWidth: 1860, listPageWidth: 1916, listCardScale: .375 },
      text: `干员列表（${operators.length}）${available.cached.complete ? '' : ' 同步状态列表不完整'}\n${operators.map(ch => `${ch.name} Lv.${ch.level} ${ch.rarity}星${ch.isFriendShowcase ? ' 展示/同步' : ''}`).join('\n') || '暂无干员。'}` }
  }
}
