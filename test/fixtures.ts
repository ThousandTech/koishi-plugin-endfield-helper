import { key } from '../src/store'
import { localAsset } from '../src/views'
import type { Binding, Data, GachaRecord } from '../src/types'
export const now = Date.parse('2026-10-29T08:00:00Z')
export const image = localAsset('help/img/icon.png')
export const binding: Binding = { id: key('mock', '1001', 'skland', 1, '12345'), platform: 'mock', userId: '1001', botId: '514', provider: 'skland', serverId: 1, roleId: '12345', backendId: 'binding-1', token: 'fixture-token-not-real', nickname: '测试管理员', serverName: '官服', primary: true, createdAt: now }
export const character: Data = { id: 'instance-17', name: '莱万汀', template_id: 'template-17', level: 80, rarity: 6, avatarSqUrl: image, avatarRtUrl: image, illustrationUrl: image }
export const weaponResource: Data = { name: '熔铸之刃', icon: image }
export const note: Data = { base: { name: binding.nickname, roleId: binding.roleId, level: 60, worldLevel: 6, charNum: 18, weaponNum: 32, docNum: 45, avatarUrl: image, createTime: now / 1000 - 86400 * 100, mainMission: { description: '奔赴下一片大地' } }, chars: [character], achieve: { count: 2, achieveMedals: [{ level: 3, isPlated: true, obtainTs: now / 1000, achievementData: { name: '协议开拓者', initIcon: image, platedIcon: image, initLevel: 3, canCertify: true } }] }, bpSystem: { curLevel: 20, maxLevel: 60 } }
export const stamina = { stamina: { current: 120, max: 240, recover: 360 }, dailyMission: { activation: 80, maxActivation: 100 }, weeklyMission: { current: 3, total: 10 } }
export const card = { detail: { ...note, chars: [{ ...character, evolvePhase: 3, potentialLevel: 2, charData: { ...character, rarity: { value: 6 }, profession: { value: '近卫' }, property: { value: '灼热' } } }], crisisContract: [{ id: 'contract-1', status: { name: '灰烬行动', startAtTs: now / 1000 - 1000, endAtTs: now / 1000 + 86400 } }] } }
export const fullChar = { detail: { charData: { ...character, rarity: { value: 6 }, profession: { name: '近卫' }, property: { name: '灼热' }, weaponType: { name: '单手剑' }, tags: ['爆发', '连携'], skills: [{ id: 's1', name: '熔火斩击', iconUrl: image, type: { name: '战技' } }] }, level: 80, evolvePhase: 3, potentialLevel: 2, userSkills: { s1: { level: 9, maxLevel: 12 } }, weapon: { level: 80, refineLevel: 2, weaponData: { name: '熔铸之刃', iconUrl: image, rarity: { value: 6 }, skills: [{ value: '攻击力提升' }] }, gem: { level: 15, gemData: { name: '力量基质', iconUrl: image, rarity: 5, skills: [{ value: '力量 +20' }] } } }, bodyEquip: { level: 70, equipData: { name: '重工护甲', iconUrl: image, rarity: { value: 5 }, suit: { name: '重工套装' } } } } }
export const processed = { core_stats: { hp: 18000, atk: 1250, def: 980 }, aggregated_attributes: [{ attr_type: { raw_name: 'Str' }, final: 240 }, { attr_type: { raw_name: 'CriticalRate' }, final: .25 }], derived_stats: { critical_damage: 150 } }
export const domain = { charNameMap: { 'instance-17': '莱万汀' }, domain: [{ id: 'valley', name: '四号谷地', level: 8, collections: [{ trchestCount: 58, puzzleCount: 20, blackboxCount: 7 }], settlements: [{ id: 'settle-1', name: '枢纽区', level: 6, officerCharIds: ['instance-17'], remainMoney: 800, moneyMax: 1000 }] }] }
export const spaceship = { rooms: [{ id: 'room1', roomName: '制造舱', level: 6, chars: [{ charId: 'instance-17', name: '莱万汀', avatarUrl: image, moodPercent: 85, trustPercent: 60, trustLevelName: '信赖' }] }], charNameMap: { 'instance-17': '莱万汀' } }
export const announcements = [{ id: 'db-1', item_id: 'a1', title: '版本更新与活动通知', published_at_ts: now / 1000 + 10, images: [image], texts: [{ content: '亲爱的管理员：\n维护结束后可领取奖励。\n这是固定测试数据，不是官方实时公告。' }] }, { id: 'db-2', item_id: 'a2', title: '新干员加入寻访', published_at_ts: now / 1000 + 20, texts: [{ content: '固定测试公告二' }] }]
export const activities = [{ name: '特许寻访·热烈色彩', type: '特许寻访', up: '莱万汀', is_active: true, pic: image, description: '测试活动', activity_start_at_ts: now / 1000 - 86400 * 3, activity_end_at_ts: now / 1000 + 86400 * 14 }]
export const pools = { pools: [{ pool_name: '热烈色彩', pool_type: 'limited', up_char_names: ['莱万汀'], is_current: true }, { pool_name: '旧日回响', pool_type: 'limited', up_char_names: ['艾尔黛拉'] }, { pool_name: '联合行动', pool_type: 'joint', up_char_names: ['洁尔佩塔', '莱万汀'] }, { pool_name: '武库', pool_type: 'weapon', up_weapon_names: ['熔铸之刃'] }] }
export const records: GachaRecord[] = [
  { seq_id: '1', pool_type: 'limited', pool_name: '旧日回响', rarity: 4, char_name: '狼卫', gacha_ts: now / 1000 - 4 },
  { seq_id: '2', pool_type: 'limited', pool_name: '热烈色彩', rarity: 4, char_name: '狼卫', gacha_ts: now / 1000 - 3 },
  { seq_id: '3', pool_type: 'limited', pool_name: '热烈色彩', rarity: 6, char_name: '莱万汀', gacha_ts: now / 1000 - 2 },
  { seq_id: '4', pool_type: 'limited', pool_name: '热烈色彩', rarity: 6, char_name: '莱万汀', is_free: true, gacha_ts: now / 1000 - 1 },
  { seq_id: '5', pool_type: 'joint', pool_name: '联合行动', rarity: 6, char_name: '洁尔佩塔', gacha_ts: now / 1000 },
  { seq_id: '6', pool_type: 'weapon', pool_name: '武库', rarity: 6, item_name: '熔铸之刃', gacha_ts: now / 1000 + 1 },
]
export const stats = { stats: { total_count: 6, star6_count: 4, star5_count: 0, star4_count: 2 } }
export const globalStats = { stats: { total_pulls: 10000, total_users: 500, star6_total: 200, avg_pity: 50, current_pool: { pool_name: '热烈色彩', up_char_name: '莱万汀' }, by_type: { limited: { total: 6000, star6: 130, star5: 870, star4: 5000, avg_pity: 46.2, distribution: [{ range: '1-10', count: 3 }, { range: '71-80', count: 40 }] } }, pool_periods: [{ pool_name: '热烈色彩', up_char_names: ['莱万汀'], star6_count: 130, up_count: 85 }], ranking: { limited: { six_star: [{ char_name: '莱万汀', count: 85, percent: 65.4 }] } } }, last_update: now / 1000 }
export const crisis = { status: { name: '灰烬行动', highest: 24, challengeCount: 8, weeklyMission: { count: 2, total: 3 }, indicatorMission: { count: 8, total: 10 }, stageMission: { count: 1, total: 2 }, startAtTs: now / 1000 - 86400, endAtTs: now / 1000 + 86400 * 14 }, indicators: [{ id: 'risk1', name: '敌方强化', desc: '敌方生命提升 {hp:0%}', descParams: { hp: .3 }, score: 2, type: 1, unlocked: true }, { id: 'risk2', name: '行动限制', desc: '我方攻击降低 20%', score: 3, type: 2, unlocked: false }], dungeon: { name: '灰烬地带', desc: '固定测试地图', recommendLevel: 80, feature: ['高温地形', '连续作战'] }, history: { records: [{ score: 24, ts: now / 1000, passTs: 123, isPass: true, chars: [{ name: '莱万汀', avatarUrl: image, level: 80, potentialLevel: 2 }] }] } }

