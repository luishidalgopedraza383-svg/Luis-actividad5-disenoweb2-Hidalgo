import { z } from 'zod'

/** Hard limits enforced on both sides of the wire. */
export const LIMITS = {
  /** Maximum characters in a chat message. */
  messageLength: 2000,
  /** Maximum characters in a display name. */
  nameLength: 32,
  /** Maximum characters in a room id. */
  roomIdLength: 48,
  /** Maximum upload size in bytes (5 MiB). */
  uploadBytes: 5 * 1024 * 1024,
  /** Messages kept per room for late joiners. */
  historySize: 200,
} as const

/** Room ids are short, URL-safe slugs so invite links stay clean. */
export const roomIdSchema = z
  .string()
  .min(1)
  .max(LIMITS.roomIdLength)
  .regex(/^[a-z0-9][a-z0-9-]*$/i, 'Los códigos de sala solo pueden tener letras, números y guiones')

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio')
  .max(LIMITS.nameLength)

export const attachmentSchema = z.object({
  /** Server-relative URL returned by the upload endpoint, e.g. /uploads/abc123 */
  url: z
    .string()
    .max(256)
    .regex(/^\/uploads\/[A-Za-z0-9_-]+$/, 'La URL del adjunto debe apuntar al endpoint de subidas'),
  name: z.string().min(1).max(255),
  size: z.number().int().positive().max(LIMITS.uploadBytes),
  mimeType: z.string().min(1).max(127),
})

export const joinRoomSchema = z.object({
  roomId: roomIdSchema,
  name: displayNameSchema,
})

export const sendMessageSchema = z
  .object({
    text: z.string().max(LIMITS.messageLength).optional(),
    attachment: attachmentSchema.optional(),
  })
  .refine((value) => (value.text?.trim().length ?? 0) > 0 || value.attachment !== undefined, {
    message: 'Un mensaje necesita texto o un archivo adjunto',
  })

/** A question for the local Ollama assistant. */
export const aiAskSchema = z.object({
  text: z
    .string()
    .max(LIMITS.messageLength)
    .refine((value) => value.trim().length > 0, { message: 'Pregúntale algo al asistente' }),
})

export const reactionEmojiSchema = z
  .string()
  .min(1)
  .max(8)
  .refine((value) => /\p{Extended_Pictographic}/u.test(value), 'Reactions must be emoji')

export const reactSchema = z.object({
  messageId: z.string().min(1).max(64),
  emoji: reactionEmojiSchema,
})

export type JoinRoomPayload = z.infer<typeof joinRoomSchema>
export type SendMessagePayload = z.infer<typeof sendMessageSchema>
export type AiAskPayload = z.infer<typeof aiAskSchema>
export type ReactPayload = z.infer<typeof reactSchema>
export type Attachment = z.infer<typeof attachmentSchema>
