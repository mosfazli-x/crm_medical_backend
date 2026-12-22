import { AppError } from '../../shared/errors'
import type {
  LabAiInterpretation,
  LabAiPanelInterpretation,
  LabCriticalAlert,
  LabDeterministicResult,
  LabEvaluatedResult,
  LabPanelKey,
  LabResultStatus,
} from './lab-intelligence.types'
import { LAB_PANEL_LABELS_FA, LAB_PANEL_ORDER } from './lab-intelligence.catalogue'

const STATUS_FA: Record<LabResultStatus, string> = {
  normal: 'طبیعی',
  low: 'پایین‌تر از محدوده مرجع',
  high: 'بالاتر از محدوده مرجع',
  abnormal: 'غیرطبیعی',
  unknown: 'نامشخص',
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/\*\*/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength)
}

function requireText(value: unknown, field: string, maxLength: number): string {
  const text = cleanText(value, maxLength)
  if (!text) throw new AppError(`Lab intelligence AI response is missing ${field}`, 502)
  return text
}

function cleanStringArray(value: unknown, maxItems: number, itemMaxLength: number): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const items: string[] = []
  for (const entry of value) {
    const text = cleanText(entry, itemMaxLength)
    if (!text || seen.has(text)) continue
    seen.add(text)
    items.push(text)
    if (items.length >= maxItems) break
  }
  return items
}

function displayValue(result: LabEvaluatedResult): string {
  const unit = result.unit?.trim()
  if (!unit) return result.displayValue
  return `${result.displayValue} ${unit}`
}

function contextSentence(deterministic: LabDeterministicResult): string {
  const { context } = deterministic
  if (context.pregnancyStatus === 'pregnant') {
    const trimester = context.trimester ? `سه‌ماهه ${context.trimester}` : 'سه‌ماهه نامشخص'
    const ga = context.gestationalAgeWeeks !== null
      ? `هفته ${context.gestationalAgeWeeks}${context.gestationalAgeDays ? ` و ${context.gestationalAgeDays} روز` : ''}`
      : 'سن بارداری نامشخص'
    return `وضعیت بارداری: بارداری (${trimester}، ${ga}).`
  }
  if (context.pregnancyStatus === 'not_pregnant') {
    return 'وضعیت بارداری: غیرباردار (بر اساس داده ثبت‌شده).'
  }
  return 'وضعیت بارداری: نامشخص؛ در تفسیر از فرض بارداری یا عدم بارداری استفاده نشد.'
}

function alertLine(alert: LabCriticalAlert): string {
  const value = alert.unit ? `${alert.value} ${alert.unit}` : alert.value
  return `هشدار بحرانی برای «${alert.nameFa}» (${value}): ${alert.message}`
}

function abnormalText(result: LabEvaluatedResult): string {
  return `«${result.nameFa}»: ${displayValue(result)} (${STATUS_FA[result.status]}؛ محدوده: ${result.referenceRange.label})`
}

function trendText(result: LabEvaluatedResult): string | null {
  const trend = result.trend
  if (!trend || trend.pointCount < 2) return null
  const direction =
    trend.direction === 'up'
      ? 'افزایشی'
      : trend.direction === 'down'
        ? 'کاهشی'
        : trend.direction === 'stable'
          ? 'ثابت'
          : 'نامشخص'
  const delta = trend.delta !== null
    ? ` تغییر: ${trend.delta > 0 ? '+' : ''}${Number(trend.delta.toFixed(3))}`
    : ''
  const percent = trend.percentChange !== null
    ? ` (${trend.percentChange > 0 ? '+' : ''}${trend.percentChange.toFixed(1)}٪)`
    : ''
  const crossing = trend.crossedReference ? '؛ عبور از مرز محدوده مرجع' : ''
  return `روند «${result.nameFa}» ${direction} است${delta}${percent}${crossing}.`
}

