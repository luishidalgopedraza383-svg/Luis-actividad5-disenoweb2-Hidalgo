import { describe, expect, it } from 'vitest'
import { LIMITS } from '@vite-chat/shared'
import { sanitizeDisplayName, sanitizeFileName, sanitizeMessageText } from '../src/sanitize.js'

describe('sanitizeMessageText', () => {
  it('trims and preserves ordinary text', () => {
    expect(sanitizeMessageText('  hello world  ')).toBe('hello world')
  })

  it('strips control characters but keeps newlines and tabs', () => {
    const nul = String.fromCharCode(0)
    const bell = String.fromCharCode(7)
    expect(sanitizeMessageText(`a${nul}b${bell}c\td\ne`)).toBe('abc\td\ne')
  })

  it('strips zero-width and bidi override characters', () => {
    const rlo = String.fromCharCode(0x202e)
    const zwsp = String.fromCharCode(0x200b)
    const bom = String.fromCharCode(0xfeff)
    expect(sanitizeMessageText(`pay${rlo}gnp.exe`)).toBe('paygnp.exe')
    expect(sanitizeMessageText(`a${zwsp}b${bom}c`)).toBe('abc')
  })

  it('normalizes CRLF and collapses runs of blank lines', () => {
    expect(sanitizeMessageText('a\r\nb\r\n\r\n\r\n\r\nc')).toBe('a\nb\n\nc')
  })

  it('enforces the shared length cap', () => {
    expect(sanitizeMessageText('x'.repeat(LIMITS.messageLength + 500))).toHaveLength(
      LIMITS.messageLength,
    )
  })
})

describe('sanitizeDisplayName', () => {
  it('collapses inner whitespace to single spaces', () => {
    expect(sanitizeDisplayName('  Jean \n  Ribeiro ')).toBe('Jean Ribeiro')
  })

  it('caps length', () => {
    expect(sanitizeDisplayName('n'.repeat(200))).toHaveLength(LIMITS.nameLength)
  })
})

describe('sanitizeFileName', () => {
  it('neutralizes path separators', () => {
    expect(sanitizeFileName('..\\..\\evil.exe')).toBe('.._.._evil.exe')
    expect(sanitizeFileName('a/b/c.png')).toBe('a_b_c.png')
  })

  it('falls back to a generic name when nothing survives', () => {
    expect(sanitizeFileName(` ${String.fromCharCode(0x200b)}`)).toBe('file')
  })
})
