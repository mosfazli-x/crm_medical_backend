import {
  LAB_PANEL_LABELS_FA,
  LAB_PANEL_ORDER,
  convertToCanonicalUnit,
  findLabTestDefinition,
  getCatalogueRange,
  normalizeLabText,
  normalizeLabUnit,
  type LabTestDefinition,
} from './lab-intelligence.catalogue'
import {
  evaluateNumericStatus,
  evaluateQualitativeStatus,
  formatNumeric,
  formatRangeLabel,
  isAbnormalStatus,
  parseLabValue,
  parseReportedRange,
  toLabReferenceRange,
  type ParsedReportedRange,
} from './lab-intelligence.parser'
import type {
  LabCriticalAlert,
  LabDeterministicResult,
  LabEvaluatedResult,
  LabIntelligenceContext,
  LabPanelKey,
  LabPanelSummary,
  LabReferenceRange,
  LabResultStatus,
  LabTrendPoint,
  LabTrendSummary,
  LabWarning,
} from './lab-intelligence.types'

export interface LabResultInput {
  id: string
  patientId?: string
  category: string | null
  testName: string
  testCode: string | null
  value: string | null
  unit: string | null
  referenceRangeLow: string | null
  referenceRangeHigh: string | null
  isAbnormal: boolean | null
  isCritical: boolean
  criticalAcknowledgedAt: Date | string | null
  performedDate: Date | string
  notes: string | null
  reviewStatus: string | null
}

interface Identity {
  testKey: string
  canonicalName: string
  nameFa: string
  panel: LabPanelKey
  definition: LabTestDefinition | null
}

interface RowEvaluation {
  result: LabEvaluatedResult
  trendSeriesValue: number | null
  trendSeriesUnit: string | null
  range: LabReferenceRange
  comparator: 'eq' | 'lt' | 'le' | 'gt' | 'ge'
  rangeMode: 'reported' | 'canonical' | 'qualitative' | 'none'
}

function toIso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : new Date().toISOString()
}

function categoryToPanel(category: string | null, testName: string): LabPanelKey {
  const normalizedName = normalizeLabText(testName)
  const cat = (category ?? '').toLowerCase()

  if (cat === 'hematology') return 'cbc'
  if (cat === 'urinalysis') return 'urinalysis'
  if (cat === 'microbiology' && /(urine|ادرار)/.test(normalizedName)) return 'urinalysis'
  if (cat === 'biochemistry' || cat === 'hormone') {
    if (/(glucose|sugar|ogtt|hba1c|a1c|قند|گلوکز)/.test(normalizedName)) return 'glycemic'
    if (/(ferritin|iron|tibc|transferrin|فریتین|آهن|ترانسفرین)/.test(normalizedName)) return 'iron'
    if (/(tsh|t4|t3|thyroid|تیروئید|تیروکسین)/.test(normalizedName)) return 'thyroid'
  }
  return 'other'
}

function resolveIdentity(row: LabResultInput): Identity {
  const definition = findLabTestDefinition(row.testName, row.testCode)
  if (definition) {
    return {
      testKey: definition.key,
      canonicalName: definition.nameEn,
      nameFa: definition.nameFa,
      panel: definition.panel,
      definition,
    }
  }

  const normalized = normalizeLabText(row.testName) || 'unknown'
  const slug = normalized.replace(/\s+/g, '_').slice(0, 80)
  const display = (row.testName || '').trim() || 'آزمایش ناشناخته'
  return {
    testKey: `other:${slug}`,
    canonicalName: display,
    nameFa: display,
    panel: categoryToPanel(row.category, row.testName),
    definition: null,
  }
}

function isThresholdLow(
  comparator: 'eq' | 'lt' | 'le' | 'gt' | 'ge',
  value: number,
  threshold: number,
): boolean {
  if (comparator === 'eq') return value < threshold
  if (comparator === 'lt') return value <= threshold
  if (comparator === 'le') return value < threshold
  return false
}

function isThresholdHigh(
  comparator: 'eq' | 'lt' | 'le' | 'gt' | 'ge',
  value: number,
  threshold: number,
): boolean {
  if (comparator === 'eq') return value > threshold
  if (comparator === 'gt') return value >= threshold
  if (comparator === 'ge') return value > threshold
  return false
}

function makeNoneRange(): LabReferenceRange {
  return toLabReferenceRange({
    low: null,
    high: null,
    unit: null,
    source: 'محدوده مرجع در دسترس نیست',
    sourceType: 'none',
  })
}

