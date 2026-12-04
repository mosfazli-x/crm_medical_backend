import { createHash } from 'node:crypto'

/** Largest avatar the clinic accepts, in bytes. */
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024

/**
 * Avatar formats. These are the image types the global upload allow-list
 * accepts, minus SVG (an SVG served as an image can carry script) and minus
 * GIF (not on the allow-list, and animated avatars are not wanted).
 */
export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number]

/**
 * Sniffs the real format from the file signature rather than trusting the
 * client-supplied name or content type.
 */
export function detectAvatarMime(buffer: Buffer): AvatarMimeType | null {
  if (buffer.length < 12) return null

  const hex = buffer.subarray(0, 12).toString('hex').toLowerCase()
  if (hex.startsWith('ffd8ff')) return 'image/jpeg'
  if (hex.startsWith('89504e47')) return 'image/png'
  // RIFF....WEBP
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'image/webp'

  return null
}

/** Strips the public `/uploads/` prefix to recover the storage key. */
export function photoStorageKey(storedPath: string): string {
  return storedPath.replace(/^\/uploads\//, '')
}

/**
 * Cache-busting URL the client should load.
 *
 * The version hash is derived from the stored key, so it changes the moment a
 * new file is written and browsers never render a stale avatar.
 */
export function photoDisplayUrl(
  userId: string,
  storedPath: string | null | undefined,
): string | null {
  if (!storedPath) return null
  const version = createHash('sha1').update(storedPath).digest('hex').slice(0, 10)
  return `/api/users/${userId}/photo?v=${version}`
}

/** Content type for a stored avatar, from its file extension. */
export function photoContentType(storageKey: string): string {
  const dot = storageKey.lastIndexOf('.')
  const ext = dot >= 0 ? storageKey.slice(dot).toLowerCase() : ''

  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.png':
      return 'image/png'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    default:
      return 'application/octet-stream'
  }
}
