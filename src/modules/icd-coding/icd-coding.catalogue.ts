import type { IcdCodingContext } from './icd-coding.context'
import { ICD_ALIAS_HINTS, type IcdAliasHint } from './icd-coding.aliases'
import { normalizeIcdText } from './icd-coding.normalize'

export interface IcdCatalogueEntry {
  code: string
  title: string
  titleFa: string
  chapter: string
  category: string
}

export type IcdMatchType = 'code' | 'exact' | 'synonym' | 'lexical' | 'fuzzy' | 'semantic'

export interface IcdRetrievedCandidate extends IcdCatalogueEntry {
  score: number
  lexicalScore: number
  matchType: IcdMatchType
  aliasHintCategory: string | null
  semanticSimilarity: number | null
}

export interface IcdRankingOptions {
  limit?: number
  /** Optional per-code cosine similarity from the opt-in embedding index. */
  semanticScores?: Map<string, number> | null
}

const DEFAULT_CANDIDATE_LIMIT = 15
const MIN_LEXICAL_SCORE = 0.14
const MIN_SEMANTIC_SCORE = 0.55
const ICD_CODE_RE = /\b[A-Z]\d{2}(?:\.\d{1,2})?\b/g
const CODE_ONLY_RE = /^[A-Z]\d{2}(?:\.\d{1,2})?$/
const PERSIAN_DIGIT_RE = /[۰-۹٠-٩]/g

const ENGLISH_STOPWORDS = new Set([
  'a', 'an', 'and', 'or', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'without',
  'site', 'not', 'elsewhere', 'classified', 'unspecified', 'other', 'due', 'by', 'from',
  'as', 'its', 'their', 'this', 'that', 'which', 'caused', 'associated', 'complicating',
])

const PERSIAN_STOPWORDS = new Set([
  'و', 'یا', 'در', 'به', 'از', 'با', 'برای', 'که', 'این', 'آن', 'مورد', 'نوع', 'نامشخص',
  'سایر', 'سایرین', 'دیگر', 'بدون', 'با', 'شامل', 'ناشی', 'مربوط', 'دچار', 'یک', 'های', 'ها',
])

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

function toLatin(value: string): string {
  return value.replace(PERSIAN_DIGIT_RE, (ch) => {
    const fa = PERSIAN_DIGITS.indexOf(ch)
    if (fa >= 0) return String(fa)
    return String(ARABIC_DIGITS.indexOf(ch))
  })
}

function normalizePhrase(value: string): string {
  return normalizeIcdText(value)
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenize(value: string): string[] {
  return normalizePhrase(value)
    .split(' ')
    .map((token) => token.trim())
    .filter(Boolean)
}

function isStopword(token: string): boolean {
  return token.length <= 1 || ENGLISH_STOPWORDS.has(token) || PERSIAN_STOPWORDS.has(token)
}

function meaningfulTokens(value: string): string[] {
  const all = tokenize(value)
  const filtered = all.filter((token) => !isStopword(token))
  return filtered.length > 0 ? filtered : all
}

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values))
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  if (a.length > b.length) return levenshtein(b, a)

  let previous = Array.from({ length: a.length + 1 }, (_, index) => index)
  for (let j = 1; j <= b.length; j += 1) {
    const current = [j]
    for (let i = 1; i <= a.length; i += 1) {
      const substitutionCost = a[i - 1] === b[j - 1] ? 0 : 1
      current[i] = Math.min(
        current[i - 1] + 1,
        previous[i] + 1,
        previous[i - 1] + substitutionCost,
      )
    }
    previous = current
  }
  return previous[a.length]
}

function similarityRatio(a: string, b: string): number {
  if (!a || !b) return 0
  const maxLength = Math.max(a.length, b.length)
  return 1 - levenshtein(a, b) / maxLength
}

function fuzzyTokenMatch(a: string, b: string): number {
  if (a === b) return 1
  const shorter = a.length <= b.length ? a : b
  const longer = a.length <= b.length ? b : a
  if (shorter.length >= 4 && longer.startsWith(shorter)) return 0.86
  if (shorter.length < 5) return 0
  const ratio = similarityRatio(a, b)
  return ratio >= 0.82 ? ratio * 0.82 : 0
}

function tokenMatchWeight(queryToken: string, entryToken: string): number {
  if (queryToken === entryToken) return 1
  const shorter = queryToken.length <= entryToken.length ? queryToken : entryToken
  const longer = queryToken.length <= entryToken.length ? entryToken : queryToken
  if (shorter.length >= 4 && longer.startsWith(shorter)) return 0.82
  if (shorter.length >= 6 && longer.includes(shorter)) return 0.72
  return fuzzyTokenMatch(queryToken, entryToken)
}

