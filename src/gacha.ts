import { array, number as n, object as o, string as s, type Binding, type Data, type GachaRecord, type Page, type View } from './types'
import { formatTime, user } from './views'

export const poolTypes: [string, string][] = [['limited', '限定角色'], ['joint', '联合寻访'], ['standard', '常驻角色'], ['weapon', '武器池'], ['beginner', '新手池']]
export function names(raw: unknown): string[] {
  return [...new Set((Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[、,，/|]/) : []).map(x => typeof x === 'string' ? x.trim() : s(x?.name || x?.name_cn)).filter(Boolean))]
}
export function poolUpNames(pool: Data): string[] {
  for (const raw of [pool.up_char_names, pool.up_weapon_names, pool.up_char_name, pool.up_weapon_name, pool.up_chars, pool.up_weapons]) {
    const list = names(raw)
    if (list.length) return list
  }
  return names([...array(pool.star6_chars), ...array(pool.star6_weapons)].filter(item => item.is_up))
}
export interface UpInfo { byPool: Record<string, string[]>; active: Record<string, { pool: string; names: string[] }> }
export function upInfo(pools: Data, activities: unknown, global: Data = {}): UpInfo {
  const info: UpInfo = { byPool: {}, active: {} }
  const put = (pool: string, list: string[]) => { if (pool && list.length) info.byPool[pool] = [...new Set([...(info.byPool[pool] || []), ...list])] }
  for (const p of array(pools.pools)) {
    const name = s(p.pool_name || p.name), key = s(p.pool_type)
    const list = poolUpNames(p)
    put(name, list)
    if (p.is_current || p.is_active) info.active[key] = { pool: name, names: list }
  }
  const acts = array(Array.isArray(activities) ? activities : o(activities).activities ?? o(activities).list)
  for (const act of acts) {
    const pool = s(act.name).split('·').slice(1).join('·').trim()
    const list = names(act.up)
    put(pool, list)
    const type = act.type === '武库申领' ? 'weapon' : act.type === '特许寻访' ? 'limited' : ''
    if (type && act.is_active && !info.active[type]) info.active[type] = { pool, names: list }
  }
  for (const p of [...array(global.stats?.pool_periods), ...array(global.stats?.weapon_pool_periods)]) put(s(p.pool_name), names(p.up_char_names || p.up_weapon_names))
  return info
}
export function isUp(name: string, pool: string, type: string, info: UpInfo): boolean | undefined {
  if (type === 'standard' || type === 'beginner') return undefined
  // Historical pools never inherit today's UP; missing history is explicitly unknown.
  const list = info.byPool[pool] || (info.active[type]?.pool === pool ? info.active[type].names : undefined)
  return list?.length ? list.includes(name) : undefined
}
export function seqCompare(a: GachaRecord, b: GachaRecord) {
  const x = s(a.seq_id), y = s(b.seq_id)
  if (/^\d+$/.test(x) && /^\d+$/.test(y)) return BigInt(x) < BigInt(y) ? -1 : BigInt(x) > BigInt(y) ? 1 : 0
  return n(a.gacha_ts) - n(b.gacha_ts) || x.localeCompare(y)
}
// Match Python's round(x), including ties to even, for legacy display metrics.
export const roundEven = (v: number) => Math.abs(v % 1) === .5 ? 2 * Math.round(v / 2) : Math.round(v)
const barColor = (count: number, max: number) => count < max * .6 ? 'green' : count < max * .9 ? 'yellow' : 'red'
export function analysisView(b: Binding, pages: Record<string, Page<GachaRecord>>, statsRaw: Data, info: UpInfo, icons: Record<string, string>, tz: string): View {
  const stats = o(statsRaw.stats ?? statsRaw)
  const upPools: Data[] = [], basePools: Data[] = [], weaponPools: Data[] = []
  const incomplete: string[] = []
  for (const [type, label] of poolTypes) {
    const page = pages[type]; if (!page) continue
    if (!page.complete) incomplete.push(label)
    const records = [...page.records].sort(seqCompare)
    let inherited = 0
    const pityMap = new Map<string, number>()
    for (const record of records) if (!record.is_free) { inherited++; pityMap.set(s(record.seq_id), inherited); if (n(record.rarity) === 6) inherited = 0 }
    const activePool = records.at(-1)?.pool_name
    const groups = new Map<string, GachaRecord[]>()
    for (const record of records) { const name = s(record.pool_name, '未知'); if (!groups.has(name)) groups.set(name, []); groups.get(name)!.push(record) }
    for (const [pool, rows] of groups) {
      const normal = rows.filter(r => !r.is_free), free = rows.filter(r => r.is_free)
      const max = type === 'weapon' ? 40 : 80, featured = type === 'limited' || type === 'joint'
      let pity = 0, freePity = 0, star6 = 0, ups = 0, unknown = 0, freeSix = 0
      const images: Data[] = []
      for (const record of normal) {
        pity++
        if (n(record.rarity) !== 6) continue
        star6++
        const name = s(record.char_name || record.item_name, '未知'), up = isUp(name, pool, type, info)
        if (up) ups++
        if (up === undefined && !['standard', 'beginner'].includes(type)) unknown++
        const count = featured ? pityMap.get(s(record.seq_id)) ?? pity : pity
        images.push({ name, pullCount: count, tag: ['standard', 'beginner'].includes(type) ? '' : up === true ? 'UP' : up === false ? '歪' : 'UP未知', badgeColor: up ? 'up' : up === false ? 'wai' : 'normal', barPercent: Math.min(100, Math.floor(count / max * 100)), barColorLevel: barColor(count, max), url: icons[name] || '', refLinePercent: null })
        pity = 0
      }
      images.reverse()
      for (const record of free) { freePity++; if (n(record.rarity) === 6) { freeSix++; if (featured) images.push({ name: record.char_name || record.item_name, pullCount: freePity, tag: '免费', badgeColor: 'free', barPercent: Math.min(100, freePity / 10 * 100), barColorLevel: 'green', url: icons[s(record.char_name || record.item_name)] || '', refLinePercent: null }); freePity = 0 } }
      const displayPity = featured ? pool === activePool ? inherited : null : pity
      const featuredMetric = featured || !!info.byPool[pool]?.length
      const metric = type === 'weapon' ? star6 ? `${roundEven(Math.floor(normal.length / 10) / star6)}抽` : '-'
        : featuredMetric ? ups && !unknown ? `${roundEven(normal.length / ups)}抽` : '-' : star6 ? `${roundEven(normal.length / star6)}抽` : '-'
      const entry: Data = { poolName: pool, latestSort: Math.max(0, ...rows.map(r => n(r.gacha_ts) || n(r.seq_id))), totalRaw: rows.length,
        total: displayPity ? `合计 ${rows.length} 抽 - 垫 ${displayPity}` : rows.length, star6, metric1Label: type === 'weapon' || !featuredMetric ? '每红花费' : '平均UP花费', metric1: metric,
        metric2Label: featuredMetric && star6 ? '不歪率' : '出红数', metric2: featuredMetric && star6 ? unknown ? '未知' : `${Math.round(ups / star6 * 1000) / 10}%` : star6,
        images, pitySinceLast6: displayPity, pityBarPercent: displayPity ? Math.min(100, displayPity / max * 100) : 0, pityBarColorLevel: barColor(displayPity || 0, max),
        freeTotal: featured ? freePity : 0, freeBarPercent: featured ? Math.min(100, freePity / 10 * 100) : 0, freeRaw: free.length, freeSix, inheritedPity: 0, inheritedPityPercent: 0,
        upCharAvatar: icons[info.byPool[pool]?.[0]] || images.find(i => i.url)?.url || '' }
      ;(type === 'weapon' ? weaponPools : featured ? upPools : basePools).push(entry)
    }
  }
  const avg = (pools: Data[]) => { const count = pools.reduce((a, p) => a + p.star6, 0); return count ? roundEven(pools.reduce((a, p) => a + p.totalRaw, 0) / count) : '-' }
  for (const rows of [upPools, basePools, weaponPools]) rows.sort((a, b) => b.latestSort - a.latestSort)
  const warning = incomplete.length ? `⚠ 数据不完整：${incomplete.join('、')}分页未完成，以下指标只基于已获取记录。` : ''
  const metricNote = '武器池「每红花费」沿用原版：floor(付费记录数/10)/六星数，按 Python round 取整；不是通常的单抽均值。'
  const data = { ...user(b), title: '抽卡分析', subtitle: warning || '个人数据', totalCount: stats.total_count ?? Object.values(pages).reduce((a, p) => a + p.records.length, 0), star6: stats.star6_count ?? 0, star5: stats.star5_count ?? 0, star4: stats.star4_count ?? 0,
    analysisTime: formatTime(Date.now(), tz), syncHint: `${warning ? warning + ' ' : ''}发送「抽卡分析同步」刷新。${metricNote}`, upPools, basePools, weaponPools, avgUpPull: avg(upPools), avgBasePull: avg(basePools), avgWeaponPull: avg(weaponPools) }
  return { template: 'gacha/gacha-analysis', data, text: `${warning}\n【抽卡分析】总抽数 ${data.totalCount}\n${[...upPools, ...basePools, ...weaponPools].map(p => `${p.poolName}：${p.total} / 六星 ${p.star6} / ${p.metric1Label} ${p.metric1} / 免费 ${p.freeRaw}（六星 ${p.freeSix}）`).join('\n') || '暂无抽卡数据，请先同步。'}\n${metricNote}`.trim() }
}
export function recordView(b: Binding, raw: Data, statsRaw: Data, page: number, info: UpInfo): View {
  const stats = o(statsRaw.stats ?? statsRaw)
  const records = array<GachaRecord>(raw.records).map((r, i) => ({ index: i + 1 + (page - 1) * 10, rarity: r.rarity, starClass: `star${r.rarity}`, name: r.char_name || r.item_name, isUp: isUp(s(r.char_name || r.item_name), r.pool_name, r.pool_type, info) === true, avatar: r.avatar || r.icon || '', free: !!r.is_free }))
  return { template: 'gacha/gacha-record', data: { ...user(b), title: '抽卡记录', totalCount: stats.total_count ?? 0, star6: stats.star6_count ?? 0, star5: stats.star5_count ?? 0, star4: stats.star4_count ?? 0, page,
    poolSections: [{ label: '最近记录', total: raw.total ?? records.length, page, pages: raw.pages ?? 1, hasRecords: !!records.length, records }] }, text: `抽卡记录（第 ${page}/${raw.pages ?? 1} 页）\n${records.map(r => `${r.index}. ★${r.rarity} ${r.name}${r.isUp ? ' UP' : ''}${r.free ? ' 免费' : ''}`).join('\n') || '暂无记录。'}` }
}
export function globalView(raw: Data, provider: string, period: string, tz: string): View {
  const stats = o(raw.stats ?? raw), pool = o(stats.current_pool)
  const poolSections = poolTypes.map(([key, label]) => {
    const d = o(stats.by_type?.[key]), rank = o(stats.ranking?.[key]), up = names(key === 'weapon' ? pool.up_weapon_names || pool.up_weapon_name : pool.up_char_names || pool.up_char_name)
    const ranking = (rows: unknown) => array(rows).map(r => ({ char_name: r.char_name || '-', count: r.count ?? 0, percent: n(r.percent).toFixed(1), isUp: up.includes(r.char_name) }))
    const dist = array(d.distribution), max = Math.max(1, ...dist.map(x => n(x.count)))
    return { key, label, total: n(d.total), star6: n(d.star6), star5: n(d.star5), star4: n(d.star4), avgPity: d.avg_pity == null ? '-' : n(d.avg_pity).toFixed(1), star6Rate: d.total ? `${(n(d.star6) / n(d.total) * 100).toFixed(2)}%` : '0%',
      distributionList: dist.map(x => ({ range: x.range || '-', count: n(x.count), height: Math.max(8, n(x.count) / max * 100) })), showRanking: key !== 'beginner', rankingList6: ranking(rank.six_star).slice(0, 8), rankingList5: ranking(rank.five_star).slice(0, 9), rankingTab6: '6星', rankingTab5: '5星' }
  })
  const periodData = array(stats.pool_periods).find(p => p.pool_name === period || (!period && names(p.up_char_names).includes(pool.up_char_name)))
  const rate = periodData?.star6_count ? n(periodData.up_count) / n(periodData.star6_count) * 100 : pool.up_percent ?? pool.up_rate
  const weaponData = array(stats.weapon_pool_periods).find(p => p.pool_name === period || (!period && names(p.up_weapon_names).includes(pool.up_weapon_name)))
  const weaponRate = weaponData?.star6_count ? n(weaponData.up_count) / n(weaponData.star6_count) * 100 : pool.up_weapon_percent ?? pool.up_weapon_rate
  const data = { title: `后端收录样本统计${provider === 'skport' ? '（国际服）' : ''}`, periodLabel: period || '当期 UP', totalPulls: n(stats.total_pulls), totalUsers: n(stats.total_users), star6: n(stats.star6_total),
    globalAvgPity: stats.avg_pity == null ? '-' : n(stats.avg_pity).toFixed(2), syncTime: formatTime(raw.last_update, tz) || (raw.cached ? '缓存约5分钟' : '刚刚'), showUpBlock: !!(pool.up_char_name || pool.up_char_names?.length || pool.up_weapon_name),
    upName: pool.up_char_name || names(pool.up_char_names).join('、'), upWeaponName: pool.up_weapon_name || '', upWinRate: rate == null ? '未知' : `${n(rate).toFixed(1)}%`, upWinRateNum: Math.max(0, Math.min(100, n(rate))),
    upWeaponWinRate: weaponRate == null ? '未知' : `${n(weaponRate).toFixed(1)}%`, upWeaponWinRateNum: Math.max(0, Math.min(100, n(weaponRate))), official: stats.by_channel?.official, bilibili: stats.by_channel?.bilibili,
    poolSections, periodHint: '全服统计仅为后端收录样本，不代表全部游戏用户。参数：全服统计 [干员或卡池] [国际服]' }
  return { template: 'gacha/global-stats', data, text: `${data.title}\n样本用户 ${data.totalUsers}，总抽数 ${data.totalPulls}，六星 ${data.star6}，平均 ${data.globalAvgPity} 抽\n${poolSections.map(p => `${p.label} ${p.total} 抽 / 六星 ${p.star6}`).join('\n')}\n${data.periodHint}` }
}
