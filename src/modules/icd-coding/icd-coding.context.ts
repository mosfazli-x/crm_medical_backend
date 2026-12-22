import { and, desc, eq, isNotNull } from 'drizzle-orm'
import type { DB } from '../../db/client'
import { patients, pregnancies, visitDiagnoses, visits } from '../../db/schema'
import { NotFoundError, ValidationError } from '../../shared/errors'

export type IcdPregnancyStatus = 'pregnant' | 'not_pregnant' | 'unknown'
export type IcdTrimester = 1 | 2 | 3

export interface IcdCodingContext {
  visitId: string | null
  visitType: string | null
  pregnancyStatus: IcdPregnancyStatus | null
  gestationalAgeWeeks: number | null
  gestationalAgeDays: number | null
  trimester: IcdTrimester | null
  /** Recent diagnosis descriptions, de-identified-ish context for the ranking model only. */
  recentDiagnoses: string[]
  contextSources: {
    visit: boolean
    pregnancy: boolean
    recentDiagnoses: boolean
  }
}

export interface IcdContextInput {
  patientId?: string | null
  visitId?: string | null
  pregnancyStatus?: IcdPregnancyStatus | null
  gestationalAgeWeeks?: number | null
  gestationalAgeDays?: number | null
}

const ACTIVE_PREGNANCY_STATUSES = new Set(['current', 'active', 'ongoing', 'pregnant'])
const DAY_MS = 86_400_000
const MAX_GESTATIONAL_DAYS = 45 * 7

/** Derives trimester only when gestational age is actually known. */
export function computeTrimester(weeks: number | null | undefined): IcdTrimester | null {
  if (weeks === null || weeks === undefined || !Number.isFinite(weeks) || weeks < 0) return null
  if (weeks < 14) return 1
  if (weeks < 28) return 2
  return 3
}

function utcDateOnlyMs(value: Date | string | null | undefined): number | null {
  if (value === null || value === undefined) return null
  const iso = value instanceof Date ? value.toISOString() : String(value)
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  return Number.isFinite(ms) ? ms : null
}

function gaFromTotalDays(totalDays: number | null): { weeks: number; days: number } | null {
  if (totalDays === null || !Number.isFinite(totalDays)) return null
  if (totalDays < 0 || totalDays > MAX_GESTATIONAL_DAYS) return null
  return { weeks: Math.floor(totalDays / 7), days: totalDays % 7 }
}

/** Gestational age from LMP at a reference date (0–45 completed weeks only). */
export function computeGaFromLmp(
  lmp: Date | string | null | undefined,
  reference: Date | string,
): { weeks: number; days: number } | null {
  const lmpMs = utcDateOnlyMs(lmp)
  const refMs = utcDateOnlyMs(reference)
  if (lmpMs === null || refMs === null) return null
  return gaFromTotalDays(Math.floor((refMs - lmpMs) / DAY_MS))
}

/** Gestational age from EDD at a reference date (EDD = LMP + 280 days). */
export function computeGaFromEdd(
  edd: Date | string | null | undefined,
  reference: Date | string,
): { weeks: number; days: number } | null {
  const eddMs = utcDateOnlyMs(edd)
  const refMs = utcDateOnlyMs(reference)
  if (eddMs === null || refMs === null) return null
  const daysUntilEdd = Math.floor((eddMs - refMs) / DAY_MS)
  return gaFromTotalDays(280 - daysUntilEdd)
}

function cleanContextText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  return cleaned.slice(0, maxLength)
}

async function assertPatientExists(db: DB, patientId: string) {
  const [patient] = await db
    .select({ id: patients.id, isDeleted: patients.isDeleted })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1)
  if (!patient || patient.isDeleted) throw new NotFoundError('Patient')
}

/**
 * Collects the minimal, bounded clinical context needed for coding. Never
 * guesses a pregnancy status or gestational age: missing data stays null /
 * `unknown`, and a visit must belong to the patient when both are supplied.
 */
