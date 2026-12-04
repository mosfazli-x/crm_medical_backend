import { describe, expect, it } from 'vitest'
import { shouldEscalateCriticalResult } from '../modules/lab-results/critical-results'

const normal = { isCritical: false, criticalAcknowledgedAt: null }
const critical = { isCritical: true, criticalAcknowledgedAt: null }
const acknowledged = { isCritical: true, criticalAcknowledgedAt: '2026-12-01T10:00:00.000Z' }

describe('shouldEscalateCriticalResult', () => {
  it('escalates a newly created critical result', () => {
    expect(shouldEscalateCriticalResult(null, critical)).toBe(true)
  })

  it('does not escalate a normal result', () => {
    expect(shouldEscalateCriticalResult(null, normal)).toBe(false)
  })

  it('does not escalate an already acknowledged critical result', () => {
    expect(shouldEscalateCriticalResult(null, acknowledged)).toBe(false)
    expect(shouldEscalateCriticalResult(critical, acknowledged)).toBe(false)
  })

  it('escalates when a normal result is edited into a critical one', () => {
    expect(shouldEscalateCriticalResult(normal, critical)).toBe(true)
  })

  it('does not re-escalate an already critical result on save', () => {
    expect(shouldEscalateCriticalResult(critical, critical)).toBe(false)
  })

  it('does not escalate when a critical result is downgraded', () => {
    expect(shouldEscalateCriticalResult(critical, normal)).toBe(false)
  })
})
