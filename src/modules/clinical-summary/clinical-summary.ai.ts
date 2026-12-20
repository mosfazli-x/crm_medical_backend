import { ProxyAgent } from 'undici'
import { env } from '../../config/env'
import { AppError } from '../../shared/errors'

const REQUEST_TIMEOUT_MS = 60_000
const GEMINI_MAX_OUTPUT_TOKENS = 2048
const GROQ_MAX_TOKENS = 2048
const GROQ_MODEL = 'llama-3.3-70b-versatile'
const MAX_SUMMARY_CHARS = 8000

interface GeminiCandidate {
  content?: {
    parts?: Array<{ text?: string }>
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

export interface ClinicalSummaryGeneration {
  summary: string
  provider: 'gemini' | 'groq'
  model: string
}

export interface ClinicalSummaryGenerator {
  isAvailable(): boolean
  readonly model: string
  generate(systemPrompt: string, userPrompt: string): Promise<ClinicalSummaryGeneration>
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

export class ClinicalSummaryAiService implements ClinicalSummaryGenerator {
  private static proxyAgent: ProxyAgent | undefined

  isAvailable(): boolean {
    return Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY)
  }

  get model(): string {
    return env.DOCUMENT_AI_MODEL || env.GEMINI_MODEL
  }

  async generate(systemPrompt: string, userPrompt: string): Promise<ClinicalSummaryGeneration> {
    let primaryError: unknown = null

    if (env.GEMINI_API_KEY) {
      try {
        return await this.generateWithGemini(systemPrompt, userPrompt)
      } catch (error) {
        primaryError = error
        if (!env.GROQ_API_KEY) throw error
      }
    }

    if (env.GROQ_API_KEY) {
      try {
        return await this.generateWithGroq(systemPrompt, userPrompt)
      } catch (error) {
        throw primaryError ?? error
      }
    }

    if (primaryError) throw primaryError
    throw new AppError('Clinical summary AI service is not configured', 503)
  }

  private async generateWithGemini(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<ClinicalSummaryGeneration> {
    if (!env.GEMINI_API_KEY) {
      throw new AppError('Gemini API key is not configured', 503)
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`

    let response: Response
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
          },
        }),
        ...(env.GEMINI_PROXY ? { dispatcher: ClinicalSummaryAiService.getProxyAgent() } : {}),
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
      .map((part) => part.text ?? '')
      .join('')
      .trim()

    if (!text) {
      throw new AppError('Clinical summary AI service returned an empty result', 502)
    }

    return { summary: text, provider: 'gemini', model: this.model }
  }

  private async generateWithGroq(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<ClinicalSummaryGeneration> {
    if (!env.GROQ_API_KEY) {
      throw new AppError('Groq API key is not configured', 503)
    }

    let response: Response
    try {
      response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.2,
          max_tokens: GROQ_MAX_TOKENS,
        }),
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

    return { summary: text, provider: 'groq', model: GROQ_MODEL }
  }

  private static getProxyAgent(): ProxyAgent {
    if (!ClinicalSummaryAiService.proxyAgent) {
      ClinicalSummaryAiService.proxyAgent = new ProxyAgent(env.GEMINI_PROXY as string)
    }
    return ClinicalSummaryAiService.proxyAgent
  }
}

export const clinicalSummaryAiService = new ClinicalSummaryAiService()