function makeQualitativeRange(definition: LabTestDefinition | null): LabReferenceRange {
  const normal = definition?.normalValues?.[0]
  return toLabReferenceRange({
    low: null,
    high: null,
    unit: null,
    label: normal ? `طبیعی: ${normal}` : 'ارزیابی کیفی بدون محدوده عددی',
    source: definition ? 'معیار کیفی تعریف‌شده برای این آزمایش' : 'محدوده مرجع در دسترس نیست',
    sourceType: definition ? 'qualitative' : 'none',
  })
}

function evaluateRow(
  row: LabResultInput,
  identity: Identity,
  context: LabIntelligenceContext,
  warnings: LabWarning[],
): RowEvaluation {
  const definition = identity.definition
  const parsed = parseLabValue(row.value)
  const performedDate = toIso(row.performedDate)
  const rawValue = row.value === null || row.value === undefined ? null : String(row.value)
  const unitFromRow = row.unit?.trim() || null

  if (parsed.kind === 'numeric') {
    const effectiveUnit = unitFromRow ?? parsed.unitHint
    const converted = definition && effectiveUnit
      ? convertToCanonicalUnit(definition, parsed.value, effectiveUnit)
      : null
    const canonicalValue = converted?.value ?? null
    const canonicalUnit = converted?.unit ?? (definition?.canonicalUnit ?? effectiveUnit)
    const reportedRange = parseReportedRange(row.referenceRangeLow, row.referenceRangeHigh, effectiveUnit)
    const catalogue = definition
      ? getCatalogueRange(definition, context.pregnancyStatus, context.trimester)
      : null

    let range: LabReferenceRange = makeNoneRange()
    let rangeMode: RowEvaluation['rangeMode'] = 'none'
    let status: LabResultStatus = 'unknown'
    const rangeNote = definition?.noteFa ?? null
    const flags: string[] = []

    const pregnancyRange =
      context.pregnancyStatus === 'pregnant' && catalogue?.sourceType === 'catalogue_pregnancy'
        ? catalogue
        : null

    if (pregnancyRange && canonicalValue !== null && canonicalUnit) {
      range = toLabReferenceRange({
        low: pregnancyRange.range.low,
        high: pregnancyRange.range.high,
        highExclusive: pregnancyRange.range.highExclusive,
        unit: canonicalUnit,
        source: pregnancyRange.range.source,
        sourceType: 'catalogue_pregnancy',
      })
      rangeMode = 'canonical'
      status = evaluateNumericStatus(
        canonicalValue,
        parsed.comparator,
        range.low,
        range.high,
        range.highExclusive,
      )
    } else if (pregnancyRange && reportedRange) {
      const reported = toLabReferenceRange({
        ...reportedRange,
        unit: reportedRange.unit,
        sourceType: 'reported',
      })
      range = reported
      rangeMode = 'reported'
      status = evaluateNumericStatus(
        parsed.value,
        parsed.comparator,
        reported.low,
        reported.high,
        reported.highExclusive,
      )
      flags.push('pregnancy_range_not_applied')
      warnings.push({
        code: 'pregnancy_range_not_applied',
        message: `برای «${identity.nameFa}» به دلیل نامشخص بودن واحد قابل تبدیل، محدوده گزارش‌شده آزمایشگاه استفاده شد.`,
        resultId: row.id,
      })
    } else if (reportedRange) {
      range = toLabReferenceRange(reportedRange)
      rangeMode = 'reported'
      status = evaluateNumericStatus(
        parsed.value,
        parsed.comparator,
        range.low,
        range.high,
        range.highExclusive,
      )
    } else if (catalogue && canonicalValue !== null && canonicalUnit) {
      range = toLabReferenceRange({
        low: catalogue.range.low,
        high: catalogue.range.high,
        highExclusive: catalogue.range.highExclusive,
        unit: canonicalUnit,
        source: catalogue.range.source,
        sourceType: catalogue.sourceType,
      })
      rangeMode = 'canonical'
      status = evaluateNumericStatus(
        canonicalValue,
        parsed.comparator,
        range.low,
        range.high,
        range.highExclusive,
      )
    }

    if (status === 'unknown') {
      if (row.isAbnormal === true) {
        status = 'abnormal'
        flags.push('recorded_abnormal_flag')
      } else if (range.low === null && range.high === null && range.sourceType === 'none') {
        warnings.push({
          code: 'no_reference_range',
          message: `برای «${identity.nameFa}» محدوده مرجع عددی قابل استفاده‌ای یافت نشد؛ وضعیت آن نامشخص است.`,
          resultId: row.id,
        })
      }
    }

    if (!effectiveUnit && !definition) {
      warnings.push({
        code: 'missing_unit',
        message: `واحد «${identity.nameFa}» ثبت نشده است.`,
        resultId: row.id,
      })
    }

    if (!definition) {
      warnings.push({
        code: 'unrecognized_test',
        message: `آزمایش «${(row.testName || '').trim()}» در کاتالوگ آزمایش‌های پشتیبانی‌شده یافت نشد؛ ارزیابی فقط بر اساس محدوده گزارش‌شده یا داده ثبت‌شده انجام شد.`,
        resultId: row.id,
      })
    }

    let critical = false
    let criticalKind: 'low' | 'high' | null = null
    let criticalSource: string | null = null

    if (definition?.critical && canonicalValue !== null) {
      if (
        definition.critical.low !== null &&
        isThresholdLow(parsed.comparator, canonicalValue, definition.critical.low)
      ) {
        critical = true
        criticalKind = 'low'
        criticalSource = definition.critical.source
      } else if (
        definition.critical.high !== null &&
        isThresholdHigh(parsed.comparator, canonicalValue, definition.critical.high)
      ) {
        critical = true
        criticalKind = 'high'
        criticalSource = definition.critical.source
      }
    }

    if (row.isCritical && !critical) {
      critical = true
      criticalSource = 'نتیجه توسط کاربر به‌عنوان بحرانی علامت‌گذاری شده است.'
    }

    const acknowledgedAt = row.criticalAcknowledgedAt ? toIso(row.criticalAcknowledgedAt) : null
    const displayUnit = effectiveUnit
    const displayValue = rawValue ?? formatNumeric(parsed.value)

    return {
      result: {
        resultId: row.id,
        testKey: identity.testKey,
        canonicalName: identity.canonicalName,
        nameFa: identity.nameFa,
        displayName: (row.testName || identity.canonicalName).trim(),
        panel: identity.panel,
        category: row.category,
        performedDate,
        rawValue,
        displayValue,
        numericValue: parsed.value,
        canonicalValue,
        unit: displayUnit,
        canonicalUnit,
        status,
        abnormal: isAbnormalStatus(status) || critical,
        critical,
        criticalKind,
        criticalSource,
        referenceRange: range,
        reportedRange: reportedRange
          ? toLabReferenceRange({ ...reportedRange, unit: reportedRange.unit })
          : null,
        rangeNote,
        flags,
        notes: row.notes,
        trend: null,
        reviewStatus: row.reviewStatus,
        isCriticalFlag: row.isCritical,
        criticalAcknowledgedAt: acknowledgedAt,
      },
      trendSeriesValue: canonicalValue ?? (effectiveUnit ? parsed.value : null),
      trendSeriesUnit: canonicalValue !== null ? canonicalUnit : effectiveUnit,
      range,
      comparator: parsed.comparator,
      rangeMode,
    }
  }

  if (parsed.kind === 'qualitative') {
    const status = evaluateQualitativeStatus(parsed.value, definition)

    const range = makeQualitativeRange(definition)
    let finalStatus = status
    if (finalStatus === 'unknown' && row.isAbnormal === true) {
      finalStatus = 'abnormal'
    }

    let critical = row.isCritical
    let criticalSource = row.isCritical
      ? 'نتیجه توسط کاربر به‌عنوان بحرانی علامت‌گذاری شده است.'
      : null
    const acknowledgedAt = row.criticalAcknowledgedAt ? toIso(row.criticalAcknowledgedAt) : null

    if (finalStatus === 'unknown') {
      warnings.push({
        code: 'unrecognized_qualitative_value',
        message: `نتیجه کیفی «${identity.nameFa}» («${rawValue ?? ''}») به‌صورت قطعی قابل تفسیر نبود.`,
        resultId: row.id,
      })
    }

    if (!definition) {
      warnings.push({
        code: 'unrecognized_test',
        message: `آزمایش «${(row.testName || '').trim()}» در کاتالوگ آزمایش‌های پشتیبانی‌شده یافت نشد؛ ارزیابی فقط بر اساس داده ثبت‌شده انجام شد.`,
        resultId: row.id,
      })
    }

    return {
      result: {
        resultId: row.id,
        testKey: identity.testKey,
        canonicalName: identity.canonicalName,
        nameFa: identity.nameFa,
        displayName: (row.testName || identity.canonicalName).trim(),
        panel: identity.panel,
        category: row.category,
        performedDate,
        rawValue,
        displayValue: rawValue ?? '—',
        numericValue: null,
        canonicalValue: null,
        unit: unitFromRow,
        canonicalUnit: null,
        status: finalStatus,
        abnormal: isAbnormalStatus(finalStatus) || critical,
        critical,
        criticalKind: null,
        criticalSource,
        referenceRange: range,
        reportedRange: null,
        rangeNote: definition?.noteFa ?? null,
        flags: row.isAbnormal === true && status === 'unknown' ? ['recorded_abnormal_flag'] : [],
        notes: row.notes,
        trend: null,
        reviewStatus: row.reviewStatus,
        isCriticalFlag: row.isCritical,
        criticalAcknowledgedAt: acknowledgedAt,
      },
      trendSeriesValue: null,
      trendSeriesUnit: null,
      range,
      comparator: 'eq',
      rangeMode: 'qualitative',
    }
  }

  const reportedRange = parseReportedRange(row.referenceRangeLow, row.referenceRangeHigh, unitFromRow)
  const range = reportedRange ? toLabReferenceRange(reportedRange) : makeNoneRange()
  const status: LabResultStatus = row.isAbnormal === true ? 'abnormal' : 'unknown'
  const critical = row.isCritical
  const criticalSource = critical
    ? 'نتیجه توسط کاربر به‌عنوان بحرانی علامت‌گذاری شده است.'
    : null
  const acknowledgedAt = row.criticalAcknowledgedAt ? toIso(row.criticalAcknowledgedAt) : null

  warnings.push({
    code: 'unparseable_value',
    message: `مقدار ثبت‌شده برای «${identity.nameFa}» («${rawValue ?? ''}») قابل تجزیه و ارزیابی نبود.`,
    resultId: row.id,
  })

  if (!definition) {
    warnings.push({
      code: 'unrecognized_test',
      message: `آزمایش «${(row.testName || '').trim()}» در کاتالوگ آزمایش‌های پشتیبانی‌شده یافت نشد؛ ارزیابی فقط بر اساس داده ثبت‌شده انجام شد.`,
      resultId: row.id,
    })
  }

  return {
    result: {
      resultId: row.id,
      testKey: identity.testKey,
      canonicalName: identity.canonicalName,
      nameFa: identity.nameFa,
      displayName: (row.testName || identity.canonicalName).trim(),
      panel: identity.panel,
      category: row.category,
      performedDate,
      rawValue,
      displayValue: rawValue ?? '—',
      numericValue: null,
      canonicalValue: null,
      unit: unitFromRow,
      canonicalUnit: null,
      status,
      abnormal: isAbnormalStatus(status) || critical,
      critical,
      criticalKind: null,
      criticalSource,
      referenceRange: range,
      reportedRange: reportedRange ? toLabReferenceRange(reportedRange) : null,
      rangeNote: definition?.noteFa ?? null,
      flags: flagsForUnparseable(row),
      notes: row.notes,
      trend: null,
      reviewStatus: row.reviewStatus,
      isCriticalFlag: row.isCritical,
      criticalAcknowledgedAt: acknowledgedAt,
    },
    trendSeriesValue: null,
    trendSeriesUnit: null,
    range,
    comparator: 'eq',
    rangeMode: reportedRange ? 'reported' : 'none',
  }
}

