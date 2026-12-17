import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '@vite-chat/shared'
import { GROUP_WINDOW_MS, formatBytes, groupMessages, typingLabel } from '../src/lib/format'

let seq = 0
function msg(authorId: string, sentAt: number): ChatMessage {
  seq += 1
  return {
    id: `m${seq}`,
    roomId: 'lobby',
    authorId,
    authorName: authorId,
    avatarSeed: authorId,
    text: 'hi',
    sentAt,
    reactions: {},
  }
}

const NOON = new Date(2026, 5, 15, 12, 0, 0).getTime()

describe('groupMessages', () => {
  it('groups consecutive messages from the same author within the window', () => {
    const sections = groupMessages(
      [msg('a', NOON), msg('a', NOON + 1000), msg('b', NOON + 2000), msg('a', NOON + 3000)],
      NOON,
    )
    expect(sections).toHaveLength(1)
    expect(sections[0]?.groups.map((g) => g.authorId)).toEqual(['a', 'b', 'a'])
    expect(sections[0]?.groups[0]?.messages).toHaveLength(2)
  })

  it('splits a group when the gap exceeds the window', () => {
    const sections = groupMessages([msg('a', NOON), msg('a', NOON + GROUP_WINDOW_MS + 1)], NOON)
    expect(sections[0]?.groups).toHaveLength(2)
  })

  it('splits sections across days and labels today', () => {
    const yesterdayNoon = NOON - 24 * 60 * 60 * 1000
    const sections = groupMessages([msg('a', yesterdayNoon), msg('a', NOON)], NOON)
    expect(sections).toHaveLength(2)
    expect(sections[0]?.label).toBe('Ayer')
    expect(sections[1]?.label).toBe('Hoy')
  })

  it('handles an empty list', () => {
    expect(groupMessages([], NOON)).toEqual([])
  })
})

describe('typingLabel', () => {
  it('formats one, two, and many typers', () => {
    expect(typingLabel([])).toBe('')
    expect(typingLabel(['Ada'])).toBe('Ada está escribiendo')
    expect(typingLabel(['Ada', 'Bo'])).toBe('Ada y Bo están escribiendo')
    expect(typingLabel(['Ada', 'Bo', 'Cy'])).toBe('3 personas están escribiendo')
  })
})

describe('formatBytes', () => {
  it('picks sensible units', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB')
  })
})
