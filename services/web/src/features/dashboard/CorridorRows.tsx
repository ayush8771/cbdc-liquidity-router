import { formatCorridor, formatCount, formatPercent } from "../../lib/format";
import { ILLUSTRATIVE_LOCATIONS } from "../globe/illustrativeData";
import type { CorridorSummary } from "./summaryTypes";

const COUNTRY = new Map(ILLUSTRATIVE_LOCATIONS.map((l) => [l.id, l.name]));

/** "United States to India", or null for a corridor code with no known country. */
function countryNames(corridor: string): string | null {
  const [from, to] = corridor.split("->");
  const a = from && COUNTRY.get(from);
  const b = to && COUNTRY.get(to);
  return a && b ? `${a} to ${b}` : null;
}

/*
 * One ruled row per corridor: the routed count as a bar, and the completion
 * rate with the denominator it was taken over written underneath it, so the
 * percentage is never read without knowing what divided it.
 *
 * The bar is scaled to the largest corridor's routed count, which is a length,
 * not a metric: every number shown is the one the API returned (arch §5.3).
 * A failed transaction has no corridor, so it is in no row here; that is said
 * in the section's description, not implied by a missing row.
 */

export function CorridorRows({ rows }: { rows: CorridorSummary[] }) {
  if (rows.length === 0) {
    return (
      <div className="border-t border-line-subtle py-8">
        <p className="text-ui text-ink-muted">No corridor returned a routed decision in this window.</p>
        <p className="mt-2 text-meta text-ink-subtle">
          Corridors appear here once a transaction in the window is routed. An empty list is not a zero completion rate.
        </p>
      </div>
    );
  }

  const widest = Math.max(...rows.map((c) => c.routed), 1);

  return (
    <>
      <ul aria-label="Routed decisions by corridor" className="border-t border-line-subtle">
        {rows.map((c) => (
          <li
            key={c.corridor}
            className="grid grid-cols-1 items-center gap-x-6 gap-y-3 border-b border-line-subtle py-5 lg:grid-cols-[minmax(10rem,14rem)_1fr_auto_auto]"
          >
            <div className="min-w-0">
              <p className="font-mono text-ui text-ink-primary">{formatCorridor(c.corridor)}</p>
              {countryNames(c.corridor) ? <p className="mt-0.5 text-meta text-ink-muted">{countryNames(c.corridor)}</p> : null}
            </div>

            {/* Decorative: the routed count it encodes is printed beside it. */}
            <div aria-hidden="true" className="h-1.5 w-full rounded-pill bg-surface-panel lg:order-none">
              <div className="h-full rounded-pill bg-chart-mark" style={{ width: `${(c.routed / widest) * 100}%` }} />
            </div>

            <p className="text-ui lg:text-right">
              <span className="font-serif-display text-title text-ink-primary tabular-nums">{formatCount(c.routed)}</span>
              <span className="eyebrow ml-2 lg:ml-0 lg:block">Routed</span>
            </p>

            <p className="lg:min-w-[11rem] lg:text-right">
              <span className="font-serif-display text-title text-ink-primary tabular-nums">
                {c.completionRate === null ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">Not available</span>
                  </>
                ) : (
                  formatPercent(c.completionRate)
                )}
              </span>
              <span className="ml-2 text-meta text-ink-muted lg:ml-0 lg:block">
                {formatCount(c.allowedRouted)} allowed routed
              </span>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-meta text-ink-muted">
        Bar length is routed decisions, scaled to the largest corridor. Completion rate is completed ÷ allowed routed;
        it is null, shown as a dash, when no decision was allowed.
      </p>
    </>
  );
}
