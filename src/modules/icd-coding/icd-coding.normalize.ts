/**
 * Text normalisation and clinical-status detection for free-text diagnoses.
 *
 * The physician's original text is always preserved untouched. Everything here
 * produces a separate, matching-friendly form (Persian/Arabic character folding,
 * digits, British/American spelling equivalents) plus per-segment status flags
 * (negated, ruled out, historical, suspected, differential, symptom) so a
 * negated or historical problem is never suggested as an active diagnosis.
 */

export const ICD_CLINICAL_STATUSES = [
  'stated',
  'confirmed',
  'suspected',
  'differential',
  'historical',
  'negated',
  'ruled_out',
  'symptom',
] as const

export type IcdClinicalStatus = (typeof ICD_CLINICAL_STATUSES)[number]

export const ICD_MAX_INPUT_CHARS = 2000
export const ICD_MAX_SEGMENTS = 8

export interface IcdDiagnosisSegment {
  index: number
  originalText: string
  normalizedText: string
  /** Matching text with status/negation markers removed. */
  coreText: string
  clinicalStatus: IcdClinicalStatus
  requiresClarification: boolean
  eligibleForConfirmation: boolean
  isFamilyHistory: boolean
  warnings: string[]
}

export interface IcdTextNormalizationResult {
  originalDiagnosis: string
  normalizedDiagnosis: string
  segments: IcdDiagnosisSegment[]
  warnings: string[]
  truncated: boolean
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** Converts Persian/Arabic-Indic digits to ASCII, leaving other text alone. */
export function icdToLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (ch) => {
    const persianIndex = PERSIAN_DIGITS.indexOf(ch)
    if (persianIndex >= 0) return String(persianIndex)
    return String(ARABIC_DIGITS.indexOf(ch))
  })
}

const SPELLING_EQUIVALENTS: Array<[RegExp, string]> = [
  [/anaemi/g, 'anemi'],
  [/haem/g, 'hem'],
  [/leukaem/g, 'leukem'],
  [/oedema/g, 'edema'],
  [/oesophag/g, 'esophag'],
  [/oestr/g, 'estr'],
  [/paediatr/g, 'pediatr'],
  [/gynaec/g, 'gynec'],
  [/caesarean/g, 'cesarean'],
  [/labour/g, 'labor'],
  [/tumour/g, 'tumor'],
  [/behaviour/g, 'behavior'],
  [/colour/g, 'color'],
  [/amenorrhoea/g, 'amenorrhea'],
  [/dysmenorrhoea/g, 'dysmenorrhea'],
  [/galactorrhoea/g, 'galactorrhea'],
  [/gonorrhoea/g, 'gonorrhea'],
  [/diarrhoea/g, 'diarrhea'],
  [/ischaem/g, 'ischem'],
  [/aetiolog/g, 'etiolog'],
  [/preeclamp/g, 'pre eclamp'],
]

/**
 * Folds characters for matching: Persian/Arabic variants, diacritics, tatweel,
 * zero-width joiners, digits, punctuation and common British/American spellings.
 * Returns lower-case letters/digits/dots separated by single spaces.
 */
