import type { Server as HttpServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { Server } from 'socket.io'
import {
  joinRoomSchema,
  reactSchema,
  sendMessageSchema,
  type ChatMessage,
  type ClientToServerEvents,
  type InterServerEvents,
  type RoomUser,
  type ServerToClientEvents,
  type SocketData,
} from '@vite-chat/shared'
import { TokenBucketLimiter } from './rate-limiter.js'
import { RoomManager } from './rooms.js'
import { sanitizeDisplayName, sanitizeMessageText } from './sanitize.js'
import type { UploadStore } from './uploads.js'

export type ChatServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>

export interface SocketOptions {
  rooms?: RoomManager
  uploads?: UploadStore
  /** How long a typing indicator survives without a refresh (ms). */
  typingTtlMs?: number
}

/** Deterministic avatar seed: same name -> same generated avatar everywhere. */
function avatarSeedFor(name: string): string {
  return name.trim().toLowerCase()
}

export function attachSocket(
  httpServer: HttpServer,
  { rooms = new RoomManager(), uploads, typingTtlMs = 5000 }: SocketOptions = {},
): ChatServer {
  const io: ChatServer = new Server(httpServer, {
    // Files travel over the HTTP upload endpoint, never the websocket, so
    // socket payloads stay small.
    maxHttpBufferSize: 64 * 1024,
    serveClient: false,
  })

  // Per-socket budgets: bursty typing is cheap, messages are moderate.
  const messageLimiter = new TokenBucketLimiter({ capacity: 8, refillPerSecond: 4 })
  const signalLimiter = new TokenBucketLimiter({ capacity: 30, refillPerSecond: 15 })

  const typingTimers = new Map<string, NodeJS.Timeout>()

  io.on('connection', (socket) => {
    const broadcastTyping = (roomId: string) => {
      io.to(roomId).emit('typing:update', { users: rooms.typingUsers(roomId) })
    }

    const stopTyping = () => {
      const timer = typingTimers.get(socket.id)
      if (timer) {
        clearTimeout(timer)
        typingTimers.delete(socket.id)
      }
      const { roomId } = socket.data
      if (roomId && rooms.get(roomId)?.typing.has(socket.id)) {
        rooms.setTyping(roomId, socket.id, false)
        broadcastTyping(roomId)
      }
    }

    socket.on('room:join', (payload, ack) => {
      if (typeof ack !== 'function') return
      if (!signalLimiter.tryConsume(socket.id)) {
        ack({ ok: false, error: 'Slow down a little.' })
        return
      }
      const parsed = joinRoomSchema.safeParse(payload)
      if (!parsed.success) {
        ack({ ok: false, error: 'Invalid room or name.' })
        return
      }
      if (socket.data.roomId) {
        ack({ ok: false, error: 'Already in a room. Reconnect to switch rooms.' })
        return
      }

      const roomId = parsed.data.roomId.toLowerCase()
      const name = sanitizeDisplayName(parsed.data.name)
      if (name.length === 0) {
        ack({ ok: false, error: 'Invalid room or name.' })
        return
      }

      const user: RoomUser = {
        id: socket.id,
        name,
        avatarSeed: avatarSeedFor(name),
        joinedAt: Date.now(),
      }
      rooms.join(roomId, user)
      socket.data.user = user
      socket.data.roomId = roomId
      void socket.join(roomId)

      ack({ ok: true, self: user, snapshot: rooms.snapshot(roomId) })
      socket.to(roomId).emit('presence:join', user)
    })

    socket.on('message:send', (payload, ack) => {
      if (typeof ack !== 'function') return
      const { user, roomId } = socket.data
      if (!user || !roomId) {
        ack({ ok: false, error: 'Join a room first.' })
        return
      }
      if (!messageLimiter.tryConsume(socket.id)) {
        ack({ ok: false, error: 'You are sending messages too fast.' })
        return
      }
      const parsed = sendMessageSchema.safeParse(payload)
      if (!parsed.success) {
        ack({ ok: false, error: 'Invalid message.' })
        return
      }

      const text = parsed.data.text ? sanitizeMessageText(parsed.data.text) : undefined
      const attachment = parsed.data.attachment
      if ((!text || text.length === 0) && !attachment) {
        ack({ ok: false, error: 'Invalid message.' })
        return
      }
      // Attachments must reference something this server actually stored —
      // clients cannot forge URLs into other people's chats.
      if (attachment && uploads) {
        const id = attachment.url.split('/').pop() ?? ''
        if (!uploads.get(id)) {
          ack({ ok: false, error: 'Attachment expired or unknown. Upload it again.' })
          return
        }
      }

      const message: ChatMessage = {
        id: randomBytes(9).toString('base64url'),
        roomId,
        authorId: user.id,
        authorName: user.name,
        avatarSeed: user.avatarSeed,
        ...(text && text.length > 0 ? { text } : {}),
        ...(attachment ? { attachment } : {}),
        sentAt: Date.now(),
        reactions: {},
      }
      rooms.addMessage(roomId, message)
      stopTyping()
      io.to(roomId).emit('message:new', message)
      ack({ ok: true, messageId: message.id })
    })

    socket.on('message:react', (payload) => {
      const { user, roomId } = socket.data
      if (!user || !roomId) return
      if (!signalLimiter.tryConsume(socket.id)) return
      const parsed = reactSchema.safeParse(payload)
      if (!parsed.success) return

      const userIds = rooms.toggleReaction(
        roomId,
        parsed.data.messageId,
        parsed.data.emoji,
        user.id,
      )
      if (userIds) {
        io.to(roomId).emit('message:reaction', {
          messageId: parsed.data.messageId,
          emoji: parsed.data.emoji,
          userIds: [...userIds],
        })
      }
    })

    socket.on('typing:start', () => {
      const { user, roomId } = socket.data
      if (!user || !roomId) return
      if (!signalLimiter.tryConsume(socket.id)) return

      const alreadyTyping = rooms.get(roomId)?.typing.has(socket.id) ?? false
      rooms.setTyping(roomId, socket.id, true)
      const existing = typingTimers.get(socket.id)
      if (existing) clearTimeout(existing)
      // Server-side TTL: a client that vanishes mid-keystroke cannot leave a
      // stuck "is typing..." indicator behind.
      typingTimers.set(
        socket.id,
        setTimeout(() => {
          typingTimers.delete(socket.id)
          rooms.setTyping(roomId, socket.id, false)
          broadcastTyping(roomId)
        }, typingTtlMs),
      )
      if (!alreadyTyping) broadcastTyping(roomId)
    })

    socket.on('typing:stop', () => {
      if (!signalLimiter.tryConsume(socket.id)) return
      stopTyping()
    })

    socket.on('disconnect', () => {
      const timer = typingTimers.get(socket.id)
      if (timer) {
        clearTimeout(timer)
        typingTimers.delete(socket.id)
      }
      const { user, roomId } = socket.data
      if (user && roomId) {
        const wasTyping = rooms.get(roomId)?.typing.has(socket.id) ?? false
        rooms.leave(roomId, socket.id)
        socket.to(roomId).emit('presence:leave', { userId: user.id, name: user.name })
        if (wasTyping) broadcastTyping(roomId)
      }
      messageLimiter.forget(socket.id)
      signalLimiter.forget(socket.id)
    })
  })

  return io
}
