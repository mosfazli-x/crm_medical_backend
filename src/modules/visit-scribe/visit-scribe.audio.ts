import { randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { env } from '../../config/env'
import { AppError } from '../../shared/errors'

export interface DetectedAudioFormat {
  mimeType: string
  extension: string
}

export const EXTENSION_BY_AUDIO_MIME: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
}

/**
 * Sniffs the container signature so a client-declared MIME type is never
 * trusted. Only common browser/voice recording containers are accepted.
 */
export function detectAudioFormat(buffer: Buffer): DetectedAudioFormat | null {
  if (!buffer || buffer.length < 4) return null

  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { mimeType: 'audio/webm', extension: 'webm' }
  }
  const head4 = buffer.subarray(0, 4).toString('ascii')
  if (head4 === 'OggS') return { mimeType: 'audio/ogg', extension: 'ogg' }
  if (head4 === 'fLaC') return { mimeType: 'audio/flac', extension: 'flac' }
  if (head4 === 'RIFF' && buffer.length >= 12 && buffer.subarray(8, 12).toString('ascii') === 'WAVE') {
    return { mimeType: 'audio/wav', extension: 'wav' }
  }
  if (buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    return { mimeType: 'audio/mpeg', extension: 'mp3' }
  }
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { mimeType: 'audio/mp4', extension: 'm4a' }
  }
  if (buffer.length >= 2) {
    if (buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0) {
      return { mimeType: 'audio/aac', extension: 'aac' }
    }
    if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
      return { mimeType: 'audio/mpeg', extension: 'mp3' }
    }
  }
  return null
}

const STORED_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{2,5}$/

export function resolveScribeAudioDir(): string {
  return path.resolve(env.VISIT_SCRIBE_AUDIO_DIR)
}

export function resolveStoredAudioPath(storedName: string): string {
  if (!STORED_NAME_RE.test(storedName)) {
    throw new AppError('Invalid audio reference', 400)
  }
  return path.join(resolveScribeAudioDir(), storedName)
}

export async function saveScribeAudio(buffer: Buffer, extension: string): Promise<string> {
  const dir = resolveScribeAudioDir()
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const storedName = `${randomUUID()}.${extension}`
  await writeFile(resolveStoredAudioPath(storedName), buffer, { mode: 0o600 })
  return storedName
}

export async function readScribeAudio(storedName: string): Promise<Buffer> {
  try {
    return await readFile(resolveStoredAudioPath(storedName))
  } catch {
    throw new AppError('The consultation audio is no longer available', 410)
  }
}

export async function deleteScribeAudio(storedName: string | null | undefined): Promise<void> {
  if (!storedName) return
  try {
    await unlink(resolveStoredAudioPath(storedName))
  } catch {
    // Missing/invalid temporary files are not an error during cleanup.
  }
}
