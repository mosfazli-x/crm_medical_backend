import type { DB } from '../../db/client'
import { icdCodes, patients, treatmentPlans, users, visitDiagnoses } from '../../db/schema'
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm'
import { NotFoundError, ValidationError } from '../../shared/errors'
import { ICD10_SEED } from './icd-seed'
import type {
  CreateDiagnosisDto,
  CreateTreatmentPlanDto,
  DiagnosisListQueryDto,
  IcdSearchQueryDto,
  PlanListQueryDto,
  UpdateDiagnosisDto,
  UpdateTreatmentPlanDto,
} from './diagnoses.schema'

export class DiagnosesService {
  constructor(private db: DB) {}

  /* ─────────────────────────── ICD-10 catalogue ─────────────────────────── */

  /**
   * Loads the bundled ICD-10 subset. Idempotent: existing rows have their
   * titles refreshed, so shipping a corrected label is a restart away.
   */
  async ensureDefaults(): Promise<number> {
    if (ICD10_SEED.length === 0) return 0

    await this.db
      .insert(icdCodes)
      .values(ICD10_SEED)
      .onConflictDoUpdate({
        target: icdCodes.code,
        set: {
          title: sql`excluded.title`,
          titleFa: sql`excluded.title_fa`,
          chapter: sql`excluded.chapter`,
          category: sql`excluded.category`,
          isActive: sql`true`,
        },
      })

    return ICD10_SEED.length
  }

  async searchCodes(query: IcdSearchQueryDto) {
    const conditions: any[] = [eq(icdCodes.isActive, true)]

    if (query.q) {
      const pattern = `%${query.q}%`
      conditions.push(
        or(
          ilike(icdCodes.code, pattern),
          ilike(icdCodes.title, pattern),
          ilike(icdCodes.titleFa, pattern),
        )!,
      )
    }
    if (query.category) conditions.push(eq(icdCodes.category, query.category))

    return this.db
      .select({
        code: icdCodes.code,
        title: icdCodes.title,
        titleFa: icdCodes.titleFa,
        chapter: icdCodes.chapter,
        category: icdCodes.category,
      })
      .from(icdCodes)
      .where(and(...conditions))
      .orderBy(asc(icdCodes.code))
      .limit(query.limit)
  }

  async listCategories() {
    return this.db
      .select({
        category: icdCodes.category,
        count: sql<number>`count(*)`,
      })
      .from(icdCodes)
      .where(eq(icdCodes.isActive, true))
      .groupBy(icdCodes.category)
      .orderBy(asc(icdCodes.category))
  }

  /* ─────────────────────────── Diagnoses ─────────────────────────── */

  async createDiagnosis(dto: CreateDiagnosisDto, userId?: string) {
    await this.assertPatient(dto.patientId)

    let description = dto.description?.trim() || null

    if (dto.icdCode) {
      const [code] = await this.db
        .select({ code: icdCodes.code, title: icdCodes.title, titleFa: icdCodes.titleFa })
        .from(icdCodes)
        .where(eq(icdCodes.code, dto.icdCode))
        .limit(1)

      if (!code) throw new ValidationError(`Unknown ICD-10 code: ${dto.icdCode}`)
      description = description || code.titleFa || code.title
    }

    const [diagnosis] = await this.db
      .insert(visitDiagnoses)
      .values({
        patientId: dto.patientId,
        visitId: dto.visitId || null,
        icdCode: dto.icdCode || null,
        description,
        diagnosisType: dto.diagnosisType ?? 'preliminary',
        certainty: dto.certainty ?? 'provisional',
        diagnosedAt: dto.diagnosedAt ? new Date(dto.diagnosedAt) : new Date(),
        notes: dto.notes || null,
        createdById: userId ?? null,
      })
      .returning()

    return this.decorateDiagnosis(diagnosis)
  }

