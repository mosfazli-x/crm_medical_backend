import { describe, it, expect } from 'vitest'
import { normalizeDrugName, drugNamesMatch } from '../modules/prescriptions/prescription-safety.service'
import { calculateBmi } from '../modules/vitals/vitals.service'

describe('normalizeDrugName', () => {
  it('strips dose numbers and units', () => {
    expect(normalizeDrugName('Metformin 500 mg tablet')).toBe('metformin')
    expect(normalizeDrugName('وارفارین ۵ میلی‌گرم')).toBe('وارفارین')
  })

  it('removes parenthesised brand names', () => {
    expect(normalizeDrugName('Metformin (Glucophage) 500mg')).toBe('metformin')
  })

  it('handles empty input safely', () => {
    expect(normalizeDrugName('')).toBe('')
  })

  it('collapses punctuation and spacing', () => {
    expect(normalizeDrugName('  Co-Amoxiclav  625mg  ')).toBe('co amoxiclav')
  })
})

describe('drugNamesMatch', () => {
  it('matches identical names', () => {
    expect(drugNamesMatch('warfarin', 'warfarin')).toBe(true)
  })

  it('matches when one name is a component of the other', () => {
    expect(drugNamesMatch('warfarin', 'warfarin sodium')).toBe(true)
  })

  it('matches on a shared long token', () => {
    expect(drugNamesMatch('metformin hcl', 'metformin')).toBe(true)
  })

  it('does not match unrelated drugs', () => {
    expect(drugNamesMatch('metformin', 'metronidazole')).toBe(false)
  })

  it('does not match on very short fragments', () => {
    expect(drugNamesMatch('asa', 'metformin')).toBe(false)
  })

  it('handles empty values', () => {
    expect(drugNamesMatch('', 'warfarin')).toBe(false)
  })
})

describe('calculateBmi', () => {
  it('computes BMI from weight and height', () => {
    expect(calculateBmi(70, 175)).toBe(22.86)
  })

  it('returns null when either value is missing', () => {
    expect(calculateBmi(70, null)).toBeNull()
    expect(calculateBmi(null, 175)).toBeNull()
    expect(calculateBmi(70, undefined)).toBeNull()
  })

  it('rejects non-positive values', () => {
    expect(calculateBmi(0, 175)).toBeNull()
    expect(calculateBmi(70, 0)).toBeNull()
    expect(calculateBmi(-5, 175)).toBeNull()
  })
})
