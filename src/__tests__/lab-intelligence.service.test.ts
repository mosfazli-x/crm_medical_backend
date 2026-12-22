import { describe, expect, it, vi } from 'vitest'
import type { DB } from '../db/client'
import {
  auditLogs,
  labIntelligenceAnalyses,
  labResults,
  patients,
  pregnancies,
  visitDiagnoses,
} from '../db/schema'
import { AppError, NotFoundError, ValidationError } from '../shared/errors'
import type { LabIntelligenceAiGenerator } from '../modules/lab-intelligence/lab-intelligence.ai'
import {
  evaluateLabIntelligence,
  type LabResultInput,
} from '../modules/lab-intelligence/lab-intelligence.deterministic'
import { buildDeterministicFallbackInterpretation } from '../modules/lab-intelligence/lab-intelligence.merge'
import { LabIntelligenceService } from '../modules/lab-intelligence/lab-intelligence.service'
import type {
  LabAiInterpretation,
  LabIntelligenceContext,
} from '../modules/lab-intelligence/lab-intelligence.types'

const PATIENT_ID = '11111111-1111-4111-8111-111111111111'
const RESULT_ID = '22222222-2222-4222-8222-222222222222'
const MISSING_RESULT_ID = '44444444-4444-4444-8444-444444444444'
const ANALYSIS_ID = '33333333-3333-4333-8333-333333333333'
const NOW = new Date('2026-12-02T10:00:00.000Z')

interface FakeDbHandlers {
  select: (table: unknown) => unknown[]
  insert?: (table: unknown, values: any) => any
  update?: (table: unknown, values: any) => any[]
}

function createFakeDb(handlers: FakeDbHandlers) {
  const insertCalls: Array<{ table: unknown; values: any }> = []
  const updateCalls: Array<{ table: unknown; values: any }> = []

  const db = {
    select: vi.fn(() => {
      let table: unknown
      const builder: any = {}
      builder.from = (next: unknown) => {
        table = next
        return builder
      }
      builder.where = () => builder
      builder.orderBy = () => builder
      builder.limit = () => builder
      builder.offset = () => builder
      builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve()
          .then(() => handlers.select(table))
          .then(resolve, reject)
      return builder
    }),
    insert: vi.fn((table: unknown) => ({
      values: (values: any) => {
        insertCalls.push({ table, values })
        if (table === auditLogs) return Promise.resolve([])
        const resolveRows = () => {
          const row = handlers.insert?.(table, values)
          return row ? [row] : []
        }
        const promise: any = Promise.resolve().then(resolveRows)
        promise.returning = () => Promise.resolve().then(resolveRows)
        return promise
      },
    })),
    update: vi.fn((table: unknown) => ({
      set: (values: any) => {
        updateCalls.push({ table, values })
        return {
          where: () => ({
            returning: () =>
              Promise.resolve().then(() => handlers.update?.(table, values) ?? []),
          }),
        }
      },
    })),
  }

  return { db: db as unknown as DB, insertCalls, updateCalls }
}

function makeRow(overrides: Partial<LabResultInput> = {}): LabResultInput {
  return {
    id: overrides.id ?? RESULT_ID,
    patientId: overrides.patientId ?? PATIENT_ID,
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
    performedDate: '2026-12-01T09:00:00.000Z',
    notes: null,
    reviewStatus: 'pending',
    ...overrides,
  }
}

const pregnancyRow = {
  status: 'active',
  lmp: null,
  edd: null,
  gestationalAgeWeeks: 24,
  gestationalAgeDays: 2,
}

const context: LabIntelligenceContext = {
  pregnancyStatus: 'pregnant',
  pregnancyStatusSource: 'record',
  gestationalAgeWeeks: 24,
  gestationalAgeDays: 2,
  trimester: 2,
  referenceDate: '2026-12-01',
  recentDiagnoses: [],
}

const validAiRaw: LabAiInterpretation = {
  clinicalSummary: 'AI clinical summary',
  panelInterpretations: [
    {
      panelKey: 'cbc',
      interpretation: 'AI CBC interpretation',
      keyFindings: ['AI finding'],
      followUpConsiderations: ['AI follow-up'],
    },
  ],
  crossPanelConsiderations: [],
  patientExplanation: 'AI patient explanation',
  limitations: ['این تفسیر باید توسط پزشک بازبینی شود.'],
  warnings: [],
}