  async listDiagnoses(patientId: string, query: DiagnosisListQueryDto) {
    const conditions: any[] = [eq(visitDiagnoses.patientId, patientId)]
    if (query.diagnosisType) {
      conditions.push(eq(visitDiagnoses.diagnosisType, query.diagnosisType))
    }

    const rows = await this.db
      .select({
        id: visitDiagnoses.id,
        patientId: visitDiagnoses.patientId,
        visitId: visitDiagnoses.visitId,
        icdCode: visitDiagnoses.icdCode,
        description: visitDiagnoses.description,
        diagnosisType: visitDiagnoses.diagnosisType,
        certainty: visitDiagnoses.certainty,
        diagnosedAt: visitDiagnoses.diagnosedAt,
        notes: visitDiagnoses.notes,
        icdTitle: icdCodes.title,
        icdTitleFa: icdCodes.titleFa,
        createdByName: users.fullName,
      })
      .from(visitDiagnoses)
      .leftJoin(icdCodes, eq(visitDiagnoses.icdCode, icdCodes.code))
      .leftJoin(users, eq(visitDiagnoses.createdById, users.id))
      .where(and(...conditions))
      .orderBy(desc(visitDiagnoses.diagnosedAt))
      .limit(query.limit)

    return rows
  }

  async listByVisit(visitId: string) {
    return this.db
      .select({
        id: visitDiagnoses.id,
        icdCode: visitDiagnoses.icdCode,
        description: visitDiagnoses.description,
        diagnosisType: visitDiagnoses.diagnosisType,
        certainty: visitDiagnoses.certainty,
        diagnosedAt: visitDiagnoses.diagnosedAt,
        notes: visitDiagnoses.notes,
      })
      .from(visitDiagnoses)
      .where(eq(visitDiagnoses.visitId, visitId))
      .orderBy(asc(visitDiagnoses.diagnosedAt))
  }

  async updateDiagnosis(id: string, dto: UpdateDiagnosisDto) {
    const existing = await this.getDiagnosis(id)

    const updates: Record<string, unknown> = { updatedAt: new Date() }

    if (dto.icdCode !== undefined) {
      if (dto.icdCode) {
        const [code] = await this.db
          .select({ code: icdCodes.code, title: icdCodes.title, titleFa: icdCodes.titleFa })
          .from(icdCodes)
          .where(eq(icdCodes.code, dto.icdCode))
          .limit(1)
        if (!code) throw new ValidationError(`Unknown ICD-10 code: ${dto.icdCode}`)
        updates.icdCode = dto.icdCode
        if (dto.description === undefined && !existing.description) {
          updates.description = code.titleFa || code.title
        }
      } else {
        updates.icdCode = null
      }
    }

    if (dto.visitId !== undefined) updates.visitId = dto.visitId
    if (dto.description !== undefined) updates.description = dto.description
    if (dto.diagnosisType !== undefined) updates.diagnosisType = dto.diagnosisType
    if (dto.certainty !== undefined) updates.certainty = dto.certainty
    if (dto.diagnosedAt !== undefined) updates.diagnosedAt = new Date(dto.diagnosedAt)
    if (dto.notes !== undefined) updates.notes = dto.notes

    const [diagnosis] = await this.db
      .update(visitDiagnoses)
      .set(updates)
      .where(eq(visitDiagnoses.id, id))
      .returning()

    if (!diagnosis) throw new NotFoundError('Diagnosis')
    return this.decorateDiagnosis(diagnosis)
  }

  async deleteDiagnosis(id: string) {
    const [row] = await this.db.delete(visitDiagnoses).where(eq(visitDiagnoses.id, id)).returning()
    if (!row) throw new NotFoundError('Diagnosis')
    return row
  }

  /* ─────────────────────────── Treatment plans ─────────────────────────── */

  async createPlan(dto: CreateTreatmentPlanDto, userId?: string) {
    await this.assertPatient(dto.patientId)

    if (dto.diagnosisId) {
      const [diagnosis] = await this.db
        .select({ id: visitDiagnoses.id, patientId: visitDiagnoses.patientId })
        .from(visitDiagnoses)
        .where(eq(visitDiagnoses.id, dto.diagnosisId))
        .limit(1)
      if (!diagnosis) throw new NotFoundError('Diagnosis')
      if (diagnosis.patientId !== dto.patientId) {
        throw new ValidationError('تشخیص انتخابی به این بیمار تعلق ندارد')
      }
    }

    const [plan] = await this.db
      .insert(treatmentPlans)
      .values({
        patientId: dto.patientId,
        visitId: dto.visitId || null,
        diagnosisId: dto.diagnosisId || null,
        title: dto.title.trim(),
        goals: dto.goals || null,
        interventions: dto.interventions || null,
        medications: dto.medications ?? [],
        followUpDate: dto.followUpDate || null,
        progressNotes: dto.notes || null,
        createdById: userId ?? null,
      })
      .returning()

    return plan
  }

