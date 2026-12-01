import type { MonitorMode } from "../../features/bridges/types";
import { formatCorridor, formatDate } from "../vendor/lib/format";
import { CORRIDORS } from "../../features/transactions/filters";
import { FIXTURE_DATE, stateFor } from "./data";
import { Card } from "../shared/ui/card";

/*
 * Which of the three corridors the fixtures can actually answer for the current selection. It calls the same
 * stateFor() the panels below call, so it never disagrees with them, and it invents nothing: the fixtures hold
 * one corridor on one date, as a replay and as one scenario.
 *
 * It fills the third of the controls row that used to hold a single sentence.
 */
export function StateAvailability({ corridor, mode, date, scenarioId }: { corridor: string | undefined; mode: MonitorMode; date: string; scenarioId: string | undefined }) {
  const shown = corridor ? CORRIDORS.filter((c) => c === corridor) : CORRIDORS;
  const rows = shown.map((c) => ({ corridor: c, has: stateFor(c, mode, date, scenarioId) !== null }));
  const found = rows.filter((r) => r.has).length;

  return (
    <section aria-label="Fixture coverage" className="md:col-span-2 xl:col-span-1">
      <Card className="p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-ui font-medium text-ink-primary">Fixture coverage</h3>
          <span className="text-meta tabular-nums text-ink-secondary">
            {found} of {rows.length}
          </span>
        </div>
        <p className="mt-1 text-meta text-ink-muted">What the preview fixtures hold for {formatDate(date)}.</p>

        <ul className="mt-3 space-y-2">
          {rows.map((r) => (
            <li key={r.corridor} className="flex items-center justify-between gap-3 text-meta">
              <span className="flex min-w-0 items-center gap-2 text-ink-body">
                <span aria-hidden="true" className={r.has ? "h-1.5 w-1.5 shrink-0 rounded-full bg-signal" : "h-1.5 w-1.5 shrink-0 rounded-full bg-steel"} />
                <span className="truncate">{formatCorridor(r.corridor)}</span>
              </span>
              <span className={r.has ? "shrink-0 text-ink-secondary" : "shrink-0 text-ink-muted"}>{r.has ? "State available" : "No fixture state"}</span>
            </li>
          ))}
        </ul>

        {found === 0 ? (
          <p className="mt-3 border-t border-line-subtle pt-3 text-meta text-ink-muted">
            The fixtures carry one corridor on {formatDate(FIXTURE_DATE)}. Nothing is estimated for any other selection, so those panels show what is missing instead of a value.
          </p>
        ) : null}
      </Card>
    </section>
  );
}
