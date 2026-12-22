import { describe, expect, it, vi } from 'vitest'
import {
  LabIntelligenceAiService,
  type LabIntelligenceAiConfig,
} from '../modules/lab-intelligence/lab-intelligence.ai'
import {
  evaluateLabIntelligence,
  type LabResultInput,
} from '../modules/lab-intelligence/lab-intelligence.deterministic'
import {
  LAB_INTELLIGENCE_PROMPT_VERSION,
  LAB_INTELLIGENCE_SYSTEM_PROMPT,
  buildLabIntelligencePrompt,
} from '../modules/lab-intelligence/lab-intelligence.prompt'
import {
  AnalyzeLabIntelligenceSchema,
  ReviewLabIntelligenceSchema,
} from '../modules/lab-intelligence/lab-intelligence.schema'
import type { LabIntelligenceContext } from '../modules/lab-intelligence/lab-intelligence.types'

const PATIENT_ID = '11111111-1111-4111-8111-111111111111'
const RESULT_ID = '22222222-2222-4222-8222-222222222222'

const context: LabIntelligenceContext = {
  pregnancyStatus: 'pregnant',
  pregnancyStatusSource: 'record',
  gestationalAgeWeeks: 24,
  gestationalAgeDays: 2,
  trimester: 2,
  referenceDate: '2026-12-01',
  recentDiagnoses: [],
}

