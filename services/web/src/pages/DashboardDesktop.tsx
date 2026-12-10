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
import { Tooltip } from "../components/ui/Tooltip";
import { DashboardHeader } from "../features/dashboard/DashboardHeader";
import { OutcomeBars, SegmentLegend, type OutcomeRow, type SegmentKind } from "../features/dashboard/OutcomeBars";
import { OutcomeMix } from "../features/dashboard/OutcomeMix";
import { dashboardOutcomes } from "../features/dashboard/outcomes";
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
import { KpiOverview } from "../features/dashboard/KpiOverview";
import { CorridorMetricsTable, POLICY_TIER, PolicyMetricsTable } from "../features/dashboard/PolicyMetricsTable";
import { ObservationsSection } from "../features/observations/ObservationPanel";
import { describeHistoryError } from "../features/transactions/historyApi";
import { PolicyCell } from "../features/transactions/PolicyCell";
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
  const summaryLoading = live && !hasProblems && summaryQuery.status === "loading" && summary === null;
  const summaryFailure = live && !hasProblems && summaryQuery.status === "error" ? describeDashboardError(summaryQuery.error) : null;

  const update = (next: Filters) => {
    const nextParams = writeDashboardParams(next);
    const previewParam = params.get("state");
    if (previewParam) nextParams.set("state", previewParam);
    setParams(nextParams);
  };

  // Elements that go away when an action completes would drop keyboard focus onto the page: hand it to a stable one.
  const focusFirstFilter = () => document.querySelector<HTMLElement>('[data-focus-target="first-filter"]')?.focus();
  const focusTitle = () => document.getElementById("dashboard-title")?.focus();

  const filtersActive = hasDashboardFilters(filters);
  const isEmpty = state === "empty" || (summary !== null && summary.totals.transactions === 0);
  const recent = PREVIEW_TRANSACTIONS.slice(0, RECENT_COUNT);
  // The recent transactions and the closing notice show whenever the summary area isn't blocked by a bad
  // filter (live: whatever the summary's own state), as in the preview they show with the summary.
  const showTail = live ? !hasProblems : summary !== null && state !== "error" && !hasProblems;
  const recentFailure = live && recentQuery.status === "error" ? describeHistoryError(recentQuery.error) : null;

  // Reconcile completion figures once for the headline, charts and metrics tables.
  const outcomes = summary ? dashboardOutcomes(summary) : null;
  const composition = outcomes?.composition;
  const activitySegments: SegmentKind[] = composition?.completed == null ? ["allowed"] : ["completed", "partial", "notAllowed"];
  const corridorRows: OutcomeRow[] = (outcomes?.corridorRows ?? []).map(({ group: c, breakdown, completionRate }) => ({
    key: c.corridor,
    name: formatCorridor(c.corridor),
    breakdown,
    completionRate,
    restName: "not allowed",
    restKind: "notAllowed",
  }));
  const policyRows: OutcomeRow[] = (outcomes?.policyRows ?? []).map(({ group: p, breakdown, completionRate }) => ({
    key: p.policy,
    name: POLICY_NAMES[p.policy] ?? p.policy,
    // The same policy rendering as the metrics table below, so a policy reads one way on the page.
    label: <PolicyCell policy={p.policy} tier={p.policy === "waterfall" ? null : (POLICY_TIER[p.policy] ?? null)} />,
    breakdown,
    completionRate,
    restName: "not allowed or call failed",
    restKind: "notAllowed",
  }));

  return (
    <div className="space-y-8">
      <DashboardHeader live={live} labels={<MandatoryLabel kind="placeholderWeights" />} />

      {live ? null : <PreviewNotice />}

      <Card surface="panel" className="p-5">
        <DashboardFilters
          filters={filters}
          problems={problems}
          onChange={update}
          windowChip={
            summary ? (
              <p className="inline-flex items-center gap-1.5 rounded-pill border border-line-subtle bg-surface-panel/40 px-3 py-1 text-ui text-ink-secondary">
                <span className="text-ink-muted">Window: </span>
                <span data-testid="window">{describeWindow(summary.window)}</span>
              </p>
            ) : null
          }
        />
      </Card>

      {hasProblems ? (
        <Notice tone="warning" role="alert" title="The summary isn't shown">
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
                <Button
                  variant="secondary"
                  onClick={() => {
                    summaryQuery.retry();
                    focusTitle();
                  }}
                >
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
              <Button
                variant="secondary"
                onClick={() => {
                  clear();
                  focusTitle();
                }}
              >
                Try again
              </Button>
            }
          />
        </Card>
      ) : summary || summaryLoading ? (
        <>
          {state === "loading" || summaryLoading ? (
            <section aria-labelledby="totals-heading" className="space-y-4">
              <h2 id="totals-heading" className="sr-only">
                Totals
              </h2>
              <LoadingState label="Loading dashboard" rows={0} />
              <KpiOverview totals={null} />
            </section>
          ) : !summary ? null : isEmpty ? (
            <Card padded={false}>
              <EmptyState
                icon="route"
                title={filtersActive && state !== "empty" ? "No transactions in this window" : "No transactions yet"}
                actions={
                  filtersActive && state !== "empty" ? (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        update({});
                        focusFirstFilter();
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : (
                    <ButtonLink to="/transactions/new" variant="primary">
                      New transaction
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
            <div
              // A refresh keeps the figures readable and marks them stale, rather than replacing them with
              // skeletons: opacity only, so nothing moves and nothing is re-laid out.
              className="space-y-10"
            >
              {/* Headline: the four totals and how everything ended, as one band. */}
              <div className="overflow-hidden rounded-card border border-line-subtle bg-line-subtle">
                <section aria-labelledby="totals-heading">
                  <h2 id="totals-heading" className="sr-only">
                    Totals
                  </h2>
                  <KpiOverview totals={summary.totals} embedded />
                </section>
                {composition ? (
                  <div className="mt-px">
                    <OutcomeMix composition={composition} embedded />
                  </div>
                ) : null}
              </div>

              {/* Activity: where the transactions went. */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <Card aria-label="Activity by corridor">
                  <CardHeader
                    title="Activity by corridor"
                    description={<span className="block text-pretty">Routed transactions per corridor. Failed transactions have no corridor.</span>}
                  />
                  {summary.byCorridor.length === 0 ? (
                    <p className="text-ui text-ink-muted">No routed transactions in this window.</p>
                  ) : (
                    <div className="space-y-4">
                      <SegmentLegend kinds={activitySegments} labels={{ allowed: "Allowed routed" }} />
                      <OutcomeBars caption="Routed transactions" categoryHeader="Corridor" rows={corridorRows} />
                    </div>
                  )}
                </Card>
                <Card aria-label="Activity by policy">
                  <CardHeader
                    title="Activity by policy"
                    description={<span className="block text-pretty">Requests per policy, failed and rejected ones included. The rates are shown side by side, not as a ranking.</span>}
                  />
                  <div className="space-y-4">
                    <SegmentLegend kinds={activitySegments} labels={{ allowed: "Allowed routed", notAllowed: "Not allowed or call failed" }} />
                    <OutcomeBars caption="Requests by policy" categoryHeader="Policy" rows={policyRows} />
                    <p className="max-w-prose text-pretty text-meta text-ink-muted">
                      A policy&apos;s requests include failed calls and rejections, and the summary does not separate those two.
                    </p>
                  </div>
                </Card>
              </div>

              {/* Metrics: the same figures as tables, with their denominators. */}
              <div className="space-y-6">
                <Card aria-label="Corridor metrics">
                  <CardHeader title="Corridor metrics" description="Routed decisions per corridor, with the completion denominator." />
                  <CorridorMetricsTable rows={outcomes?.corridorRows.map(({ group, completionRate }) => ({ ...group, completionRate })) ?? []} />
                </Card>

                <Card aria-label="Policy metrics">
                  <CardHeader
                    title="Policy metrics"
                    description="One row per policy that was requested in this window."
                    actions={
                      <Tooltip content="Reward, latency and risk use placeholder weights. The table does not rank policies.">
                        {(trigger) => (
                          <span {...trigger} tabIndex={0} className="inline-flex cursor-help rounded-pill">
                            <MandatoryLabel kind="placeholderWeights" />
                          </span>
                        )}
                      </Tooltip>
                    }
                  />
                  <p className="mb-3 text-meta text-ink-muted xl:hidden">Scroll sideways to see every column.</p>
                  <PolicyMetricsTable rows={outcomes?.policyRows.map(({ group, completionRate }) => ({ ...group, completionRate })) ?? []} />
                  <div className="mt-5 border-t border-line-subtle pt-4">
                    <div className="max-w-[56ch] space-y-2 text-pretty text-meta text-ink-muted xl:max-w-none xl:columns-2 xl:gap-x-10 min-[1400px]:columns-3 xl:space-y-0 [&>p]:break-inside-avoid xl:[&>p]:mb-2">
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
                          risk values. Reward, latency and risk use placeholder weights: the table is not a ranking.
                        </p>
                      )}
                      <p>
                        <span className="font-medium text-ink-secondary">Note: </span>
                        {summary.note}
                      </p>
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          )}

        </>
      ) : null}

      {showTail ? (
        <>
          <Card id="recent-transactions" tabIndex={-1} aria-label="Recent transactions" className="focus-visible:ring-offset-0">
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
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        recentQuery.retry();
                        document.getElementById("recent-transactions")?.focus();
                      }}
                    >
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
