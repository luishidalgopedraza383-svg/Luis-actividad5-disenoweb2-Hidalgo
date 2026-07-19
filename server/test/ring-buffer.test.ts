import { describe, expect, it } from 'vitest'
import { RingBuffer } from '../src/ring-buffer.js'

describe('RingBuffer', () => {
  it('rejects a non-positive capacity', () => {
    expect(() => new RingBuffer(0)).toThrow(RangeError)
    expect(() => new RingBuffer(-1)).toThrow(RangeError)
    expect(() => new RingBuffer(1.5)).toThrow(RangeError)
  })

  it('stores items in insertion order below capacity', () => {
    const buffer = new RingBuffer<number>(5)
    buffer.push(1)
    buffer.push(2)
    buffer.push(3)
    expect(buffer.size).toBe(3)
    expect(buffer.toArray()).toEqual([1, 2, 3])
  })

  it('evicts the oldest entries once full', () => {
    const buffer = new RingBuffer<number>(3)
    for (const n of [1, 2, 3, 4, 5]) buffer.push(n)
    expect(buffer.size).toBe(3)
    expect(buffer.toArray()).toEqual([3, 4, 5])
  })

  it('keeps working across many wrap-arounds', () => {
    const buffer = new RingBuffer<number>(4)
    for (let i = 0; i < 103; i += 1) buffer.push(i)
    expect(buffer.toArray()).toEqual([99, 100, 101, 102])
  })

  it('finds entries by predicate', () => {
    const buffer = new RingBuffer<{ id: string }>(3)
    buffer.push({ id: 'a' })
    buffer.push({ id: 'b' })
    expect(buffer.find((item) => item.id === 'b')).toEqual({ id: 'b' })
    expect(buffer.find((item) => item.id === 'zzz')).toBeUndefined()
  })

  it('drops evicted entries from find()', () => {
    const buffer = new RingBuffer<string>(2)
    buffer.push('old')
    buffer.push('mid')
    buffer.push('new')
    expect(buffer.find((item) => item === 'old')).toBeUndefined()
    expect(buffer.find((item) => item === 'new')).toBe('new')
  })
})
