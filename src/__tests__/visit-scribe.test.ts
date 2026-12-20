import { describe, expect, it, vi } from 'vitest'
import { AppError } from '../shared/errors'
import {
  ApproveScribeSessionSchema,
  CreateScribeSessionSchema,
  ScribeAudioFieldsSchema,
  ScribeDraftSchema,
  ScribeVitalsSchema,
  normalizeDateOnlyInput,
  normalizeNumberInput,
  parseAiScribeDraft,
  parseJsonObjectFromText,
  prepareRawAiDraft,
  toLatinDigits,
  type ApproveScribeOptions,
  type ScribeDraft,
} from '../modules/visit-scribe/visit-scribe.schema'
import {
  detectLanguageMismatch,
  finalizeScribeDraft,
  hasVitalMeasurements,
  normalizeDraftVitals,
  planVisitApproval,
  resolveDraftIcdCodes,
  type ExistingVisitClinicalState,
  type IcdLookup,
} from '../modules/visit-scribe/visit-scribe.draft'
import {
  EXTENSION_BY_AUDIO_MIME,
  detectAudioFormat,
  resolveStoredAudioPath,
} from '../modules/visit-scribe/visit-scribe.audio'
import {
  OpenAiCompatibleScribeSttProvider,
  type ScribeSttConfig,
  type ScribeSttInput,
} from '../modules/visit-scribe/visit-scribe.stt'
import {
  VisitScribeAiService,
  type ScribeExtractionAiConfig,
} from '../modules/visit-scribe/visit-scribe.ai'
import {
  classifyScribeFailure,
  sanitizeScribeSession,
  type ScribeSessionRow,
} from '../modules/visit-scribe/visit-scribe.service'

/* ─────────────────────────────── Helpers ─────────────────────────────── */

function makeDraft(input: Record<string, unknown> = {}): ScribeDraft {
  return ScribeDraftSchema.parse({ soap: {}, ...input })
}

function icdLookup(): IcdLookup {
  return new Map([
    [
      'O80',
      {
        code: 'O80',
        title: 'Encounter for full-term uncomplicated delivery',
        titleFa: 'ملاقات برای زایمان واژینال بدون عارضه',
      },
    ],
    [
      'N83',
      {
        code: 'N83',
        title: 'Noninflammatory disorders of ovary, fallopian tube and broad ligament',
        titleFa: 'اختلالات غیرالتهابی تخمدان و لوله رحمی',
      },
    ],
  ])
}

function emptyExisting(overrides: Partial<ExistingVisitClinicalState> = {}): ExistingVisitClinicalState {
  return {
    chiefComplaint: null,
    historyOfPresentIllness: null,
    symptoms: null,
    examination: null,
    findings: null,
    assessment: null,
    plan: null,
    nextVisitDate: null,
    ...overrides,
  }
}