export function mockTransport(onRequest?: (url: URL, init: RequestInit) => void): typeof fetch {
  return (async (input: any, init: RequestInit = {}) => {
    const url = new URL(String(input)); onRequest?.(url, init)
    let data: any
    const path = url.pathname
    if (path === '/api/endfield/stamina') data = stamina
    else if (path === '/api/endfield/note') data = note
    else if (path === '/api/endfield/card/detail') data = card
    else if (path === '/api/endfield/card/char') data = fullChar
    else if (path === '/api/endfield/search/chars') data = { chars: [character] }
    else if (path === '/api/endfield/search/weapons') data = { weapons: [weaponResource] }
    else if (path === '/api/panel/chars') data = { synced_chars: [{ template_id: 'template-17', name_cn: '莱万汀' }], total: 1, game_role_id: binding.roleId }
    else if (path.startsWith('/api/panel/char/')) data = { processed }
    else if (path === '/api/friend/detail') data = { role_profile: { role_id: binding.roleId, char_data: [{ template: { id: 'template-17', name_cn: '莱万汀' } }] } }
    else if (path === '/api/friend/char') data = { processed }
    else if (path === '/api/endfield/achieve') data = { achieve: note.achieve }
    else if (path === '/api/endfield/spaceship') data = spaceship
    else if (path === '/api/endfield/domain') data = domain
    else if (path === '/api/endfield/card/crisis-contract') data = crisis
    else if (path === '/api/endfield/gacha/records') { const rows = records.filter(r => !url.searchParams.get('pools') || r.pool_type === url.searchParams.get('pools')); data = { records: rows, total: rows.length, pages: 1 } }
    else if (path === '/api/endfield/gacha/stats') data = stats
    else if (path === '/api/endfield/gacha/global-stats') data = globalStats
    else if (path === '/api/endfield/gacha/pool-chars') data = pools
    else if (path === '/api/wiki/activities') data = activities
    else if (path === '/api/announcements/latest') data = announcements.at(-1)
    else if (path === '/api/announcements') data = { list: [...announcements].reverse(), total: announcements.length, pages: 1 }
    else if (path.startsWith('/api/announcements/')) data = announcements.find(a => (a.item_id ?? a.id) === path.split('/').at(-1)) || announcements[0]
    else if (path === '/api/endfield/attendance') data = { already_signed: false, awardIds: [{ id: 1, count: 100 }], resourceInfoMap: { 1: { name: '测试奖励', count: 100 } } }
    else if (path.endsWith('/sync/status')) data = { status: 'completed', total: 1, failed_ids: [] }
    else if (path.endsWith('/sync') || path.endsWith('/fetch')) data = { status: 'pending' }
    else if (path.startsWith('/api/v1/bindings')) data = { id: 'fixture-binding-new', role_id: binding.roleId, nickname: binding.nickname, server_id: 1 }
    else return new Response(JSON.stringify({ code: 404, message: 'fixture route missing' }), { status: 404 })
    return new Response(JSON.stringify({ code: 0, data }), { headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
}
