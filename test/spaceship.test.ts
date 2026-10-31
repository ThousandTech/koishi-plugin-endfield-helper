import { describe, expect, it } from 'vitest'
import { spaceshipView } from '../src/views'
import { binding, image } from './fixtures'

describe('spaceship operator names', () => {
  it('resolves Chinese names when the room uses a template ID', () => {
    const view = spaceshipView(binding, {
      rooms: [{ roomName: '制造舱', chars: [{ charId: 'chr_0015_lifeng', moodPercent: 80, trustPercent: 100 }] }],
      charNameMap: {},
    }, {
      chars: [{ id: 'instance-15', template_id: 'chr_0015_lifeng', name: '黎风', avatarSqUrl: image }],
      base: { name: '测试管理员', roleId: '12345', level: 60 },
    })
    expect((view.data.rooms as any)[0].chars[0]).toMatchObject({ name: '黎风', avatar: image })
  })

  it('matches portraits when room template IDs and note hashes differ', () => {
    const view = spaceshipView(binding, {
      rooms: [{ roomName: '会客室', chars: [{ charId: 'chr_0013_aglina', name: 'chr_0013_aglina', avatarUrl: image, moodPercent: 80, trustPercent: 100 }] }],
      charNameMap: {},
    }, {
      chars: [{ id: 'account-char', name: '洁尔佩塔', avatarSqUrl: image }],
      base: { name: '测试管理员', roleId: '12345', level: 60 },
    })
    expect((view.data.rooms as any)[0].chars[0].name).toBe('洁尔佩塔')
    expect(view.text).toContain('洁尔佩塔 心情 80/100 信赖 100%')
    expect(view.text).not.toContain('chr_0013_aglina')
  })

  it('does not match absent portrait URLs to an unrelated operator', () => {
    const view = spaceshipView(binding, { rooms: [{ chars: [{ charId: 'unmatched', name: '房间干员' }] }] }, { chars: [{ id: 'other', name: '其他干员' }] })
    expect(view.data.rooms[0].chars[0].name).toBe('房间干员')
  })

  it('preserves name-map priority and resolves avatars by mapped name', () => {
    const view = spaceshipView(binding, {
      charNameMap: { 'room-char': '莱万汀' }, rooms: [{ chars: [{ charId: 'room-char', name: 'chr_0016_laevat' }] }],
    }, { chars: [{ id: 'note-char', name: '莱万汀', avatarSqUrl: image }] })
    expect(view.data.rooms[0].chars[0]).toMatchObject({ name: '莱万汀', avatar: image })
  })
})
