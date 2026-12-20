import { ProxyAgent } from 'undici'
import { env } from '../../config/env'
import { AppError } from '../../shared/errors'
import {
  medicalDocumentAiProvider,
  type MedicalDocumentAiTextSummary,
  type MedicalDocumentAiTextSummaryInput,
} from '../document-intelligence/medical-document-ai.provider'

const REQUEST_TIMEOUT_MS = 60_000
const GEMINI_MAX_OUTPUT_TOKENS = 4096
const GROQ_MAX_TOKENS = 4096
const MAX_SUMMARY_CHARS = 8000
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'
const DEFAULT_MEDICAL_DOCUMENT_AI_MODEL = 'medgemma-2-e4b'
const RETRYABLE_ATTEMPTS = 3
const RETRY_BASE_DELAY_MS = 600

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

export type ClinicalSummaryProvider = 'medical_document_ai' | 'gemini' | 'groq'

export interface ClinicalSummaryGeneration {
  summary: string
  provider: ClinicalSummaryProvider
  model: string
}

export interface ClinicalSummaryGenerator {
  isAvailable(): boolean
  readonly model: string
  generate(systemPrompt: string, userPrompt: string): Promise<ClinicalSummaryGeneration>
}

export interface MedicalDocumentAiSummaryClient {
  isAvailable(): boolean
  analyzeText(input: MedicalDocumentAiTextSummaryInput): Promise<MedicalDocumentAiTextSummary>
}

export interface ClinicalSummaryAiConfig {
  provider: 'medical_document_ai' | 'gemini'
  documentAiModel?: string
  medicalDocumentAiTimeoutMs: number
  geminiApiKey?: string
  geminiModel: string
  geminiProxy?: string
  groqApiKey?: string
  groqModel: string
}

function configFromEnv(): ClinicalSummaryAiConfig {
  return {
    provider: env.CLINICAL_SUMMARY_AI_PROVIDER,
    documentAiModel: env.DOCUMENT_AI_MODEL,
    medicalDocumentAiTimeoutMs: env.CLINICAL_SUMMARY_AI_TIMEOUT_MS,
    geminiApiKey: env.GEMINI_API_KEY,
    geminiModel: env.CLINICAL_SUMMARY_GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    geminiProxy: env.GEMINI_PROXY,
    groqApiKey: env.GROQ_API_KEY,
    groqModel: env.CLINICAL_SUMMARY_GROQ_MODEL || DEFAULT_GROQ_MODEL,
  }
}

