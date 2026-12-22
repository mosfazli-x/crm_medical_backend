import { describe, expect, it } from 'vitest'
import {
  findLabTestDefinition,
  convertToCanonicalUnit,
  normalizeLabUnit,
} from '../modules/lab-intelligence/lab-intelligence.catalogue'
import { evaluateLabIntelligence, type LabResultInput } from '../modules/lab-intelligence/lab-intelligence.deterministic'
import {
  evaluateNumericStatus,
  parseLabValue,
} from '../modules/lab-intelligence/lab-intelligence.parser'
import type { LabIntelligenceContext } from '../modules/lab-intelligence/lab-intelligence.types'

const baseContext: LabIntelligenceContext = {
  pregnancyStatus: 'not_pregnant',
  pregnancyStatusSource: 'explicit',
  gestationalAgeWeeks: null,
  gestationalAgeDays: null,
  trimester: null,
  referenceDate: '2026-12-01',
  recentDiagnoses: [],
}

function makeRow(overrides: Partial<LabResultInput> = {}): LabResultInput {
  return {
    id: overrides.id ?? '00000000-0000-4000-8000-000000000001',
    patientId: 'patient-1',
    category: 'hematology',
    testName: 'Hemoglobin',
    testCode: 'Hb',
    value: '13',
    unit: 'g/dL',
    referenceRangeLow: null,
    referenceRangeHigh: null,
    isAbnormal: false,
    isCritical: false,
    criticalAcknowledgedAt: null,
    performedDate: '2026-11-01T09:00:00.000Z',
    notes: null,
    reviewStatus: 'pending',
    ...overrides,
  }
}

describe('lab intelligence parser and units', () => {
  it('parses Persian digits, decimal comma and comparators', () => {
    expect(parseLabValue('۱۲٫۵')).toEqual({
      kind: 'numeric',
      value: 12.5,
      comparator: 'eq',
      unitHint: null,
    })
    expect(parseLabValue('< 0.1')).toEqual({
      kind: 'numeric',
      value: 0.1,
      comparator: 'lt',
      unitHint: null,
    })
    expect(parseLabValue('>=5.5')).toMatchObject({ kind: 'numeric', value: 5.5, comparator: 'ge' })
  })

  it('converts supported units to canonical units and rejects unknown units', () => {
    const hemoglobin = findLabTestDefinition('Hb')
    expect(hemoglobin?.key).toBe('hemoglobin')
    expect(convertToCanonicalUnit(hemoglobin!, 130, 'g/L')).toEqual({ value: 13, unit: 'g/dL' })
    expect(convertToCanonicalUnit(hemoglobin!, 13, 'mmol/L')).toBeNull()
    expect(normalizeLabUnit('×10⁹/L')).toBe(normalizeLabUnit('x10^9/L'))
  })

  it('keeps comparator evaluation conservative', () => {
    expect(evaluateNumericStatus(0.1, 'lt', 1, null)).toBe('low')
    expect(evaluateNumericStatus(100, 'gt', null, 50)).toBe('high')
    expect(evaluateNumericStatus(100, 'le', null, 100)).toBe('unknown')
    expect(evaluateNumericStatus(100, 'ge', null, 100)).toBe('unknown')
    expect(evaluateNumericStatus(100, 'ge', null, 50)).toBe('high')
  })
})

