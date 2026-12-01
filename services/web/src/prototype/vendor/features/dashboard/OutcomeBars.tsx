import type { CSSProperties, ReactNode } from "react";
import { Icon } from "../../../../components/ui/Icon";
import { Table, type TableColumn } from "../../components/ui/Table";
import { cx } from "../../../../lib/cx";
import { formatCount, formatPercent } from "../../lib/format";
import type { Breakdown } from "./outcomes";

/** The kinds of segment a bar can have. Each has a name in words (legend, tooltip, table) as well as a look. */
export type SegmentKind = "completed" | "partial" | "allowed" | "notAllowed" | "failed";

const SEGMENT_LOOK: Record<SegmentKind, { className?: string; style?: CSSProperties }> = {
  completed: { className: "bg-signal" },
  partial: { className: "bg-status-warning" },
  // Allowed, but the summary does not say how many of them completed: the same hue as completed, but paler.
  allowed: { className: "bg-signal/45" },
  failed: { className: "bg-status-danger" },
  // Hatched, so a rejection is told apart from a completion by pattern as well as colour.
  notAllowed: {
    className: "bg-ink-muted/25",
    style: { backgroundImage: "repeating-linear-gradient(135deg, rgb(var(--c-fog)) 0 2px, transparent 2px 6px)" },
  },
};

export const SEGMENT_NAME: Record<SegmentKind, string> = {
  completed: "Completed",
  partial: "Partial",
  allowed: "Allowed (completed or partial)",
  notAllowed: "Not allowed",
  failed: "Call failed",
};

/** A small swatch with the same look as the segment it names. */
export function Swatch({ kind }: { kind: SegmentKind }) {
  const look = SEGMENT_LOOK[kind];
  return <span aria-hidden="true" className={cx("inline-block h-2.5 w-4 rounded-[3px]", look.className)} style={look.style} />;
}

/** The legend for a set of segment kinds. Plain text and swatches; not a list, so it adds no list items. */
export function SegmentLegend({ kinds, labels }: { kinds: SegmentKind[]; labels?: Partial<Record<SegmentKind, string>> }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-meta text-ink-secondary">
      {kinds.map((kind) => (
        <span key={kind} className="inline-flex items-center gap-2">
          <Swatch kind={kind} />
          {labels?.[kind] ?? SEGMENT_NAME[kind]}
        </span>
      ))}
    </div>
  );
}

export type BarSegments = { kind: SegmentKind; value: number }[];

/** One horizontal stacked bar. Its length is `value / max` of a scale the caller shares across rows. */
export function StackedBar({ total, max, segments }: { total: number; max: number; segments: BarSegments }) {
  const shown = segments.filter((s) => s.value > 0);
  return (
    <span aria-hidden="true" className="block h-3 w-full rounded-[4px] bg-surface-floating/60">
      <span
        // `width`, not `scaleX`: scaling would squash the 2px segment gaps and the 4px end radius. It is one
        // flex child in a fixed-height track, animated for 220ms on a user action, so the layout cost is bounded.
        className="flex h-full origin-left gap-[2px] transition-[width] duration-panel ease-command motion-safe:animate-bar-grow"
        style={{ width: `${total > 0 ? Math.max(1.5, (total / max) * 100) : 0}%` }}
      >
        {shown.map((s) => {
          const look = SEGMENT_LOOK[s.kind];
          return (
            <span
              key={s.kind}
              // Lifts with the row it belongs to (the `group` on the row). No ancestor group, no change.
              className={cx(
                "block h-full min-w-[2px] first:rounded-l-[4px] last:rounded-r-[4px]",
                "transition-[filter] duration-hover ease-command group-hover:brightness-110",
                look.className,
              )}
              style={{ ...look.style, flexGrow: s.value, flexBasis: 0 }}
            />
          );
        })}
      </span>
    </span>
  );
}

export type OutcomeRow = {
  key: string;
  /** Plain text: the row's name for the accessible label and the table. */
  name: string;
  /** What is drawn as the row's name; defaults to `name`. */
  label?: ReactNode;
  breakdown: Breakdown;
  completionRate: number | null;
  /** What the "rest" of a row is called: "not allowed" for a corridor, "not allowed or call failed" for a policy. */
  restName: string;
  /** The kind the rest is drawn as. */
  restKind: SegmentKind;
};

const completionText = (rate: number | null) => (rate === null ? "No eligible decisions" : `${formatPercent(rate)} completed`);