function makeAnalysisRow(values: Record<string, any>, overrides: Record<string, any> = {}) {
  return {
    id: ANALYSIS_ID,
    patientId: values.patientId ?? PATIENT_ID,
    resultIds: values.resultIds ?? [],
    inputFingerprint: values.inputFingerprint ?? 'fingerprint',
    context: values.context,
    deterministic: values.deterministic,
    aiStatus: values.aiStatus ?? 'not_needed',
    aiProvider: values.aiProvider ?? null,
    aiModel: values.aiModel ?? null,
    aiError: values.aiError ?? null,
    promptVersion: values.promptVersion ?? '1.0.0',
    aiInterpretation: values.aiInterpretation ?? null,
    report: values.report,
    doctorNote: values.doctorNote ?? null,
    status: values.status ?? 'pending_review',
    reviewedAt: values.reviewedAt ?? null,
    reviewedById: values.reviewedById ?? null,
    approvedAt: values.approvedAt ?? null,
    approvedById: values.approvedById ?? null,
    dismissalReason: values.dismissalReason ?? null,
    generatedAt: values.generatedAt ?? NOW,
    createdAt: values.createdAt ?? NOW,
    updatedAt: values.updatedAt ?? NOW,
    ...overrides,
  }
}

function makeHandlers(
  options: {
    labRows?: LabResultInput[]
    analyses?: any[]
    pregnanciesRows?: any[]
    patientMissing?: boolean
    insertRow?: (values: any) => any
    updateRow?: (values: any) => any[]
  } = {},
): FakeDbHandlers {
  return {
    select: (table) => {
      if (table === patients) {
        return options.patientMissing ? [] : [{ id: PATIENT_ID, isDeleted: false }]
      }
      if (table === pregnancies) return options.pregnanciesRows ?? []
      if (table === visitDiagnoses) return []
      if (table === labResults) return options.labRows ?? []
      if (table === labIntelligenceAnalyses) return options.analyses ?? []
      return []
    },
    insert: (table, values) => {
      if (table === labIntelligenceAnalyses) {
        return options.insertRow ? options.insertRow(values) : makeAnalysisRow(values)
      }
      return null
    },
    update: (table, values) => {
      if (table === labIntelligenceAnalyses) {
        return options.updateRow ? options.updateRow(values) : []
      }
      return []
    },
  }
}

function createAi(overrides: Partial<LabIntelligenceAiGenerator> = {}) {
  const generate = vi.fn(async () => ({
    raw: validAiRaw,
    provider: 'gemini' as const,
    model: 'test-model',
  }))
  const ai: LabIntelligenceAiGenerator = {
    isEnabled: vi.fn(() => true),
    isAvailable: vi.fn(() => true),
    model: 'test-model',
    generate,
    ...overrides,
  }
  return { ai, generate }
}

function createService(db: DB, ai = createAi().ai, aiEnabled = true) {
  return new LabIntelligenceService(db, {
    ai,
    aiEnabled,
    now: () => NOW,
  })
}

