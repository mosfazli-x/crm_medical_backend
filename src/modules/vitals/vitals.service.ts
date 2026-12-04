import type { DB } from '../../db/client'
import { patients, users, vitalSigns } from '../../db/schema'
import { and, desc, eq, gte, lte } from 'drizzle-orm'
import { NotFoundError } from '../../shared/errors'
import type {
  CreateVitalSignsDto,
  UpdateVitalSignsDto,
  VitalsListQueryDto,
  VitalsTrendQueryDto,
} from './vitals.schema'

/** Clinical reference bands used to flag out-of-range readings in the UI. */
const ABNORMAL_RULES: Record<string, { low?: number; high?: number }> = {
  bloodPressureSystolic: { low: 90, high: 140 },
  bloodPressureDiastolic: { low: 60, high: 90 },
  heartRate: { low: 60, high: 100 },
  respiratoryRate: { low: 12, high: 20 },
  temperatureCelsius: { low: 36.1, high: 37.2 },
  oxygenSaturation: { low: 95 },
  bmi: { low: 18.5, high: 24.9 },
}

export function calculateBmi(weightKg?: number | null, heightCm?: number | null): number | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null
  const heightM = heightCm / 100
  const bmi = weightKg / (heightM * heightM)
  if (!Number.isFinite(bmi)) return null
  return Math.round(bmi * 100) / 100
}

export class VitalsService {
  constructor(private db: DB) {}

  async create(dto: CreateVitalSignsDto, userId?: string) {
    await this.assertPatient(dto.patientId)

    const weight = dto.weightKg ?? null
    const height = dto.heightCm ?? null
    const bmi = calculateBmi(weight, height)

    const [row] = await this.db
      .insert(vitalSigns)
      .values({
        patientId: dto.patientId,
        visitId: dto.visitId || null,
        recordedAt: dto.recordedAt ? new Date(dto.recordedAt) : new Date(),
        bloodPressureSystolic: dto.bloodPressureSystolic ?? null,
        bloodPressureDiastolic: dto.bloodPressureDiastolic ?? null,
        heartRate: dto.heartRate ?? null,
        respiratoryRate: dto.respiratoryRate ?? null,
        temperatureCelsius:
          dto.temperatureCelsius === undefined || dto.temperatureCelsius === null
            ? null
            : String(dto.temperatureCelsius),
        oxygenSaturation: dto.oxygenSaturation ?? null,
        weightKg: weight === null ? null : String(weight),
        heightCm: height === null ? null : String(height),
        bmi: bmi === null ? null : String(bmi),
        painScore: dto.painScore ?? null,
        notes: dto.notes || null,
        recordedById: userId ?? null,
      })
      .returning()

    return this.decorate(row)
  }

  async update(id: string, dto: UpdateVitalSignsDto) {
    const existing = await this.getRaw(id)

    const updates: Record<string, unknown> = {}

    if (dto.visitId !== undefined) updates.visitId = dto.visitId
    if (dto.recordedAt !== undefined) updates.recordedAt = new Date(dto.recordedAt)
    if (dto.bloodPressureSystolic !== undefined) updates.bloodPressureSystolic = dto.bloodPressureSystolic
    if (dto.bloodPressureDiastolic !== undefined) updates.bloodPressureDiastolic = dto.bloodPressureDiastolic
    if (dto.heartRate !== undefined) updates.heartRate = dto.heartRate
    if (dto.respiratoryRate !== undefined) updates.respiratoryRate = dto.respiratoryRate
    if (dto.temperatureCelsius !== undefined) {
      updates.temperatureCelsius =
        dto.temperatureCelsius === null ? null : String(dto.temperatureCelsius)
    }
    if (dto.oxygenSaturation !== undefined) updates.oxygenSaturation = dto.oxygenSaturation
    if (dto.weightKg !== undefined) updates.weightKg = dto.weightKg === null ? null : String(dto.weightKg)
    if (dto.heightCm !== undefined) updates.heightCm = dto.heightCm === null ? null : String(dto.heightCm)
    if (dto.painScore !== undefined) updates.painScore = dto.painScore
    if (dto.notes !== undefined) updates.notes = dto.notes

    // Recompute BMI whenever either component changes.
    if (dto.weightKg !== undefined || dto.heightCm !== undefined) {
      const weight = dto.weightKg !== undefined ? dto.weightKg : Number(existing.weightKg)
      const height = dto.heightCm !== undefined ? dto.heightCm : Number(existing.heightCm)
      const bmi = calculateBmi(weight, height)
      updates.bmi = bmi === null ? null : String(bmi)
    }

    if (Object.keys(updates).length === 0) return this.decorate(existing)

    const [row] = await this.db
      .update(vitalSigns)
      .set(updates)
      .where(eq(vitalSigns.id, id))
      .returning()

    if (!row) throw new NotFoundError('Vital signs record')
    return this.decorate(row)
  }