function options(overrides: Partial<ApproveScribeOptions> = {}): ApproveScribeOptions {
  return {
    applySoap: true,
    applyVitals: true,
    applyDiagnoses: true,
    applyFollowUpDate: true,
    overwriteExistingFields: false,
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/* ─────────────────────── Schema & normalization ─────────────────────── */

describe('visit scribe normalization helpers', () => {
  it('converts Persian and Arabic-Indic digits to latin', () => {
    expect(toLatinDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789')
    expect(toLatinDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789')
    expect(toLatinDigits('۳۷۵')).toBe('375')
    expect(toLatinDigits('no digits')).toBe('no digits')
  })

  it('normalizes localized numeric input', () => {
    expect(normalizeNumberInput('۳۷٫۵')).toBe(37.5)
    expect(normalizeNumberInput('١٢٠')).toBe(120)
    expect(normalizeNumberInput('1,200')).toBe(1200)
    expect(normalizeNumberInput('  ')).toBeNull()
    expect(normalizeNumberInput(null)).toBeNull()
    expect(normalizeNumberInput(42)).toBe(42)
    expect(normalizeNumberInput('abc')).toBe('abc')
  })

  it('normalizes only real calendar dates', () => {
    expect(normalizeDateOnlyInput('۲۰۲۶-۰۳-۰۵')).toBe('2026-03-05')
    expect(normalizeDateOnlyInput(' 2026-03-05 ')).toBe('2026-03-05')
    expect(normalizeDateOnlyInput('2026-02-30')).toBeNull()
    expect(normalizeDateOnlyInput('2026-3-5')).toBeNull()
    expect(normalizeDateOnlyInput('2026-03-05T10:00:00Z')).toBeNull()
    expect(normalizeDateOnlyInput(null)).toBeNull()
    expect(normalizeDateOnlyInput(20260305)).toBeNull()
  })

  it('requires explicit consent and validates the language code', () => {
    expect(CreateScribeSessionSchema.safeParse({}).success).toBe(false)
    expect(CreateScribeSessionSchema.safeParse({ consentConfirmed: false }).success).toBe(false)
    expect(CreateScribeSessionSchema.safeParse({ consentConfirmed: 'true' }).success).toBe(false)
    expect(CreateScribeSessionSchema.safeParse({ consentConfirmed: true }).success).toBe(true)
    expect(CreateScribeSessionSchema.parse({ consentConfirmed: true, language: 'fa' }).language).toBe('fa')
    expect(CreateScribeSessionSchema.parse({ consentConfirmed: true, language: 'fa-IR' }).language).toBe('fa-IR')
    expect(CreateScribeSessionSchema.parse({ consentConfirmed: true, language: 'auto' }).language).toBe('auto')
    expect(CreateScribeSessionSchema.safeParse({ consentConfirmed: true, language: 'persian' }).success).toBe(false)
  })

  it('applies approval defaults and parses optional audio duration', () => {
    expect(ApproveScribeSessionSchema.parse({})).toEqual({
      applySoap: true,
      applyVitals: true,
      applyDiagnoses: true,
      applyFollowUpDate: true,
      overwriteExistingFields: false,
    })
    expect(ScribeAudioFieldsSchema.parse({ durationMs: '' })).toEqual({})
    expect(ScribeAudioFieldsSchema.parse({ durationMs: '1200' })).toEqual({ durationMs: 1200 })
    expect(ScribeAudioFieldsSchema.safeParse({ durationMs: 0 }).success).toBe(false)
  })
})

describe('AI draft payload preparation', () => {
  it('repairs shapes and strips empty/invalid entries', () => {
    const prepared = prepareRawAiDraft({
      soap: {
        chiefComplaint: '  درد شکم  ',
        assessment: { text: 'سالم', confidence: 'high', source: 'stated', extra: 1 },
        plan: '   ',
        bogus: { text: 'x' },
      },
      vitals: null,
      diagnoses: [{ description: 'کیست تخمدان' }, { description: '   ' }, 'bad', null],
      followUp: [],
      warnings: ['هشدار', '', 7],
      unknownKey: true,
    })

    expect(prepared).toEqual({
      soap: {
        chiefComplaint: { text: '  درد شکم  ' },
        assessment: { text: 'سالم', confidence: 'high', source: 'stated' },
        plan: { text: '   ' },
      },
      vitals: null,
      diagnoses: [{ description: 'کیست تخمدان' }],
      followUp: null,
      warnings: ['هشدار'],
    })
  })

  it('tolerates non-object AI output', () => {
    expect(prepareRawAiDraft('nonsense')).toEqual({
      soap: {},
      vitals: null,
      diagnoses: [],
      followUp: null,
      warnings: [],
    })
  })

  it('parses a valid draft with localized numbers and uppercases ICD codes', () => {
    const draft = parseAiScribeDraft({
      soap: {
        chiefComplaint: 'درد شکم',
        assessment: { text: 'سالم', confidence: 'high', source: 'stated' },
      },
      vitals: {
        bloodPressureSystolic: '۱۲۰',
        bloodPressureDiastolic: '۸۰',
        temperatureCelsius: '۳۷٫۵',
        heartRate: '',
      },
      diagnoses: [
        { description: '  ovarian cyst  ', icdCode: 'n83', clinicalStatus: 'confirmed' },
        { description: '   ' },
      ],
      followUp: { nextVisitDate: '۲۰۲۶-۰۳-۰۵' },
      warnings: ['note', 42, ''],
    })

    expect(draft.soap.chiefComplaint).toEqual({ text: 'درد شکم', confidence: 'low', source: 'stated' })
    expect(draft.soap.assessment).toEqual({ text: 'سالم', confidence: 'high', source: 'stated' })
    expect(draft.soap.plan.text).toBe('')
    expect(draft.vitals).toMatchObject({
      bloodPressureSystolic: 120,
      bloodPressureDiastolic: 80,
      temperatureCelsius: 37.5,
      heartRate: null,
      weightKg: null,
    })
    expect(draft.diagnoses).toHaveLength(1)
    expect(draft.diagnoses[0]).toMatchObject({
      description: 'ovarian cyst',
      icdCode: 'N83',
      clinicalStatus: 'confirmed',
    })
    expect(draft.followUp).toMatchObject({ nextVisitDate: '2026-03-05', instructions: null })
    expect(draft.warnings).toEqual(['note'])
  })

  it('rejects drafts with out-of-range vitals or invalid enums', () => {
    expect(() => parseAiScribeDraft({ soap: {}, vitals: { oxygenSaturation: '۱۵۰' } })).toThrow(AppError)
    expect(() =>
      parseAiScribeDraft({ soap: { chiefComplaint: { text: 'x', confidence: 'certain' } } }),
    ).toThrow(AppError)
    try {
      parseAiScribeDraft({ soap: { symptoms: 12 } })
    } catch (error) {
      expect((error as AppError).statusCode).toBe(502)
    }
  })

  it('extracts a JSON object from fenced or prose-wrapped LLM text', () => {
    const fenced = parseJsonObjectFromText(
      'Here you go:\n```json\n{"soap": {"plan": {"text": "x"}}}\n```\nDone',
    )
    expect(fenced).toEqual({ soap: { plan: { text: 'x' } } })

    expect(parseJsonObjectFromText('prefix {"a": 1} suffix')).toEqual({ a: 1 })
    expect(() => parseJsonObjectFromText('no json here')).toThrow(/invalid response/)
    expect(() => parseJsonObjectFromText('{broken json}')).toThrow(/invalid JSON/)
  })
})

/* ──────────────────────────── Draft helpers ──────────────────────────── */

describe('ICD resolution', () => {
  it('fills catalogue titles for known codes and removes unknown codes with a warning', () => {
    const draft = makeDraft({
      diagnoses: [
        { description: 'ovarian cyst', icdCode: 'n83', clinicalStatus: 'suspected' },
        { description: 'unknown dx', icdCode: 'Z99.9', clinicalStatus: 'suspected' },
        { description: 'no code dx', clinicalStatus: 'differential' },
      ],
    })

    const { draft: resolved, unknownCodes } = resolveDraftIcdCodes(draft, icdLookup())

    expect(unknownCodes).toEqual(['Z99.9'])
    expect(resolved.diagnoses[0]).toMatchObject({
      icdCode: 'N83',
      icdTitle: icdLookup().get('N83')?.title,
      icdTitleFa: icdLookup().get('N83')?.titleFa,
      description: 'ovarian cyst',
    })
    expect(resolved.diagnoses[1]).toMatchObject({ icdCode: null, icdTitle: null, icdTitleFa: null })
    expect(resolved.diagnoses[2]).toMatchObject({ icdCode: null, icdTitle: null, icdTitleFa: null })
    expect(resolved.warnings).toHaveLength(1)
    expect(resolved.warnings[0]).toContain('Z99.9')
  })

  it('keeps catalogue codes untouched and does not duplicate warnings', () => {
    const draft = makeDraft({
      diagnoses: [
        { description: 'a', icdCode: 'O80', icdTitle: 'stale', icdTitleFa: null },
        { description: 'b', icdCode: 'Z99.9' },
        { description: 'c', icdCode: 'Z99.9' },
      ],
    })

    const { draft: resolved, unknownCodes } = resolveDraftIcdCodes(draft, icdLookup())

    expect(resolved.diagnoses[0].icdTitle).toBe(icdLookup().get('O80')?.title)
    expect(unknownCodes).toEqual(['Z99.9', 'Z99.9'])
    expect(resolved.warnings).toHaveLength(1)
  })
})

describe('vitals normalization', () => {
  it('drops an incomplete blood pressure and collapses empty vitals to null', () => {
    const result = normalizeDraftVitals(makeDraft({ vitals: { bloodPressureSystolic: 120 } }))
    expect(result.vitals).toBeNull()
    expect(result.warnings).toHaveLength(1)
  })

  it('drops a blood pressure whose systolic is not above diastolic', () => {
    const result = normalizeDraftVitals(
      makeDraft({
        vitals: { bloodPressureSystolic: 80, bloodPressureDiastolic: 120, heartRate: 72 },
      }),
    )
    expect(result.vitals).toMatchObject({
      bloodPressureSystolic: null,
      bloodPressureDiastolic: null,
      heartRate: 72,
    })
    expect(result.warnings).toHaveLength(1)
  })

  it('keeps valid measurements and collapses notes-only blocks', () => {
    const valid = normalizeDraftVitals(makeDraft({ vitals: { heartRate: 72, notes: 'x' } }))
    expect(valid.vitals).toMatchObject({ heartRate: 72, notes: 'x' })
    expect(valid.warnings).toHaveLength(0)

    const notesOnly = normalizeDraftVitals(makeDraft({ vitals: { notes: 'فقط یادداشت' } }))
    expect(notesOnly.vitals).toBeNull()
    expect(notesOnly.warnings).toHaveLength(0)

    const noVitals = makeDraft()
    expect(normalizeDraftVitals(noVitals)).toBe(noVitals)
  })

  it('detects whether a vitals block has any measurement', () => {
    expect(hasVitalMeasurements(null)).toBe(false)
    expect(hasVitalMeasurements(ScribeVitalsSchema.parse({}))).toBe(false)
    expect(hasVitalMeasurements(ScribeVitalsSchema.parse({ notes: 'x' }))).toBe(false)
    expect(hasVitalMeasurements(ScribeVitalsSchema.parse({ heartRate: 72 }))).toBe(true)
  })
})

describe('language mismatch detection', () => {
  it('accepts matching names and codes', () => {
    expect(detectLanguageMismatch('fa', 'persian')).toBeNull()
    expect(detectLanguageMismatch('fa', 'fa')).toBeNull()
    expect(detectLanguageMismatch('fa', 'fa-IR')).toBeNull()
    expect(detectLanguageMismatch('en', 'english')).toBeNull()
    expect(detectLanguageMismatch('en', 'en')).toBeNull()
    expect(detectLanguageMismatch('auto', 'english')).toBeNull()
    expect(detectLanguageMismatch('fa', '')).toBeNull()
    expect(detectLanguageMismatch('fa', null)).toBeNull()
  })

  it('returns a warning when the detected language differs', () => {
    const warning = detectLanguageMismatch('fa', 'english')
    expect(warning).not.toBeNull()
    expect(warning).toContain('english')

    const reverse = detectLanguageMismatch('en', 'persian')
    expect(reverse).not.toBeNull()
    expect(reverse).toContain('persian')
  })
})

describe('finalizeScribeDraft', () => {
  it('combines vitals normalization, ICD resolution and mismatch warning', () => {
    const draft = makeDraft({
      vitals: { bloodPressureSystolic: 120, heartRate: 80 },
      diagnoses: [
        { description: 'ovarian cyst', icdCode: 'n83' },
        { description: 'unknown', icdCode: 'X00' },
      ],
      warnings: ['existing warning'],
    })

    const finalized = finalizeScribeDraft(draft, {
      icdLookup: icdLookup(),
      requestedLanguage: 'fa',
      detectedLanguage: 'english',
    })

    expect(finalized.warnings[0]).toContain('english')
    expect(finalized.warnings).toContain('existing warning')
    expect(finalized.warnings.some((warning) => warning.includes('X00'))).toBe(true)
    expect(finalized.vitals).toMatchObject({
      bloodPressureSystolic: null,
      bloodPressureDiastolic: null,
      heartRate: 80,
    })
    expect(finalized.diagnoses[0].icdCode).toBe('N83')
    expect(finalized.diagnoses[1].icdCode).toBeNull()
  })
})

/* ─────────────────────────── Approval planning ─────────────────────────── */

describe('planVisitApproval', () => {
  it('writes SOAP, vitals, diagnoses and follow-up into an empty visit', () => {
    const draft = makeDraft({
      soap: {
        chiefComplaint: { text: '  درد لگن  ' },
        historyOfPresentIllness: { text: 'شرح حال' },
        assessment: { text: '' },
      },
      vitals: {
        bloodPressureSystolic: 120,
        bloodPressureDiastolic: 80,
        temperatureCelsius: 37.26,
        weightKg: 70,
        heightCm: 170,
        notes: '   ',
      },
      diagnoses: [
        { description: 'Ovarian cyst', icdCode: 'n83', clinicalStatus: 'suspected' },
        { description: 'ovarian cyst', icdCode: 'N83', clinicalStatus: 'confirmed' },
        { description: 'Diabetes', clinicalStatus: 'historical' },
      ],
      followUp: { nextVisitDate: '2026-03-05' },
    })

    const plan = planVisitApproval(draft, emptyExisting(), options())

    expect(plan.visitUpdates).toEqual({
      chiefComplaint: 'درد لگن',
      historyOfPresentIllness: 'شرح حال',
      nextVisitDate: new Date(2026, 2, 5),
    })
    expect(plan.skippedFields).toEqual([])
    expect(plan.resetReminder).toBe(true)
    expect(plan.vitalsCreate).toEqual({
      bloodPressureSystolic: 120,
      bloodPressureDiastolic: 80,
      heartRate: null,
      respiratoryRate: null,
      temperatureCelsius: 37.3,
      oxygenSaturation: null,
      weightKg: 70,
      heightCm: 170,
      bmi: 24.22,
      painScore: null,
      notes: null,
    })
    expect(plan.diagnosisCreates).toEqual([
      {
        icdCode: 'N83',
        description: 'Ovarian cyst',
        diagnosisType: 'preliminary',
        certainty: 'provisional',
        notes: null,
      },
      {
        icdCode: null,
        description: 'Diabetes',
        diagnosisType: 'secondary',
        certainty: 'confirmed',
        notes: 'سابقه بیماری قبلی',
      },
    ])
  })

  it('never overwrites existing visit fields unless explicitly allowed', () => {
    const draft = makeDraft({
      soap: {
        chiefComplaint: { text: 'جدید' },
        assessment: { text: 'ارزیابی قبلی' },
        plan: { text: '  ' },
      },
      followUp: { nextVisitDate: '2026-04-01' },
    })
    const existing = emptyExisting({
      chiefComplaint: 'قدیمی',
      assessment: 'ارزیابی قبلی',
      nextVisitDate: '2026-03-05',
    })

    const safe = planVisitApproval(draft, existing, options())
    expect(safe.visitUpdates).toEqual({})
    expect(safe.skippedFields).toEqual(['chiefComplaint', 'nextVisitDate'])
    expect(safe.resetReminder).toBe(false)

    const overwrite = planVisitApproval(draft, existing, options({ overwriteExistingFields: true }))
    expect(overwrite.visitUpdates).toEqual({
      chiefComplaint: 'جدید',
      nextVisitDate: new Date(2026, 3, 1),
    })
    expect(overwrite.skippedFields).toEqual([])
    expect(overwrite.resetReminder).toBe(true)
  })

  it('treats an identical existing date as already scheduled', () => {
    const draft = makeDraft({ followUp: { nextVisitDate: '2026-03-05' } })
    const existing = emptyExisting({ nextVisitDate: new Date(2026, 2, 5) })

    const plan = planVisitApproval(draft, existing, options())

    expect(plan.visitUpdates).toEqual({})
    expect(plan.skippedFields).toEqual([])
    expect(plan.resetReminder).toBe(false)
  })

  it('does not schedule a follow-up when the date was not extracted', () => {
    const plan = planVisitApproval(makeDraft(), emptyExisting(), options())
    expect(plan.visitUpdates).toEqual({})
    expect(plan.resetReminder).toBe(false)
  })

  it('applies nothing when every section is disabled', () => {
    const draft = makeDraft({
      soap: { chiefComplaint: { text: 'x' } },
      vitals: { heartRate: 72 },
      diagnoses: [{ description: 'dx', clinicalStatus: 'confirmed' }],
      followUp: { nextVisitDate: '2026-03-05' },
    })

    const plan = planVisitApproval(
      draft,
      emptyExisting(),
      options({
        applySoap: false,
        applyVitals: false,
        applyDiagnoses: false,
        applyFollowUpDate: false,
      }),
    )

    expect(plan).toEqual({
      visitUpdates: {},
      skippedFields: [],
      resetReminder: false,
      vitalsCreate: null,
      diagnosisCreates: [],
    })
  })

  it('skips vitals without measurements and normalizes blood pressure before writing', () => {
    const none = planVisitApproval(
      makeDraft({ vitals: { notes: 'فقط یادداشت' } }),
      emptyExisting(),
      options(),
    )
    expect(none.vitalsCreate).toBeNull()

    const partialBp = planVisitApproval(
      makeDraft({ vitals: { bloodPressureSystolic: 120, heartRate: 80 } }),
      emptyExisting(),
      options(),
    )
    expect(partialBp.vitalsCreate).toMatchObject({
      bloodPressureSystolic: null,
      bloodPressureDiastolic: null,
      heartRate: 80,
      notes: null,
    })

    const disabled = planVisitApproval(
      makeDraft({ vitals: { heartRate: 80 } }),
      emptyExisting(),
      options({ applyVitals: false }),
    )
    expect(disabled.vitalsCreate).toBeNull()
  })

  it('maps every diagnosis status to a distinct clinical type and certainty', () => {
    const draft = makeDraft({
      diagnoses: [
        { description: 'dx confirmed', clinicalStatus: 'confirmed' },
        { description: 'dx suspected', clinicalStatus: 'suspected' },
        { description: 'dx differential', clinicalStatus: 'differential' },
        { description: 'dx historical', clinicalStatus: 'historical', notes: '  سابقه دیابت  ' },
        { description: 'dx historical bare', clinicalStatus: 'historical' },
      ],
    })

    const { diagnosisCreates } = planVisitApproval(draft, emptyExisting(), options())

    expect(diagnosisCreates).toEqual([
      { icdCode: null, description: 'dx confirmed', diagnosisType: 'final', certainty: 'confirmed', notes: null },
      { icdCode: null, description: 'dx suspected', diagnosisType: 'preliminary', certainty: 'provisional', notes: null },
      { icdCode: null, description: 'dx differential', diagnosisType: 'secondary', certainty: 'provisional', notes: null },
      {
        icdCode: null,
        description: 'dx historical',
        diagnosisType: 'secondary',
        certainty: 'confirmed',
        notes: 'سابقه: سابقه دیابت',
      },
      {
        icdCode: null,
        description: 'dx historical bare',
        diagnosisType: 'secondary',
        certainty: 'confirmed',
        notes: 'سابقه بیماری قبلی',
      },
    ])

    const disabled = planVisitApproval(
      draft,
      emptyExisting(),
      options({ applyDiagnoses: false }),
    )
    expect(disabled.diagnosisCreates).toEqual([])
  })

  it('keeps distinct diagnoses that only differ by code or description', () => {
    const draft = makeDraft({
      diagnoses: [
        { description: 'Ovarian cyst', icdCode: 'N83' },
        { description: 'ovarian cyst' },
      ],
    })

    const { diagnosisCreates } = planVisitApproval(draft, emptyExisting(), options())
    expect(diagnosisCreates).toHaveLength(2)
    expect(diagnosisCreates[0].icdCode).toBe('N83')
    expect(diagnosisCreates[1].icdCode).toBeNull()
  })
})

/* ───────────────────────────── Audio format ───────────────────────────── */

describe('audio format detection', () => {
  it('recognizes supported container signatures', () => {
    expect(detectAudioFormat(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02]))).toEqual({
      mimeType: 'audio/webm',
      extension: 'webm',
    })
    expect(detectAudioFormat(Buffer.from('OggS\x00\x02\x00\x00', 'latin1'))).toEqual({
      mimeType: 'audio/ogg',
      extension: 'ogg',
    })
    expect(detectAudioFormat(Buffer.from('fLaC\x00\x00\x00\x22', 'latin1'))).toEqual({
      mimeType: 'audio/flac',
      extension: 'flac',
    })
    expect(
      detectAudioFormat(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')])),
    ).toEqual({ mimeType: 'audio/wav', extension: 'wav' })
    expect(detectAudioFormat(Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]))).toEqual({
      mimeType: 'audio/mpeg',
      extension: 'mp3',
    })
    expect(
      detectAudioFormat(Buffer.concat([Buffer.alloc(4), Buffer.from('ftypM4A '), Buffer.alloc(4)])),
    ).toEqual({ mimeType: 'audio/mp4', extension: 'm4a' })
    expect(detectAudioFormat(Buffer.from([0xff, 0xf1, 0x50, 0x80]))).toEqual({
      mimeType: 'audio/aac',
      extension: 'aac',
    })
    expect(detectAudioFormat(Buffer.from([0xff, 0xfb, 0x90, 0x00]))).toEqual({
      mimeType: 'audio/mpeg',
      extension: 'mp3',
    })
  })

  it('rejects unknown or truncated payloads', () => {
    expect(detectAudioFormat(Buffer.from('this is not audio'))).toBeNull()
    expect(detectAudioFormat(Buffer.from([0x1a, 0x45]))).toBeNull()
    expect(detectAudioFormat(Buffer.alloc(0))).toBeNull()
    expect(detectAudioFormat(null as unknown as Buffer)).toBeNull()
  })

  it('only resolves uuid-named audio files inside the audio directory', () => {
    const valid = '123e4567-e89b-12d3-a456-426614174000.webm'
    expect(resolveStoredAudioPath(valid).endsWith(valid)).toBe(true)
    expect(() => resolveStoredAudioPath('../secret.webm')).toThrow(AppError)
    expect(() => resolveStoredAudioPath('abc.webm')).toThrow(AppError)
    expect(() => resolveStoredAudioPath('123e4567-e89b-12d3-a456-426614174000')).toThrow(AppError)
    expect(() => resolveStoredAudioPath('123e4567-e89b-12d3-a456-426614174000.webm/../x')).toThrow(AppError)
  })

  it('maps every accepted mime type to a safe extension', () => {
    expect(EXTENSION_BY_AUDIO_MIME['audio/webm']).toBe('webm')
    expect(EXTENSION_BY_AUDIO_MIME['audio/ogg']).toBe('ogg')
    expect(EXTENSION_BY_AUDIO_MIME['audio/mp4']).toBe('m4a')
    expect(EXTENSION_BY_AUDIO_MIME['audio/mpeg']).toBe('mp3')
    expect(EXTENSION_BY_AUDIO_MIME['audio/wav']).toBe('wav')
  })
})

/* ──────────────────────── Speech-to-text provider ──────────────────────── */

function sttConfig(overrides: Partial<ScribeSttConfig> = {}): ScribeSttConfig {
  return {
    provider: 'groq',
    baseUrl: 'https://stt.example.test/v1/',
    apiKey: 'stt-key',
    model: 'whisper-large-v3',
    language: 'fa',
    timeoutMs: 5000,
    ...overrides,
  }
}

function sttInput(overrides: Partial<ScribeSttInput> = {}): ScribeSttInput {
  return {
    buffer: Buffer.from('fake-audio-bytes'),
    mimeType: 'audio/webm;codecs=opus',
    filename: 'consultation.webm',
    ...overrides,
  }
}

describe('OpenAiCompatibleScribeSttProvider', () => {
  it('decides availability from provider, base URL, model and key', () => {
    expect(new OpenAiCompatibleScribeSttProvider(sttConfig()).isAvailable()).toBe(true)
    expect(new OpenAiCompatibleScribeSttProvider(sttConfig({ apiKey: undefined })).isAvailable()).toBe(false)
    expect(
      new OpenAiCompatibleScribeSttProvider(
        sttConfig({ provider: 'openai_compatible', apiKey: undefined }),
      ).isAvailable(),
    ).toBe(true)
    expect(new OpenAiCompatibleScribeSttProvider(sttConfig({ baseUrl: undefined })).isAvailable()).toBe(false)
    expect(new OpenAiCompatibleScribeSttProvider(sttConfig({ model: '' })).isAvailable()).toBe(false)
  })

  it('transcribes audio and normalizes verbose_json output', async () => {
    const fetchStub = vi.fn(async () =>
      jsonResponse({
        text: '  سلام دکتر  ',
        language: 'fa',
        duration: 12.5,
        segments: [
          { start: 0, end: 1.5, text: ' سلام ' },
          { start: 1.5, end: 3, text: '   ' },
          { start: 3, end: 4.25, text: 'دکتر' },
          null,
        ],
      }),
    )
    const provider = new OpenAiCompatibleScribeSttProvider(
      sttConfig(),
      fetchStub as unknown as typeof fetch,
    )

    const result = await provider.transcribe(sttInput())

    expect(result).toEqual({
      text: 'سلام دکتر',
      language: 'fa',
      durationMs: 12500,
      segments: [
        { startMs: 0, endMs: 1500, text: 'سلام' },
        { startMs: 3000, endMs: 4250, text: 'دکتر' },
      ],
      provider: 'groq',
      model: 'whisper-large-v3',
    })

    const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://stt.example.test/v1/audio/transcriptions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer stt-key')
    expect(init.method).toBe('POST')

    const form = init.body as FormData
    expect(form.get('model')).toBe('whisper-large-v3')
    expect(form.get('response_format')).toBe('verbose_json')
    expect(form.get('temperature')).toBe('0')
    expect(form.get('language')).toBe('fa')
    const file = form.get('file') as File
    expect(file.name).toBe('consultation.webm')
  })

  it('derives the upload file name from the sniffed mime type and sanitizes names', async () => {
    const fetchStub = vi.fn(async () => jsonResponse({ text: 'ok', duration: 'bad', segments: 'bad' }))
    const provider = new OpenAiCompatibleScribeSttProvider(
      sttConfig(),
      fetchStub as unknown as typeof fetch,
    )

    const result = await provider.transcribe(
      sttInput({ mimeType: 'audio/wav', filename: 'my recording' }),
    )

    expect(result.language).toBeNull()
    expect(result.durationMs).toBeNull()
    expect(result.segments).toEqual([])

    const form = (fetchStub.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData
    expect((form.get('file') as File).name).toBe('my_recording.wav')
  })

  it('omits the language field for auto and lets per-request language override config', async () => {
    const fetchStub = vi.fn(async () => jsonResponse({ text: 'ok' }))
    const provider = new OpenAiCompatibleScribeSttProvider(
      sttConfig(),
      fetchStub as unknown as typeof fetch,
    )

    await provider.transcribe(sttInput({ language: 'auto' }))
    const autoForm = (fetchStub.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData
    expect(autoForm.get('language')).toBeNull()

    await provider.transcribe(sttInput({ language: 'en' }))
    const enForm = (fetchStub.mock.calls[1] as unknown as [string, RequestInit])[1].body as FormData
    expect(enForm.get('language')).toBe('en')
  })

  it('omits the Authorization header for keyless self-hosted servers', async () => {
    const fetchStub = vi.fn(async () => jsonResponse({ text: 'ok' }))
    const provider = new OpenAiCompatibleScribeSttProvider(
      sttConfig({ provider: 'openai_compatible', apiKey: undefined, baseUrl: 'http://127.0.0.1:8000/v1' }),
      fetchStub as unknown as typeof fetch,
    )

    await provider.transcribe(sttInput())

    const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:8000/v1/audio/transcriptions')
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  it.each([
    [429, { error: 'busy' }, 429, /busy/i],
    [401, { error: 'bad key' }, 502, /authentication failed/i],
    [403, { error: 'forbidden' }, 502, /authentication failed/i],
    [413, { error: 'too big' }, 413, /too large/i],
    [400, { error: 'bad file' }, 422, /rejected the audio/i],
    [415, { error: 'bad file' }, 422, /rejected the audio/i],
    [504, { error: 'timeout' }, 504, /timed out/i],
    [500, { error: 'server' }, 502, /error \(500\)/i],
    [200, { error: 'provider error' }, 502, /rejected the request/i],
    [200, { text: '   ' }, 422, /No speech/i],
  ] as Array<[number, unknown, number, RegExp]>)(
    'maps HTTP %i responses to safe errors',
    async (status, body, expectedStatus, expectedMessage) => {
      const fetchStub = vi.fn(async () => jsonResponse(body, status))
      const provider = new OpenAiCompatibleScribeSttProvider(
        sttConfig(),
        fetchStub as unknown as typeof fetch,
      )

      const error = await provider.transcribe(sttInput()).then(
        () => null,
        (caught: unknown) => caught,
      )
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).statusCode).toBe(expectedStatus)
      expect((error as AppError).message).toMatch(expectedMessage)
    },
  )

  it('rejects non-JSON responses and empty buffers', async () => {
    const nonJson = new OpenAiCompatibleScribeSttProvider(
      sttConfig(),
      vi.fn(async () => new Response('not json', { status: 200 })) as unknown as typeof fetch,
    )
    await expect(nonJson.transcribe(sttInput())).rejects.toMatchObject({
      statusCode: 502,
      message: expect.stringMatching(/Invalid response/i),
    })

    const fetchStub = vi.fn(async () => jsonResponse({ text: 'ok' }))
    const provider = new OpenAiCompatibleScribeSttProvider(
      sttConfig(),
      fetchStub as unknown as typeof fetch,
    )
    await expect(provider.transcribe(sttInput({ buffer: Buffer.alloc(0) }))).rejects.toMatchObject({
      statusCode: 400,
    })
    expect(fetchStub).not.toHaveBeenCalled()
  })

  it('maps network failures and timeouts to 502/504', async () => {
    const timeout = vi.fn(async () => {
      const error = new Error('timed out')
      error.name = 'TimeoutError'
      throw error
    })
    const timeoutProvider = new OpenAiCompatibleScribeSttProvider(
      sttConfig(),
      timeout as unknown as typeof fetch,
    )
    await expect(timeoutProvider.transcribe(sttInput())).rejects.toMatchObject({ statusCode: 504 })

    const network = vi.fn(async () => {
      throw new Error('ECONNRESET')
    })
    const networkProvider = new OpenAiCompatibleScribeSttProvider(
      sttConfig(),
      network as unknown as typeof fetch,
    )
    await expect(networkProvider.transcribe(sttInput())).rejects.toMatchObject({ statusCode: 502 })
  })

  it('fails fast when the provider is not configured', async () => {
    const fetchStub = vi.fn(async () => jsonResponse({ text: 'ok' }))
    const provider = new OpenAiCompatibleScribeSttProvider(
      sttConfig({ apiKey: undefined }),
      fetchStub as unknown as typeof fetch,
    )
    await expect(provider.transcribe(sttInput())).rejects.toMatchObject({
      statusCode: 503,
      message: expect.stringMatching(/not configured/i),
    })
    expect(fetchStub).not.toHaveBeenCalled()
  })
})

/* ─────────────────────────── Extraction AI service ─────────────────────────── */

function aiConfig(overrides: Partial<ScribeExtractionAiConfig> = {}): ScribeExtractionAiConfig {
  return {
    provider: 'gemini',
    geminiApiKey: 'gemini-key',
    geminiModel: 'gemini-3.5-flash-lite',
    groqApiKey: undefined,
    groqModel: 'openai/gpt-oss-120b',
    timeoutMs: 5000,
    ...overrides,
  }
}

function geminiOk(...parts: Array<{ text?: string; thought?: boolean }>): Response {
  return jsonResponse({ candidates: [{ content: { parts } }] })
}

function groqOk(text: string): Response {
  return jsonResponse({ choices: [{ message: { content: text } }] })
}

describe('VisitScribeAiService', () => {
  it('reports unavailability and refuses to generate without keys', async () => {
    const service = new VisitScribeAiService(aiConfig({ geminiApiKey: undefined }))
    expect(service.isAvailable()).toBe(false)
    expect(service.model).toBe('gemini-3.5-flash-lite')
    await expect(service.generate('s', 'u')).rejects.toMatchObject({
      statusCode: 503,
      message: expect.stringMatching(/not configured/i),
    })
  })

  it('generates with Gemini, parses fenced JSON and skips thought parts', async () => {
    const fetchStub = vi.fn(async () =>
      geminiOk(
        { text: 'ignored', thought: true },
        { text: '```json\n{"soap": {}, "diagnoses": []}\n```' },
      ),
    )
    const service = new VisitScribeAiService(aiConfig(), fetchStub as unknown as typeof fetch, 0)

    const generation = await service.generate('sys prompt', 'user prompt')

    expect(generation).toEqual({
      raw: { soap: {}, diagnoses: [] },
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
    })

    const [url, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=gemini-key',
    )
    const body = JSON.parse(String(init.body))
    expect(body.system_instruction).toEqual({ parts: [{ text: 'sys prompt' }] })
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'user prompt' }] }])
    expect(body.generationConfig).toMatchObject({
      temperature: 0.1,
      responseMimeType: 'application/json',
    })
    expect(body.generationConfig.thinkingConfig).toBeUndefined()
  })

  it('disables thinking for full flash Gemini models', async () => {
    const fetchStub = vi.fn(async () => geminiOk({ text: '{"soap":{}}' }))
    const service = new VisitScribeAiService(
      aiConfig({ geminiModel: 'gemini-2.5-flash' }),
      fetchStub as unknown as typeof fetch,
      0,
    )

    const generation = await service.generate('s', 'u')
    expect(generation.model).toBe('gemini-2.5-flash')

    const [, init] = fetchStub.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(init.body))
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 })
  })

  it('retries retryable failures (429) and succeeds on a later attempt', async () => {
    const fetchStub = vi.fn()
    fetchStub
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'rate limited' } }, 429))
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'still busy' } }, 503))
      .mockResolvedValueOnce(geminiOk({ text: '{"soap":{}}' }))
    const service = new VisitScribeAiService(aiConfig(), fetchStub as unknown as typeof fetch, 0)

    const generation = await service.generate('s', 'u')

    expect(generation.raw).toEqual({ soap: {} })
    expect(fetchStub).toHaveBeenCalledTimes(3)
  })

  it('gives up after three retryable attempts', async () => {
    const fetchStub = vi.fn(async () => jsonResponse({ error: { message: 'busy' } }, 429))
    const service = new VisitScribeAiService(aiConfig(), fetchStub as unknown as typeof fetch, 0)

    await expect(service.generate('s', 'u')).rejects.toMatchObject({ statusCode: 429 })
    expect(fetchStub).toHaveBeenCalledTimes(3)
  })

  it('retries invalid model output and surfaces a 502 after three attempts', async () => {
    const fetchStub = vi.fn(async () => geminiOk({ text: 'not json at all' }))
    const service = new VisitScribeAiService(aiConfig(), fetchStub as unknown as typeof fetch, 0)

    await expect(service.generate('s', 'u')).rejects.toMatchObject({ statusCode: 502 })
    expect(fetchStub).toHaveBeenCalledTimes(3)
  })

  it('does not retry non-retryable failures (auth, safety block, timeout)', async () => {
    const authFetch = vi.fn(async () => jsonResponse({ error: { message: 'bad key' } }, 401))
    const authService = new VisitScribeAiService(aiConfig(), authFetch as unknown as typeof fetch, 0)
    await expect(authService.generate('s', 'u')).rejects.toMatchObject({
      statusCode: 401,
      message: expect.stringMatching(/authentication failed/i),
    })
    expect(authFetch).toHaveBeenCalledTimes(1)

    const safetyFetch = vi.fn(async () =>
      jsonResponse({ promptFeedback: { blockReason: 'SAFETY' } }),
    )
    const safetyService = new VisitScribeAiService(
      aiConfig(),
      safetyFetch as unknown as typeof fetch,
      0,
    )
    await expect(safetyService.generate('s', 'u')).rejects.toMatchObject({
      statusCode: 422,
      message: expect.stringMatching(/blocked/i),
    })
    expect(safetyFetch).toHaveBeenCalledTimes(1)

    const timeoutFetch = vi.fn(async () => {
      const error = new Error('timed out')
      error.name = 'TimeoutError'
      throw error
    })
    const timeoutService = new VisitScribeAiService(
      aiConfig(),
      timeoutFetch as unknown as typeof fetch,
      0,
    )
    await expect(timeoutService.generate('s', 'u')).rejects.toMatchObject({
      statusCode: 504,
      message: expect.stringMatching(/timed out/i),
    })
    expect(timeoutFetch).toHaveBeenCalledTimes(1)
  })

  it('falls back to Groq when the configured Gemini provider fails', async () => {
    const fetchStub = vi.fn()
    fetchStub
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'bad key' } }, 401))
      .mockResolvedValueOnce(groqOk('{"soap":{"plan":{"text":"ok"}}}'))
    const service = new VisitScribeAiService(
      aiConfig({ groqApiKey: 'groq-key' }),
      fetchStub as unknown as typeof fetch,
      0,
    )

    expect(service.isAvailable()).toBe(true)
    expect(service.model).toBe('gemini-3.5-flash-lite')

    const generation = await service.generate('sys prompt', 'user prompt')

    expect(generation).toEqual({
      raw: { soap: { plan: { text: 'ok' } } },
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
    })
    expect(fetchStub).toHaveBeenCalledTimes(2)

    const [url, init] = fetchStub.mock.calls[1] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer groq-key')
    const body = JSON.parse(String(init.body))
    expect(body.model).toBe('openai/gpt-oss-120b')
    expect(body.temperature).toBe(0.1)
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(body.messages).toEqual([
      { role: 'system', content: 'sys prompt' },
      { role: 'user', content: 'user prompt' },
    ])
  })

  it('uses Groq as the primary provider when configured', async () => {
    const fetchStub = vi.fn(async () => groqOk('{"soap":{}}'))
    const service = new VisitScribeAiService(
      aiConfig({ provider: 'groq', groqApiKey: 'groq-key' }),
      fetchStub as unknown as typeof fetch,
      0,
    )

    expect(service.model).toBe('openai/gpt-oss-120b')
    const generation = await service.generate('s', 'u')

    expect(generation.provider).toBe('groq')
    expect(fetchStub).toHaveBeenCalledTimes(1)
  })

  it('fails with the primary error when every provider fails', async () => {
    const fetchStub = vi.fn()
    fetchStub
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'auth' } }, 401))
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'auth' } }, 403))
    const service = new VisitScribeAiService(
      aiConfig({ provider: 'groq', geminiApiKey: 'gemini-key', groqApiKey: 'groq-key' }),
      fetchStub as unknown as typeof fetch,
      0,
    )

    await expect(service.generate('s', 'u')).rejects.toMatchObject({
      statusCode: 401,
      message: expect.stringMatching(/authentication failed/i),
    })
    expect(fetchStub).toHaveBeenCalledTimes(2)
  })
})

