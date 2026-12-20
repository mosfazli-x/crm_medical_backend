import { and, asc, desc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm'
import type { DB } from '../../db/client'
import {
  icdCodes,
  visitDiagnoses,
  visitScribeSessions,
  visits,
  vitalSigns,
} from '../../db/schema'
import { env } from '../../config/env'
import { AppError, ConflictError, NotFoundError, ValidationError } from '../../shared/errors'
import { AuditService } from '../../shared/services/audit.service'
import {
  ScribeDraftSchema,
  parseAiScribeDraft,
  type ApproveScribeSessionDto,
  type CreateScribeSessionDto,
  type ScribeDraft,
  type ScribeSessionStatus,
} from './visit-scribe.schema'
import {
  finalizeScribeDraft,
  normalizeDraftVitals,
  planVisitApproval,
  resolveDraftIcdCodes,
  type IcdLookup,
  type VisitApprovalPlan,
} from './visit-scribe.draft'
import {
  deleteScribeAudio,
  detectAudioFormat,
  readScribeAudio,
  saveScribeAudio,
} from './visit-scribe.audio'
import type { ScribeSttProvider } from './visit-scribe.stt'
import { createScribeSttProvider } from './visit-scribe.stt'
import {
  VISIT_SCRIBE_PROMPT_VERSION,
  VISIT_SCRIBE_SYSTEM_PROMPT,
  buildScribeExtractionUserPrompt,
} from './visit-scribe.prompt'
import { visitScribeAiService, type ScribeExtractionGenerator } from './visit-scribe.ai'

export type ScribeSessionRow = typeof visitScribeSessions.$inferSelect

export interface SanitizedScribeSession {
  id: string
  visitId: string
  patientId: string
  createdById: string | null
  status: string
  language: string
  consentConfirmed: boolean
  consentConfirmedAt: Date
  consentConfirmedById: string | null
  audio: {
    hasAudio: boolean
    mimeType: string | null
    sizeBytes: number | null
    durationMs: number | null
    retentionUntil: Date | null
    deletedAt: Date | null
  }
  transcription: {
    provider: string | null
    model: string | null
    durationMs: number | null
    detectedLanguage: string | null
    transcribedAt: Date | null
  }
  transcript: string | null
  originalTranscript: string | null
  transcriptSegments: Array<{ startMs: number; endMs: number; text: string }>
  extraction: {
    provider: string | null
    model: string | null
    promptVersion: string | null
    extractedAt: Date | null
  }
  draft: Record<string, unknown> | null
  error: {
    stage: string | null
    code: string | null
    message: string | null
  } | null
  approval: {
    approvedAt: Date
    approvedById: string | null
    result: Record<string, unknown> | null
  } | null
  discardedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

/**
 * Public representation of a session. The private audio file name (`audioPath`)
 * is deliberately never exposed to clients.
 */
export function sanitizeScribeSession(row: ScribeSessionRow): SanitizedScribeSession {
  const hasError = Boolean(row.errorStage || row.errorCode || row.errorMessage)
  return {
    id: row.id,
    visitId: row.visitId,
    patientId: row.patientId,
    createdById: row.createdById,
    status: row.status,
    language: row.language,
    consentConfirmed: row.consentConfirmed,
    consentConfirmedAt: row.consentConfirmedAt,
    consentConfirmedById: row.consentConfirmedById,
    audio: {
      hasAudio: Boolean(row.audioPath) && !row.audioDeletedAt,
      mimeType: row.audioMimeType,
      sizeBytes: row.audioSizeBytes,
      durationMs: row.audioDurationMs,
      retentionUntil: row.audioRetentionUntil,
      deletedAt: row.audioDeletedAt,
    },
    transcription: {
      provider: row.sttProvider,
      model: row.sttModel,
      durationMs: row.sttDurationMs,
      detectedLanguage: row.detectedLanguage,
      transcribedAt: row.transcribedAt,
    },
    transcript: row.transcript,
    originalTranscript: row.originalTranscript,
    transcriptSegments: row.transcriptSegments ?? [],
    extraction: {
      provider: row.extractionProvider,
      model: row.extractionModel,
      promptVersion: row.extractionPromptVersion,
      extractedAt: row.extractedAt,
    },
    draft: row.draft ?? null,
    error: hasError
      ? { stage: row.errorStage, code: row.errorCode, message: row.errorMessage }
      : null,
    approval: row.approvedAt
      ? {
          approvedAt: row.approvedAt,
          approvedById: row.approvedById,
          result: row.approvalResult ?? null,
        }
      : null,
    discardedAt: row.discardedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

type ScribeFailureStage = 'transcription' | 'extraction'

interface ScribeFailure {
  stage: ScribeFailureStage
  code: string
  message: string
}

/**
 * Converts provider errors into a small, safe failure record. Raw provider
 * messages, audio content and transcript text are never stored on the session.
 */
export function classifyScribeFailure(error: unknown, stage: ScribeFailureStage): ScribeFailure {
  const serviceLabel = stage === 'transcription' ? 'سرویس رونویسی' : 'سرویس هوش مصنوعی'

  if (error instanceof AppError) {
    const message = error.message
    if (stage === 'transcription' && /no speech/i.test(message)) {
      return {
        stage,
        code: 'empty_transcript',
        message: 'در ضبط صدا گفتاری تشخیص داده نشد؛ لطفاً دوباره ضبط کنید.',
      }
    }
    if (/not configured/i.test(message)) {
      return {
        stage,
        code: 'provider_not_configured',
        message: `${serviceLabel} پیکربندی نشده است؛ با مدیر سامانه تماس بگیرید.`,
      }
    }
    if (/authentication failed/i.test(message)) {
      return {
        stage,
        code: 'provider_auth',
        message: `احراز هویت ${serviceLabel} ناموفق بود؛ با مدیر سامانه تماس بگیرید.`,
      }
    }
    switch (error.statusCode) {
      case 429:
        return {
          stage,
          code: 'provider_busy',
          message: `${serviceLabel} در حال حاضر شلوغ است؛ لطفاً چند لحظه بعد دوباره تلاش کنید.`,
        }
      case 504:
        return {
          stage,
          code: 'provider_timeout',
          message: `${serviceLabel} به موقع پاسخ نداد؛ لطفاً دوباره تلاش کنید.`,
        }
      case 410:
        return {
          stage,
          code: 'audio_missing',
          message: 'فایل صوتی در دسترس نیست؛ لطفاً دوباره ضبط کنید.',
        }
      case 413:
        return {
          stage,
          code: 'audio_too_large',
          message: 'حجم فایل صوتی بیش از حد مجاز است.',
        }
      case 422:
        if (stage === 'transcription') {
          return {
            stage,
            code: 'provider_rejected',
            message: 'فایل صوتی توسط سرویس رونویسی پذیرفته نشد؛ لطفاً دوباره ضبط کنید.',
          }
        }
        return {
          stage,
          code: 'request_rejected',
          message: 'درخواست توسط سرویس هوش مصنوعی رد شد؛ لطفاً دوباره تلاش کنید.',
        }
      case 503:
        return {
          stage,
          code: 'provider_unavailable',
          message: `${serviceLabel} موقتاً در دسترس نیست؛ لطفاً دوباره تلاش کنید.`,
        }
      default:
        if (stage === 'extraction' && error.statusCode === 502) {
          return {
            stage,
            code: 'invalid_ai_output',
            message: 'سرویس هوش مصنوعی خروجی معتبری برنگرداند؛ لطفاً دوباره تلاش کنید.',
          }
        }
        return {
          stage,
          code: 'provider_error',
          message: `${serviceLabel} پاسخ نامعتبری برگرداند؛ لطفاً دوباره تلاش کنید.`,
        }
    }
  }

  return {
    stage,
    code: 'unexpected_error',
    message: 'خطای غیرمنتظره‌ای رخ داد؛ لطفاً دوباره تلاش کنید.',
  }
}

function isUniqueViolation(error: unknown): boolean {
  const matches = (candidate: unknown) =>
    typeof candidate === 'object' &&
    candidate !== null &&
    (candidate as { code?: unknown }).code === '23505'
  if (matches(error)) return true
  return matches((error as { cause?: unknown } | null)?.cause)
}

function formatLocalDateOnly(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function toNumericString(value: number | null): string | null {
  return value === null ? null : String(value)
}

export class VisitScribeService {
  private readonly audit: AuditService

  constructor(
    private db: DB,
    private stt: ScribeSttProvider = createScribeSttProvider(),
    private ai: ScribeExtractionGenerator = visitScribeAiService,
  ) {
    this.audit = new AuditService(db)
  }

  private ensureEnabled() {
    if (!env.VISIT_SCRIBE_ENABLED) {
      throw new AppError('Visit scribe is disabled', 503)
    }
  }

  private async loadSession(visitId: string, sessionId: string): Promise<ScribeSessionRow> {
    const [row] = await this.db
      .select()
      .from(visitScribeSessions)
      .where(and(eq(visitScribeSessions.id, sessionId), eq(visitScribeSessions.visitId, visitId)))
      .limit(1)
    if (!row) throw new NotFoundError('Scribe session')
    return row
  }

  /* ─────────────────────────── Session lifecycle ─────────────────────────── */

  async createSession(
    visitId: string,
    dto: CreateScribeSessionDto,
    userId?: string,
  ): Promise<SanitizedScribeSession> {
    this.ensureEnabled()

    const [visit] = await this.db
      .select({ id: visits.id, patientId: visits.patientId })
      .from(visits)
      .where(eq(visits.id, visitId))
      .limit(1)
    if (!visit) throw new NotFoundError('Visit')

    const [approved] = await this.db
      .select({ id: visitScribeSessions.id })
      .from(visitScribeSessions)
      .where(
        and(eq(visitScribeSessions.visitId, visitId), eq(visitScribeSessions.status, 'approved')),
      )
      .limit(1)
    if (approved) {
      throw new ConflictError('This visit already has an approved scribe session')
    }

    const now = new Date()
    const language = (dto.language?.trim().toLowerCase() || env.VISIT_SCRIBE_STT_LANGUAGE || 'fa')
      .slice(0, 10)

    const [row] = await this.db
      .insert(visitScribeSessions)
      .values({
        visitId,
        patientId: visit.patientId,
        createdById: userId ?? null,
        status: 'consented',
        language,
        consentConfirmed: true,
        consentConfirmedAt: now,
        consentConfirmedById: userId ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()

    if (!row) throw new AppError('Failed to create scribe session', 500)
    return sanitizeScribeSession(row)
  }

  async listSessions(visitId: string): Promise<SanitizedScribeSession[]> {
    this.ensureEnabled()

    const [visit] = await this.db
      .select({ id: visits.id })
      .from(visits)
      .where(eq(visits.id, visitId))
      .limit(1)
    if (!visit) throw new NotFoundError('Visit')

    const rows = await this.db
      .select()
      .from(visitScribeSessions)
      .where(eq(visitScribeSessions.visitId, visitId))
      .orderBy(desc(visitScribeSessions.createdAt))
      .limit(20)

    return rows.map(sanitizeScribeSession)
  }

  async getSession(visitId: string, sessionId: string): Promise<SanitizedScribeSession> {
    this.ensureEnabled()
    return sanitizeScribeSession(await this.loadSession(visitId, sessionId))
  }

  /* ─────────────────────────── Audio & transcription ─────────────────────────── */

  async uploadAudio(
    visitId: string,
    sessionId: string,
    input: { buffer: Buffer; durationMs?: number },
    _userId?: string,
  ): Promise<SanitizedScribeSession> {
    this.ensureEnabled()

    const session = await this.loadSession(visitId, sessionId)
    if (session.status === 'approved') {
      throw new ConflictError('An approved session cannot be modified')
    }
    if (session.status === 'discarded') {
      throw new ConflictError('This session has been discarded')
    }
    const canUpload =
      session.status === 'consented' ||
      (session.status === 'failed' && session.errorStage === 'transcription')
    if (!canUpload) {
      throw new ConflictError(
        'Audio can only be uploaded for a new recording or after a failed transcription',
      )
    }
    if (!this.stt.isAvailable()) {
      throw new AppError('Visit scribe transcription service is not configured', 503)
    }

    const buffer = input.buffer
    if (!buffer || buffer.length === 0) {
      throw new ValidationError('Audio recording is empty')
    }
    const maxBytes = env.VISIT_SCRIBE_MAX_AUDIO_MB * 1024 * 1024
    if (buffer.length > maxBytes) {
      throw new AppError(
        `Audio recording exceeds the ${env.VISIT_SCRIBE_MAX_AUDIO_MB} MB limit`,
        413,
      )
    }
    const maxDurationMs = env.VISIT_SCRIBE_MAX_RECORDING_MINUTES * 60_000
    if (input.durationMs !== undefined && input.durationMs > maxDurationMs * 1.05) {
      throw new AppError(
        `Audio recording exceeds the ${env.VISIT_SCRIBE_MAX_RECORDING_MINUTES}-minute limit`,
        422,
      )
    }

    const format = detectAudioFormat(buffer)
    if (!format) {
      throw new AppError('Unsupported audio format', 415)
    }

    const now = new Date()
    const previousAudio = session.audioPath
    const storedName = await saveScribeAudio(buffer, format.extension)

    try {
      const [updated] = await this.db
        .update(visitScribeSessions)
        .set({
          status: 'transcribing',
          audioPath: storedName,
          audioMimeType: format.mimeType,
          audioSizeBytes: buffer.length,
          audioDurationMs: input.durationMs ?? null,
          audioRetentionUntil: new Date(
            now.getTime() + env.VISIT_SCRIBE_AUDIO_RETENTION_HOURS * 3_600_000,
          ),
          audioDeletedAt: null,
          transcript: null,
          originalTranscript: null,
          transcriptSegments: [],
          transcribedAt: null,
          detectedLanguage: null,
          sttProvider: null,
          sttModel: null,
          sttDurationMs: null,
          extractionProvider: null,
          extractionModel: null,
          extractionPromptVersion: null,
          aiExtraction: null,
          draft: null,
          extractedAt: null,
          errorStage: null,
          errorCode: null,
          errorMessage: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(visitScribeSessions.id, sessionId),
            eq(visitScribeSessions.status, session.status),
          ),
        )
        .returning()

      if (!updated) {
        throw new ConflictError('The scribe session changed while uploading; reload and try again')
      }

      if (previousAudio && previousAudio !== storedName) {
        await deleteScribeAudio(previousAudio)
      }

      void this.runTranscription(sessionId)
      return sanitizeScribeSession(updated)
    } catch (error) {
      await deleteScribeAudio(storedName)
      throw error
    }
  }

  async retryTranscription(
    visitId: string,
    sessionId: string,
  ): Promise<SanitizedScribeSession> {
    this.ensureEnabled()

    const session = await this.loadSession(visitId, sessionId)
    if (session.status === 'approved' || session.status === 'discarded') {
      throw new ConflictError('This session can no longer be modified')
    }
    if (session.status !== 'failed' || session.errorStage !== 'transcription') {
      throw new ConflictError('Only a failed transcription can be retried')
    }
    if (!session.audioPath || session.audioDeletedAt) {
      throw new ConflictError('The recording is no longer available; upload a new recording')
    }
    if (!this.stt.isAvailable()) {
      throw new AppError('Visit scribe transcription service is not configured', 503)
    }

    const now = new Date()
    const [updated] = await this.db
      .update(visitScribeSessions)
      .set({
        status: 'transcribing',
        errorStage: null,
        errorCode: null,
        errorMessage: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(visitScribeSessions.id, sessionId),
          eq(visitScribeSessions.status, 'failed'),
          eq(visitScribeSessions.errorStage, 'transcription'),
        ),
      )
      .returning()

    if (!updated) {
      throw new ConflictError('The scribe session changed; reload and try again')
    }

    void this.runTranscription(sessionId)
    return sanitizeScribeSession(updated)
  }

  private async runTranscription(sessionId: string): Promise<void> {
    try {
      const [session] = await this.db
        .select()
        .from(visitScribeSessions)
        .where(eq(visitScribeSessions.id, sessionId))
        .limit(1)
      if (!session || session.status !== 'transcribing') return

      if (!session.audioPath) {
        await this.failSession(sessionId, 'transcribing', {
          stage: 'transcription',
          code: 'audio_missing',
          message: 'فایل صوتی در دسترس نیست؛ لطفاً دوباره ضبط کنید.',
        })
        return
      }

      const buffer = await readScribeAudio(session.audioPath)
      const result = await this.stt.transcribe({
        buffer,
        mimeType: session.audioMimeType || 'audio/webm',
        filename: session.audioPath,
        language: session.language,
      })

      const now = new Date()
      const keepAudio = env.VISIT_SCRIBE_KEEP_AUDIO
      if (!keepAudio) {
        await deleteScribeAudio(session.audioPath)
      }

      await this.db
        .update(visitScribeSessions)
        .set({
          status: 'transcribed',
          transcript: result.text,
          originalTranscript: result.text,
          transcriptSegments: result.segments,
          detectedLanguage: result.language,
          sttProvider: result.provider,
          sttModel: result.model,
          sttDurationMs: result.durationMs,
          ...(result.durationMs !== null && session.audioDurationMs === null
            ? { audioDurationMs: result.durationMs }
            : {}),
          transcribedAt: now,
          ...(keepAudio ? {} : { audioPath: null, audioDeletedAt: now }),
          errorStage: null,
          errorCode: null,
          errorMessage: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(visitScribeSessions.id, sessionId),
            eq(visitScribeSessions.status, 'transcribing'),
          ),
        )
    } catch (error) {
      const failure = classifyScribeFailure(error, 'transcription')
      await this.failSession(sessionId, 'transcribing', failure)
      console.warn(`[visit-scribe] transcription failed for session ${sessionId}: ${failure.code}`)
    }
  }

  /* ─────────────────────────── Transcript & draft ─────────────────────────── */

  async updateTranscript(
    visitId: string,
    sessionId: string,
    dto: { transcript: string },
  ): Promise<SanitizedScribeSession> {
    this.ensureEnabled()

    const session = await this.loadSession(visitId, sessionId)
    if (session.status === 'approved' || session.status === 'discarded') {
      throw new ConflictError('This session can no longer be modified')
    }
    if (session.status === 'transcribing' || session.status === 'extracting') {
      throw new ConflictError('The session is currently processing; wait for it to finish')
    }
    if (session.status === 'consented') {
      throw new ConflictError('Transcribe or record audio before editing the transcript')
    }

    const transcript = dto.transcript.trim()
    const now = new Date()
    const [updated] = await this.db
      .update(visitScribeSessions)
      .set({
        transcript,
        originalTranscript: session.originalTranscript ?? transcript,
        status: 'transcribed',
        // Editing the transcript invalidates any draft built from the old text.
        extractionProvider: null,
        extractionModel: null,
        extractionPromptVersion: null,
        aiExtraction: null,
        draft: null,
        extractedAt: null,
        errorStage: null,
        errorCode: null,
        errorMessage: null,
        updatedAt: now,
      })
      .where(eq(visitScribeSessions.id, sessionId))
      .returning()

    if (!updated) throw new NotFoundError('Scribe session')
    return sanitizeScribeSession(updated)
  }

  async extractDraft(
    visitId: string,
    sessionId: string,
    dto: { transcript?: string } | undefined,
    _userId?: string,
  ): Promise<SanitizedScribeSession> {
    this.ensureEnabled()

    const session = await this.loadSession(visitId, sessionId)
    if (session.status === 'approved' || session.status === 'discarded') {
      throw new ConflictError('This session can no longer be modified')
    }
    if (session.status === 'transcribing' || session.status === 'extracting') {
      throw new ConflictError('The session is currently processing; wait for it to finish')
    }
    if (session.status === 'consented') {
      throw new ConflictError('Transcribe or enter a transcript before generating a draft')
    }

    const override = dto?.transcript?.trim()
    const effectiveTranscript = override || (session.transcript?.trim() ?? '')
    if (!effectiveTranscript) {
      throw new ConflictError('The transcript is empty; transcribe or enter a transcript first')
    }
    if (!this.ai.isAvailable()) {
      throw new AppError('Visit scribe AI service is not configured', 503)
    }

    const now = new Date()
    const updates: Record<string, unknown> = {
      status: 'extracting',
      errorStage: null,
      errorCode: null,
      errorMessage: null,
      updatedAt: now,
    }
    if (override && override !== session.transcript) {
      updates.transcript = override
      if (!session.originalTranscript) updates.originalTranscript = override
      updates.extractionProvider = null
      updates.extractionModel = null
      updates.extractionPromptVersion = null
      updates.aiExtraction = null
      updates.draft = null
      updates.extractedAt = null
    }

    const [updated] = await this.db
      .update(visitScribeSessions)
      .set(updates)
      .where(
        and(
          eq(visitScribeSessions.id, sessionId),
          eq(visitScribeSessions.status, session.status),
        ),
      )
      .returning()

    if (!updated) {
      throw new ConflictError('The scribe session changed; reload and try again')
    }

    void this.runExtraction(sessionId)
    return sanitizeScribeSession(updated)
  }

  private async runExtraction(sessionId: string): Promise<void> {
    try {
      const [session] = await this.db
        .select()
        .from(visitScribeSessions)
        .where(eq(visitScribeSessions.id, sessionId))
        .limit(1)
      if (!session || session.status !== 'extracting') return

      const transcript = session.transcript?.trim() ?? ''
      if (!transcript) {
        await this.failSession(sessionId, 'extracting', {
          stage: 'extraction',
          code: 'no_transcript',
          message: 'متنی برای تحلیل وجود ندارد؛ لطفاً ابتدا متن گفت‌وگو را وارد کنید.',
        })
        return
      }

      const icdRows = await this.db
        .select({ code: icdCodes.code, title: icdCodes.title, titleFa: icdCodes.titleFa })
        .from(icdCodes)
        .where(eq(icdCodes.isActive, true))
        .orderBy(asc(icdCodes.code))
      if (icdRows.length === 0) {
        throw new AppError('The ICD-10 catalogue is empty; ask an administrator to reindex it', 503)
      }

      const lookup: IcdLookup = new Map(
        icdRows.map((row) => [
          row.code.toUpperCase(),
          { code: row.code, title: row.title, titleFa: row.titleFa },
        ]),
      )

      const [visit] = await this.db
        .select({ visitDate: visits.visitDate })
        .from(visits)
        .where(eq(visits.id, session.visitId))
        .limit(1)
      if (!visit) throw new NotFoundError('Visit')

      const userPrompt = buildScribeExtractionUserPrompt({
        transcript,
        icdCatalogue: icdRows
          .map((row) => `${row.code} | ${(row.titleFa || row.title).replace(/\s+/g, ' ').trim()}`)
          .join('\n'),
        visitDate: formatLocalDateOnly(visit.visitDate),
      })

      const generation = await this.ai.generate(VISIT_SCRIBE_SYSTEM_PROMPT, userPrompt)
      const rawDraft = parseAiScribeDraft(generation.raw)
      const draft = finalizeScribeDraft(rawDraft, {
        icdLookup: lookup,
        requestedLanguage: session.language,
        detectedLanguage: session.detectedLanguage,
      })

      const now = new Date()
      await this.db
        .update(visitScribeSessions)
        .set({
          status: 'extracted',
          draft: draft as unknown as Record<string, unknown>,
          aiExtraction: rawDraft as unknown as Record<string, unknown>,
          extractionProvider: generation.provider,
          extractionModel: generation.model,
          extractionPromptVersion: VISIT_SCRIBE_PROMPT_VERSION,
          extractedAt: now,
          errorStage: null,
          errorCode: null,
          errorMessage: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(visitScribeSessions.id, sessionId),
            eq(visitScribeSessions.status, 'extracting'),
          ),
        )
    } catch (error) {
      const failure = classifyScribeFailure(error, 'extraction')
      await this.failSession(sessionId, 'extracting', failure)
      console.warn(`[visit-scribe] extraction failed for session ${sessionId}: ${failure.code}`)
    }
  }

  async saveDraft(
    visitId: string,
    sessionId: string,
    dto: { draft: ScribeDraft },
  ): Promise<SanitizedScribeSession> {
    this.ensureEnabled()

    const session = await this.loadSession(visitId, sessionId)
    if (session.status === 'approved' || session.status === 'discarded') {
      throw new ConflictError('This session can no longer be modified')
    }
    if (session.status !== 'extracted') {
      throw new ConflictError('The draft can only be edited after a successful extraction')
    }

    const normalized = normalizeDraftVitals(dto.draft)
    const lookup = await this.loadIcdLookup(normalized.diagnoses.map((d) => d.icdCode))
    const resolved = resolveDraftIcdCodes(normalized, lookup)
    if (resolved.unknownCodes.length > 0) {
      throw new ValidationError(`Unknown ICD-10 code(s): ${resolved.unknownCodes.join(', ')}`, {
        unknownCodes: resolved.unknownCodes,
      })
    }

    const now = new Date()
    const [updated] = await this.db
      .update(visitScribeSessions)
      .set({
        draft: resolved.draft as unknown as Record<string, unknown>,
        updatedAt: now,
      })
      .where(
        and(
          eq(visitScribeSessions.id, sessionId),
          eq(visitScribeSessions.status, 'extracted'),
        ),
      )
      .returning()

    if (!updated) {
      throw new ConflictError('The scribe session changed; reload and try again')
    }
    return sanitizeScribeSession(updated)
  }

  /* ─────────────────────────── Approval ─────────────────────────── */

  async approve(
    visitId: string,
    sessionId: string,
    dto: ApproveScribeSessionDto,
    userId?: string,
  ): Promise<{ session: SanitizedScribeSession; alreadyApproved: boolean }> {
    this.ensureEnabled()

    let result: { row: ScribeSessionRow; alreadyApproved: boolean; plan: VisitApprovalPlan | null }

    try {
      result = await this.db.transaction(async (tx) => {
        const [session] = await tx
          .select()
          .from(visitScribeSessions)
          .where(
            and(
              eq(visitScribeSessions.id, sessionId),
              eq(visitScribeSessions.visitId, visitId),
            ),
          )
          .for('update')

        if (!session) throw new NotFoundError('Scribe session')

        if (session.status === 'approved') {
          return { row: session, alreadyApproved: true, plan: null }
        }
        if (session.status !== 'extracted') {
          throw new ConflictError('Only an extracted draft can be approved')
        }

        let draft: ScribeDraft
        if (dto.draft) {
          draft = dto.draft
        } else {
          const parsed = ScribeDraftSchema.safeParse(session.draft)
          if (!parsed.success) {
            throw new AppError(
              'There is no valid draft to approve; generate or save a draft first',
              422,
            )
          }
          draft = parsed.data
        }

        const [visit] = await tx
          .select()
          .from(visits)
          .where(eq(visits.id, visitId))
          .for('update')
        if (!visit) throw new NotFoundError('Visit')

        // Re-verify ICD codes inside the transaction, then build the plan.
        const normalized = normalizeDraftVitals(draft)
        const lookup = new Map<string, { code: string; title: string; titleFa: string | null }>()
        const codes = [
          ...new Set(
            normalized.diagnoses
              .map((diagnosis) => diagnosis.icdCode?.toUpperCase())
              .filter((code): code is string => Boolean(code)),
          ),
        ]
        if (codes.length > 0) {
          const rows = await tx
            .select({ code: icdCodes.code, title: icdCodes.title, titleFa: icdCodes.titleFa })
            .from(icdCodes)
            .where(and(inArray(icdCodes.code, codes), eq(icdCodes.isActive, true)))
          for (const row of rows) {
            lookup.set(row.code.toUpperCase(), row)
          }
        }
        const resolved = resolveDraftIcdCodes(normalized, lookup)
        if (resolved.unknownCodes.length > 0) {
          throw new ValidationError(
            `Unknown ICD-10 code(s): ${resolved.unknownCodes.join(', ')}`,
            { unknownCodes: resolved.unknownCodes },
          )
        }
        const finalDraft = resolved.draft

        const plan = planVisitApproval(
          finalDraft,
          {
            chiefComplaint: visit.chiefComplaint,
            historyOfPresentIllness: visit.historyOfPresentIllness,
            symptoms: visit.symptoms,
            examination: visit.examination,
            findings: visit.findings,
            assessment: visit.assessment,
            plan: visit.plan,
            nextVisitDate: visit.nextVisitDate,
          },
          {
            applySoap: dto.applySoap,
            applyVitals: dto.applyVitals,
            applyDiagnoses: dto.applyDiagnoses,
            applyFollowUpDate: dto.applyFollowUpDate,
            overwriteExistingFields: dto.overwriteExistingFields,
          },
        )

        const now = new Date()

        if (Object.keys(plan.visitUpdates).length > 0 || plan.resetReminder) {
          const updates: Record<string, unknown> = { ...plan.visitUpdates }
          if (plan.resetReminder) updates.reminderSentAt = null
          await tx.update(visits).set(updates).where(eq(visits.id, visitId))
        }

        let vitalSignId: string | null = null
        if (plan.vitalsCreate) {
          const v = plan.vitalsCreate
          const [insertedVital] = await tx
            .insert(vitalSigns)
            .values({
              patientId: session.patientId,
              visitId,
              recordedAt: now,
              bloodPressureSystolic: v.bloodPressureSystolic,
              bloodPressureDiastolic: v.bloodPressureDiastolic,
              heartRate: v.heartRate,
              respiratoryRate: v.respiratoryRate,
              temperatureCelsius: toNumericString(v.temperatureCelsius),
              oxygenSaturation: v.oxygenSaturation,
              weightKg: toNumericString(v.weightKg),
              heightCm: toNumericString(v.heightCm),
              bmi: toNumericString(v.bmi),
              painScore: v.painScore,
              notes: v.notes,
              recordedById: userId ?? null,
            })
            .returning({ id: vitalSigns.id })
          vitalSignId = insertedVital?.id ?? null
        }

        let diagnosisIds: string[] = []
        if (plan.diagnosisCreates.length > 0) {
          const insertedDiagnoses = await tx
            .insert(visitDiagnoses)
            .values(
              plan.diagnosisCreates.map((diagnosis) => ({
                patientId: session.patientId,
                visitId,
                icdCode: diagnosis.icdCode,
                description: diagnosis.description,
                diagnosisType: diagnosis.diagnosisType,
                certainty: diagnosis.certainty,
                diagnosedAt: now,
                notes: diagnosis.notes,
                createdById: userId ?? null,
              })),
            )
            .returning({ id: visitDiagnoses.id })
          diagnosisIds = insertedDiagnoses.map((row) => row.id)
        }

        const approvalResult = {
          visitFieldsUpdated: Object.keys(plan.visitUpdates),
          skippedFields: plan.skippedFields,
          nextVisitDateUpdated: 'nextVisitDate' in plan.visitUpdates,
          vitalSignId,
          diagnosisIds,
        }

        const [updated] = await tx
          .update(visitScribeSessions)
          .set({
            status: 'approved',
            draft: finalDraft as unknown as Record<string, unknown>,
            approvedAt: now,
            approvedById: userId ?? null,
            approvalResult: approvalResult as unknown as Record<string, unknown>,
            errorStage: null,
            errorCode: null,
            errorMessage: null,
            updatedAt: now,
          })
          .where(eq(visitScribeSessions.id, sessionId))
          .returning()

        if (!updated) throw new AppError('Failed to approve scribe session', 500)
        return { row: updated, alreadyApproved: false, plan }
      })
    } catch (error) {
      if (isUniqueViolation(error)) {
        const [existing] = await this.db
          .select()
          .from(visitScribeSessions)
          .where(
            and(
              eq(visitScribeSessions.id, sessionId),
              eq(visitScribeSessions.visitId, visitId),
            ),
          )
          .limit(1)
        if (existing?.status === 'approved') {
          return { session: sanitizeScribeSession(existing), alreadyApproved: true }
        }
        throw new ConflictError('This visit already has an approved scribe session')
      }
      throw error
    }

    if (!result.alreadyApproved && result.plan) {
      await this.audit.log({
        userId,
        action: 'scribe_approve',
        entityType: 'visit',
        entityId: visitId,
        newValues: {
          scribeSessionId: result.row.id,
          visitFieldsUpdated: Object.keys(result.plan.visitUpdates),
          skippedFields: result.plan.skippedFields,
          vitalsCreated: Boolean(result.plan.vitalsCreate),
          diagnosesCreated: result.plan.diagnosisCreates.length,
        },
      })
    }

    return {
      session: sanitizeScribeSession(result.row),
      alreadyApproved: result.alreadyApproved,
    }
  }

  /* ─────────────────────────── Discard & maintenance ─────────────────────────── */

  async discard(visitId: string, sessionId: string): Promise<SanitizedScribeSession> {
    this.ensureEnabled()

    const session = await this.loadSession(visitId, sessionId)
    if (session.status === 'approved') {
      throw new ConflictError('An approved session cannot be discarded')
    }
    if (session.status === 'discarded') {
      return sanitizeScribeSession(session)
    }

    const now = new Date()
    const audioToDelete = session.audioPath

    const [updated] = await this.db
      .update(visitScribeSessions)
      .set({
        status: 'discarded',
        discardedAt: now,
        audioPath: null,
        audioDeletedAt: session.audioDeletedAt ?? now,
        transcript: null,
        originalTranscript: null,
        transcriptSegments: [],
        transcribedAt: null,
        detectedLanguage: null,
        sttProvider: null,
        sttModel: null,
        sttDurationMs: null,
        extractionProvider: null,
        extractionModel: null,
        extractionPromptVersion: null,
        aiExtraction: null,
        draft: null,
        extractedAt: null,
        errorStage: null,
        errorCode: null,
        errorMessage: null,
        updatedAt: now,
      })
      .where(eq(visitScribeSessions.id, sessionId))
      .returning()

    if (audioToDelete) await deleteScribeAudio(audioToDelete)
    if (!updated) throw new NotFoundError('Scribe session')
    return sanitizeScribeSession(updated)
  }

  /** Deletes temporary audio files whose retention window has elapsed. */
  async cleanupExpiredAudio(now = new Date()): Promise<{ scanned: number; deleted: number }> {
    if (!env.VISIT_SCRIBE_ENABLED) return { scanned: 0, deleted: 0 }

    const rows = await this.db
      .select({ id: visitScribeSessions.id, audioPath: visitScribeSessions.audioPath })
      .from(visitScribeSessions)
      .where(
        and(
          isNotNull(visitScribeSessions.audioPath),
          isNotNull(visitScribeSessions.audioRetentionUntil),
          lte(visitScribeSessions.audioRetentionUntil, now),
        ),
      )
      .limit(200)

    let deleted = 0
    for (const row of rows) {
      const audioPath = row.audioPath
      if (!audioPath) continue
      await deleteScribeAudio(audioPath)
      deleted += 1
      await this.db
        .update(visitScribeSessions)
        .set({ audioPath: null, audioDeletedAt: now, updatedAt: now })
        .where(
          and(
            eq(visitScribeSessions.id, row.id),
            eq(visitScribeSessions.audioPath, audioPath),
          ),
        )
    }

    return { scanned: rows.length, deleted }
  }

  /**
   * Background jobs live in-process, so a restart interrupts any session that
   * was mid-transcription or mid-extraction. Mark those as failed on boot so
   * the clinician sees a retry option instead of a stuck spinner.
   */
  async recoverInterruptedSessions(now = new Date()): Promise<{ recovered: number }> {
    if (!env.VISIT_SCRIBE_ENABLED) return { recovered: 0 }

    const rows = await this.db
      .update(visitScribeSessions)
      .set({
        status: 'failed',
        errorStage: sql`CASE WHEN ${visitScribeSessions.status} = 'transcribing' THEN 'transcription' ELSE 'extraction' END`,
        errorCode: 'interrupted',
        errorMessage: 'پردازش به دلیل راه‌اندازی مجدد سرور قطع شد؛ لطفاً دوباره تلاش کنید.',
        updatedAt: now,
      })
      .where(inArray(visitScribeSessions.status, ['transcribing', 'extracting']))
      .returning({ id: visitScribeSessions.id })

    return { recovered: rows.length }
  }

  /* ─────────────────────────── Internals ─────────────────────────── */

  private async loadIcdLookup(codes: Array<string | null>): Promise<IcdLookup> {
    const lookup: IcdLookup = new Map()
    const unique = [
      ...new Set(
        codes
          .map((code) => code?.trim().toUpperCase())
          .filter((code): code is string => Boolean(code)),
      ),
    ]
    if (unique.length === 0) return lookup

    const rows = await this.db
      .select({ code: icdCodes.code, title: icdCodes.title, titleFa: icdCodes.titleFa })
      .from(icdCodes)
      .where(and(inArray(icdCodes.code, unique), eq(icdCodes.isActive, true)))

    for (const row of rows) {
      lookup.set(row.code.toUpperCase(), { code: row.code, title: row.title, titleFa: row.titleFa })
    }
    return lookup
  }

  private async failSession(
    sessionId: string,
    expectedStatus: ScribeSessionStatus,
    failure: ScribeFailure,
  ): Promise<void> {
    try {
      await this.db
        .update(visitScribeSessions)
        .set({
          status: 'failed',
          errorStage: failure.stage,
          errorCode: failure.code,
          errorMessage: failure.message,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(visitScribeSessions.id, sessionId),
            eq(visitScribeSessions.status, expectedStatus),
          ),
        )
    } catch (error) {
      console.error(
        `[visit-scribe] failed to record failure for session ${sessionId}:`,
        error instanceof Error ? error.message : 'unknown error',
      )
    }
  }
}