export async function buildIcdCodingContext(
  db: DB,
  input: IcdContextInput,
  now: Date = new Date(),
): Promise<IcdCodingContext> {
  let patientId = input.patientId ?? null
  let visitId: string | null = null
  let visitType: string | null = null
  let visitReference: Date | string = now
  let hasVisit = false

  if (input.patientId) await assertPatientExists(db, input.patientId)

  if (input.visitId) {
    const [visit] = await db
      .select({
        id: visits.id,
        patientId: visits.patientId,
        visitType: visits.visitType,
        visitDate: visits.visitDate,
      })
      .from(visits)
      .where(eq(visits.id, input.visitId))
      .limit(1)
    if (!visit) throw new NotFoundError('Visit')
    if (patientId && visit.patientId !== patientId) {
      throw new ValidationError('ویزیت انتخابی به این بیمار تعلق ندارد')
    }
    if (!patientId) {
      patientId = visit.patientId
      await assertPatientExists(db, patientId)
    }
    visitId = visit.id
    visitType = cleanContextText(visit.visitType, 50)
    visitReference = visit.visitDate || now
    hasVisit = true
  }

  let autoStatus: IcdPregnancyStatus | null = null
  let activePregnancy: {
    status: string
    lmp: string | null
    edd: string | null
    gestationalAgeWeeks: number | null
    gestationalAgeDays: number | null
  } | null = null
  let recentDiagnoses: string[] = []

  if (patientId) {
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

    activePregnancy =
      pregnancyRows.find((row) =>
        ACTIVE_PREGNANCY_STATUSES.has((row.status || '').trim().toLowerCase()),
      ) ?? null
    autoStatus = activePregnancy ? 'pregnant' : 'unknown'

    const diagnosisRows = await db
      .select({ description: visitDiagnoses.description })
      .from(visitDiagnoses)
      .where(and(eq(visitDiagnoses.patientId, patientId), isNotNull(visitDiagnoses.description)))
      .orderBy(desc(visitDiagnoses.diagnosedAt))
      .limit(5)

    recentDiagnoses = diagnosisRows
      .map((row) => cleanContextText(row.description, 160))
      .filter((item): item is string => Boolean(item))
  }

  const explicitStatus = input.pregnancyStatus ?? null
  const effectiveStatus: IcdPregnancyStatus | null =
    explicitStatus ?? autoStatus
  const autoPregnancyContext =
    effectiveStatus === 'pregnant' && activePregnancy ? activePregnancy : null

  let gaWeeks: number | null = null
  let gaDays: number | null = null

  if (input.gestationalAgeWeeks !== undefined && input.gestationalAgeWeeks !== null) {
    gaWeeks = input.gestationalAgeWeeks
    gaDays = input.gestationalAgeDays ?? 0
  } else if (autoPregnancyContext) {
    if (autoPregnancyContext.gestationalAgeWeeks !== null) {
      gaWeeks = autoPregnancyContext.gestationalAgeWeeks
      gaDays = autoPregnancyContext.gestationalAgeDays ?? 0
    } else {
      const derived =
        computeGaFromLmp(autoPregnancyContext.lmp, visitReference) ??
        computeGaFromEdd(autoPregnancyContext.edd, visitReference)
      if (derived) {
        gaWeeks = derived.weeks
        gaDays = derived.days
      }
    }
  }

  const hasPregnancyContext =
    input.pregnancyStatus !== undefined && input.pregnancyStatus !== null
      ? true
      : Boolean(activePregnancy) || gaWeeks !== null

  return {
    visitId,
    visitType,
    pregnancyStatus: effectiveStatus,
    gestationalAgeWeeks: gaWeeks,
    gestationalAgeDays: gaDays,
    trimester: computeTrimester(gaWeeks),
    recentDiagnoses,
    contextSources: {
      visit: hasVisit,
      pregnancy: hasPregnancyContext,
      recentDiagnoses: recentDiagnoses.length > 0,
    },
  }
}
