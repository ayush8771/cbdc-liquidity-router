import type { CSSProperties, ReactNode } from "react";
import { Dash, orDash } from "../../features/transactions/detail/dash";
import type { TransactionDetailView } from "../../features/transactions/detailTypes";
import { STATE_MODE_NAMES } from "../../features/transactions/types";
import { formatDate, formatDateTime, formatPercent, formatUsd } from "../vendor/lib/format";
import { Card } from "../shared/ui/card";
import { MandatoryLabel, ProvenanceChip, PolicyCell } from "../shared/ui/badge";

/** The contract's data-source tags, said in words a reader can use. Nothing here is a live feed. */
export const SOURCE_WORDS: Record<string, string> = {
  real_static_bridge: "Anchored to real corridor data",
  synthetic_bridge_expansion: "Modelled venue",
  synthetic_no_real_anchor: "Modelled, no real anchor",
};

/** One metadata row. It is revealed by a wipe from the left; `k` orders the rows. */
function MetaRow({ k, term, children }: { k: number; term: string; children: ReactNode }) {
  return (
    <div className="td-wipe grid grid-cols-[8.5rem_1fr] gap-4 border-b border-line-subtle py-3 text-ui last:border-b-0" data-now="true" style={{ "--k": k } as CSSProperties}>
      <dt className="text-ink-muted">{term}</dt>
      <dd className="min-w-0 text-ink-body">{children}</dd>
    </div>
  );
}