function makeRow(overrides: Partial<LabResultInput> = {}): LabResultInput {
  return {
    id: overrides.id ?? RESULT_ID,
    patientId: PATIENT_ID,
    category: 'hematology',
    testName: 'Hemoglobin',
    testCode: 'Hb',
    value: '10.8',
    unit: 'g/dL',
    referenceRangeLow: null,
    referenceRangeHigh: null,
    isAbnormal: false,
    isCritical: false,
    criticalAcknowledgedAt: null,
    performedDate: '2026-11-01T09:00:00.000Z',
    notes: null,
    reviewStatus: 'pending',
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function aiConfig(overrides: Partial<LabIntelligenceAiConfig> = {}): LabIntelligenceAiConfig {
  return {
    enabled: true,
    provider: 'gemini',
    geminiApiKey: 'gemini-key',
    geminiModel: 'gemini-3.5-flash-lite',
    groqApiKey: undefined,
    groqModel: 'openai/gpt-oss-120b',
    timeoutMs: 5000,
    ...overrides,
  }
}

function geminiText(text: string): Response {
  return jsonResponse({
    candidates: [{ content: { parts: [{ text }] } }],
  })
}

function groqText(text: string): Response {
  return jsonResponse({
    choices: [{ message: { content: text } }],
  })
}

describe('lab intelligence schemas', () => {
  it('accepts a minimal analyze request and explicit pregnancy context', () => {
    expect(AnalyzeLabIntelligenceSchema.parse({ patientId: PATIENT_ID }).patientId).toBe(PATIENT_ID)
    const parsed = AnalyzeLabIntelligenceSchema.parse({
      patientId: PATIENT_ID,
      pregnancyStatus: 'pregnant',
      gestationalAgeWeeks: 24,
      gestationalAgeDays: 2,
      forceRefresh: true,
    })
    expect(parsed.gestationalAgeWeeks).toBe(24)
    expect(parsed.gestationalAgeDays).toBe(2)
    expect(parsed.forceRefresh).toBe(true)
  })

  it('rejects invalid gestational age combinations', () => {
    expect(
      AnalyzeLabIntelligenceSchema.safeParse({
        patientId: PATIENT_ID,
        gestationalAgeWeeks: 24,
      }).success,
    ).toBe(false)
    expect(
      AnalyzeLabIntelligenceSchema.safeParse({
        patientId: PATIENT_ID,
        pregnancyStatus: 'pregnant',
        gestationalAgeDays: 2,
      }).success,
    ).toBe(false)
    expect(
      AnalyzeLabIntelligenceSchema.safeParse({
        patientId: PATIENT_ID,
        pregnancyStatus: 'pregnant',
        gestationalAgeWeeks: 46,
      }).success,
    ).toBe(false)
  })

  it('requires a reason for dismissal and content for edits', () => {
    expect(ReviewLabIntelligenceSchema.safeParse({ status: 'dismissed' }).success).toBe(false)
    expect(
      ReviewLabIntelligenceSchema.safeParse({ status: 'dismissed', dismissalReason: '   ' }).success,
    ).toBe(false)
    expect(
      ReviewLabIntelligenceSchema.safeParse({
        status: 'dismissed',
        dismissalReason: 'Duplicate analysis',
      }).success,
    ).toBe(true)
    expect(ReviewLabIntelligenceSchema.safeParse({ status: 'edited' }).success).toBe(false)
    expect(
      ReviewLabIntelligenceSchema.safeParse({ status: 'edited', doctorNote: 'Reviewed' }).success,
    ).toBe(true)
  })
})

describe('lab intelligence prompt', () => {
  it('includes validated context, results, alerts and excludes patient identifiers', () => {
    const deterministic = evaluateLabIntelligence(
      [makeRow({ id: RESULT_ID, value: '6.8', patientId: 'patient-secret' })],
      null,
      context,
      new Date('2026-12-01T10:00:00.000Z'),
    )
    const { systemPrompt, userPrompt } = buildLabIntelligencePrompt(deterministic)

    expect(LAB_INTELLIGENCE_PROMPT_VERSION).toBe('1.0.0')
    expect(systemPrompt).toBe(LAB_INTELLIGENCE_SYSTEM_PROMPT)
    expect(systemPrompt).toContain('NEVER invent a measurement')
    expect(userPrompt).toContain('"pregnancyStatus":"pregnant"')
    expect(userPrompt).toContain(`"resultId":"${RESULT_ID}"`)
    expect(userPrompt).toContain('"criticalAlerts"')
    expect(userPrompt).not.toContain('patient-secret')
  })
})

describe('LabIntelligenceAiService', () => {
  it('reports missing configuration instead of attempting a request', async () => {
    const fetchStub = vi.fn()
    const service = new LabIntelligenceAiService(
      aiConfig({ geminiApiKey: undefined }),
      fetchStub as unknown as typeof fetch,
      0,
    )

    expect(service.isAvailable()).toBe(false)
    await expect(service.generate('s', 'u')).rejects.toMatchObject({
      statusCode: 503,
      message: expect.stringMatching(/not configured/i),
    })
    expect(fetchStub).not.toHaveBeenCalled()
  })

  it('rejects generation when disabled', async () => {
    const fetchStub = vi.fn()
    const service = new LabIntelligenceAiService(
      aiConfig({ enabled: false }),
      fetchStub as unknown as typeof fetch,
      0,
    )

    expect(service.isAvailable()).toBe(false)
    await expect(service.generate('s', 'u')).rejects.toMatchObject({ statusCode: 503 })
    expect(fetchStub).not.toHaveBeenCalled()
  })

  it('generates with Gemini, skips thought parts and parses fenced JSON', async () => {
    const fetchStub = vi.fn(async () =>
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                { text: 'ignored', thought: true },
                { text: '```json\n{"clinicalSummary":"ok"}\n```' },
              ],
            },
          },
        ],
      }),
    )
    const service = new LabIntelligenceAiService(aiConfig(), fetchStub as unknown as typeof fetch, 0)

    const generation = await service.generate('sys', 'user')

    expect(generation).toEqual({
      raw: { clinicalSummary: 'ok' },
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
    })
    const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('gemini-3.5-flash-lite:generateContent')
    const body = JSON.parse(String(init.body))
    expect(body.system_instruction).toEqual({ parts: [{ text: 'sys' }] })
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'user' }] }])
    expect(body.generationConfig.responseMimeType).toBe('application/json')
    expect(body.generationConfig.thinkingConfig).toBeUndefined()
  })

  it('disables thinking for full Gemini flash models', async () => {
    const fetchStub = vi.fn(async () => geminiText('{"clinicalSummary":"ok"}'))
    const service = new LabIntelligenceAiService(
      aiConfig({ geminiModel: 'gemini-2.5-flash' }),
      fetchStub as unknown as typeof fetch,
      0,
    )

    await service.generate('s', 'u')
    const [, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body)).generationConfig.thinkingConfig).toEqual({
      thinkingBudget: 0,
    })
  })

  it('falls back to Groq and sends the expected OpenAI-compatible payload', async () => {
    const fetchStub = vi.fn()
    fetchStub
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'bad key' } }, 401))
      .mockResolvedValueOnce(groqText('{"clinicalSummary":"ok"}'))
    const service = new LabIntelligenceAiService(
      aiConfig({ groqApiKey: 'groq-key' }),
      fetchStub as unknown as typeof fetch,
      0,
    )

    const generation = await service.generate('sys', 'user')

    expect(generation).toMatchObject({ provider: 'groq', model: 'openai/gpt-oss-120b' })
    expect(fetchStub).toHaveBeenCalledTimes(2)
    const [url, init] = fetchStub.mock.calls[1] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer groq-key')
    const body = JSON.parse(String(init.body))
    expect(body.model).toBe('openai/gpt-oss-120b')
    expect(body.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'user' },
    ])
    expect(body.response_format).toEqual({ type: 'json_object' })
  })

  it('retries retryable failures and gives up after three attempts', async () => {
    const retryFetch = vi.fn()
    retryFetch
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'busy' } }, 429))
      .mockResolvedValueOnce(geminiText('{"clinicalSummary":"ok"}'))
    const service = new LabIntelligenceAiService(
      aiConfig(),
      retryFetch as unknown as typeof fetch,
      0,
    )

    await service.generate('s', 'u')
    expect(retryFetch).toHaveBeenCalledTimes(2)

    const alwaysBusy = vi.fn(async () => jsonResponse({ error: { message: 'busy' } }, 429))
    const busyService = new LabIntelligenceAiService(
      aiConfig(),
      alwaysBusy as unknown as typeof fetch,
      0,
    )
    await expect(busyService.generate('s', 'u')).rejects.toMatchObject({ statusCode: 429 })
    expect(alwaysBusy).toHaveBeenCalledTimes(3)
  })

  it('does not retry authentication failures but can use the fallback provider', async () => {
    const fetchStub = vi.fn(async () => jsonResponse({ error: { message: 'bad key' } }, 401))
    const service = new LabIntelligenceAiService(aiConfig(), fetchStub as unknown as typeof fetch, 0)

    await expect(service.generate('s', 'u')).rejects.toMatchObject({ statusCode: 401 })
    expect(fetchStub).toHaveBeenCalledTimes(1)

    fetchStub.mockReset()
    fetchStub
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'bad key' } }, 401))
      .mockResolvedValueOnce(groqText('{"clinicalSummary":"ok"}'))
    const fallbackService = new LabIntelligenceAiService(
      aiConfig({ groqApiKey: 'groq-key' }),
      fetchStub as unknown as typeof fetch,
      0,
    )
    const generation = await fallbackService.generate('s', 'u')
    expect(generation.provider).toBe('groq')
    expect(fetchStub).toHaveBeenCalledTimes(2)
  })

  it('retries invalid JSON and maps timeouts safely', async () => {
    const invalidFetch = vi.fn(async () => geminiText('not json'))
    const invalidService = new LabIntelligenceAiService(
      aiConfig(),
      invalidFetch as unknown as typeof fetch,
      0,
    )
    await expect(invalidService.generate('s', 'u')).rejects.toMatchObject({ statusCode: 502 })
    expect(invalidFetch).toHaveBeenCalledTimes(3)

    const timeoutFetch = vi.fn(async () => {
      const error = new Error('timed out')
      error.name = 'TimeoutError'
      throw error
    })
    const timeoutService = new LabIntelligenceAiService(
      aiConfig(),
      timeoutFetch as unknown as typeof fetch,
      0,
    )
    await expect(timeoutService.generate('s', 'u')).rejects.toMatchObject({ statusCode: 504 })
    expect(timeoutFetch).toHaveBeenCalledTimes(1)
  })

  it('maps safety blocks to an unprocessable response', async () => {
    const fetchStub = vi.fn(async () =>
      jsonResponse({ promptFeedback: { blockReason: 'SAFETY' } }),
    )
    const service = new LabIntelligenceAiService(aiConfig(), fetchStub as unknown as typeof fetch, 0)

    await expect(service.generate('s', 'u')).rejects.toMatchObject({ statusCode: 422 })
    expect(fetchStub).toHaveBeenCalledTimes(1)
  })
})
