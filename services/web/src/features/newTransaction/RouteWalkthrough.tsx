import { Button } from "../../components/ui/Button";
import { cx } from "../../lib/cx";
import { walkthroughSteps } from "./walkthroughSteps";

type RouteWalkthroughProps = {
  origin: string;
  destination: string;
  /** The step the replay is on, or null when nothing is playing. */
  activeIndex: number | null;
  /** True when the system asks for reduced motion: the replay is not offered, the text is. */
  reducedMotion: boolean;
  onPlay: () => void;
};

/**
 * The five geographic steps of the corridor, and the control that walks the globe through them.
 *
 * The steps are always readable, whether or not anything is playing and whether or not the
 * replay is offered at all, so the explanation never depends on motion. While a replay runs,
 * the current step is marked and announced; the arc on the globe is drawn in time with it.
 *
 * This is a teaching aid about geography. It is deliberately free of amounts, venues, timings
 * and outcomes: those belong to the Routing journey and Allocations panels, which come from the
 * backend. See walkthroughSteps.ts.
 */
export function RouteWalkthrough({ origin, destination, activeIndex, reducedMotion, onPlay }: RouteWalkthroughProps) {
  const steps = walkthroughSteps(origin, destination);
  const playing = activeIndex !== null;
  const active = activeIndex === null ? null : steps[activeIndex] ?? null;

  return (
    <section aria-labelledby="route-walkthrough-heading" className="space-y-3 border-t border-line-subtle pt-4">
      <div className="space-y-1">
        <h3 id="route-walkthrough-heading" className="text-ui font-medium text-ink-body">
          Illustrative route walkthrough
        </h3>
        <p className="text-meta text-ink-muted">
          <span className="text-ink-body">Educational geography only.</span> These five steps are not settlement
          events, backend stages or confirmed movements of funds, and no money moves at any point.
        </p>
      </div>

      <ol className="space-y-2">
        {steps.map((step, i) => {
          const current = i === activeIndex;
          return (
            <li
              key={step.id}
              aria-current={current ? "step" : undefined}
              className={cx(
                "flex gap-3 rounded-card border px-3 py-2 transition-colors duration-200 ease-out-strong",
                current ? "border-line-control bg-surface-panel" : "border-transparent",
              )}
            >
              <span
                aria-hidden="true"
                className={cx(
                  "mt-0.5 shrink-0 tabular-nums text-meta",
                  current ? "text-ink-primary" : "text-ink-subtle",
                )}
              >
                {i + 1}
              </span>
              <span className="min-w-0">
                <span className={cx("block text-ui", current ? "font-medium text-ink-primary" : "text-ink-body")}>
                  {step.title}
                </span>
                <span className="mt-0.5 block text-meta text-ink-muted">{step.detail}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {/* The step changes are announced as they happen; the list itself is not a live region,
          so assistive technology reads one step rather than all five on every change. */}
      <p role="status" aria-live="polite" className="sr-only">
        {active ? `Step ${(activeIndex ?? 0) + 1} of ${steps.length}. ${active.title}. ${active.detail}` : ""}
      </p>

      {reducedMotion ? (
        <p className="text-meta text-ink-muted">
          The animated replay is off because your system asks for reduced motion. Every step of it is above.
        </p>
      ) : (
        <Button variant="secondary" size="sm" onClick={onPlay} disabled={playing}>
          {playing ? "Replaying…" : "Replay illustrative route"}
        </Button>
      )}
    </section>
  );
}
