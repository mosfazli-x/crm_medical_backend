import type { DB } from '../../db/client'
import {
  allergies,
  drugAliases,
  drugInteractions,
  patients,
  prescriptions,
} from '../../db/schema'
import { and, asc, eq } from 'drizzle-orm'
import { NotFoundError } from '../../shared/errors'
import { DRUG_ALIASES, DRUG_INTERACTIONS } from './prescription-safety.seed'

export type AlertSeverity = 'minor' | 'moderate' | 'major' | 'contraindicated'

export interface SafetyAlert {
  kind: 'allergy' | 'interaction' | 'duplicate'
  severity: AlertSeverity
  title: string
  detail: string
  recommendation?: string | null
  /** The allergen or co-medication the alert was raised against. */
  against?: string | null
}

export interface SafetyCheckResult {
  medication: string
  normalized: string
  generic: string
  alerts: SafetyAlert[]
  highestSeverity: AlertSeverity | null
  /** Contraindicated combinations and severe allergies must not be prescribed. */
  blocked: boolean
  /** Major alerts need an explicit acknowledgement before saving. */
  requiresAcknowledgement: boolean
}

const SEVERITY_RANK: Record<AlertSeverity, number> = {
  minor: 0,
  moderate: 1,
  major: 2,
  contraindicated: 3,
}

const UNIT_PATTERN =
  /\b(mg|mcg|g|gr|ml|cc|iu|unit|units|tab|tabs|tablet|tablets|caps?|capsule|capsules|vial|amp|ampoule|syrup|susp|suspension|drops?|puff|puffs|spray|cream|ointment|supp|suppository|sr|xr|cr|od|bd|tds|qid)\b/g

/**
 * Persian/Iranian prescriptions are written with Persian digits and Persian
 * dosage words (`۵ میلی‌گرم`, `۲ عدد قرص`). Both must be stripped, otherwise
 * the drug name never matches the interaction table.
 */
const PERSIAN_UNIT_PATTERN =
  /(میلی\s*گرم|میلی\s*لیتر|میلی\s*گرمی|سی\s*سی|میکروگرم|گرم|واحد|عدد|قرص|کپسول|آمپول|ویال|شیاف|پماد|کرم|قطره|اسپری|پاف|بسته|قوطی|تزریق|خوراکی|موضعی)/g

/** Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII. */
function toAsciiDigits(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
}

/**
 * Reduces a free-text medication entry to comparable words:
 * lower-case, dose numbers and dosage units stripped, punctuation removed.
 */
