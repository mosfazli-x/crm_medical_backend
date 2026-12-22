import { normalizeLabText, type LabTestDefinition } from './lab-intelligence.catalogue'
import type { LabReferenceRange, LabResultStatus } from './lab-intelligence.types'

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

export type ParsedLabValue =
  | {
      kind: 'numeric'
      value: number
      comparator: 'eq' | 'lt' | 'le' | 'gt' | 'ge'
      unitHint: string | null
    }
  | { kind: 'qualitative'; value: string }
  | { kind: 'unknown' }

export interface ParsedReportedRange {
  low: number | null
  high: number | null
  highExclusive: boolean
  unit: string | null
  label: string
  source: string
  sourceType: 'reported'
}

export function normalizeLabDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (char) => String(PERSIAN_DIGITS.indexOf(char)))
    .replace(/[٠-٩]/g, (char) => String(ARABIC_DIGITS.indexOf(char)))
    .replace(/٫/g, '.')
    .replace(/٬/g, '')
    .trim()
}

function normalizeNumericSeparators(input: string): string {
  if (input.includes('.') || !input.includes(',')) return input.replace(/,/g, '')
  const parts = input.split(',')
  if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
    return `${parts[0]}.${parts[1]}`
  }
  return input.replace(/,/g, '')
}

const NUMERIC_VALUE_RE =
  /^(<=|>=|<|>|≤|≥)?\s*([+-]?\d+(?:[.,]\d+)?)\s*([a-zA-Zµμ%×^/0-9⁰-⁹.]+(?:\s*[a-zA-Zµμ%×^/0-9⁰-⁹.]+)?)?$/

export function parseLabValue(raw: string | number | null | undefined): ParsedLabValue {
  if (raw === null || raw === undefined) return { kind: 'unknown' }
  const original = String(raw).trim()
  if (!original) return { kind: 'unknown' }

  const normalized = normalizeNumericSeparators(normalizeLabDigits(original))
  const numericMatch = NUMERIC_VALUE_RE.exec(normalized)
  if (numericMatch) {
    const comparatorRaw = numericMatch[1] ?? ''
    const value = Number(numericMatch[2].replace(',', '.'))
    if (Number.isFinite(value)) {
      const comparator: 'eq' | 'lt' | 'le' | 'gt' | 'ge' =
        comparatorRaw === '<' || comparatorRaw === '≤'
          ? 'lt'
          : comparatorRaw === '<='
            ? 'le'
            : comparatorRaw === '>' || comparatorRaw === '≥'
              ? 'gt'
              : comparatorRaw === '>='
                ? 'ge'
                : 'eq'
      const unitHint = numericMatch[3] ? numericMatch[3].replace(/\s+/g, '') : null
      return { kind: 'numeric', value, comparator, unitHint }
    }
  }

  const qualitative = normalizeQualitativeText(original)
  if (qualitative) return { kind: 'qualitative', value: qualitative }
  return { kind: 'unknown' }
}

export function normalizeQualitativeText(value: string): string {
  return normalizeLabText(normalizeLabDigits(value))
}

function parseBound(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  const normalized = normalizeNumericSeparators(normalizeLabDigits(String(value)))
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

export function formatNumeric(value: number): string {
  if (!Number.isFinite(value)) return ''
  const rounded = Math.round(value * 1000) / 1000
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/0+$/, '').replace(/\.$/, '')
}

export function formatRangeLabel(low: number | null, high: number | null, unit: string | null, highExclusive = false): string {
  const suffix = unit ? ` ${unit}` : ''
  if (low !== null && high !== null) {
    return `${formatNumeric(low)}${highExclusive ? ' ≤ ' : ' - '}${formatNumeric(high)}${suffix}`
  }
  if (low !== null) return `≥ ${formatNumeric(low)}${suffix}`
  if (high !== null) return `${highExclusive ? '< ' : '≤ '}${formatNumeric(high)}${suffix}`
  return 'نامشخص'
}

export function parseReportedRange(
  low: string | number | null | undefined,
  high: string | number | null | undefined,
  unit: string | null | undefined,
): ParsedReportedRange | null {
  const parsedLow = parseBound(low)
  const parsedHigh = parseBound(high)
  if (parsedLow === null && parsedHigh === null) return null

  const normalizedUnit = unit ? String(unit).trim() : null
  return {
    low: parsedLow,
    high: parsedHigh,
    highExclusive: false,
    unit: normalizedUnit,
    label: formatRangeLabel(parsedLow, parsedHigh, normalizedUnit),
    source: 'محدوده گزارش‌شده در برگه آزمایش',
    sourceType: 'reported',
  }
}

export function evaluateNumericStatus(
  value: number,
  comparator: 'eq' | 'lt' | 'le' | 'gt' | 'ge',
  low: number | null,
  high: number | null,
  highExclusive = false,
): LabResultStatus {
  if (low === null && high === null) return 'unknown'

  const evaluateExact = (): LabResultStatus => {
    if (low !== null && value < low) return 'low'
    if (high !== null && (highExclusive ? value >= high : value > high)) return 'high'
    return 'normal'
  }

  if (comparator === 'eq') return evaluateExact()

  if (comparator === 'lt') {
    if (low !== null && value <= low) return 'low'
    return 'unknown'
  }

  if (comparator === 'le') {
    if (low !== null && value < low) return 'low'
    return 'unknown'
  }

  if (comparator === 'gt') {
    if (high !== null && value >= high) return 'high'
    return 'unknown'
  }

  if (high !== null && (value > high || (value === high && highExclusive))) return 'high'
  return 'unknown'
}

export function evaluateQualitativeStatus(
  value: string,
  definition: Pick<LabTestDefinition, 'normalValues' | 'abnormalValues'> | null,
): LabResultStatus {
  const normalized = normalizeQualitativeText(value)
  if (!normalized) return 'unknown'

  const normal = new Set((definition?.normalValues ?? []).map(normalizeQualitativeText))
  const abnormal = new Set((definition?.abnormalValues ?? []).map(normalizeQualitativeText))

  if (normal.has(normalized)) return 'normal'
  if (abnormal.has(normalized)) return 'abnormal'

  if (/(^|\s)(trace|positive|pos|detected|present|growth)(\s|$)/.test(normalized)) return 'abnormal'
  if (/(^|\s)[1-4]?\+(\s|$)/.test(normalized)) return 'abnormal'
  if (/(^|\s)(negative|neg|nil|absent|normal|sterile)(\s|$)/.test(normalized)) return 'normal'

  return 'unknown'
}

export function isAbnormalStatus(status: LabResultStatus): boolean {
  return status === 'low' || status === 'high' || status === 'abnormal'
}

export function toLabReferenceRange(
  range: {
    low: number | null
    high: number | null
    highExclusive?: boolean
    unit: string | null
    source: string
    sourceType: LabReferenceRange['sourceType']
    label?: string | null
  },
): LabReferenceRange {
  return {
    low: range.low,
    high: range.high,
    highExclusive: Boolean(range.highExclusive),
    unit: range.unit,
    label:
      range.label ??
      formatRangeLabel(range.low, range.high, range.unit, Boolean(range.highExclusive)),
    source: range.source,
    sourceType: range.sourceType,
  }
}