function scorePhraseAgainstEntry(
  queryPhrase: string,
  entryPhrase: string,
): { score: number; kind: 'exact' | 'lexical' | 'fuzzy' | 'none' } {
  const query = normalizePhrase(queryPhrase)
  const entry = normalizePhrase(entryPhrase)
  if (!query || !entry) return { score: 0, kind: 'none' }
  if (query === entry) return { score: 1, kind: 'exact' }

  if (query.length >= 4 && (entry.startsWith(query) || entry.includes(query))) {
    const span = query.length / Math.max(entry.length, query.length)
    return { score: 0.82 + span * 0.14, kind: 'lexical' }
  }

  const queryTokens = unique(meaningfulTokens(query))
  const entryTokens = unique(meaningfulTokens(entry))
  if (queryTokens.length === 0 || entryTokens.length === 0) return { score: 0, kind: 'none' }

  let matchedWeight = 0
  let fuzzyOnly = true
  for (const queryToken of queryTokens) {
    let best = 0
    for (const entryToken of entryTokens) {
      const weight = tokenMatchWeight(queryToken, entryToken)
      if (weight > best) best = weight
      if (weight >= 0.99) break
    }
    if (best > 0) {
      matchedWeight += best
      if (best >= 0.82) fuzzyOnly = false
    }
  }

  if (matchedWeight <= 0) return { score: 0, kind: 'none' }

  const recall = matchedWeight / queryTokens.length
  const precision = matchedWeight / entryTokens.length
  const combined = recall * 0.82 + Math.min(precision, 1) * 0.18
  return {
    score: Math.min(0.99, combined),
    kind: fuzzyOnly ? 'fuzzy' : 'lexical',
  }
}

interface NormalizedAliasHint {
  triggers: string[]
  expandTo: string[]
  categoryHint: string | null
}

const NORMALIZED_ALIAS_HINTS: NormalizedAliasHint[] = ICD_ALIAS_HINTS.map((hint: IcdAliasHint) => ({
  triggers: unique(hint.triggers.map(normalizePhrase).filter(Boolean)),
  expandTo: unique(hint.expandTo.map(normalizePhrase).filter(Boolean)),
  categoryHint: hint.categoryHint ?? null,
}))

function hasPhrase(haystack: string, needle: string): boolean {
  if (!needle) return false
  return ` ${haystack} `.includes(` ${needle} `)
}

/** Finds colloquial/abbreviation hints whose trigger phrase occurs in the query. */
export function matchIcdAliasHints(queryText: string): NormalizedAliasHint[] {
  const normalized = normalizePhrase(queryText)
  if (!normalized) return []

  const matches: Array<{ hint: NormalizedAliasHint; trigger: string }> = []
  for (const hint of NORMALIZED_ALIAS_HINTS) {
    for (const trigger of hint.triggers) {
      if (hasPhrase(normalized, trigger)) matches.push({ hint, trigger })
    }
  }

  // A specific trigger ("pre eclampsia") must suppress a generic overlapping
  // one ("eclampsia") so the broader alias cannot win with an exact expansion.
  matches.sort((a, b) => b.trigger.length - a.trigger.length)
  const kept: Array<{ hint: NormalizedAliasHint; trigger: string }> = []
  for (const match of matches) {
    const covered = kept.some(
      (other) => other.hint !== match.hint && hasPhrase(other.trigger, match.trigger),
    )
    if (!covered) kept.push(match)
  }

  return unique(kept.map((match) => match.hint))
}

function extractExplicitCode(queryText: string): string | null {
  const latin = toLatin(queryText).trim().toUpperCase()
  if (CODE_ONLY_RE.test(latin)) return latin
  const matches = latin.match(ICD_CODE_RE)
  if (!matches || matches.length === 0) return null
  return matches[0]
}

interface ContextSignals {
  prefersObstetrics: boolean
  prefersGynecology: boolean
  notPregnant: boolean
}

function contextSignals(context: IcdCodingContext | null | undefined): ContextSignals {
  if (!context) {
    return { prefersObstetrics: false, prefersGynecology: false, notPregnant: false }
  }
  const visitType = normalizePhrase(context.visitType ?? '')
  const visitHas = (phrase: string) => hasPhrase(visitType, normalizePhrase(phrase))
  const prefersObstetrics =
    context.pregnancyStatus === 'pregnant' ||
    context.gestationalAgeWeeks !== null ||
    context.trimester !== null ||
    [
      'pregnancy',
      'prenatal',
      'postpartum',
      'postnatal',
      'obstetric',
      'delivery',
      'cesarean',
      'caesarean',
      'بارداری',
      'حاملگی',
      'زایمان',
      'پس از زایمان',
      'مراقبت بارداری',
    ].some(visitHas)
  const prefersGynecology = [
    'gynecology',
    'gynec',
    'women',
    'well woman',
    'پاپ اسمیر',
    'زنان',
    'قاعدگی',
  ].some(visitHas)
  return {
    prefersObstetrics,
    prefersGynecology,
    notPregnant: context.pregnancyStatus === 'not_pregnant',
  }
}

function contextAdjustment(
  entry: IcdCatalogueEntry,
  aliasCategory: string | null,
  signals: ContextSignals,
): number {
  let adjustment = 0
  const category = (entry.category || '').toLowerCase()

  if (signals.prefersObstetrics && category === 'obstetrics') adjustment += 0.07
  if (signals.prefersGynecology && category === 'gynecology') adjustment += 0.04

  if (aliasCategory) {
    if (aliasCategory.toLowerCase() === category) {
      adjustment += 0.06
    } else if (category) {
      adjustment -= 0.025
    }
  }

  return adjustment
}