export function normalizeIcdText(value: unknown): string {
  if (typeof value !== 'string') return ''
  let out = icdToLatinDigits(value)
    .replace(/[\u200c\u200d\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[يىئ]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ةۀ]/g, 'ه')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .toLowerCase()

  for (const [pattern, replacement] of SPELLING_EQUIVALENTS) {
    out = out.replace(pattern, replacement)
  }

  return out
    .replace(/[^\p{L}\p{N}.\-]+/gu, ' ')
    .replace(/-+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Space-padded phrase matcher on already-normalized matching text. */
function hasTokenPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `)
}

function startsWithTokenPhrase(text: string, phrase: string): boolean {
  return text.startsWith(`${phrase} `) || text === phrase
}

function endsWithTokenPhrase(text: string, phrase: string): boolean {
  return text.endsWith(` ${phrase}`) || text === phrase
}

function isSymptomOnly(coreText: string): boolean {
  if (!coreText) return false
  const persianSymptomPrefixes = [
    'درد',
    'خونریزی',
    'لکه بینی',
    'ترشح',
    'تهوع',
    'استفراغ',
    'تب',
    'لرز',
    'سردرد',
    'سرگیجه',
    'خستگی',
    'کسالت',
    'ضعف',
    'بی اشتهایی',
    'کاهش وزن',
    'افزایش وزن',
    'تکرر ادرار',
    'سوزش ادرار',
    'فوریت ادراری',
    'شب ادراری',
    'بی اختیاری ادرار',
    'خارش',
    'توده',
    'نفخ',
    'یبوست',
    'اسهال',
    'تنگی نفس',
    'تپش قلب',
    'ورم',
    'ادم',
    'بی خوابی',
    'گرگرفتگی',
    'تعریق شبانه',
    'سوزش سر دل',
  ]
  if (persianSymptomPrefixes.some((p) => startsWithTokenPhrase(coreText, p))) return true

  const englishSymptomPrefixes = [
    'pain',
    'pelvic pain',
    'abdominal pain',
    'lower abdominal pain',
    'lower belly pain',
    'back pain',
    'flank pain',
    'cramping',
    'headache',
    'fatigue',
    'malaise',
    'weakness',
    'nausea',
    'vomiting',
    'fever',
    'chills',
    'dizziness',
    'vertigo',
    'dysuria',
    'burning urination',
    'urinary frequency',
    'urgency',
    'nocturia',
    'hematuria',
    'bleeding',
    'vaginal bleeding',
    'abnormal bleeding',
    'spotting',
    'discharge',
    'vaginal discharge',
    'itching',
    'pruritus',
    'breast lump',
    'lump in breast',
    'breast pain',
    'breast tenderness',
    'bloating',
    'constipation',
    'diarrhea',
    'dyspnea',
    'shortness of breath',
    'palpitations',
    'edema',
    'swelling',
    'weight loss',
    'weight gain',
    'anorexia',
    'insomnia',
    'hot flashes',
    'night sweats',
    'heartburn',
    'dyspepsia',
    'cough',
    'sore throat',
    'rash',
  ]
  return englishSymptomPrefixes.some((p) => startsWithTokenPhrase(coreText, p))
}

const NEGATION_ANYWHERE = [
  'denies',
  'denied',
  'negative for',
  'no evidence of',
  'not present',
  'absent',
  'free of',
  'ندارد',
  'ندارم',
  'ندارند',
  'نداشت',
  'عدم وجود',
  'عدم ابتلا',
  'منفی برای',
  'منفی از نظر',
]

const NEGATION_PREFIX = ['no', 'not', 'without', 'never', 'بدون', 'فاقد', 'عدم', 'منفی']

const RULED_OUT_PATTERNS = [
  'ruled out',
  'رد شد',
  'رد شده',
  'منتفی',
  'نفی شد',
  'تایید نشده',
]

const FAMILY_HISTORY_PATTERNS = [
  'family history',
  'family hx',
  'سابقه خانوادگی',
  'سابقه فامیلی',
  'در خانواده',
]

const HISTORICAL_PATTERNS = [
  'history of',
  'past history',
  'past medical history',
  'hx of',
  'h o',
  'previous',
  'prior',
  'previously',
  'سابقه',
  'گذشته',
  'قبلی',
  'قبلا',
  'در گذشته',
]

const DIFFERENTIAL_PATTERNS = [
  'differential',
  'differentials',
  'differential diagnosis',
  'ddx',
  'rule out',
  'r o',
  'versus',
  'vs',
  'افتراقی',
  'تشخیص افتراقی',
  'در حد',
  'احتمالات',
]

const SUSPECTED_PATTERNS = [
  'suspected',
  'suspect',
  'probable',
  'probably',
  'likely',
  'possible',
  'possibly',
  'impression of',
  'working diagnosis',
  'مشکوک',
  'مشکوک به',
  'احتمال',
  'احتمالی',
  'شک به',
  'به نفع',
  'شاید',
]

const CONFIRMED_PATTERNS = [
  'confirmed',
  'diagnosed with',
  'definite',
  'definitive',
  'تایید شده',
  'قطعی',
  'مسلم',
  'تشخیص قطعی',
]

const LEADING_MARKERS = [
  'family history of',
  'family history',
  'family hx of',
  'family hx',
  'past medical history of',
  'past medical history',
  'past history of',
  'past history',
  'history of',
  'hx of',
  'h o',
  'differential diagnosis of',
  'differential diagnosis',
  'differential',
  'ddx',
  'rule out',
  'r o',
  'suspected diagnosis of',
  'suspected',
  'suspect',
  'probable',
  'probably',
  'possible',
  'possibly',
  'likely',
  'working diagnosis of',
  'working diagnosis',
  'impression of',
  'impression',
  'diagnosed with',
  'confirmed diagnosis of',
  'confirmed',
  'definitive diagnosis of',
  'definitive',
  'definite',
  'patient is a case of',
  'patient has',
  'patient with',
  'patient',
  'case of',
  'diagnosis of',
  'diagnosis',
  'dx',
  'no evidence of',
  'negative for',
  'denies',
  'denied',
  'not present',
  'free of',
  'absent',
  'without',
  'never',
  'no',
  'not',
  'سابقه خانوادگی',
  'سابقه بیماری',
  'سابقه ابتلا به',
  'سابقه ابتلا',
  'سابقه',
  'تشخیص قطعی',
  'تشخیص افتراقی',
  'تشخیص',
  'افتراقی',
  'احتمالی',
  'احتمال',
  'مشکوک به',
  'مشکوک',
  'شک به',
  'به نفع',
  'در حال بررسی برای',
  'در حال بررسی',
  'بررسی برای',
  'بررسی',
  'رد شده',
  'رد شد',
  'منتفی',
  'نفی شد',
  'تایید نشده',
  'فاقد',
  'بدون',
  'عدم وجود',
  'عدم ابتلا',
  'عدم',
  'مبتلا به',
  'بیمار مبتلا به',
  'بیمار دچار',
  'بیمار',
  'در گذشته',
  'گذشته',
  'قبلی',
  'قبلا',
  'خانم',
  'اقای',
]

const TRAILING_MARKERS = [
  'is confirmed',
  'was confirmed',
  'confirmed',
  'not ruled out',
  'ruled out',
  'rule out',
  'denied',
  'denies',
  'negative for',
  'ندارد',
  'ندارم',
  'ندارند',
  'نداشت',
  'رد نشده',
  'رد شده',
  'رد شد',
  'منتفی است',
  'منتفی نیست',
  'منتفی',
  'نفی شد',
  'تایید نشده',
  'تایید شده',
  'قطعی',
  'مسلم',
]

const LEADING_MARKERS_SORTED = [...LEADING_MARKERS].sort((a, b) => b.length - a.length)
const TRAILING_MARKERS_SORTED = [...TRAILING_MARKERS].sort((a, b) => b.length - a.length)

function stripLeadingMarkers(text: string): string {
  let core = text
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false
    for (const marker of LEADING_MARKERS_SORTED) {
      if (startsWithTokenPhrase(core, marker)) {
        core = core.slice(marker.length).trim()
        changed = true
        break
      }
    }
    if (!changed) break
  }
  return core
}

function stripTrailingMarkers(text: string): string {
  let core = text
  for (let pass = 0; pass < 2; pass += 1) {
    let changed = false
    for (const marker of TRAILING_MARKERS_SORTED) {
      if (endsWithTokenPhrase(core, marker)) {
        core = core.slice(0, core.length - marker.length).trim()
        changed = true
        break
      }
    }
    if (!changed) break
  }
  return core
}

interface StatusDetection {
  clinicalStatus: Exclude<IcdClinicalStatus, 'symptom'>
  isFamilyHistory: boolean
  warnings: string[]
  requiresClarification: boolean
}

function detectStatus(
  normalizedText: string,
  rawSegment: string,
): StatusDetection {
  const warnings: string[] = []
  const hasAny = (phrases: string[]) => phrases.some((p) => hasTokenPhrase(normalizedText, p))
  const startsWithAny = (phrases: string[]) => phrases.some((p) => startsWithTokenPhrase(normalizedText, p))

  const isFamilyHistory = hasAny(FAMILY_HISTORY_PATTERNS)
  const notRuledOut =
    hasTokenPhrase(normalizedText, 'not ruled out') ||
    hasTokenPhrase(normalizedText, 'رد نشده') ||
    hasTokenPhrase(normalizedText, 'منتفی نیست')
  const explicitRO = /(?:^|\s)r\s*\/\s*o(?:\s|$|[.,;])/i.test(rawSegment)
  const ruledOut = !notRuledOut && hasAny(RULED_OUT_PATTERNS)
  const negated =
    !notRuledOut &&
    !ruledOut &&
    (hasAny(NEGATION_ANYWHERE) || startsWithAny(NEGATION_PREFIX))
  const historical = hasAny(HISTORICAL_PATTERNS)
  const differential = hasAny(DIFFERENTIAL_PATTERNS) || explicitRO || notRuledOut
  const suspected = hasAny(SUSPECTED_PATTERNS)

  if (isFamilyHistory) {
    warnings.push('سابقه خانوادگی است و نباید به‌عنوان تشخیص بیمار کدگذاری شود.')
    return { clinicalStatus: 'historical', isFamilyHistory: true, warnings, requiresClarification: true }
  }
  if (ruledOut) {
    warnings.push('تشخیص رد شده است؛ کد مثبت پیشنهاد نمی‌شود و نباید به‌عنوان تشخیص فعال ثبت شود.')
    return { clinicalStatus: 'ruled_out', isFamilyHistory: false, warnings, requiresClarification: false }
  }
  if (negated) {
    warnings.push('عبارت منفی است؛ کد تشخیصی مثبت پیشنهاد نمی‌شود.')
    return { clinicalStatus: 'negated', isFamilyHistory: false, warnings, requiresClarification: false }
  }
  if (historical) {
    warnings.push('سابقه بیماری ذکر شده است؛ این مورد نباید به‌عنوان تشخیص فعال ویزیت ثبت شود.')
    return { clinicalStatus: 'historical', isFamilyHistory: false, warnings, requiresClarification: true }
  }
  if (differential) {
    if (explicitRO) {
      warnings.push('«r/o» می‌تواند به معنای «رد شده» یا «در حال بررسی» باشد؛ لطفاً وضعیت را صریح مشخص کنید.')
    }
    if (notRuledOut) {
      warnings.push('«رد نشده» به معنای باقی‌ماندن در تشخیص‌های افتراقی است، نه تشخیص قطعی.')
    }
    warnings.push('تشخیص افتراقی/در حال بررسی است؛ نیازمند تأیید بالینی است و نباید قطعی ثبت شود.')
    return { clinicalStatus: 'differential', isFamilyHistory: false, warnings, requiresClarification: true }
  }
  if (suspected) {
    warnings.push('تشخیص مشکوک/احتمالی است؛ در صورت ثبت، قطعیت را احتمالی نگه دارید و کد را تأیید کنید.')
    return { clinicalStatus: 'suspected', isFamilyHistory: false, warnings, requiresClarification: true }
  }
  if (hasAny(CONFIRMED_PATTERNS)) {
    return { clinicalStatus: 'confirmed', isFamilyHistory: false, warnings, requiresClarification: false }
  }
  return { clinicalStatus: 'stated', isFamilyHistory: false, warnings, requiresClarification: false }
}

const PROTECTED_COMPOUNDS = [
  'nausea and vomiting of pregnancy',
  'nausea and vomiting',
  'signs and symptoms',
  'past medical history',
  'family history',
  'high blood pressure',
  'polycystic ovary syndrome',
  'pelvic inflammatory disease',
  'sexually transmitted infection',
  'urinary tract infection',
  'iron deficiency anemia',
  'iron deficiency anaemia',
  'premature rupture of membranes',
  'premature separation of placenta',
  'postpartum hemorrhage',
  'postpartum haemorrhage',
  'gestational diabetes',
  'ectopic pregnancy',
  'ovarian cyst',
  'ovarian cysts',
  'breast lump',
  'hot flashes',
  'night sweats',
  'weight loss',
  'weight gain',
  'shortness of breath',
  'sore throat',
  'back pain',
  'flank pain',
  'blood pressure',
  'تهوع و استفراغ',
  'تهوع و استفراغ بارداری',
  'علائم و نشانه',
  'علایم و نشانه',
  'سابقه خانوادگی',
  'سابقه فامیلی',
  'فشار خون بالا',
  'فشار خون',
  'کیست تخمدان',
  'عفونت ادراری',
  'عفونت دستگاه ادراری',
  'دیابت بارداری',
  'حاملگی خارج رحمی',
  'پارگی زودرس پرده ها',
  'پارگی زودرس کیسه آب',
  'خونریزی پس از زایمان',
  'مولتیپل اسکلروزیس',
]

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function compoundPattern(compound: string): RegExp {
  const parts = compound.split(/\s+/).map(escapeRegExp)
  return new RegExp(parts.join('[\\s\\u200c]+'), 'giu')
}

const COMPOUND_PATTERNS = [...PROTECTED_COMPOUNDS]
  .sort((a, b) => b.length - a.length)
  .map((compound) => ({ compound, pattern: compoundPattern(compound) }))

interface ProtectedText {
  text: string
  restore(value: string): string
}

function protectCompoundPhrases(raw: string): ProtectedText {
  let text = raw
  const stored: string[] = []

  for (const { pattern } of COMPOUND_PATTERNS) {
    text = text.replace(pattern, (match) => {
      const key = `\uE000${stored.length}\uE001`
      stored.push(match)
      return key
    })
  }

  return {
    text,
    restore(value: string) {
      let restored = value
      for (let i = 0; i < stored.length; i += 1) {
        restored = restored.split(`\uE000${i}\uE001`).join(stored[i])
      }
      return restored
    },
  }
}

const SEGMENT_SPLIT_RE = /\r?\n|[;؛]|[,،]|\s+(?:and|و|&|\+)\s+/gi

function splitIntoSegments(raw: string): { raw: string; restored: string }[] {
  const protectedText = protectCompoundPhrases(raw)
  const pieces = protectedText.text
    .split(SEGMENT_SPLIT_RE)
    .map((piece) => piece.trim())
    .filter(Boolean)

  const result: { raw: string; restored: string }[] = []
  for (const piece of pieces) {
    const restored = protectedText.restore(piece).trim()
    if (restored) result.push({ raw: restored, restored })
  }
  return result
}

function uniqueWarnings(warnings: string[], limit = 10): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const warning of warnings) {
    const trimmed = warning.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
    if (result.length >= limit) break
  }
  return result
}

/**
 * Splits the input into individual diagnoses, normalises each one and detects
 * its clinical status. The exact original text is preserved at both levels.
 */
export function normalizeDiagnosisInput(input: string): IcdTextNormalizationResult {
  const originalDiagnosis = input.trim()
  const chunks = splitIntoSegments(originalDiagnosis)
  const truncated = chunks.length > ICD_MAX_SEGMENTS
  const selected = chunks.slice(0, ICD_MAX_SEGMENTS)
  const topWarnings: string[] = []

  if (truncated) {
    topWarnings.push(
      `حداکثر ${ICD_MAX_SEGMENTS} تشخیص در هر درخواست پردازش می‌شود؛ لطفاً سایر موارد را جداگانه وارد کنید.`,
    )
  }

  const segments: IcdDiagnosisSegment[] = selected.map((chunk, index) => {
    const normalizedText = normalizeIcdText(chunk.restored)
    const status = detectStatus(normalizedText, chunk.raw)
    let coreText = stripTrailingMarkers(stripLeadingMarkers(normalizedText))
    if (!coreText) coreText = normalizedText

    let clinicalStatus: IcdClinicalStatus = status.clinicalStatus
    let requiresClarification = status.requiresClarification
    const warnings = [...status.warnings]

    if (
      (clinicalStatus === 'stated' || clinicalStatus === 'confirmed') &&
      isSymptomOnly(coreText)
    ) {
      clinicalStatus = 'symptom'
      requiresClarification = true
      warnings.push(
        'عبارت ورودی یک علامت/شکایت است؛ به‌تنهایی تشخیص بیماری نیست و کدگذاری آن نیازمند تأیید و بررسی علت است.',
      )
    }

    const eligibleForConfirmation =
      !status.isFamilyHistory &&
      clinicalStatus !== 'negated' &&
      clinicalStatus !== 'ruled_out' &&
      clinicalStatus !== 'historical'

    if (!coreText) {
      requiresClarification = true
      warnings.push('متن تشخیص پس از حذف عبارات وضعیت خالی است؛ لطفاً نام تشخیص را واضح‌تر وارد کنید.')
    }

    return {
      index,
      originalText: chunk.restored,
      normalizedText,
      coreText,
      clinicalStatus,
      requiresClarification,
      eligibleForConfirmation,
      isFamilyHistory: status.isFamilyHistory,
      warnings: uniqueWarnings(warnings, 8),
    }
  })

  const normalizedDiagnosis = segments.map((segment) => segment.normalizedText).join(' ; ')

  return {
    originalDiagnosis,
    normalizedDiagnosis,
    segments,
    warnings: uniqueWarnings(topWarnings, 5),
    truncated,
  }
}
