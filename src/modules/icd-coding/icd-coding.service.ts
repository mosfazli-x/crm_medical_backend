import { createHash } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { env } from '../../config/env'
import type { DB } from '../../db/client'
import { icdCodes } from '../../db/schema'
import { EmbeddingService } from '../support/embedding.service'
import { icdCodingAiService, type IcdCodingAiGenerator } from './icd-coding.ai'
import {
  rankIcdCandidates,
  type IcdCatalogueEntry,
  type IcdRetrievedCandidate,
} from './icd-coding.catalogue'
import { buildIcdCodingContext, type IcdCodingContext } from './icd-coding.context'
import {
  buildAiSegmentResult,
  buildDeterministicSegmentResult,
  ICD_INVALID_AI_WARNING,
} from './icd-coding.engine'
import { normalizeDiagnosisInput, type IcdDiagnosisSegment } from './icd-coding.normalize'
import {
  ICD_CODING_PROMPT_VERSION,
  ICD_CODING_SYSTEM_PROMPT,
  buildIcdCodingUserPrompt,
} from './icd-coding.prompt'
import {
  parseIcdAiResponse,
  type IcdAiResponse,
  type IcdAiSegmentResult,
  type IcdAiStatus,
  type IcdSegmentSuggestionResult,
  type IcdSuggestMeta,
  type IcdSuggestRequestDto,
  type IcdSuggestResponse,
  type IcdSuggestionItem,
} from './icd-coding.schema'
import { IcdSemanticIndex, type IcdEmbeddingClient } from './icd-coding.semantic'

export interface IcdCodingServiceOptions {
  ai?: IcdCodingAiGenerator
  embeddingService?: IcdEmbeddingClient | null
  aiEnabled?: boolean
  semanticEnabled?: boolean
  maxSuggestions?: number
  candidateLimit?: number
  cacheTtlMs?: number
  now?: () => number
}

const AI_DISABLED_WARNING =
  'دستیار هوش مصنوعی غیرفعال است؛ پیشنهادها بر اساس تطابق واژگانی و فازی کاتالوگ فعال ارائه شده‌اند.'
const AI_UNAVAILABLE_WARNING =
  'سرویس هوش مصنوعی در دسترس یا پیکربندی نشده است؛ پیشنهادها بر اساس تطابق واژگانی و فازی کاتالوگ فعال ارائه شده‌اند.'
const AI_FAILED_WARNING =
  'سرویس هوش مصنوعی در دسترس نبود یا پاسخ معتبری برنگرداند؛ پیشنهادها بر اساس تطابق واژگانی و فازی کاتالوگ فعال ارائه شده‌اند. می‌توانید دوباره تلاش کنید.'
const AI_PARTIAL_WARNING =
  'رتبه‌بندی هوش مصنوعی برای بخشی از ورودی کامل نشد؛ برای آن بخش‌ها از رتبه‌بندی واژگانی کاتالوگ فعال استفاده شد.'
const AI_SEGMENT_FALLBACK_WARNING =
  'پاسخ هوش مصنوعی برای این بخش کامل نبود؛ پیشنهادهای بازیابی واژگانی نمایش داده می‌شوند.'
const EMPTY_CATALOGUE_WARNING =
  'هیچ کد ICD فعالی در کاتالوگ وجود ندارد؛ ابتدا کاتالوگ را بارگذاری یا کدها را فعال کنید.'

const MAX_CACHE_ENTRIES = 200
const MAX_TOP_WARNINGS = 12

type CachedMeta = Omit<IcdSuggestMeta, 'cacheHit' | 'context'>

interface CachedIcdPayload {
  originalDiagnosis: string
  normalizedDiagnosis: string
  segments: IcdSegmentSuggestionResult[]
  suggestions: IcdSuggestionItem[]
  warnings: string[]
  meta: CachedMeta
}

interface PreparedSegment {
  segment: IcdDiagnosisSegment
  candidates: IcdRetrievedCandidate[]
}

function uniqueStrings(values: string[], limit: number): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    const trimmed = value.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
    if (result.length >= limit) break
  }
  return result
}

