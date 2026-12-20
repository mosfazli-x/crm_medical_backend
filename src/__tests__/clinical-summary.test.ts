import { describe, expect, it, vi } from 'vitest'
import { AppError, NotFoundError } from '../shared/errors'
import {
  ClinicalSummaryAiService,
  normalizeClinicalSummaryText,
  type ClinicalSummaryAiConfig,
  type ClinicalSummaryGeneration,
  type ClinicalSummaryGenerator,
  type MedicalDocumentAiSummaryClient,
} from '../modules/clinical-summary/clinical-summary.ai'
import {
  CLINICAL_SUMMARY_LANGUAGE,
  CLINICAL_SUMMARY_PROMPT_VERSION,
  CLINICAL_SUMMARY_SYSTEM_PROMPT,
  buildClinicalSummaryUserPrompt,
} from '../modules/clinical-summary/clinical-summary.prompt'
import {
  CLINICAL_SUMMARY_DISCLAIMER,
  ClinicalSummaryService,
  type ClinicalSummaryDossierLoader,
  type ClinicalSummaryStore,
  type SaveClinicalSummaryInput,
  type StoredClinicalSummary,
} from '../modules/clinical-summary/clinical-summary.service'

class MemoryStore implements ClinicalSummaryStore {
  rows = new Map<string, StoredClinicalSummary>()
  upsertCalls: Array<{ patientId: string; input: SaveClinicalSummaryInput }> = []

  async find(patientId: string): Promise<StoredClinicalSummary | null> {
    return this.rows.get(patientId) ?? null
  }

  async upsert(patientId: string, input: SaveClinicalSummaryInput): Promise<StoredClinicalSummary> {
    this.upsertCalls.push({ patientId, input })
    const row: StoredClinicalSummary = { patientId, ...input }
    this.rows.set(patientId, row)
    return row
  }
}

function makeLoader(dossierText: string | null): ClinicalSummaryDossierLoader {
  return {
    load: vi.fn(async () =>
      dossierText === null ? null : { dossierText },
    ),
  }
}

function makeAi(options: {
  available?: boolean
  model?: string
  generate?: ClinicalSummaryGenerator['generate']
} = {}): ClinicalSummaryGenerator & { generate: ReturnType<typeof vi.fn> } {
  const generate = vi.fn(
    options.generate ??
      (async (): Promise<ClinicalSummaryGeneration> => ({
        summary: '- وضعیت فعلی: پایدار\n- نکته: مورد خاصی ثبت نشده است',
        provider: 'gemini',
        model: options.model ?? 'gemini-test',
      })),
  )

  return {
    isAvailable: () => options.available ?? true,
    model: options.model ?? 'gemini-test',
    generate,
  }
}

describe('clinical summary prompt', () => {
  it('instructs grounding, professional Persian output and decision-support limits', () => {
    expect(CLINICAL_SUMMARY_SYSTEM_PROMPT).toContain('فقط از اطلاعات موجود')
    expect(CLINICAL_SUMMARY_SYSTEM_PROMPT).toContain('فارسی')
    expect(CLINICAL_SUMMARY_SYSTEM_PROMPT).toContain('تشخیص قطعی')
    expect(CLINICAL_SUMMARY_SYSTEM_PROMPT).toContain('حساسیت‌ها')
    expect(CLINICAL_SUMMARY_SYSTEM_PROMPT).toContain('آزمایش‌های غیرعادی')
  })

  it('embeds the dossier in the user prompt', () => {
    const prompt = buildClinicalSummaryUserPrompt('=== حساسیت‌ها ===\n- پنی‌سیلین | شدت: شدید')
    expect(prompt).toContain('=== حساسیت‌ها ===')
    expect(prompt).toContain('پنی‌سیلین')
  })
})

describe('normalizeClinicalSummaryText', () => {
  it('cleans markdown fences, bold markers, control characters and extra blank lines', () => {
    const raw = '```text\r\n**وضعیت فعلی:** پایدار  \r\n\r\n\r\n- مورد اول\u0000\r\n```'
    expect(normalizeClinicalSummaryText(raw)).toBe('وضعیت فعلی: پایدار\n\n- مورد اول')
  })

  it('caps the stored summary length', () => {
    const normalized = normalizeClinicalSummaryText('ا'.repeat(9000))
    expect(normalized.length).toBe(8000)
  })
})