export function normalizeClinicalSummaryText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/\*\*/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .trim()
    .slice(0, MAX_SUMMARY_CHARS)
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === 429 || statusCode === 502 || statusCode === 503
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class ClinicalSummaryAiService implements ClinicalSummaryGenerator {
  private proxyAgent: ProxyAgent | undefined

  constructor(
    private medicalDocumentAi: MedicalDocumentAiSummaryClient = medicalDocumentAiProvider,
    private config: ClinicalSummaryAiConfig = configFromEnv(),
  ) {}

  private get usesMedicalDocumentAi(): boolean {
    return this.config.provider === 'medical_document_ai' && this.medicalDocumentAi.isAvailable()
  }

  isAvailable(): boolean {
    return Boolean(
      this.usesMedicalDocumentAi || this.config.geminiApiKey || this.config.groqApiKey,
    )
  }

  get model(): string {
    if (this.usesMedicalDocumentAi) {
      return this.config.documentAiModel || DEFAULT_MEDICAL_DOCUMENT_AI_MODEL
    }
    return this.config.geminiModel
  }

  async generate(systemPrompt: string, userPrompt: string): Promise<ClinicalSummaryGeneration> {
    const errors: unknown[] = []

    if (this.usesMedicalDocumentAi) {
      try {
        return await this.generateWithMedicalDocumentAi(systemPrompt, userPrompt)
      } catch (error) {
        errors.push(error)
      }
    }

    if (this.config.geminiApiKey) {
      try {
        return await this.withRetries(() => this.generateWithGemini(systemPrompt, userPrompt))
      } catch (error) {
        errors.push(error)
      }
    }

    if (this.config.groqApiKey) {
      try {
        return await this.withRetries(() => this.generateWithGroq(systemPrompt, userPrompt))
      } catch (error) {
        errors.push(error)
      }
    }

    if (errors.length > 0) throw errors[0]
    throw new AppError('Clinical summary AI service is not configured', 503)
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
        await sleep(RETRY_BASE_DELAY_MS * attempt)
      }
    }
    throw lastError
  }

  private async generateWithMedicalDocumentAi(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<ClinicalSummaryGeneration> {
    if (!this.medicalDocumentAi.isAvailable()) {
      throw new AppError('Clinical summary AI service is not configured', 503)
    }

    const result = await this.medicalDocumentAi.analyzeText({
      text: [systemPrompt, '', userPrompt].join('\n'),
      fileName: 'patient-clinical-summary.txt',
      mimeType: 'text/plain',
      timeoutMs: this.config.medicalDocumentAiTimeoutMs,
    })

    const summary = result.summary.trim()
    if (!summary) {
      throw new AppError('Clinical summary AI service returned an empty result', 502)
    }

    return {
      summary,
      provider: 'medical_document_ai',
      model: result.model || this.config.documentAiModel || DEFAULT_MEDICAL_DOCUMENT_AI_MODEL,
    }
  }

  private buildGeminiGenerationConfig(): Record<string, unknown> {
    const config: Record<string, unknown> = {
      temperature: 0.2,
      maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
    }
    // Gemini "lite" models reject thinkingConfig with HTTP 400. For the full
    // flash models, disable thinking so it cannot consume the output budget
    // (the API counts thoughts toward maxOutputTokens, which truncated or
    // emptied clinical summaries) or stall the request.
    if (!/lite/i.test(this.config.geminiModel)) {
      config.thinkingConfig = { thinkingBudget: 0 }
    }
    return config
  }

  private async generateWithGemini(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<ClinicalSummaryGeneration> {
    if (!this.config.geminiApiKey) {
      throw new AppError('Gemini API key is not configured', 503)
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${this.config.geminiModel}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey)}`

    let response: Response
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: this.buildGeminiGenerationConfig(),
        }),
        ...(this.config.geminiProxy ? { dispatcher: this.getProxyAgent() } : {}),
      })
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new AppError('Clinical summary AI service timed out', 504)
      }
      throw new AppError('Failed to reach the clinical summary AI service', 502)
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
        throw new AppError('Clinical summary AI service is busy; retry later', 429)
      }
      if (response.status === 401 || response.status === 403) {
        throw new AppError('Clinical summary AI service authentication failed', 502)
      }
      if (response.status === 503) {
        throw new AppError('Clinical summary AI service is temporarily overloaded', 503)
      }
      if (response.status === 504) {
        throw new AppError('Clinical summary AI service timed out', 504)
      }
      throw new AppError(`Clinical summary AI service error (${response.status})`, 502)
    }

    if (!payload) {
      throw new AppError('Invalid response from the clinical summary AI service', 502)
    }
    if (payload.error) {
      throw new AppError('Clinical summary AI service rejected the request', 502)
    }
    if (payload.promptFeedback?.blockReason) {
      throw new AppError('Clinical summary request was blocked by the AI safety filter', 422)
    }

    const text = (payload.candidates ?? [])
      .flatMap((candidate) => candidate.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('')
      .trim()

    if (!text) {
      throw new AppError('Clinical summary AI service returned an empty result', 502)
    }

    return { summary: text, provider: 'gemini', model: this.config.geminiModel }
  }

  private async generateWithGroq(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<ClinicalSummaryGeneration> {
    if (!this.config.groqApiKey) {
      throw new AppError('Groq API key is not configured', 503)
    }

    let response: Response
    try {
      response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.groqApiKey}`,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          model: this.config.groqModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.2,
          max_tokens: GROQ_MAX_TOKENS,
        }),
        ...(this.config.geminiProxy ? { dispatcher: this.getProxyAgent() } : {}),
      })
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new AppError('Clinical summary AI service timed out', 504)
      }
      throw new AppError('Failed to reach the clinical summary AI service', 502)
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
        throw new AppError('Clinical summary AI service is busy; retry later', 429)
      }
      if (response.status === 401 || response.status === 403) {
        throw new AppError('Clinical summary AI service authentication failed', 502)
      }
      if (response.status === 503) {
        throw new AppError('Clinical summary AI service is temporarily overloaded', 503)
      }
      if (response.status === 504) {
        throw new AppError('Clinical summary AI service timed out', 504)
      }
      throw new AppError(`Clinical summary AI service error (${response.status})`, 502)
    }

    if (!payload) {
      throw new AppError('Invalid response from the clinical summary AI service', 502)
    }
    if (payload.error) {
      throw new AppError('Clinical summary AI service rejected the request', 502)
    }

    const text = (payload.choices ?? [])
      .map((choice) => choice.message?.content ?? '')
      .join('')
      .trim()

    if (!text) {
      throw new AppError('Clinical summary AI service returned an empty result', 502)
    }

    return { summary: text, provider: 'groq', model: this.config.groqModel }
  }

  private getProxyAgent(): ProxyAgent {
    if (!this.proxyAgent) {
      this.proxyAgent = new ProxyAgent(this.config.geminiProxy as string)
    }
    return this.proxyAgent
  }
}

export const clinicalSummaryAiService = new ClinicalSummaryAiService()
