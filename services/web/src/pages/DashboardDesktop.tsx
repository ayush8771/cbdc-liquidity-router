import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useDataMode } from "../api/dataMode";
import { useApiQuery } from "../api/useApiQuery";
import { useAuth } from "../auth/AuthContext";
import { MandatoryLabel } from "../components/labels/MandatoryLabel";
import { Button, ButtonLink } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { ErrorState } from "../components/ui/ErrorState";
import { LoadingState } from "../components/ui/LoadingState";
import { Notice } from "../components/ui/Notice";
import { StatusIndicator } from "../components/ui/StatusIndicator";
import { CorridorRows } from "../features/dashboard/CorridorRows";
import {
  describeDashboardError,
  fetchDashboardSummary,
  fetchRecentTransactions,
  toDashboardApiQuery,
} from "../features/dashboard/dashboardApi";
import { DashboardAside } from "../features/dashboard/DashboardAside";
import { DashboardFilters } from "../features/dashboard/DashboardFilters";
import {
  describeWindow,
  hasDashboardFilters,
  readDashboardParams,
  toWindow,
  writeDashboardParams,
  type DashboardFilters as Filters,
} from "../features/dashboard/dashboardQuery";
import { PolicyMetricsTable } from "../features/dashboard/PolicyMetricsTable";
import { allowedRoutedTotal, WindowComposition } from "../features/dashboard/WindowComposition";
import { ObservationsSection } from "../features/observations/ObservationPanel";
import { describeHistoryError } from "../features/transactions/historyApi";
import { TransactionList } from "../features/transactions/TransactionList";
import { formatCount } from "../lib/format";
import { NO_LIQUIDITY_CARRY_OVER } from "../lib/labels";
import { useMediaQuery } from "../lib/useMediaQuery";
import { PREVIEW_TRANSACTIONS } from "../preview/previewData";
import { queryPreviewDashboard } from "../preview/previewDashboard";
import { PreviewNotice } from "../preview/PreviewNotice";
import { usePreviewState } from "../preview/usePreviewState";
import type { DashboardSummaryView } from "../features/dashboard/summaryTypes";

// Recent activity is the history list, newest first (contract §3.3 default sort). It does not come from the summary.
const RECENT_COUNT = 5;

/**
 * A register label, kept for the pages that still use one.
 */
export function SectionLabel({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="eyebrow -mb-4">
      {children}
    </h2>
  );
}

/**
 * A titled band of the page: heading, what it counts, and an optional label or
 * action on the right. The rule under the heading is the section's own edge,
 * so the page reads as one document rather than a stack of cards.
 */