function Panel({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card aria-label={title} as="section" className="p-6">
      <div className="mb-5 space-y-1">
        <h2 className="text-body-sm font-medium text-ink-primary">{title}</h2>
        {description ? <p className="text-ui text-ink-muted">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}

/** The three amounts, with a ledger bar of the same two figures. Money is champagne; nothing counts up. */
export function SummaryPanel({ detail }: { detail: TransactionDetailView }) {
  const totals = detail.decision && detail.outcome !== "failed" ? detail.decision.totals : null;
  const exec = totals ? Math.min(1, Math.max(0, totals.executedUsd / (detail.amountUsd || 1))) : 0;
  const fig = (label: string, value: ReactNode, k: number, note?: string) => (
    <div key={label} className="td-wipe space-y-1.5" data-now="true" style={{ "--k": k } as CSSProperties}>
      <p className="text-ui text-ink-muted">{label}</p>
      <p className="font-serif-display text-title leading-none whitespace-nowrap">{value}</p>
      {note ? <p className="text-meta text-ink-muted">{note}</p> : null}
    </div>
  );
  return (
    <Card aria-label="Summary" as="section" className="p-6">
      <div className="grid items-center gap-x-12 gap-y-6 xl:grid-cols-[auto_minmax(0,1fr)]">
      <div className="grid grid-cols-3 gap-8">
        {fig("Requested", <span className="text-copper tabular-nums">{formatUsd(detail.amountUsd)}</span>, 0)}
        {fig("Executed", totals ? <span className="text-copper tabular-nums">{formatUsd(totals.executedUsd)}</span> : <span className="text-ink-muted"><Dash /></span>, 1)}
        {fig("Unrouted", totals ? <span className="text-copper tabular-nums">{formatUsd(totals.unroutedAmountBasedUsd)}</span> : <span className="text-ink-muted"><Dash /></span>, 2, "Requested amount minus executed")}
      </div>
      {totals ? (
        <div className="space-y-2 border-t border-line-subtle pt-5 xl:border-l xl:border-t-0 xl:pl-12 xl:pt-0">
          <div className="flex items-baseline justify-between gap-3 text-ui">
            <span className="text-ink-muted">Executed share of the requested amount</span>
            <span className="font-semibold tabular-nums text-ink-primary">{formatPercent(totals.completionRatio)}</span>
          </div>
          <div
            role="meter"
            aria-label="Executed share of the requested amount"
            aria-valuemin={0}
            aria-valuemax={detail.amountUsd}
            aria-valuenow={totals.executedUsd}
            aria-valuetext={formatPercent(totals.completionRatio)}
            className="flex h-3 w-full overflow-hidden rounded-[4px] bg-surface-floating"
          >
            <span className="td-wipe block h-full bg-copper" data-now="true" style={{ width: `${exec * 100}%`, "--k": 3 } as CSSProperties} />
            <span
              aria-hidden="true"
              className="block h-full flex-1"
              style={{ backgroundImage: "repeating-linear-gradient(135deg, rgb(var(--c-fog) / 0.55) 0 2px, transparent 2px 6px)" }}
            />
          </div>
          <p className="text-meta text-ink-muted">Champagne is executed; the hatched part is unrouted.</p>
        </div>
      ) : (
        <p className="border-t border-line-subtle pt-5 text-ui text-ink-muted xl:border-l xl:border-t-0 xl:pl-12 xl:pt-0">No decision was recorded, so nothing is shown as executed or unrouted.</p>
      )}
      </div>
    </Card>
  );
}

/** Where this record comes from and what it carries: the labels, the identifiers and the data-source tags. */
export function ProvenancePanel({ detail }: { detail: TransactionDetailView }) {
  const decision = detail.outcome === "failed" ? null : detail.decision;
  let k = 0;
  return (
    <Panel title="Provenance" description="The labels this record must carry, and the identifiers it was stored under.">
      <dl>
        <MetaRow k={k++} term="Record source">
          <span className="inline-flex flex-wrap items-center gap-2">
            <ProvenanceChip label="Preview data" caution />
            <span className="text-ink-muted">Illustrative, not from the API</span>
          </span>
        </MetaRow>
        <MetaRow k={k++} term="Values">
          <MandatoryLabel kind="simulated" />
        </MetaRow>
        <MetaRow k={k++} term="Transaction ID">
          <span className="break-all font-mono text-meta">{detail.id}</span>
        </MetaRow>
        <MetaRow k={k++} term="Created">
          {formatDateTime(detail.createdAt)}
        </MetaRow>
        <MetaRow k={k++} term="State">
          {detail.stateMode ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span>
                {STATE_MODE_NAMES[detail.stateMode] ?? detail.stateMode}, {formatDate(detail.simulationDate)}
              </span>
              {detail.stateMode === "explicit" ? <MandatoryLabel kind="userSuppliedState" /> : null}
            </span>
          ) : (
            <span className="inline-flex flex-wrap items-center gap-2">
              <Dash />
              <span className="text-ink-muted">Simulation date {formatDate(detail.simulationDate)}</span>
            </span>
          )}
        </MetaRow>
        <MetaRow k={k++} term="Policy">
          {detail.policy ? <PolicyCell policy={detail.policy} tier={detail.policyTier} /> : <Dash />}
        </MetaRow>
        <MetaRow k={k++} term="Client reference">
          {orDash(detail.clientReference)}
        </MetaRow>
        <MetaRow k={k++} term="Decision ID">
          {decision?.decisionId ? <span className="break-all font-mono text-meta">{decision.decisionId}</span> : <Dash />}
        </MetaRow>
        <MetaRow k={k++} term="Knowledge version">
          {orDash(decision?.feasibility.knowledgeVersion)}
        </MetaRow>
        <MetaRow k={k} term="Venue sources">
          {decision && decision.allocations.length > 0 ? (
            <ul className="space-y-2">
              {decision.allocations.map((a, i) => (
                <li key={a.bridgeUid} className="flex flex-wrap items-center gap-2">
                  <span className="text-meta text-ink-secondary">Venue {i + 1}</span>
                  {a.dataSourceTag === "synthetic_bridge_expansion" ? <MandatoryLabel kind="syntheticVenue" /> : <span className="text-meta text-ink-muted">{SOURCE_WORDS[a.dataSourceTag] ?? "Modelled venue"}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <Dash />
          )}
        </MetaRow>
      </dl>
    </Panel>
  );
}

/*
 * The venue split, under the provenance panel: how the decision divided this one transaction, venue by venue.
 * Every figure is read straight off decision.allocations — nothing is estimated, and venues are named by their
 * position in the decision rather than by their raw bridge id. It fills the column that used to end early
 * beside a long lifecycle.
 */
export function VenueSplit({ detail }: { detail: TransactionDetailView }) {
  const decision = detail.outcome === "failed" ? null : detail.decision;
  const allocations = decision?.allocations ?? [];
  if (allocations.length === 0) {
    return (
      <Panel title="Venue split" description="How the decision divided the amount between the corridor's venues.">
        <p className="text-ui text-ink-muted">No allocation was recorded for this transaction, so there is nothing to divide.</p>
      </Panel>
    );
  }

  const widest = allocations.reduce((m, a) => Math.max(m, a.amountRequestedUsd), 0) || 1;

  return (
    <Panel title="Venue split" description="How the decision divided the amount. Champagne is executed; the hatched part was asked for but not executed.">
      <ul className="space-y-5">
        {allocations.map((a, i) => {
          const width = (a.amountRequestedUsd / widest) * 100;
          const executedShare = a.amountRequestedUsd > 0 ? Math.min(1, a.amountExecutedUsd / a.amountRequestedUsd) : 0;
          return (
            <li key={a.bridgeUid} className="td-wipe space-y-2" data-now="true" style={{ "--k": i } as CSSProperties}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="text-ui text-ink-body">
                  Venue {i + 1}
                  <span className="ml-2 text-meta text-ink-muted">{formatPercent(a.feePct)} fee</span>
                </p>
                <p className="text-ui font-medium tabular-nums text-copper">{formatUsd(a.amountExecutedUsd)}</p>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-[3px] bg-surface-floating" style={{ width: `${Math.max(width, 4).toFixed(1)}%` }}>
                <span className="block h-full bg-copper" style={{ width: `${(executedShare * 100).toFixed(1)}%` }} />
                <span
                  aria-hidden="true"
                  className="block h-full flex-1"
                  style={{ backgroundImage: "repeating-linear-gradient(135deg, rgb(var(--c-fog) / 0.55) 0 2px, transparent 2px 6px)" }}
                />
              </div>
              <p className="text-meta text-ink-muted">
                Asked for <span className="tabular-nums text-ink-secondary">{formatUsd(a.amountRequestedUsd)}</span> · {formatPercent(a.shareRequested)} of the amount ·{" "}
                {SOURCE_WORDS[a.dataSourceTag] ?? "Modelled venue"}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 border-t border-line-subtle pt-4 text-meta text-ink-muted">
        A venue executes less than it was asked for when the liquidity of the state on the day runs out. These are preview values, not a live result.
      </p>
    </Panel>
  );
}
