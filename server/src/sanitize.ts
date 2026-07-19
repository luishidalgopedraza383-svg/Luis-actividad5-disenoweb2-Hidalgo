import { LIMITS } from '@vite-chat/shared'

/**
 * Normalize inbound message text before it is stored or broadcast.
 *
 * Rendering safety is handled by Vue's default text interpolation (no v-html
 * anywhere in the client), so this focuses on transport hygiene:
 * - strip control characters (except newline and tab) and zero-width/bidi
 *   characters that can be used to spoof content
 * - collapse runs of 3+ newlines
 * - trim and enforce the shared length cap
 */
const CONTROL_AND_INVISIBLE =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B-\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g

export function sanitizeMessageText(input: string): string {
  return input
    .replace(CONTROL_AND_INVISIBLE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, LIMITS.messageLength)
}

/** Display names are single-line: same hygiene plus whitespace collapsing. */
export function sanitizeDisplayName(input: string): string {
  return input
    .replace(CONTROL_AND_INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.nameLength)
}

/** Attachment file names must not smuggle path separators or control chars. */
export function sanitizeFileName(input: string): string {
  const cleaned = input
    .replace(CONTROL_AND_INVISIBLE, '')
    .replace(/[/\\]/g, '_')
    .trim()
    .slice(0, 255)
  return cleaned.length > 0 ? cleaned : 'file'
}
