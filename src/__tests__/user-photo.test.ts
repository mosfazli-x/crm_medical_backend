import { describe, it, expect } from 'vitest'
import {
  AVATAR_MIME_TYPES,
  MAX_AVATAR_BYTES,
  detectAvatarMime,
  photoContentType,
  photoDisplayUrl,
  photoStorageKey,
} from '../shared/utils/photo'

/** Builds a buffer that starts with the given signature bytes. */
function signature(...bytes: number[]): Buffer {
  const padding = Buffer.alloc(Math.max(0, 16 - bytes.length))
  return Buffer.concat([Buffer.from(bytes), padding])
}

const JPEG = signature(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10)
const PNG = signature(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
const GIF = signature(0x47, 0x49, 0x46, 0x38, 0x39, 0x61)
const WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x20, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.alloc(8),
])
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8')

describe('detectAvatarMime', () => {
  it('recognises the accepted image formats from their signature', () => {
    expect(detectAvatarMime(JPEG)).toBe('image/jpeg')
    expect(detectAvatarMime(PNG)).toBe('image/png')
    expect(detectAvatarMime(WEBP)).toBe('image/webp')
  })

  it('rejects GIF, which is not on the upload allow-list', () => {
    expect(detectAvatarMime(GIF)).toBeNull()
  })

  it('rejects SVG even though the global allow-list permits it for documents', () => {
    expect(detectAvatarMime(SVG)).toBeNull()
  })

  it('rejects a buffer that is too short to identify', () => {
    expect(detectAvatarMime(Buffer.from([0xff, 0xd8]))).toBeNull()
  })

  it('rejects arbitrary binary data', () => {
    expect(detectAvatarMime(Buffer.from('%PDF-1.7 something', 'ascii'))).toBeNull()
  })

  it('exposes exactly the formats it accepts', () => {
    expect([...AVATAR_MIME_TYPES]).toEqual(['image/jpeg', 'image/png', 'image/webp'])
  })
})

describe('photoStorageKey', () => {
  it('strips the public /uploads prefix', () => {
    expect(photoStorageKey('/uploads/users/abc/avatar/1-x.png')).toBe('users/abc/avatar/1-x.png')
  })

  it('leaves a bare key untouched', () => {
    expect(photoStorageKey('users/abc/avatar/1-x.png')).toBe('users/abc/avatar/1-x.png')
  })
})

describe('photoDisplayUrl', () => {
  it('returns null when no photo is stored', () => {
    expect(photoDisplayUrl('u1', null)).toBeNull()
    expect(photoDisplayUrl('u1', undefined)).toBeNull()
    expect(photoDisplayUrl('u1', '')).toBeNull()
  })

  it('builds an authenticated, versioned URL', () => {
    const url = photoDisplayUrl('u1', '/uploads/users/u1/avatar/a.png')
    expect(url).toMatch(/^\/api\/users\/u1\/photo\?v=[0-9a-f]{10}$/)
  })

  it('is stable for the same file', () => {
    const a = photoDisplayUrl('u1', '/uploads/users/u1/avatar/a.png')
    const b = photoDisplayUrl('u1', '/uploads/users/u1/avatar/a.png')
    expect(a).toBe(b)
  })

  it('changes when the stored file changes, so browsers cannot cache a stale avatar', () => {
    const a = photoDisplayUrl('u1', '/uploads/users/u1/avatar/a.png')
    const b = photoDisplayUrl('u1', '/uploads/users/u1/avatar/b.png')
    expect(a).not.toBe(b)
  })
})

describe('photoContentType', () => {
  it('maps stored extensions to content types', () => {
    expect(photoContentType('users/u1/avatar/a.jpg')).toBe('image/jpeg')
    expect(photoContentType('users/u1/avatar/a.JPEG')).toBe('image/jpeg')
    expect(photoContentType('users/u1/avatar/a.png')).toBe('image/png')
    expect(photoContentType('users/u1/avatar/a.webp')).toBe('image/webp')
  })

  it('falls back to a generic binary type for unknown extensions', () => {
    expect(photoContentType('users/u1/avatar/a.bin')).toBe('application/octet-stream')
  })
})

describe('avatar size limit', () => {
  it('caps avatars at 5 MB', () => {
    expect(MAX_AVATAR_BYTES).toBe(5 * 1024 * 1024)
  })
})