describe('lab intelligence deterministic evaluation', () => {
  it('applies pregnancy-specific ranges only when pregnancy and trimester are known', () => {
    const row = makeRow({ value: '10.8' })
    const pregnantT2: LabIntelligenceContext = {
      ...baseContext,
      pregnancyStatus: 'pregnant',
      pregnancyStatusSource: 'record',
      gestationalAgeWeeks: 22,
      gestationalAgeDays: 0,
      trimester: 2,
    }

    const pregnant = evaluateLabIntelligence([row], null, pregnantT2)
    const result = pregnant.results[0]
    expect(result.status).toBe('normal')
    expect(result.referenceRange.sourceType).toBe('catalogue_pregnancy')
    expect(result.referenceRange.low).toBe(10.5)
    expect(result.referenceRange.high).toBeNull()

    const nonPregnant = evaluateLabIntelligence([row], null, baseContext)
    expect(nonPregnant.results[0].status).toBe('low')
    expect(nonPregnant.results[0].referenceRange.sourceType).toBe('catalogue_general')
    expect(nonPregnant.results[0].referenceRange.low).toBe(12)
  })

  it('prefers the lab-reported range over the general catalogue range', () => {
    const row = makeRow({
      category: 'biochemistry',
      testName: 'Fasting glucose',
      testCode: 'FBS',
      value: '100',
      unit: 'mg/dL',
      referenceRangeLow: '60',
      referenceRangeHigh: '110',
    })
    const evaluation = evaluateLabIntelligence([row], null, baseContext)
    const result = evaluation.results[0]
    expect(result.referenceRange.sourceType).toBe('reported')
    expect(result.status).toBe('normal')
    expect(result.reportedRange?.label).toContain('60')
  })

  it('marks missing ranges and unknown tests as unknown rather than normal', () => {
    const row = makeRow({
      category: 'biochemistry',
      testName: 'Novel biomarker XYZ',
      testCode: 'XYZ',
      value: '42',
      unit: 'ng/mL',
      referenceRangeLow: null,
      referenceRangeHigh: null,
      isAbnormal: false,
    })
    const evaluation = evaluateLabIntelligence([row], null, baseContext)
    const result = evaluation.results[0]
    expect(result.status).toBe('unknown')
    expect(result.abnormal).toBe(false)
    expect(result.referenceRange.sourceType).toBe('none')
    expect(evaluation.summary.unknown).toBe(1)
    expect(evaluation.summary.normal).toBe(0)
    expect(evaluation.warnings.some((warning) => warning.code === 'unrecognized_test')).toBe(true)
  })

  it('uses recorded abnormal flags only when evaluation is otherwise unknown', () => {
    const row = makeRow({
      category: 'biochemistry',
      testName: 'Novel biomarker XYZ',
      testCode: 'XYZ',
      value: '42',
      unit: 'ng/mL',
      isAbnormal: true,
    })
    const evaluation = evaluateLabIntelligence([row], null, baseContext)
    expect(evaluation.results[0].status).toBe('abnormal')
    expect(evaluation.results[0].flags).toContain('recorded_abnormal_flag')
  })

  it('evaluates qualitative urinalysis and culture values', () => {
    const rows = [
      makeRow({
        id: 'urine-protein',
        category: 'urinalysis',
        testName: 'Urine protein',
        testCode: 'UP',
        value: '1+',
        unit: null,
        isAbnormal: null,
      }),
      makeRow({
        id: 'urine-nitrite',
        category: 'urinalysis',
        testName: 'Urine nitrite',
        testCode: 'NIT',
        value: 'negative',
        unit: null,
      }),
      makeRow({
        id: 'urine-culture',
        category: 'microbiology',
        testName: 'Urine culture',
        testCode: 'UC',
        value: 'E. coli',
        unit: null,
      }),
      makeRow({
        id: 'urine-culture-negative',
        category: 'microbiology',
        testName: 'Urine culture',
        testCode: 'UC',
        value: 'no growth',
        unit: null,
        performedDate: '2026-10-01T09:00:00.000Z',
      }),
    ]
    const evaluation = evaluateLabIntelligence(rows, null, baseContext)
    const byId = new Map(evaluation.results.map((result) => [result.resultId, result]))
    expect(byId.get('urine-protein')?.status).toBe('abnormal')
    expect(byId.get('urine-nitrite')?.status).toBe('normal')
    expect(byId.get('urine-culture')?.status).toBe('abnormal')
    expect(byId.get('urine-culture')?.nameFa).toBe('کشت ادرار')
  })

  it('detects critical thresholds and preserves manual critical flags and acknowledgment', () => {
    const acknowledgedDate = new Date('2026-11-02T10:00:00.000Z')
    const rows = [
      makeRow({
        id: 'low-hb',
        value: '6.8',
        isCritical: false,
        criticalAcknowledgedAt: acknowledgedDate,
      }),
      makeRow({
        id: 'manual-critical',
        category: 'biochemistry',
        testName: 'Unlisted marker',
        testCode: 'UNK',
        value: '100',
        unit: 'U/L',
        isCritical: true,
        performedDate: '2026-11-03T09:00:00.000Z',
      }),
    ]
    const evaluation = evaluateLabIntelligence(rows, null, baseContext)
    const lowHb = evaluation.results.find((result) => result.resultId === 'low-hb')
    expect(lowHb?.critical).toBe(true)
    expect(lowHb?.criticalKind).toBe('low')
    expect(lowHb?.status).toBe('low')

    const thresholdAlert = evaluation.alerts.find((alert) => alert.resultId === 'low-hb')
    expect(thresholdAlert).toMatchObject({
      kind: 'low',
      detectedBy: 'threshold',
      requiresAcknowledgment: false,
    })
    expect(thresholdAlert?.acknowledgedAt).toBe(acknowledgedDate.toISOString())

    const manualAlert = evaluation.alerts.find((alert) => alert.resultId === 'manual-critical')
    expect(manualAlert).toMatchObject({
      kind: 'manual',
      detectedBy: 'manual_flag',
      requiresAcknowledgment: true,
    })
  })

  it('builds longitudinal trends with unit conversion and reference crossing', () => {
    const previous = makeRow({
      id: 'hb-previous',
      value: '130',
      unit: 'g/L',
      performedDate: '2026-09-01T09:00:00.000Z',
    })
    const current = makeRow({
      id: 'hb-current',
      value: '10.0',
      unit: 'g/dL',
      performedDate: '2026-11-01T09:00:00.000Z',
    })
    const evaluation = evaluateLabIntelligence([previous, current], ['hb-current'], baseContext)
    const result = evaluation.results.find((item) => item.resultId === 'hb-current')
    expect(result?.canonicalValue).toBe(10)
    expect(result?.status).toBe('low')
    expect(result?.trend).toMatchObject({
      direction: 'down',
      previousValue: 13,
      crossedReference: true,
      pointCount: 2,
    })
    expect(result?.trend?.delta).toBeCloseTo(-3, 5)
    expect(result?.trend?.points).toHaveLength(2)
    expect(evaluation.summary.trendsAvailable).toBe(1)
  })

  it('groups results into ordered panels and counts critical/abnormal results', () => {
    const rows = [
      makeRow({ id: 'hb', value: '13' }),
      makeRow({
        id: 'glucose',
        category: 'biochemistry',
        testName: 'Fasting glucose',
        testCode: 'FBS',
        value: '120',
        unit: 'mg/dL',
      }),
      makeRow({
        id: 'protein',
        category: 'urinalysis',
        testName: 'Urine protein',
        testCode: null,
        value: 'trace',
        unit: null,
        performedDate: '2026-11-02T09:00:00.000Z',
      }),
    ]
    const evaluation = evaluateLabIntelligence(rows, null, baseContext)
    expect(evaluation.panels.map((panel) => panel.key)).toEqual(['cbc', 'glycemic', 'urinalysis'])
    expect(evaluation.panels[1].abnormalCount).toBe(1)
    expect(evaluation.summary.totalResults).toBe(3)
    expect(evaluation.summary.evaluatedResults).toBe(3)
    expect(evaluation.summary.high).toBe(1)
    expect(evaluation.summary.abnormal).toBe(1)
  })
})