function buildPanelInterpretation(
  panelKey: LabPanelKey,
  results: LabEvaluatedResult[],
): LabAiPanelInterpretation {
  const critical = results.filter((result) => result.critical)
  const abnormal = results.filter(
    (result) => result.abnormal || result.status === 'low' || result.status === 'high' || result.status === 'abnormal',
  )
  const unknown = results.filter((result) => result.status === 'unknown')
  const normal = results.filter((result) => result.status === 'normal' && !result.abnormal)

  const lines: string[] = []
  if (critical.length > 0) {
    lines.push(`هشدار بحرانی در ${critical.length} نتیجه این پنل وجود دارد.`)
  }
  if (abnormal.length > 0) {
    lines.push(`یافته‌های خارج از محدوده قابل ارزیابی: ${abnormal.map(abnormalText).join('؛ ')}.`)
  } else {
    lines.push('در نتایج قابل ارزیابی این پنل، یافته خارج از محدوده مرجع ثبت نشده است.')
  }
  if (unknown.length > 0) {
    lines.push(
      `برای ${unknown.length} نتیجه وضعیت قطعی قابل تعیین نبود: ${unknown
        .map((result) => `«${result.nameFa}»`)
        .join('، ')}. این موارد نباید طبیعی تلقی شوند.`,
    )
  }

  const keyFindings: string[] = []
  for (const result of [...critical, ...abnormal]) {
    const marker = result.critical ? 'بحرانی' : STATUS_FA[result.status]
    keyFindings.push(`${result.nameFa}: ${displayValue(result)} — ${marker}`)
  }
  for (const result of unknown) {
    keyFindings.push(`${result.nameFa}: ${displayValue(result)} — وضعیت نامشخص`)
  }
  for (const result of results) {
    const trend = trendText(result)
    if (result.trend?.crossedReference && trend) keyFindings.push(trend)
  }
  if (keyFindings.length === 0) {
    keyFindings.push(`همه ${normal.length} نتیجه قابل ارزیابی این پنل در محدوده مرجع هستند.`)
  }

  const followUpConsiderations: string[] = []
  if (critical.length > 0) {
    followUpConsiderations.push('پزشک باید هشدار بحرانی را تأیید و اقدام بالینی متناسب را تعیین کند.')
  }
  if (abnormal.length > 0) {
    followUpConsiderations.push('یافته‌های خارج از محدوده نیازمند تطبیق با شرح حال، معاینه و بررسی‌های تکمیلی توسط پزشک است.')
  }
  if (unknown.length > 0) {
    followUpConsiderations.push('برای نتایج با وضعیت نامشخص، محدوده مرجع معتبر یا داده آزمایشگاهی تکمیلی لازم است.')
  }
  for (const result of results) {
    const trend = trendText(result)
    if (trend && result.trend && result.trend.pointCount > 1) {
      followUpConsiderations.push(`ارزیابی روند: ${trend}`)
      break
    }
  }
  if (followUpConsiderations.length === 0) {
    followUpConsiderations.push('ادامه ارزیابی در چارچوب سوابق بالینی و در صورت لزوم تکرار آزمایش توسط پزشک تعیین می‌شود.')
  }

  return {
    panelKey,
    interpretation: lines.join(' '),
    keyFindings: [...new Set(keyFindings)].slice(0, 12),
    followUpConsiderations: [...new Set(followUpConsiderations)].slice(0, 8),
  }
}

function buildCrossPanelConsiderations(deterministic: LabDeterministicResult): string[] {
  const considerations: string[] = []
  const byKey = new Map<string, LabEvaluatedResult[]>()
  for (const result of deterministic.results) {
    const list = byKey.get(result.testKey) ?? []
    list.push(result)
    byKey.set(result.testKey, list)
  }
  const hasAbnormal = (keys: string[], statuses: LabResultStatus[]) =>
    keys.some((key) => (byKey.get(key) ?? []).some((result) => result.abnormal || statuses.includes(result.status)))

  if (
    hasAbnormal(['hemoglobin'], ['low']) &&
    hasAbnormal(['ferritin', 'serum_iron', 'tibc', 'transferrin_saturation'], ['low', 'abnormal'])
  ) {
    considerations.push(
      'کاهش هموگلوبین همراه با کاهش شاخص‌های آهن مطرح‌کننده کم‌خونی فقر آهن است؛ تفسیر نهایی نیازمند بررسی پزشک است.',
    )
  }

  if (
    deterministic.context.pregnancyStatus === 'pregnant' &&
    hasAbnormal(['fasting_glucose', 'ogtt_1h', 'ogtt_2h', 'hba1c'], ['high', 'abnormal'])
  ) {
    considerations.push(
      'افزایش قند خون در بارداری نیازمند ارزیابی تشخیصی و پیگیری اختصاصی بارداری توسط پزشک است.',
    )
  }

  if (
    hasAbnormal(['urine_protein', 'urine_nitrite', 'urine_leukocyte_esterase', 'urine_culture'], ['abnormal', 'high'])
  ) {
    considerations.push(
      'یافته غیرطبیعی در آنالیز ادرار باید همراه با علائم بالینی و در بارداری با ارزیابی پره‌اکلامپسی/عفونت ادراری توسط پزشک بررسی شود.',
    )
  }

  if (
    deterministic.context.pregnancyStatus === 'pregnant' &&
    hasAbnormal(['tsh', 'free_t4'], ['low', 'high', 'abnormal'])
  ) {
    considerations.push(
      'اختلال شاخص‌های تیروئید در بارداری نیازمند تطبیق با محدوده اختصاصی سه‌ماهه و پیگیری پزشک است.',
    )
  }

  return [...new Set(considerations)].slice(0, 6)
}

