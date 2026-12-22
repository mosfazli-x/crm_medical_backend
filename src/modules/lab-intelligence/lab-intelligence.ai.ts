import { ProxyAgent } from 'undici'
import { env } from '../../config/env'
import { AppError } from '../../shared/errors'

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'
const GEMINI_MAX_OUTPUT_TOKENS = 4096
const GROQ_MAX_TOKENS = 4096
const RETRYABLE_ATTEMPTS = 3
const DEFAULT_RETRY_BASE_DELAY_MS = 600

export type LabIntelligenceAiProvider = 'gemini' | 'groq'

export interface LabIntelligenceAiGeneration {
  raw: unknown
  provider: LabIntelligenceAiProvider
  model: string
}

export interface LabIntelligenceAiGenerator {
  isEnabled(): boolean
  isAvailable(): boolean
  readonly model: string
  generate(systemPrompt: string, userPrompt: string): Promise<LabIntelligenceAiGeneration>
}

export interface LabIntelligenceAiConfig {
  enabled: boolean
  provider: LabIntelligenceAiProvider
  geminiApiKey?: string
  geminiModel: string
  groqApiKey?: string
  groqModel: string
  proxy?: string
  timeoutMs: number
}

interface GeminiCandidate {
  content?: { parts?: Array<{ text?: string; thought?: boolean }> }
  finishReason?: string
}

interface GeminiResponse {
  candidates?: GeminiCandidate[]
  promptFeedback?: { blockReason?: string }
  error?: { message?: string; status?: string }
}

interface GroqResponse {
  choices?: Array<{ message?: { content?: string }; finish_reason?: string }>
  error?: { message?: string }
}

function configFromEnv(): LabIntelligenceAiConfig {
  return {
    enabled: env.LAB_INTELLIGENCE_AI_ENABLED,
    provider: env.LAB_INTELLIGENCE_AI_PROVIDER,
    geminiApiKey: env.GEMINI_API_KEY,
    geminiModel: env.LAB_INTELLIGENCE_GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    groqApiKey: env.GROQ_API_KEY,
    groqModel: env.LAB_INTELLIGENCE_GROQ_MODEL || DEFAULT_GROQ_MODEL,
    proxy: env.LAB_INTELLIGENCE_AI_PROXY || env.GEMINI_PROXY,
    timeoutMs: env.LAB_INTELLIGENCE_AI_TIMEOUT_MS,
  }
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === 429 || statusCode === 502 || statusCode === 503
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseJsonObjectFromText(text: string): unknown {
  const cleaned = text
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/```/g, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new AppError('Lab intelligence AI returned an invalid response', 502)
  }
  try {
    return JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    throw new AppError('Lab intelligence AI returned an invalid JSON response', 502)
  }
}

export class LabIntelligenceAiService implements LabIntelligenceAiGenerator {
  private proxyAgent: ProxyAgent | undefined

  constructor(
    private config: LabIntelligenceAiConfig = configFromEnv(),
    private fetchImpl: typeof fetch = fetch,
    private retryBaseDelayMs: number = DEFAULT_RETRY_BASE_DELAY_MS,
  ) {}

  isEnabled(): boolean {
    return this.config.enabled
  }

  private availableProviders(): LabIntelligenceAiProvider[] {
    const providers: LabIntelligenceAiProvider[] = []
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
    return this.config.enabled && this.availableProviders().length > 0
  }

  get model(): string {
    const preferred = this.availableProviders()[0] ?? this.config.provider
    return preferred === 'groq' ? this.config.groqModel : this.config.geminiModel
  }

  async generate(systemPrompt: string, userPrompt: string): Promise<LabIntelligenceAiGeneration> {
    if (!this.config.enabled) {
      throw new AppError('Lab intelligence AI service is disabled', 503)
    }
    const providers = this.availableProviders()
    if (providers.length === 0) {
      throw new AppError('Lab intelligence AI service is not configured', 503)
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
      temperature: 0.15,
      maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
      responseMimeType: 'application/json',
    }
    if (!/lite/i.test(this.config.geminiModel)) {
      config.thinkingConfig = { thinkingBudget: 0 }
    }
    return config
  }

  private async generateWithGemini(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<LabIntelligenceAiGeneration> {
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
        throw new AppError('Lab intelligence AI service timed out', 504)
      }
      throw new AppError('Failed to reach the lab intelligence AI service', 502)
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
        throw new AppError('Lab intelligence AI service is busy; retry later', 429)
      }
      if (response.status === 401 || response.status === 403) {
        throw new AppError('Lab intelligence AI service authentication failed', 401)
      }
      if (response.status === 503) {
        throw new AppError('Lab intelligence AI service is temporarily overloaded', 503)
      }
      if (response.status === 504) {
        throw new AppError('Lab intelligence AI service timed out', 504)
      }
      throw new AppError(`Lab intelligence AI service error (${response.status})`, 502)
    }

    if (!payload) {
      throw new AppError('Invalid response from the lab intelligence AI service', 502)
    }
    if (payload.error) {
      throw new AppError('Lab intelligence AI service rejected the request', 502)
    }
    if (payload.promptFeedback?.blockReason) {
      throw new AppError('Lab intelligence request was blocked by the AI safety filter', 422)
    }

    const text = (payload.candidates ?? [])
      .flatMap((candidate) => candidate.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('')
      .trim()

    if (!text) {
      throw new AppError('Lab intelligence AI service returned an empty result', 502)
    }

    return { raw: parseJsonObjectFromText(text), provider: 'gemini', model }
  }

  private async generateWithGroq(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<LabIntelligenceAiGeneration> {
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
          temperature: 0.15,
          max_tokens: GROQ_MAX_TOKENS,
          response_format: { type: 'json_object' },
        }),
        ...(this.config.proxy ? { dispatcher: this.getProxyAgent() } : {}),
      })
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new AppError('Lab intelligence AI service timed out', 504)
      }
      throw new AppError('Failed to reach the lab intelligence AI service', 502)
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
        throw new AppError('Lab intelligence AI service is busy; retry later', 429)
      }
      if (response.status === 401 || response.status === 403) {
        throw new AppError('Lab intelligence AI service authentication failed', 401)
      }
      if (response.status === 503) {
        throw new AppError('Lab intelligence AI service temporarily overloaded', 503)
      }
      if (response.status === 504) {
        throw new AppError('Lab intelligence AI service timed out', 504)
      }
      throw new AppError(`Lab intelligence AI service error (${response.status})`, 502)
    }

    if (!payload) {
      throw new AppError('Invalid response from the lab intelligence AI service', 502)
    }
    if (payload.error) {
      throw new AppError('Lab intelligence AI service rejected the request', 502)
    }

    const text = (payload.choices ?? [])
      .map((choice) => choice.message?.content ?? '')
      .join('')
      .trim()

    if (!text) {
      throw new AppError('Lab intelligence AI service returned an empty result', 502)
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

export const labIntelligenceAiService = new LabIntelligenceAiService()