function contextForResponse(context: IcdCodingContext): IcdSuggestMeta['context'] {
  return {
    visitId: context.visitId,
    visitType: context.visitType,
    pregnancyStatus: context.pregnancyStatus,
    gestationalAgeWeeks: context.gestationalAgeWeeks,
    gestationalAgeDays: context.gestationalAgeDays,
    trimester: context.trimester,
    contextSources: context.contextSources,
  }
}

function groupAiResults(response: IcdAiResponse): Map<number, IcdAiSegmentResult> {
  const grouped = new Map<number, IcdAiSegmentResult>()
  for (const result of response.results) {
    const existing = grouped.get(result.segmentIndex)
    if (!existing) {
      grouped.set(result.segmentIndex, result)
      continue
    }
    grouped.set(result.segmentIndex, {
      segmentIndex: result.segmentIndex,
      suggestions: [...existing.suggestions, ...result.suggestions].slice(0, 30),
      warnings: uniqueStrings([...existing.warnings, ...result.warnings], 10),
    })
  }
  return grouped
}

function logAiFailure(error: unknown): void {
  const name = error instanceof Error ? error.name : 'UnknownError'
  const message = error instanceof Error ? error.message.slice(0, 200) : 'unknown'
  // Never log prompts, diagnosis text, patient identifiers or credentials.
  console.warn('[icd-coding] AI ranking failed; using deterministic fallback', { name, message })
}

export class IcdCodingService {
  private readonly ai: IcdCodingAiGenerator
  private readonly aiEnabled: boolean
  private readonly semanticEnabled: boolean
  private readonly maxSuggestions: number
  private readonly candidateLimit: number
  private readonly cacheTtlMs: number
  private readonly now: () => number
  private readonly semanticIndex: IcdSemanticIndex
  private readonly cache = new Map<string, { expiresAt: number; payload: CachedIcdPayload }>()

  constructor(private db: DB, options: IcdCodingServiceOptions = {}) {
    this.ai = options.ai ?? icdCodingAiService
    this.aiEnabled = options.aiEnabled ?? env.ICD_CODING_AI_ENABLED
    this.semanticEnabled = options.semanticEnabled ?? env.ICD_CODING_SEMANTIC_ENABLED
    this.maxSuggestions = Math.max(1, Math.min(10, options.maxSuggestions ?? env.ICD_CODING_MAX_SUGGESTIONS))
    this.candidateLimit = Math.max(5, Math.min(30, options.candidateLimit ?? env.ICD_CODING_CANDIDATE_LIMIT))
    this.cacheTtlMs = Math.max(0, options.cacheTtlMs ?? env.ICD_CODING_CACHE_TTL_MS)
    this.now = options.now ?? Date.now

    const embedder = this.semanticEnabled
      ? options.embeddingService === undefined
        ? new EmbeddingService(env.ICD_CODING_EMBEDDING_MODEL)
        : options.embeddingService
      : null
    this.semanticIndex = new IcdSemanticIndex(embedder)
  }

