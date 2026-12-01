import type { ReactNode } from "react";
import { Card, CardHeader } from "../../../components/ui/Card";
import { Icon, type IconName } from "../../../../../components/ui/Icon";
import { cx } from "../../../../../lib/cx";
import { formatDateTime, formatPercent, formatUsd } from "../../../lib/format";
import type { TransactionDetailView } from "../../../../../features/transactions/detailTypes";
import { OutcomeBadge } from "../OutcomeBadge";

/**
 * How a step ended.
 * - "notReached": the record shows the step never happened (for example, nothing is allocated after a rejection).
 * - "unknown": the record cannot say. A failed call has no decision, so it does not establish whether the
 *   feasibility check ran, was allowed, or whether anything was allocated or executed.
 * - "stopped": where the transaction ended early: a danger tone for a failed call, a neutral one for a
 *   feasibility rejection, which is a valid routing result and not an error.
 */
type StepState = "done" | "warning" | "stopped" | "notReached" | "unknown";
type Tone = "danger" | "neutral";

type Step = {
  key: string;
  title: string;
  state: StepState;
  tone?: Tone;
  /** What happened, in words: never colour alone. */
  status: string;
  detail?: ReactNode;
};

const MARKER: Record<StepState, { icon: IconName | null; box: string }> = {
  done: { icon: "check", box: "border-status-success/70 text-status-success" },
  warning: { icon: "alert", box: "border-status-warning/70 text-status-warning" },
  stopped: { icon: "alert", box: "border-status-danger/70 text-status-danger" },
  notReached: { icon: null, box: "border-dashed border-line-control text-ink-muted" },
  unknown: { icon: "info", box: "border-dashed border-line-control text-ink-muted" },
};

const STOPPED_NEUTRAL = { icon: "close" as IconName, box: "border-line-control text-ink-secondary" };

/**
 * The journey of one transaction, read only from its stored record (TransactionDetailView): the request, the
 * feasibility check, the allocation, the execution and the outcome. Every word comes from a field of the
 * record. The record carries no per-step times, durations or intermediate processing events, so none are shown
 * or implied; the only time is the one the record has, when the transaction was created.
 */
export function buildJourney(detail: TransactionDetailView): Step[] {
  // A failed call has no decision. Even if a decision object were ever attached to a failed record, nothing from it
  // is shown: the status says the call failed, so no step after the request can be established.
  const decision = detail.outcome === "failed" ? null : detail.decision;
  const steps: Step[] = [
    {
      key: "requested",
      title: "Requested",
      state: "done",
      status: formatUsd(detail.amountUsd),
      detail: (
        <>
          <span>
            {detail.senderCountry} → {detail.receiverCountry}
          </span>
          <span className="block text-ink-muted">Created {formatDateTime(detail.createdAt)}</span>
        </>
      ),
    },
  ];

  if (!decision) {
    // No decision was recorded, so the record cannot say whether any of these steps ran or what they decided.
    const why = "No decision was recorded, so this is not established.";
    steps.push(
      { key: "feasibility", title: "Feasibility check", state: "unknown", status: "Not established", detail: why },
      { key: "allocation", title: "Allocation", state: "unknown", status: "Not established", detail: why },
      { key: "execution", title: "Execution", state: "unknown", status: "Not established", detail: why },
    );
  } else if (!decision.feasibility.allowed) {
    steps.push(
      {
        key: "feasibility",
        title: "Feasibility check",
        state: "stopped",
        tone: "neutral",
        status: "Not allowed",
        detail: decision.feasibility.reason ?? undefined,
      },
      { key: "allocation", title: "Allocation", state: "notReached", status: "Not reached", detail: "Nothing was allocated." },
      { key: "execution", title: "Execution", state: "notReached", status: "Not reached", detail: "Nothing was executed." },
    );
  } else {
    const allocations = decision.allocations;
    const { totals } = decision;
    steps.push({
      key: "feasibility",
      title: "Feasibility check",
      state: "done",
      status: "Allowed",
      detail: decision.feasibility.reason ?? undefined,
    });
    if (allocations.length === 0) {
      steps.push(
        { key: "allocation", title: "Allocation", state: "warning", status: "No allocations", detail: "The decision contains no allocations." },
        { key: "execution", title: "Execution", state: "notReached", status: "Not reached", detail: "Nothing to execute." },
      );
    } else {
      steps.push(
        {
          key: "allocation",
          title: "Allocation",
          state: "done",
          status: `${allocations.length} ${allocations.length === 1 ? "venue" : "venues"}`,
          detail: (
            <span className="font-mono text-meta">
              {allocations.map((a, i) => (
                <span key={a.bridgeUid} className="whitespace-nowrap">
                  {a.bridgeUid}
                  {i < allocations.length - 1 ? ", " : ""}
                </span>
              ))}
            </span>
          ),
        },
        {
          key: "execution",
          title: "Execution",
          state: totals.completed ? "done" : "warning",
          status: totals.completed ? "Executed in full" : "Executed in part",
          // Of the requested amount (the record's amountUsd), not totals.requestedUsd, which is only what the policy asked of the venues.
          detail: `${formatUsd(totals.executedUsd)} of ${formatUsd(detail.amountUsd)} (${formatPercent(totals.completionRatio)})`,
        },
      );
    }
  }

  steps.push({
    key: "outcome",
    title: "Outcome",
    state: detail.outcome === "completed" ? "done" : detail.outcome === "partial" ? "warning" : "stopped",
    tone: detail.outcome === "failed" ? "danger" : "neutral",
    status: "",
    detail: (
      <>
        <OutcomeBadge outcome={detail.outcome} />
        {detail.outcome === "failed" ? <span className="mt-1 block">The routing call failed.</span> : null}
      </>
    ),
  });
  return steps;
}

function Marker({ step }: { step: Step }) {
  const m = step.state === "stopped" && step.tone === "neutral" ? STOPPED_NEUTRAL : MARKER[step.state];
  return (
    <span
      aria-hidden="true"
      className={cx("relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-pill border bg-surface-card", m.box)}
    >
      {m.icon ? <Icon name={m.icon} size={16} /> : null}
    </span>
  );
}

/** The five steps of a transaction, as an ordered list: marker, step name, what happened, and the detail. */
export function JourneyTimeline({ detail }: { detail: TransactionDetailView }) {
  const steps = buildJourney(detail);
  return (
    <Card aria-label="Journey">
      <CardHeader
        title="Journey"
        description="Built from this transaction's stored record. The record has no per-step times, so none are shown."
      />
      <ol className="grid grid-cols-1 gap-6 lg:grid-cols-5 lg:gap-4">
        {steps.map((step, index) => (
          <li
            key={step.key}
            className={cx(
              "relative flex gap-3 lg:flex-col lg:gap-3",
              // The connector between markers; dashed once the journey has ended early.
              index < steps.length - 1 &&
                "after:absolute after:left-4 after:top-8 after:h-[calc(100%+1.5rem-2rem)] after:w-px after:bg-line lg:after:left-10 lg:after:top-4 lg:after:h-px lg:after:w-[calc(100%-2.5rem)]",
              (step.state === "notReached" || step.state === "unknown") && "after:opacity-40",
            )}
          >
            <Marker step={step} />
            <div className="min-w-0 space-y-1 text-ui">
              <p className="eyebrow">{step.title}</p>
              {step.status ? (
                <p className={cx("font-medium", step.state === "notReached" || step.state === "unknown" ? "text-ink-muted" : "text-ink-primary")}>
                  {step.status}
                </p>
              ) : null}
              {step.detail ? <div className="text-ink-secondary">{step.detail}</div> : null}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
