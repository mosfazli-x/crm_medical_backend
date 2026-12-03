/**
 * Budget threshold detection for the cashbook.
 *
 * Alerts are *crossing-based* rather than state-based: an alert fires on the
 * entry that moves a category from below a threshold to at or above it. That
 * keeps the feature stateless — there is no per-month "already notified" table
 * to keep in sync, and no scheduler needed. It is also naturally idempotent:
 * once the entry exists, the "before" amount already includes it, so replaying
 * or re-saving it cannot fire the same alert twice.
 */

export const BUDGET_ALERT_THRESHOLDS = [80, 100] as const

export type BudgetAlertThreshold = (typeof BUDGET_ALERT_THRESHOLDS)[number]

export interface BudgetAlert {
  /** Highest threshold crossed by this entry. */
  threshold: BudgetAlertThreshold
  /** Spend as a percentage of the budget, rounded down (may exceed 100). */
  percent: number
  /** Total spend for the month after this entry. */
  spentRial: bigint
  /** Budget left after this entry; zero when overspent. */
  remainingRial: bigint
  /** Amount spent beyond the budget; zero when within budget. */
  overspentRial: bigint
}

/**
 * Returns the highest budget threshold crossed between `beforeRial` and
 * `afterRial`, or `null` when no threshold was crossed or the budget is unusable.
 *
 * Amounts are in rial, matching `cashbook_entries.amount_rial`.
 */
export function resolveBudgetAlert(
  beforeRial: bigint,
  afterRial: bigint,
  budgetRial: bigint,
): BudgetAlert | null {
  if (budgetRial <= 0n) return null
  if (afterRial <= beforeRial) return null

  let crossed: BudgetAlertThreshold | null = null
  for (const threshold of BUDGET_ALERT_THRESHOLDS) {
    // Compare against the integer limit so no rounding can hide a crossing.
    const limit = (budgetRial * BigInt(threshold)) / 100n
    if (beforeRial < limit && afterRial >= limit) crossed = threshold
  }

  if (crossed === null) return null

  const remainingRial = budgetRial > afterRial ? budgetRial - afterRial : 0n
  const overspentRial = afterRial > budgetRial ? afterRial - budgetRial : 0n

  return {
    threshold: crossed,
    percent: Number((afterRial * 100n) / budgetRial),
    spentRial: afterRial,
    remainingRial,
    overspentRial,
  }
}
