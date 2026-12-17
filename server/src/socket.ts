import type { Server as HttpServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { Server } from 'socket.io'
import {
  aiAskSchema,
  joinRoomSchema,
  reactSchema,
  sendMessageSchema,
  AI_USER,
  type ChatMessage,
  type ClientToServerEvents,
  type InterServerEvents,
  type RoomUser,
  type ServerToClientEvents,
  type SocketData,
} from '@vite-chat/shared'
import { askOllama, OllamaError } from './ollama.js'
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
  // Every AI question costs a local model inference, so it gets a much
  // tighter budget than plain messages.
  const aiLimiter = new TokenBucketLimiter({ capacity: 3, refillPerSecond: 0.25 })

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
        ack({ ok: false, error: 'Ve un poco más despacio.' })
        return
      }
      const parsed = joinRoomSchema.safeParse(payload)
      if (!parsed.success) {
        ack({ ok: false, error: 'Sala o nombre no válidos.' })
        return
      }
      if (socket.data.roomId) {
        ack({ ok: false, error: 'Ya estás en una sala. Reconéctate para cambiar de sala.' })
        return
      }

      const roomId = parsed.data.roomId.toLowerCase()
      const name = sanitizeDisplayName(parsed.data.name)
      if (name.length === 0) {
        ack({ ok: false, error: 'Sala o nombre no válidos.' })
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
        ack({ ok: false, error: 'Entra a una sala primero.' })
        return
      }
      if (!messageLimiter.tryConsume(socket.id)) {
        ack({ ok: false, error: 'Estás enviando mensajes demasiado rápido.' })
        return
      }
      const parsed = sendMessageSchema.safeParse(payload)
      if (!parsed.success) {
        ack({ ok: false, error: 'Mensaje no válido.' })
        return
      }

      const text = parsed.data.text ? sanitizeMessageText(parsed.data.text) : undefined
      const attachment = parsed.data.attachment
      if ((!text || text.length === 0) && !attachment) {
        ack({ ok: false, error: 'Mensaje no válido.' })
        return
      }
      // Attachments must reference something this server actually stored —
      // clients cannot forge URLs into other people's chats.
      if (attachment && uploads) {
        const id = attachment.url.split('/').pop() ?? ''
        if (!uploads.get(id)) {
          ack({ ok: false, error: 'El archivo adjunto caducó o no se conoce. Súbelo de nuevo.' })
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

    /**
     * Local Ollama assistant. The question is echoed into the room like any
     * other message, then the model answers as `AI_USER`, so everyone sees
     * the whole exchange. The ack fires before the inference starts: a slow
     * local model must never look like a dropped message.
     */
    socket.on('ai:ask', (payload, ack) => {
      if (typeof ack !== 'function') return
      const { user, roomId } = socket.data
      if (!user || !roomId) {
        ack({ ok: false, error: 'Entra a una sala primero.' })
        return
      }
      if (!aiLimiter.tryConsume(socket.id)) {
        ack({ ok: false, error: 'El asistente está ocupado, inténtalo en un momento.' })
        return
      }
      const parsed = aiAskSchema.safeParse(payload)
      const question = parsed.success ? sanitizeMessageText(parsed.data.text) : ''
      if (question.length === 0) {
        ack({ ok: false, error: 'Pregunta no válida.' })
        return
      }

      // Context is the room as it was *before* the question lands, otherwise
      // the model receives the same question twice.
      const history = rooms.snapshot(roomId).history

      const questionMessage: ChatMessage = {
        id: randomBytes(9).toString('base64url'),
        roomId,
        authorId: user.id,
        authorName: user.name,
        avatarSeed: user.avatarSeed,
        text: question,
        sentAt: Date.now(),
        reactions: {},
      }
      rooms.addMessage(roomId, questionMessage)
      io.to(roomId).emit('message:new', questionMessage)
      ack({ ok: true, messageId: questionMessage.id })

      // Reuse the ordinary typing indicator so the room sees that the
      // assistant is working (it is not a member, hence setExternalTyping).
      const setAssistantTyping = (isTyping: boolean) => {
        rooms.setExternalTyping(roomId, AI_USER.id, isTyping ? AI_USER.name : null)
        io.to(roomId).emit('typing:update', { users: rooms.typingUsers(roomId) })
      }
      const reply = (text: string): ChatMessage => ({
        id: randomBytes(9).toString('base64url'),
        roomId,
        authorId: AI_USER.id,
        authorName: AI_USER.name,
        avatarSeed: AI_USER.avatarSeed,
        text,
        sentAt: Date.now(),
        reactions: {},
      })

      setAssistantTyping(true)
      void askOllama(question, history)
        .then((raw) => {
          // Model output goes through the same hygiene as anything else.
          const text = sanitizeMessageText(raw)
          if (text.length === 0) return
          const message = reply(text)
          rooms.addMessage(roomId, message)
          io.to(roomId).emit('message:new', message)
        })
        .catch((error: unknown) => {
          const reason =
            error instanceof OllamaError ? error.message : 'Fallo inesperado del asistente.'
          const message = reply(`El asistente no pudo responder: ${reason}`)
          rooms.addMessage(roomId, message)
          io.to(roomId).emit('message:new', message)
        })
        .finally(() => setAssistantTyping(false))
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