  async listPlans(patientId: string, query: PlanListQueryDto) {
    const conditions: any[] = [eq(treatmentPlans.patientId, patientId)]
    if (query.status) conditions.push(eq(treatmentPlans.status, query.status))

    return this.db
      .select({
        id: treatmentPlans.id,
        patientId: treatmentPlans.patientId,
        visitId: treatmentPlans.visitId,
        diagnosisId: treatmentPlans.diagnosisId,
        diagnosisDescription: visitDiagnoses.description,
        icdCode: visitDiagnoses.icdCode,
        title: treatmentPlans.title,
        goals: treatmentPlans.goals,
        interventions: treatmentPlans.interventions,
        medications: treatmentPlans.medications,
        followUpDate: treatmentPlans.followUpDate,
        status: treatmentPlans.status,
        progressNotes: treatmentPlans.progressNotes,
        createdAt: treatmentPlans.createdAt,
        updatedAt: treatmentPlans.updatedAt,
        createdByName: users.fullName,
      })
      .from(treatmentPlans)
      .leftJoin(visitDiagnoses, eq(treatmentPlans.diagnosisId, visitDiagnoses.id))
      .leftJoin(users, eq(treatmentPlans.createdById, users.id))
      .where(and(...conditions))
      .orderBy(desc(treatmentPlans.createdAt))
      .limit(query.limit)
  }

  async getPlan(id: string) {
    const [plan] = await this.db
      .select()
      .from(treatmentPlans)
      .where(eq(treatmentPlans.id, id))
      .limit(1)
    if (!plan) throw new NotFoundError('Treatment plan')
    return plan
  }

  async updatePlan(id: string, dto: UpdateTreatmentPlanDto) {
    const existing = await this.getPlan(id)

    if (dto.diagnosisId) {
      const [diagnosis] = await this.db
        .select({ id: visitDiagnoses.id, patientId: visitDiagnoses.patientId })
        .from(visitDiagnoses)
        .where(eq(visitDiagnoses.id, dto.diagnosisId))
        .limit(1)
      if (!diagnosis) throw new NotFoundError('Diagnosis')
      if (diagnosis.patientId !== existing.patientId) {
        throw new ValidationError('تشخیص انتخابی به این بیمار تعلق ندارد')
      }
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (dto.visitId !== undefined) updates.visitId = dto.visitId
    if (dto.diagnosisId !== undefined) updates.diagnosisId = dto.diagnosisId
    if (dto.title !== undefined) updates.title = dto.title.trim()
    if (dto.goals !== undefined) updates.goals = dto.goals
    if (dto.interventions !== undefined) updates.interventions = dto.interventions
    if (dto.medications !== undefined) updates.medications = dto.medications
    if (dto.followUpDate !== undefined) updates.followUpDate = dto.followUpDate
    if (dto.status !== undefined) updates.status = dto.status
    if (dto.progressNotes !== undefined) updates.progressNotes = dto.progressNotes

    const [plan] = await this.db
      .update(treatmentPlans)
      .set(updates)
      .where(eq(treatmentPlans.id, id))
      .returning()

    return plan
  }

  async deletePlan(id: string) {
    const [row] = await this.db.delete(treatmentPlans).where(eq(treatmentPlans.id, id)).returning()
    if (!row) throw new NotFoundError('Treatment plan')
    return row
  }

  /* ─────────────────────────── Internals ─────────────────────────── */

  private async getDiagnosis(id: string) {
    const [diagnosis] = await this.db
      .select()
      .from(visitDiagnoses)
      .where(eq(visitDiagnoses.id, id))
      .limit(1)
    if (!diagnosis) throw new NotFoundError('Diagnosis')
    return diagnosis
  }

  private async assertPatient(patientId: string) {
    const [patient] = await this.db
      .select({ id: patients.id, isDeleted: patients.isDeleted })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1)
    if (!patient || patient.isDeleted) throw new NotFoundError('Patient')
  }

  private decorateDiagnosis<T extends Record<string, any>>(row: T) {
    return {
      ...row,
      isFinal: row.diagnosisType === 'final',
      isConfirmed: row.certainty === 'confirmed',
    }
  }
}