function flagsForUnparseable(row: LabResultInput): string[] {
  const flags: string[] = []
  if (row.isAbnormal === true) flags.push('recorded_abnormal_flag')
  return flags
}

function sharedTrendUnit(a: RowEvaluation, b: RowEvaluation): boolean {
  const unitA = normalizeLabUnit(a.trendSeriesUnit)
  const unitB = normalizeLabUnit(b.trendSeriesUnit)
  return Boolean(unitA) && unitA === unitB
}

function trendPointFromEvaluation(
  evaluation: RowEvaluation,
  value: number,
  status: LabResultStatus,
): LabTrendPoint {
  const unit = evaluation.trendSeriesUnit
  return {
    resultId: evaluation.result.resultId,
    date: evaluation.result.performedDate,
    value,
    displayValue: unit ? `${formatNumeric(value)} ${unit}` : formatNumeric(value),
    status,
  }
}

function evaluateHistoricalPoint(
  evaluation: RowEvaluation,
  value: number,
  current: RowEvaluation,
): LabResultStatus {
  if (current.rangeMode === 'canonical') {
    return evaluateNumericStatus(
      value,
      'eq',
      current.range.low,
      current.range.high,
      current.range.highExclusive,
    )
  }
  if (current.rangeMode === 'reported') {
    return evaluateNumericStatus(
      value,
      'eq',
      current.range.low,
      current.range.high,
      current.range.highExclusive,
    )
  }
  return 'unknown'
}