describe('ClinicalSummaryService', () => {
  it('throws NotFoundError when the patient dossier does not exist', async () => {
    const service = new ClinicalSummaryService(makeLoader(null), makeAi(), new MemoryStore())
    await expect(service.getSummary('missing')).rejects.toBeInstanceOf(NotFoundError)
  })

  it('generates, persists and returns a fresh summary on first request', async () => {
    const ai = makeAi()
    const store = new MemoryStore()
    const service = new ClinicalSummaryService(makeLoader('داده بالینی'), ai, store)

    const result = await service.getSummary('p1')

    expect(ai.generate).toHaveBeenCalledTimes(1)
    expect(ai.generate).toHaveBeenCalledWith(
      CLINICAL_SUMMARY_SYSTEM_PROMPT,
      buildClinicalSummaryUserPrompt('داده بالینی'),
    )
    expect(store.upsertCalls).toHaveLength(1)
    expect(store.upsertCalls[0]!.input).toMatchObject({
      provider: 'gemini',
      model: 'gemini-test',
      language: CLINICAL_SUMMARY_LANGUAGE,
      promptVersion: CLINICAL_SUMMARY_PROMPT_VERSION,
    })
    expect(store.upsertCalls[0]!.input.inputHash).toMatch(/^[0-9a-f]{64}$/)
    expect(result.cached).toBe(false)
    expect(result.stale).toBe(false)
    expect(result.summary).toContain('وضعیت فعلی')
    expect(result.disclaimer).toBe(CLINICAL_SUMMARY_DISCLAIMER)
  })

  it('serves the cached summary while the dossier is unchanged', async () => {
    const ai = makeAi()
    const store = new MemoryStore()
    const service = new ClinicalSummaryService(makeLoader('داده بالینی'), ai, store)

    await service.getSummary('p1')
    const second = await service.getSummary('p1')

    expect(ai.generate).toHaveBeenCalledTimes(1)
    expect(second.cached).toBe(true)
    expect(second.stale).toBe(false)
  })

  it('regenerates when the dossier input changes', async () => {
    const ai = makeAi()
    const store = new MemoryStore()
    const loader = makeLoader('داده اولیه')
    const service = new ClinicalSummaryService(loader, ai, store)

    await service.getSummary('p1')
    loader.load = vi.fn(async () => ({ dossierText: 'داده به‌روزرسانی‌شده' }))
    const second = await service.getSummary('p1')

    expect(ai.generate).toHaveBeenCalledTimes(2)
    expect(store.upsertCalls).toHaveLength(2)
    expect(store.upsertCalls[1]!.input.inputHash).not.toBe(store.upsertCalls[0]!.input.inputHash)
    expect(second.cached).toBe(false)
  })

  it('regenerates on explicit refresh even when the cache is fresh', async () => {
    const ai = makeAi()
    const store = new MemoryStore()
    const service = new ClinicalSummaryService(makeLoader('داده بالینی'), ai, store)

    await service.getSummary('p1')
    const refreshed = await service.getSummary('p1', { refresh: true })

    expect(ai.generate).toHaveBeenCalledTimes(2)
    expect(refreshed.cached).toBe(false)
    expect(refreshed.stale).toBe(false)
  })

  it('deduplicates concurrent generation requests for the same patient and input', async () => {
    let resolveGeneration!: (value: ClinicalSummaryGeneration) => void
    const ai = makeAi({
      generate: vi.fn(
        () =>
          new Promise<ClinicalSummaryGeneration>((resolve) => {
            resolveGeneration = resolve
          }),
      ),
    })
    const store = new MemoryStore()
    const service = new ClinicalSummaryService(makeLoader('داده بالینی'), ai, store)

    const first = service.getSummary('p1')
    const second = service.getSummary('p1')
    await new Promise((resolve) => setTimeout(resolve, 0))
    resolveGeneration({ summary: 'خلاصه همزمان', provider: 'gemini', model: 'gemini-test' })

    const [firstResult, secondResult] = await Promise.all([first, second])
    expect(ai.generate).toHaveBeenCalledTimes(1)
    expect(firstResult.summary).toBe('خلاصه همزمان')
    expect(secondResult).toEqual(firstResult)
  })

  it('returns 503 when AI is unavailable and no cached summary exists', async () => {
    const service = new ClinicalSummaryService(
      makeLoader('داده بالینی'),
      makeAi({ available: false }),
      new MemoryStore(),
    )

    await expect(service.getSummary('p1')).rejects.toMatchObject({ statusCode: 503 })
  })

  it('falls back to the stored summary when AI is unavailable or fails', async () => {
    const store = new MemoryStore()
    const availableAi = makeAi()
    const service = new ClinicalSummaryService(makeLoader('داده اولیه'), availableAi, store)
    const first = await service.getSummary('p1')

    const unavailableService = new ClinicalSummaryService(
      makeLoader('داده جدید'),
      makeAi({ available: false }),
      store,
    )
    const unavailableResult = await unavailableService.getSummary('p1')
    expect(unavailableResult.summary).toBe(first.summary)
    expect(unavailableResult.cached).toBe(true)
    expect(unavailableResult.stale).toBe(true)
    expect(unavailableResult.warning).toBeTruthy()

    const failingService = new ClinicalSummaryService(
      makeLoader('داده جدیدتر'),
      makeAi({
        generate: vi.fn(async () => {
          throw new AppError('Clinical summary AI service timed out', 504)
        }),
      }),
      store,
    )
    const failedResult = await failingService.getSummary('p1')
    expect(failedResult.stale).toBe(true)
    expect(failedResult.summary).toBe(first.summary)
  })

  it('propagates AI failure when no cached summary exists', async () => {
    const service = new ClinicalSummaryService(
      makeLoader('داده بالینی'),
      makeAi({
        generate: vi.fn(async () => {
          throw new AppError('Clinical summary AI service timed out', 504)
        }),
      }),
      new MemoryStore(),
    )

    await expect(service.getSummary('p1')).rejects.toMatchObject({
      statusCode: 504,
      message: 'Clinical summary AI service timed out',
    })
  })

  it('includes the model in the cache fingerprint', async () => {
    const store = new MemoryStore()
    const dossier = makeLoader('داده بالینی')
    const firstService = new ClinicalSummaryService(dossier, makeAi({ model: 'model-a' }), store)
    await firstService.getSummary('p1')

    const secondAi = makeAi({ model: 'model-b' })
    const secondService = new ClinicalSummaryService(dossier, secondAi, store)
    await secondService.getSummary('p1')

    expect(secondAi.generate).toHaveBeenCalledTimes(1)
    expect(store.upsertCalls[1]!.input.inputHash).not.toBe(store.upsertCalls[0]!.input.inputHash)
  })
})

