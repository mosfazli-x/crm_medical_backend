import { and, desc, eq, isNotNull } from 'drizzle-orm'
import type { DB } from '../../db/client'
import { patients, pregnancies, visitDiagnoses } from '../../db/schema'
import { NotFoundError } from '../../shared/errors'
import {
  computeGaFromEdd,
  computeGaFromLmp,
  computeTrimester,
} from '../icd-coding/icd-coding.context'
import type {
  LabIntelligenceContext,
  LabPregnancyStatus,
  LabTrimester,
} from './lab-intelligence.types'

export interface LabContextInput {
  pregnancyStatus?: LabPregnancyStatus | null
  gestationalAgeWeeks?: number | null
  gestationalAgeDays?: number | null
  referenceDate?: string | null
}

const ACTIVE_PREGNANCY_STATUSES = new Set(['current', 'active', 'ongoing', 'pregnant'])

function cleanContextText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  return cleaned.slice(0, maxLength)
}

function normalizeReferenceDate(value: string | null | undefined, fallback: Date): string {
  if (value) {
    const trimmed = value.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
    const parsed = new Date(trimmed)
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  }
  return fallback.toISOString().slice(0, 10)
}

export async function buildLabIntelligenceContext(
  db: DB,
  patientId: string,
  input: LabContextInput = {},
  now: Date = new Date(),
): Promise<LabIntelligenceContext> {
  const [patient] = await db
    .select({ id: patients.id, isDeleted: patients.isDeleted })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1)
  if (!patient || patient.isDeleted) throw new NotFoundError('Patient')

  const referenceDate = normalizeReferenceDate(input.referenceDate, now)

  const pregnancyRows = await db
    .select({
      status: pregnancies.status,
      lmp: pregnancies.lmp,
      edd: pregnancies.edd,
      gestationalAgeWeeks: pregnancies.gestationalAgeWeeks,
      gestationalAgeDays: pregnancies.gestationalAgeDays,
    })
    .from(pregnancies)
    .where(eq(pregnancies.patientId, patientId))
    .orderBy(desc(pregnancies.createdAt))
    .limit(10)

  const activePregnancy =
    pregnancyRows.find((row) =>
      ACTIVE_PREGNANCY_STATUSES.has((row.status || '').trim().toLowerCase()),
    ) ?? null

  const explicitStatus = input.pregnancyStatus ?? null
  const pregnancyStatus: LabPregnancyStatus = explicitStatus ?? (activePregnancy ? 'pregnant' : 'unknown')
  const pregnancyStatusSource: LabIntelligenceContext['pregnancyStatusSource'] =
    explicitStatus ? 'explicit' : activePregnancy ? 'record' : 'none'

  let gestationalAgeWeeks: number | null = null
  let gestationalAgeDays: number | null = null

  if (input.gestationalAgeWeeks !== undefined && input.gestationalAgeWeeks !== null) {
    gestationalAgeWeeks = input.gestationalAgeWeeks
    gestationalAgeDays = input.gestationalAgeDays ?? 0
  } else if (pregnancyStatus === 'pregnant' && activePregnancy) {
    if (activePregnancy.gestationalAgeWeeks !== null) {
      gestationalAgeWeeks = activePregnancy.gestationalAgeWeeks
      gestationalAgeDays = activePregnancy.gestationalAgeDays ?? 0
    } else {
      const derived =
        computeGaFromLmp(activePregnancy.lmp, referenceDate) ??
        computeGaFromEdd(activePregnancy.edd, referenceDate)
      if (derived) {
        gestationalAgeWeeks = derived.weeks
        gestationalAgeDays = derived.days
      }
    }
  }

  const trimester: LabTrimester | null =
    pregnancyStatus === 'pregnant' ? computeTrimester(gestationalAgeWeeks) : null

  const diagnosisRows = await db
    .select({ description: visitDiagnoses.description })
    .from(visitDiagnoses)
    .where(and(eq(visitDiagnoses.patientId, patientId), isNotNull(visitDiagnoses.description)))
    .orderBy(desc(visitDiagnoses.diagnosedAt))
    .limit(8)

  const recentDiagnoses = diagnosisRows
    .map((row) => cleanContextText(row.description, 160))
    .filter((item): item is string => Boolean(item))

  return {
    pregnancyStatus,
    pregnancyStatusSource,
    gestationalAgeWeeks,
    gestationalAgeDays,
    trimester,
    referenceDate,
    recentDiagnoses,
  }
}
