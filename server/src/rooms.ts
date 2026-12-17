import { LIMITS } from '@vite-chat/shared'
import type { ChatMessage, RoomSnapshot, RoomUser } from '@vite-chat/shared'
import { RingBuffer } from './ring-buffer.js'

/** Most distinct reaction emoji tracked per message. */
const MAX_REACTIONS_PER_MESSAGE = 16

export interface Room {
  id: string
  members: Map<string, RoomUser>
  history: RingBuffer<ChatMessage>
  /** userId -> display name, for typing indicators. */
  typing: Map<string, string>
}

/**
 * All room state lives here, in memory. History is a fixed-size ring buffer
 * per room so late joiners get recent context without unbounded growth.
 * Swapping this for a persistent store (e.g. SQLite + Drizzle) only requires
 * replacing this class — the socket layer is storage-agnostic.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>()

  constructor(private readonly historySize: number = LIMITS.historySize) {}

  get roomCount(): number {
    return this.rooms.size
  }

  get(roomId: string): Room | undefined {
    return this.rooms.get(roomId)
  }

  /** Add a user to a room, creating the room on first join. */
  join(roomId: string, user: RoomUser): Room {
    let room = this.rooms.get(roomId)
    if (!room) {
      room = {
        id: roomId,
        members: new Map(),
        history: new RingBuffer<ChatMessage>(this.historySize),
        typing: new Map(),
      }
      this.rooms.set(roomId, room)
    }
    room.members.set(user.id, user)
    return room
  }

  /**
   * Remove a user. Empty rooms are deleted so abandoned rooms release their
   * history instead of leaking. Returns the user that left, if any.
   */
  leave(roomId: string, userId: string): RoomUser | undefined {
    const room = this.rooms.get(roomId)
    if (!room) return undefined
    const user = room.members.get(userId)
    if (!user) return undefined
    room.members.delete(userId)
    room.typing.delete(userId)
    if (room.members.size === 0) {
      this.rooms.delete(roomId)
    }
    return user
  }

  addMessage(roomId: string, message: ChatMessage): void {
    this.rooms.get(roomId)?.history.push(message)
  }

  /**
   * Toggle `userId`'s reaction with `emoji` on a message that is still in
   * history. Returns the updated reactor list (empty = reaction removed by
   * the last reactor), or undefined when the message is gone or the emoji
   * cap is hit.
   */
  toggleReaction(
    roomId: string,
    messageId: string,
    emoji: string,
    userId: string,
  ): string[] | undefined {
    const room = this.rooms.get(roomId)
    if (!room) return undefined
    const message = room.history.find((entry) => entry.id === messageId)
    if (!message) return undefined

    const existing = message.reactions[emoji]
    if (!existing) {
      if (Object.keys(message.reactions).length >= MAX_REACTIONS_PER_MESSAGE) return undefined
      message.reactions[emoji] = [userId]
      return [userId]
    }

    const index = existing.indexOf(userId)
    if (index === -1) {
      existing.push(userId)
    } else {
      existing.splice(index, 1)
      if (existing.length === 0) delete message.reactions[emoji]
    }
    return existing
  }

  setTyping(roomId: string, userId: string, isTyping: boolean): void {
    const room = this.rooms.get(roomId)
    if (!room) return
    if (isTyping) {
      const user = room.members.get(userId)
      if (user) room.typing.set(userId, user.name)
    } else {
      room.typing.delete(userId)
    }
  }

  typingUsers(roomId: string): { id: string; name: string }[] {
    const room = this.rooms.get(roomId)
    if (!room) return []
    return [...room.typing.entries()].map(([id, name]) => ({ id, name }))
  }

  /**
   * Typing indicator for a participant that is not a room member — the local
   * AI assistant, which never joins the roster. Pass `name = null` to clear.
   */
  setExternalTyping(roomId: string, id: string, name: string | null): void {
    const room = this.rooms.get(roomId)
    if (!room) return
    if (name) {
      room.typing.set(id, name)
    } else {
      room.typing.delete(id)
    }
  }

  snapshot(roomId: string): RoomSnapshot {
    const room = this.rooms.get(roomId)
    return {
      roomId,
      members: room ? [...room.members.values()] : [],
      history: room ? room.history.toArray() : [],
    }
  }
}
