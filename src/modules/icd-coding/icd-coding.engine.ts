import type { IcdCodingContext } from './icd-coding.context'
import type { IcdRetrievedCandidate } from './icd-coding.catalogue'
import type { IcdAiSegmentResult } from './icd-coding.schema'
import type {
  IcdSegmentSuggestionResult,
  IcdSuggestionItem,
} from './icd-coding.schema'
import type { IcdDiagnosisSegment } from './icd-coding.normalize'
import { normalizeIcdText } from './icd-coding.normalize'

/** Below this deterministic retrieval score we ask for a clearer diagnosis instead of guessing. */
export const ICD_MIN_RELEVANT_SCORE = 0.34
/** Do not show clearly weaker candidates next to a strong deterministic match. */
const ICD_RELATIVE_RELEVANCE_FLOOR = 0.8

const MAX_SUGGESTION_WARNINGS = 5
const MAX_SEGMENT_WARNINGS = 10
const MAX_REQUIRED_INFO = 5

const BROAD_QUERY_STOPWORDS = new Set([
  'and', 'or', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'without', 'of',
  'و', 'یا', 'در', 'به', 'از', 'با', 'برای', 'که', 'این', 'آن', 'یک', 'های', 'ها',
])

const NO_MATCH_WARNING =
  'هیچ کد فعالی با میزان تطابق کافی پیدا نشد؛ لطفاً نام تشخیص را دقیق‌تر وارد کنید یا از جست‌وجوی دستی ICD استفاده کنید.'
const BROAD_QUERY_WARNING =
  'عبارت تشخیص کوتاه یا کلی است؛ ممکن است چند کد با آن همخوانی داشته باشند. عنوان کد و جزئیات بالینی را بررسی کنید.'
export const ICD_INVALID_AI_WARNING =
  'برخی پیشنهادهای هوش مصنوعی به دلیل کد نامعتبر یا خارج از فهرست کاندیدهای فعال حذف شدند.'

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

function roundScore(value: number): number {
  return Number(Math.max(0, Math.min(1, value)).toFixed(2))
}

export function codingSpecificity(
  entry: Pick<IcdRetrievedCandidate, 'title'>,
): 'specific' | 'unspecified' {
  const title = normalizeIcdText(entry.title)
  return /(unspecified|other and unspecified|other specified|site not specified|not elsewhere classified|without complication|multiple sites|other )/.test(
    title,
  )
    ? 'unspecified'
    : 'specific'
}

export function deterministicExplanation(matchType: IcdRetrievedCandidate['matchType']): string {
  switch (matchType) {
    case 'code':
      return 'کد ICD واردشده دقیقاً در کاتالوگ فعال یافت شد؛ عنوان کد را با تشخیص بیمار تطبیق دهید.'
    case 'exact':
      return 'عنوان کاتالوگ فعال با متن تشخیص تطابق دقیق دارد.'
    case 'synonym':
      return 'بر اساس معادل یا مخفف بالینی واردشده با عنوان کاتالوگ فعال تطابق دارد.'
    case 'semantic':
      return 'بر اساس شباهت معنایی متن تشخیص با عنوان کاتالوگ فعال (جست‌وجوی معنایی اختیاری) پیشنهاد شده است.'
    case 'fuzzy':
      return 'تطابق تقریبی (احتمال اختلاف املایی) با عنوان کاتالوگ فعال؛ نیازمند بازبینی است.'
    case 'lexical':
    default:
      return 'بر اساس تطابق واژگانی متن تشخیص با عنوان کاتالوگ فعال پیشنهاد شده است.'
  }
}

function isObstetricContextMissing(
  candidate: IcdRetrievedCandidate,
  context: IcdCodingContext,
): boolean {
  const category = (candidate.category || '').toLowerCase()
  return (
    category === 'obstetrics' &&
    (context.pregnancyStatus === null || context.pregnancyStatus === 'unknown')
  )
}

