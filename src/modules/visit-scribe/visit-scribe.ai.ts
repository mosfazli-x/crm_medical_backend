import { ProxyAgent } from 'undici'
import { env } from '../../config/env'
import { AppError } from '../../shared/errors'
import { parseJsonObjectFromText } from './visit-scribe.schema'

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'
const GEMINI_MAX_OUTPUT_TOKENS = 8192
const GROQ_MAX_TOKENS = 8192
const RETRYABLE_ATTEMPTS = 3
const DEFAULT_RETRY_BASE_DELAY_MS = 600

export type ScribeExtractionProvider = 'gemini' | 'groq'

export interface ScribeExtractionGeneration {
  /** Parsed JSON object returned by the model (not yet validated as a draft). */
  raw: unknown
  provider: ScribeExtractionProvider
  model: string
}

export interface ScribeExtractionGenerator {
  isAvailable(): boolean
  readonly model: string
  generate(systemPrompt: string, userPrompt: string): Promise<ScribeExtractionGeneration>
}

export interface ScribeExtractionAiConfig {
  provider: ScribeExtractionProvider
  geminiApiKey?: string
  geminiModel: string
  groqApiKey?: string
  groqModel: string
  proxy?: string
  timeoutMs: number
}

interface GeminiCandidate {
  content?: {
    parts?: Array<{ text?: string; thought?: boolean }>
  }
  finishReason?: string
}

interface GeminiResponse {
  candidates?: GeminiCandidate[]
  promptFeedback?: { blockReason?: string }
  error?: { message?: string; status?: string }
}

interface GroqResponse {
  choices?: Array<{
    message?: { content?: string }
    finish_reason?: string
  }>
  error?: { message?: string }
}

