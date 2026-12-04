import { and, eq, gte, lte, ne, sql } from 'drizzle-orm'
import type { DB } from '../../db/client'
import { cashbookBudgets, cashbookEntries } from '../../db/schema'
import { notificationService } from '../../shared/services'
import { resolveBudgetAlert, type BudgetAlert } from './budget-alerts'

export interface BudgetAlertInput {
  ownerId: string
  categoryId: string
  categoryName: string
  categoryKind: string
  /** Entry date in YYYY-MM-DD form; the month is derived from it. */
  entryDate: string
  amountRial: bigint
  /** The entry that triggered the check; excluded from the "before" total. */
  excludeEntryId: string
}

/** First and last day of a YYYY-MM month, as YYYY-MM-DD strings. */
function monthBounds(month: string): { from: string; to: string } {
  const [year, monthNumber] = month.split('-').map(Number)
  const from = new Date(Date.UTC(year, monthNumber - 1, 1))
  const to = new Date(Date.UTC(year, monthNumber, 0))
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  }
}

/** Formats a rial amount as a grouped toman string for outbound messages. */
function tomanLabel(rial: bigint): string {
  return (rial / 10n).toLocaleString('fa-IR')
}

function budgetAlertMessage(categoryName: string, alert: BudgetAlert, budgetRial: bigint): string {
  const spent = tomanLabel(alert.spentRial)
  const budget = tomanLabel(budgetRial)
  if (alert.threshold >= 100) {
    const overspent = alert.overspentRial > 0n
      ? ` (${tomanLabel(alert.overspentRial)} تومان بیش از بودجه)`
      : ''
    return `هشدار بودجه: بودجه دسته «${categoryName}» تکمیل شد${overspent}. هزینه این ماه: ${spent} تومان از ${budget} تومان.`
  }
  return `هشدار بودجه: دسته «${categoryName}» به ${alert.percent}٪ بودجه ماه رسید. هزینه این ماه: ${spent} تومان از ${budget} تومان.`
}

/**
 * Sends a budget alert when an entry pushes an expense category across 80% or
 * 100% of its monthly budget.
 *
 * Shared by every code path that writes cashbook entries (manual entries and
 * bank-SMS ingestion), so automated expenses alert exactly like typed ones.
 *
 * The check is crossing-based, so it fires once per category/month/threshold
 * without any extra bookkeeping. It is deliberately best-effort: a failed
 * notification must never fail the bookkeeping write that triggered it.
 */
export async function notifyBudgetThreshold(
  db: DB,
  input: BudgetAlertInput,
): Promise<BudgetAlert | null> {
  if (input.categoryKind !== 'expense' || input.amountRial <= 0n) return null

  try {
    const month = input.entryDate.slice(0, 7)
    const range = monthBounds(month)

    const [budget] = await db
      .select({ amountRial: cashbookBudgets.amountRial })
      .from(cashbookBudgets)
      .where(and(
        eq(cashbookBudgets.userId, input.ownerId),
        eq(cashbookBudgets.categoryId, input.categoryId),
        eq(cashbookBudgets.month, month),
      ))
      .limit(1)
    if (!budget) return null

    // Spend before this entry, so the alert fires on the crossing entry only.
    const [spent] = await db
      .select({ total: sql<string>`coalesce(sum(${cashbookEntries.amountRial}), 0)::text` })
      .from(cashbookEntries)
      .where(and(
        eq(cashbookEntries.userId, input.ownerId),
        eq(cashbookEntries.categoryId, input.categoryId),
        eq(cashbookEntries.kind, 'expense'),
        eq(cashbookEntries.status, 'active'),
        gte(cashbookEntries.entryDate, range.from),
        lte(cashbookEntries.entryDate, range.to),
        ne(cashbookEntries.id, input.excludeEntryId),
      ))

    const beforeRial = BigInt(spent?.total ?? '0')
    const alert = resolveBudgetAlert(beforeRial, beforeRial + input.amountRial, budget.amountRial)
    if (!alert) return null

    await notificationService.notifyByUser(
      input.ownerId,
      budgetAlertMessage(input.categoryName, alert, budget.amountRial),
      'budget_threshold',
    )

    return alert
  } catch (error) {
    console.error('Failed to send budget threshold alert:', error)
    return null
  }
}
