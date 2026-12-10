import type { HTMLAttributes } from "react";
import { Card, CardHeader } from "../../components/ui/Card";
import { formatCount, formatPercent } from "../../lib/format";
import { SEGMENT_NAME, StackedBar, Swatch, type BarSegments, type SegmentKind } from "./OutcomeBars";
import type { Composition } from "./outcomes";

/** The outcome mix as the lower part of a band the caller frames (see KpiOverview `embedded`): no frame of its own. */
function EmbeddedFrame({ children, ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <section className="bg-surface-card p-6" {...rest}>
      {children}
    </section>
  );
}

type Part = { kind: SegmentKind; label: string; value: number };

function partsOf(c: Composition): Part[] {
  const allowed: Part[] =
    c.completed !== null && c.partial !== null
      ? [
          { kind: "completed", label: SEGMENT_NAME.completed, value: c.completed },
          { kind: "partial", label: SEGMENT_NAME.partial, value: c.partial },
        ]
      : // The split is not established: one segment for "allowed", named for what it is.
        [{ kind: "allowed", label: SEGMENT_NAME.allowed, value: c.allowed }];
  return [...allowed, { kind: "notAllowed", label: SEGMENT_NAME.notAllowed, value: c.notAllowed }, { kind: "failed", label: SEGMENT_NAME.failed, value: c.failed }];
}

/**
 * How every transaction in the window ended, as one stacked bar of the summary's own totals:
 * allowed (completed or partial) + not allowed by the feasibility rules + call failed = all transactions.
 * The completed/partial split is shown only when the policy and corridor groupings reconcile.
 * Rendered only when the totals add up (see compositionOf); otherwise nothing is drawn.
 */
export function OutcomeMix({ composition, embedded = false }: { composition: Composition; embedded?: boolean }) {
  const parts = partsOf(composition);
  const segments: BarSegments = parts.map((p) => ({ kind: p.kind, value: p.value }));
  const summary = parts.map((p) => `${p.label} ${formatCount(p.value)}`).join(", ");
  const split = composition.completed !== null;

  const Frame = embedded ? EmbeddedFrame : Card;
  return (
    <Frame aria-label="Outcome mix">
      <CardHeader
        title="Outcome mix"
        description="How the transactions in this window ended."
        actions={
          split ? (
            // The band's lead figure: completed as a share of every transaction, the same value as the Completed row below.
            <div className="text-right">
              <p className="font-serif-display text-heading-sm text-ink-primary">
                {formatPercent((composition.completed ?? 0) / composition.transactions)}
              </p>
              <p className="text-ui text-ink-muted">of all transactions completed</p>
            </div>
          ) : undefined
        }
      />
      <div role="img" aria-label={`${formatCount(composition.transactions)} transactions: ${summary}.`}>
        <StackedBar total={composition.transactions} max={composition.transactions} segments={segments} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-8 gap-y-4 xl:grid-cols-4">
        {parts.map((p) => (
          <div key={p.kind} className="space-y-1">
            <dt className="flex items-center gap-2 text-ui text-ink-muted">
              <Swatch kind={p.kind} />
              {p.label}
            </dt>
            <dd className="flex items-baseline gap-2">
              <span className="text-body-sm font-medium tabular-nums text-ink-primary">{formatCount(p.value)}</span>
              <span className="text-meta text-ink-muted">{formatPercent(p.value / composition.transactions)}</span>
            </dd>
          </div>
        ))}
      </dl>
      {split ? (
        <p className="mt-5 border-t border-line-subtle pt-4 text-meta text-ink-muted">
          Completed and partial are worked out from each policy and corridor using their completion rates and allowed decisions.
        </p>
      ) : null}
    </Frame>
  );
}