export function normalizeDrugName(name: string): string {
  if (!name) return ''
  return toAsciiDigits(name.toLowerCase())
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[\u200C\u200F\u200E]/g, ' ')
    .replace(/[0-9]+([.,/][0-9]+)?/g, ' ')
    .replace(PERSIAN_UNIT_PATTERN, ' ')
    .replace(UNIT_PATTERN, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** True when two normalised drug names refer to the same substance. */
export function drugNamesMatch(a: string, b: string): boolean {
  if (!a || !b) return false
  if (a === b) return true
  if (a.length >= 4 && b.includes(a)) return true
  if (b.length >= 4 && a.includes(b)) return true

  const tokensA = a.split(' ').filter((token) => token.length >= 4)
  const tokensB = b.split(' ').filter((token) => token.length >= 4)
  return tokensA.some((token) => tokensB.includes(token))
}

/**
 * Resolves an alias / brand name / Persian transliteration to its canonical
 * generic name. Falls back to the normalised input when no alias matches, so
 * English generic names keep working without an entry.
 *
 * Longest matching alias wins, which matters when one brand name is a prefix
 * of another.
 */
export function canonicalizeDrugName(
  normalized: string,
  aliases: Array<{ alias: string; genericName: string }>,
): string {
  if (!normalized) return ''

  let best: { generic: string; length: number } | null = null
  for (const entry of aliases) {
    if (!entry.alias) continue
    const hit =
      normalized === entry.alias ||
      (entry.alias.length >= 3 && normalized.includes(entry.alias))
    if (!hit) continue
    if (!best || entry.alias.length > best.length) {
      best = { generic: entry.genericName, length: entry.alias.length }
    }
  }

  return best ? best.generic : normalized
}

function allergySeverityToAlert(severity: string | null | undefined): AlertSeverity {
  const value = (severity || '').trim()
  if (value === 'شدید' || value.toLowerCase() === 'severe') return 'contraindicated'
  if (value === 'متوسط' || value.toLowerCase() === 'moderate') return 'major'
  return 'moderate'
}

export class PrescriptionSafetyService {
  constructor(private db: DB) {}

  /** Loads the bundled interaction pairs and drug aliases. Idempotent. */
  async ensureDefaults(): Promise<{ interactions: number; aliases: number }> {
    if (DRUG_INTERACTIONS.length > 0) {
      await this.db
        .insert(drugInteractions)
        .values(
          DRUG_INTERACTIONS.map((entry) => ({
            drugA: normalizeDrugName(entry.drugA),
            drugB: normalizeDrugName(entry.drugB),
            severity: entry.severity,
            description: entry.description,
            recommendation: entry.recommendation ?? null,
          })),
        )
        .onConflictDoNothing()
    }

    if (DRUG_ALIASES.length > 0) {
      await this.db
        .insert(drugAliases)
        .values(
          DRUG_ALIASES.map((entry) => ({
            alias: normalizeDrugName(entry.alias),
            genericName: normalizeDrugName(entry.generic),
          })),
        )
        .onConflictDoNothing()
    }

    return { interactions: DRUG_INTERACTIONS.length, aliases: DRUG_ALIASES.length }
  }

  async listInteractions() {
    return this.db
      .select()
      .from(drugInteractions)
      .where(eq(drugInteractions.isActive, true))
      .orderBy(asc(drugInteractions.drugA), asc(drugInteractions.drugB))
  }

  /**
   * Full pre-prescription safety review: allergy cross-check, duplicate
   * therapy against currently active prescriptions, and pairwise interaction
   * screening. Never writes anything.
   */
  async check(
    patientId: string,
    medicationName: string,
    options: { excludePrescriptionId?: string | null } = {},
  ): Promise<SafetyCheckResult> {
    const [patient] = await this.db
      .select({ id: patients.id, isDeleted: patients.isDeleted })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1)

    if (!patient || patient.isDeleted) throw new NotFoundError('Patient')

    const normalized = normalizeDrugName(medicationName)
    const aliases = await this.db
      .select({ alias: drugAliases.alias, genericName: drugAliases.genericName })
      .from(drugAliases)

    const generic = canonicalizeDrugName(normalized, aliases)
    const alerts: SafetyAlert[] = []

    /* 1. Allergy cross-check */
    const patientAllergies = await this.db
      .select({ substance: allergies.substance, severity: allergies.severity })
      .from(allergies)
      .where(eq(allergies.patientId, patientId))

    for (const allergy of patientAllergies) {
      const allergen = normalizeDrugName(allergy.substance || '')
      if (!allergen) continue
      if (!drugNamesMatch(allergen, normalized) && !drugNamesMatch(allergen, generic)) continue

      alerts.push({
        kind: 'allergy',
        severity: allergySeverityToAlert(allergy.severity),
        title: 'حساسیت ثبت‌شده بیمار',
        detail: `بیمار به «${allergy.substance}» حساسیت دارد (شدت: ${allergy.severity || 'نامشخص'}).`,
        recommendation: 'داروی جایگزین انتخاب شود؛ در صورت اصرار، سابقه حساسیت بازبینی شود.',
        against: allergy.substance,
      })
    }

    /* 2. Duplicate active therapy */
    const activeRows = await this.db
      .select({ id: prescriptions.id, medicationName: prescriptions.medicationName })
      .from(prescriptions)
      .where(and(eq(prescriptions.patientId, patientId), eq(prescriptions.isActive, true)))

    const active = activeRows.filter((row) => row.id !== options.excludePrescriptionId)

    for (const row of active) {
      const existingNormalized = normalizeDrugName(row.medicationName)
      const existingGeneric = canonicalizeDrugName(existingNormalized, aliases)
      if (!drugNamesMatch(existingNormalized, normalized) && !drugNamesMatch(existingGeneric, generic)) {
        continue
      }
      alerts.push({
        kind: 'duplicate',
        severity: 'moderate',
        title: 'داروی مشابه در حال مصرف است',
        detail: `«${row.medicationName}» در داروهای فعال بیمار وجود دارد.`,
        recommendation: 'در صورت نیاز به ادامه، داروی قبلی قطع یا دوز بازبینی شود.',
        against: row.medicationName,
      })
    }

    /* 3. Pairwise interaction screening */
    const interactions = await this.db
      .select({
        drugA: drugInteractions.drugA,
        drugB: drugInteractions.drugB,
        severity: drugInteractions.severity,
        description: drugInteractions.description,
        recommendation: drugInteractions.recommendation,
      })
      .from(drugInteractions)
      .where(eq(drugInteractions.isActive, true))

    for (const interaction of interactions) {
      const a = interaction.drugA
      const b = interaction.drugB

      const newMatchesA = drugNamesMatch(a, normalized) || drugNamesMatch(a, generic)
      const newMatchesB = drugNamesMatch(b, normalized) || drugNamesMatch(b, generic)
      if (!newMatchesA && !newMatchesB) continue

      const counterpart = newMatchesA ? b : a
      const conflicting = active.find((row) => {
        const otherNormalized = normalizeDrugName(row.medicationName)
        const otherGeneric = canonicalizeDrugName(otherNormalized, aliases)
        return drugNamesMatch(counterpart, otherNormalized) || drugNamesMatch(counterpart, otherGeneric)
      })

      if (!conflicting) continue

      alerts.push({
        kind: 'interaction',
        severity: interaction.severity as AlertSeverity,
        title: 'تداخل دارویی',
        detail: `${interaction.description} (با «${conflicting.medicationName}»)`,
        recommendation: interaction.recommendation,
        against: conflicting.medicationName,
      })
    }

    const deduped = dedupeAlerts(alerts)
    const highestSeverity = deduped.reduce<AlertSeverity | null>((highest, alert) => {
      if (!highest) return alert.severity
      return SEVERITY_RANK[alert.severity] > SEVERITY_RANK[highest] ? alert.severity : highest
    }, null)

    return {
      medication: medicationName,
      normalized,
      generic,
      alerts: deduped,
      highestSeverity,
      blocked: deduped.some((alert) => alert.severity === 'contraindicated'),
      requiresAcknowledgement: deduped.some((alert) => alert.severity === 'major'),
    }
  }
}

function dedupeAlerts(alerts: SafetyAlert[]): SafetyAlert[] {
  const seen = new Map<string, SafetyAlert>()
  for (const alert of alerts) {
    const key = `${alert.kind}:${alert.against ?? ''}`
    const existing = seen.get(key)
    if (!existing || SEVERITY_RANK[alert.severity] > SEVERITY_RANK[existing.severity]) {
      seen.set(key, alert)
    }
  }
  return [...seen.values()].sort(
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity],
  )
}
