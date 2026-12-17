import type { ChatMessage } from '@vite-chat/shared'

/** Messages from the same author within this window render as one group. */
export const GROUP_WINDOW_MS = 5 * 60 * 1000

export interface MessageGroup {
  authorId: string
  authorName: string
  avatarSeed: string
  messages: ChatMessage[]
}

export interface DaySection {
  /** e.g. "Today", "Yesterday", "March 3" */
  label: string
  dayKey: string
  groups: MessageGroup[]
}

function dayKeyOf(timestamp: number): string {
  const d = new Date(timestamp)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

export function dayLabel(timestamp: number, now: number = Date.now()): string {
  const key = dayKeyOf(timestamp)
  if (key === dayKeyOf(now)) return 'Hoy'
  if (key === dayKeyOf(now - 24 * 60 * 60 * 1000)) return 'Ayer'
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    ...(new Date(timestamp).getFullYear() !== new Date(now).getFullYear()
      ? { year: 'numeric' }
      : {}),
  })
}

export function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Fold a flat message list into day sections of author groups so the UI can
 * render Slack-style grouped bubbles with one avatar per burst.
 */
export function groupMessages(messages: ChatMessage[], now: number = Date.now()): DaySection[] {
  const sections: DaySection[] = []

  for (const message of messages) {
    const dayKey = dayKeyOf(message.sentAt)
    let section = sections[sections.length - 1]
    if (!section || section.dayKey !== dayKey) {
      section = { label: dayLabel(message.sentAt, now), dayKey, groups: [] }
      sections.push(section)
    }

    const group = section.groups[section.groups.length - 1]
    const last = group?.messages[group.messages.length - 1]
    if (
      group &&
      last &&
      group.authorId === message.authorId &&
      message.sentAt - last.sentAt < GROUP_WINDOW_MS
    ) {
      group.messages.push(message)
    } else {
      section.groups.push({
        authorId: message.authorId,
        authorName: message.authorName,
        avatarSeed: message.avatarSeed,
        messages: [message],
      })
    }
  }

  return sections
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Human summary for the typing indicator, excluding the current user. */
export function typingLabel(names: string[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return `${names[0]} está escribiendo`
  if (names.length === 2) return `${names[0]} y ${names[1]} están escribiendo`
  return `${names.length} personas están escribiendo`
}