/** "12 completed · 2 partial · 1 not allowed", only the parts the summary establishes. */
function breakdownText(row: OutcomeRow): string {
  const { completed, partial, rest, allowed } = row.breakdown;
  const parts: string[] = [];
  if (completed !== null && partial !== null) {
    parts.push(`${formatCount(completed)} completed`, `${formatCount(partial)} partial`);
  } else {
    parts.push(`${formatCount(allowed)} allowed`);
  }
  if (rest !== null) parts.push(`${formatCount(rest)} ${row.restName}`);
  return parts.join(" · ");
}

function segmentsOf(row: OutcomeRow): BarSegments {
  const { completed, partial, rest, allowed, total } = row.breakdown;
  if (completed !== null && partial !== null && rest !== null) {
    return [
      { kind: "completed", value: completed },
      { kind: "partial", value: partial },
      { kind: row.restKind, value: rest },
    ];
  }
  // The completed/partial split is not established: draw only what is known, as "allowed" and the rest.
  if (rest !== null) {
    return [
      { kind: "allowed", value: allowed },
      { kind: row.restKind, value: rest },
    ];
  }
  return [{ kind: "allowed", value: total }];
}

type OutcomeBarsProps = {
  /** Names the list for assistive technology and the table view (existing contract: "Routed transactions", "Requests by policy"). */
  caption: string;
  categoryHeader: string;
  rows: OutcomeRow[];
  /** "View as table" under the bars. On by default; a page that shows the same figures in full tables can turn it off. */
  tableView?: boolean;
};

/**
 * Stacked horizontal bars: one row per corridor or policy, on one shared length scale, split into how those
 * transactions ended wherever the summary establishes it. Each row's name, count, split and completion rate are
 * visible as text. "View as table" gives every value.
 */
export function OutcomeBars({ caption, categoryHeader, rows, tableView = true }: OutcomeBarsProps) {
  const max = Math.max(1, ...rows.map((r) => r.breakdown.total));

  const tableColumns: TableColumn<OutcomeRow>[] = [
    { key: "name", header: categoryHeader, cell: (r) => r.name },
    { key: "total", header: "Transactions", numeric: true, cell: (r) => formatCount(r.breakdown.total) },
    { key: "completed", header: "Completed", numeric: true, cell: (r) => (r.breakdown.completed === null ? "—" : formatCount(r.breakdown.completed)) },
    { key: "partial", header: "Partial", numeric: true, cell: (r) => (r.breakdown.partial === null ? "—" : formatCount(r.breakdown.partial)) },
    {
      key: "rest",
      header: rows[0] ? `${rows[0].restName[0]!.toUpperCase()}${rows[0].restName.slice(1)}` : "Not allowed",
      numeric: true,
      cell: (r) => (r.breakdown.rest === null ? "—" : formatCount(r.breakdown.rest)),
    },
    { key: "rate", header: "Completion rate", numeric: true, cell: (r) => (r.completionRate === null ? "—" : formatPercent(r.completionRate)) },
  ];

  return (
    <div className="space-y-5">
      <ul aria-label={caption} className="space-y-1">
        {rows.map((row) => {
          const description = `${row.name}: ${formatCount(row.breakdown.total)} transactions, ${completionText(row.completionRate)}. ${breakdownText(row)}.`;
          return (
            <li
              key={row.key}
              aria-label={description}
              // `group`: hovering the row also lifts its bar. The row is content, not a control, so it stays out
              // of the tab order; a screen reader reads the same figures from `aria-label` and the visible text.
              className="group -mx-3 space-y-2 rounded-card px-3 py-3 transition-colors duration-hover ease-command hover:bg-surface-panel"
            >
              {/* The row's name on the left; its count and completion rate on the right. */}
              <span className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 text-ui font-medium text-ink-body">{row.label ?? row.name}</span>
                <span aria-hidden="true" className="flex shrink-0 items-baseline gap-3">
                  <span className="text-meta text-ink-muted">{completionText(row.completionRate)}</span>
                  <span className="text-body-sm font-semibold leading-none text-ink-primary tabular-nums">
                    {formatCount(row.breakdown.total)}
                  </span>
                </span>
              </span>
              <StackedBar total={row.breakdown.total} max={max} segments={segmentsOf(row)} />
              <span aria-hidden="true" className="block text-ui text-ink-muted">
                {breakdownText(row)}
              </span>
            </li>
          );
        })}
      </ul>

      {tableView ? (
      <details className="group/table border-t border-line-subtle pt-4">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-pill text-ui font-medium text-ink-muted transition-colors duration-hover hover:text-signal [&::-webkit-details-marker]:hidden">
          View as table
          <Icon name="chevronDown" size={14} className="transition-transform group-open/table:rotate-180" />
        </summary>
        <div className="pt-4">
          <Table caption={caption} columns={tableColumns} rows={rows} getRowKey={(r) => r.key} />
        </div>
      </details>
      ) : null}
    </div>
  );
}