/* ──────────────────────── Session sanitization & failures ──────────────────────── */

const NOW = new Date('2026-03-05T10:00:00.000Z')
const STORED_AUDIO_NAME = '123e4567-e89b-12d3-a456-426614174000.webm'

function makeSessionRow(overrides: Record<string, unknown> = {}): ScribeSessionRow {
  return {
    id: 'session-1',
    visitId: 'visit-1',
    patientId: 'patient-1',
    createdById: 'user-1',
    status: 'transcribed',
    language: 'fa',
    consentConfirmed: true,
    consentConfirmedAt: NOW,
    consentConfirmedById: 'user-1',
    audioPath: STORED_AUDIO_NAME,
    audioMimeType: 'audio/webm',
    audioSizeBytes: 2048,
    audioDurationMs: 60000,
    audioRetentionUntil: NOW,
    audioDeletedAt: null,
    sttProvider: 'groq',
    sttModel: 'whisper-large-v3',
    sttDurationMs: 61000,
    detectedLanguage: 'fa',
    transcribedAt: NOW,
    transcript: 'متن رونویسی',
    originalTranscript: 'متن رونویسی',
    transcriptSegments: [{ startMs: 0, endMs: 1000, text: 'متن رونویسی' }],
    extractionProvider: null,
    extractionModel: null,
    extractionPromptVersion: null,
    extractedAt: null,
    draft: null,
    errorStage: null,
    errorCode: null,
    errorMessage: null,
    approvedAt: null,
    approvedById: null,
    approvalResult: null,
    discardedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as unknown as ScribeSessionRow
}

describe('sanitizeScribeSession', () => {
  it('never exposes the stored audio file name', () => {
    const sanitized = sanitizeScribeSession(makeSessionRow())

    expect('audioPath' in sanitized).toBe(false)
    expect(JSON.stringify(sanitized)).not.toContain(STORED_AUDIO_NAME)
    expect(sanitized.audio).toEqual({
      hasAudio: true,
      mimeType: 'audio/webm',
      sizeBytes: 2048,
      durationMs: 60000,
      retentionUntil: NOW,
      deletedAt: null,
    })
  })

  it('reports hasAudio only while the audio exists and was not deleted', () => {
    expect(sanitizeScribeSession(makeSessionRow({ audioPath: null })).audio.hasAudio).toBe(false)
    expect(sanitizeScribeSession(makeSessionRow({ audioDeletedAt: NOW })).audio.hasAudio).toBe(false)
  })

  it('returns null error/approval for a clean session and defaults segments', () => {
    const sanitized = sanitizeScribeSession(
      makeSessionRow({ transcriptSegments: null, draft: undefined }),
    )

    expect(sanitized.error).toBeNull()
    expect(sanitized.approval).toBeNull()
    expect(sanitized.transcriptSegments).toEqual([])
    expect(sanitized.draft).toBeNull()
    expect(sanitized.discardedAt).toBeNull()
    expect(sanitized.approval).toBeNull()
  })

  it('exposes structured error and approval records when present', () => {
    const failed = sanitizeScribeSession(
      makeSessionRow({
        status: 'failed',
        errorStage: 'transcription',
        errorCode: 'provider_busy',
        errorMessage: 'سرویس رونویسی در حال حاضر شلوغ است.',
      }),
    )
    expect(failed.error).toEqual({
      stage: 'transcription',
      code: 'provider_busy',
      message: 'سرویس رونویسی در حال حاضر شلوغ است.',
    })

    const approved = sanitizeScribeSession(
      makeSessionRow({
        status: 'approved',
        approvedAt: NOW,
        approvedById: 'doctor-1',
        approvalResult: { visitFieldsUpdated: ['plan'], vitalSignId: 'vital-1' },
        draft: { soap: { plan: { text: 'x' } } },
      }),
    )
    expect(approved.approval).toEqual({
      approvedAt: NOW,
      approvedById: 'doctor-1',
      result: { visitFieldsUpdated: ['plan'], vitalSignId: 'vital-1' },
    })
    expect(approved.draft).toEqual({ soap: { plan: { text: 'x' } } })
  })
})

describe('classifyScribeFailure', () => {
  it.each([
    ['no speech detected', new AppError('No speech was detected in the recording', 422), 'transcription', 'empty_transcript'],
    ['missing configuration', new AppError('Visit scribe transcription service is not configured', 503), 'transcription', 'provider_not_configured'],
    ['extraction missing configuration', new AppError('Visit scribe AI service is not configured', 503), 'extraction', 'provider_not_configured'],
    ['authentication failure', new AppError('Visit scribe AI service authentication failed', 502), 'extraction', 'provider_auth'],
    ['busy provider', new AppError('Visit scribe AI service is busy; retry later', 429), 'extraction', 'provider_busy'],
    ['provider timeout', new AppError('Visit scribe transcription service timed out', 504), 'transcription', 'provider_timeout'],
    ['deleted audio', new AppError('The consultation audio is no longer available', 410), 'transcription', 'audio_missing'],
    ['oversized audio', new AppError('Audio recording is too large', 413), 'transcription', 'audio_too_large'],
    ['rejected audio', new AppError('Visit scribe transcription provider rejected the audio file', 422), 'transcription', 'provider_rejected'],
    ['rejected extraction request', new AppError('Visit scribe request was blocked by the AI safety filter', 422), 'extraction', 'request_rejected'],
    ['unavailable provider', new AppError('Visit scribe AI service is temporarily overloaded', 503), 'extraction', 'provider_unavailable'],
    ['invalid AI output', new AppError('Visit scribe AI returned an invalid draft structure', 502), 'extraction', 'invalid_ai_output'],
    ['transcription provider error', new AppError('Visit scribe transcription service error (500)', 502), 'transcription', 'provider_error'],
    ['non-AppError', new Error('socket hang up'), 'extraction', 'unexpected_error'],
  ] as Array<[string, unknown, 'transcription' | 'extraction', string]>)(
    'classifies %s',
    (_name, error, stage, expectedCode) => {
      const failure = classifyScribeFailure(error, stage)
      expect(failure.stage).toBe(stage)
      expect(failure.code).toBe(expectedCode)
      expect(failure.message.length).toBeGreaterThan(0)
    },
  )

  it('never leaks raw provider messages into the safe failure record', () => {
    const failure = classifyScribeFailure(
      new AppError('upstream secret detail: invalid key sk-live-123', 502),
      'extraction',
    )
    expect(failure.code).toBe('invalid_ai_output')
    expect(failure.message).not.toContain('sk-live-123')
    expect(failure.message).not.toContain('upstream secret detail')
  })
})
