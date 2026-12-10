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
import type { CorridorSummary, DashboardSummaryView, PolicySummary } from "./summaryTypes";

/** How many allowed decisions completed, or null when the rate does not give a whole number of them. */
export function completedCount(allowedRouted: number, completionRate: number | null): number | null {
  if (!Number.isSafeInteger(allowedRouted) || allowedRouted < 0) return null;
  if (allowedRouted === 0) return completionRate === null ? 0 : null;
  if (completionRate === null || !Number.isFinite(completionRate) || completionRate < 0 || completionRate > 1) return null;
  const whole = Math.round(completionRate * allowedRouted);
  // Main sends completed / allowedRouted directly. Verify the candidate by
  // dividing again and decline ratios shared by adjacent counts at large scales.
  if (whole / allowedRouted !== completionRate) return null;
  if (whole > 0 && (whole - 1) / allowedRouted === completionRate) return null;
  if (whole < allowedRouted && (whole + 1) / allowedRouted === completionRate) return null;
  return whole;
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
  const valid = Number.isSafeInteger(total) && Number.isSafeInteger(allowed) && allowed >= 0 && allowed <= total;
  const completed = valid ? completedCount(allowed, completionRate) : null;
  return {
    total,
    allowed,
    completed,
    partial: completed === null ? null : allowed - completed,
    rest: valid ? total - allowed : null,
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
  /** Of the allowed ones: null unless both complete groupings agree on the whole count. */
  completed: number | null;
  partial: number | null;
};

/** A grouping can establish completion only when it accounts for its entire population. */
function completedAcross(rows: Breakdown[], expectedTotal: number, expectedAllowed: number): number | null {
  let total = 0;
  let allowed = 0;
  let completed = 0;
  for (const row of rows) {
    if (row.rest === null || row.completed === null) return null;
    total += row.total;
    allowed += row.allowed;
    completed += row.completed;
    if (total > expectedTotal || allowed > expectedAllowed) return null;
  }
  return total === expectedTotal && allowed === expectedAllowed ? completed : null;
}

/**
 * How all the transactions in the window ended, or null when the summary's totals do not add up
 * (transactions = routed + failed) or there are none. Then nothing is drawn.
 */
function reconcileComposition(
  summary: DashboardSummaryView,
  policyRows: Breakdown[],
  corridorRows: Breakdown[],
): Composition | null {
  const { transactions, routed, failed, rejectedByFeasibility } = summary.totals;
  if ([transactions, routed, failed, rejectedByFeasibility].some((n) => !Number.isSafeInteger(n) || n < 0)) return null;
  if (transactions <= 0 || routed + failed !== transactions) return null;
  const allowed = routed - rejectedByFeasibility;
  if (allowed < 0) return null;

  const policyCompleted = completedAcross(policyRows, transactions, allowed);
  const corridorCompleted = completedAcross(corridorRows, routed, allowed);
  const completed = policyCompleted === corridorCompleted ? policyCompleted : null;

  return {
    transactions,
    failed,
    notAllowed: rejectedByFeasibility,
    allowed,
    completed,
    partial: completed === null ? null : allowed - completed,
  };
}


/** Shared display data for the headline, charts and their table alternatives. */
export function dashboardOutcomes(summary: DashboardSummaryView) {
  const policyRows = summary.byPolicy.map((group) => ({ group, breakdown: policyBreakdown(group) }));
  const corridorRows = summary.byCorridor.map((group) => ({ group, breakdown: corridorBreakdown(group) }));
  const composition = reconcileComposition(summary, policyRows.map((row) => row.breakdown), corridorRows.map((row) => row.breakdown));
  const supported = composition !== null && composition.completed !== null;

  const displayRow = <T extends { completionRate: number | null }>({ group, breakdown }: { group: T; breakdown: Breakdown }) => ({
    group,
    breakdown: supported ? breakdown : { ...breakdown, completed: null, partial: null, rest: null },
    completionRate: supported ? group.completionRate : null,
  });

  return { composition, policyRows: policyRows.map(displayRow), corridorRows: corridorRows.map(displayRow) };
}

export function compositionOf(summary: DashboardSummaryView): Composition | null {
  return dashboardOutcomes(summary).composition;
}