  async suggest(dto: IcdSuggestRequestDto): Promise<IcdSuggestResponse> {
    const normalized = normalizeDiagnosisInput(dto.text)
    const context = await buildIcdCodingContext(this.db, {
      patientId: dto.patientId ?? null,
      visitId: dto.visitId ?? null,
      pregnancyStatus: dto.pregnancyStatus ?? null,
      gestationalAgeWeeks: dto.gestationalAgeWeeks,
      gestationalAgeDays: dto.gestationalAgeDays,
    })
    const entries = await this.loadActiveCatalogue()
    const entryCount = entries.length
    const requestedMax = dto.maxSuggestions ?? this.maxSuggestions
    const maxSuggestions = Math.max(1, Math.min(10, requestedMax))
    const contextMeta = contextForResponse(context)
    const aiAvailable = this.aiEnabled && this.ai.isAvailable()

    const cacheKey = this.buildCacheKey(dto, context, entries, maxSuggestions, aiAvailable)
    if (this.cacheTtlMs > 0) {
      const cached = this.cache.get(cacheKey)
      if (cached && cached.expiresAt > this.now()) {
        return {
          ...JSON.parse(JSON.stringify(cached.payload)),
          meta: { ...cached.payload.meta, cacheHit: true, context: contextMeta },
        }
      }
      if (cached) this.cache.delete(cacheKey)
    }

    const prepared: PreparedSegment[] = []
    for (const segment of normalized.segments) {
      if (!segment.eligibleForConfirmation || entryCount === 0) {
        prepared.push({ segment, candidates: [] })
        continue
      }
      const semanticScores = this.semanticEnabled
        ? await this.semanticIndex.scores(entries, segment.coreText)
        : null
      const candidates = rankIcdCandidates(entries, segment.coreText, context, {
        limit: this.candidateLimit,
        semanticScores,
      })
      prepared.push({ segment, candidates })
    }

    const searchable = prepared.filter(
      (item) => item.segment.eligibleForConfirmation && item.candidates.length > 0,
    )

    let aiStatus: IcdAiStatus = 'not_needed'
    let provider: string | null = null
    let model: string | null = null
    let aiResponse: IcdAiResponse | null = null
    let fallbackUsed = false
    let anySegmentFallback = false

    if (entryCount > 0 && searchable.length > 0) {
      if (!this.aiEnabled) {
        aiStatus = 'disabled'
        fallbackUsed = true
      } else if (!this.ai.isAvailable()) {
        aiStatus = 'unavailable'
        fallbackUsed = true
      } else {
        try {
          const userPrompt = buildIcdCodingUserPrompt({
            segments: searchable.map(({ segment, candidates }) => ({
              index: segment.index,
              originalText: segment.originalText,
              coreText: segment.coreText,
              clinicalStatus: segment.clinicalStatus,
              requiresClarification: segment.requiresClarification,
              eligibleForConfirmation: segment.eligibleForConfirmation,
              warnings: segment.warnings,
              candidates: candidates.map((candidate) => ({
                code: candidate.code,
                title: candidate.title,
                titleFa: candidate.titleFa || null,
                category: candidate.category || null,
              })),
            })),
            context: {
              pregnancyStatus: context.pregnancyStatus,
              gestationalAgeWeeks: context.gestationalAgeWeeks,
              gestationalAgeDays: context.gestationalAgeDays,
              trimester: context.trimester,
              visitType: context.visitType,
              recentDiagnoses: context.recentDiagnoses,
            },
            maxSuggestionsPerSegment: maxSuggestions,
          })
          const generation = await this.ai.generate(ICD_CODING_SYSTEM_PROMPT, userPrompt)
          aiResponse = parseIcdAiResponse(generation.raw)
          provider = generation.provider
          model = generation.model
          aiStatus = 'used'
        } catch (error) {
          logAiFailure(error)
          aiStatus = 'failed'
          fallbackUsed = true
        }
      }
    }

    const resultsBySegment: IcdSegmentSuggestionResult[] = []
    const aiGrouped = aiResponse ? groupAiResults(aiResponse) : null

    for (const { segment, candidates } of prepared) {
      if (entryCount === 0) {
        resultsBySegment.push(buildDeterministicSegmentResult(segment, [], context, maxSuggestions))
        continue
      }
      if (!segment.eligibleForConfirmation) {
        resultsBySegment.push(buildDeterministicSegmentResult(segment, [], context, maxSuggestions))
        continue
      }
      if (candidates.length === 0) {
        resultsBySegment.push(buildDeterministicSegmentResult(segment, [], context, maxSuggestions))
        continue
      }
      if (!aiGrouped) {
        resultsBySegment.push(
          buildDeterministicSegmentResult(segment, candidates, context, maxSuggestions),
        )
        continue
      }

      const aiSegment = aiGrouped.get(segment.index)
      if (!aiSegment) {
        anySegmentFallback = true
        resultsBySegment.push(
          buildDeterministicSegmentResult(segment, candidates, context, maxSuggestions, [
            AI_SEGMENT_FALLBACK_WARNING,
          ]),
        )
        continue
      }

      const assembled = buildAiSegmentResult(segment, aiSegment, candidates, context, maxSuggestions)
      if (assembled.allInvalid) {
        anySegmentFallback = true
        resultsBySegment.push(
          buildDeterministicSegmentResult(segment, candidates, context, maxSuggestions, [
            ICD_INVALID_AI_WARNING,
          ]),
        )
        continue
      }
      resultsBySegment.push(assembled.result)
    }

    if (aiStatus === 'used' && anySegmentFallback) {
      aiStatus = 'partial'
      fallbackUsed = true
    }

    const suggestions = resultsBySegment.flatMap((segment) => segment.suggestions)
    const fallbackWarning =
      aiStatus === 'disabled'
        ? AI_DISABLED_WARNING
        : aiStatus === 'unavailable'
          ? AI_UNAVAILABLE_WARNING
          : aiStatus === 'failed'
            ? AI_FAILED_WARNING
            : aiStatus === 'partial'
              ? AI_PARTIAL_WARNING
              : null

    const topWarnings = uniqueStrings(
      [
        ...normalized.warnings,
        ...(entryCount === 0 ? [EMPTY_CATALOGUE_WARNING] : []),
        ...(fallbackWarning ? [fallbackWarning] : []),
        ...(aiResponse?.warnings ?? []),
      ],
      MAX_TOP_WARNINGS,
    )

    const metaCore: CachedMeta = {
      catalogueSize: entryCount,
      candidateLimit: this.candidateLimit,
      maxSuggestions,
      aiEnabled: this.aiEnabled,
      aiAvailable,
      aiStatus,
      fallbackUsed,
      provider,
      model,
      promptVersion: ICD_CODING_PROMPT_VERSION,
    }

    const response: IcdSuggestResponse = {
      originalDiagnosis: normalized.originalDiagnosis,
      normalizedDiagnosis: normalized.normalizedDiagnosis,
      segments: resultsBySegment,
      suggestions,
      warnings: topWarnings,
      meta: {
        ...metaCore,
        cacheHit: false,
        context: contextMeta,
      },
    }

    if (
      this.cacheTtlMs > 0 &&
      (aiStatus === 'used' || aiStatus === 'not_needed' || aiStatus === 'disabled')
    ) {
      this.storeCache(cacheKey, {
        originalDiagnosis: response.originalDiagnosis,
        normalizedDiagnosis: response.normalizedDiagnosis,
        segments: response.segments,
        suggestions: response.suggestions,
        warnings: response.warnings,
        meta: metaCore,
      })
    }

    return response
  }