function Section({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 max-w-2xl space-y-1.5">
          <h2 className="font-serif-display text-title text-ink-primary">{title}</h2>
          {description ? <p className="text-ui text-ink-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * The page's one h1: the window's headline fact, then the sentence that keeps
 * routed, allowed routed, rejected and failed apart. Every number in it is a
 * figure the API returned (arch §5.3); none is divided or ranked.
 */
function Lede({ summary, allowedRouted, empty, filtered }: { summary: DashboardSummaryView | null; allowedRouted: number; empty: boolean; filtered: boolean }) {
  const window = summary ? describeWindow(summary.window) : null;
  const eyebrow = window ? `Routing decisions · ${window}` : "Overview";

  let title: ReactNode = "Dashboard";
  let stand: ReactNode = "Aggregates over stored routing decisions, by policy and corridor.";

  if (summary && empty) {
    title = filtered ? "No transactions in this window." : "No transactions yet.";
    stand = filtered
      ? "The filters resolved to a window that holds no stored routing decisions. Nothing has been changed for you — widen the date range, drop a filter, or simulate a transfer to put a decision in the record."
      : "Routed transactions and their outcomes will be summarised here once a transfer has been simulated.";
  } else if (summary) {
    const { transactions, routed, failed, rejectedByFeasibility } = summary.totals;
    title = (
      <>
        <em className="font-serif-display not-italic text-accent">
          {formatCount(routed)} of {formatCount(transactions)}
        </em>{" "}
        transactions returned a routing decision.
      </>
    );
    stand = (
      <>
        Aggregates over stored routing decisions, by policy and corridor.{" "}
        <strong className="font-medium text-ink-secondary">{formatCount(rejectedByFeasibility)}</strong> of those{" "}
        {formatCount(routed)} decisions {rejectedByFeasibility === 1 ? "was" : "were"} rejected by the feasibility
        rules, leaving{" "}
        <strong className="font-medium text-ink-secondary">{formatCount(allowedRouted)} allowed routed decisions</strong>{" "}
        as the denominator of every completion rate and mean below. The remaining{" "}
        <strong className="font-medium text-ink-secondary">{formatCount(failed)}</strong>{" "}
        {failed === 1 ? "transaction failed" : "transactions failed"} after validation and{" "}
        {failed === 1 ? "has" : "have"} no corridor.
      </>
    );
  }

  return (
    <header className="max-w-3xl space-y-4">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="font-serif-display text-title text-ink-primary sm:text-heading-sm">{title}</h1>
      <p className="text-body-sm font-light leading-relaxed text-ink-muted">{stand}</p>
    </header>
  );
}

/**
 * The summary with nothing in it. Which of the two it is matters: an empty
 * window is a filter the reader can widen, an empty database is a transfer
 * they have yet to simulate, so each gets its own line and its own action.
 *
 * It replaces the composition bar only. The sections below it stay, with their
 * own empty rows, and Recent transactions keeps showing the unfiltered history:
 * the filters apply to the summary, so an empty window must not look as though
 * it emptied the record.
 */
function EmptyWindow({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <section
      aria-label="No results"
      className="flex flex-col gap-6 rounded-card border border-line-subtle bg-surface-card p-6 sm:p-7 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="max-w-xl space-y-2">
        <h3 className="text-body-sm text-ink-primary">{filtered ? "This window is empty" : "Nothing to summarise yet"}</h3>
        <p className="text-ui text-ink-muted">
          {filtered
            ? "No transaction in the selected window returned a routing decision, and none failed. Totals, corridors and policy metrics have nothing to summarise, so they are not shown rather than shown as zero."
            : "Once a transfer has been simulated, its routing decision is summarised here by policy and corridor."}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-3">
        {filtered ? (
          <Button variant="secondary" onClick={onClear}>
            Clear filters
          </Button>
        ) : null}
        <ButtonLink to="/transactions/new" variant="primary">
          Simulate a transfer
        </ButtonLink>
      </div>
    </section>
  );
}

/**
 * The dashboard, at every width.
 *
 * Filters live in the URL under the contract's query names
 * (readDashboardParams) and are sent to GET /api/v1/dashboard/summary. A
 * filter that can't be applied blocks the summary: no request is made and
 * nothing is corrected for the user.
 *
 * Data mode (src/api/dataMode.ts): live by default, through the signed-in
 * session's API client. The summary and the recent transactions (the first
 * page of GET /api/v1/transactions) are two separate requests with their own
 * loading and error states, so one failing never hides the other — and the
 * summary's filters never touch the recent list. In preview mode
 * (VITE_API_MODE=preview) it shows the illustrative preview data instead and
 * never calls the API; only then do ?state=loading, ?state=empty and
 * ?state=error apply.
 *
 * Layout: from 1280px the reference column stands beside the page; below that
 * it becomes a band under it, and the tables stack into labelled rows.
 */
export function DashboardDesktop() {
  // D-24 keeps the observation panel to 1024px and up; nothing else depends on this.
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const live = useDataMode() === "live";
  const { api } = useAuth();
  const [params, setParams] = useSearchParams();
  const { state: previewState, clear } = usePreviewState();
  const state = live ? "ready" : previewState;
  const { filters, problems } = readDashboardParams(params);
  const hasProblems = Object.keys(problems).length > 0;

  // Live data: two independent requests.
  const summaryQuery = useApiQuery(
    JSON.stringify(toDashboardApiQuery(filters)),
    () => fetchDashboardSummary(api, filters),
    live && !hasProblems,
  );
  const recentQuery = useApiQuery(`recent:${RECENT_COUNT}`, () => fetchRecentTransactions(api, RECENT_COUNT), live && !hasProblems);

  const previewEmpty = state === "empty";

  // A filter that can't be applied blocks the summary: nothing is corrected for the user.
  const loaded = live
    ? summaryQuery.status === "success"
      ? summaryQuery.data
      : null
    : hasProblems
      ? null
      : queryPreviewDashboard({ corridor: filters.corridor, policy: filters.policy, window: toWindow(filters) });

  // ?state=empty is the preview of an empty window, so every figure it shows
  // must be the zero that window would return, not the populated preview data.
  const summary =
    previewEmpty && loaded
      ? { ...loaded, totals: { transactions: 0, routed: 0, failed: 0, rejectedByFeasibility: 0 }, byPolicy: [], byCorridor: [] }
      : loaded;
  const summaryLoading = live && !hasProblems && summaryQuery.status === "loading";
  const summaryFailure = live && !hasProblems && summaryQuery.status === "error" ? describeDashboardError(summaryQuery.error) : null;

  const update = (next: Filters) => {
    const nextParams = writeDashboardParams(next);
    const previewParam = params.get("state");
    if (previewParam) nextParams.set("state", previewParam);
    setParams(nextParams);
  };

  const filtersActive = hasDashboardFilters(filters);
  const isEmpty = previewEmpty || (summary !== null && summary.totals.transactions === 0);
  const allowedRouted = summary ? allowedRoutedTotal(summary) : 0;
  const recent = PREVIEW_TRANSACTIONS.slice(0, RECENT_COUNT);
  // The sections below the summary show whenever no bad filter blocks the page.
  // They are not emptied by an empty window: the corridors and policy sections
  // say so themselves, and the recent list was never filtered to begin with.
  const showTail = live ? !hasProblems : state !== "error" && !hasProblems;
  const recentFailure = live && recentQuery.status === "error" ? describeHistoryError(recentQuery.error) : null;
  const blocked = hasProblems || state === "error" || summaryFailure !== null;

  const summaryArea = hasProblems ? (
    <Notice tone="warning" title="The summary isn't shown">
      A filter can&apos;t be applied. Fix the highlighted filters; nothing has been changed for you.
    </Notice>
  ) : summaryFailure && summaryQuery.status === "error" ? (
    <Card padded={false}>
      <ErrorState
        title="Couldn't load the dashboard"
        message={
          <>
            <p>{summaryFailure.message}</p>
            {summaryFailure.details.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-left">
                {summaryFailure.details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            ) : null}
          </>
        }
        reference={summaryFailure.reference}
        action={
          summaryFailure.canRetry ? (
            <Button variant="secondary" onClick={summaryQuery.retry}>
              Try again
            </Button>
          ) : undefined
        }
      />
    </Card>
  ) : state === "error" ? (
    <Card padded={false}>
      <ErrorState
        title="Couldn't load the dashboard"
        message="This is the preview of an error. With the live API, the server's message appears here."
        reference="preview"
        action={
          <Button variant="secondary" onClick={clear}>
            Try again
          </Button>
        }
      />
    </Card>
  ) : state === "loading" || summaryLoading ? (
    <LoadingState label="Loading dashboard" rows={3} />
  ) : !summary ? null : isEmpty ? (
    <EmptyWindow filtered={filtersActive && !previewEmpty} onClear={() => update({})} />
  ) : (
    <WindowComposition totals={summary.totals} allowedRouted={allowedRouted} />
  );

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_16rem] xl:items-start xl:gap-12">
      <div className="min-w-0 space-y-10">
        {/* The run's context sits on one line above everything: where the data
            comes from, the two labels that qualify every figure below, and the
            one action the page leads to. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3 border-b border-line-subtle pb-6">
          <p className="eyebrow mr-auto">Overview</p>
          <StatusIndicator tone={live ? "success" : "neutral"} label={live ? "Live data" : "Not connected"} />
          <MandatoryLabel kind="simulated" />
          <MandatoryLabel kind="placeholderWeights" />
          <ButtonLink to="/transactions/new" variant="primary" size="sm">
            Simulate a transfer
          </ButtonLink>
        </div>

        {live ? null : <PreviewNotice />}

        {/* A control row, not the page's centrepiece: no card, no title, and
            the window the filters resolved to closes the row. */}
        <DashboardFilters
          filters={filters}
          problems={problems}
          onChange={update}
          trailing={
            // A long window reads on two lines rather than pushing the page sideways on a phone.
            summary ? (
              <p className="flex flex-wrap items-baseline gap-x-2 text-ui text-ink-secondary xl:flex-nowrap xl:whitespace-nowrap">
                <span className="eyebrow">Window</span>
                <span data-testid="window">{describeWindow(summary.window)}</span>
              </p>
            ) : null
          }
        />

        <Lede summary={blocked ? null : summary} allowedRouted={allowedRouted} empty={isEmpty} filtered={filtersActive && !previewEmpty} />

        {summaryArea}

        {showTail ? (
          <>
            <Section
              title="Corridors"
              description="Routed decisions per corridor, with completion over that corridor's allowed routed decisions. A failed transaction has no corridor, so it appears in no row."
              actions={
                summary && summary.byCorridor.length > 0 ? (
                  <span className="text-meta text-ink-muted">
                    {formatCount(summary.byCorridor.length)} {summary.byCorridor.length === 1 ? "corridor" : "corridors"}
                  </span>
                ) : null
              }
            >
              <CorridorRows rows={summary?.byCorridor ?? []} />
            </Section>

            <Section
              title="Policy metrics"
              description="Requests counts every transaction that asked for the policy, failed and rejected ones included. Allowed routed is the denominator of the completion rate and of every mean."
              actions={<MandatoryLabel kind="placeholderWeights" />}
            >
              <PolicyMetricsTable rows={summary?.byPolicy ?? []} />
              <div className="mt-5 max-w-3xl space-y-2 border-t border-line-subtle pt-4 text-meta text-ink-muted">
                <p>
                  <strong className="font-medium text-ink-secondary">Requests</strong> counts every transaction that
                  asked for the policy, failed and rejected ones included.{" "}
                  <strong className="font-medium text-ink-secondary">Allowed routed</strong> counts routed decisions the
                  feasibility rules allowed: it is the denominator of the completion rate and of every mean.
                </p>
                {live ? (
                  <p>
                    A dash means the value isn&apos;t available — never zero. Reward, latency and risk use placeholder
                    weights: the table is not a ranking.
                  </p>
                ) : (
                  <p>
                    A dash means the value isn&apos;t available — never zero. The preview data has no fee cost, reward,
                    latency or risk values, so those four columns stay empty here. Reward, latency and risk use
                    placeholder weights: the table is not a ranking.
                  </p>
                )}
              </div>
            </Section>

            <Section
              title="Recent transactions"
              description="The newest transactions overall, from the transaction history. The filters above apply to the summary only."
              actions={
                <ButtonLink to="/transactions" variant="secondary" size="sm">
                  View all
                </ButtonLink>
              }
            >
              {live ? (
                recentQuery.status === "loading" ? (
                  <LoadingState label="Loading recent transactions" rows={5} announce={false} />
                ) : recentFailure && recentQuery.status === "error" ? (
                  <Notice tone="danger" role="alert" title="Couldn't load recent transactions">
                    <p>{recentFailure.message}</p>
                    {recentFailure.reference ? (
                      <p className="mt-2 text-meta text-ink-muted">
                        Reference: <code className="select-all text-ink-secondary">{recentFailure.reference}</code>
                      </p>
                    ) : null}
                    <div className="mt-3">
                      <Button variant="secondary" size="sm" onClick={recentQuery.retry}>
                        Try again
                      </Button>
                    </div>
                  </Notice>
                ) : recentQuery.status === "success" ? (
                  <TransactionList
                    rows={recentQuery.data}
                    caption="Recent transactions"
                    empty={
                      <p className="text-ui text-ink-muted">
                        No transactions yet. Routed transactions and their outcomes will be listed here.
                      </p>
                    }
                  />
                ) : null
              ) : state === "loading" ? (
                <LoadingState label="Loading recent transactions" rows={5} announce={false} />
              ) : (
                <TransactionList rows={recent} caption="Recent transactions" />
              )}
            </Section>

            <Notice>{NO_LIQUIDITY_CARRY_OVER}</Notice>
          </>
        ) : null}

        {/* Phase 3 D-24: renders nothing unless live mode, VITE_OBSERVATIONS=on and
            signed in, and — unchanged by this layout work — only from 1024px up.
            Own state; touches nothing above. */}
        {isDesktop ? <ObservationsSection /> : null}
      </div>

      {summary && !blocked ? (
        <div className="mt-10 xl:sticky xl:top-12 xl:mt-0">
          <DashboardAside summary={summary} allowedRouted={allowedRouted} empty={isEmpty} />
        </div>
      ) : null}
    </div>
  );
}
