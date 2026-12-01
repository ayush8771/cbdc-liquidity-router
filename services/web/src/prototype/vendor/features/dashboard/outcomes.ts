/*
 * What the dashboard can say about how transactions ended, derived only from the fields the summary has.
 * Nothing here is estimated: a number is returned only when the summary's own figures give it exactly, and
 * null means "the summary does not establish this" (shown as a dash or left out, never as zero).
 *
 * The contract's definitions (see ./summaryTypes.ts):
 * - `allowedRouted`: routed decisions the feasibility rules allowed; the denominator of `completionRate`.
 * - `completionRate`: completed ÷ allowedRouted, a share in [0, 1], null when allowedRouted is 0.
 * - a corridor's `routed` includes the decisions the rules did not allow; a failed call has no corridor.
 * - a policy's `count` includes failed calls and rejections, and the summary does not split those two.
 */
import type { CorridorSummary, DashboardSummaryView, PolicySummary } from "../../../../features/dashboard/summaryTypes";

/** A rate × a count is "a whole number" if it is this close to one (rates arrive rounded). */
const WHOLE = 0.01;

/** How many allowed decisions completed, or null when the rate does not give a whole number of them. */
export function completedCount(allowedRouted: number, completionRate: number | null): number | null {
  if (allowedRouted === 0) return 0;
  if (completionRate === null) return null;
  const exact = completionRate * allowedRouted;
  const whole = Math.round(exact);
  return Math.abs(exact - whole) <= WHOLE && whole >= 0 && whole <= allowedRouted ? whole : null;
}

export type Breakdown = {
  /** The row's own count: a corridor's routed decisions, or a policy's requests. */
  total: number;
  /** Routed decisions the feasibility rules allowed. */
  allowed: number;
  /** Allowed decisions that completed, or null when not established. */
  completed: number | null;
  /** Allowed decisions that did not complete in full, or null when not established. */
  partial: number | null;
  /**
   * The rest of `total`. For a corridor these are decisions the rules did not allow. For a policy they are
   * decisions not allowed plus calls that failed, which the summary does not separate. Null if it would be negative.
   */
  rest: number | null;
};

function breakdown(total: number, allowed: number, completionRate: number | null): Breakdown {
  const completed = completedCount(allowed, completionRate);
  const rest = total - allowed;
  return {
    total,
    allowed,
    completed,
    partial: completed === null ? null : allowed - completed,
    rest: rest >= 0 ? rest : null,
  };
}

export const corridorBreakdown = (c: CorridorSummary): Breakdown => breakdown(c.routed, c.allowedRouted, c.completionRate);
export const policyBreakdown = (p: PolicySummary): Breakdown => breakdown(p.count, p.allowedRouted, p.completionRate);

export type Composition = {
  transactions: number;
  /** The routing call failed after validation. */
  failed: number;
  /** Routed, but the feasibility rules did not allow it. */
  notAllowed: number;
  /** Routed and allowed. */
  allowed: number;
  /** Of the allowed ones: null unless every policy row gives a whole count and they add up. */
  completed: number | null;
  partial: number | null;
};

/**
 * How all the transactions in the window ended, or null when the summary's totals do not add up
 * (transactions = routed + failed) or there are none. Then nothing is drawn.
 */
export function compositionOf(summary: DashboardSummaryView): Composition | null {
  const { transactions, routed, failed, rejectedByFeasibility } = summary.totals;
  if (transactions <= 0 || routed + failed !== transactions) return null;
  const allowed = routed - rejectedByFeasibility;
  if (allowed < 0) return null;

  let completed: number | null = 0;
  let allowedInPolicies = 0;
  for (const p of summary.byPolicy) {
    allowedInPolicies += p.allowedRouted;
    const done = completedCount(p.allowedRouted, p.completionRate);
    completed = completed === null || done === null ? null : completed + done;
  }
  // The split is only trusted when the policy rows account for exactly the allowed decisions.
  if (allowedInPolicies !== allowed) completed = null;

  return {
    transactions,
    failed,
    notAllowed: rejectedByFeasibility,
    allowed,
    completed,
    partial: completed === null ? null : allowed - completed,
  };
}
