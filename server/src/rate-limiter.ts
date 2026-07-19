/**
 * Token-bucket rate limiter. Each key (socket id) gets its own bucket that
 * refills continuously at `refillPerSecond` up to `capacity` tokens.
 */
export interface TokenBucketOptions {
  capacity: number
  refillPerSecond: number
  /** Injectable clock for tests. Returns milliseconds. */
  now?: () => number
}

interface Bucket {
  tokens: number
  lastRefill: number
}

export class TokenBucketLimiter {
  private readonly buckets = new Map<string, Bucket>()
  private readonly capacity: number
  private readonly refillPerSecond: number
  private readonly now: () => number

  constructor(options: TokenBucketOptions) {
    if (options.capacity <= 0 || options.refillPerSecond <= 0) {
      throw new RangeError('capacity and refillPerSecond must be positive')
    }
    this.capacity = options.capacity
    this.refillPerSecond = options.refillPerSecond
    this.now = options.now ?? Date.now
  }

  /** Consume `cost` tokens for `key`. Returns false when the bucket is empty. */
  tryConsume(key: string, cost = 1): boolean {
    const timestamp = this.now()
    let bucket = this.buckets.get(key)
    if (!bucket) {
      bucket = { tokens: this.capacity, lastRefill: timestamp }
      this.buckets.set(key, bucket)
    } else {
      const elapsedSeconds = Math.max(0, timestamp - bucket.lastRefill) / 1000
      bucket.tokens = Math.min(this.capacity, bucket.tokens + elapsedSeconds * this.refillPerSecond)
      bucket.lastRefill = timestamp
    }

    if (bucket.tokens < cost) return false
    bucket.tokens -= cost
    return true
  }

  /** Drop state for a disconnected socket so the map cannot grow forever. */
  forget(key: string): void {
    this.buckets.delete(key)
  }

  get trackedKeys(): number {
    return this.buckets.size
  }
}
