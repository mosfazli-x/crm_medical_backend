import { describe, it, expect } from 'vitest'
import { DRUG_ALIASES, DRUG_INTERACTIONS } from '../modules/prescriptions/prescription-safety.seed'
import { ICD10_SEED } from '../modules/diagnoses/icd-seed'
import {
  normalizeDrugName,
  drugNamesMatch,
  canonicalizeDrugName,
} from '../modules/prescriptions/prescription-safety.service'

const aliases = DRUG_ALIASES.map((entry) => ({
  alias: normalizeDrugName(entry.alias),
  genericName: normalizeDrugName(entry.generic),
}))

describe('drug safety reference data', () => {
  it('has no duplicate interaction pairs (either direction)', () => {
    const seen = new Set<string>()
    for (const entry of DRUG_INTERACTIONS) {
      const a = normalizeDrugName(entry.drugA)
      const b = normalizeDrugName(entry.drugB)
      const key = [a, b].sort().join('|')
      expect(seen.has(key), `duplicate pair: ${key}`).toBe(false)
      seen.add(key)
    }
  })

  it('stores every interaction with non-empty normalised drug names', () => {
    for (const entry of DRUG_INTERACTIONS) {
      expect(normalizeDrugName(entry.drugA).length).toBeGreaterThan(1)
      expect(normalizeDrugName(entry.drugB).length).toBeGreaterThan(1)
      expect(entry.description.trim().length).toBeGreaterThan(0)
    }
  })

  it('only uses supported severities', () => {
    const allowed = new Set(['minor', 'moderate', 'major', 'contraindicated'])
    for (const entry of DRUG_INTERACTIONS) {
      expect(allowed.has(entry.severity), `bad severity: ${entry.severity}`).toBe(true)
    }
  })

  it('has a Persian alias for every drug that appears in an interaction', () => {
    const aliased = new Set(aliases.map((entry) => entry.genericName))
    for (const entry of DRUG_INTERACTIONS) {
      for (const drug of [entry.drugA, entry.drugB]) {
        const generic = normalizeDrugName(drug)
        expect(aliased.has(generic), `no alias for interaction drug: ${generic}`).toBe(true)
      }
    }
  })

  it('resolves Persian prescriptions to the interaction generic', () => {
    const resolved = canonicalizeDrugName(normalizeDrugName('وارفارین ۵ میلی‌گرم'), aliases)
    expect(resolved).toBe('warfarin')
    expect(drugNamesMatch(resolved, normalizeDrugName('warfarin'))).toBe(true)

    const methotrexate = canonicalizeDrugName(normalizeDrugName('متوترکسات ۲.۵mg'), aliases)
    expect(methotrexate).toBe('methotrexate')
  })

  it('leaves unknown drugs untouched so matching still works in English', () => {
    const unknown = canonicalizeDrugName(normalizeDrugName('SomeNewDrug 10mg'), aliases)
    expect(unknown).toBe('somenewdrug')
  })

  it('has no duplicate alias keys', () => {
    const seen = new Set<string>()
    for (const entry of DRUG_ALIASES) {
      const key = normalizeDrugName(entry.alias)
      expect(key.length).toBeGreaterThan(1)
      expect(seen.has(key), `duplicate alias: ${key}`).toBe(false)
      seen.add(key)
    }
  })
})

describe('ICD-10 seed catalogue', () => {
  it('has no duplicate codes', () => {
    const codes = new Set<string>()
    for (const entry of ICD10_SEED) {
      expect(codes.has(entry.code), `duplicate ICD code: ${entry.code}`).toBe(false)
      codes.add(entry.code)
    }
  })

  it('uses codes that fit the column width and look like ICD-10', () => {
    for (const entry of ICD10_SEED) {
      expect(entry.code.length).toBeLessThanOrEqual(10)
      expect(entry.code).toMatch(/^[A-Z]\d{2}(\.[0-9A-Z]{1,4})?$/)
    }
  })

  it('provides both English and Persian titles', () => {
    for (const entry of ICD10_SEED) {
      expect(entry.title.trim().length).toBeGreaterThan(3)
      expect(entry.titleFa.trim().length).toBeGreaterThan(2)
      expect(entry.category.length).toBeGreaterThan(0)
    }
  })
})
