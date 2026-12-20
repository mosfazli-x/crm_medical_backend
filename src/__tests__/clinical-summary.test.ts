import { describe, expect, it, vi } from 'vitest'
import { AppError, NotFoundError } from '../shared/errors'
import {
  normalizeClinicalSummaryText,
  type ClinicalSummaryGeneration,
  type ClinicalSummaryGenerator,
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
