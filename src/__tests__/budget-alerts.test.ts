import { describe, expect, it } from 'vitest'
import { resolveBudgetAlert } from '../modules/cashbook/budget-alerts'

/**
 * Pure unit tests — no server or database required.
 *
 * Amounts are in rial. A 10,000,000 rial budget (1,000,000 toman) crosses 80%
 * at 8,000,000 and 100% at 10,000,000.
 */
const BUDGET = 10_000_000n

describe('resolveBudgetAlert', () => {
  it('returns null while spending stays below the first threshold', () => {
    expect(resolveBudgetAlert(0n, 7_999_999n, BUDGET)).toBeNull()
  })

  it('fires the 80% alert on the entry that reaches it', () => {
    const alert = resolveBudgetAlert(7_500_000n, 8_000_000n, BUDGET)

    expect(alert).not.toBeNull()
    expect(alert!.threshold).toBe(80)
    expect(alert!.percent).toBe(80)
    expect(alert!.remainingRial).toBe(2_000_000n)
    expect(alert!.overspentRial).toBe(0n)
  })

  it('fires the 100% alert when the budget is exactly consumed', () => {
    const alert = resolveBudgetAlert(9_000_000n, 10_000_000n, BUDGET)

    expect(alert!.threshold).toBe(100)
    expect(alert!.percent).toBe(100)
    expect(alert!.remainingRial).toBe(0n)
    expect(alert!.overspentRial).toBe(0n)
  })

  it('reports overspend without a negative remaining balance', () => {
    const alert = resolveBudgetAlert(9_500_000n, 12_000_000n, BUDGET)

    expect(alert!.threshold).toBe(100)
    expect(alert!.percent).toBe(120)
    expect(alert!.remainingRial).toBe(0n)
    expect(alert!.overspentRial).toBe(2_000_000n)
  })

  it('collapses a single large jump into the highest crossed threshold', () => {
    const alert = resolveBudgetAlert(1_000_000n, 11_000_000n, BUDGET)

    expect(alert!.threshold).toBe(100)
  })

  it('does not re-fire when spending is already past a threshold', () => {
    expect(resolveBudgetAlert(8_500_000n, 9_000_000n, BUDGET)).toBeNull()
    expect(resolveBudgetAlert(10_500_000n, 11_000_000n, BUDGET)).toBeNull()
  })

  it('does not fire for reductions, refunds or voids', () => {
    expect(resolveBudgetAlert(9_000_000n, 5_000_000n, BUDGET)).toBeNull()
    expect(resolveBudgetAlert(9_000_000n, 9_000_000n, BUDGET)).toBeNull()
  })

  it('ignores categories without a usable budget', () => {
    expect(resolveBudgetAlert(0n, 1_000_000n, 0n)).toBeNull()
    expect(resolveBudgetAlert(0n, 1_000_000n, -1n)).toBeNull()
  })

  it('handles fractional percentages with integer division', () => {
    const alert = resolveBudgetAlert(0n, 8_333_333n, BUDGET)

    expect(alert!.threshold).toBe(80)
    expect(alert!.percent).toBe(83)
  })
})
