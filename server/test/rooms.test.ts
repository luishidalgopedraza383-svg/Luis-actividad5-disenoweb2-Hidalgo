import { describe, expect, it } from 'vitest'
import type { ChatMessage, RoomUser } from '@vite-chat/shared'
import { RoomManager } from '../src/rooms.js'

function user(id: string, name = id): RoomUser {
  return { id, name, avatarSeed: name.toLowerCase(), joinedAt: 0 }
}

function message(id: string, authorId = 'a'): ChatMessage {
  return {
    id,
    roomId: 'lobby',
    authorId,
    authorName: authorId,
    avatarSeed: authorId,
    text: `msg ${id}`,
    sentAt: 0,
    reactions: {},
  }
}

describe('RoomManager', () => {
  it('creates a room on first join and tracks members', () => {
    const rooms = new RoomManager()
    rooms.join('lobby', user('a', 'Alice'))
    rooms.join('lobby', user('b', 'Bob'))
    expect(rooms.roomCount).toBe(1)
    expect(rooms.snapshot('lobby').members.map((m) => m.name)).toEqual(['Alice', 'Bob'])
  })

  it('keeps rooms isolated from each other', () => {
    const rooms = new RoomManager()
    rooms.join('one', user('a'))
    rooms.join('two', user('b'))
    rooms.addMessage('one', message('m1'))
    expect(rooms.snapshot('one').history).toHaveLength(1)
    expect(rooms.snapshot('two').history).toHaveLength(0)
  })

  it('deletes a room when the last member leaves', () => {
    const rooms = new RoomManager()
    rooms.join('lobby', user('a'))
    rooms.join('lobby', user('b'))
    rooms.leave('lobby', 'a')
    expect(rooms.roomCount).toBe(1)
    rooms.leave('lobby', 'b')
    expect(rooms.roomCount).toBe(0)
    expect(rooms.snapshot('lobby').history).toHaveLength(0)
  })

  it('returns the leaving user, or undefined for strangers', () => {
    const rooms = new RoomManager()
    rooms.join('lobby', user('a', 'Alice'))
    expect(rooms.leave('lobby', 'nope')).toBeUndefined()
    expect(rooms.leave('lobby', 'a')?.name).toBe('Alice')
    expect(rooms.leave('lobby', 'a')).toBeUndefined()
  })

  it('caps history at the configured size, oldest first out', () => {
    const rooms = new RoomManager(3)
    rooms.join('lobby', user('a'))
    for (let i = 1; i <= 5; i += 1) rooms.addMessage('lobby', message(`m${i}`))
    expect(rooms.snapshot('lobby').history.map((m) => m.id)).toEqual(['m3', 'm4', 'm5'])
  })

  it('toggles reactions on and off', () => {
    const rooms = new RoomManager()
    rooms.join('lobby', user('a'))
    rooms.addMessage('lobby', message('m1'))

    expect(rooms.toggleReaction('lobby', 'm1', '🎉', 'a')).toEqual(['a'])
    expect(rooms.toggleReaction('lobby', 'm1', '🎉', 'b')).toEqual(['a', 'b'])
    expect(rooms.toggleReaction('lobby', 'm1', '🎉', 'a')).toEqual(['b'])
    expect(rooms.toggleReaction('lobby', 'm1', '🎉', 'b')).toEqual([])
  })

  it('ignores reactions to unknown or evicted messages', () => {
    const rooms = new RoomManager(1)
    rooms.join('lobby', user('a'))
    rooms.addMessage('lobby', message('old'))
    rooms.addMessage('lobby', message('new')) // evicts "old"
    expect(rooms.toggleReaction('lobby', 'old', '👍', 'a')).toBeUndefined()
    expect(rooms.toggleReaction('lobby', 'missing-room', '👍', 'a')).toBeUndefined()
  })

  it('tracks typing users and clears them on leave', () => {
    const rooms = new RoomManager()
    rooms.join('lobby', user('a', 'Alice'))
    rooms.join('lobby', user('b', 'Bob'))

    rooms.setTyping('lobby', 'a', true)
    expect(rooms.typingUsers('lobby')).toEqual([{ id: 'a', name: 'Alice' }])

    rooms.setTyping('lobby', 'a', false)
    expect(rooms.typingUsers('lobby')).toEqual([])

    rooms.setTyping('lobby', 'b', true)
    rooms.leave('lobby', 'b')
    expect(rooms.typingUsers('lobby')).toEqual([])
  })

  it('ignores typing from users who are not members', () => {
    const rooms = new RoomManager()
    rooms.join('lobby', user('a'))
    rooms.setTyping('lobby', 'ghost', true)
    expect(rooms.typingUsers('lobby')).toEqual([])
  })
})
