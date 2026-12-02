import type { ReactNode } from "react";
import { Table, type TableColumn } from "../../components/ui/Table";
import { formatCount, formatPercent } from "../../lib/format";
import { PolicyCell } from "../transactions/PolicyCell";
import type { PolicyKey, PolicyTier } from "../transactions/types";
import type { CorridorSummary, PolicySummary } from "./summaryTypes";

const TIER: Record<PolicyKey, PolicyTier> = { waterfall: "default", cheapestFeasible: "baseline", ppoProjected: "experimental" };

const feeCost = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plainMean = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

/**
 * `meanFeeCostPct` for display, or null when there is none. The API value is
 * already a percentage number (1.56 means 1.56%), so it is formatted as it
 * is and never multiplied by 100. Null stays null; it is not zero.
 */
export function formatMeanFeeCostPct(value: number | null): string | null {
  return typeof value === "number" && Number.isFinite(value) ? `${feeCost.format(value)}%` : null;
}

/**
 * A mean reward, latency term or risk term, as a plain number, or null. Their
 * units aren't defined here, so no unit or sign convention is added. Null
 * stays null; zero is shown as 0.
 */
export function formatMean(value: number | null): string | null {
  return typeof value === "number" && Number.isFinite(value) ? plainMean.format(value) : null;
}

/** "—" for a value that isn't available, with a text alternative for screen readers. */
function Unavailable() {
  return (
    <span className="text-ink-muted">
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not available</span>
    </span>
  );
}

const orUnavailable = (text: string | null): ReactNode => (text === null ? <Unavailable /> : text);
const rate = (value: number | null): ReactNode => orUnavailable(value === null ? null : formatPercent(value));

/**
 * A two-line column header: a small qualifier over the name. Eight single-line
 * headers do not fit the card between 1024 and 1279px, where the four means
 * were clipped behind a sideways scroll; stacking the qualifier keeps every
 * word and roughly halves the width the four of them need. The accessible name
 * is unchanged: the space between the two spans keeps the header's text
 * content "Allowed routed", "Mean fee cost" and so on.
 */
function StackedHeader({ over, children }: { over: string; children: ReactNode }) {
  return (
    <>
      <span className="block text-meta font-normal text-ink-muted/80">{over}</span>{" "}
      <span className="block">{children}</span>
    </>
  );
}

/**
 * The four means, which the engine may not report at all. When a column has no
 * value in any row it is not worth the width of a populated one, so it is
 * narrowed and dimmed rather than dropped: the reader still sees which metrics
 * exist and that none of them is available, instead of four wide empty bands
 * competing with the counts. Nothing is recomputed or hidden.
 */
const MEANS: { key: string; name: string; read: (p: PolicySummary) => string | null }[] = [
  { key: "reward", name: "Reward", read: (p) => formatMean(p.meanRewardAmountBased) },
  { key: "fee", name: "Fee cost %", read: (p) => formatMeanFeeCostPct(p.meanFeeCostPct) },
  { key: "latency", name: "Latency", read: (p) => formatMean(p.meanLatencyTerm) },
  { key: "risk", name: "Risk", read: (p) => formatMean(p.meanRiskTerm) },
];

/** What the four mean columns share, said once above them instead of on each. */
const MEANS_GROUP = "Means over allowed routed · placeholder weights";

/**
 * A completion rate with its own share as a short bar. The bar is decorative:
 * the percentage it encodes is printed beside it, and nothing is ranked or
 * sorted by it.
 */
function CompletionCell({ value }: { value: number | null }) {
  if (value === null) return <Unavailable />;
  return (
    <span className="inline-flex items-center justify-end gap-3">
      {/* Only where the eight columns have room for it: below 1280px the bar's
          width is what pushes the last column out of the card. */}
      <span aria-hidden="true" className="hidden h-1 w-14 shrink-0 rounded-pill bg-surface-panel xl:block">
        <span className="block h-full rounded-pill bg-chart-mark" style={{ width: `${Math.min(100, value * 100)}%` }} />
      </span>
      <span className="tabular-nums">{formatPercent(value)}</span>
    </span>
  );
}

function policyColumns(rows: PolicySummary[]): TableColumn<PolicySummary>[] {
  return [
    {
      key: "policy",
      header: "Policy",
      cell: (p) => <PolicyCell policy={p.policy} tier={TIER[p.policy] ?? null} />,
    },
    { key: "count", header: "Requests", numeric: true, cell: (p) => formatCount(p.count) },
    {
      key: "allowed",
      header: <StackedHeader over="Allowed">routed</StackedHeader>,
      numeric: true,
      cell: (p) => formatCount(p.allowedRouted),
    },
    {
      key: "completion",
      header: "Completion",
      numeric: true,
      cell: (p) => <CompletionCell value={p.completionRate} />,
    },
    ...MEANS.map((m) => {
      const absent = rows.length > 0 && rows.every((p) => m.read(p) === null);
      return {
        key: m.key,
        header: m.name,
        group: MEANS_GROUP,
        numeric: true,
        className: absent ? "w-px px-2 text-ink-subtle" : undefined,
        cell: (p: PolicySummary) => orUnavailable(m.read(p)),
      } satisfies TableColumn<PolicySummary>;
    }),
  ];
}

/**
 * One row per policy, in the order the API gives them: never sorted or
 * highlighted by a metric, because the reward, latency and risk terms are under
 * placeholder weights and are not a ranking.
 */
export function PolicyMetricsTable({ rows }: { rows: PolicySummary[] }) {
  return (
    <Table
      caption="Metrics by policy"
      columns={policyColumns(rows)}
      rows={rows}
      getRowKey={(p) => p.policy}
      empty={<p className="text-ui text-ink-muted">No policy requests in this window.</p>}
    />
  );
}

const corridorColumns: TableColumn<CorridorSummary>[] = [
  { key: "corridor", header: "Corridor", cell: (c) => c.corridor.replace("->", " → ") },
  { key: "routed", header: "Routed", numeric: true, cell: (c) => formatCount(c.routed) },
  { key: "allowed", header: "Allowed routed", numeric: true, cell: (c) => formatCount(c.allowedRouted) },
  { key: "completion", header: "Completion rate", numeric: true, cell: (c) => rate(c.completionRate) },
];

/** Corridor counts with their completion denominator. Failed transactions have no corridor and are not here. */
export function CorridorMetricsTable({ rows }: { rows: CorridorSummary[] }) {
  return (
    <Table
      caption="Metrics by corridor"
      columns={corridorColumns}
      rows={rows}
      getRowKey={(c) => c.corridor}
      empty={<p className="text-ui text-ink-muted">No routed transactions in this window.</p>}
    />
  );
}