export function buildDeterministicFallbackInterpretation(
  deterministic: LabDeterministicResult,
): LabAiInterpretation {
  const { summary, results, alerts, warnings } = deterministic
  const abnormalOrOutOfRange = results.filter(
    (result) =>
      result.abnormal ||
      result.status === 'low' ||
      result.status === 'high' ||
      result.status === 'abnormal',
  )
  const unknown = results.filter((result) => result.status === 'unknown')

  const summaryParts: string[] = [contextSentence(deterministic)]
  if (results.length === 0) {
    summaryParts.push('هیچ نتیجه آزمایشگاهی برای تحلیل انتخاب نشده است.')
  } else {
    summaryParts.push(
      `از ${summary.totalResults} نتیجه بررسی‌شده، ${summary.evaluatedResults} نتیجه قابل ارزیابی بود: ${summary.normal} طبیعی، ${summary.low} پایین، ${summary.high} بالا، ${summary.abnormal} غیرطبیعی و ${summary.unknown} نامشخص.`,
    )
    if (alerts.length > 0) {
      summaryParts.push(`هشدار بحرانی: ${alerts.length} مورد نیازمند توجه فوری و تأیید پزشک است.`)
    }
    if (abnormalOrOutOfRange.length > 0) {
      summaryParts.push(`یافته‌های خارج از محدوده: ${abnormalOrOutOfRange.map(abnormalText).join('؛ ')}.`)
    }
    if (unknown.length > 0) {
      summaryParts.push(
        `برای ${unknown.length} نتیجه، ارزیابی قطعی ممکن نبود و این موارد طبیعی در نظر گرفته نشدند.`,
      )
    }
    if (summary.trendsAvailable > 0) {
      summaryParts.push(`برای ${summary.trendsAvailable} آزمایش، روند طولی قابل ارزیابی موجود است.`)
    }
  }

  const panelInterpretations: LabAiPanelInterpretation[] = deterministic.panels.map((panel) =>
    buildPanelInterpretation(panel.key, panel.results),
  )

  const patientLines: string[] = [
    contextSentence(deterministic),
    'این توضیح ساده بر اساس نتایج ثبت‌شده تهیه شده و جایگزین ویزیت پزشک نیست.',
  ]
  if (alerts.length > 0) {
    patientLines.push(
      `توجه فوری: ${alerts.length} نتیجه به‌عنوان بحرانی مشخص شده است. لطفاً در سریع‌ترین زمان ممکن با پزشک خود تماس بگیرید.`,
    )
  }
  if (abnormalOrOutOfRange.length > 0) {
    patientLines.push(
      `برخی نتایج خارج از محدوده معمول هستند: ${abnormalOrOutOfRange
        .map(
          (result) =>
            `${result.nameFa} برابر ${displayValue(result)} (${STATUS_FA[result.status]}؛ محدوده معمول: ${result.referenceRange.label})`,
        )
        .join('؛ ')}.`,
    )
  } else if (summary.evaluatedResults > 0) {
    patientLines.push('نتایج قابل ارزیابی خارج از محدوده معمول گزارش نشده‌اند.')
  }
  if (unknown.length > 0) {
    patientLines.push(
      `برای ${unknown.length} نتیجه، محدوده مرجع معتبر در دسترس نبود یا مقدار قابل تفسیر نبود؛ بنابراین نمی‌توان آن‌ها را طبیعی دانست و پزشک باید آن‌ها را بررسی کند.`,
    )
  }
  patientLines.push('لطفاً برای تفسیر نهایی و تصمیم درباره اقدام بعدی، نتایج را با پزشک خود مرور کنید.')

  const limitations: string[] = [
    'این گزارش یک ابزار تصمیم‌یار است و باید توسط پزشک بازبینی، ویرایش و تأیید شود.',
    'این گزارش به‌صورت قاعده‌محور و بدون تفسیر هوش مصنوعی تولید شده است.',
    'محدوده‌های مرجع ممکن است بر اساس کیت، روش آزمایشگاه و جمعیت متفاوت باشند.',
  ]
  if (summary.unknown > 0) {
    limitations.push('برای برخی نتایج، داده کافی برای تعیین وضعیت قطعی وجود نداشت.')
  }

  const warningMessages = [
    ...new Set([
      ...warnings.map((warning) => warning.message),
      ...alerts.map((alert) => alert.message),
    ]),
  ].slice(0, 12)

  return {
    clinicalSummary: summaryParts.join(' '),
    panelInterpretations,
    crossPanelConsiderations: buildCrossPanelConsiderations(deterministic),
    patientExplanation: patientLines.join(' '),
    limitations,
    warnings: warningMessages,
  }
}

