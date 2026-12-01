import { StackedBar, Swatch, type BarSegments } from "../vendor/features/dashboard/OutcomeBars";
import { outcomeOf } from "../../features/transactions/historyTypes";
import type { TransactionSummaryView } from "../../features/transactions/historyTypes";
import { formatCorridor, formatCount, formatUsd } from "../vendor/lib/format";

/*
 * A read-out of the rows the register is showing right now. Every number here is counted from those same rows:
 * nothing is fetched, derived from a model, or carried over from another page. It moves with the filters, so the
 * left column answers "what is in this result set?" instead of sitting empty.
 *
 * Motion: the bars grow with scaleX (composite only) and the reveal is dropped entirely under reduced motion.
 */

type Outcome = ReturnType<typeof outcomeOf>;

const ORDER: Outcome[] = ["completed", "partial", "rejected", "failed"];
const LABEL: Record<Outcome, string> = { completed: "Completed", partial: "Partial", rejected: "Rejected", failed: "Call failed" };
/** The register's outcomes, said in the stacked bar's own vocabulary. */
const KIND = { completed: "completed", partial: "partial", rejected: "notAllowed", failed: "failed" } as const;

export function ResultMix({ rows, total, page }: { rows: TransactionSummaryView[]; total: number; page: number }) {
  if (rows.length === 0) return null;

  const counts = ORDER.map((o) => ({ outcome: o, n: rows.filter((r) => outcomeOf(r) === o).length })).filter((c) => c.n > 0);
  const segments: BarSegments = counts.map((c) => ({ kind: KIND[c.outcome], value: c.n }));

  const requested = rows.reduce((s, r) => s + r.amountUsd, 0);
  const executed = rows.reduce((s, r) => s + (r.executedUsd ?? 0), 0);
  const executedShare = requested > 0 ? executed / requested : 0;

  const byCorridor = new Map<string, number>();
  for (const r of rows) {
    const key = r.corridor ?? "—";
    byCorridor.set(key, (byCorridor.get(key) ?? 0) + 1);
  }
  const corridors = [...byCorridor.entries()].sort((a, b) => b[1] - a[1]);

  const largest = rows.reduce((m, r) => Math.max(m, r.amountUsd), 0);

  return (
    <section aria-label="Summary of the rows on this page" className="mt-6">
      <style>{`
        .rm-grow { transform-origin: left; animation: rm-grow 700ms var(--ease-command) both; }
        @keyframes rm-grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        .rm-rise { transform-origin: bottom; animation: rm-rise 520ms var(--ease-command) both; }
        @keyframes rm-rise { from { transform: scaleY(0); opacity: 0; } to { transform: scaleY(1); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .rm-grow, .rm-rise { animation: none; } }
      `}</style>

      <span aria-hidden="true" className="block h-px bg-gradient-to-r from-signal/60 to-transparent" />

      <div className="space-y-5 px-1 pt-5">
        <div>
          <h2 className="text-ui font-medium text-ink-primary">On this page</h2>
          <p className="mt-0.5 text-meta text-ink-muted">
            Counted from the {formatCount(rows.length)} rows shown on page {page} · {formatCount(total)} stored in all
          </p>
        </div>

        {/* Amount: the figures an analyst came to read, so champagne. */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-meta text-ink-muted">Requested</span>
            <span className="font-serif-display text-title leading-none text-copper tabular-nums">{formatUsd(requested)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-meta text-ink-muted">Executed</span>
            <span className="text-ui font-medium tabular-nums text-ink-body">{formatUsd(executed)}</span>
          </div>
          <div className="pt-1.5" role="img" aria-label={`Executed ${Math.round(executedShare * 100)} percent of the requested amount on this page.`}>
            <div className="h-1.5 overflow-hidden rounded-pill bg-surface-panel">
              <div className="rm-grow h-full rounded-pill bg-gilded" style={{ width: `${(executedShare * 100).toFixed(1)}%` }} />
            </div>
            <p className="mt-1.5 text-meta text-ink-muted">
              <span className="tabular-nums text-ink-secondary">{(executedShare * 100).toFixed(1)}%</span> of the requested amount executed
            </p>
          </div>
        </div>

        {/* Outcome mix */}
        <div className="space-y-2">
          <p className="text-meta font-medium text-ink-secondary">How they ended</p>
          <div className="rm-grow" role="img" aria-label={counts.map((c) => `${LABEL[c.outcome]} ${c.n}`).join(", ")}>
            <StackedBar total={rows.length} max={rows.length} segments={segments} />
          </div>
          <ul className="space-y-1 pt-0.5">
            {counts.map((c) => (
              <li key={c.outcome} className="flex items-center justify-between gap-3 text-meta">
                <span className="flex items-center gap-2 text-ink-muted">
                  <Swatch kind={KIND[c.outcome]} />
                  {LABEL[c.outcome]}
                </span>
                <span className="tabular-nums text-ink-body">{formatCount(c.n)}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Corridor split */}
        <div className="space-y-2">
          <p className="text-meta font-medium text-ink-secondary">By corridor</p>
          <ul className="space-y-2">
            {corridors.map(([c, n]) => (
              <li key={c}>
                <div className="flex items-center justify-between gap-3 text-meta">
                  <span className="text-ink-muted">{c === "—" ? "No corridor" : formatCorridor(c)}</span>
                  <span className="tabular-nums text-ink-body">{formatCount(n)}</span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-pill bg-surface-panel">
                  <div className="rm-grow h-full rounded-pill bg-signal/55" style={{ width: `${((n / rows.length) * 100).toFixed(1)}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="pt-1 text-meta text-ink-muted">A failed transaction has no corridor.</p>
        </div>

        {/* Amounts, row by row, newest first: a different kind of figure from the bars above, so the column
            carries a shape as well as counts. Heights are the requested amount against the largest on the page;
            the filled part is what executed. Counted from the same rows, nothing estimated. */}
        <div className="space-y-2 border-t border-line-subtle pt-5">
          <p className="text-meta font-medium text-ink-secondary">Amounts on this page</p>
          <div
            className="flex h-24 items-end gap-[3px]"
            role="img"
            aria-label={`Requested amount of each of the ${formatCount(rows.length)} rows on this page, newest first. Largest is ${formatUsd(largest)}.`}
          >
            {rows.map((r, i) => {
              const h = largest > 0 ? Math.max(6, (r.amountUsd / largest) * 100) : 6;
              const share = r.amountUsd > 0 ? Math.min(1, (r.executedUsd ?? 0) / r.amountUsd) : 0;
              return (
                <span
                  key={r.id}
                  title={`${formatUsd(r.amountUsd)} requested${r.executedUsd === null ? "" : `, ${formatUsd(r.executedUsd ?? 0)} executed`}`}
                  className="rm-rise relative flex-1 overflow-hidden rounded-[2px] bg-surface-panel"
                  style={{ height: `${h}%`, animationDelay: `${Math.min(i * 18, 360)}ms` }}
                >
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 rounded-[2px] bg-signal/60" style={{ height: `${(share * 100).toFixed(1)}%` }} />
                </span>
              );
            })}
          </div>
          <div className="flex items-baseline justify-between gap-3 text-meta text-ink-muted">
            <span>Newest first</span>
            <span className="tabular-nums text-ink-secondary">largest {formatUsd(largest)}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
