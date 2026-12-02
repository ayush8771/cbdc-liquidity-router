import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDataMode } from "../api/dataMode";
import { useApiQuery } from "../api/useApiQuery";
import { useAuth } from "../auth/AuthContext";
import { fetchDashboardSummary, fetchRecentTransactions, toDashboardApiQuery } from "../features/dashboard/dashboardApi";
import {
  describeWindow,
  hasDashboardFilters,
  readDashboardParams,
  toWindow,
  writeDashboardParams,
  type DashboardFilters as Filters,
} from "../features/dashboard/dashboardQuery";
import type { DashboardSummaryView } from "../features/dashboard/summaryTypes";
import { ILLUSTRATIVE_LOCATIONS } from "../features/globe/illustrativeData";
import { CORRIDORS } from "../features/transactions/filters";
import { POLICY_NAMES, type PolicyKey } from "../features/transactions/types";
import type { Outcome, TransactionRow } from "../features/transactions/types";
import { formatCorridor, formatCount, formatUsd } from "../lib/format";
import { MANDATORY_LABELS, NO_LIQUIDITY_CARRY_OVER } from "../lib/labels";
import { PREVIEW_TRANSACTIONS } from "../preview/previewData";
import { queryPreviewDashboard } from "../preview/previewDashboard";

/*
 * DASHBOARD VISUAL PROTOTYPE — /lab/dashboard. Not the production route.
 *
 * Nothing here is imported by `/`, and it renders outside AppShell so it can
 * carry its own compact navigation without touching any other screen.
 *
 * Direction
 * - Product: routes a cross-border CBDC transfer across bridge venues and
 *   reports what each policy did with it, for the people evaluating the model.
 * - Character: exact, instrumented, unhurried.
 * - World: a trading desk at night — ruled columns of figures, one lit readout.
 * - Hierarchy: the window's allowed routed is the single focal figure, because
 *   it is the denominator of every rate on the page. Everything else is
 *   secondary type on the same dark ground, separated by space and hairlines
 *   rather than by boxes.
 * - Colour: gold marks one thing per scale — the focal figure's composition and
 *   each corridor's completion. Policies are neutral on purpose, so the
 *   comparison cannot read as a ranking.
 *
 * Rules kept from the production dashboard: every figure is one the API
 * returned; the window's allowed routed is the sum of the contract's own
 * per-policy `allowedRouted`, never routed − rejected; completion is a rate,
 * never a derived completed count; the simulation labels are verbatim.
 *
 * Bar encoding: a corridor's gold bar is its completion rate, the same number
 * printed beside it. Routed volume is a separate, neutral rule underneath —
 * the two were one bar before, which made the bar disagree with the figure.
 */

const RECENT_COUNT = 6;
const COUNTRY = new Map(ILLUSTRATIVE_LOCATIONS.map((l) => [l.id, l.name]));

/** Allowed routed for the window: the sum of the contract's per-policy field. */
const allowedRoutedTotal = (s: DashboardSummaryView) => s.byPolicy.reduce((n, p) => n + p.allowedRouted, 0);

/** The contract's four outcomes, each with its own word; colour is never the only signal. */
const OUTCOME: Record<Outcome, { label: string; tone: string }> = {
  completed: { label: "Completed", tone: "text-status-success" },
  partial: { label: "Partial", tone: "text-status-warning" },
  // A feasibility rejection is a valid routing result, not an error (contract 2.8).
  rejected: { label: "Rejected", tone: "text-ink-muted" },
  failed: { label: "Failed", tone: "text-status-danger" },
};

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const rate = (v: number | null) => (v === null ? null : `${(v * 100).toFixed(1)}%`);
const stamp = (iso: string) => new Date(iso).toISOString().slice(0, 16).replace("T", " ");

/** "—" with a text alternative. Null is "not available", never zero. */
function Dash() {
  return (
    <span className="text-ink-subtle">
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not available</span>
    </span>
  );
}

