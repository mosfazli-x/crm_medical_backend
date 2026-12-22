import { describe, expect, it } from 'vitest'
import { evaluateLabIntelligence, type LabResultInput } from '../modules/lab-intelligence/lab-intelligence.deterministic'
import {
  buildDeterministicFallbackInterpretation,
  buildReportWithFallback,
  normalizeAiInterpretation,
} from '../modules/lab-intelligence/lab-intelligence.merge'
import type { LabIntelligenceContext } from '../modules/lab-intelligence/lab-intelligence.types'

const context: LabIntelligenceContext = {
  pregnancyStatus: 'pregnant',
  pregnancyStatusSource: 'record',
  gestationalAgeWeeks: 24,
  gestationalAgeDays: 0,
  trimester: 2,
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
    value: '10.8',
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

describe('lab intelligence merge and fallback', () => {
  it('builds a deterministic Persian fallback without AI', () => {
    const deterministic = evaluateLabIntelligence(
      [
        makeRow({ id: 'hb', value: '6.8' }),
        makeRow({
          id: 'protein',
          category: 'urinalysis',
          testName: 'Urine protein',
          testCode: null,
          value: '1+',
          unit: null,
          performedDate: '2026-11-02T09:00:00.000Z',
        }),
      ],
      null,
      context,
    )
    const fallback = buildDeterministicFallbackInterpretation(deterministic)
    expect(fallback.clinicalSummary).toContain('بارداری')
    expect(fallback.clinicalSummary).toContain('هشدار بحرانی')
    expect(fallback.clinicalSummary).toContain('هموگلوبین')
    expect(fallback.patientExplanation).toContain('پزشک')
    expect(fallback.panelInterpretations.map((panel) => panel.panelKey)).toEqual(['cbc', 'urinalysis'])
    expect(fallback.limitations.length).toBeGreaterThan(0)
    expect(buildReportWithFallback(null, deterministic).clinicalSummary).toBe(fallback.clinicalSummary)
  })

  it('normalizes valid AI output and fills missing panel interpretations from fallback', () => {
    const deterministic = evaluateLabIntelligence(
      [
        makeRow({ id: 'hb', value: '13' }),
        makeRow({
          id: 'tsh',
          category: 'hormone',
          testName: 'TSH',
          testCode: 'TSH',
          value: '4.5',
          unit: 'mIU/L',
          performedDate: '2026-11-02T09:00:00.000Z',
        }),
      ],
      null,
      context,
    )
    const interpretation = normalizeAiInterpretation(
      {
        clinicalSummary: '  خلاصه بالینی معتبر  ',
        panelInterpretations: [
          {
            panelKey: 'cbc',
            interpretation: 'تفسیر CBC',
            keyFindings: ['یافته ۱'],
            followUpConsiderations: ['پیگیری ۱'],
          },
          {
            panelKey: 'not_a_panel',
            interpretation: 'نامعتبر',
          },
        ],
        crossPanelConsiderations: ['نکته بین‌پنلی'],
        patientExplanation: 'توضیح بیمار',
        limitations: [],
        warnings: ['هشدار مدل'],
      },
      deterministic,
    )
    expect(interpretation.clinicalSummary).toBe('خلاصه بالینی معتبر')
    expect(interpretation.panelInterpretations.map((panel) => panel.panelKey)).toEqual(['cbc', 'thyroid'])
    expect(interpretation.panelInterpretations[0].interpretation).toBe('تفسیر CBC')
    expect(interpretation.limitations.some((item) => item.includes('پزشک'))).toBe(true)
    expect(interpretation.warnings).toContain('هشدار مدل')
  })

  it('rejects AI output missing required summary fields so the service can fall back', () => {
    const deterministic = evaluateLabIntelligence([makeRow()], null, context)
    expect(() =>
      normalizeAiInterpretation({ clinicalSummary: '', patientExplanation: 'x', panelInterpretations: [] }, deterministic),
    ).toThrow()
    expect(() =>
      normalizeAiInterpretation({ clinicalSummary: 'x', patientExplanation: '', panelInterpretations: [] }, deterministic),
    ).toThrow()
  })
})