function buildTrendSummaries(
  evaluations: RowEvaluation[],
  selectedIds: Set<string> | null,
): Map<string, LabTrendSummary> {
  const byTest = new Map<string, RowEvaluation[]>()
  for (const evaluation of evaluations) {
    if (evaluation.trendSeriesValue === null) continue
    const list = byTest.get(evaluation.result.testKey) ?? []
    list.push(evaluation)
    byTest.set(evaluation.result.testKey, list)
  }

  const summaries = new Map<string, LabTrendSummary>()
  for (const list of byTest.values()) {
    const sorted = [...list].sort((a, b) => {
      const diff = new Date(a.result.performedDate).getTime() - new Date(b.result.performedDate).getTime()
      return diff !== 0 ? diff : a.result.resultId.localeCompare(b.result.resultId)
    })

    const selected = selectedIds
      ? sorted.filter((item) => selectedIds.has(item.result.resultId))
      : sorted
    const current = selected[selected.length - 1]
    if (!current || current.trendSeriesValue === null) continue

    const compatible = sorted.filter(
      (item) => item.trendSeriesValue !== null && sharedTrendUnit(item, current),
    )
    if (compatible.length === 0) continue

    const currentIndex = compatible.findIndex((item) => item.result.resultId === current.result.resultId)
    const previous = currentIndex > 0 ? compatible[currentIndex - 1] : null
    const currentStatus = current.result.status

    const points = compatible.slice(-10).map((item) =>
      trendPointFromEvaluation(
        item,
        item.trendSeriesValue as number,
        evaluateHistoricalPoint(item, item.trendSeriesValue as number, current),
      ),
    )

    const delta =
      previous && previous.trendSeriesValue !== null
        ? (current.trendSeriesValue as number) - previous.trendSeriesValue
        : null
    const percentChange =
      previous && previous.trendSeriesValue
        ? ((current.trendSeriesValue as number) - previous.trendSeriesValue) / previous.trendSeriesValue * 100
        : null

    const previousStatus = previous
      ? evaluateHistoricalPoint(previous, previous.trendSeriesValue as number, current)
      : null
    const crossedReference = Boolean(
      previousStatus &&
        ((previousStatus === 'normal' && isAbnormalStatus(currentStatus)) ||
          (isAbnormalStatus(previousStatus) && currentStatus === 'normal')),
    )

    const direction: LabTrendSummary['direction'] =
      delta === null ? 'unknown' : Math.abs(delta) < 1e-9 ? 'stable' : delta > 0 ? 'up' : 'down'

    summaries.set(current.result.testKey, {
      direction,
      previousValue: previous?.trendSeriesValue ?? null,
      previousDate: previous?.result.performedDate ?? null,
      delta,
      percentChange: percentChange !== null && Number.isFinite(percentChange) ? percentChange : null,
      crossedReference,
      pointCount: compatible.length,
      points,
    })
  }

  return summaries
}

