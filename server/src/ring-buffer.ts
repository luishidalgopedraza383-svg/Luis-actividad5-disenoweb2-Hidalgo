/**
 * Fixed-capacity FIFO buffer used for per-room message history.
 * When full, pushing evicts the oldest entry — late joiners get the most
 * recent `capacity` messages without the server growing unbounded.
 */
export class RingBuffer<T> {
  private readonly items: (T | undefined)[]
  private start = 0
  private count = 0

  constructor(readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError('RingBuffer capacity must be a positive integer')
    }
    this.items = new Array<T | undefined>(capacity)
  }

  get size(): number {
    return this.count
  }

  push(item: T): void {
    const index = (this.start + this.count) % this.capacity
    this.items[index] = item
    if (this.count < this.capacity) {
      this.count += 1
    } else {
      // Buffer full: the slot we just wrote was the oldest entry.
      this.start = (this.start + 1) % this.capacity
    }
  }

  /** Oldest-first snapshot of the buffer contents. */
  toArray(): T[] {
    const result: T[] = []
    for (let i = 0; i < this.count; i += 1) {
      const item = this.items[(this.start + i) % this.capacity]
      if (item !== undefined) result.push(item)
    }
    return result
  }

  /** Find an entry without copying the whole buffer. */
  find(predicate: (item: T) => boolean): T | undefined {
    for (let i = 0; i < this.count; i += 1) {
      const item = this.items[(this.start + i) % this.capacity]
      if (item !== undefined && predicate(item)) return item
    }
    return undefined
  }
}
