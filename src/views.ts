import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { richText, resourceRoot } from './render'
import { announcementItemId, array, number as n, object as o, string as s, type Binding, type Data, type View } from './types'

export const localAsset = (path: string) => pathToFileURL(join(resourceRoot, path)).href
export function formatTime(value: unknown, timezone = 'Asia/Shanghai') {
  const raw = typeof value === 'string' && !/^\d+$/.test(value) ? Date.parse(value) : n(value) * (n(value) < 1e12 ? 1000 : 1)
  return raw && Number.isFinite(raw) ? new Intl.DateTimeFormat('zh-CN', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(raw) : ''
}
export const detailOf = (raw: Data) => o(raw.data?.detail ?? raw.detail ?? raw.data ?? raw)
export const label = (value: unknown) => typeof value === 'object' ? s(o(value).name ?? o(value).value) : s(value)
export const rarity = (value: unknown) => Math.max(1, Math.min(6, n(o(value).value ?? value, 1)))
export const percent = (x: unknown, max: unknown) => n(max) > 0 ? Math.max(0, Math.min(100, n(x) / n(max) * 100)) : 0
export const user = (b: Binding, note: Data = {}) => ({ userNickname: note.base?.name || b.nickname, userUid: b.roleId, userLevel: note.base?.level ?? 0, userAvatar: note.base?.avatarUrl || '' })
export function medals(raw: unknown, tz: string, order: 'difficulty' | 'recent' = 'difficulty'): Data[] {
  const weight: Record<string, number> = { achv_type_special: 3, achv_type_quest: 2, achv_type_growth: 1 }
  return [...array(raw)].sort((a, b) => {
    if (order === 'recent') return n(b.obtainTs) - n(a.obtainTs)
    const key = (m: Data) => { const d = o(m.achievementData); return [Number(!!d.canCertify), weight[s(d.cate)] ?? 2, n(d.initLevel, 1), n(m.level ?? d.initLevel, 1), n(m.obtainTs)] }
    const ka = key(a), kb = key(b)
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i]
    return 0
  }).map(m => {
    const d = o(m.achievementData); const level = n(m.level ?? d.initLevel, 1)
    const name = s(d.name ?? m.name, '未知').replace(/^"|"$/g, '')
    return { name, initial: name[0], level, isPlated: !!m.isPlated, date: formatTime(m.obtainTs, tz).split(' ')[0],
      icon: m.isPlated && d.platedIcon || level >= 3 && d.reforge3Icon || level >= 2 && d.reforge2Icon || d.initIcon || d.platedIcon || '', obtainTs: n(m.obtainTs) }
  })
}
export function staminaView(b: Binding, raw: Data, note: Data, tz: string): View {
  const st = o(raw.stamina), daily = o(raw.dailyMission), base = user(b, note)
  const current = n(st.current), max = n(st.max)
  const fullTime = max > 0 && current >= max ? '已满' : st.maxTs ? formatTime(st.maxTs, tz) : max > current ? formatTime(Date.now() + (max - current) * n(st.recover, 360) * 1000, tz) : '未知'
  const acc = { userName: base.userNickname, ...base, current, max, staminaPercent: percent(current, max) / 100, fullTime,
    activation: n(daily.activation), maxActivation: n(daily.maxActivation, 100), activationPercent: percent(daily.activation, daily.maxActivation ?? 100),
    operatorImg: '', staminaBgImg: localAsset('img/stbg.png'), server_label: b.serverName }
  return { template: 'stamina/stamina', data: { accounts: [acc] }, text: `【${acc.userName}】\n理智：${current}/${max}\n活跃度：${acc.activation}/${acc.maxActivation}\n回满时间：${fullTime}` }
}
export function noteView(b: Binding, note: Data, stamina: Data, tz: string): View {
  const base = o(note.base), daily = o(stamina.dailyMission), weekly = o(stamina.weeklyMission), bp = o(note.bpSystem), achieve = o(note.achieve)
  const data = {
    title: '终末地便签', subtitle: `${base.name || b.nickname} · ${b.serverName}`,
    base: { ...base, roleId: base.roleId || b.roleId, name: base.name || b.nickname, serverName: base.serverName || b.serverName,
      mainMissionDesc: base.mainMission?.description || '自由开拓', createTimeStr: formatTime(base.createTime, tz), lastOnlineStr: formatTime(base.lastLoginTime || base.lastOnline || base.lastOnlineTime, tz) },
    stats: { charNum: base.charNum ?? array(note.chars).length, weaponNum: base.weaponNum ?? 0, docNum: base.docNum ?? 0, achieveCount: achieve.count ?? 0,
      staminaCurrent: stamina.stamina?.current ?? '—', staminaMax: stamina.stamina?.max ?? '—', registerNum: base.registerNum ?? base.regNum,
      bpLevel: bp.curLevel ?? 0, bpMax: bp.maxLevel ?? 60, activation: daily.activation ?? '—', maxActivation: daily.maxActivation ?? 100,
      progressDailyPct: percent(daily.activation, daily.maxActivation ?? 100), progressWeeklyPct: percent(weekly.score ?? weekly.activation ?? weekly.current, weekly.maxScore ?? weekly.maxActivation ?? weekly.max ?? weekly.total ?? 10),
      progressBpPct: percent(bp.curLevel, bp.maxLevel ?? 60), weeklyScore: weekly.score ?? weekly.activation ?? weekly.current ?? 0, weeklyMax: weekly.maxScore ?? weekly.maxActivation ?? weekly.max ?? weekly.total ?? 10, teamCount: base.teamCount ?? note.teamCount },
    achievements: medals(achieve.achieveMedals, tz, 'recent').slice(0, 10), chars: array(note.chars).map(c => ({ name: c.name, level: c.level, star: rarity(c.rarity), sqUrl: c.avatarSqUrl })),
    charNum: array(note.chars).length, medalPanelBg: '', charsPanelBg: '',
  }
  return { template: 'note/note', data, text: `【${data.base.name}】UID ${data.base.roleId}\n等级 ${base.level ?? '—'} / 世界等级 ${base.worldLevel ?? '—'}\n干员 ${data.stats.charNum} / 武器 ${data.stats.weaponNum} / 成就 ${data.stats.achieveCount}\n主线：${data.base.mainMissionDesc}\n${staminaView(b, stamina, note, tz).text}` }
}
export function achievementView(b: Binding, raw: Data, note: Data, tz: string): View {
  const achieve = o(raw.achieve ?? raw); const items = medals(achieve.achieveMedals, tz, 'recent'); const u = user(b, note)
  return { template: 'achievement/achievement', data: { ...u, userName: u.userNickname, achieveCount: achieve.count ?? items.length, medals: items }, text: `成就总数：${achieve.count ?? items.length}\n${items.map(m => `${m.name} Lv.${m.level}${m.isPlated ? ' 镀层' : ''}`).join('\n') || '暂无成就徽章。'}` }
}
export function spaceshipView(b: Binding, raw: Data, note: Data): View {
  const chars = array(note.chars); const nameMap = o(raw.charNameMap)
  const rooms = array(raw.rooms).map((r, i) => ({ roomName: r.roomName || r.id || '未知房间', level: r.level ?? 1, bgIndex: i % 3 + 1,
    chars: array(r.chars).map(c => {
      const found = chars.find(item => item.id === c.charId || item.name === nameMap[c.charId])
        || chars.find(item => c.charId && (item.templateId === c.charId || item.template_id === c.charId))
        // Room IDs can be template IDs while note IDs are hashes; both share the same portrait URL.
        || chars.find(item => c.avatarUrl && item.avatarSqUrl === c.avatarUrl)
      return { name: nameMap[c.charId] || found?.name || c.name || '未知', avatar: c.avatarUrl || found?.avatarSqUrl,
        moodDisplay: c.moodDisplay || `${c.moodPercent ?? 0}/100`, trustLevelName: c.trustLevelName || '', trustPercent: c.trustPercent ?? 0, trustDisplay: c.trustDisplay || `${c.trustPercent ?? 0}%` }
    }) }))
  return { template: 'area/spaceship', data: { title: '帝江号建设汇报', ...user(b, note), roomCount: rooms.length, rooms }, text: `帝江号建设\n${rooms.map(r => `${r.roomName} Lv.${r.level}\n${r.chars.map(c => `${c.name} 心情 ${c.moodDisplay} 信赖 ${c.trustDisplay}`).join(' / ')}`).join('\n') || '暂无房间数据。'}` }
}
export function areaView(b: Binding, raw: Data, note: Data): View {
  const chars = array(note.chars)
  const zones = array(raw.domain).map(d => ({ zoneName: d.name || '未知地区', level: d.level ?? 1,
    totalChest: array(d.collections).reduce((a, c) => a + n(c.trchestCount), 0), totalPuzzle: array(d.collections).reduce((a, c) => a + n(c.puzzleCount), 0), totalBlackbox: array(d.collections).reduce((a, c) => a + n(c.blackboxCount), 0),
    settlements: array(d.settlements).map(item => {
      const ids = item.officerCharIds || item.officerCharId || item.officers || ''
      const id = s(Array.isArray(ids) ? ids[0] : ids), found = chars.find(c => c.id === id || c.name === raw.charNameMap?.[id])
      return { name: item.name || '未知聚落', level: item.level ?? 1, officerName: raw.charNameMap?.[id] || found?.name || '', officerAvatar: found?.avatarSqUrl || '',
        remainMoney: item.remainMoney ?? '—', moneyMax: item.moneyMax ?? '—', moneyPercent: percent(item.remainMoney, item.moneyMax), isFull: n(item.moneyMax) > 0 && n(item.remainMoney) >= n(item.moneyMax) }
    }) }))
  return { template: 'area/area', data: { title: '地区建设进度', ...user(b, note), zoneCount: zones.length, zones }, text: `地区建设\n${zones.map(z => `${z.zoneName} Lv.${z.level}\n${z.settlements.map(i => `${i.name} 调度券 ${i.remainMoney}/${i.moneyMax}${i.isFull ? ' 已满' : ''}`).join('\n')}`).join('\n') || '暂无地区数据。'}` }
}
export const cover = (item: Data) => { const first = array<any>(item.images)[0]; return typeof first === 'string' ? first : first?.url || first?.display_infos?.[0]?.url || first?.displayInfos?.[0]?.url || item.cover || '' }
export function announcementView(item: Data, tz: string): View {
  const texts = array(item.texts).map(t => s(t.content))
  const blocks = array(item.content?.blocks).filter(b => b.kind === 'text').map(b => typeof b.text === 'string' ? b.text : s(b.text?.text))
  const plain = texts.length ? texts.join('\n') : blocks.length ? blocks.join('\n') : typeof item.content === 'string' ? item.content.replace(/<[^>]*>/g, '') : '（暂无正文）'
  const captionHtml = richText(plain.split('\n').map(t => `<div>${t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</div>`).join(''))
  return { template: 'announcement/detail', data: { title: item.title || '未知标题', timeStr: formatTime(item.published_at_ts, tz), timeLabel: '发布时间', coverUrl: cover(item), captionHtml, pageWidth: 1000 }, text: `【${item.title || '公告'}】\n${formatTime(item.published_at_ts, tz)}\n${plain}` }
}
export function announcementListView(raw: Data, tz: string, page: number): View {
  const rows = array(raw.list ?? raw.announcements ?? raw.items)
  const list = rows.map((item, i) => ({ index: i + 1, title: item.title || '未知标题', timeStr: formatTime(item.published_at_ts, tz), coverUrl: cover(item), id: announcementItemId(item) }))
  const footerLine1 = '公告 <本页序号> / 公告列表 <页码> / 公告最新'
  return { template: 'announcement/list', data: { listHeader: '终末地公告', listSubtitle: `第 ${page} 页，共 ${raw.total ?? '未知'} 条`, list, footerLine1, pageWidth: 560 }, text: `终末地公告（第 ${page} 页）\n${list.map(item => `${item.index}. ${item.title} ${item.timeStr}（ID：${item.id}）`).join('\n') || '暂无公告。'}\n${footerLine1}` }
}
export function calendarView(raw: unknown, tz: string, now = Date.now()): View {
  const rows = array(Array.isArray(raw) ? raw : o(raw).activities ?? o(raw).list)
  const day = 86400000; const min = now - 10 * day; const span = 60 * day
  const activities = rows.map(a => {
    const start = n(a.activity_start_at_ts || a.activityStartAtTs || a.start_at_ts) * 1000
    const end = n(a.activity_end_at_ts || a.activityEndAtTs || a.end_at_ts) * 1000
    const is_perm = end - start >= 300 * day
    const left = Math.max(0, Math.min(100, (start - min) / span * 100)), right = is_perm ? 100 : Math.max(0, Math.min(100, (end - min) / span * 100))
    return { name: a.name || '未知活动', desc: a.description || (is_perm ? '常驻活动' : '活动'), start: formatTime(start, tz), end: formatTime(end, tz), st_ts: start, et_ts: end,
      is_perm, cover: a.banner || a.pic || '', hide_start: start < min, left_pct: Math.min(left, 100 - Math.max(6.67, right - left)), width_pct: Math.max(6.67, right - left) }
  }).filter(a => a.st_ts > 0 && a.et_ts > a.st_ts && a.et_ts >= min && a.st_ts <= min + span).sort((a, b) => Number(a.is_perm) - Number(b.is_perm) || a.st_ts - b.st_ts)
  const lanes: Data[][] = []
  for (const act of activities) { const lane = lanes.find(l => l[0].is_perm === act.is_perm && l.at(-1)!.et_ts + day <= act.st_ts); if (lane) lane.push(act); else lanes.push([act]) }
  return { template: 'calendar/calendar', data: { title: '版本日历', pageWidth: 3000, lanes,
    axis_dates: Array.from({ length: 15 }, (_, i) => ({ label: formatTime(min + i * 4 * day, tz).split(' ')[0], left_pct: i * 4 / 60 * 100 })), now_line: { label: 'TODAY', left_pct: 10 / 60 * 100 } },
    text: `版本日历\n${activities.map(a => `${a.name}：${a.start} — ${a.end}`).join('\n') || '暂无可解析活动。'}` }
}