  async delete(id: string) {
    const [row] = await this.db.delete(vitalSigns).where(eq(vitalSigns.id, id)).returning()
    if (!row) throw new NotFoundError('Vital signs record')
    return row
  }

  async listByPatient(patientId: string, query: VitalsListQueryDto) {
    const conditions: any[] = [eq(vitalSigns.patientId, patientId)]
    if (query.from) conditions.push(gte(vitalSigns.recordedAt, new Date(`${query.from}T00:00:00`)))
    if (query.to) conditions.push(lte(vitalSigns.recordedAt, new Date(`${query.to}T23:59:59`)))

    const rows = await this.db
      .select({
        id: vitalSigns.id,
        patientId: vitalSigns.patientId,
        visitId: vitalSigns.visitId,
        recordedAt: vitalSigns.recordedAt,
        bloodPressureSystolic: vitalSigns.bloodPressureSystolic,
        bloodPressureDiastolic: vitalSigns.bloodPressureDiastolic,
        heartRate: vitalSigns.heartRate,
        respiratoryRate: vitalSigns.respiratoryRate,
        temperatureCelsius: vitalSigns.temperatureCelsius,
        oxygenSaturation: vitalSigns.oxygenSaturation,
        weightKg: vitalSigns.weightKg,
        heightCm: vitalSigns.heightCm,
        bmi: vitalSigns.bmi,
        painScore: vitalSigns.painScore,
        notes: vitalSigns.notes,
        recordedByName: users.fullName,
      })
      .from(vitalSigns)
      .leftJoin(users, eq(vitalSigns.recordedById, users.id))
      .where(and(...conditions))
      .orderBy(desc(vitalSigns.recordedAt))
      .limit(query.limit)

    return rows.map((row) => this.decorate(row))
  }

  async getById(id: string) {
    const row = await this.getRaw(id)
    return this.decorate(row)
  }

  async getLatest(patientId: string) {
    const [row] = await this.db
      .select()
      .from(vitalSigns)
      .where(eq(vitalSigns.patientId, patientId))
      .orderBy(desc(vitalSigns.recordedAt))
      .limit(1)

    return row ? this.decorate(row) : null
  }

  /** Time series for one metric, oldest first, for trend charts. */
  async getTrend(patientId: string, query: VitalsTrendQueryDto) {
    const metricColumns = {
      bloodPressureSystolic: vitalSigns.bloodPressureSystolic,
      bloodPressureDiastolic: vitalSigns.bloodPressureDiastolic,
      heartRate: vitalSigns.heartRate,
      respiratoryRate: vitalSigns.respiratoryRate,
      temperatureCelsius: vitalSigns.temperatureCelsius,
      oxygenSaturation: vitalSigns.oxygenSaturation,
      weightKg: vitalSigns.weightKg,
      bmi: vitalSigns.bmi,
      painScore: vitalSigns.painScore,
    } as const

    const column = metricColumns[query.metric]

    const rows = await this.db
      .select({
        recordedAt: vitalSigns.recordedAt,
        value: column,
      })
      .from(vitalSigns)
      .where(eq(vitalSigns.patientId, patientId))
      .orderBy(desc(vitalSigns.recordedAt))
      .limit(query.limit)

    return rows
      .map((row) => ({
        recordedAt: row.recordedAt,
        value: row.value === null ? null : Number(row.value),
      }))
      .filter((row): row is { recordedAt: Date; value: number } =>
        row.value !== null && !Number.isNaN(row.value))
      .reverse()
  }

  /* ─────────────────────────── Internals ─────────────────────────── */

  private async getRaw(id: string) {
    const [row] = await this.db.select().from(vitalSigns).where(eq(vitalSigns.id, id)).limit(1)
    if (!row) throw new NotFoundError('Vital signs record')
    return row
  }

  private async assertPatient(patientId: string) {
    const [patient] = await this.db
      .select({ id: patients.id, isDeleted: patients.isDeleted })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1)
    if (!patient || patient.isDeleted) throw new NotFoundError('Patient')
  }

  /** Adds numeric copies plus abnormality flags so the client stays dumb. */
  private decorate<T extends Record<string, any>>(row: T) {
    const numeric = {
      ...row,
      temperatureCelsius: toNumber(row.temperatureCelsius),
      weightKg: toNumber(row.weightKg),
      heightCm: toNumber(row.heightCm),
      bmi: toNumber(row.bmi),
    }

    const flags: string[] = []
    for (const [metric, rule] of Object.entries(ABNORMAL_RULES)) {
      const value = numeric[metric]
      if (value === null || value === undefined) continue
      if (rule.low !== undefined && value < rule.low) flags.push(`${metric}:low`)
      if (rule.high !== undefined && value > rule.high) flags.push(`${metric}:high`)
    }

    return { ...numeric, abnormalFlags: flags, isAbnormal: flags.length > 0 }
  }
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? num : null
}