function selectLatestPerTest(rows: LabResultInput[]): LabResultInput[] {
  const map = new Map<string, LabResultInput>()
  for (const row of rows) {
    const identity = resolveIdentity(row)
    const existing = map.get(identity.testKey)
    if (!existing) {
      map.set(identity.testKey, row)
      continue
    }
    const a = new Date(row.performedDate).getTime()
    const b = new Date(existing.performedDate).getTime()
    if (a > b || (a === b && row.id > existing.id)) map.set(identity.testKey, row)
  }
  return [...map.values()]
}

function buildAlert(result: LabEvaluatedResult): LabCriticalAlert | null {
  if (!result.critical && !result.isCriticalFlag) return null
  const kind = result.criticalKind ?? (result.isCriticalFlag ? 'manual' : 'low')
  const detectedBy = result.criticalKind ? 'threshold' : 'manual_flag'
  const source = result.criticalSource ?? 'علامت‌گذاری دستی نتیجه به‌عنوان بحرانی'
  const valueText = result.unit ? `${result.displayValue} ${result.unit}` : result.displayValue
  const directionText =
    kind === 'high'
      ? 'در محدوده بحرانی بالا'
      : kind === 'low'
        ? 'در محدوده بحرانی پایین'
        : 'به‌عنوان نتیجه بحرانی علامت‌گذاری شده است'
  const message = `نتیجه «${result.nameFa}» (${valueText}) ${directionText}. منبع آستانه: ${source}`
  return {
    id: `${result.resultId}:${kind}`,
    resultId: result.resultId,
    testKey: result.testKey,
    testName: result.displayName,
    nameFa: result.nameFa,
    value: result.displayValue,
    unit: result.unit,
    kind,
    source,
    message,
    detectedBy,
    requiresAcknowledgment: !result.criticalAcknowledgedAt,
    acknowledgedAt: result.criticalAcknowledgedAt,
  }
}