function deterministicSuggestionWarnings(
  candidate: IcdRetrievedCandidate,
  context: IcdCodingContext,
): string[] {
  const warnings: string[] = []
  if (candidate.matchType === 'fuzzy') {
    warnings.push('تطابق تقریبی/املایی است؛ عنوان کد را با متن تشخیص بازبینی کنید.')
  }
  if (candidate.matchType === 'semantic') {
    warnings.push('تطابق معنایی است و ممکن است دقیق نباشد؛ عنوان کد را با متن تشخیص بازبینی کنید.')
  }
  if (codingSpecificity(candidate) === 'unspecified') {
    warnings.push('این کد عنوان نامشخص/سایر دارد؛ در صورت امکان کد دقیق‌تری انتخاب کنید.')
  }
  if (isObstetricContextMissing(candidate, context)) {
    warnings.push('وضعیت بارداری مشخص نیست؛ کدهای بارداری/زایمان باید با وضعیت بارداری تأیید شوند.')
  }
  return warnings
}

function deterministicRequiredInformation(
  candidate: IcdRetrievedCandidate,
  segment: IcdDiagnosisSegment,
  context: IcdCodingContext,
): string[] {
  const info: string[] = []
  if (isObstetricContextMissing(candidate, context)) {
    info.push('وضعیت بارداری بیمار را مشخص کنید.')
  }
  if (['suspected', 'differential', 'symptom'].includes(segment.clinicalStatus)) {
    info.push('وضعیت نهایی تشخیص و یافته‌های بالینی تأییدکننده را مشخص کنید.')
  }
  if (candidate.matchType === 'fuzzy') {
    info.push('املای نام تشخیص یا انتخاب کد صحیح را تأیید کنید.')
  }
  if (codingSpecificity(candidate) === 'unspecified') {
    info.push('در صورت امکان محل/نوع/عارضه دقیق‌تر تشخیص را مشخص کنید.')
  }
  return info
}

function buildSuggestionItem(
  segment: IcdDiagnosisSegment,
  candidate: IcdRetrievedCandidate,
  context: IcdCodingContext,
  options: {
    relevanceScore: number
    explanation?: string
    requiredInformation?: string[]
    warnings?: string[]
  },
): IcdSuggestionItem {
  const matchType = candidate.matchType
  const explanation = options.explanation?.trim() || deterministicExplanation(matchType)
  const requiredInformation = uniqueStrings(
    [...(options.requiredInformation ?? []), ...deterministicRequiredInformation(candidate, segment, context)],
    MAX_REQUIRED_INFO,
  )
  const warnings = uniqueStrings(
    [...(options.warnings ?? []), ...deterministicSuggestionWarnings(candidate, context)],
    MAX_SUGGESTION_WARNINGS,
  )

  return {
    segmentIndex: segment.index,
    originalDiagnosis: segment.originalText,
    code: candidate.code,
    description: candidate.title,
    titleFa: candidate.titleFa || null,
    chapter: candidate.chapter || null,
    category: candidate.category || null,
    relevanceScore: roundScore(options.relevanceScore),
    matchType,
    codingSpecificity: codingSpecificity(candidate),
    explanation,
    requiredInformation,
    warnings,
    requiresDoctorConfirmation: true,
    clinicalStatus: segment.clinicalStatus,
    eligibleForConfirmation: segment.eligibleForConfirmation,
  }
}

function isBroadSingleConceptQuery(segment: IcdDiagnosisSegment): boolean {
  const tokens = normalizeIcdText(segment.coreText)
    .replace(/\./g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !BROAD_QUERY_STOPWORDS.has(token))
  return tokens.length <= 1
}

