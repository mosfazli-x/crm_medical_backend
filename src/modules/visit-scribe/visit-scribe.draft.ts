import { calculateBmi } from '../vitals/vitals.service'
import {
  SCRIBE_SOAP_FIELD_KEYS,
  SCRIBE_VITAL_KEYS,
  type ApproveScribeOptions,
  type ScribeDraft,
  type ScribeVitalsDraft,
} from './visit-scribe.schema'

export interface IcdLookupEntry {
  code: string
  title: string
  titleFa: string | null
}

export type IcdLookup = Map<string, IcdLookupEntry>

/**
 * Verifies the ICD codes suggested by the LLM (or sent by the client) against
 * the clinic's active catalogue. Unknown codes are removed rather than guessed.
 */
export function resolveDraftIcdCodes(
  draft: ScribeDraft,
  lookup: IcdLookup,
): { draft: ScribeDraft; unknownCodes: string[] } {
  const unknownCodes: string[] = []
  const warnings = [...draft.warnings]

  const diagnoses = draft.diagnoses.map((diagnosis) => {
    if (!diagnosis.icdCode) {
      return { ...diagnosis, icdCode: null, icdTitle: null, icdTitleFa: null }
    }
    const code = diagnosis.icdCode.toUpperCase()
    const entry = lookup.get(code)
    if (!entry) {
      unknownCodes.push(code)
      const warning = `کد ICD «${code}» در فهرست کدهای فعال کلینیک یافت نشد و حذف شد.`
      if (!warnings.includes(warning) && warnings.length < 20) warnings.push(warning)
      return { ...diagnosis, icdCode: null, icdTitle: null, icdTitleFa: null }
    }
    return {
      ...diagnosis,
      icdCode: entry.code,
      icdTitle: entry.title,
      icdTitleFa: entry.titleFa,
    }
  })

  return { draft: { ...draft, diagnoses, warnings }, unknownCodes }
}

function pushWarning(warnings: string[], warning: string) {
  if (!warnings.includes(warning) && warnings.length < 20) warnings.push(warning)
}

/**
 * Enforces cross-field rules that the per-field schema cannot express: a blood
 * pressure needs both values, and an all-empty vitals block collapses to null.
 */
export function normalizeDraftVitals(draft: ScribeDraft): ScribeDraft {
  if (!draft.vitals) return draft

  const vitals: ScribeVitalsDraft = { ...draft.vitals }
  const warnings = [...draft.warnings]

  const systolic = vitals.bloodPressureSystolic
  const diastolic = vitals.bloodPressureDiastolic
  if ((systolic === null) !== (diastolic === null)) {
    vitals.bloodPressureSystolic = null
    vitals.bloodPressureDiastolic = null
    pushWarning(
      warnings,
      'فشار خون ناقص گزارش شد (فقط یک مقدار) و برای جلوگیری از ثبت اشتباه حذف شد.',
    )
  }

  if (vitals.bloodPressureSystolic !== null && vitals.bloodPressureDiastolic !== null) {
    if (vitals.bloodPressureSystolic <= vitals.bloodPressureDiastolic) {
      vitals.bloodPressureSystolic = null
      vitals.bloodPressureDiastolic = null
      pushWarning(warnings, 'مقدار فشار خون نامعتبر بود (سیستولیک باید بیشتر از دیاستولیک باشد) و حذف شد.')
    }
  }

  const hasMeasurement = SCRIBE_VITAL_KEYS.some((key) => vitals[key] !== null)
  return {
    ...draft,
    vitals: hasMeasurement ? vitals : null,
    warnings: warnings.slice(0, 20),
  }
}

export function hasVitalMeasurements(vitals: ScribeVitalsDraft | null | undefined): boolean {
  if (!vitals) return false
  return SCRIBE_VITAL_KEYS.some((key) => vitals[key] !== null)
}

/**
 * Returns a warning when the STT provider detected a different language than
 * the one requested. Whisper reports names such as "persian" or codes like "fa".
 */
export function detectLanguageMismatch(
  requestedLanguage: string,
  detectedLanguage: string | null | undefined,
): string | null {
  if (!detectedLanguage) return null
  const requested = requestedLanguage.trim().toLowerCase()
  if (!requested || requested === 'auto') return null
  const detected = detectedLanguage.trim().toLowerCase()
  const matches =
    detected === requested ||
    detected.startsWith(`${requested}-`) ||
    detected.split(/[-_]/)[0] === requested ||
    (requested === 'fa' && /(persian|farsi|\bfa\b)/i.test(detected)) ||
    (requested === 'en' && /(english|\ben\b)/i.test(detected))
  if (matches) return null
  return `زبان تشخیص‌داده‌شده توسط سرویس رونویسی (${detectedLanguage}) با زبان درخواستی (${requestedLanguage}) متفاوت است؛ لطفاً متن را با دقت بازبینی کنید.`
}

export function finalizeScribeDraft(
  draft: ScribeDraft,
  options: {
    icdLookup: IcdLookup
    requestedLanguage: string
    detectedLanguage?: string | null
  },
): ScribeDraft {
  const normalized = normalizeDraftVitals(draft)
  const resolved = resolveDraftIcdCodes(normalized, options.icdLookup)
  const mismatch = detectLanguageMismatch(options.requestedLanguage, options.detectedLanguage)
  if (mismatch) {
    resolved.draft = {
      ...resolved.draft,
      warnings: [mismatch, ...resolved.draft.warnings].slice(0, 20),
    }
  }
  return resolved.draft
}

/* ─────────────────────────── Approval planning ─────────────────────────── */

export interface ExistingVisitClinicalState {
  chiefComplaint: string | null
  historyOfPresentIllness: string | null
  symptoms: string | null
  examination: string | null
  findings: string | null
  assessment: string | null
  plan: string | null
  nextVisitDate: Date | string | null
}

