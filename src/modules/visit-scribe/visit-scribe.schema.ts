import { z } from 'zod'
import { AppError } from '../../shared/errors'

export const SCRIBE_SESSION_STATUSES = [
  'consented',
  'transcribing',
  'transcribed',
  'extracting',
  'extracted',
  'approved',
  'failed',
  'discarded',
] as const

export type ScribeSessionStatus = (typeof SCRIBE_SESSION_STATUSES)[number]

export const SCRIBE_CONFIDENCE_VALUES = ['high', 'medium', 'low'] as const
export const SCRIBE_SOURCE_VALUES = ['stated', 'inferred'] as const
export const SCRIBE_DIAGNOSIS_STATUS_VALUES = [
  'confirmed',
  'suspected',
  'differential',
  'historical',
] as const

export const ScribeConfidenceSchema = z.enum(SCRIBE_CONFIDENCE_VALUES)
export const ScribeSourceSchema = z.enum(SCRIBE_SOURCE_VALUES)
export const ScribeDiagnosisStatusSchema = z.enum(SCRIBE_DIAGNOSIS_STATUS_VALUES)

export type ScribeConfidence = z.infer<typeof ScribeConfidenceSchema>
export type ScribeSource = z.infer<typeof ScribeSourceSchema>
export type ScribeDiagnosisStatus = z.infer<typeof ScribeDiagnosisStatusSchema>

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** Converts Persian/Arabic-Indic digits to ASCII without touching other text. */
export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (ch) => {
    const persianIndex = PERSIAN_DIGITS.indexOf(ch)
    if (persianIndex >= 0) return String(persianIndex)
    return String(ARABIC_DIGITS.indexOf(ch))
  })
}

function coerceTextToNull(value: unknown): unknown {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed === '' ? null : trimmed
  }
  return value
}

function NullableText(max: number) {
  return z.preprocess(coerceTextToNull, z.string().max(max).nullable())
}

export function normalizeNumberInput(value: unknown): unknown {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : value
  if (typeof value === 'string') {
    const normalized = toLatinDigits(value)
      .replace(/[٫]/g, '.')
      .replace(/[,٬\s]/g, '')
      .trim()
    if (normalized === '') return null
    const parsed = Number(normalized)
    return Number.isFinite(parsed) ? parsed : value
  }
  return value
}

function NullableNumber(schema: z.ZodNumber) {
  return z.preprocess(normalizeNumberInput, schema.nullable())
}