function parsePanelInterpretations(
  raw: unknown,
  deterministic: LabDeterministicResult,
  fallback: LabAiInterpretation,
): LabAiPanelInterpretation[] {
  const presentPanels = new Set(deterministic.panels.map((panel) => panel.key))
  const provided = Array.isArray(raw) ? raw : []
  const byPanel = new Map<LabPanelKey, LabAiPanelInterpretation>()

  for (const entry of provided) {
    if (!entry || typeof entry !== 'object') continue
    const item = entry as Record<string, unknown>
    const panelKey = item.panelKey
    if (typeof panelKey !== 'string' || !presentPanels.has(panelKey as LabPanelKey)) continue
    const key = panelKey as LabPanelKey
    if (byPanel.has(key)) continue
    const interpretation = cleanText(item.interpretation, 3000)
    if (!interpretation) continue
    byPanel.set(key, {
      panelKey: key,
      interpretation,
      keyFindings: cleanStringArray(item.keyFindings, 12, 600),
      followUpConsiderations: cleanStringArray(item.followUpConsiderations, 8, 600),
    })
  }

  for (const fallbackPanel of fallback.panelInterpretations) {
    if (!byPanel.has(fallbackPanel.panelKey)) byPanel.set(fallbackPanel.panelKey, fallbackPanel)
  }

  return LAB_PANEL_ORDER.filter((key) => byPanel.has(key)).map((key) => byPanel.get(key) as LabAiPanelInterpretation)
}

export function normalizeAiInterpretation(
  raw: unknown,
  deterministic: LabDeterministicResult,
): LabAiInterpretation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppError('Lab intelligence AI returned a non-object response', 502)
  }
  const record = raw as Record<string, unknown>
  const fallback = buildDeterministicFallbackInterpretation(deterministic)

  const clinicalSummary = requireText(record.clinicalSummary, 'clinicalSummary', 6000)
  const patientExplanation = requireText(record.patientExplanation, 'patientExplanation', 6000)
  const panelInterpretations = parsePanelInterpretations(
    record.panelInterpretations,
    deterministic,
    fallback,
  )

  const crossPanelConsiderations = cleanStringArray(record.crossPanelConsiderations, 10, 800)
  const limitations = cleanStringArray(record.limitations, 12, 600)
  const standardLimitation = 'این تفسیر تصمیم‌یار است و باید توسط پزشک بازبینی و تأیید شود.'
  if (!limitations.some((item) => item.includes('پزشک'))) {
    limitations.unshift(standardLimitation)
  }

  const deterministicWarnings = deterministic.warnings.map((warning) => warning.message).slice(0, 8)
  const warnings = [
    ...new Set([...cleanStringArray(record.warnings, 12, 600), ...deterministicWarnings]),
  ].slice(0, 16)

  return {
    clinicalSummary,
    panelInterpretations,
    crossPanelConsiderations,
    patientExplanation,
    limitations,
    warnings,
  }
}

export function buildReportWithFallback(
  aiInterpretation: LabAiInterpretation | null,
  deterministic: LabDeterministicResult,
): LabAiInterpretation {
  return aiInterpretation ?? buildDeterministicFallbackInterpretation(deterministic)
}

export function panelLabel(panelKey: LabPanelKey): string {
  return LAB_PANEL_LABELS_FA[panelKey]
}
