import { Card, CardHeader } from "../../components/ui/Card";
import { formatPercent, formatUsd } from "../../lib/format";
import { cx } from "../../lib/cx";
import type { LiveSubmitResult } from "./types";
import { executedSplit, journeyStages, type JourneyStage, type StageState } from "./journeyStages";

/*
 * What the routing decision did, as five stages. Every value comes from the
 * API's decision (or the preview stand-in); see journeyStages.ts. This panel is
 * labelled as the backend result, to keep it apart from the illustrative globe.
 *
 * The five stages are shown only once a result exists. Routing is ONE atomic
 * decision, so before a submission there is nothing to track and the panel
 * explains what will be shown instead; while the request is running there is
 * exactly one thing happening, and the panel says just that. Five greyed-out
 * stages would suggest a multi-step settlement the engine does not have.
 */

// The marker is never the only signal: each state also has its own text in the detail line
// and its own screen-reader word, so colour carries nothing on its own.
const MARKER: Record<StageState, string> = {
  pending: "border-line bg-transparent",
  active: "border-paper-white bg-transparent",
  done: "border-status-success bg-status-success",
  blocked: "border-status-warning bg-status-warning",
  unknown: "border-status-warning bg-transparent",
};

const STATE_WORD: Record<StageState, string> = {
  pending: "not reached",
  active: "in progress",
  done: "done",
  blocked: "attention",
  unknown: "unknown",
};

function StageRow({ stage, last, index }: { stage: JourneyStage; last: boolean; index: number }) {
  const quiet = stage.state === "pending";
  return (
    // The five stages arrive together when the answer does, 50ms apart so they read as one list
    // resolving rather than five things appearing at once.
    <li className="animate-stage-in flex gap-3" style={{ animationDelay: `${index * 50}ms` }}>
      {/* The rail: a marker and the line down to the next stage. */}
      <div className="flex w-3 shrink-0 flex-col items-center pt-1">
        <span aria-hidden="true" className={cx("h-3 w-3 shrink-0 rounded-full border", MARKER[stage.state])} />
        {last ? null : <span aria-hidden="true" className="mt-1 w-px flex-1 bg-line-subtle" />}
      </div>
      <div className={cx("min-w-0", last ? "pb-0" : "pb-4")}>
        <p className={cx("text-ui font-medium", quiet ? "text-ink-muted" : "text-ink-body")}>
          {stage.label}
          <span className="sr-only"> — {STATE_WORD[stage.state]}</span>
        </p>
        {stage.detail ? <p className="mt-0.5 break-words text-meta text-ink-muted">{stage.detail}</p> : null}
      </div>
    </li>
  );
}

/**
 * The executed split across venues. One accent on the largest share; the rest
 * are neutral steps, so the leading venue reads first. Shares are executed
 * amounts, not requested ones.
 */
function SplitBar({ rows }: { rows: ReturnType<typeof executedSplit> }) {
  // One venue is not a split: the Allocations table already gives its amounts, and a
  // full-width bar reading "100%" only repeats them.
  if (rows.length < 2) return null;
  return (
    <div className="mt-5 border-t border-line-subtle pt-4">
      <p className="text-meta text-ink-muted">Executed split by venue — share of the executed amount</p>
      <div className="mt-2 flex h-2 w-full overflow-hidden rounded-pill bg-surface-panel" aria-hidden="true">
        {rows.map((r, i) => (
          <span
            key={r.bridgeUid}
            className={cx("h-full", i === 0 ? "bg-chart-mark" : i === 1 ? "bg-steel" : "bg-graphite")}
            style={{ width: `${r.share * 100}%` }}
          />
        ))}
      </div>
      <ul className="mt-3 space-y-1">
        {rows.map((r, i) => (
          <li key={r.bridgeUid} className="flex items-baseline justify-between gap-3 text-meta">
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={cx(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  i === 0 ? "bg-chart-mark" : i === 1 ? "bg-steel" : "bg-graphite",
                )}
              />
              <span className="truncate font-mono text-ink-secondary">{r.bridgeUid}</span>
            </span>
            <span className="shrink-0 tabular-nums text-ink-muted">
              {formatPercent(r.share)} · {formatUsd(r.executedUsd)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type JourneyTrackerProps = {
  status: "idle" | "submitting" | "done";
  result: LiveSubmitResult | null;
};

export function JourneyTracker({ status, result }: JourneyTrackerProps) {
  const decision = result?.kind === "routed" ? result.transaction.decision : null;

  // Nothing has been sent yet: explain what routing is, rather than pretending to track it.
  if (status !== "submitting" && !result) {
    return (
      <Card as="section" aria-label="Routing journey">
        <CardHeader title="Routing journey" description="What you will see once you submit." />
        <p className="text-ui text-ink-body">
          Routing is a single decision, not a transfer that travels. The engine checks the request against the
          feasibility rules, splits the amount across the corridor&apos;s venues and executes it against the
          liquidity each one has on the chosen date — all at once, server-side.
        </p>
        <p className="mt-3 text-ui text-ink-muted">
          When the answer comes back, this panel breaks that one decision down into its five parts: the request,
          the feasibility check, the venue allocation, the execution and the outcome. Nothing is shown until then.
        </p>
      </Card>
    );
  }

  // Exactly one thing is happening: the request is with the server.
  if (status === "submitting") {
    return (
      <Card as="section" aria-label="Routing journey">
        <CardHeader title="Routing journey" description="One request, in flight." />
        <p role="status" className="flex items-center gap-3 text-ui text-ink-body">
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
          />
          Sending the request and waiting for the routing decision.
        </p>
        <p className="mt-3 text-meta text-ink-muted">
          The breakdown appears once the backend answers. Nothing is retried automatically.
        </p>
      </Card>
    );
  }

  const stages = journeyStages(status, result);
  return (
    <Card as="section" aria-label="Routing journey">
      <CardHeader
        title="Routing journey"
        description="One routing decision, broken into its five parts. Every stage below comes from the backend result."
      />
      <ol>
        {stages.map((s, i) => (
          <StageRow key={s.id} stage={s} last={i === stages.length - 1} index={i} />
        ))}
      </ol>
      {decision ? <SplitBar rows={executedSplit(decision)} /> : null}
    </Card>
  );
}