export function normalizeDateOnlyInput(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') return null
  const normalized = toLatinDigits(value).trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null
  const parsed = new Date(`${normalized}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== normalized) {
    return null
  }
  return normalized
}

const EMPTY_SOAP_FIELD = { text: '', confidence: 'low', source: 'stated' } as const

function SoapField(max: number) {
  return z
    .object({
      text: z.string().trim().max(max).default(''),
      confidence: ScribeConfidenceSchema.default('low'),
      source: ScribeSourceSchema.default('stated'),
    })
    .default(EMPTY_SOAP_FIELD)
}

export const SCRIBE_SOAP_FIELD_KEYS = [
  'chiefComplaint',
  'historyOfPresentIllness',
  'symptoms',
  'examination',
  'findings',
  'assessment',
  'plan',
] as const

export const SCRIBE_SOAP_FIELD_LIMITS: Record<(typeof SCRIBE_SOAP_FIELD_KEYS)[number], number> = {
  chiefComplaint: 500,
  historyOfPresentIllness: 8000,
  symptoms: 4000,
  examination: 8000,
  findings: 8000,
  assessment: 8000,
  plan: 8000,
}

export const ScribeSoapSchema = z.object({
  chiefComplaint: SoapField(SCRIBE_SOAP_FIELD_LIMITS.chiefComplaint),
  historyOfPresentIllness: SoapField(SCRIBE_SOAP_FIELD_LIMITS.historyOfPresentIllness),
  symptoms: SoapField(SCRIBE_SOAP_FIELD_LIMITS.symptoms),
  examination: SoapField(SCRIBE_SOAP_FIELD_LIMITS.examination),
  findings: SoapField(SCRIBE_SOAP_FIELD_LIMITS.findings),
  assessment: SoapField(SCRIBE_SOAP_FIELD_LIMITS.assessment),
  plan: SoapField(SCRIBE_SOAP_FIELD_LIMITS.plan),
})

/** Same bounds as `CreateVitalSignsSchema`, every value optional/nullable. */
export const ScribeVitalsSchema = z.object({
  bloodPressureSystolic: NullableNumber(z.number().int().min(40).max(300)),
  bloodPressureDiastolic: NullableNumber(z.number().int().min(20).max(200)),
  heartRate: NullableNumber(z.number().int().min(20).max(300)),
  respiratoryRate: NullableNumber(z.number().int().min(4).max(80)),
  temperatureCelsius: NullableNumber(z.number().min(30).max(45)),
  oxygenSaturation: NullableNumber(z.number().int().min(50).max(100)),
  weightKg: NullableNumber(z.number().min(0.5).max(500)),
  heightCm: NullableNumber(z.number().min(20).max(300)),
  painScore: NullableNumber(z.number().int().min(0).max(10)),
  notes: NullableText(2000),
  confidence: ScribeConfidenceSchema.default('low'),
  source: ScribeSourceSchema.default('stated'),
})

export const SCRIBE_VITAL_KEYS = [
  'bloodPressureSystolic',
  'bloodPressureDiastolic',
  'heartRate',
  'respiratoryRate',
  'temperatureCelsius',
  'oxygenSaturation',
  'weightKg',
  'heightCm',
  'painScore',
] as const

export const ScribeDiagnosisSchema = z.object({
  description: z.string().trim().min(1).max(500),
  icdCode: z.preprocess(
    (value) => {
      const trimmed = coerceTextToNull(value)
      return typeof trimmed === 'string' ? trimmed.toUpperCase() : trimmed
    },
    z.string().max(10).nullable(),
  ),
  icdTitle: z.string().max(500).nullable().optional(),
  icdTitleFa: z.string().max(500).nullable().optional(),
  clinicalStatus: ScribeDiagnosisStatusSchema.default('suspected'),
  notes: NullableText(2000),
  confidence: ScribeConfidenceSchema.default('low'),
  source: ScribeSourceSchema.default('stated'),
})

export const ScribeFollowUpSchema = z.object({
  nextVisitDate: z.preprocess(normalizeDateOnlyInput, z.string().nullable()).default(null),
  instructions: NullableText(1000),
  confidence: ScribeConfidenceSchema.default('low'),
  source: ScribeSourceSchema.default('stated'),
})

export const ScribeDraftSchema = z.object({
  soap: ScribeSoapSchema,
  vitals: ScribeVitalsSchema.nullable().default(null),
  diagnoses: z.array(ScribeDiagnosisSchema).max(20).default([]),
  followUp: ScribeFollowUpSchema.nullable().default(null),
  warnings: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
})

export type ScribeSoapField = z.infer<typeof ScribeSoapSchema>['chiefComplaint']
export type ScribeVitalsDraft = z.infer<typeof ScribeVitalsSchema>
export type ScribeDiagnosisDraft = z.infer<typeof ScribeDiagnosisSchema>
export type ScribeFollowUpDraft = z.infer<typeof ScribeFollowUpSchema>
export type ScribeDraft = z.infer<typeof ScribeDraftSchema>

/* ─────────────────────────── AI payload preparation ─────────────────────────── */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Tolerant pre-processing of the raw JSON returned by the LLM. Only shapes and
 * missing keys are repaired here (e.g. a SOAP field returned as a bare string);
 * all value validation stays strict in `ScribeDraftSchema`.
 */
export function prepareRawAiDraft(raw: unknown): Record<string, unknown> {
  const source = isRecord(raw) ? raw : {}
  const soapRaw = isRecord(source.soap) ? source.soap : {}
  const soap: Record<string, unknown> = {}

  for (const key of SCRIBE_SOAP_FIELD_KEYS) {
    const value = soapRaw[key]
    if (typeof value === 'string') {
      soap[key] = { text: value }
    } else if (isRecord(value)) {
      soap[key] = {
        ...(typeof value.text === 'string' ? { text: value.text } : {}),
        ...(value.confidence !== undefined ? { confidence: value.confidence } : {}),
        ...(value.source !== undefined ? { source: value.source } : {}),
      }
    }
  }

  const vitals = isRecord(source.vitals) ? source.vitals : null
  const diagnoses = Array.isArray(source.diagnoses)
    ? source.diagnoses.filter(
        (item): item is Record<string, unknown> =>
          isRecord(item) && typeof item.description === 'string' && item.description.trim() !== '',
      )
    : []
  const followUp = isRecord(source.followUp) ? source.followUp : null
  const warnings = Array.isArray(source.warnings)
    ? source.warnings.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    : []

  return { soap, vitals, diagnoses, followUp, warnings }
}

export function parseAiScribeDraft(raw: unknown): ScribeDraft {
  const result = ScribeDraftSchema.safeParse(prepareRawAiDraft(raw))
  if (!result.success) {
    throw new AppError('Visit scribe AI returned an invalid draft structure', 502)
  }
  return result.data
}

/** Parses the JSON object embedded in an LLM text response. */
export function parseJsonObjectFromText(text: string): unknown {
  const cleaned = text
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/```/g, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new AppError('Visit scribe AI returned an invalid response', 502)
  }
  try {
    return JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    throw new AppError('Visit scribe AI returned an invalid JSON response', 502)
  }
}