function finalizeSegmentResult(
  segment: IcdDiagnosisSegment,
  suggestions: IcdSuggestionItem[],
  extraWarnings: string[] = [],
): IcdSegmentSuggestionResult {
  const broad = segment.eligibleForConfirmation && suggestions.length > 0 && isBroadSingleConceptQuery(segment)
  const noConfidentMatch = segment.eligibleForConfirmation && suggestions.length === 0
  const warnings = uniqueStrings(
    [
      ...segment.warnings,
      ...extraWarnings,
      ...(broad ? [BROAD_QUERY_WARNING] : []),
      ...(noConfidentMatch ? [NO_MATCH_WARNING] : []),
    ],
    MAX_SEGMENT_WARNINGS,
  )
  const requiredInformation = uniqueStrings(
    suggestions.flatMap((suggestion) => suggestion.requiredInformation),
    MAX_REQUIRED_INFO,
  )

  return {
    index: segment.index,
    originalText: segment.originalText,
    normalizedText: segment.normalizedText,
    clinicalStatus: segment.clinicalStatus,
    requiresClarification: segment.requiresClarification,
    eligibleForConfirmation: segment.eligibleForConfirmation,
    noConfidentMatch,
    warnings,
    requiredInformation,
    suggestions,
  }
}

/**
 * Deterministic fallback (or AI-disabled) ranking. Only candidates above the
 * relevance floor become suggestions; otherwise the segment asks for clarity.
 */
export function buildDeterministicSegmentResult(
  segment: IcdDiagnosisSegment,
  candidates: IcdRetrievedCandidate[],
  context: IcdCodingContext,
  maxSuggestions: number,
  extraWarnings: string[] = [],
): IcdSegmentSuggestionResult {
  if (!segment.eligibleForConfirmation) {
    return finalizeSegmentResult(segment, [], extraWarnings)
  }

  const topScore = candidates[0]?.score ?? 0
  const relevanceFloor = Math.max(ICD_MIN_RELEVANT_SCORE, topScore * ICD_RELATIVE_RELEVANCE_FLOOR)
  const selected = candidates
    .filter((candidate) => candidate.score >= relevanceFloor)
    .slice(0, maxSuggestions)

  const suggestions = selected.map((candidate) =>
    buildSuggestionItem(segment, candidate, context, {
      relevanceScore: candidate.score,
    }),
  )

  return finalizeSegmentResult(segment, suggestions, extraWarnings)
}

export interface AiSegmentAssembly {
  result: IcdSegmentSuggestionResult
  /** AI returned suggestion entries but every one was unknown/outside candidates. */
  allInvalid: boolean
}

/**
 * Validates AI-ranked suggestions against the exact candidate set retrieved for
 * this segment. Unknown codes are dropped; the caller may fall back when the
 * model returned only invalid codes.
 */
export function buildAiSegmentResult(
  segment: IcdDiagnosisSegment,
  aiResult: IcdAiSegmentResult,
  candidates: IcdRetrievedCandidate[],
  context: IcdCodingContext,
  maxSuggestions: number,
): AiSegmentAssembly {
  if (!segment.eligibleForConfirmation) {
    return { result: finalizeSegmentResult(segment, []), allInvalid: false }
  }

  const candidateByCode = new Map(candidates.map((candidate) => [candidate.code.toUpperCase(), candidate]))
  const seen = new Set<string>()
  const suggestions: IcdSuggestionItem[] = []
  let invalidCount = 0

  for (const aiSuggestion of aiResult.suggestions) {
    const code = aiSuggestion.code.toUpperCase()
    const candidate = candidateByCode.get(code)
    if (!candidate) {
      invalidCount += 1
      continue
    }
    if (seen.has(code)) continue
    seen.add(code)
    if (suggestions.length >= maxSuggestions) continue

    const blendedScore = aiSuggestion.relevanceScore * 0.7 + candidate.score * 0.3
    suggestions.push(
      buildSuggestionItem(segment, candidate, context, {
        relevanceScore: blendedScore,
        explanation: aiSuggestion.explanation,
        requiredInformation: aiSuggestion.requiredInformation,
        warnings: aiSuggestion.warnings,
      }),
    )
  }

  const extraWarnings = [...aiResult.warnings]
  if (invalidCount > 0) extraWarnings.unshift(ICD_INVALID_AI_WARNING)

  const allInvalid = aiResult.suggestions.length > 0 && suggestions.length === 0
  return {
    result: finalizeSegmentResult(segment, suggestions, extraWarnings),
    allInvalid,
  }
}