function configFromEnv(): ScribeExtractionAiConfig {
  return {
    provider: env.VISIT_SCRIBE_EXTRACTION_PROVIDER,
    geminiApiKey: env.GEMINI_API_KEY,
    geminiModel: env.VISIT_SCRIBE_GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    groqApiKey: env.GROQ_API_KEY,
    groqModel: env.VISIT_SCRIBE_GROQ_MODEL || DEFAULT_GROQ_MODEL,
    proxy: env.VISIT_SCRIBE_AI_PROXY || env.GEMINI_PROXY,
    timeoutMs: env.VISIT_SCRIBE_EXTRACTION_TIMEOUT_MS,
  }
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === 429 || statusCode === 502 || statusCode === 503
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class VisitScribeAiService implements ScribeExtractionGenerator {
  private proxyAgent: ProxyAgent | undefined

  constructor(
    private config: ScribeExtractionAiConfig = configFromEnv(),
    private fetchImpl: typeof fetch = fetch,
    private retryBaseDelayMs: number = DEFAULT_RETRY_BASE_DELAY_MS,
  ) {}

  /** Configured provider first, then the other one if its key is present. */
  private availableProviders(): ScribeExtractionProvider[] {
    const providers: ScribeExtractionProvider[] = []
    if (this.config.provider === 'gemini') {
      if (this.config.geminiApiKey) providers.push('gemini')
      if (this.config.groqApiKey) providers.push('groq')
    } else {
      if (this.config.groqApiKey) providers.push('groq')
      if (this.config.geminiApiKey) providers.push('gemini')
    }
    return providers
  }

  isAvailable(): boolean {
    return this.availableProviders().length > 0
  }

  get model(): string {
    const preferred = this.availableProviders()[0] ?? this.config.provider
    return preferred === 'groq' ? this.config.groqModel : this.config.geminiModel
  }

  async generate(systemPrompt: string, userPrompt: string): Promise<ScribeExtractionGeneration> {
    const providers = this.availableProviders()
    if (providers.length === 0) {
      throw new AppError('Visit scribe AI service is not configured', 503)
    }

    const errors: unknown[] = []
    for (const provider of providers) {
      try {
        return await this.withRetries(() =>
          provider === 'gemini'
            ? this.generateWithGemini(systemPrompt, userPrompt)
            : this.generateWithGroq(systemPrompt, userPrompt),
        )
      } catch (error) {
        errors.push(error)
      }
    }
    throw errors[0]
  }

  private async withRetries<T>(operation: () => Promise<T>): Promise<T> {
    let lastError: unknown
    for (let attempt = 1; attempt <= RETRYABLE_ATTEMPTS; attempt += 1) {
      try {
        return await operation()
      } catch (error) {
        lastError = error
        const retryable = error instanceof AppError && isRetryableStatus(error.statusCode)
        if (!retryable || attempt === RETRYABLE_ATTEMPTS) throw error
        await sleep(this.retryBaseDelayMs * attempt)
      }
    }
    throw lastError
  }

  private buildGeminiGenerationConfig(): Record<string, unknown> {
    const config: Record<string, unknown> = {
      temperature: 0.1,
      maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
      responseMimeType: 'application/json',
    }
    // Gemini "lite" models reject thinkingConfig with HTTP 400. For full flash
    // models, disable thinking so it cannot consume the output budget.
    if (!/lite/i.test(this.config.geminiModel)) {
      config.thinkingConfig = { thinkingBudget: 0 }
    }
    return config
  }

  private async generateWithGemini(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<ScribeExtractionGeneration> {
    if (!this.config.geminiApiKey) {
      throw new AppError('Gemini API key is not configured', 503)
    }
    const model = this.config.geminiModel
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey)}`

    let response: Response
    try {
      response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(this.config.timeoutMs),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: this.buildGeminiGenerationConfig(),
        }),
        ...(this.config.proxy ? { dispatcher: this.getProxyAgent() } : {}),
      })
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new AppError('Visit scribe AI service timed out', 504)
      }
      throw new AppError('Failed to reach the visit scribe AI service', 502)
    }

    const body = await response.text().catch(() => '')
    let payload: GeminiResponse | null = null
    try {
      payload = body ? (JSON.parse(body) as GeminiResponse) : null
    } catch {
      payload = null
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new AppError('Visit scribe AI service is busy; retry later', 429)
      }
      if (response.status === 401 || response.status === 403) {
        // Credentials are misconfigured; retrying the same request cannot help.
        throw new AppError('Visit scribe AI service authentication failed', 401)
      }
      if (response.status === 503) {
        throw new AppError('Visit scribe AI service is temporarily overloaded', 503)
      }
      if (response.status === 504) {
        throw new AppError('Visit scribe AI service timed out', 504)
      }
      throw new AppError(`Visit scribe AI service error (${response.status})`, 502)
    }

    if (!payload) {
      throw new AppError('Invalid response from the visit scribe AI service', 502)
    }
    if (payload.error) {
      throw new AppError('Visit scribe AI service rejected the request', 502)
    }
    if (payload.promptFeedback?.blockReason) {
      throw new AppError('Visit scribe request was blocked by the AI safety filter', 422)
    }

    const text = (payload.candidates ?? [])
      .flatMap((candidate) => candidate.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('')
      .trim()

    if (!text) {
      throw new AppError('Visit scribe AI service returned an empty result', 502)
    }

    return { raw: parseJsonObjectFromText(text), provider: 'gemini', model }
  }

  private async generateWithGroq(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<ScribeExtractionGeneration> {
    if (!this.config.groqApiKey) {
      throw new AppError('Groq API key is not configured', 503)
    }
    const model = this.config.groqModel

    let response: Response
    try {
      response = await this.fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.groqApiKey}`,
        },
        signal: AbortSignal.timeout(this.config.timeoutMs),
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.1,
          max_tokens: GROQ_MAX_TOKENS,
          response_format: { type: 'json_object' },
        }),
        ...(this.config.proxy ? { dispatcher: this.getProxyAgent() } : {}),
      })
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new AppError('Visit scribe AI service timed out', 504)
      }
      throw new AppError('Failed to reach the visit scribe AI service', 502)
    }

    const body = await response.text().catch(() => '')
    let payload: GroqResponse | null = null
    try {
      payload = body ? (JSON.parse(body) as GroqResponse) : null
    } catch {
      payload = null
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new AppError('Visit scribe AI service is busy; retry later', 429)
      }
      if (response.status === 401 || response.status === 403) {
        // Credentials are misconfigured; retrying the same request cannot help.
        throw new AppError('Visit scribe AI service authentication failed', 401)
      }
      if (response.status === 503) {
        throw new AppError('Visit scribe AI service is temporarily overloaded', 503)
      }
      if (response.status === 504) {
        throw new AppError('Visit scribe AI service timed out', 504)
      }
      throw new AppError(`Visit scribe AI service error (${response.status})`, 502)
    }

    if (!payload) {
      throw new AppError('Invalid response from the visit scribe AI service', 502)
    }
    if (payload.error) {
      throw new AppError('Visit scribe AI service rejected the request', 502)
    }

    const text = (payload.choices ?? [])
      .map((choice) => choice.message?.content ?? '')
      .join('')
      .trim()

    if (!text) {
      throw new AppError('Visit scribe AI service returned an empty result', 502)
    }

    return { raw: parseJsonObjectFromText(text), provider: 'groq', model }
  }

  private getProxyAgent(): ProxyAgent {
    if (!this.proxyAgent) {
      this.proxyAgent = new ProxyAgent(this.config.proxy as string)
    }
    return this.proxyAgent
  }
}

export const visitScribeAiService = new VisitScribeAiService()
