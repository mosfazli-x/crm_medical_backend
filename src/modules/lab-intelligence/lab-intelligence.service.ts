import { createHash } from 'node:crypto'
import { and, desc, eq, ne } from 'drizzle-orm'
import { env } from '../../config/env'
import type { DB } from '../../db/client'
import {
  labIntelligenceAnalyses,
  labResults,
  patients,
} from '../../db/schema'
import { AppError, NotFoundError, ValidationError } from '../../shared/errors'
import { AuditService } from '../../shared/services/audit.service'
import { labIntelligenceAiService, type LabIntelligenceAiGenerator } from './lab-intelligence.ai'
import { buildLabIntelligenceContext } from './lab-intelligence.context'
import {
  evaluateLabIntelligence,
  type LabResultInput,
} from './lab-intelligence.deterministic'
import {
  buildReportWithFallback,
  normalizeAiInterpretation,
} from './lab-intelligence.merge'
import {
  buildLabIntelligencePrompt,
  LAB_INTELLIGENCE_PROMPT_VERSION,
} from './lab-intelligence.prompt'
import type {
  AnalyzeLabIntelligenceDto,
  ReviewLabIntelligenceDto,
} from './lab-intelligence.schema'
import type {
  LabAiInterpretation,
  LabAiStatus,
  LabAnalysisReviewStatus,
  LabDeterministicResult,
  LabIntelligenceAiMeta,
  LabIntelligenceAnalysisView,
  LabIntelligenceContext,
} from './lab-intelligence.types'

export interface LabIntelligenceServiceOptions {
  ai?: LabIntelligenceAiGenerator
  aiEnabled?: boolean
  now?: () => Date
  promptVersion?: string
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function sanitizeError(error: unknown): string {
  if (error instanceof AppError) return error.message.slice(0, 300)
  if (error instanceof Error) return error.message.slice(0, 300)
  return 'Unknown AI error'
}

function logAiFailure(error: unknown): void {
  const name = error instanceof Error ? error.name : 'UnknownError'
  const message = error instanceof Error ? error.message.slice(0, 200) : 'unknown'
  // Never log prompts, patient identifiers, result values or credentials.
  console.warn('[lab-intelligence] AI interpretation failed; using deterministic fallback', {
    name,
    message,
  })
}

export class LabIntelligenceService {
  private readonly ai: LabIntelligenceAiGenerator
  private readonly aiEnabled: boolean
  private readonly now: () => Date
  private readonly promptVersion: string
  private readonly audit: AuditService

  constructor(private db: DB, options: LabIntelligenceServiceOptions = {}) {
    this.ai = options.ai ?? labIntelligenceAiService
    this.aiEnabled = options.aiEnabled ?? env.LAB_INTELLIGENCE_AI_ENABLED
    this.now = options.now ?? (() => new Date())
    this.promptVersion = options.promptVersion ?? LAB_INTELLIGENCE_PROMPT_VERSION
    this.audit = new AuditService(db)
  }

  private async assertPatientExists(patientId: string): Promise<void> {
    const [patient] = await this.db
      .select({ id: patients.id, isDeleted: patients.isDeleted })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1)
    if (!patient || patient.isDeleted) throw new NotFoundError('Patient')
  }

  private toView(
    row: typeof labIntelligenceAnalyses.$inferSelect,
  ): LabIntelligenceAnalysisView {
    const resultIds = Array.isArray(row.resultIds)
      ? row.resultIds.filter((item): item is string => typeof item === 'string')
      : []

    return {
      id: row.id,
      patientId: row.patientId,
      resultIds,
      inputFingerprint: row.inputFingerprint,
      context: row.context as LabIntelligenceContext,
      deterministic: row.deterministic as LabDeterministicResult,
      ai: {
        status: row.aiStatus as LabAiStatus,
        provider: row.aiProvider,
        model: row.aiModel,
        promptVersion: row.promptVersion,
        error: row.aiError,
      },
      aiInterpretation: (row.aiInterpretation ?? null) as LabAiInterpretation | null,
      report: row.report as LabAiInterpretation,
      doctorNote: row.doctorNote,
      status: row.status as LabAnalysisReviewStatus,
      reviewedAt: toIso(row.reviewedAt),
      reviewedById: row.reviewedById,
      approvedAt: toIso(row.approvedAt),
      approvedById: row.approvedById,
      dismissalReason: row.dismissalReason,
      generatedAt: (toIso(row.generatedAt) ?? new Date().toISOString()),
      createdAt: (toIso(row.createdAt) ?? new Date().toISOString()),
      updatedAt: (toIso(row.updatedAt) ?? new Date().toISOString()),
    }
  }