describe('ClinicalSummaryAiService with Medical Document AI', () => {
  const baseConfig: ClinicalSummaryAiConfig = {
    provider: 'medical_document_ai',
    documentAiModel: 'medgemma-test',
    medicalDocumentAiTimeoutMs: 1234,
    geminiModel: 'gemini-test',
    groqModel: 'groq-test',
  }

  function makeMedicalClient(options: {
    available?: boolean
    summary?: string
    model?: string
  } = {}) {
    const analyzeText = vi.fn(async () => ({
      summary: options.summary ?? 'Medical summary',
      model: options.model ?? 'medgemma-test',
    }))
    const client: MedicalDocumentAiSummaryClient = {
      isAvailable: () => options.available ?? true,
      analyzeText,
    }
    return { client, analyzeText }
  }

  it('sends the clinical summary instructions and dossier to the configured text analysis endpoint', async () => {
    const { client, analyzeText } = makeMedicalClient()
    const service = new ClinicalSummaryAiService(client, baseConfig)

    expect(service.isAvailable()).toBe(true)
    expect(service.model).toBe('medgemma-test')

    const result = await service.generate('System instructions', 'Patient dossier')

    expect(analyzeText).toHaveBeenCalledTimes(1)
    expect(analyzeText).toHaveBeenCalledWith({
      text: 'System instructions\n\nPatient dossier',
      fileName: 'patient-clinical-summary.txt',
      mimeType: 'text/plain',
      timeoutMs: 1234,
    })
    expect(result).toEqual({
      summary: 'Medical summary',
      provider: 'medical_document_ai',
      model: 'medgemma-test',
    })
  })

  it('uses the model reported by the service when available', async () => {
    const { client } = makeMedicalClient({ model: 'medgemma-2-e4b' })
    const service = new ClinicalSummaryAiService(client, baseConfig)

    const result = await service.generate('System instructions', 'Patient dossier')

    expect(result.provider).toBe('medical_document_ai')
    expect(result.model).toBe('medgemma-2-e4b')
  })

  it('reports unavailable and throws 503 when the configured service is missing and no fallback keys exist', async () => {
    const analyzeText = vi.fn()
    const service = new ClinicalSummaryAiService(
      { isAvailable: () => false, analyzeText },
      baseConfig,
    )

    expect(service.isAvailable()).toBe(false)
    expect(service.model).toBe('gemini-test')
    await expect(service.generate('System instructions', 'Patient dossier')).rejects.toMatchObject({
      statusCode: 503,
    })
    expect(analyzeText).not.toHaveBeenCalled()
  })
})