export function evaluateLabIntelligence(
  allRows: LabResultInput[],
  selectedResultIds: string[] | null,
  context: LabIntelligenceContext,
  now: Date = new Date(),
): LabDeterministicResult {
  const warnings: LabWarning[] = []
  const selectedSet = selectedResultIds && selectedResultIds.length > 0
    ? new Set(selectedResultIds)
    : null

  const selectedRows = selectedSet
    ? allRows.filter((row) => selectedSet.has(row.id))
    : selectLatestPerTest(allRows)

  const selectedEvaluations = selectedRows.map((row) => {
    const identity = resolveIdentity(row)
    return evaluateRow(row, identity, context, warnings)
  })

  const historicalEvaluations = allRows.map((row) => {
    const identity = resolveIdentity(row)
    const selected = selectedEvaluations.find((item) => item.result.resultId === row.id)
    if (selected) return selected
    const quietWarnings: LabWarning[] = []
    return evaluateRow(row, identity, context, quietWarnings)
  })

  const trendSummaries = buildTrendSummaries(
    historicalEvaluations,
    selectedSet ?? new Set(selectedEvaluations.map((item) => item.result.resultId)),
  )

  const results = selectedEvaluations
    .map((evaluation) => {
      const trend = trendSummaries.get(evaluation.result.testKey) ?? null
      const latestForTest = trend
        ? trend.points[trend.points.length - 1]?.resultId
        : null
      return {
        ...evaluation.result,
        trend: latestForTest === evaluation.result.resultId ? trend : null,
      }
    })
    .sort((a, b) => {
      const panelDiff = LAB_PANEL_ORDER.indexOf(a.panel) - LAB_PANEL_ORDER.indexOf(b.panel)
      if (panelDiff !== 0) return panelDiff
      const dateDiff = new Date(b.performedDate).getTime() - new Date(a.performedDate).getTime()
      if (dateDiff !== 0) return dateDiff
      return a.displayName.localeCompare(b.displayName, 'fa')
    })

  const alerts = results
    .map(buildAlert)
    .filter((alert): alert is LabCriticalAlert => Boolean(alert))

  const panels: LabPanelSummary[] = LAB_PANEL_ORDER
    .map((key) => {
      const panelResults = results.filter((result) => result.panel === key)
      return {
        key,
        label: LAB_PANEL_LABELS_FA[key],
        results: panelResults,
        abnormalCount: panelResults.filter((result) => result.abnormal).length,
        criticalCount: panelResults.filter((result) => result.critical).length,
      }
    })
    .filter((panel) => panel.results.length > 0)

  const summary = {
    totalResults: results.length,
    evaluatedResults: results.filter((result) => result.status !== 'unknown').length,
    normal: results.filter((result) => result.status === 'normal').length,
    low: results.filter((result) => result.status === 'low').length,
    high: results.filter((result) => result.status === 'high').length,
    abnormal: results.filter((result) => result.status === 'abnormal').length,
    unknown: results.filter((result) => result.status === 'unknown').length,
    critical: results.filter((result) => result.critical).length,
    trendsAvailable: results.filter((result) => result.trend && result.trend.pointCount > 1).length,
  }

  return {
    context,
    panels,
    results,
    alerts,
    warnings: warnings.slice(0, 60),
    summary,
    generatedAt: now.toISOString(),
  }
}