/* ─────────────────────────── Request DTOs ─────────────────────────── */

const UuidSchema = z.string().uuid('Invalid id')

export const ScribeVisitParamsSchema = z.object({
  visitId: UuidSchema,
})

export const ScribeSessionParamsSchema = z.object({
  visitId: UuidSchema,
  sessionId: UuidSchema,
})

export const CreateScribeSessionSchema = z.object({
  consentConfirmed: z.literal(true, {
    message: 'Explicit patient consent is required before recording',
  }),
  language: z
    .string()
    .trim()
    .max(10, 'Invalid language code')
    .regex(/^[a-zA-Z]{2}(-[a-zA-Z0-9]{2,8})?$|^auto$/, 'Invalid language code')
    .optional(),
})

export const UpdateScribeTranscriptSchema = z.object({
  transcript: z.string().trim().min(1, 'Transcript cannot be empty').max(100_000),
})

export const ExtractScribeDraftSchema = z
  .object({
    transcript: z.string().trim().min(1).max(100_000).optional(),
  })
  .optional()

export const SaveScribeDraftSchema = z.object({
  draft: ScribeDraftSchema,
})

export const ApproveScribeSessionSchema = z.object({
  draft: ScribeDraftSchema.optional(),
  applySoap: z.boolean().optional().default(true),
  applyVitals: z.boolean().optional().default(true),
  applyDiagnoses: z.boolean().optional().default(true),
  applyFollowUpDate: z.boolean().optional().default(true),
  overwriteExistingFields: z.boolean().optional().default(false),
})

export const ScribeAudioFieldsSchema = z.object({
  durationMs: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    z.coerce.number().int().min(1).optional(),
  ),
})

export type CreateScribeSessionDto = z.infer<typeof CreateScribeSessionSchema>
export type ApproveScribeSessionDto = z.infer<typeof ApproveScribeSessionSchema>
export type ApproveScribeOptions = {
  applySoap: boolean
  applyVitals: boolean
  applyDiagnoses: boolean
  applyFollowUpDate: boolean
  overwriteExistingFields: boolean
}
