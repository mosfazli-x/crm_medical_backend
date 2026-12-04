/**
 * Escalation rule for critical lab results.
 *
 * The escalation is deliberately transition-based, mirroring the budget alerts:
 * a result is escalated exactly when it *becomes* critical and has not been
 * acknowledged. Re-saving an already critical result does not page the doctor
 * again, and acknowledging it stops any future escalation.
 *
 * Kept pure so the rule can be unit-tested without a database.
 */

export interface CriticalResultState {
  isCritical: boolean
  criticalAcknowledgedAt: Date | string | null
}

export function shouldEscalateCriticalResult(
  before: CriticalResultState | null,
  after: CriticalResultState,
): boolean {
  if (!after.isCritical) return false
  if (after.criticalAcknowledgedAt) return false
  if (!before) return true
  return !before.isCritical
}
