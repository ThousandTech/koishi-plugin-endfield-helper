import { describe, expect, it } from 'vitest'
import { analysisView, isUp, roundEven, seqCompare, upInfo } from '../src/gacha'
import { evaluate, indicatorDescription, contracts, pickContract } from '../src/crisis'
import { processedStats, showcase, templateId } from '../src/panel'
import { binding, card, pools, activities, records, stats } from './fixtures'
import { zonedClock } from '../src/tasks'
import { medals, noteView } from '../src/views'
describe('business invariants', () => {
  it('keeps limited and joint pity separate and excludes free pulls', () => {
    const view = analysisView(binding, { limited: { records: records.filter(r => r.pool_type === 'limited'), complete: true, pages: 1 }, joint: { records: records.filter(r => r.pool_type === 'joint'), complete: true, pages: 1 } }, stats, upInfo(pools, activities), {}, 'Asia/Shanghai')
    const limited = view.data.upPools.find((p: any) => p.poolName === '热烈色彩'), joint = view.data.upPools.find((p: any) => p.poolName === '联合行动')
    expect(limited.images.find((i: any) => i.tag === 'UP').pullCount).toBe(3)
    expect(limited.images.find((i: any) => i.tag === '免费').pullCount).toBe(1)
    expect(joint.images[0].pullCount).toBe(1)
  })
  it('does not label historical unknown UP as current UP or off-banner', () => {
    const info = upInfo(pools, activities)
    expect(isUp('莱万汀', '旧日回响', 'limited', info)).toBe(false)
    expect(isUp('莱万汀', '未知历史池', 'limited', info)).toBeUndefined()
    const view = analysisView(binding, { limited: { records: [records[2]], complete: false, pages: 1 } }, stats, info, {}, 'Asia/Shanghai')
    expect(view.text).toContain('数据不完整')
    expect(roundEven(2.5)).toBe(2); expect(roundEven(3.5)).toBe(4)
    expect(seqCompare({ ...records[0], seq_id: '9007199254740992' }, { ...records[0], seq_id: '9007199254740993' })).toBe(-1)
  })
  it('uses flagged pool entries for analysis while preserving explicit UP names', () => {
    const info = upInfo({ pools: [
      { pool_name: '限定池', pool_type: 'limited', is_current: true, up_char_names: [], star6_chars: [
        { name: '祀', is_up: true }, { name: '祀', is_up: true }, { name: '其他角色', is_up: false },
      ] },
      { pool_name: '武器池', pool_type: 'weapon', star6_weapons: [{ name: '武器' }] },
      { pool_name: '明确UP池', up_char_names: ['莱万汀'], star6_chars: [{ name: '祀', is_up: true }] },
    ] }, [])
    expect(info.active.limited.names).toEqual(['祀'])
    expect(isUp('祀', '限定池', 'limited', info)).toBe(true)
    expect(isUp('其他角色', '限定池', 'limited', info)).toBe(false)
    expect(isUp('武器', '武器池', 'weapon', info)).toBeUndefined()
    expect(info.byPool['明确UP池']).toEqual(['莱万汀'])
  })
  it('keeps instance, template and account role IDs distinct', () => {
    expect(templateId({ id: 'instance' }, { template: { raw_name: 'template' } })).toBe('template')
    expect(showcase({ data: { role_profile: { role_id: 'account', char_data: [{ template: { id: 'template' } }] } } })).toEqual({ roleId: 'account', chars: [{ template: { id: 'template' } }] })
    expect(processedStats({ core_stats: { hp: 2000 }, aggregated_attributes: [{ attr_type: { raw_name: 'CriticalRate' }, final: .25 }] }).summary.critical_rate_pct).toBe('25%')
  })
  it('parses crisis expressions without executing code and matches contracts', () => {
    expect(evaluate('(hp+2)*3/2', { hp: 4 })).toBe(9)
    expect(evaluate('process.exit()', {})).toBeUndefined(); expect(evaluate('1/0', {})).toBeUndefined()
    expect(indicatorDescription({ desc: '提升 {hp:0%}', descParams: { hp: .3 } }, new Map())).toBe('提升 30%')
    expect(pickContract(contracts(card), '灰烬')?.id).toBe('contract-1')
  })
  it('uses Asia/Shanghai calendar dates across the UTC boundary', () => {
    expect(zonedClock(Date.parse('2026-10-28T16:05:00Z'), 'Asia/Shanghai')).toEqual({ date: '2026-10-29', time: '00:05' })
    expect(zonedClock(Date.parse('2026-10-29T15:59:00Z'), 'Asia/Shanghai').date).toBe('2026-10-29')
  })
  it('preserves achievement certification, category, initial-level and timestamp priority', () => {
    const rows = [
      { name: '镀层成长', isPlated: true, level: 5, achievementData: { cate: 'achv_type_growth' } },
      { name: '特殊', level: 1, achievementData: { cate: 'achv_type_special' } },
      { name: '可认证', level: 1, achievementData: { canCertify: true, cate: 'achv_type_growth' } },
      { name: '近期特殊', level: 1, obtainTs: 200, achievementData: { cate: 'achv_type_special' } },
    ]
    expect(medals(rows, 'Asia/Shanghai').map(m => m.name)).toEqual(['可认证', '近期特殊', '特殊', '镀层成长'])
  })
  it('labels the profile render as a name card', () => {
    const view = noteView(binding, { base: { name: binding.nickname, roleId: binding.roleId }, chars: [] }, {}, 'Asia/Shanghai')
    expect(view.data.title).toBe('终末地名片')
  })
})
