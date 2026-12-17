import type {
  AiAskPayload,
  Attachment,
  JoinRoomPayload,
  ReactPayload,
  SendMessagePayload,
} from './schemas.js'

/**
 * Identity of the local Ollama assistant. Shared so server and client agree
 * on the id used for its messages (and the client can badge them).
 */
export const AI_USER = {
  id: 'ai-assistant',
  name: 'Asistente IA',
  avatarSeed: 'ollama',
} as const

/** A user as seen by everyone in a room. Avatars are derived from `avatarSeed` client-side. */
export interface RoomUser {
  id: string
  name: string
  avatarSeed: string
  joinedAt: number
}

export interface ChatMessage {
  id: string
  roomId: string
  authorId: string
  authorName: string
  avatarSeed: string
  text?: string
  attachment?: Attachment
  sentAt: number
  /** emoji -> ids of users who reacted with it */
  reactions: Record<string, string[]>
}

export interface RoomSnapshot {
  roomId: string
  members: RoomUser[]
  history: ChatMessage[]
}

export type Ack<T> = (response: T) => void

export type JoinResult =
  { ok: true; self: RoomUser; snapshot: RoomSnapshot } | { ok: false; error: string }

export type SendResult = { ok: true; messageId: string } | { ok: false; error: string }

/**
 * Ack for `ai:ask`. It fires as soon as the question is accepted and echoed
 * into the room — the model's answer arrives afterwards as `message:new`
 * from {@link AI_USER}, so a slow local model never blocks the ack timeout.
 */
export type AiResult = { ok: true; messageId: string } | { ok: false; error: string }

export interface ServerToClientEvents {
  'message:new': (message: ChatMessage) => void
  'message:reaction': (payload: { messageId: string; emoji: string; userIds: string[] }) => void
  'presence:join': (user: RoomUser) => void
  'presence:leave': (payload: { userId: string; name: string }) => void
  'typing:update': (payload: { users: Pick<RoomUser, 'id' | 'name'>[] }) => void
}

export interface ClientToServerEvents {
  'room:join': (payload: JoinRoomPayload, ack: Ack<JoinResult>) => void
  'message:send': (payload: SendMessagePayload, ack: Ack<SendResult>) => void
  'ai:ask': (payload: AiAskPayload, ack: Ack<AiResult>) => void
  'message:react': (payload: ReactPayload) => void
  'typing:start': () => void
  'typing:stop': () => void
}

/** Single-node deployment today; kept for symmetry with the Socket.IO generics. */
export type InterServerEvents = Record<string, never>

export interface SocketData {
  user?: RoomUser
  roomId?: string
}
