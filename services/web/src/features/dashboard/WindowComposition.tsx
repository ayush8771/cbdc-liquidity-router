import { formatCount } from "../../lib/format";
import type { DashboardSummaryView } from "./summaryTypes";

/*
 * How the window's transactions divide, as one bar.
 *
 * The five words on this page mean five different things and the page is
 * unreadable if they blur, so the bar is drawn to show the nesting rather
 * than to be added up:
 * - Routed and Failed partition the transactions in the window;
 * - Rejected by feasibility sits INSIDE Routed, not beside it;
 * - Allowed routed is the rest of Routed, and is the denominator of every
 *   completion rate and mean on the page;
 * - Completed is a further subset of allowed routed and is reported per policy
 *   and per corridor as a rate, so it is deliberately not a segment here.
 *
 * Nothing here is recomputed from other figures (arch §5.3): `routed`,
 * `failed` and `rejectedByFeasibility` are the contract's totals (§3.8), and
 * `allowedRouted` is the sum of the contract's own per-policy `allowedRouted`,
 * the field it defines as the denominator. Each transaction has exactly one
 * requested policy, so that sum is the window's allowed routed total; it is
 * not derived as routed − rejected.
 */

/** The window's allowed routed decisions: the sum of the contract's per-policy field. */
export function allowedRoutedTotal(summary: DashboardSummaryView): number {
  return summary.byPolicy.reduce((sum, p) => sum + p.allowedRouted, 0);
}

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.max(0, Math.min(100, (part / whole) * 100))}%` : "0%");

type LegendItem = { swatch: string; value: number; label: string; description: string };

export function WindowComposition({ totals, allowedRouted }: { totals: DashboardSummaryView["totals"]; allowedRouted: number }) {
  const { transactions, routed, failed, rejectedByFeasibility } = totals;

  const legend: LegendItem[] = [
    {
      swatch: "bg-chart-mark",
      value: allowedRouted,
      label: "Allowed routed",
      description: "Routed decisions the feasibility rules allowed.",
    },
    {
      swatch: "bg-chart-mark/25 [background-image:repeating-linear-gradient(135deg,rgb(var(--c-chart-mark)/0.5)_0_4px,transparent_4px_8px)]",
      value: rejectedByFeasibility,
      label: "Rejected by feasibility",
      description: "Routed, but not allowed by the rules. Counted inside Routed.",
    },
    {
      swatch: "bg-status-danger/20 ring-1 ring-inset ring-status-danger/50",
      value: failed,
      label: "Failed",
      description: "The routing call failed after validation. No corridor.",
    },
  ];

  return (
    <section aria-label="Window composition" className="rounded-card border border-line-subtle bg-surface-card p-6 sm:p-7">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <p className="font-serif-display text-heading-sm leading-none text-ink-primary">{formatCount(transactions)}</p>
        <p className="text-ui text-ink-muted">transactions in the window</p>
        <p className="ml-auto max-w-sm text-meta text-ink-subtle sm:text-right">
          Segment widths are shares of the {formatCount(transactions)} transactions. Nothing here is summed across
          categories that overlap.
        </p>
      </div>

      {/* The bar itself is decoration: every figure in it is also in the legend
          below and in "This window", so it carries no information of its own. */}
      <div aria-hidden="true" className="mt-6 flex h-11 w-full gap-1.5 overflow-hidden">
        <div className="flex gap-1.5 rounded-sm" style={{ width: pct(routed, transactions) }}>
          <div
            className="flex min-w-0 items-center rounded-sm bg-chart-mark px-3 text-meta font-medium text-black"
            style={{ width: pct(allowedRouted, routed) }}
          >
            <span className="truncate">
              <strong className="font-semibold">{formatCount(allowedRouted)}</strong> allowed routed
            </span>
          </div>
          <div
            className="flex min-w-0 items-center justify-center rounded-sm bg-chart-mark/25 px-1 text-meta font-medium text-ink-primary [background-image:repeating-linear-gradient(135deg,rgb(var(--c-chart-mark)/0.45)_0_4px,transparent_4px_8px)]"
            style={{ width: pct(rejectedByFeasibility, routed) }}
          >
            <span className="truncate">{formatCount(rejectedByFeasibility)}</span>
          </div>
        </div>
        <div
          className="flex min-w-0 items-center justify-center rounded-sm bg-status-danger/20 px-1 text-meta font-medium text-status-danger ring-1 ring-inset ring-status-danger/50"
          style={{ width: pct(failed, transactions) }}
        >
          <span className="truncate">{formatCount(failed)}</span>
        </div>
      </div>

      {/* The two brackets under the bar. Their rules keep the segments' widths,
          but the labels are allowed to spill past a narrow one rather than be
          clipped: a truncated "3 Fai…" is worse than an overhanging label. */}
      <div aria-hidden="true" className="mt-2 flex w-full gap-1.5 overflow-hidden text-meta text-ink-muted">
        <p className="min-w-0 truncate border-t border-line-subtle pt-2" style={{ width: pct(routed, transactions) }}>
          <strong className="font-semibold text-ink-secondary">{formatCount(routed)}</strong> Routed — a decision was
          returned
        </p>
        <p
          className="flex justify-end whitespace-nowrap border-t border-line-subtle pt-2"
          style={{ width: pct(failed, transactions) }}
        >
          <span>
            <strong className="font-semibold text-ink-secondary">{formatCount(failed)}</strong> Failed
          </span>
        </p>
      </div>

      <dl className="mt-7 grid gap-x-10 gap-y-5 sm:grid-cols-2">
        {legend.map((item) => (
          <div key={item.label} className="flex gap-3">
            <span className={`mt-1 h-3 w-3 shrink-0 rounded-sm ${item.swatch}`} aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-ui text-ink-primary">
                <span className="mr-2 font-serif-display text-ink-primary">{formatCount(item.value)}</span>
                {item.label}
              </dt>
              <dd className="mt-0.5 text-meta text-ink-muted">{item.description}</dd>
            </div>
          </div>
        ))}
      </dl>

      <p className="mt-7 border-t border-line-subtle pt-5 text-meta leading-relaxed text-ink-muted">
        <strong className="font-medium text-ink-secondary">How to read this.</strong> Routed and Failed partition the{" "}
        {formatCount(transactions)} transactions.{" "}
        <strong className="font-medium text-ink-secondary">Rejected by feasibility is counted inside Routed, not beside it</strong>{" "}
        — the three figures do not add up to {formatCount(transactions)}.{" "}
        <strong className="font-medium text-ink-secondary">Completed</strong> is a further subset of the allowed routed
        decisions and is reported per policy and per corridor as a rate, not as a total in this window.
      </p>
    </section>
  );
}
