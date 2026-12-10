import { MandatoryLabel } from "../../../components/labels/MandatoryLabel";
import { MeterBar } from "../../../components/ui/MeterBar";
import { Card, CardHeader } from "../../../components/ui/Card";
import { DescriptionList } from "../../../components/ui/DescriptionList";
import { Notice } from "../../../components/ui/Notice";
import { Stat } from "../../../components/ui/Stat";
import { formatCorridor, formatDate, formatDateTime } from "../../../lib/format";
import type { TransactionDetailView } from "../detailTypes";
import { OutcomeBadge } from "../OutcomeBadge";
import { PolicyCell } from "../PolicyCell";
import { STATE_MODE_NAMES, type Outcome } from "../types";
import { Dash, orDash } from "./dash";
import { JourneyTimeline } from "./JourneyTimeline";
import { detailCompletionText } from "./detailCompletionText";
import { formatTransactionUsd, isTransactionAmount } from "../transactionAmounts";

const OUTCOME_TEXT: Record<Outcome, string> = {
  completed: "The recorded simulation outcome is completed.",
  partial: "The recorded simulation outcome is partial.",
  rejected: "Not allowed by the feasibility rules. This is a valid routing result, not an error.",
  failed: "The routing call failed, so there is no decision.",
};

/** Business outcomes are explained plainly; only a failed call is shown as a failure. */
function OutcomeNotice({ detail, completion }: { detail: TransactionDetailView; completion: string | null }) {
  const decision = detail.decision;
  if (detail.outcome === "failed") {
    return (
      <Notice tone="danger" title="Routing failed">
        <p>This transaction was saved, but the routing call did not complete, so there is no decision.</p>
        <p className="mt-2">
          Code: <code className="text-ink-body">{detail.failure?.code ?? "—"}</code>
        </p>
        <p>Message: {orDash(detail.failure?.message)}</p>
      </Notice>
    );
  }
  if (detail.outcome === "rejected") {
    return (
      <Notice title="Rejected by the feasibility rules">
        <p>{orDash(decision?.feasibility.reason)}</p>
        <p className="mt-1">This is a valid routing result, not an error. Nothing was allocated.</p>
      </Notice>
    );
  }
  if ((detail.outcome === "completed" || detail.outcome === "partial") && completion === null) {
    return <Notice tone="warning" title="Completion unavailable">The recorded amounts or completion rate could not be verified.</Notice>;
  }
  if (detail.outcome === "partial" && decision && completion !== null) {
    return (
      <Notice tone="warning" title="Partially completed">
        {completion} of the amount was executed;{" "}
        {formatTransactionUsd(decision.totals.unroutedAmountBasedUsd)} is unrouted. This is a routing result, not an error.
      </Notice>
    );
  }
  return null;
}

/** Outcome notice, the three amounts, and the transaction's own details. */
export function DetailOverview({ detail }: { detail: TransactionDetailView }) {
  const totals = detail.decision?.totals ?? null;
  const completion = detailCompletionText(detail.amountUsd, totals);

  return (
    <>
      <OutcomeNotice detail={detail} completion={completion} />

      <Card aria-label="Amounts">
        {/* Money is champagne; the share bar below is a plain proportion of the same two figures. */}
        <div className="grid grid-cols-3 gap-8">
          <Stat size="sm" variant={isTransactionAmount(detail.amountUsd) ? "financial" : "default"} label="Requested" value={formatTransactionUsd(detail.amountUsd)} />
          <Stat size="sm" variant={isTransactionAmount(totals?.executedUsd) ? "financial" : "default"} label="Executed" value={totals ? formatTransactionUsd(totals.executedUsd) : "—"} />
          <Stat
            size="sm"
            variant={isTransactionAmount(totals?.unroutedAmountBasedUsd) ? "financial" : "default"}
            label="Unrouted"
            value={totals ? formatTransactionUsd(totals.unroutedAmountBasedUsd) : "—"}
            meta={<span className="text-meta text-ink-muted">Requested amount minus executed</span>}
          />
        </div>
        {totals && completion !== null ? (
          <div className="mt-6 border-t border-line-subtle pt-5">
            <MeterBar
              label="Executed share of the requested amount"
              value={totals.executedUsd}
              max={detail.amountUsd}
              valueText={completion}
              tone="champagne"
            />
          </div>
        ) : null}
      </Card>

      <JourneyTimeline detail={detail} />

      <Card aria-label="Transaction">
        <CardHeader title="Transaction" />
        <DescriptionList
          items={[
            { term: "Transaction ID", detail: <span className="break-all font-mono text-meta">{detail.id}</span> },
            {
              term: "Status",
              detail: (
                <span className="inline-flex flex-wrap items-center gap-3">
                  {(detail.outcome === "completed" || detail.outcome === "partial") && completion === null ? (
                    <span className="text-ink-muted">Completion outcome unavailable</span>
                  ) : (
                    <>
                      <OutcomeBadge outcome={detail.outcome} />
                      <span className="text-ink-muted">{OUTCOME_TEXT[detail.outcome]}</span>
                    </>
                  )}
                </span>
              ),
            },
            { term: "Created", detail: formatDateTime(detail.createdAt) },
            { term: "Corridor", detail: detail.corridor ? formatCorridor(detail.corridor) : orDash(null) },
            { term: "Source", detail: orDash(detail.senderCountry) },
            { term: "Destination", detail: orDash(detail.receiverCountry) },
            {
              term: "Policy",
              // A failed transaction from the API has no policy of its own to show.
              detail: detail.policy ? <PolicyCell policy={detail.policy} tier={detail.policyTier} /> : orDash(null),
            },
            {
              term: "State",
              detail: detail.stateMode ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span>
                    {STATE_MODE_NAMES[detail.stateMode] ?? detail.stateMode}, {formatDate(detail.simulationDate)}
                  </span>
                  {detail.stateMode === "explicit" ? <MandatoryLabel kind="userSuppliedState" /> : null}
                </span>
              ) : (
                // No state mode on a failed transaction: "—", and the simulation date it did have.
                <span className="inline-flex flex-wrap items-center gap-2">
                  <Dash />
                  <span className="text-ink-muted">Simulation date {formatDate(detail.simulationDate)}</span>
                </span>
              ),
            },
            { term: "Client reference", detail: orDash(detail.clientReference) },
          ]}
        />
      </Card>
    </>
  );
}