const OBSTETRIC_PREGNANCY_RE = /(pregnan|puerper|obstetric|labour|labor|abortion|molar|placenta|amniotic|gestation|بارداری|حاملگی|زایمان|سقط|جفت|مول)/

/**
 * Deterministic retrieval/ranking over active catalogue rows. Caller must pass
 * only `is_active = true` entries. AI may only re-rank these candidates.
 */
export function rankIcdCandidates(
  entries: IcdCatalogueEntry[],
  queryText: string,
  context: IcdCodingContext | null | undefined,
  options: IcdRankingOptions = {},
): IcdRetrievedCandidate[] {
  const limit = options.limit ?? DEFAULT_CANDIDATE_LIMIT
  const query = normalizePhrase(queryText)
  if (!query || entries.length === 0) return []

  const byCode = new Map(entries.map((entry) => [entry.code.toUpperCase(), entry]))
  const explicitCode = extractExplicitCode(queryText)
  if (explicitCode) {
    const entry = byCode.get(explicitCode)
    if (entry) {
      return [{
        ...entry,
        score: 1,
        lexicalScore: 1,
        matchType: 'code',
        aliasHintCategory: null,
        semanticSimilarity: null,
      }]
    }
  }

  const aliasHints = matchIcdAliasHints(queryText)
  const aliasPhrases = unique(aliasHints.flatMap((hint) => hint.expandTo))
  const aliasCategory = aliasHints.find((hint) => hint.categoryHint)?.categoryHint ?? null
  const signals = contextSignals(context)
  const semanticScores = options.semanticScores ?? null
  const candidates: IcdRetrievedCandidate[] = []

  for (const entry of entries) {
    const phraseScores = [entry.title, entry.titleFa].map((phrase) =>
      scorePhraseAgainstEntry(query, phrase),
    )
    let bestBase = { score: 0, kind: 'none' as 'exact' | 'lexical' | 'fuzzy' | 'none' }
    for (const scored of phraseScores) {
      if (scored.score > bestBase.score) bestBase = scored
    }

    let aliasScore = 0
    for (const aliasPhrase of aliasPhrases) {
      for (const phrase of [entry.title, entry.titleFa]) {
        const scored = scorePhraseAgainstEntry(aliasPhrase, phrase)
        // The alias hint matched the user's query already; only the expansion
        // needs to match the candidate label.
        if (scored.score > aliasScore) aliasScore = scored.score
      }
    }

    let lexicalScore = bestBase.score
    let matchType: IcdMatchType = bestBase.kind === 'none' ? 'lexical' : bestBase.kind
    let aliasHintCategory: string | null = null

    if (aliasScore > 0) {
      const weightedAlias = aliasScore * 0.94
      if (weightedAlias >= lexicalScore) {
        lexicalScore = weightedAlias
        matchType = bestBase.kind === 'exact' ? 'exact' : 'synonym'
        aliasHintCategory = aliasCategory
      } else if (bestBase.kind === 'exact') {
        matchType = 'exact'
      }
    }

    const semanticSimilarity = semanticScores?.get(entry.code) ?? null
    const semanticScore =
      semanticSimilarity !== null && semanticSimilarity >= MIN_SEMANTIC_SCORE
        ? semanticSimilarity * 0.72
        : 0

    if (lexicalScore < MIN_LEXICAL_SCORE && semanticScore <= 0) continue

    const baseScore = Math.max(lexicalScore, semanticScore)
    if (semanticScore > lexicalScore) matchType = 'semantic'

    let adjustment = contextAdjustment(entry, aliasHintCategory, signals)

    // When the patient is known not to be pregnant, do not let generic
    // pregnancy-long labels outrank equally matching non-pregnancy labels.
    if (
      signals.notPregnant &&
      !aliasHintCategory &&
      OBSTETRIC_PREGNANCY_RE.test(normalizePhrase(entry.title)) &&
      bestBase.kind !== 'exact'
    ) {
      adjustment -= 0.02
    }

    const score = Math.max(0, Math.min(1, baseScore + adjustment))
    if (score < MIN_LEXICAL_SCORE) continue

    candidates.push({
      ...entry,
      score: Number(score.toFixed(4)),
      lexicalScore: Number(lexicalScore.toFixed(4)),
      matchType,
      aliasHintCategory,
      semanticSimilarity,
    })
  }

  return candidates
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.lexicalScore - a.lexicalScore ||
        a.code.localeCompare(b.code),
    )
    .slice(0, limit)
}

/** Cosine similarity for embedding-assisted retrieval; returns 0 on bad vectors. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let index = 0; index < a.length; index += 1) {
    const av = a[index]
    const bv = b[index]
    if (!Number.isFinite(av) || !Number.isFinite(bv)) return 0
    dot += av * bv
    normA += av * av
    normB += bv * bv
  }
  if (normA <= 0 || normB <= 0) return 0
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}
