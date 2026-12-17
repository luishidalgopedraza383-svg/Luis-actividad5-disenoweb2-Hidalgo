import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { io, type Socket } from 'socket.io-client'
import {
  LIMITS,
  type AiResult,
  type ChatMessage,
  type ClientToServerEvents,
  type JoinResult,
  type RoomUser,
  type SendResult,
  type ServerToClientEvents,
} from '@vite-chat/shared'

type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting'

export interface Toast {
  id: number
  text: string
  kind: 'join' | 'leave' | 'error' | 'info'
}

const ACK_TIMEOUT_MS = 5000
let toastSeq = 0

/**
 * The socket's entire lifecycle lives in this store: `join()` creates the
 * connection, `leave()` tears it down, and reconnects re-enter the room
 * automatically. Components only read reactive state and call actions —
 * no component ever owns a socket, so navigating around the app can never
 * leak connections (the failure mode of the original prototype, which
 * called `io()` in `setup()` on every visit and never disconnected).
 */
export const useChatStore = defineStore('chat', () => {
  // shallowRef: the socket is an external stateful object, not UI state to
  // deep-proxy. It is cleared on leave().
  const socket = shallowRef<ChatSocket | null>(null)

  const connection = ref<ConnectionState>('idle')
  const self = ref<RoomUser | null>(null)
  const roomId = ref<string | null>(null)
  const members = ref<RoomUser[]>([])
  const messages = ref<ChatMessage[]>([])
  const typing = ref<{ id: string; name: string }[]>([])
  const toasts = ref<Toast[]>([])
  const uploading = ref(false)

  const joined = computed(() => self.value !== null && roomId.value !== null)
  const typingOthers = computed(() =>
    typing.value.filter((entry) => entry.id !== self.value?.id).map((entry) => entry.name),
  )

  function pushToast(text: string, kind: Toast['kind'] = 'info'): void {
    const id = (toastSeq += 1)
    toasts.value = [...toasts.value.slice(-3), { id, text, kind }]
    setTimeout(() => {
      toasts.value = toasts.value.filter((toast) => toast.id !== id)
    }, 3500)
  }

  function upsertMessage(message: ChatMessage): void {
    const index = messages.value.findIndex((entry) => entry.id === message.id)
    if (index === -1) {
      messages.value.push(message)
    } else {
      messages.value[index] = message
    }
  }

  function mergeHistory(history: ChatMessage[]): void {
    const known = new Set(messages.value.map((message) => message.id))
    const merged = [...messages.value]
    for (const message of history) {
      if (!known.has(message.id)) merged.push(message)
    }
    merged.sort((a, b) => a.sentAt - b.sentAt)
    messages.value = merged
  }

  function emitJoin(target: ChatSocket, room: string, name: string): Promise<JoinResult> {
    return target
      .timeout(ACK_TIMEOUT_MS)
      .emitWithAck('room:join', { roomId: room, name })
      .catch(() => ({ ok: false, error: 'El servidor no responde. Inténtalo de nuevo.' }) as const)
  }

  async function join(room: string, name: string): Promise<void> {
    leave()
    connection.value = 'connecting'

    const nextSocket: ChatSocket = io({ transports: ['websocket', 'polling'] })
    socket.value = nextSocket

    nextSocket.on('message:new', (message) => {
      upsertMessage(message)
    })
    nextSocket.on('message:reaction', ({ messageId, emoji, userIds }) => {
      const message = messages.value.find((entry) => entry.id === messageId)
      if (!message) return
      if (userIds.length === 0) {
        const { [emoji]: _removed, ...rest } = message.reactions
        message.reactions = rest
      } else {
        message.reactions = { ...message.reactions, [emoji]: userIds }
      }
    })
    nextSocket.on('presence:join', (user) => {
      if (!members.value.some((member) => member.id === user.id)) {
        members.value = [...members.value, user]
      }
      pushToast(`${user.name} entró`, 'join')
    })
    nextSocket.on('presence:leave', ({ userId, name: leftName }) => {
      members.value = members.value.filter((member) => member.id !== userId)
      typing.value = typing.value.filter((entry) => entry.id !== userId)
      pushToast(`${leftName} salió`, 'leave')
    })
    nextSocket.on('typing:update', ({ users }) => {
      typing.value = users
    })

    nextSocket.on('disconnect', (reason) => {
      if (reason !== 'io client disconnect') connection.value = 'reconnecting'
      typing.value = []
    })

    // Socket.IO reconnected us at the transport level, but the server treats
    // a reconnect as a brand-new socket — re-enter the room and reconcile.
    nextSocket.io.on('reconnect', () => {
      void (async () => {
        const result = await emitJoin(nextSocket, room, name)
        if (result.ok) {
          const previousId = self.value?.id
          self.value = result.self
          members.value = result.snapshot.members
          mergeHistory(result.snapshot.history)
          connection.value = 'connected'
          if (previousId && previousId !== result.self.id) {
            pushToast('Reconectado', 'info')
          }
        } else {
          pushToast(result.error, 'error')
        }
      })()
    })

    await new Promise<void>((resolve, reject) => {
      nextSocket.once('connect', () => resolve())
      nextSocket.once('connect_error', (error) => reject(error))
    }).catch(() => {
      leave()
      throw new Error('No se pudo contactar con el servidor de chat.')
    })

    const result = await emitJoin(nextSocket, room, name)
    if (!result.ok) {
      leave()
      throw new Error(result.error)
    }

    self.value = result.self
    roomId.value = result.snapshot.roomId
    members.value = result.snapshot.members
    messages.value = [...result.snapshot.history]
    typing.value = []
    connection.value = 'connected'
  }

  /** Disconnect and reset. Safe to call repeatedly. */
  function leave(): void {
    const current = socket.value
    if (current) {
      current.removeAllListeners()
      current.io.off('reconnect')
      current.disconnect()
    }
    socket.value = null
    connection.value = 'idle'
    self.value = null
    roomId.value = null
    members.value = []
    messages.value = []
    typing.value = []
    uploading.value = false
  }

  async function sendMessage(payload: {
    text?: string
    attachment?: ChatMessage['attachment']
  }): Promise<boolean> {
    const current = socket.value
    if (!current || !joined.value) return false
    const result: SendResult = await current
      .timeout(ACK_TIMEOUT_MS)
      .emitWithAck('message:send', payload)
      .catch(() => ({ ok: false, error: 'El envío caducó sin respuesta.' }) as const)
    if (!result.ok) {
      pushToast(result.error, 'error')
      return false
    }
    return true
  }

  async function sendText(text: string): Promise<boolean> {
    const trimmed = text.trim()
    if (trimmed.length === 0) return false
    return sendMessage({ text: trimmed })
  }

  /**
   * Ask the local Ollama assistant. The ack only confirms that the question
   * landed in the room; the answer arrives afterwards as a normal
   * `message:new` from the bot, for everyone to see.
   */
  async function askAI(text: string): Promise<boolean> {
    const current = socket.value
    if (!current || !joined.value) return false
    const result: AiResult = await current
      .timeout(ACK_TIMEOUT_MS)
      .emitWithAck('ai:ask', { text })
      .catch(() => ({ ok: false, error: 'El servidor no responde.' }) as const)
    if (!result.ok) {
      pushToast(result.error, 'error')
      return false
    }
    return true
  }

  /** Upload via HTTP (capped server-side), then share the URL over the socket. */
  async function sendFile(file: File): Promise<boolean> {
    if (file.size === 0) {
      pushToast('Ese archivo está vacío.', 'error')
      return false
    }
    if (file.size > LIMITS.uploadBytes) {
      pushToast(
        `Los archivos admiten como máximo ${Math.round(LIMITS.uploadBytes / 1024 / 1024)} MB.`,
        'error',
      )
      return false
    }
    uploading.value = true
    try {
      const body = new FormData()
      body.append('file', file)
      const response = await fetch('/api/uploads', { method: 'POST', body })
      if (!response.ok) {
        const detail = (await response.json().catch(() => null)) as { error?: string } | null
        pushToast(detail?.error ?? 'Error al subir el archivo.', 'error')
        return false
      }
      const attachment = (await response.json()) as NonNullable<ChatMessage['attachment']>
      return await sendMessage({ attachment })
    } catch {
      pushToast('Error al subir el archivo.', 'error')
      return false
    } finally {
      uploading.value = false
    }
  }

  function react(messageId: string, emoji: string): void {
    socket.value?.emit('message:react', { messageId, emoji })
  }

  function startTyping(): void {
    socket.value?.emit('typing:start')
  }

  function stopTyping(): void {
    socket.value?.emit('typing:stop')
  }

  return {
    connection,
    self,
    roomId,
    members,
    messages,
    typing,
    typingOthers,
    toasts,
    uploading,
    joined,
    join,
    leave,
    sendText,
    askAI,
    sendFile,
    react,
    startTyping,
    stopTyping,
    pushToast,
  }
})
