import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useDataMode } from "../api/dataMode";
import { useApiQuery } from "../api/useApiQuery";
import { useAuth } from "../auth/AuthContext";
import { MandatoryLabel } from "../components/labels/MandatoryLabel";
import { Button, ButtonLink } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { LoadingState } from "../components/ui/LoadingState";
import { Notice } from "../components/ui/Notice";
import { PageHeading } from "../components/ui/PageHeading";
import { StatusIndicator } from "../components/ui/StatusIndicator";
import { ActivityBars } from "../features/dashboard/ActivityBars";
import { describeDashboardError, fetchDashboardSummary, fetchRecentTransactions, toDashboardApiQuery } from "../features/dashboard/dashboardApi";
import { DashboardFilters } from "../features/dashboard/DashboardFilters";
import {
  describeWindow,
  hasDashboardFilters,
  readDashboardParams,
  toWindow,
  writeDashboardParams,
  type DashboardFilters as Filters,
} from "../features/dashboard/dashboardQuery";
import { KpiGrid } from "../features/dashboard/KpiGrid";
import { CorridorMetricsTable, PolicyMetricsTable } from "../features/dashboard/PolicyMetricsTable";
import { ObservationsSection } from "../features/observations/ObservationPanel";
import { describeHistoryError } from "../features/transactions/historyApi";
import { TransactionList } from "../features/transactions/TransactionList";
import { POLICY_NAMES } from "../features/transactions/types";
import { formatCorridor } from "../lib/format";
import { NO_LIQUIDITY_CARRY_OVER } from "../lib/labels";
import { PREVIEW_TRANSACTIONS } from "../preview/previewData";
import { queryPreviewDashboard } from "../preview/previewDashboard";
import { PreviewNotice } from "../preview/PreviewNotice";
import { usePreviewState } from "../preview/usePreviewState";

// Recent activity is the history list, newest first (contract §3.3 default sort). It does not come from the summary.
const RECENT_COUNT = 5;

/**
 * A movement of the page: totals, then the charts, then the tables, then the
 * recent rows. The dashboard is a long single column of cards that all carry
 * the same weight, and these rules are what let the eye skip between the parts
 * instead of reading every card header. An `id` makes the label name the
 * section it heads; without one it is a label for the block that follows.
 */
export function SectionLabel({ id, children }: { id?: string; children: ReactNode }) {
  // The page stacks on space-y-8. A label needs that full gap above it and half
  // of it below, or the rule floats between two cards instead of heading one.
  return (
    <h2 id={id} className="eyebrow -mb-3 border-b border-line-subtle pb-3">
      {children}
    </h2>
  );
}

/**
 * The desktop dashboard (1024px and up). Filters live in the URL under the
 * contract's query names (readDashboardParams) and are sent to
 * GET /api/v1/dashboard/summary. A filter that can't be applied blocks the
 * summary: no request is made and nothing is corrected for the user.
 *
 * Data mode (src/api/dataMode.ts): live by default, through the signed-in
 * session's API client. The summary and the recent transactions (the first
 * page of GET /api/v1/transactions) are two separate requests with their own
 * loading and error states, so one failing never hides the other. In preview
 * mode (VITE_API_MODE=preview) it shows the illustrative preview data instead
 * and never calls the API; only then do the review states ?state=loading,
 * ?state=empty and ?state=error apply.
 */
