import { describe, expect, it } from 'vitest'
import { TokenBucketLimiter } from '../src/rate-limiter.js'

function makeClock(startAt = 0) {
  let now = startAt
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms
    },
  }
}

describe('TokenBucketLimiter', () => {
  it('rejects invalid configuration', () => {
    expect(() => new TokenBucketLimiter({ capacity: 0, refillPerSecond: 1 })).toThrow(RangeError)
    expect(() => new TokenBucketLimiter({ capacity: 1, refillPerSecond: 0 })).toThrow(RangeError)
  })

  it('allows bursts up to capacity, then rejects', () => {
    const clock = makeClock()
    const limiter = new TokenBucketLimiter({ capacity: 3, refillPerSecond: 1, now: clock.now })
    expect(limiter.tryConsume('a')).toBe(true)
    expect(limiter.tryConsume('a')).toBe(true)
    expect(limiter.tryConsume('a')).toBe(true)
    expect(limiter.tryConsume('a')).toBe(false)
  })

  it('refills continuously over time', () => {
    const clock = makeClock()
    const limiter = new TokenBucketLimiter({ capacity: 2, refillPerSecond: 2, now: clock.now })
    expect(limiter.tryConsume('a')).toBe(true)
    expect(limiter.tryConsume('a')).toBe(true)
    expect(limiter.tryConsume('a')).toBe(false)

    clock.advance(500) // 0.5s * 2 tokens/s = 1 token back
    expect(limiter.tryConsume('a')).toBe(true)
    expect(limiter.tryConsume('a')).toBe(false)
  })

  it('never refills beyond capacity', () => {
    const clock = makeClock()
    const limiter = new TokenBucketLimiter({ capacity: 2, refillPerSecond: 10, now: clock.now })
    clock.advance(60_000)
    expect(limiter.tryConsume('a')).toBe(true)
    expect(limiter.tryConsume('a')).toBe(true)
    expect(limiter.tryConsume('a')).toBe(false)
  })

  it('tracks each key independently', () => {
    const clock = makeClock()
    const limiter = new TokenBucketLimiter({ capacity: 1, refillPerSecond: 1, now: clock.now })
    expect(limiter.tryConsume('alice')).toBe(true)
    expect(limiter.tryConsume('alice')).toBe(false)
    expect(limiter.tryConsume('bob')).toBe(true)
  })

  it('forgets disconnected keys', () => {
    const limiter = new TokenBucketLimiter({ capacity: 1, refillPerSecond: 1 })
    limiter.tryConsume('gone')
    expect(limiter.trackedKeys).toBe(1)
    limiter.forget('gone')
    expect(limiter.trackedKeys).toBe(0)
  })
})