describe('ClinicalSummaryAiService hosted providers', () => {
  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const hostedConfig: ClinicalSummaryAiConfig = {
    provider: 'gemini',
    medicalDocumentAiTimeoutMs: 1234,
    geminiModel: 'gemini-3.5-flash-lite',
    groqModel: 'openai/gpt-oss-120b',
  }

  it('uses Gemini without thinkingConfig for lite models and ignores thought parts', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                { text: 'internal reasoning', thought: true },
                { text: 'خلاصه بالینی' },
              ],
            },
          },
        ],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    try {
      const service = new ClinicalSummaryAiService(
        { isAvailable: () => true, analyzeText: vi.fn() },
        { ...hostedConfig, geminiApiKey: 'gemini-key' },
      )

      const result = await service.generate('sys', 'user')

      expect(result).toEqual({
        summary: 'خلاصه بالینی',
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
      })
      const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body))
      expect(body.generationConfig).toEqual({
        temperature: 0.2,
        maxOutputTokens: 4096,
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('disables thinking for full flash models and retries transient Gemini 503s', async () => {
    const fetchMock = vi
      .fn(async (_url: string, _init?: RequestInit) => new Response())
      .mockResolvedValueOnce(
        jsonResponse({ error: { message: 'overloaded', status: 'UNAVAILABLE' } }, 503),
      )
      .mockResolvedValueOnce(
        jsonResponse({ candidates: [{ content: { parts: [{ text: 'خلاصه' }] } }] }),
      )
    vi.stubGlobal('fetch', fetchMock)

    try {
      const service = new ClinicalSummaryAiService(
        { isAvailable: () => false, analyzeText: vi.fn() },
        { ...hostedConfig, geminiModel: 'gemini-3.5-flash', geminiApiKey: 'gemini-key' },
      )

      const result = await service.generate('sys', 'user')

      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(result.summary).toBe('خلاصه')
      const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body))
      expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('falls back to Groq with the configured model when Gemini has no key', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({ choices: [{ message: { content: 'خلاصه گروک' } }] }),
    )
    vi.stubGlobal('fetch', fetchMock)

    try {
      const service = new ClinicalSummaryAiService(
        { isAvailable: () => true, analyzeText: vi.fn() },
        { ...hostedConfig, groqApiKey: 'groq-key' },
      )

      const result = await service.generate('sys', 'user')

      expect(result).toEqual({
        summary: 'خلاصه گروک',
        provider: 'groq',
        model: 'openai/gpt-oss-120b',
      })
      const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body))
      expect(body.model).toBe('openai/gpt-oss-120b')
      expect(body.max_tokens).toBe(4096)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