  private async findRow(id: string): Promise<typeof labIntelligenceAnalyses.$inferSelect> {
    const [row] = await this.db
      .select()
      .from(labIntelligenceAnalyses)
      .where(eq(labIntelligenceAnalyses.id, id))
      .limit(1)
    if (!row) throw new NotFoundError('Lab intelligence analysis')
    return row
  }

  async analyze(
    dto: AnalyzeLabIntelligenceDto,
    userId?: string,
  ): Promise<LabIntelligenceAnalysisView> {
    await this.assertPatientExists(dto.patientId)

    const now = this.now()
    const rows = await this.db
      .select()
      .from(labResults)
      .where(eq(labResults.patientId, dto.patientId))
      .orderBy(desc(labResults.performedDate))

    if (rows.length === 0) {
      throw new ValidationError('هیچ نتیجه آزمایشگاهی برای این بیمار ثبت نشده است')
    }

    let selectedResultIds: string[] | null = null
    if (dto.resultIds && dto.resultIds.length > 0) {
      const uniqueRequested = [...new Set(dto.resultIds)]
      const available = new Set(rows.map((row) => row.id))
      const missing = uniqueRequested.filter((id) => !available.has(id))
      if (missing.length > 0) {
        throw new ValidationError('یک یا چند نتیجه آزمایش انتخاب‌شده برای این بیمار یافت نشد')
      }
      selectedResultIds = uniqueRequested
    }

    const selectedRows = selectedResultIds
      ? rows.filter((row) => selectedResultIds?.includes(row.id))
      : rows
    const latestPerformedDate = selectedRows
      .map((row) => (row.performedDate instanceof Date ? row.performedDate : new Date(row.performedDate)))
      .filter((date) => Number.isFinite(date.getTime()))
      .sort((a, b) => b.getTime() - a.getTime())[0]
    const referenceDate = dto.referenceDate ?? latestPerformedDate?.toISOString().slice(0, 10)

    const context = await buildLabIntelligenceContext(
      this.db,
      dto.patientId,
      {
        pregnancyStatus: dto.pregnancyStatus ?? null,
        gestationalAgeWeeks: dto.gestationalAgeWeeks,
        gestationalAgeDays: dto.gestationalAgeDays,
        referenceDate: referenceDate ?? null,
      },
      now,
    )

    const deterministic = evaluateLabIntelligence(
      rows as LabResultInput[],
      selectedResultIds,
      context,
      now,
    )

    if (deterministic.results.length === 0) {
      throw new ValidationError('هیچ نتیجه آزمایشگاهی برای تحلیل انتخاب نشده است')
    }

    const stableDeterministic = { ...deterministic } as Partial<LabDeterministicResult>
    delete stableDeterministic.generatedAt
    const inputFingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          patientId: dto.patientId,
          resultIds: deterministic.results.map((result) => result.resultId).sort(),
          deterministic: stableDeterministic,
        }),
      )
      .digest('hex')

    if (!dto.forceRefresh) {
      const [existing] = await this.db
        .select()
        .from(labIntelligenceAnalyses)
        .where(
          and(
            eq(labIntelligenceAnalyses.patientId, dto.patientId),
            eq(labIntelligenceAnalyses.inputFingerprint, inputFingerprint),
            ne(labIntelligenceAnalyses.status, 'dismissed'),
          ),
        )
        .orderBy(desc(labIntelligenceAnalyses.createdAt))
        .limit(1)
      if (existing) return this.toView(existing)
    }

    const aiMeta: LabIntelligenceAiMeta = {
      status: 'not_needed',
      provider: null,
      model: null,
      promptVersion: this.promptVersion,
      error: null,
    }
    let aiInterpretation: LabAiInterpretation | null = null

    if (!this.aiEnabled) {
      aiMeta.status = 'disabled'
    } else if (!this.ai.isAvailable()) {
      aiMeta.status = 'unavailable'
    } else {
      try {
        const { systemPrompt, userPrompt } = buildLabIntelligencePrompt(deterministic)
        const generation = await this.ai.generate(systemPrompt, userPrompt)
        aiMeta.provider = generation.provider
        aiMeta.model = generation.model
        aiInterpretation = normalizeAiInterpretation(generation.raw, deterministic)
        aiMeta.status = 'ok'
      } catch (error) {
        aiMeta.status = 'failed'
        aiMeta.error = sanitizeError(error)
        logAiFailure(error)
      }
    }

    const report = buildReportWithFallback(aiInterpretation, deterministic)
    const resultIds = deterministic.results.map((result) => result.resultId)

    const [row] = await this.db
      .insert(labIntelligenceAnalyses)
      .values({
        patientId: dto.patientId,
        resultIds,
        inputFingerprint,
        context: deterministic.context,
        deterministic,
        aiStatus: aiMeta.status,
        aiProvider: aiMeta.provider,
        aiModel: aiMeta.model,
        aiError: aiMeta.error,
        promptVersion: aiMeta.promptVersion,
        aiInterpretation,
        report,
        status: 'pending_review',
        generatedAt: new Date(deterministic.generatedAt),
        createdAt: now,
        updatedAt: now,
      })
      .returning()

    await this.audit.log({
      userId,
      action: 'lab_intelligence_analyze',
      entityType: 'lab_intelligence_analysis',
      entityId: row.id,
      newValues: {
        patientId: dto.patientId,
        resultIds,
        aiStatus: aiMeta.status,
        aiProvider: aiMeta.provider,
        aiModel: aiMeta.model,
        status: row.status,
      },
    })

    return this.toView(row)
  }

  async getById(id: string): Promise<LabIntelligenceAnalysisView> {
    const row = await this.findRow(id)
    return this.toView(row)
  }

  async getLatestByPatient(patientId: string): Promise<LabIntelligenceAnalysisView | null> {
    await this.assertPatientExists(patientId)
    const [row] = await this.db
      .select()
      .from(labIntelligenceAnalyses)
      .where(eq(labIntelligenceAnalyses.patientId, patientId))
      .orderBy(desc(labIntelligenceAnalyses.createdAt))
      .limit(1)
    return row ? this.toView(row) : null
  }

  async review(
    id: string,
    dto: ReviewLabIntelligenceDto,
    userId: string,
  ): Promise<LabIntelligenceAnalysisView> {
    const row = await this.findRow(id)
    if (row.status === 'approved') {
      if (dto.status === 'approved') return this.toView(row)
      throw new ValidationError('تحلیل تأییدشده قابل ویرایش یا رد نیست')
    }

    const now = this.now()
    const deterministic = row.deterministic as LabDeterministicResult
    let nextReport = row.report as LabAiInterpretation
    if (dto.report) {
      nextReport = normalizeAiInterpretation(dto.report, deterministic)
    }

    let nextDoctorNote = row.doctorNote
    if (dto.doctorNote !== undefined) {
      const cleaned = dto.doctorNote.trim()
      nextDoctorNote = cleaned ? cleaned : null
    }

    const updateData: Partial<typeof labIntelligenceAnalyses.$inferInsert> = {
      status: dto.status,
      report: nextReport,
      doctorNote: nextDoctorNote,
      reviewedById: userId,
      reviewedAt: now,
      updatedAt: now,
    }

    if (dto.status === 'approved') {
      updateData.approvedById = userId
      updateData.approvedAt = now
      updateData.dismissalReason = null
    } else if (dto.status === 'dismissed') {
      updateData.approvedById = null
      updateData.approvedAt = null
      updateData.dismissalReason = dto.dismissalReason?.trim() || null
    } else {
      updateData.approvedById = null
      updateData.approvedAt = null
      updateData.dismissalReason = null
    }

    const [updated] = await this.db
      .update(labIntelligenceAnalyses)
      .set(updateData)
      .where(eq(labIntelligenceAnalyses.id, id))
      .returning()
    if (!updated) throw new NotFoundError('Lab intelligence analysis')

    await this.audit.log({
      userId,
      action: `lab_intelligence_${dto.status}`,
      entityType: 'lab_intelligence_analysis',
      entityId: id,
      oldValues: { status: row.status },
      newValues: {
        status: updated.status,
        patientId: updated.patientId,
        hasDoctorNote: Boolean(updated.doctorNote),
        hasEditedReport: Boolean(dto.report),
        dismissalReason: updated.dismissalReason,
      },
    })

    return this.toView(updated)
  }
}
