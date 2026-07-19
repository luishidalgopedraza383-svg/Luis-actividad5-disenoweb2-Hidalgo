import { createAvatar } from '@dicebear/core'
import { thumbs } from '@dicebear/collection'

const cache = new Map<string, string>()

/**
 * Deterministic avatar generation, fully local: the seed is hashed by
 * DiceBear into an SVG data URI. No third-party avatar hosting, no network
 * request, and the same name renders the same face on every client.
 */
export function avatarFor(seed: string): string {
  const normalized = seed.trim().toLowerCase() || 'anonymous'
  let uri = cache.get(normalized)
  if (!uri) {
    uri = createAvatar(thumbs, { seed: normalized, radius: 50 }).toDataUri()
    cache.set(normalized, uri)
  }
  return uri
}
