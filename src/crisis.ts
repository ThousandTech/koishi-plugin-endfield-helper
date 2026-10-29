import { array, number as n, object as o, string as s, type Binding, type Data, type View } from './types'
import { detailOf, formatTime } from './views'
const pick = (d: Data, keys: string[], fallback: any = '') => { for (const k of keys) if (d[k] != null && d[k] !== '') return d[k]; return fallback }
const list = (value: unknown): Data[] => Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) as Data[] : []
const clean = (v: unknown) => s(v).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()
export function contracts(raw: Data): Data[] {
  const d = detailOf(raw)
  return list(d.crisisContract ?? d.crisis_contract ?? d.crisisContracts).map(raw => {
    const r = typeof raw === 'object' ? raw : { id: raw }; const status = o(r.status ?? r)
    return { ...r, id: s(pick(r, ['id', 'contractId', 'contract_id', 'activityId', 'activity_id'])), name: clean(pick(status, ['name', 'title', 'contractName', 'activityName'], r.id)),
      startTs: n(pick(status, ['startAtTs', 'startTs', 'start_ts'])), endTs: n(pick(status, ['endAtTs', 'endTs', 'end_ts'])) }
  }).filter(r => r.id)
}
export function pickContract(rows: Data[], query: string, now = Date.now() / 1000): Data | undefined {
  const q = query.replace(/\s/g, '').toLowerCase()
  if (!q) return rows.find(r => r.isInActivity || r.isActive || r.active) || rows.find(r => r.startTs <= now && r.endTs >= now) || rows[0]
  const exact = rows.find(r => s(r.id).toLowerCase() === q)
  if (exact) return exact
  const index = q.match(/^第?(\d+)(?:个|期|号)?$/)
  if (index && rows[n(index[1]) - 1]) return rows[n(index[1]) - 1]
  return rows.find(r => [r.name, r.title, r.activityName].some(v => s(v).replace(/\s/g, '').toLowerCase().includes(q)))
}
/** Tiny arithmetic parser for backend description placeholders. No eval, Function or code execution. */
export function evaluate(expression: string, params: Record<string, number>): number | undefined {
  const input = expression.replace(/[A-Za-z_][A-Za-z0-9_]*/g, name => Number.isFinite(params[name]) ? `(${params[name]})` : '?')
  if (!/^[\d+\-*/().\s]+$/.test(input)) return
  const tokens = input.match(/(?:\d+(?:\.\d*)?|\.\d+)|[+\-*/()]/g) || []; let pos = 0
  const factor = (): number => {
    const t = tokens[pos++]
    if (t === '-') return -factor()
    if (t === '+') return factor()
    if (t === '(') { const v = sum(); if (tokens[pos++] !== ')') throw Error(); return v }
    if (t === undefined || !/^[\d.]+$/.test(t)) throw Error()
    return Number(t)
  }
  const product = (): number => { let value = factor(); while (tokens[pos] === '*' || tokens[pos] === '/') { const op = tokens[pos++], right = factor(); value = op === '*' ? value * right : value / right }; return value }
  const sum = (): number => { let value = product(); while (tokens[pos] === '+' || tokens[pos] === '-') { const op = tokens[pos++], right = product(); value = op === '+' ? value + right : value - right }; return value }
  try { const value = sum(); return pos === tokens.length && Number.isFinite(value) ? value : undefined } catch { return }
}
export function indicatorDescription(item: Data, all: Map<string, Data>): string {
  const raw = pick(item, ['desc', 'description', 'content', 'effect'])
  return clean(s(raw).replace(/\{(?:@([^@{}]+)@)?([^{}:]+):([^{}]+)\}/g, (match, id, expr, fmt) => {
    const source = id ? all.get(id) || item : item
    const params: Record<string, number> = {}
    for (const key of ['descParams', 'descParam', 'desc_params', 'descParamList', 'desc_param_list', 'descParamMap', 'desc_param_map', 'descriptionParamMap', 'description_param_map', 'descriptionParams', 'templateParams', 'template_params', 'paramList', 'param_list', 'paramMap', 'param_map', 'params', 'param', 'parameters', 'blackboard', 'attrs', 'attr', 'attrMap', 'attributeMap', 'values', 'valueMap']) {
      const data = source[key]
      const pairs: [string, any][] = Array.isArray(data) ? data.map(d => [pick(d, ['key', 'name', 'id', 'param', 'paramKey', 'attr', 'attribute']), d]) : Object.entries(o(data))
      for (const [name, value] of pairs) {
        const str = s(typeof value === 'object' ? pick(o(value), ['value', 'val', 'v', 'num', 'count', 'raw']) : value)
        const v = Number(str.replace(/%$/, '')) / (str.endsWith('%') ? 100 : 1)
        if (name && str && Number.isFinite(v)) params[name] = v
      }
    }
    let result = evaluate(expr, params)
    if (result === undefined) return match
    const percent = fmt.includes('%'); if (percent && Math.abs(result) <= 1) result *= 100
    const digits = fmt.match(/0\.(0+)/)?.[1].length ?? 0
    return Number(result.toFixed(digits)).toString() + (percent ? '%' : '')
  })).replace(/\+\s*-/g, '-')
}
export function crisisView(b: Binding, raw: Data, contract: Data, card: Data, full: boolean, tz: string): View {
  const outer = o(raw.data ?? raw), detail = o(outer.detail)
  const crisis = o(outer.crisisContract ?? outer.crisis_contract ?? detail.crisisContract ?? detail.crisis_contract ?? outer)
  const status = o(crisis.status), charMap = new Map<string, string>()
  const cardDetail = detailOf(card)
  for (const c of list(cardDetail.chars)) { const d = o(c.charData ?? c); for (const id of [c.id, c.instId, c.charId, d.id, d.charId, d.templateId, c.wikiItemId]) if (id) charMap.set(s(id), s(d.name ?? c.name)) }
  const rawIndicators = list(crisis.indicators).flatMap(i => list(i.indicators ?? i.indicatorList ?? i.risks).length ? list(i.indicators ?? i.indicatorList ?? i.risks).map(c => ({ ...c, groupName: i.name || i.title })) : [i])
  const idOf = (i: Data) => s(pick(i, ['id', 'indicatorId', 'indicator_id', 'riskId', 'risk_id']))
  const all = new Map(rawIndicators.map(i => [idOf(i), i]))
  const indicators = rawIndicators.map(i => ({ id: idOf(i), name: clean(i.name || i.title || '未知指标'), desc: indicatorDescription(i, all), icon: i.icon || i.iconUrl || i.imageUrl || '', score: n(pick(i, ['score', 'point', 'riskScore', 'value'])), type: n(i.type, 1),
    unlocked: !!(i.isUnlock ?? i.unlock ?? i.unlocked ?? !i.locked), hasAward: !!i.hasAward, selected: !!(i.isSelected || i.selected || i.checked || i.isChosen) }))
  const groups = new Map<string, Data>()
  for (const i of indicators) { const key = `${i.type}:${i.name}`; if (!groups.has(key)) groups.set(key, { name: i.name, icon: i.icon, type: i.type, items: [] }); groups.get(key)!.items.push(i) }
  const grouped: Data[] = [...groups.values()].map(g => ({ ...g, scoreText: [...new Set(array(g.items).map(i => i.score))].sort((a, b) => a - b).map(v => `+${v}`).join('/'),
    descPreview: [...new Set(array(g.items).map(i => i.desc))].join(' / '), unlockedText: `${array(g.items).filter(i => i.unlocked).length}/${g.items.length}`, hasAward: array(g.items).some(i => i.hasAward) }))
  const basic = grouped.filter(i => i.type === 1), advanced = grouped.filter(i => i.type === 2), unlocked = indicators.filter(i => i.unlocked).length
  const record = (r: Data | undefined): Data | undefined => {
    if (!r) return
    const dur = n(pick(r, ['passTs', 'duration', 'costTime', 'clearTime']))
    const isPass = r.isPass ?? r.pass ?? r.success ?? false
    return { score: pick(r, ['indicatorCount', 'score', 'bestScore', 'totalScore', 'maxScore'], '-'), time: formatTime(pick(r, ['ts', 'time', 'createTs', 'challengeTs', 'finishTs']), tz),
      duration: dur ? `${Math.floor(dur / 60)}:${String(Math.floor(dur % 60)).padStart(2, '0')}` : '', isPass, status: isPass ? '挑战成功' : '行动中断',
      chars: list(r.chars ?? r.team ?? r.operators).slice(0, 4).map(c => { const d = o(c.charData ?? c); return { name: d.name || charMap.get(s(d.charId || d.char_id || d.id || d.instId)) || '未知', avatarUrl: d.avatarUrl || d.avatarSqUrl || d.avatarRtUrl || d.icon || '', level: d.level ?? c.level ?? '?', potentialLevel: d.potentialLevel ?? c.potentialLevel ?? 0 } }) }
  }
  const history = o(crisis.history), records = list(history.records ?? history.challengeRecords ?? history.histories ?? history.list)
  const medal = o(status.achieve ?? status.medal ?? status.achievement), md = o(medal.achievementData ?? medal)
  const start = pick(status, ['startAtTs', 'startTs', 'start_ts'], contract.startTs), end = pick(status, ['endAtTs', 'endTs', 'end_ts'], contract.endTs)
  const data = { title: '危机合约', isIndicatorView: full,
    role: { name: cardDetail.base?.name || b.nickname, roleId: cardDetail.base?.roleId || b.roleId },
    contract: { id: contract.id, name: clean(pick(status, ['name', 'title', 'contractName', 'activityName'], contract.name)), cover: pick(status, ['kvImage', 'headerImage', 'kv', 'kvUrl', 'kvImg', 'pic', 'banner', 'bannerUrl'], contract.pic || contract.kv || contract.bannerUrl),
      timeRange: `${formatTime(start, tz)} — ${formatTime(end, tz)}`, gameplayTimeRange: status.gameplayEndAtTs || status.gameplayEndTs ? `${formatTime(start, tz)} — ${formatTime(status.gameplayEndAtTs || status.gameplayEndTs, tz)}` : '' },
    highest: pick(status, ['highest', 'maxScore', 'highestScore', 'bestScore', 'score'], '-'),
    medal: { icon: medal.isPlated ? md.platedIcon || md.initIcon : md.initIcon || md.icon || md.iconUrl },
    summaryCards: [['挑战次数', status.challengeCount], ['周期任务', status.weeklyMission], ['指标任务', status.indicatorMission], ['阶段任务', status.stageMission]].map(([label, raw]) => { const r = o(raw); return { label, value: typeof raw === 'object' ? `${r.count ?? r.current ?? r.progress ?? 0}${r.total != null || r.max != null ? '/' + (r.total ?? r.max) : ''}` : raw ?? 0 } }),
    indicators, indicatorDisplay: { basic: full ? basic : basic.slice(0, 8), advanced: full ? advanced : advanced.slice(0, 6), basicTotal: basic.length, advancedTotal: advanced.length,
      stats: { total: indicators.length, unlocked }, statCards: [{ label: '指标总数', value: indicators.length }, { label: '已解锁', value: `${unlocked}/${indicators.length}` }, { label: '基础/综合', value: `${basic.length}/${advanced.length}` }, { label: '带奖励', value: indicators.filter(i => i.hasAward).length }] },
    history: { best: record(history.bestRecord || history.best || list(history.bestRecords)[0] || records[0]), records: records.slice(0, 12).map(record).filter(Boolean) },
    dungeon: { ...o(crisis.dungeon), desc: clean(crisis.dungeon?.desc || crisis.dungeon?.description), featureLines: (Array.isArray(crisis.dungeon?.feature) ? crisis.dungeon.feature : s(crisis.dungeon?.feature || crisis.dungeon?.features).split('\n')).map(clean).filter(Boolean).slice(0, 5) }, generatedAt: formatTime(Date.now(), tz) }
  return { template: 'crisis-contract/crisis-contract', data, text: `【危机合约】${data.contract.name}\n最高记录：${data.highest}\n${data.summaryCards.map(c => `${c.label} ${c.value}`).join(' / ')}\n指标 ${unlocked}/${indicators.length}\n${(full ? indicators : indicators.slice(0, 28)).map(i => `${i.name} +${i.score}：${i.desc}`).join('\n')}` }
}
