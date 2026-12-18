import type { DB } from '../../db/client'
import { patients, labResults, labOrders, users, visits, documentExtractions } from '../../db/schema'
import { eq, and, desc, inArray, isNotNull, sql } from 'drizzle-orm'
import { NotFoundError, ValidationError } from '../../shared/errors'
import { notificationService } from '../../shared/services'
import { shouldEscalateCriticalResult } from './critical-results'
import type { CreateLabResultDto, UpdateLabResultDto } from './lab-results.schema'

type Transaction = Parameters<Parameters<DB['transaction']>[0]>[0]

export class LabResultsService {
  constructor(private db: DB) {}

  async getByPatient(patientId: string, category?: string, reportType?: string) {
    const conditions = [eq(labResults.patientId, patientId)]
    if (category) conditions.push(eq(labResults.category, category))
    if (reportType) conditions.push(eq(labResults.reportType, reportType))
    return this.db
      .select()
      .from(labResults)
      .where(and(...conditions))
      .orderBy(desc(labResults.performedDate))
  }

  async getById(id: string) {
    const [result] = await this.db
      .select()
      .from(labResults)
      .where(eq(labResults.id, id))
      .limit(1)
    if (!result) throw new NotFoundError('Lab result')
    return result
  }

  async create(dto: CreateLabResultDto) {
    const [patient] = await this.db
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, dto.patient_id), eq(patients.isDeleted, false)))
    if (!patient) throw new NotFoundError('Patient')

    const [result] = await this.db
      .insert(labResults)
      .values({
        patientId: dto.patient_id,
        labOrderId: dto.lab_order_id || null,
        category: dto.category,
        testName: dto.test_name,
        testCode: dto.test_code || null,
        value: dto.value || null,
        unit: dto.unit || null,
        referenceRangeLow: dto.reference_range_low || null,
        referenceRangeHigh: dto.reference_range_high || null,
        isAbnormal: dto.is_abnormal || null,
        isCritical: dto.is_critical ?? false,
        reportType: dto.report_type || 'simple',
        reportData: dto.report_data || null,
        performedDate: new Date(dto.performed_date),
        performedBy: dto.performed_by || null,
        notes: dto.notes || null,
      })
      .returning()

    await this.escalateIfNeeded(null, result)
    return result
  }

  async update(id: string, dto: UpdateLabResultDto) {
    const before = await this.getById(id)
    const updateData: Record<string, unknown> = {}

    if (dto.category !== undefined) updateData.category = dto.category
    if (dto.test_name !== undefined) updateData.testName = dto.test_name
    if (dto.value !== undefined) updateData.value = dto.value
    if (dto.unit !== undefined) updateData.unit = dto.unit
    if (dto.reference_range_low !== undefined) updateData.referenceRangeLow = dto.reference_range_low
    if (dto.reference_range_high !== undefined) updateData.referenceRangeHigh = dto.reference_range_high
    if (dto.is_abnormal !== undefined) updateData.isAbnormal = dto.is_abnormal
    if (dto.is_critical !== undefined) updateData.isCritical = dto.is_critical
    if (dto.report_type !== undefined) updateData.reportType = dto.report_type
    if (dto.report_data !== undefined) updateData.reportData = dto.report_data
    if (dto.notes !== undefined) updateData.notes = dto.notes

    if (Object.keys(updateData).length === 0) {
      return this.getById(id)
    }

    const [updated] = await this.db
      .update(labResults)
      .set(updateData)
      .where(eq(labResults.id, id))
      .returning()

    if (!updated) throw new NotFoundError('Lab result')
    await this.escalateIfNeeded(before, updated)
    return updated
  }

  /**
   * Records that a clinician has seen a critical result. Idempotent: a second
   * acknowledgment keeps the original timestamp and author.
   */
  async acknowledge(id: string, userId: string) {
    const current = await this.getById(id)
    if (!current.isCritical) {
      throw new ValidationError('Only critical results need acknowledgment')
    }
    if (current.criticalAcknowledgedAt) return current

    const [updated] = await this.db
      .update(labResults)
      .set({
        criticalAcknowledgedAt: new Date(),
        criticalAcknowledgedBy: userId,
      })
      .where(eq(labResults.id, id))
      .returning()

    if (!updated) throw new NotFoundError('Lab result')
    return updated
  }

  /**
   * Pages the treating doctor when a result becomes critical. Best-effort: a
   * failed notification must never fail the lab write that triggered it.
   */
  private async escalateIfNeeded(
    before: { isCritical: boolean; criticalAcknowledgedAt: Date | null } | null,
    result: typeof labResults.$inferSelect,
  ) {
    if (!shouldEscalateCriticalResult(before, result)) return

    try {
      const recipients = await this.escalationRecipients(result)
      if (!recipients.length) return

      const [patient] = await this.db
        .select({ firstName: patients.firstName, lastName: patients.lastName })
        .from(patients)
        .where(eq(patients.id, result.patientId))
        .limit(1)

      const patientName = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ') || '—'
      const measured = [result.value, result.unit].filter(Boolean).join(' ')
      const text = `نتیجه بحرانی: آزمایش «${result.testName}» برای بیمار ${patientName}${measured ? ` (${measured})` : ''} ثبت شد و نیازمند بررسی فوری است.`

      for (const recipientId of recipients) {
        await notificationService.notifyByUser(recipientId, text, 'critical_lab_result')
      }
    } catch (error) {
      console.error('Failed to escalate critical lab result:', error)
    }
  }

  /**
   * Who should be paged for a critical result: the ordering doctor, the doctor
   * who validated it, the doctor from the patient's most recent visit, or the
   * clinic managers when none of those exist.
   */
  private async escalationRecipients(result: {
    patientId: string
    labOrderId: string | null
    validatedById: string | null
  }): Promise<string[]> {
    const ids = new Set<string>()

    if (result.labOrderId) {
      const [order] = await this.db
        .select({ doctorId: labOrders.doctorId })
        .from(labOrders)
        .where(eq(labOrders.id, result.labOrderId))
        .limit(1)
      if (order?.doctorId) ids.add(order.doctorId)
    }

    if (result.validatedById) ids.add(result.validatedById)

    if (ids.size === 0) {
      const [lastVisit] = await this.db
        .select({ doctorId: visits.doctorId })
        .from(visits)
        .where(and(eq(visits.patientId, result.patientId), isNotNull(visits.doctorId)))
        .orderBy(desc(visits.visitDate))
        .limit(1)
      if (lastVisit?.doctorId) ids.add(lastVisit.doctorId)
    }

    if (ids.size === 0) {
      const admins = await this.db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin_doctor'), eq(users.status, 'approved')))
      for (const admin of admins) ids.add(admin.id)
    }

    return [...ids]
  }

  /**
   * Marks AI-recorded results as reviewed after a clinician has checked them.
   * Rows can be filtered by id so a partial review can be completed in steps.
   */
  async reviewByPatient(patientId: string, ids: string[] | undefined, userId: string) {
    return this.db.transaction(async (tx) => {
      const conditions = [
        eq(labResults.patientId, patientId),
        eq(labResults.reviewStatus, 'ai_pending'),
      ]
      if (ids && ids.length > 0) {
        conditions.push(inArray(labResults.id, ids))
      }

      const reviewed = await tx
        .update(labResults)
        .set({
          reviewStatus: 'ai_confirmed',
          validatedById: userId,
          validatedAt: new Date(),
        })
        .where(and(...conditions))
        .returning({ id: labResults.id, extractionId: labResults.extractionId })

      // Finishing the review also closes the source documents, otherwise they
      // would keep showing up as "ready to approve" in the document workspace.
      const extractionIds = [
        ...new Set(
          reviewed
            .map((row) => row.extractionId)
            .filter((id): id is string => Boolean(id)),
        ),
      ]
      if (extractionIds.length > 0) {
        await tx
          .update(documentExtractions)
          .set({
            status: 'confirmed',
            reviewedById: userId,
            reviewedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(documentExtractions.patientId, patientId),
              inArray(documentExtractions.id, extractionIds),
            ),
          )
      }

      return reviewed.length
    })
  }

  async delete(id: string, userId?: string) {
    return this.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(labResults)
        .where(eq(labResults.id, id))
        .returning()
      if (!deleted) throw new NotFoundError('Lab result')

      // Keep the source extraction in sync so approving the document later
      // does not bring back a row the clinician removed from the record.
      if (deleted.extractionId) {
        await this.removeTestFromExtraction(tx, deleted, userId)
      }

      return deleted
    })
  }

  private async removeTestFromExtraction(
    tx: Transaction,
    result: typeof labResults.$inferSelect,
    userId?: string,
  ) {
    if (!result.extractionId) return

    const [extraction] = await tx
      .select()
      .from(documentExtractions)
      .where(eq(documentExtractions.id, result.extractionId))
      .limit(1)
    if (!extraction) return

    const data = extraction.structuredData as {
      tests?: Array<{ name?: string | null; value?: string | null; unit?: string | null }>
    } | null

    if (data && Array.isArray(data.tests)) {
      const targetKey = this.resultKey(result.testName, result.value, result.unit)
      const tests = data.tests.filter(
        (test) => this.resultKey(test.name, test.value, test.unit) !== targetKey,
      )
      if (tests.length !== data.tests.length) {
        await tx
          .update(documentExtractions)
          .set({
            structuredData: { ...data, tests },
            updatedAt: new Date(),
          })
          .where(eq(documentExtractions.id, extraction.id))
      }
    }

    const [remaining] = await tx
      .select({ id: labResults.id })
      .from(labResults)
      .where(eq(labResults.extractionId, extraction.id))
      .limit(1)

    if (!remaining) {
      await tx
        .update(documentExtractions)
        .set({
          status: 'confirmed',
          reviewedById: userId ?? null,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(documentExtractions.id, extraction.id))
    }
  }

  private resultKey(
    name: string | null | undefined,
    value: string | null | undefined,
    unit: string | null | undefined,
  ): string {
    return [
      (name ?? '').trim().toLowerCase(),
      (value ?? '').trim().toLowerCase(),
      (unit ?? '').trim().toLowerCase(),
    ].join('|')
  }

  async getTrend(patientId: string, testName: string) {
    return this.db
      .select()
      .from(labResults)
      .where(
        and(
          eq(labResults.patientId, patientId),
          eq(labResults.testName, testName),
        )
      )
      .orderBy(labResults.performedDate)
  }

  async getCategories(patientId: string) {
    const rows = await this.db
      .select({
        category: labResults.category,
        count: sql<number>`count(*)`,
      })
      .from(labResults)
      .where(eq(labResults.patientId, patientId))
      .groupBy(labResults.category)
    return rows
  }
}
