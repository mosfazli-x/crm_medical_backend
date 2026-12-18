import fs from 'node:fs/promises'
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm'
import type { DB } from '../../db/client'
import {
  attachments,
  documentExtractions,
  documentProcessingJobs,
  labResults,
  patients,
} from '../../db/schema'
import { env } from '../../config/env'
import { AppError, ConflictError, NotFoundError } from '../../shared/errors'
import { fileService } from '../../shared/services'
import {
  ExtractedDocumentSchema,
  computeAbnormal,
  normalizeCategory,
  normalizeExtractedDocument,
  prepareTestsForLabResults,
  type ExtractedDocument,
  type ExtractedTest,
} from './document-intelligence.schema'
import { documentExtractionProvider } from './document-extraction.provider'
import type { DocumentExtractionProvider } from './document-extraction.types'

const SUPPORTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/tiff',
  'application/pdf',
])

const EXTENSION_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.pdf': 'application/pdf',
}

type AttachmentRow = typeof attachments.$inferSelect
type ExtractionRow = typeof documentExtractions.$inferSelect
type Transaction = Parameters<Parameters<DB['transaction']>[0]>[0]
type LabResultInsert = typeof labResults.$inferInsert
type LabResultRow = typeof labResults.$inferSelect

export interface ExtractionView {
  attachment: {
    id: string
    fileName: string
    fileType: string
    mimeType: string
    fileSize: number
    createdAt: Date | null
  }
  extraction: ExtractionRow | null
}

export type DocumentOverviewStatus =
  | 'none'
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'confirmed'

export interface PatientDocumentOverview {
  patient: {
    id: string
    firstName: string
    lastName: string
    nationalId: string | null
    phone: string | null
  }
  documentCount: number
  extractableCount: number
  extractedTestCount: number
  documentTypes: Array<{ type: string; count: number }>
  statusCounts: Record<DocumentOverviewStatus, number>
  lastUploadedAt: Date | null
  lastProcessedAt: Date | null
}

export interface DocumentOverviewStats {
  totalPatients: number
  totalDocuments: number
  pending: number
  processing: number
  completed: number
  failed: number
  confirmed: number
  extractedTests: number
}

export interface DocumentOverviewPagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasMore: boolean
}

export interface DocumentOverviewResult {
  patients: PatientDocumentOverview[]
  stats: DocumentOverviewStats
  generatedAt: Date
  pagination?: DocumentOverviewPagination
}

export interface PatientDocumentItem {
  id: string
  fileName: string
  fileType: string
  mimeType: string
  fileSize: number
  createdAt: Date | null
  extractionId: string | null
  status: DocumentOverviewStatus
  documentType: string | null
  confidence: string | null
  processedAt: Date | null
  error: string | null
  testCount: number
  extractable: boolean
}

export class DocumentExtractionService {
  constructor(
    private db: DB,
    private provider: DocumentExtractionProvider = documentExtractionProvider,
  ) {}

  isEnabled(): boolean {
    return env.DOCUMENT_AI_ENABLED && this.provider.isAvailable()
  }

  /**
   * Queue extraction for freshly uploaded attachments.
   * Safe to call repeatedly: duplicate extractions/jobs are ignored.
   */
  async enqueueForAttachmentIds(patientId: string, attachmentIds: string[]): Promise<number> {
    if (!this.isEnabled() || attachmentIds.length === 0) return 0

    let queued = 0
    await this.db.transaction(async (tx) => {
      const rows = await tx
        .select({
          id: attachments.id,
          mimeType: attachments.mimeType,
          fileName: attachments.fileName,
          isDeleted: attachments.isDeleted,
        })
        .from(attachments)
        .where(and(eq(attachments.patientId, patientId), inArray(attachments.id, attachmentIds)))

      for (const row of rows) {
        if (row.isDeleted) continue
        if (!this.resolveMimeType(row.mimeType, row.fileName)) continue

        await tx
          .insert(documentExtractions)
          .values({ attachmentId: row.id, patientId, status: 'pending' })
          .onConflictDoNothing()

        await tx
          .insert(documentProcessingJobs)
          .values({ attachmentId: row.id })
          .onConflictDoNothing()

        queued++
      }
    })

    return queued
  }

  /**
   * Queue extraction for files identified by hash (used by the patient
   * create/update flows where attachment ids are not returned directly).
   */
  async enqueueForFileHashes(patientId: string, fileHashes: string[], since: Date): Promise<number> {
    const hashes = fileHashes.filter(Boolean)
    if (!this.isEnabled() || hashes.length === 0) return 0

    const rows = await this.db
      .select({ id: attachments.id })
      .from(attachments)
      .where(
        and(
          eq(attachments.patientId, patientId),
          eq(attachments.isDeleted, false),
          inArray(attachments.fileHash, hashes),
          gte(attachments.createdAt, since),
        ),
      )

    return this.enqueueForAttachmentIds(patientId, rows.map((row) => row.id))
  }

