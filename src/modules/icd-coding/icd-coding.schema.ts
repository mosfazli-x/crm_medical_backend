import { z } from 'zod'
import { ICD_CLINICAL_STATUSES, ICD_MAX_INPUT_CHARS } from './icd-coding.normalize'

export const ICD_PREGNANCY_STATUSES = ['pregnant', 'not_pregnant', 'unknown'] as const
export type IcdPregnancyStatusInput = (typeof ICD_PREGNANCY_STATUSES)[number]

export const ICD_MATCH_TYPES = ['code', 'exact', 'synonym', 'lexical', 'fuzzy', 'semantic'] as const
export type IcdMatchTypeValue = (typeof ICD_MATCH_TYPES)[number]

export const ICD_AI_STATUSES = [
  'used',
  'partial',
  'disabled',
  'unavailable',
  'failed',
  'not_needed',
] as const
export type IcdAiStatus = (typeof ICD_AI_STATUSES)[number]

const OptionalUuidSchema = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? null : value),
  z.string().uuid('شناسه نامعتبر است').nullable().optional(),
)

const OptionalNonNegativeInt = (max: number, message: string) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : value),
    z.coerce.number().int(message).min(0, message).max(max, message).nullable().optional(),
  )

export const IcdSuggestRequestSchema = z
  .object({
    text: z
      .string({ error: 'متن تشخیص الزامی است' })
      .trim()
      .min(1, 'متن تشخیص الزامی است')
      .max(ICD_MAX_INPUT_CHARS, `متن تشخیص حداکثر ${ICD_MAX_INPUT_CHARS} نویسه می‌تواند باشد`),
    patientId: OptionalUuidSchema,
    visitId: OptionalUuidSchema,
    pregnancyStatus: z.enum(ICD_PREGNANCY_STATUSES).optional().nullable(),
    gestationalAgeWeeks: OptionalNonNegativeInt(45, 'سن بارداری باید بین ۰ تا ۴۵ هفته باشد'),
    gestationalAgeDays: OptionalNonNegativeInt(6, 'روزهای سن بارداری باید بین ۰ تا ۶ روز باشد'),
    maxSuggestions: z.preprocess(
      (value) => (value === '' || value === null || value === undefined ? undefined : value),
      z.coerce.number().int().min(1, 'حداکثر پیشنهادها باید بین ۱ تا ۱۰ باشد').max(10, 'حداکثر پیشنهادها باید بین ۱ تا ۱۰ باشد').optional(),
    ),
  })
  .superRefine((value, ctx) => {
    const hasGa =
      (value.gestationalAgeWeeks !== null && value.gestationalAgeWeeks !== undefined) ||
      (value.gestationalAgeDays !== null && value.gestationalAgeDays !== undefined)
    if (
      value.gestationalAgeDays !== null &&
      value.gestationalAgeDays !== undefined &&
      (value.gestationalAgeWeeks === null || value.gestationalAgeWeeks === undefined)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['gestationalAgeWeeks'],
        message: 'برای ثبت روزهای سن بارداری، هفته‌های بارداری نیز الزامی است',
      })
    }
    if (hasGa && value.pregnancyStatus !== 'pregnant') {
      ctx.addIssue({
        code: 'custom',
        path: ['gestationalAgeWeeks'],
        message: 'برای ثبت سن بارداری، وضعیت بارداری باید «باردار» باشد',
      })
    }
  })

export type IcdSuggestRequestDto = z.infer<typeof IcdSuggestRequestSchema>

/* ─────────────────────────── AI response validation ─────────────────────────── */

function aiTextArray(maxItems: number, maxLength: number) {
  return z.preprocess(
    (value) => {
      if (!Array.isArray(value)) return []
      return value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, maxItems)
        .map((item) => item.slice(0, maxLength))
    },
    z.array(z.string().min(1).max(maxLength)).max(maxItems),
  )
}

const AiSuggestionSchema = z.object({
  code: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value),
    z.string().min(2).max(10),
  ),
  relevanceScore: z.preprocess(
    (value) => {
      if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
        return Number(value)
      }
      return value
    },
    z.number().finite().min(0).max(1).default(0.5),
  ),
  explanation: z.preprocess(
    (value) => (value === null || value === undefined ? '' : value),
    z.string().trim().max(600).default(''),
  ),
  requiredInformation: aiTextArray(5, 300).default([]),
  warnings: aiTextArray(5, 400).default([]),
})

const AiSegmentResultSchema = z.object({
  segmentIndex: z.preprocess(
    (value) => {
      if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
        return Number(value)
      }
      return value
    },
    z.number().int().min(0).max(7),
  ),
  suggestions: z.preprocess(
    (value) => (Array.isArray(value) ? value : []),
    z.array(AiSuggestionSchema).max(15),
  ).default([]),
  warnings: aiTextArray(5, 400).default([]),
})

export const IcdAiResponseSchema = z.object({
  results: z.array(AiSegmentResultSchema).max(8).default([]),
  warnings: aiTextArray(6, 400).default([]),
})

export type IcdAiSegmentResult = z.infer<typeof AiSegmentResultSchema>
export type IcdAiSuggestion = z.infer<typeof AiSuggestionSchema>
export type IcdAiResponse = z.infer<typeof IcdAiResponseSchema>

/** Strict-ish JSON extraction/validation for model output; failures trigger fallback. */
export function parseIcdAiResponse(raw: unknown): IcdAiResponse {
  const result = IcdAiResponseSchema.safeParse(raw)
  if (!result.success) {
    throw new Error('Invalid ICD coding AI response')
  }
  return result.data
}

/* ─────────────────────────── Response payload types ─────────────────────────── */

export interface IcdSuggestionItem {
  segmentIndex: number
  originalDiagnosis: string
  code: string
  description: string
  titleFa: string | null
  chapter: string | null
  category: string | null
  relevanceScore: number
  matchType: IcdMatchTypeValue
  codingSpecificity: 'specific' | 'unspecified'
  explanation: string
  requiredInformation: string[]
  warnings: string[]
  requiresDoctorConfirmation: true
  clinicalStatus: (typeof ICD_CLINICAL_STATUSES)[number]
  eligibleForConfirmation: boolean
}

export interface IcdSegmentSuggestionResult {
  index: number
  originalText: string
  normalizedText: string
  clinicalStatus: (typeof ICD_CLINICAL_STATUSES)[number]
  requiresClarification: boolean
  eligibleForConfirmation: boolean
  noConfidentMatch: boolean
  warnings: string[]
  requiredInformation: string[]
  suggestions: IcdSuggestionItem[]
}

export interface IcdSuggestMeta {
  catalogueSize: number
  candidateLimit: number
  maxSuggestions: number
  aiEnabled: boolean
  aiAvailable: boolean
  aiStatus: IcdAiStatus
  fallbackUsed: boolean
  provider: string | null
  model: string | null
  promptVersion: string
  cacheHit: boolean
  context: {
    visitId: string | null
    visitType: string | null
    pregnancyStatus: 'pregnant' | 'not_pregnant' | 'unknown' | null
    gestationalAgeWeeks: number | null
    gestationalAgeDays: number | null
    trimester: 1 | 2 | 3 | null
    contextSources: {
      visit: boolean
      pregnancy: boolean
      recentDiagnoses: boolean
    }
  }
}

export interface IcdSuggestResponse {
  originalDiagnosis: string
  normalizedDiagnosis: string
  segments: IcdSegmentSuggestionResult[]
  suggestions: IcdSuggestionItem[]
  warnings: string[]
  meta: IcdSuggestMeta
}
