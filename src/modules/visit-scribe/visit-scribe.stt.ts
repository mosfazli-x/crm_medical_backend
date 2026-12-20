import { ProxyAgent } from 'undici'
import { env } from '../../config/env'
import { AppError } from '../../shared/errors'
import { EXTENSION_BY_AUDIO_MIME } from './visit-scribe.audio'

const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1'
const DEFAULT_STT_MODEL = 'whisper-large-v3'

export type ScribeSttProviderName = 'groq' | 'openai_compatible'

export interface ScribeSttInput {
  buffer: Buffer
  mimeType: string
  filename: string
  language?: string
}

export interface ScribeSttSegment {
  startMs: number
  endMs: number
  text: string
}

export interface ScribeSttResult {
  text: string
  language: string | null
  durationMs: number | null
  segments: ScribeSttSegment[]
  provider: ScribeSttProviderName
  model: string
}

export interface ScribeSttProvider {
  readonly name: ScribeSttProviderName
  readonly model: string
  isAvailable(): boolean
  transcribe(input: ScribeSttInput): Promise<ScribeSttResult>
}

export interface ScribeSttConfig {
  provider: ScribeSttProviderName
  baseUrl?: string
  apiKey?: string
  model: string
  language: string
  timeoutMs: number
  proxy?: string
}

export function scribeSttConfigFromEnv(): ScribeSttConfig {
  const provider = env.VISIT_SCRIBE_STT_PROVIDER
  const baseUrl =
    env.VISIT_SCRIBE_STT_BASE_URL || (provider === 'groq' ? DEFAULT_GROQ_BASE_URL : undefined)
  const apiKey =
    env.VISIT_SCRIBE_STT_API_KEY || (provider === 'groq' ? env.GROQ_API_KEY : undefined)

  return {
    provider,
    baseUrl,
    apiKey,
    model: env.VISIT_SCRIBE_STT_MODEL || DEFAULT_STT_MODEL,
    language: env.VISIT_SCRIBE_STT_LANGUAGE,
    timeoutMs: env.VISIT_SCRIBE_STT_TIMEOUT_MS,
    proxy: env.VISIT_SCRIBE_AI_PROXY || env.GEMINI_PROXY,
  }
}

interface VerboseTranscriptionResponse {
  text?: string
  language?: string
  duration?: number
  segments?: Array<{ start?: number; end?: number; text?: string }>
  error?: { message?: string } | string
}

function fileNameFor(input: ScribeSttInput): string {
  const mime = input.mimeType.toLowerCase().split(';')[0].trim()
  const extension = EXTENSION_BY_AUDIO_MIME[mime] || 'webm'
  const base =
    (input.filename || 'consultation')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40) || 'consultation'
  return `${base}.${extension}`
}

/**
 * OpenAI-compatible `/audio/transcriptions` client. Covers Groq Whisper as well
 * as self-hosted servers (e.g. faster-whisper with an OpenAI-compatible API).
 */
export class OpenAiCompatibleScribeSttProvider implements ScribeSttProvider {
  private proxyAgent: ProxyAgent | undefined

  constructor(
    private config: ScribeSttConfig,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  get name(): ScribeSttProviderName {
    return this.config.provider
  }

  get model(): string {
    return this.config.model
  }

  isAvailable(): boolean {
    if (!this.config.baseUrl || !this.config.model) return false
    // Self-hosted OpenAI-compatible servers commonly run without an API key.
    return Boolean(this.config.apiKey) || this.config.provider === 'openai_compatible'
  }

  async transcribe(input: ScribeSttInput): Promise<ScribeSttResult> {
    if (!this.isAvailable() || !this.config.baseUrl) {
      throw new AppError('Visit scribe transcription service is not configured', 503)
    }
    if (!input.buffer || input.buffer.length === 0) {
      throw new AppError('Audio recording is empty', 400)
    }

    const form = new FormData()
    const mimeType = input.mimeType.toLowerCase().split(';')[0].trim()
    const blob = new Blob([new Uint8Array(input.buffer)], { type: mimeType })
    form.append('file', blob, fileNameFor({ ...input, mimeType }))
    form.append('model', this.config.model)
    form.append('response_format', 'verbose_json')
    form.append('temperature', '0')
    const language = input.language ?? this.config.language
    if (language && language !== 'auto') form.append('language', language)

    const endpoint = `${this.config.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`
    const headers: Record<string, string> = {}
    if (this.config.apiKey) headers.Authorization = `Bearer ${this.config.apiKey}`

    let response: Response
    try {
      response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: form,
        signal: AbortSignal.timeout(this.config.timeoutMs),
        ...(this.config.proxy ? { dispatcher: this.getProxyAgent() } : {}),
      })
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new AppError('Visit scribe transcription service timed out', 504)
      }
      throw new AppError('Failed to reach the visit scribe transcription service', 502)
    }

    const body = await response.text().catch(() => '')
    let payload: VerboseTranscriptionResponse | null = null
    try {
      payload = body ? (JSON.parse(body) as VerboseTranscriptionResponse) : null
    } catch {
      payload = null
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new AppError('Visit scribe transcription service is busy; retry later', 429)
      }
      if (response.status === 401 || response.status === 403) {
        throw new AppError('Visit scribe transcription authentication failed', 502)
      }
      if (response.status === 413) {
        throw new AppError('Audio recording is too large for the transcription provider', 413)
      }
      if (response.status === 400 || response.status === 415) {
        throw new AppError('Visit scribe transcription provider rejected the audio file', 422)
      }
      if (response.status === 504) {
        throw new AppError('Visit scribe transcription service timed out', 504)
      }
      throw new AppError(`Visit scribe transcription service error (${response.status})`, 502)
    }

    if (!payload) {
      throw new AppError('Invalid response from the visit scribe transcription service', 502)
    }
    if (payload.error) {
      throw new AppError('Visit scribe transcription service rejected the request', 502)
    }

    const text = typeof payload.text === 'string' ? payload.text.trim() : ''
    if (!text) {
      throw new AppError('No speech was detected in the recording', 422)
    }

    const segments: ScribeSttSegment[] = Array.isArray(payload.segments)
      ? payload.segments
          .filter(
            (segment): segment is { start?: number; end?: number; text?: string } =>
              typeof segment === 'object' && segment !== null,
          )
          .map((segment) => ({
            startMs: Math.max(0, Math.round((Number(segment.start) || 0) * 1000)),
            endMs: Math.max(0, Math.round((Number(segment.end) || 0) * 1000)),
            text: typeof segment.text === 'string' ? segment.text.trim() : '',
          }))
          .filter((segment) => segment.text !== '')
      : []

    const duration =
      typeof payload.duration === 'number' && Number.isFinite(payload.duration)
        ? Math.max(0, Math.round(payload.duration * 1000))
        : null

    return {
      text,
      language: typeof payload.language === 'string' && payload.language.trim() ? payload.language.trim() : null,
      durationMs: duration,
      segments,
      provider: this.config.provider,
      model: this.config.model,
    }
  }

  private getProxyAgent(): ProxyAgent {
    if (!this.proxyAgent) {
      this.proxyAgent = new ProxyAgent(this.config.proxy as string)
    }
    return this.proxyAgent
  }
}

export function createScribeSttProvider(config: ScribeSttConfig = scribeSttConfigFromEnv()): ScribeSttProvider {
  return new OpenAiCompatibleScribeSttProvider(config)
}