  private async loadActiveCatalogue(): Promise<IcdCatalogueEntry[]> {
    const rows = await this.db
      .select({
        code: icdCodes.code,
        title: icdCodes.title,
        titleFa: icdCodes.titleFa,
        chapter: icdCodes.chapter,
        category: icdCodes.category,
      })
      .from(icdCodes)
      .where(eq(icdCodes.isActive, true))
      .orderBy(asc(icdCodes.code))

    return rows.map((row) => ({
      code: row.code,
      title: row.title,
      titleFa: row.titleFa ?? '',
      chapter: row.chapter ?? '',
      category: row.category ?? '',
    }))
  }

  private buildCacheKey(
    dto: IcdSuggestRequestDto,
    context: IcdCodingContext,
    entries: IcdCatalogueEntry[],
    maxSuggestions: number,
    aiAvailable: boolean,
  ): string {
    const catalogueSignature = createHash('sha256')
      .update(entries.map((entry) => `${entry.code}:${entry.title}:${entry.titleFa}:${entry.category}`).join('\n'))
      .digest('hex')
    const keyMaterial = JSON.stringify({
      text: dto.text,
      maxSuggestions,
      catalogueSignature,
      context: {
        pregnancyStatus: context.pregnancyStatus,
        gestationalAgeWeeks: context.gestationalAgeWeeks,
        gestationalAgeDays: context.gestationalAgeDays,
        trimester: context.trimester,
        visitType: context.visitType,
        recentDiagnoses: context.recentDiagnoses,
      },
      ai: this.aiEnabled ? (aiAvailable ? this.ai.model : 'unavailable') : 'disabled',
      semantic: this.semanticEnabled,
    })
    return createHash('sha256').update(keyMaterial).digest('hex')
  }

  private storeCache(key: string, payload: CachedIcdPayload): void {
    const now = this.now()
    for (const [cacheKey, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) this.cache.delete(cacheKey)
    }
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey) this.cache.delete(oldestKey)
    }
    this.cache.set(key, {
      expiresAt: now + this.cacheTtlMs,
      payload,
    })
  }
}