  /**
   * Aggregated view of every patient's uploaded documents and extraction
   * progress. Used by the document intelligence workspace.
   */
  async getOverview(options: {
    search?: string
    status?: string
    page?: number
    limit?: number
  } = {}): Promise<DocumentOverviewResult> {
    const rows = await this.db
      .select({
        patientId: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
        nationalId: patients.nationalId,
        phone: patients.phone,
        attachmentId: attachments.id,
        fileType: attachments.fileType,
        fileName: attachments.fileName,
        mimeType: attachments.mimeType,
        createdAt: attachments.createdAt,
        extractionStatus: documentExtractions.status,
        extractionDocumentType: documentExtractions.documentType,
        processedAt: documentExtractions.processedAt,
        structuredData: documentExtractions.structuredData,
      })
      .from(attachments)
      .innerJoin(patients, eq(patients.id, attachments.patientId))
      .leftJoin(documentExtractions, eq(documentExtractions.attachmentId, attachments.id))
      .where(and(eq(attachments.isDeleted, false), eq(patients.isDeleted, false)))
      .orderBy(desc(attachments.createdAt))

    const byPatient = new Map<string, PatientDocumentOverview>()
    const stats: DocumentOverviewStats = {
      totalPatients: 0,
      totalDocuments: 0,
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      confirmed: 0,
      extractedTests: 0,
    }

    for (const row of rows) {
      let entry = byPatient.get(row.patientId)
      if (!entry) {
        entry = {
          patient: {
            id: row.patientId,
            firstName: row.firstName,
            lastName: row.lastName,
            nationalId: row.nationalId ?? null,
            phone: row.phone ?? null,
          },
          documentCount: 0,
          extractableCount: 0,
          extractedTestCount: 0,
          documentTypes: [],
          statusCounts: {
            none: 0,
            pending: 0,
            processing: 0,
            completed: 0,
            failed: 0,
            confirmed: 0,
          },
          lastUploadedAt: null,
          lastProcessedAt: null,
        }
        byPatient.set(row.patientId, entry)
      }

      const status: DocumentOverviewStatus =
        (row.extractionStatus as DocumentOverviewStatus | null) ?? 'none'

      entry.documentCount++
      entry.statusCounts[status]++

      const type = row.fileType || row.extractionDocumentType || 'other'
      const existingType = entry.documentTypes.find((item) => item.type === type)
      if (existingType) existingType.count++
      else entry.documentTypes.push({ type, count: 1 })

      if (this.resolveMimeType(row.mimeType, row.fileName)) entry.extractableCount++

      if (row.createdAt && (!entry.lastUploadedAt || row.createdAt > entry.lastUploadedAt)) {
        entry.lastUploadedAt = row.createdAt
      }
      if (row.processedAt && (!entry.lastProcessedAt || row.processedAt > entry.lastProcessedAt)) {
        entry.lastProcessedAt = row.processedAt
      }

      const testCount = this.countExtractedTests(row.structuredData)
      entry.extractedTestCount += testCount

      stats.totalDocuments++
      stats.extractedTests += testCount
      if (status !== 'none') stats[status]++
    }

    stats.totalPatients = byPatient.size

    let list = Array.from(byPatient.values())

    const search = options.search?.trim().toLowerCase()
    if (search) {
      list = list.filter(({ patient }) => {
        const name = `${patient.firstName} ${patient.lastName}`.toLowerCase()
        return (
          name.includes(search) ||
          (patient.nationalId ?? '').includes(search) ||
          (patient.phone ?? '').includes(search)
        )
      })
    }

    const statusFilter = options.status?.trim()
    if (statusFilter && statusFilter !== 'all') {
      list = list.filter((entry) => {
        if (statusFilter === 'pending') {
          return entry.statusCounts.pending + entry.statusCounts.processing > 0
        }
        if (statusFilter === 'ready') return entry.statusCounts.completed > 0
        return entry.statusCounts[statusFilter as DocumentOverviewStatus] > 0
      })
    }

    list.sort(
      (a, b) => (b.lastUploadedAt?.getTime() ?? 0) - (a.lastUploadedAt?.getTime() ?? 0),
    )

    const total = list.length
    const paginated = Boolean(options.page && options.limit)

    if (!paginated) {
      return { patients: list, stats, generatedAt: new Date() }
    }

    const page = options.page!
    const limit = options.limit!
    const offset = (page - 1) * limit
    const totalPages = Math.ceil(total / limit)

    return {
      patients: list.slice(offset, offset + limit),
      stats,
      generatedAt: new Date(),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      },
    }
  }

  /**
   * Detailed document list for a single patient, including extraction status
   * and how many lab tests were captured from each document.
   */
  async listPatientDocuments(patientId: string): Promise<PatientDocumentItem[]> {
    const rows = await this.db
      .select({
        id: attachments.id,
        fileName: attachments.fileName,
        fileType: attachments.fileType,
        mimeType: attachments.mimeType,
        fileSize: attachments.fileSize,
        createdAt: attachments.createdAt,
        extractionId: documentExtractions.id,
        status: documentExtractions.status,
        documentType: documentExtractions.documentType,
        confidence: documentExtractions.confidence,
        processedAt: documentExtractions.processedAt,
        error: documentExtractions.error,
        structuredData: documentExtractions.structuredData,
      })
      .from(attachments)
      .leftJoin(documentExtractions, eq(documentExtractions.attachmentId, attachments.id))
      .where(and(eq(attachments.patientId, patientId), eq(attachments.isDeleted, false)))
      .orderBy(desc(attachments.createdAt))

    return rows.map((row) => ({
      id: row.id,
      fileName: row.fileName,
      fileType: row.fileType,
      mimeType: row.mimeType,
      fileSize: row.fileSize,
      createdAt: row.createdAt,
      extractionId: row.extractionId ?? null,
      status: (row.status as DocumentOverviewStatus | null) ?? 'none',
      documentType: row.documentType ?? null,
      confidence: row.confidence ?? null,
      processedAt: row.processedAt ?? null,
      error: row.error ?? null,
      testCount: this.countExtractedTests(row.structuredData),
      extractable: this.resolveMimeType(row.mimeType, row.fileName) !== null,
    }))
  }

  /**
   * Queue every eligible document belonging to the given patients. Documents
   * already queued, processing, or confirmed are skipped unless `force` is
   * set, in which case completed extractions are re-queued as well.
   */
  async queuePatients(
    patientIds: string[],
    options: { force?: boolean } = {},
  ): Promise<{ queued: number; skipped: number; patients: number }> {
    if (!this.isEnabled()) {
      throw new AppError('Document AI is not enabled', 503)
    }

    const ids = Array.from(new Set(patientIds.filter(Boolean)))
    if (ids.length === 0) return { queued: 0, skipped: 0, patients: 0 }

    const rows = await this.db
      .select({
        attachmentId: attachments.id,
        patientId: attachments.patientId,
        mimeType: attachments.mimeType,
        fileName: attachments.fileName,
        extractionId: documentExtractions.id,
        extractionStatus: documentExtractions.status,
      })
      .from(attachments)
      .leftJoin(documentExtractions, eq(documentExtractions.attachmentId, attachments.id))
      .where(and(inArray(attachments.patientId, ids), eq(attachments.isDeleted, false)))

    let queued = 0
    let skipped = 0
    const touchedPatients = new Set<string>()

    await this.db.transaction(async (tx) => {
      for (const row of rows) {
        if (!this.resolveMimeType(row.mimeType, row.fileName)) {
          skipped++
          continue
        }

        const status = row.extractionStatus
        if (status === 'pending' || status === 'processing' || status === 'confirmed') {
          skipped++
          continue
        }
        if (status === 'completed' && !options.force) {
          skipped++
          continue
        }

        if (!row.extractionId) {
          await tx
            .insert(documentExtractions)
            .values({ attachmentId: row.attachmentId, patientId: row.patientId, status: 'pending' })
            .onConflictDoNothing()
        } else {
          await tx
            .update(documentExtractions)
            .set({
              status: 'pending',
              error: null,
              attempts: 0,
              processedAt: null,
              updatedAt: new Date(),
            })
            .where(eq(documentExtractions.id, row.extractionId))
        }

        await tx
          .insert(documentProcessingJobs)
          .values({ attachmentId: row.attachmentId })
          .onConflictDoUpdate({
            target: documentProcessingJobs.attachmentId,
            set: {
              status: 'queued',
              attempts: 0,
              nextAttemptAt: new Date(),
              lockedAt: null,
              lastError: null,
            },
          })

        queued++
        touchedPatients.add(row.patientId)
      }
    })

    return { queued, skipped, patients: touchedPatients.size }
  }

  /**
   * Confirm every completed extraction for a patient in one call, recording
   * the extracted lab tests. Errors on individual documents are collected so
   * one bad extraction does not block the rest.
   */
  async confirmPatientExtractions(
    patientId: string,
    attachmentIds: string[] | undefined,
    userId?: string,
  ): Promise<{ confirmed: number; failed: number; skipped: number; errors: string[] }> {
    const rows = await this.db
      .select({ attachmentId: documentExtractions.attachmentId })
      .from(documentExtractions)
      .innerJoin(attachments, eq(attachments.id, documentExtractions.attachmentId))
      .where(
        and(
          eq(documentExtractions.patientId, patientId),
          eq(documentExtractions.status, 'completed'),
          eq(attachments.isDeleted, false),
          attachmentIds && attachmentIds.length > 0
            ? inArray(documentExtractions.attachmentId, attachmentIds)
            : undefined,
        ),
      )

    let confirmed = 0
    let failed = 0
    const errors: string[] = []

    for (const row of rows) {
      try {
        await this.confirmExtraction(patientId, row.attachmentId, undefined, userId)
        confirmed++
      } catch (error) {
        failed++
        errors.push(error instanceof Error ? error.message : 'Failed to confirm extraction')
      }
    }

    const totalRequested = attachmentIds?.length ?? rows.length
    const skipped = Math.max(0, totalRequested - rows.length)

    return { confirmed, failed, skipped, errors }
  }

  async getByAttachment(patientId: string, attachmentId: string): Promise<ExtractionView> {
    const [row] = await this.db
      .select({
        attachmentId: attachments.id,
        fileName: attachments.fileName,
        fileType: attachments.fileType,
        mimeType: attachments.mimeType,
        fileSize: attachments.fileSize,
        createdAt: attachments.createdAt,
        extraction: documentExtractions,
      })
      .from(attachments)
      .leftJoin(documentExtractions, eq(documentExtractions.attachmentId, attachments.id))
      .where(
        and(
          eq(attachments.id, attachmentId),
          eq(attachments.patientId, patientId),
          eq(attachments.isDeleted, false),
        ),
      )

    if (!row) throw new NotFoundError('Attachment')

    return {
      attachment: {
        id: row.attachmentId,
        fileName: row.fileName,
        fileType: row.fileType,
        mimeType: row.mimeType,
        fileSize: row.fileSize,
        createdAt: row.createdAt,
      },
      extraction: row.extraction ?? null,
    }
  }

  async updateExtraction(
    patientId: string,
    attachmentId: string,
    structuredData: unknown,
    userId?: string,
  ): Promise<ExtractionRow> {
    const extraction = await this.getExtractionOrThrow(patientId, attachmentId)

    if (extraction.status === 'confirmed') {
      throw new ConflictError('This extraction has already been confirmed')
    }
    if (extraction.status !== 'completed') {
      throw new AppError('The document has not been processed successfully yet', 400)
    }

    const parsed = ExtractedDocumentSchema.parse(structuredData)
    const normalized = normalizeExtractedDocument(parsed)
    normalized.tests = prepareTestsForLabResults(normalized.tests)
    const performedDate = this.resolvePerformedDate(normalized, extraction)

    return this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(documentExtractions)
        .set({
          structuredData: normalized,
          documentType: normalized.documentType ?? extraction.documentType,
          confidence: normalized.confidence !== null && normalized.confidence !== undefined
            ? String(normalized.confidence)
            : extraction.confidence,
          reviewedById: userId ?? null,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(documentExtractions.id, extraction.id))
        .returning()

      if (!updated) throw new NotFoundError('Document extraction')

      // Auto-recorded results must follow the reviewed extraction. Saving an
      // edit removes stale rows and writes the corrected set back, so the
      // patient record never keeps a value the physician already fixed.
      if (env.DOCUMENT_AI_AUTO_RECORD) {
        await tx.delete(labResults).where(eq(labResults.extractionId, extraction.id))
        await this.insertLabResults(tx, {
          patientId,
          attachmentId,
          extractionId: extraction.id,
          performedDate,
          tests: normalized.tests,
          reviewStatus: 'ai_pending',
          performedBy: normalized.provider?.labName || normalized.provider?.doctorName || null,
        })
      }

      return updated
    })
  }

  async confirmExtraction(
    patientId: string,
    attachmentId: string,
    structuredData: unknown | undefined,
    userId?: string,
  ): Promise<{ extraction: ExtractionRow; labResults: Array<typeof labResults.$inferSelect> }> {
    const extraction = await this.getExtractionOrThrow(patientId, attachmentId)

    if (extraction.status === 'confirmed') {
      throw new ConflictError('This extraction has already been confirmed')
    }
    if (extraction.status !== 'completed') {
      throw new AppError('The document has not been processed successfully yet', 400)
    }

    const source = structuredData ?? extraction.structuredData
    if (!source) {
      throw new AppError('No extracted data is available to confirm', 400)
    }

    const parsed = ExtractedDocumentSchema.parse(source)
    const normalized = normalizeExtractedDocument(parsed)
    normalized.tests = prepareTestsForLabResults(normalized.tests)

    if (normalized.tests.length === 0) {
      throw new AppError('No lab tests were found in this document', 400)
    }

    const performedDate = this.resolvePerformedDate(normalized, extraction)

    return this.db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(labResults)
        .where(eq(labResults.extractionId, extraction.id))

      // When results were already auto-recorded, approving the extraction must
      // not recreate rows the clinician removed from the patient's record. Only
      // an explicit payload (an edit from the review dialog) rewrites them.
      const preserveExisting =
        env.DOCUMENT_AI_AUTO_RECORD &&
        structuredData === undefined &&
        existingRows.length > 0

      const [updated] = await tx
        .update(documentExtractions)
        .set({
          structuredData: normalized,
          status: 'confirmed',
          documentType: normalized.documentType ?? extraction.documentType,
          confidence: normalized.confidence !== null && normalized.confidence !== undefined
            ? String(normalized.confidence)
            : extraction.confidence,
          reviewedById: userId ?? null,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(documentExtractions.id, extraction.id),
            eq(documentExtractions.status, 'completed'),
          ),
        )
        .returning()

      if (!updated) {
        throw new ConflictError('This extraction has already been confirmed')
      }

      if (preserveExisting) {
        const reviewed = await tx
          .update(labResults)
          .set({
            reviewStatus: 'ai_confirmed',
            validatedById: userId ?? null,
            validatedAt: userId ? new Date() : null,
          })
          .where(eq(labResults.extractionId, extraction.id))
          .returning()

        return { extraction: updated, labResults: reviewed }
      }

      // Defensive: remove any previous draft rows for this extraction.
      await tx.delete(labResults).where(eq(labResults.extractionId, extraction.id))

      const inserted = await this.insertLabResults(tx, {
        patientId,
        attachmentId,
        extractionId: extraction.id,
        performedDate,
        tests: normalized.tests,
        reviewStatus: 'ai_confirmed',
        userId,
        performedBy: normalized.provider?.labName || normalized.provider?.doctorName || null,
      })

      return { extraction: updated, labResults: inserted }
    })
  }

  /**
   * Writes prepared tests into `lab_results`. Duplicate rows that already
   * exist for the same patient and sampling date (from another document or a
   * manual entry) are skipped so re-uploading a report does not double the
   * patient's record.
   */
  private async insertLabResults(
    tx: Transaction,
    params: {
      patientId: string
      attachmentId: string
      extractionId: string
      performedDate: Date
      tests: ExtractedTest[]
      reviewStatus: 'ai_pending' | 'ai_confirmed'
      userId?: string
      performedBy?: string | null
    },
  ): Promise<LabResultRow[]> {
    if (params.tests.length === 0) return []

    const existing = await tx
      .select({
        testName: labResults.testName,
        value: labResults.value,
        unit: labResults.unit,
      })
      .from(labResults)
      .where(
        and(
          eq(labResults.patientId, params.patientId),
          eq(labResults.performedDate, params.performedDate),
          or(
            isNull(labResults.extractionId),
            ne(labResults.extractionId, params.extractionId),
          ),
        ),
      )

    const existingKeys = new Set(
      existing.map((row) => this.labResultKey(row.testName, row.value, row.unit)),
    )
    const tests = params.tests.filter(
      (test) => !existingKeys.has(this.labResultKey(test.name, test.value, test.unit)),
    )
    if (tests.length === 0) return []

    const autoRecorded = params.reviewStatus === 'ai_pending'
    const performedBy = params.performedBy
      ? params.performedBy.replace(/\s+/g, ' ').trim().slice(0, 200)
      : null
    const rows: LabResultInsert[] = tests.map((test) => ({
      patientId: params.patientId,
      category: normalizeCategory(test.category),
      testName: test.name,
      testCode: null,
      value: test.value ?? null,
      unit: test.unit ?? null,
      referenceRangeLow: test.referenceLow ?? null,
      referenceRangeHigh: test.referenceHigh ?? null,
      isAbnormal:
        test.abnormalFlag ?? computeAbnormal(test.value, test.referenceLow, test.referenceHigh),
      reportType: 'simple',
      reportData: {
        extractionId: params.extractionId,
        sourceAttachmentId: params.attachmentId,
        confidence: test.confidence ?? null,
        page: test.page ?? null,
        nameEn: test.nameEn ?? null,
        autoRecorded,
      },
      performedDate: params.performedDate,
      performedBy,
      notes: test.notes ?? null,
      sourceAttachmentId: params.attachmentId,
      extractionId: params.extractionId,
      reviewStatus: params.reviewStatus,
      validatedById: params.userId ?? null,
      validatedAt: params.userId ? new Date() : null,
    }))

    return tx.insert(labResults).values(rows).returning()
  }

  private labResultKey(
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

  async reprocess(patientId: string, attachmentId: string): Promise<ExtractionRow> {
    const extraction = await this.findExtraction(patientId, attachmentId)

    if (!extraction) {
      if (!this.isEnabled()) {
        throw new AppError('Document AI is not enabled', 503)
      }
      const queued = await this.enqueueForAttachmentIds(patientId, [attachmentId])
      if (queued === 0) {
        throw new AppError('This document type cannot be processed', 400)
      }
      const created = await this.findExtraction(patientId, attachmentId)
      if (!created) {
        throw new AppError('Failed to queue document extraction', 500)
      }
      return created
    }

    if (extraction.status === 'confirmed') {
      throw new ConflictError('Confirmed extractions cannot be reprocessed')
    }
    if (extraction.status === 'processing') {
      throw new ConflictError('This extraction is already being processed')
    }

    return this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(documentExtractions)
        .set({
          status: 'pending',
          error: null,
          attempts: 0,
          processedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(documentExtractions.id, extraction.id))
        .returning()

      await tx
        .insert(documentProcessingJobs)
        .values({ attachmentId })
        .onConflictDoUpdate({
          target: documentProcessingJobs.attachmentId,
          set: {
            status: 'queued',
            attempts: 0,
            nextAttemptAt: new Date(),
            lockedAt: null,
            lastError: null,
          },
        })

      return updated
    })
  }

  /**
   * Re-queues jobs left in `processing` after a crash or forced restart.
   */
  async recoverStaleJobs(maxAgeMs = 10 * 60 * 1000): Promise<number> {
    const cutoff = new Date(Date.now() - maxAgeMs)

    const stale = await this.db
      .update(documentProcessingJobs)
      .set({ status: 'queued', lockedAt: null, nextAttemptAt: new Date() })
      .where(
        and(
          eq(documentProcessingJobs.status, 'processing'),
          or(
            isNull(documentProcessingJobs.lockedAt),
            lte(documentProcessingJobs.lockedAt, cutoff),
          ),
        ),
      )
      .returning({ attachmentId: documentProcessingJobs.attachmentId })

    if (stale.length === 0) return 0

    await this.db
      .update(documentExtractions)
      .set({ status: 'pending', updatedAt: new Date() })
      .where(
        inArray(
          documentExtractions.attachmentId,
          stale.map((row) => row.attachmentId),
        ),
      )

    return stale.length
  }

  /**
   * Claims and processes a single queued job.
   * Returns true when a job was found (even if processing failed).
   */
  async processNextJob(): Promise<boolean> {
    if (!this.isEnabled()) return false

    const job = await this.claimNextJob()
    if (!job) return false

    try {
      const [attachment] = await this.db
        .select()
        .from(attachments)
        .where(eq(attachments.id, job.attachmentId))

      if (!attachment || attachment.isDeleted) {
        throw new Error('Attachment is no longer available')
      }

      const [extraction] = await this.db
        .select()
        .from(documentExtractions)
        .where(eq(documentExtractions.attachmentId, job.attachmentId))

      if (!extraction) {
        throw new Error('Extraction record is missing')
      }

      await this.db
        .update(documentExtractions)
        .set({ status: 'processing', error: null, updatedAt: new Date() })
        .where(eq(documentExtractions.id, extraction.id))

      const mimeType = this.resolveMimeType(attachment.mimeType, attachment.fileName)
      if (!mimeType) {
        throw new Error(`Unsupported document type: ${attachment.mimeType}`)
      }

      const maxBytes = env.DOCUMENT_AI_MAX_FILE_MB * 1024 * 1024
      if (attachment.fileSize > maxBytes) {
        throw new Error(`Document exceeds the ${env.DOCUMENT_AI_MAX_FILE_MB} MB processing limit`)
      }

      const buffer = await this.readFileBuffer(attachment)
      if (buffer.length === 0) {
        throw new Error('Stored file is empty')
      }
      if (buffer.length > maxBytes) {
        throw new Error(`Document exceeds the ${env.DOCUMENT_AI_MAX_FILE_MB} MB processing limit`)
      }

      const result = await this.provider.extract({
        buffer,
        mimeType,
        fileName: attachment.fileName,
        requestId: `doc-${job.id}`,
        bypassCache: job.attempts > 1,
      })

      const preparedTests = prepareTestsForLabResults(result.data.tests)
      const preparedData: ExtractedDocument = { ...result.data, tests: preparedTests }
      const processedAt = new Date()
      const performedDate = this.resolvePerformedDate(preparedData, {
        ...extraction,
        processedAt,
      })

      await this.db.transaction(async (tx) => {
        const [updated] = await tx
          .update(documentExtractions)
          .set({
            status: 'completed',
            documentType: result.data.documentType ?? null,
            rawText: result.rawText,
            structuredData: preparedData,
            confidence: result.data.confidence !== null && result.data.confidence !== undefined
              ? String(result.data.confidence)
              : null,
            model: result.model,
            promptVersion: result.promptVersion || env.DOCUMENT_AI_PROMPT_VERSION,
            pageCount: result.pages ?? this.inferPageCount(result.data),
            error: null,
            processedAt,
            updatedAt: processedAt,
          })
          .where(eq(documentExtractions.id, extraction.id))
          .returning({ id: documentExtractions.id })

        if (!updated) throw new Error('Extraction record is missing')

        // Record the extracted tests immediately. The rows are flagged as
        // AI-generated and pending review; a clinician can remove any row
        // that does not match the source document.
        if (env.DOCUMENT_AI_AUTO_RECORD) {
          await tx.delete(labResults).where(eq(labResults.extractionId, extraction.id))
          await this.insertLabResults(tx, {
            patientId: extraction.patientId,
            attachmentId: extraction.attachmentId,
            extractionId: extraction.id,
            performedDate,
            tests: preparedTests,
            reviewStatus: 'ai_pending',
            performedBy: preparedData.provider?.labName || preparedData.provider?.doctorName || null,
          })
        }
      })

      await this.db
        .update(documentProcessingJobs)
        .set({ status: 'completed', lockedAt: null, lastError: null })
        .where(eq(documentProcessingJobs.id, job.id))

      return true
    } catch (error) {
      await this.handleJobFailure(job, error)
      return true
    }
  }

  private async claimNextJob(): Promise<typeof documentProcessingJobs.$inferSelect | null> {
    return this.db.transaction(async (tx) => {
      const [candidate] = await tx
        .select()
        .from(documentProcessingJobs)
        .where(
          and(
            eq(documentProcessingJobs.status, 'queued'),
            lte(documentProcessingJobs.nextAttemptAt, new Date()),
          ),
        )
        .orderBy(asc(documentProcessingJobs.createdAt))
        .limit(1)
        .for('update', { skipLocked: true })

      if (!candidate) return null

      const [claimed] = await tx
        .update(documentProcessingJobs)
        .set({
          status: 'processing',
          lockedAt: new Date(),
          attempts: sql`${documentProcessingJobs.attempts} + 1`,
        })
        .where(eq(documentProcessingJobs.id, candidate.id))
        .returning()

      return claimed ?? null
    })
  }

  private async handleJobFailure(
    job: typeof documentProcessingJobs.$inferSelect,
    error: unknown,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : 'Unknown extraction error'
    const statusCode = error instanceof AppError ? error.statusCode : null
    const attempts = job.attempts
    const maxAttempts = env.DOCUMENT_AI_MAX_ATTEMPTS

    // 429/503 mean another document is using the model: retry soon without
    // consuming an attempt, otherwise a busy queue would permanently fail jobs.
    const busy = statusCode === 429 || statusCode === 503
    // Client errors (bad file, too large, unreadable) will not improve on retry.
    const permanent =
      statusCode === 400 || statusCode === 413 || statusCode === 415 || statusCode === 422
    const exhausted = permanent || attempts >= maxAttempts

    if (busy) {
      const restored = Math.max(0, attempts - 1)
      const delayMs = env.DOCUMENT_AI_BUSY_RETRY_MS
      await this.db
        .update(documentExtractions)
        .set({
          status: 'pending',
          error: message,
          attempts: restored,
          updatedAt: new Date(),
        })
        .where(eq(documentExtractions.attachmentId, job.attachmentId))

      await this.db
        .update(documentProcessingJobs)
        .set({
          status: 'queued',
          lockedAt: null,
          lastError: message,
          attempts: restored,
          nextAttemptAt: new Date(Date.now() + delayMs),
        })
        .where(eq(documentProcessingJobs.id, job.id))

      console.warn(
        `Document extraction job ${job.id} deferred for ${delayMs}ms: service busy`,
      )
      return
    }

    await this.db
      .update(documentExtractions)
      .set({
        status: exhausted ? 'failed' : 'pending',
        error: message,
        attempts: permanent ? maxAttempts : attempts,
        updatedAt: new Date(),
      })
      .where(eq(documentExtractions.attachmentId, job.attachmentId))

    if (exhausted) {
      await this.db
        .update(documentProcessingJobs)
        .set({ status: 'failed', lockedAt: null, lastError: message })
        .where(eq(documentProcessingJobs.id, job.id))
      console.warn(
        `Document extraction job ${job.id} failed permanently (status=${statusCode ?? 'n/a'}): ${message}`,
      )
      return
    }

    const delayMs = Math.min(
      env.DOCUMENT_AI_RETRY_MAX_DELAY_MS,
      10_000 * 2 ** Math.max(0, attempts - 1),
    )
    await this.db
      .update(documentProcessingJobs)
      .set({
        status: 'queued',
        lockedAt: null,
        lastError: message,
        nextAttemptAt: new Date(Date.now() + delayMs),
      })
      .where(eq(documentProcessingJobs.id, job.id))

    console.warn(
      `Document extraction job ${job.id} will retry in ${delayMs}ms (attempt ${attempts}/${maxAttempts}): ${message}`,
    )
  }

  private inferPageCount(data: ExtractedDocument): number | null {
    const pages = data.tests
      .map((test) => test.page)
      .filter((page): page is number => typeof page === 'number' && page > 0)
    return pages.length > 0 ? Math.max(...pages) : null
  }

  private async findExtraction(
    patientId: string,
    attachmentId: string,
  ): Promise<ExtractionRow | null> {
    const [row] = await this.db
      .select({ extraction: documentExtractions })
      .from(documentExtractions)
      .innerJoin(attachments, eq(attachments.id, documentExtractions.attachmentId))
      .where(
        and(
          eq(documentExtractions.attachmentId, attachmentId),
          eq(documentExtractions.patientId, patientId),
          eq(attachments.isDeleted, false),
        ),
      )

    return row?.extraction ?? null
  }

  private async getExtractionOrThrow(
    patientId: string,
    attachmentId: string,
  ): Promise<ExtractionRow> {
    const extraction = await this.findExtraction(patientId, attachmentId)
    if (!extraction) throw new NotFoundError('Document extraction')
    return extraction
  }

  private countExtractedTests(structuredData: unknown): number {
    if (!structuredData || typeof structuredData !== 'object') return 0
    const tests = (structuredData as { tests?: unknown }).tests
    return Array.isArray(tests) ? tests.length : 0
  }

  private resolveMimeType(mimeType: string, fileName: string): string | null {
    if (SUPPORTED_MIME_TYPES.has(mimeType)) return mimeType
    const extension = Object.keys(EXTENSION_TO_MIME).find((ext) =>
      fileName.toLowerCase().endsWith(ext),
    )
    return extension ? EXTENSION_TO_MIME[extension] : null
  }

  private resolvePerformedDate(data: ExtractedDocument, extraction: ExtractionRow): Date {
    const reportDate = data.provider?.reportDate
    if (reportDate) {
      const parsed = new Date(`${reportDate}T00:00:00.000Z`)
      if (!Number.isNaN(parsed.getTime())) return parsed
    }
    return extraction.processedAt ?? extraction.createdAt ?? new Date()
  }

  private async readFileBuffer(attachment: AttachmentRow): Promise<Buffer> {
    const target = attachment.storagePath || attachment.filePath.replace('/uploads/', '')
    if (!target) throw new Error('Attachment has no storage path')

    if (env.STORAGE_DRIVER === 'local') {
      return fs.readFile(fileService.getAbsolutePath(target))
    }

    const result = await fileService.getFileStream(target)
    if (!result) throw new Error('Stored file was not found')

    const stream = result.stream as unknown as {
      readFile?: () => Promise<Buffer>
      [Symbol.asyncIterator]?: () => AsyncIterator<Buffer>
    }

    if (typeof stream.readFile === 'function') {
      return stream.readFile()
    }

    if (typeof stream[Symbol.asyncIterator] === 'function') {
      const chunks: Buffer[] = []
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        chunks.push(Buffer.from(chunk))
      }
      return Buffer.concat(chunks)
    }

    throw new Error('Unable to read the stored file')
  }
}