export interface PlannedVitalsCreate {
  bloodPressureSystolic: number | null
  bloodPressureDiastolic: number | null
  heartRate: number | null
  respiratoryRate: number | null
  temperatureCelsius: number | null
  oxygenSaturation: number | null
  weightKg: number | null
  heightCm: number | null
  bmi: number | null
  painScore: number | null
  notes: string | null
}

export interface PlannedDiagnosisCreate {
  icdCode: string | null
  description: string
  diagnosisType: 'preliminary' | 'final' | 'secondary'
  certainty: 'provisional' | 'confirmed' | 'ruled_out'
  notes: string | null
}

export interface VisitApprovalPlan {
  visitUpdates: Record<string, string | Date>
  skippedFields: string[]
  resetReminder: boolean
  vitalsCreate: PlannedVitalsCreate | null
  diagnosisCreates: PlannedDiagnosisCreate[]
}

const DIAGNOSIS_STATUS_MAP: Record<
  string,
  { diagnosisType: PlannedDiagnosisCreate['diagnosisType']; certainty: PlannedDiagnosisCreate['certainty'] }
> = {
  confirmed: { diagnosisType: 'final', certainty: 'confirmed' },
  suspected: { diagnosisType: 'preliminary', certainty: 'provisional' },
  differential: { diagnosisType: 'secondary', certainty: 'provisional' },
  historical: { diagnosisType: 'secondary', certainty: 'confirmed' },
}

function toLocalDateOnly(value: Date | string): string {
  if (value instanceof Date) {
    const year = value.getFullYear()
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const day = String(value.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (match) return `${match[1]}-${match[2]}-${match[3]}`
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? '' : toLocalDateOnly(parsed)
}

function parseLocalDateOnly(dateOnly: string): Date {
  const [year, month, day] = dateOnly.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function roundTo1(value: number): number {
  return Math.round(value * 10) / 10
}

/**
 * Pure planning step for approval. It decides what would be written, without
 * touching the database, so skip/no-overwrite semantics are easy to unit test.
 *
 * Existing non-empty visit fields are never replaced unless the clinician
 * explicitly opts in with `overwriteExistingFields`.
 */
export function planVisitApproval(
  draft: ScribeDraft,
  existing: ExistingVisitClinicalState,
  options: ApproveScribeOptions,
): VisitApprovalPlan {
  const visitUpdates: Record<string, string | Date> = {}
  const skippedFields: string[] = []

  if (options.applySoap) {
    for (const field of SCRIBE_SOAP_FIELD_KEYS) {
      const text = draft.soap[field]?.text?.trim() ?? ''
      if (!text) continue
      const existingValue = (existing[field] ?? '').trim()
      if (existingValue) {
        if (existingValue === text) continue
        if (!options.overwriteExistingFields) {
          skippedFields.push(field)
          continue
        }
      }
      visitUpdates[field] = text
    }
  }

  let vitalsCreate: PlannedVitalsCreate | null = null
  if (options.applyVitals && draft.vitals) {
    const vitals = normalizeDraftVitals({ ...draft, warnings: [] }).vitals
    if (vitals && hasVitalMeasurements(vitals)) {
      const weightKg = vitals.weightKg
      const heightCm = vitals.heightCm
      const bmi = calculateBmi(weightKg, heightCm)
      vitalsCreate = {
        bloodPressureSystolic: vitals.bloodPressureSystolic,
        bloodPressureDiastolic: vitals.bloodPressureDiastolic,
        heartRate: vitals.heartRate,
        respiratoryRate: vitals.respiratoryRate,
        temperatureCelsius:
          vitals.temperatureCelsius === null ? null : roundTo1(vitals.temperatureCelsius),
        oxygenSaturation: vitals.oxygenSaturation,
        weightKg,
        heightCm,
        bmi,
        painScore: vitals.painScore,
        notes: vitals.notes?.trim() || null,
      }
    }
  }

  const diagnosisCreates: PlannedDiagnosisCreate[] = []
  if (options.applyDiagnoses) {
    const seen = new Set<string>()
    for (const diagnosis of draft.diagnoses) {
      const description = diagnosis.description.trim()
      if (!description) continue
      const icdCode = diagnosis.icdCode?.trim().toUpperCase() || null
      const key = `${icdCode ?? ''}|${description.toLowerCase()}`
      if (seen.has(key)) continue
      seen.add(key)

      const mapping = DIAGNOSIS_STATUS_MAP[diagnosis.clinicalStatus] ?? DIAGNOSIS_STATUS_MAP.suspected
      const rawNotes = diagnosis.notes?.trim() || null
      const notes =
        diagnosis.clinicalStatus === 'historical'
          ? rawNotes
            ? `سابقه: ${rawNotes}`
            : 'سابقه بیماری قبلی'
          : rawNotes

      diagnosisCreates.push({
        icdCode,
        description: description.slice(0, 500),
        diagnosisType: mapping.diagnosisType,
        certainty: mapping.certainty,
        notes,
      })
    }
  }

  let resetReminder = false
  const followUpDate = draft.followUp?.nextVisitDate
  if (options.applyFollowUpDate && followUpDate) {
    const existingDate = existing.nextVisitDate ? toLocalDateOnly(existing.nextVisitDate) : ''
    if (existingDate === followUpDate) {
      // Already scheduled for that day; nothing to change.
    } else if (existingDate && !options.overwriteExistingFields) {
      skippedFields.push('nextVisitDate')
    } else {
      visitUpdates.nextVisitDate = parseLocalDateOnly(followUpDate)
      resetReminder = true
    }
  }

  return { visitUpdates, skippedFields, resetReminder, vitalsCreate, diagnosisCreates }
}
