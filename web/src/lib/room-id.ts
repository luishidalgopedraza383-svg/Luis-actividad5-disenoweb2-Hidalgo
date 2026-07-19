const ADJECTIVES = [
  'swift',
  'calm',
  'brave',
  'sunny',
  'cosmic',
  'gentle',
  'lucky',
  'mellow',
  'quiet',
  'rapid',
  'vivid',
  'witty',
  'bold',
  'chill',
  'keen',
  'merry',
] as const

const NOUNS = [
  'otter',
  'falcon',
  'lynx',
  'panda',
  'comet',
  'harbor',
  'meadow',
  'nebula',
  'ridge',
  'sparrow',
  'tundra',
  'willow',
  'canyon',
  'ember',
  'fjord',
  'lagoon',
] as const

function pick<T>(items: readonly T[], value: number): T {
  const item = items[value % items.length]
  // Lists are non-empty constants; this satisfies noUncheckedIndexedAccess.
  return item as T
}

/** Human-friendly room ids like `swift-otter-3f9c` for shareable links. */
export function generateRoomId(): string {
  const random = new Uint32Array(3)
  crypto.getRandomValues(random)
  const suffix = ((random[2] ?? 0) % 0xffff).toString(16).padStart(4, '0')
  return `${pick(ADJECTIVES, random[0] ?? 0)}-${pick(NOUNS, random[1] ?? 0)}-${suffix}`
}