export function DashboardDesktop() {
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

  // A filter that can't be applied blocks the summary: nothing is corrected for the user.
  const summary = live
    ? summaryQuery.status === "success"
      ? summaryQuery.data
      : null
    : hasProblems
      ? null
      : queryPreviewDashboard({ corridor: filters.corridor, policy: filters.policy, window: toWindow(filters) });
  const summaryLoading = live && !hasProblems && summaryQuery.status === "loading";
  const summaryFailure = live && !hasProblems && summaryQuery.status === "error" ? describeDashboardError(summaryQuery.error) : null;

  const update = (next: Filters) => {
    const nextParams = writeDashboardParams(next);
    const previewParam = params.get("state");
    if (previewParam) nextParams.set("state", previewParam);
    setParams(nextParams);
  };

  const filtersActive = hasDashboardFilters(filters);
  const isEmpty = state === "empty" || (summary !== null && summary.totals.transactions === 0);
  const recent = PREVIEW_TRANSACTIONS.slice(0, RECENT_COUNT);
  // The recent transactions and the closing notice show whenever the summary area isn't blocked by a bad
  // filter (live: whatever the summary's own state), as in the preview they show with the summary.
  const showTail = live ? !hasProblems : summary !== null && state !== "error" && !hasProblems;
  const recentFailure = live && recentQuery.status === "error" ? describeHistoryError(recentQuery.error) : null;

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Overview"
        title="Dashboard"
        description="Aggregates over stored routing decisions, by policy and corridor."
        actions={<StatusIndicator tone="neutral" label={live ? "Live data" : "Not connected"} />}
        meta={<MandatoryLabel kind="placeholderWeights" />}
      />

      {live ? null : <PreviewNotice />}

      {/* Filters and the window they resolve to, in one control block: the window
          is the answer to the fields above it, so it sits with them rather than
          floating over the results. It is absent whenever a filter blocks the
          summary, because then no window was applied. */}
      <Card>
        <CardHeader
          title="Filters"
          description="Applied to the summary below. The recent transactions are unfiltered."
        />
        <DashboardFilters filters={filters} problems={problems} onChange={update} />
        {summary ? (
          <p className="mt-5 flex flex-wrap items-baseline gap-x-2 border-t border-line-subtle pt-4 text-ui text-ink-secondary">
            <span className="eyebrow">Window</span>
            <span data-testid="window">{describeWindow(summary.window)}</span>
          </p>
        ) : null}
      </Card>

      {hasProblems ? (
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
      ) : summary || summaryLoading ? (
        <>
          {state === "loading" || summaryLoading ? (
            <section aria-labelledby="totals-heading" className="space-y-8">
              <SectionLabel id="totals-heading">Totals</SectionLabel>
              <LoadingState label="Loading dashboard" rows={0} />
              <KpiGrid totals={null} />
            </section>
          ) : !summary ? null : isEmpty ? (
            <Card padded={false}>
              <EmptyState
                icon="route"
                title={filtersActive && state !== "empty" ? "No transactions in this window" : "No transactions yet"}
                actions={
                  filtersActive && state !== "empty" ? (
                    <Button variant="secondary" onClick={() => update({})}>
                      Clear filters
                    </Button>
                  ) : (
                    <ButtonLink to="/transactions/new" variant="primary">
                      Simulate a transfer
                    </ButtonLink>
                  )
                }
              >
                {filtersActive && state !== "empty"
                  ? "Try a wider date range or fewer filters."
                  : "Routed transactions and their outcomes will be summarised here."}
              </EmptyState>
            </Card>
          ) : (
            <>
              <section aria-labelledby="totals-heading" className="space-y-8">
                <SectionLabel id="totals-heading">Totals</SectionLabel>
                <KpiGrid totals={summary.totals} />
              </section>

              <SectionLabel>Activity</SectionLabel>

              {/* Side by side only from 1280px. At 1024–1279 two bar charts in
                  half a column leave the labels and bars fighting for ~430px,
                  so they take the full width and stack instead. */}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <Card aria-label="Activity by corridor">
                  <CardHeader
                    title="Activity by corridor"
                    description="Routed transactions per corridor. Failed transactions have no corridor."
                  />
                  {summary.byCorridor.length === 0 ? (
                    <p className="text-ui text-ink-muted">No routed transactions in this window.</p>
                  ) : (
                    <ActivityBars
                      caption="Routed transactions"
                      categoryHeader="Corridor"
                      items={summary.byCorridor.map((c) => ({
                        key: c.corridor,
                        label: formatCorridor(c.corridor),
                        value: c.routed,
                        completionRate: c.completionRate,
                      }))}
                    />
                  )}
                </Card>
                <Card aria-label="Activity by policy">
                  <CardHeader
                    title="Activity by policy"
                    description="Requests per policy, failed and rejected ones included."
                  />
                  <ActivityBars
                    caption="Requests by policy"
                    categoryHeader="Policy"
                    items={summary.byPolicy.map((p) => ({
                      key: p.policy,
                      label: POLICY_NAMES[p.policy] ?? p.policy,
                      value: p.count,
                      completionRate: p.completionRate,
                    }))}
                  />
                </Card>
              </div>

              <SectionLabel>Metrics</SectionLabel>

              <Card aria-label="Policy metrics">
                <CardHeader
                  title="Policy metrics"
                  description="One row per policy that was requested in this window."
                  actions={<MandatoryLabel kind="placeholderWeights" />}
                />
                <PolicyMetricsTable rows={summary.byPolicy} />
                <div className="mt-5 space-y-2 border-t border-line-subtle pt-4 text-meta text-ink-muted">
                  <p>
                    <strong className="font-medium text-ink-secondary">Requests</strong> counts every transaction that
                    asked for the policy, failed and rejected ones included.{" "}
                    <strong className="font-medium text-ink-secondary">Allowed routed</strong> counts routed decisions
                    the feasibility rules allowed: it is the denominator of the completion rate and of every mean.
                  </p>
                  {live ? (
                    <p>A dash means the value isn&apos;t available.</p>
                  ) : (
                    <p>
                      A dash means the value isn&apos;t available. The preview data has no fee cost, reward, latency or
                      risk values, so those columns stay empty here. Reward, latency and risk use placeholder weights:
                      the table is not a ranking.
                    </p>
                  )}
                </div>
              </Card>

              <Card aria-label="Corridor metrics">
                <CardHeader title="Corridor metrics" description="Routed decisions per corridor, with the completion denominator." />
                <CorridorMetricsTable rows={summary.byCorridor} />
                {/* The summary's own note. It belongs to the figures above it, so it
                    sits in the card's footer like the policy table's, rather than as
                    a loose line of page text between two cards. */}
                <p className="mt-5 border-t border-line-subtle pt-4 text-meta text-ink-muted">
                  <span className="font-medium text-ink-secondary">Note: </span>
                  {summary.note}
                </p>
              </Card>
            </>
          )}

        </>
      ) : null}

      {showTail ? (
        <>
          <SectionLabel>Recent activity</SectionLabel>

          <Card aria-label="Recent transactions">
            <CardHeader
              title="Recent transactions"
              description="The newest transactions overall, from the transaction history. The filters above apply to the summary only."
              actions={
                <ButtonLink to="/transactions" variant="secondary" size="sm">
                  View all
                </ButtonLink>
              }
            />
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
                  empty={<p className="text-ui text-ink-muted">No transactions yet.</p>}
                />
              ) : null
            ) : state === "loading" ? (
              <LoadingState label="Loading recent transactions" rows={5} announce={false} />
            ) : (
              <TransactionList rows={recent} caption="Recent transactions" />
            )}
          </Card>

          <Notice>{NO_LIQUIDITY_CARRY_OVER}</Notice>
        </>
      ) : null}

      {/* Phase 3 D-24: renders nothing unless live mode, VITE_OBSERVATIONS=on and signed in. Own state; touches nothing above. */}
      <ObservationsSection />
    </div>
  );
}
