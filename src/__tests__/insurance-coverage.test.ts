import { describe, it, expect } from 'vitest'
import { calculateCoverageSplit } from '../modules/insurance/insurance.service'

const plan = (overrides: Partial<Record<string, string | null>> = {}) => ({
  coverageRate: '70',
  copaymentRate: '0',
  deductibleAmount: '0',
  maxCoverageAmount: null,
  ...overrides,
})

describe('calculateCoverageSplit', () => {
  it('puts the whole amount on the patient when there is no plan', () => {
    const split = calculateCoverageSplit(null, 1_000_000)

    expect(split.insuranceShare).toBe(0)
    expect(split.patientShare).toBe(1_000_000)
  })

  it('splits by the coverage rate', () => {
    const split = calculateCoverageSplit(plan(), 1_000_000)

    expect(split.insuranceShare).toBe(700_000)
    expect(split.patientShare).toBe(300_000)
  })

  it('takes the fixed patient copayment off before applying coverage', () => {
    const split = calculateCoverageSplit(plan({ copaymentRate: '20' }), 1_000_000)

    // 20% copay = 200k patient, then 70% of the remaining 800k = 560k insurer.
    expect(split.insuranceShare).toBe(560_000)
    expect(split.patientShare).toBe(440_000)
  })

  it('moves the deductible from the insurer to the patient', () => {
    const split = calculateCoverageSplit(plan({ deductibleAmount: '100000' }), 1_000_000)

    expect(split.deductibleApplied).toBe(100_000)
    expect(split.insuranceShare).toBe(600_000)
    expect(split.patientShare).toBe(400_000)
  })

  it('never applies a deductible larger than the insurer share', () => {
    const split = calculateCoverageSplit(plan({ deductibleAmount: '900000' }), 1_000_000)

    expect(split.deductibleApplied).toBe(700_000)
    expect(split.insuranceShare).toBe(0)
    expect(split.patientShare).toBe(1_000_000)
  })

  it('caps the insurer share at the plan maximum', () => {
    const split = calculateCoverageSplit(plan({ maxCoverageAmount: '250000' }), 1_000_000)

    expect(split.insuranceShare).toBe(250_000)
    expect(split.patientShare).toBe(750_000)
  })

  it('always returns shares that add up to the amount', () => {
    for (const amount of [1, 999, 123_457, 1_000_000, 4_444_444.44]) {
      const split = calculateCoverageSplit(plan({ copaymentRate: '15', deductibleAmount: '50' }), amount)
      expect(Math.round((split.insuranceShare + split.patientShare) * 100) / 100).toBe(
        Math.round(amount * 100) / 100,
      )
    }
  })

  it('treats out-of-range percentages as clamped rather than throwing', () => {
    const split = calculateCoverageSplit(plan({ coverageRate: '150' }), 500_000)

    expect(split.insuranceShare).toBe(500_000)
    expect(split.patientShare).toBe(0)
  })
})