describe('LabIntelligenceService analysis', () => {
  it('runs deterministic evaluation, AI interpretation, persistence and audit', async () => {
    const handlers = makeHandlers({
      labRows: [makeRow()],
      pregnanciesRows: [pregnancyRow],
    })
    const { db, insertCalls } = createFakeDb(handlers)
    const { ai, generate } = createAi()
    const service = createService(db, ai)

    const result = await service.analyze({ patientId: PATIENT_ID }, 'user-1')

    expect(result.id).toBe(ANALYSIS_ID)
    expect(result.patientId).toBe(PATIENT_ID)
    expect(result.resultIds).toEqual([RESULT_ID])
    expect(result.context).toMatchObject({
      pregnancyStatus: 'pregnant',
      pregnancyStatusSource: 'record',
      gestationalAgeWeeks: 24,
      gestationalAgeDays: 2,
      trimester: 2,
    })
    expect(result.status).toBe('pending_review')
    expect(result.ai).toMatchObject({
      status: 'ok',
      provider: 'gemini',
      model: 'test-model',
    })
    expect(result.report.clinicalSummary).toBe(validAiRaw.clinicalSummary)
    expect(result.aiInterpretation?.clinicalSummary).toBe(validAiRaw.clinicalSummary)
    expect(result.deterministic.summary.totalResults).toBe(1)
    expect(generate).toHaveBeenCalledTimes(1)
    expect(insertCalls.some((call) => call.table === labIntelligenceAnalyses)).toBe(true)
    expect(insertCalls.some((call) => call.table === auditLogs)).toBe(true)
  })

  it('reuses an existing analysis with the same fingerprint unless forced', async () => {
    let stored: any
    const first = createFakeDb(
      makeHandlers({
        labRows: [makeRow()],
        pregnanciesRows: [pregnancyRow],
        insertRow: (values) => {
          stored = makeAnalysisRow(values)
          return stored
        },
      }),
    )
    const firstAi = createAi()
    const firstService = createService(first.db, firstAi.ai)
    const firstResult = await firstService.analyze({ patientId: PATIENT_ID }, 'user-1')

    const cachedDb = createFakeDb(
      makeHandlers({
        labRows: [makeRow()],
        pregnanciesRows: [pregnancyRow],
        analyses: [stored],
      }),
    )
    const cachedAi = createAi()
    const cachedService = createService(cachedDb.db, cachedAi.ai)
    const cached = await cachedService.analyze({ patientId: PATIENT_ID }, 'user-2')

    expect(cached.id).toBe(firstResult.id)
    expect(cachedAi.generate).not.toHaveBeenCalled()
    expect(cachedDb.insertCalls.some((call) => call.table === labIntelligenceAnalyses)).toBe(false)

    const refreshedDb = createFakeDb(
      makeHandlers({
        labRows: [makeRow()],
        pregnanciesRows: [pregnancyRow],
        analyses: [stored],
        insertRow: (values) => makeAnalysisRow(values, { id: 'analysis-2' }),
      }),
    )
    const refreshedAi = createAi()
    const refreshedService = createService(refreshedDb.db, refreshedAi.ai)
    const refreshed = await refreshedService.analyze(
      { patientId: PATIENT_ID, forceRefresh: true },
      'user-3',
    )

    expect(refreshed.id).toBe('analysis-2')
    expect(refreshedAi.generate).toHaveBeenCalledTimes(1)
  })

  it('falls back to deterministic interpretation when AI fails', async () => {
    const generate = vi.fn(async () => {
      throw new AppError('provider down', 502)
    })
    const { ai } = createAi({ generate })
    const { db } = createFakeDb(makeHandlers({ labRows: [makeRow()] }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const service = createService(db, ai)

    try {
      const result = await service.analyze({ patientId: PATIENT_ID })

      expect(result.ai.status).toBe('failed')
      expect(result.ai.error).toBe('provider down')
      expect(result.aiInterpretation).toBeNull()
      expect(result.report.clinicalSummary).toContain('هموگلوبین')
      expect(result.report.limitations.some((item) => item.includes('پزشک'))).toBe(true)
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('uses deterministic interpretation when AI is disabled', async () => {
    const { ai, generate } = createAi()
    const { db } = createFakeDb(makeHandlers({ labRows: [makeRow()] }))
    const service = createService(db, ai, false)

    const result = await service.analyze({ patientId: PATIENT_ID })

    expect(result.ai.status).toBe('disabled')
    expect(result.aiInterpretation).toBeNull()
    expect(result.report.clinicalSummary).toContain('هموگلوبین')
    expect(result.report.limitations.some((item) => item.includes('پزشک'))).toBe(true)
    expect(generate).not.toHaveBeenCalled()
  })

  it('rejects missing patients, missing results and invalid selected results', async () => {
    const missingPatient = createService(
      createFakeDb(makeHandlers({ patientMissing: true })).db,
      createAi().ai,
    )
    await expect(missingPatient.analyze({ patientId: PATIENT_ID })).rejects.toBeInstanceOf(
      NotFoundError,
    )

    const noResults = createService(createFakeDb(makeHandlers()).db, createAi().ai)
    await expect(noResults.analyze({ patientId: PATIENT_ID })).rejects.toBeInstanceOf(
      ValidationError,
    )

    const invalidSelection = createService(
      createFakeDb(makeHandlers({ labRows: [makeRow()] })).db,
      createAi().ai,
    )
    await expect(
      invalidSelection.analyze({ patientId: PATIENT_ID, resultIds: [MISSING_RESULT_ID] }),
    ).rejects.toBeInstanceOf(ValidationError)
  })
})

describe('LabIntelligenceService review', () => {
  const deterministic = evaluateLabIntelligence([makeRow()], null, context, NOW)
  const fallbackReport = buildDeterministicFallbackInterpretation(deterministic)

  function storedRow(overrides: Record<string, any> = {}) {
    return makeAnalysisRow(
      {
        patientId: PATIENT_ID,
        resultIds: [RESULT_ID],
        inputFingerprint: 'fingerprint',
        context: deterministic.context,
        deterministic,
        aiStatus: 'disabled',
        promptVersion: '1.0.0',
        aiInterpretation: null,
        report: fallbackReport,
        status: 'pending_review',
      },
      overrides,
    )
  }

  it('stores edited report, clinician note and review metadata', async () => {
    const row = storedRow()
    let updated: any
    const { db } = createFakeDb(
      makeHandlers({
        analyses: [row],
        updateRow: (values) => {
          updated = { ...row, ...values }
          return [updated]
        },
      }),
    )
    const service = createService(db, createAi().ai)

    const result = await service.review(
      ANALYSIS_ID,
      {
        status: 'edited',
        report: {
          ...fallbackReport,
          clinicalSummary: '  خلاصه ویرایش‌شده  ',
          patientExplanation: 'توضیح ویرایش‌شده',
        },
        doctorNote: '  یادداشت پزشک  ',
      },
      'doctor-1',
    )

    expect(result.status).toBe('edited')
    expect(result.report.clinicalSummary).toBe('خلاصه ویرایش‌شده')
    expect(result.report.patientExplanation).toBe('توضیح ویرایش‌شده')
    expect(result.doctorNote).toBe('یادداشت پزشک')
    expect(result.reviewedById).toBe('doctor-1')
    expect(result.reviewedAt).toBe(NOW.toISOString())
    expect(updated.status).toBe('edited')
  })

  it('approves an analysis and records approval metadata', async () => {
    const row = storedRow()
    const { db } = createFakeDb(
      makeHandlers({
        analyses: [row],
        updateRow: (values) => [{ ...row, ...values }],
      }),
    )
    const service = createService(db, createAi().ai)

    const result = await service.review(
      ANALYSIS_ID,
      { status: 'approved', doctorNote: '' },
      'doctor-1',
    )

    expect(result.status).toBe('approved')
    expect(result.approvedById).toBe('doctor-1')
    expect(result.approvedAt).toBe(NOW.toISOString())
    expect(result.doctorNote).toBeNull()
  })

  it('prevents editing or dismissing an already approved analysis', async () => {
    const row = storedRow({
      status: 'approved',
      approvedById: 'doctor-0',
      approvedAt: NOW,
    })
    const { db, updateCalls } = createFakeDb(
      makeHandlers({
        analyses: [row],
        updateRow: (values) => [{ ...row, ...values }],
      }),
    )
    const service = createService(db, createAi().ai)

    await expect(
      service.review(
        ANALYSIS_ID,
        { status: 'dismissed', dismissalReason: 'Changed mind' },
        'doctor-1',
      ),
    ).rejects.toMatchObject({ statusCode: 400 })
    expect(updateCalls).toHaveLength(0)
  })

  it('records dismissal reason and clears approval fields', async () => {
    const row = storedRow()
    const { db } = createFakeDb(
      makeHandlers({
        analyses: [row],
        updateRow: (values) => [{ ...row, ...values }],
      }),
    )
    const service = createService(db, createAi().ai)

    const result = await service.review(
      ANALYSIS_ID,
      { status: 'dismissed', dismissalReason: '  Duplicate analysis  ' },
      'doctor-1',
    )

    expect(result.status).toBe('dismissed')
    expect(result.dismissalReason).toBe('Duplicate analysis')
    expect(result.approvedAt).toBeNull()
    expect(result.approvedById).toBeNull()
  })
})