/** A quiet label. Only `warn` carries colour, and only for a mandatory disclosure. */
function Chip({ tone = "quiet", children }: { tone?: "quiet" | "live" | "warn"; children: ReactNode }) {
  const tones = {
    quiet: "bg-surface-panel text-ink-secondary",
    live: "bg-surface-panel text-ink-secondary",
    warn: "bg-status-warning/10 text-status-warning",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-[13px] font-medium ${tones[tone]}`}>
      {tone === "live" ? <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-status-success" /> : null}
      {children}
    </span>
  );
}

/** A section heading plus its optional aside, over one hairline. */
function SectionHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line-subtle pb-3">
      <h2 className="text-[17px] font-semibold tracking-tight text-ink-primary">{title}</h2>
      {aside}
    </div>
  );
}

/** A compact disclosure. Provenance and definitions live in these, not in a rail. */
function Disclosure({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="group border-b border-line-subtle">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-3 text-[14px] text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper-white">
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150 ease-out-strong group-open:rotate-90 motion-reduce:transition-none"
        >
          <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {summary}
      </summary>
      <div className="pb-4 pr-2 text-[14px] leading-relaxed text-ink-muted">{children}</div>
    </details>
  );
}

const NAV = [
  { to: "/", label: "Overview" },
  { to: "/transactions", label: "Transactions" },
  { to: "/transactions/new", label: "Simulate" },
  { to: "/compare", label: "Compare" },
  { to: "/network", label: "Network" },
  { to: "/bridges", label: "Bridges" },
];

const CONTROL =
  "h-9 rounded-md border border-line-subtle bg-surface-card px-3 text-[14px] text-ink-body transition-colors hover:border-line-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-paper-white";

export function DashboardLab() {
  const live = useDataMode() === "live";
  const { api } = useAuth();
  const [params, setParams] = useSearchParams();
  const { filters, problems } = readDashboardParams(params);
  const hasProblems = Object.keys(problems).length > 0;
  const [navOpen, setNavOpen] = useState(false);

  const summaryQuery = useApiQuery(
    JSON.stringify(toDashboardApiQuery(filters)),
    () => fetchDashboardSummary(api, filters),
    live && !hasProblems,
  );
  const recentQuery = useApiQuery(`lab:recent:${RECENT_COUNT}`, () => fetchRecentTransactions(api, RECENT_COUNT), live && !hasProblems);

  const summary: DashboardSummaryView | null = live
    ? summaryQuery.status === "success"
      ? summaryQuery.data
      : null
    : hasProblems
      ? null
      : queryPreviewDashboard({ corridor: filters.corridor, policy: filters.policy, window: toWindow(filters) });
  const recent: TransactionRow[] = live
    ? recentQuery.status === "success"
      ? recentQuery.data
      : []
    : PREVIEW_TRANSACTIONS.slice(0, RECENT_COUNT);

  const set = (patch: Partial<Filters>) => setParams(writeDashboardParams({ ...filters, ...patch }));

  const totals = summary?.totals ?? { transactions: 0, routed: 0, failed: 0, rejectedByFeasibility: 0 };
  const allowed = summary ? allowedRoutedTotal(summary) : 0;
  const busiestCorridor = Math.max(1, ...(summary?.byCorridor.map((c) => c.routed) ?? [1]));

  return (
    <div className="min-h-screen bg-surface-void font-sans text-ink-body antialiased">
      {/* Compact navigation: one 56px bar, so the workspace below keeps the full width. */}
      <header className="sticky top-0 z-20 border-b border-line-subtle bg-surface-void/95 backdrop-blur-[2px]">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-6 px-5 lg:px-10">
          <Link to="/lab/dashboard" className="flex shrink-0 items-center gap-2.5 text-[14px] font-semibold tracking-tight text-ink-primary">
            <span aria-hidden="true" className="h-2 w-2 rounded-[2px] bg-accent" />
            CBDC Router
          </Link>

          <nav aria-label="Sections" className="hidden items-center gap-1 lg:flex">
            {NAV.map((item, i) => (
              <Link
                key={item.to}
                to={item.to}
                aria-current={i === 0 ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 text-[14px] transition-colors ${
                  i === 0 ? "text-ink-primary" : "text-ink-muted hover:text-ink-primary"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <span className="hidden sm:inline-flex">
              <Chip tone={live ? "live" : "quiet"}>{live ? "Live data" : "Preview data"}</Chip>
            </span>
            <Link
              to="/transactions/new"
              className="rounded-md bg-paper-white px-3.5 py-2 text-[14px] font-medium text-black transition-colors hover:bg-bone active:bg-silver"
            >
              Simulate a transfer
            </Link>
            <button
              type="button"
              aria-expanded={navOpen}
              onClick={() => setNavOpen((v) => !v)}
              className="rounded-md p-2 text-ink-muted transition-colors hover:text-ink-primary lg:hidden"
            >
              <span className="sr-only">Sections</span>
              <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4">
                <path d="M2 4h12M2 8h12M2 12h12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
        {navOpen ? (
          <nav aria-label="Sections" className="border-t border-line-subtle px-5 py-2 lg:hidden">
            {NAV.map((item) => (
              <Link key={item.to} to={item.to} className="block rounded-md px-2 py-2.5 text-[15px] text-ink-muted hover:text-ink-primary">
                {item.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </header>

      <main className="mx-auto max-w-[1440px] px-5 pb-20 lg:px-10">
        {/* Title and filters share one line: the filters are a control, not a panel. */}
        <div className="flex flex-col gap-4 py-7 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0">
            <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-ink-primary">Overview</h1>
            <p className="mt-1 text-[14px] text-ink-muted">{summary ? describeWindow(summary.window) : "No window applied"}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Corridor"
              value={filters.corridor ?? ""}
              onChange={(e) => set({ corridor: e.target.value || undefined })}
              className={CONTROL}
            >
              <option value="">All corridors</option>
              {CORRIDORS.map((c) => (
                <option key={c} value={c}>
                  {formatCorridor(c)}
                </option>
              ))}
            </select>
            <select
              aria-label="Policy"
              value={filters.policy ?? ""}
              onChange={(e) => set({ policy: (e.target.value || undefined) as PolicyKey | undefined })}
              className={CONTROL}
            >
              <option value="">All policies</option>
              {(Object.keys(POLICY_NAMES) as PolicyKey[]).map((p) => (
                <option key={p} value={p}>
                  {POLICY_NAMES[p]}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="From (included)"
              value={filters.from ?? ""}
              onChange={(e) => set({ from: e.target.value || undefined })}
              className={`${CONTROL} min-w-0 grow basis-[calc(50%-0.25rem)] sm:grow-0 sm:basis-auto`}
            />
            <input
              type="date"
              aria-label="To (not included)"
              value={filters.to ?? ""}
              onChange={(e) => set({ to: e.target.value || undefined })}
              className={`${CONTROL} min-w-0 grow basis-[calc(50%-0.25rem)] sm:grow-0 sm:basis-auto`}
            />
            {hasDashboardFilters(filters) ? (
              <button type="button" onClick={() => setParams(new URLSearchParams())} className={`${CONTROL} text-ink-muted hover:text-ink-primary`}>
                Clear
              </button>
            ) : null}
          </div>
        </div>

        {/*
         * The focal readout. One figure is large; the rest of the window is a
         * row of small figures and one composition bar over the same total.
         */}
        <section aria-label="This window" className="border-t border-line-subtle pt-7">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <p className="text-[14px] text-ink-muted">Allowed routed</p>
              <p className="mt-1 text-[64px] font-semibold leading-none tracking-tight tabular-nums text-ink-primary">{formatCount(allowed)}</p>
              <p className="mt-3 max-w-md text-[14px] leading-relaxed text-ink-muted">
                of {formatCount(totals.transactions)} transactions in this window. Every completion rate and every mean on this page is taken
                over these.
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-x-10 sm:grid-cols-3 lg:text-right">
              {[
                ["Routed", formatCount(totals.routed), "A decision was returned"],
                ["Rejected by feasibility", formatCount(totals.rejectedByFeasibility), "Routed, not allowed"],
                ["Failed", formatCount(totals.failed), "No corridor"],
              ].map(([label, value, note]) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-4 border-b border-line-subtle py-3 sm:block sm:border-0 sm:py-0"
                >
                  <dt className="text-[14px] leading-snug text-ink-muted sm:text-[13px]">
                    {label}
                    <span className="block text-[13px] text-ink-subtle sm:hidden">{note}</span>
                  </dt>
                  <dd className="text-[24px] font-medium leading-none tabular-nums text-ink-body sm:mt-1">{value}</dd>
                  <dd className="mt-1.5 hidden text-[13px] text-ink-subtle sm:block">{note}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
            <div aria-hidden="true" className="flex h-2 w-full gap-px overflow-hidden rounded-sm bg-surface-panel">
              <div className="bg-chart-mark" style={{ width: `${pct(allowed, totals.transactions)}%` }} />
              <div
                className="bg-chart-mark/25 [background-image:repeating-linear-gradient(135deg,rgb(var(--c-chart-mark)/0.55)_0_3px,transparent_3px_6px)]"
                style={{ width: `${pct(totals.rejectedByFeasibility, totals.transactions)}%` }}
              />
              <div className="bg-status-danger/50" style={{ width: `${pct(totals.failed, totals.transactions)}%` }} />
            </div>
            <ul className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-muted">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-2 w-2 rounded-[2px] bg-chart-mark" />
                Allowed routed {formatCount(allowed)}
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-2 w-2 rounded-[2px] bg-chart-mark/40" />
                Rejected {formatCount(totals.rejectedByFeasibility)}
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-2 w-2 rounded-[2px] bg-status-danger/50" />
                Failed {formatCount(totals.failed)}
              </li>
            </ul>
          </div>
        </section>

        <div className="mt-12 grid grid-cols-1 items-start gap-12 xl:grid-cols-[1.75fr_1fr] xl:gap-14">
          {/* Corridors lead: the widest column, the largest rows, the only completion bars. */}
          <section aria-label="Corridors">
            <SectionHead title="Corridors" aside={<p className="text-[13px] text-ink-subtle">Completion over allowed routed</p>} />
            {summary?.byCorridor.length ? (
              <ul>
                {summary.byCorridor.map((c) => {
                  const [from, to] = c.corridor.split("->");
                  const names = from && to && COUNTRY.get(from) && COUNTRY.get(to) ? `${COUNTRY.get(from)} to ${COUNTRY.get(to)}` : null;
                  const completion = rate(c.completionRate);
                  return (
                    <li key={c.corridor} className="border-b border-line-subtle py-6">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <div className="min-w-0">
                          <p className="text-[17px] font-medium tracking-tight text-ink-primary">{formatCorridor(c.corridor)}</p>
                          {names ? <p className="mt-0.5 text-[13px] text-ink-subtle">{names}</p> : null}
                        </div>
                        <p className="text-[32px] font-semibold leading-none tabular-nums text-ink-primary">{completion ?? <Dash />}</p>
                      </div>

                      {/* Gold bar: the completion rate itself, so it agrees with the figure above. */}
                      <div aria-hidden="true" className="mt-4 h-2 w-full overflow-hidden rounded-sm bg-surface-panel">
                        <div className="h-full rounded-sm bg-chart-mark" style={{ width: `${c.completionRate === null ? 0 : c.completionRate * 100}%` }} />
                      </div>
                      <p className="mt-2 text-[13px] text-ink-muted">
                        {completion ? `${completion} of ` : ""}
                        {formatCount(c.allowedRouted)} allowed routed completed
                      </p>

                      {/* Volume is a separate, neutral encoding — it is not completion. */}
                      <div className="mt-2.5 flex items-center gap-4">
                        <div aria-hidden="true" className="h-0.5 flex-1 rounded-sm bg-surface-panel">
                          <div className="h-full rounded-sm bg-ink-disabled" style={{ width: `${pct(c.routed, busiestCorridor)}%` }} />
                        </div>
                        <p className="shrink-0 text-[13px] tabular-nums text-ink-muted">
                          {formatCount(c.routed)} routed
                          {c.routed - c.allowedRouted > 0 ? `, ${formatCount(c.routed - c.allowedRouted)} rejected` : ""}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-10 text-[14px] text-ink-muted">No corridor returned a routed decision in this window</p>
            )}
            <p className="pt-3 text-[13px] leading-relaxed text-ink-subtle">
              The gold bar is the completion rate printed beside it. The hairline below it is routed decisions against the busiest corridor, a
              different measure. A failed transaction has no corridor, so it is in no row
            </p>
          </section>

          {/* Policies support the corridors: a compact neutral table, no colour, no ranking. */}
          <section aria-label="Policy comparison">
            <SectionHead title="Policies" aside={<Chip tone="warn">{MANDATORY_LABELS.placeholderWeights}</Chip>} />
            {summary?.byPolicy.length ? (
              <table className="hidden w-full border-collapse text-left sm:table">
                <caption className="sr-only">Completion and mean reward by policy, in the order the summary returned them</caption>
                <thead>
                  <tr className="text-[13px] text-ink-subtle">
                    <th scope="col" className="py-3 pr-3 font-normal">
                      Policy
                    </th>
                    <th scope="col" className="px-2 py-3 text-right font-normal">
                      Completion
                    </th>
                    <th scope="col" className="px-2 py-3 text-right font-normal">
                      Allowed
                    </th>
                    <th scope="col" className="py-3 pl-2 text-right font-normal">
                      Mean reward
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.byPolicy.map((p) => (
                    <tr key={p.policy} className="border-t border-line-subtle align-top">
                      <th scope="row" className="py-4 pr-3 text-[14px] font-medium text-ink-body">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {POLICY_NAMES[p.policy] ?? p.policy}
                          {p.policy === "ppoProjected" ? <Chip tone="warn">{MANDATORY_LABELS.experimental}</Chip> : null}
                        </span>
                        <span className="mt-1.5 block text-[13px] font-normal text-ink-subtle">{formatCount(p.count)} requests</span>
                      </th>
                      <td className="px-2 py-4 text-right">
                        <span className="text-[15px] tabular-nums text-ink-primary">{rate(p.completionRate) ?? <Dash />}</span>
                        <span aria-hidden="true" className="mt-2 block h-1 w-full overflow-hidden rounded-sm bg-surface-panel">
                          <span
                            className="block h-full rounded-sm bg-ink-subtle"
                            style={{ width: `${p.completionRate === null ? 0 : p.completionRate * 100}%` }}
                          />
                        </span>
                      </td>
                      <td className="px-2 py-4 text-right text-[15px] tabular-nums text-ink-body">{formatCount(p.allowedRouted)}</td>
                      <td className="py-4 pl-2 text-right text-[15px] tabular-nums text-ink-body">
                        {p.meanRewardAmountBased === null ? <Dash /> : p.meanRewardAmountBased.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-10 text-[14px] text-ink-muted">No policy was exercised in this window</p>
            )}

            {/* Phones: the same four figures as rows, because four columns do not fit 375px. */}
            <ul className="sm:hidden">
              {(summary?.byPolicy ?? []).map((p) => (
                <li key={p.policy} className="border-b border-line-subtle py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-medium text-ink-primary">
                      {POLICY_NAMES[p.policy] ?? p.policy}
                      {p.policy === "ppoProjected" ? <Chip tone="warn">{MANDATORY_LABELS.experimental}</Chip> : null}
                    </p>
                    <p className="text-[15px] tabular-nums text-ink-primary">{rate(p.completionRate) ?? <Dash />}</p>
                  </div>
                  <span aria-hidden="true" className="mt-2 block h-1 w-full overflow-hidden rounded-sm bg-surface-panel">
                    <span
                      className="block h-full rounded-sm bg-ink-subtle"
                      style={{ width: `${p.completionRate === null ? 0 : p.completionRate * 100}%` }}
                    />
                  </span>
                  <dl className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-muted">
                    {[
                      ["Requests", formatCount(p.count)],
                      ["Allowed", formatCount(p.allowedRouted)],
                      ["Mean reward", p.meanRewardAmountBased === null ? null : p.meanRewardAmountBased.toFixed(4)],
                    ].map(([k, v]) => (
                      <div key={k as string} className="flex items-baseline gap-1.5">
                        <dt className="text-ink-subtle">{k}</dt>
                        <dd className="tabular-nums text-ink-body">{v ?? <Dash />}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
            <p className="border-t border-line-subtle pt-3 text-[13px] leading-relaxed text-ink-subtle">
              Requests includes failed and rejected transactions; completion is taken over allowed routed. Rows are in the order the summary
              returned them, not ranked. Reward, latency and risk use placeholder weights, so no figure here says one policy is better
            </p>
          </section>
        </div>

        {/* Recent activity: a dense ruled table, the thing an operator scans. */}
        <section aria-label="Recent activity" className="mt-12">
          <SectionHead
            title="Recent activity"
            aside={
              <Link to="/transactions" className="text-[14px] text-ink-muted transition-colors hover:text-ink-primary">
                All transactions →
              </Link>
            }
          />

          <table className="hidden w-full border-collapse text-left md:table">
            <caption className="sr-only">Recent transactions</caption>
            <thead>
              <tr className="text-[13px] text-ink-subtle">
                <th scope="col" className="py-3 pr-4 font-normal">
                  Transaction
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  Corridor
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  Policy
                </th>
                <th scope="col" className="px-4 py-3 text-right font-normal">
                  Amount
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  Outcome
                </th>
                <th scope="col" className="py-3 pl-4 text-right font-normal">
                  Created (UTC)
                </th>
              </tr>
            </thead>
            <tbody>
              {recent.map((t) => (
                <tr key={t.id} className="border-t border-line-subtle text-[14px] transition-colors hover:bg-surface-card">
                  <td className="py-3.5 pr-4">
                    <Link to={`/transactions/${t.id}`} className="font-mono text-[13px] text-ink-secondary hover:text-ink-primary">
                      {t.id.slice(0, 8)}
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 text-ink-body">{t.corridor ? formatCorridor(t.corridor) : <Dash />}</td>
                  <td className="px-4 py-3.5 text-ink-body">{POLICY_NAMES[t.policy] ?? t.policy}</td>
                  <td className="px-4 py-3.5 text-right tabular-nums text-ink-body">{formatUsd(t.amountUsd)}</td>
                  <td className={`px-4 py-3.5 ${OUTCOME[t.outcome].tone}`}>{OUTCOME[t.outcome].label}</td>
                  <td className="py-3.5 pl-4 text-right tabular-nums text-[13px] text-ink-muted">{stamp(t.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Mobile: three lines per transaction, with the time, not a squeezed table. */}
          <ul className="md:hidden">
            {recent.map((t) => (
              <li key={t.id} className="border-b border-line-subtle">
                <Link to={`/transactions/${t.id}`} className="block py-4 transition-colors active:bg-surface-card">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[16px] text-ink-primary">{t.corridor ? formatCorridor(t.corridor) : "No corridor"}</span>
                    <span className="shrink-0 text-[16px] tabular-nums text-ink-primary">{formatUsd(t.amountUsd)}</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="truncate text-ink-muted">{POLICY_NAMES[t.policy] ?? t.policy}</span>
                    <span className={`shrink-0 ${OUTCOME[t.outcome].tone}`}>{OUTCOME[t.outcome].label}</span>
                  </div>
                  <p className="mt-1.5 text-[13px] tabular-nums text-ink-subtle">{stamp(t.createdAt)} UTC</p>
                </Link>
              </li>
            ))}
          </ul>
          <p className="pt-3 text-[13px] text-ink-subtle">Newest transactions overall. The filters above apply to the summary only</p>
        </section>

        {/* Provenance and definitions, folded away instead of occupying a rail. */}
        <div className="mt-12 max-w-3xl border-t border-line-subtle">
          <Disclosure summary="Provenance and simulation labels">
            <div className="mb-3 flex flex-wrap gap-2">
              <Chip>{MANDATORY_LABELS.simulated}</Chip>
              <Chip tone="warn">{MANDATORY_LABELS.placeholderWeights}</Chip>
            </div>
            <p>
              Liquidity, congestion and risk values are <strong className="font-medium text-ink-secondary">Simulated</strong>. Reward, latency
              and risk terms use <strong className="font-medium text-ink-secondary">Placeholder weights</strong>, so no figure here ranks one
              policy against another. PPO (projected) is <strong className="font-medium text-ink-secondary">Experimental</strong> and is
              labelled wherever it appears.
            </p>
            <p className="mt-2">{NO_LIQUIDITY_CARRY_OVER}</p>
          </Disclosure>

          <Disclosure summary="What routed, allowed and completed count">
            <dl className="space-y-2">
              {[
                ["Routed", "A decision was returned, feasibility rejections included"],
                ["Rejected by feasibility", "Routed, but not allowed by the rules. Counted inside routed"],
                ["Allowed routed", "The denominator of every completion rate and mean"],
                ["Failed", "The routing call failed after validation. No corridor"],
                ["Completed", "An allowed routed decision that routed the full amount. A rate, never a total"],
              ].map(([term, text]) => (
                <div key={term}>
                  <dt className="text-ink-secondary">{term}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </Disclosure>

          <Disclosure summary="Note from the summary">
            <p>{summary?.note ?? "No summary has been returned for this window."}</p>
          </Disclosure>
        </div>
      </main>
    </div>
  );
}
