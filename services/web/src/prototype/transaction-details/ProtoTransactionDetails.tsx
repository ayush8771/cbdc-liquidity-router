import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../components/ui/Icon";
import { ProtoRail } from "../shared/ProtoNav";
import { buildJourney } from "../vendor/features/transactions/detail/JourneyTimeline";
import { Dash } from "../../features/transactions/detail/dash";
import type { TransactionDetailView } from "../../features/transactions/detailTypes";
import { POLICY_NAMES } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { formatCorridor, formatDateTime, formatUsd, shortId } from "../vendor/lib/format";
import { PREVIEW_TRANSACTION_DETAILS } from "../../preview/previewDetail";
import { ProvenancePanel, SummaryPanel, VenueSplit } from "./Panels";
import { RouteJourney } from "./RouteJourney";
import { LifecycleTimeline, OUTCOME_TEXT, StatusMark } from "./Timeline";
import { Card } from "../shared/ui/card";
import { Badge, MandatoryLabel, ProvenanceChip, OutcomeBadge } from "../shared/ui/badge";

/*
 * DESIGN PROTOTYPE of the desktop Transaction details page. It replaces nothing: the real page is
 * src/pages/TransactionDetailPage.tsx. It reads the app's own preview records (PREVIEW_TRANSACTION_DETAILS) and builds
 * the lifecycle with the app's own buildJourney(), so statuses, wording and labels are the production ones.
 * There is no router, no auth, no API client and no transaction action. The record picker is a prototype tool only.
 */

const reducedQuery = "(prefers-reduced-motion: reduce)";
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia(reducedQuery).matches);
  useEffect(() => {
    const q = window.matchMedia(reducedQuery);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

type Rule = (d: TransactionDetailView) => boolean;
/** `rules` are tried in order; the first one that matches a record wins, so a preset never falls back to another preset's record. */
type Pick = { key: string; label: string; rules: Rule[] };
const venuesRun = (d: TransactionDetailView) => d.decision?.allocations.filter((a) => a.amountExecutedUsd > 0).length ?? 0;
const PICKS: Pick[] = [
  { key: "completed", label: "Completed", rules: [(d) => d.outcome === "completed" && d.stateMode === "historicalReplay" && d.policy === "waterfall" && venuesRun(d) > 1, (d) => d.outcome === "completed" && d.policy === "waterfall"] },
  { key: "partial", label: "Partial", rules: [(d) => d.outcome === "partial" && venuesRun(d) > 1, (d) => d.outcome === "partial"] },
  { key: "rejected", label: "Rejected", rules: [(d) => d.outcome === "rejected"] },
  { key: "failed", label: "Failed", rules: [(d) => d.outcome === "failed"] },
  { key: "explicit", label: "Explicit state", rules: [(d) => d.outcome === "completed" && d.stateMode === "explicit" && d.policy !== "ppoProjected", (d) => d.stateMode === "explicit" && d.outcome !== "failed"] },
  { key: "ppo", label: "PPO (experimental)", rules: [(d) => d.policy === "ppoProjected" && d.outcome === "completed" && d.stateMode !== "explicit", (d) => d.policy === "ppoProjected" && d.outcome === "completed"] },
];
const recordFor = (p: Pick) => {
  for (const rule of p.rules) {
    const found = PREVIEW_TRANSACTION_DETAILS.find(rule);
    if (found) return found;
  }
  return undefined;
};

function Rail() {
  return <ProtoRail active="/transactions" />;
}

function initialId(): string {
  const q = new URLSearchParams(window.location.search);
  const byId = q.get("id");
  if (byId && PREVIEW_TRANSACTION_DETAILS.some((d) => d.id === byId)) return byId;
  const pick = PICKS.find((p) => p.key === q.get("pick")) ?? PICKS[0];
  return ((pick ? recordFor(pick) : undefined) ?? PREVIEW_TRANSACTION_DETAILS[0])?.id ?? "";
}

export function ProtoTransactionDetails() {
  const [id, setId] = useState(() => initialId());
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const detail = PREVIEW_TRANSACTION_DETAILS.find((d) => d.id === id) ?? PREVIEW_TRANSACTION_DETAILS[0];
  const picks = useMemo(() => PICKS.map((p) => ({ ...p, id: recordFor(p)?.id ?? null })), []);
  if (!detail) return null;

  const steps = buildJourney(detail);
  const outcomeStep = steps[steps.length - 1];

  return (
    <div className="min-h-screen">
      <div className="border-b border-status-warning/30 bg-status-warning/[0.06] px-4 py-1.5 text-center text-meta font-medium text-status-warning">
        <Icon name="alert" size={12} className="mr-1.5 inline -translate-y-px" />
        Development authentication — not secure
      </div>
      <div className="border-b border-line-subtle bg-surface-panel/60 px-4 py-1.5 text-center text-meta text-ink-secondary">
        Design prototype · the app&apos;s local preview records only · no API request and no transaction action
      </div>

      <div className="flex">
        <Rail />
        <main className="min-w-0 flex-1 px-8 py-8 xl:px-10">
          <div className="mx-auto max-w-[min(1680px,100%)] space-y-8">
            {/* Prototype tool: switch between preview records to see every kind of outcome. */}
            <div className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-line px-4 py-3">
              <span className="mr-1 text-meta font-medium text-ink-muted">Preview record</span>
              {picks.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  disabled={!p.id}
                  aria-pressed={p.id === id}
                  onClick={() => p.id && setId(p.id)}
                  className={cx(
                    "rounded-pill border px-3 py-1 text-ui font-medium transition-colors duration-hover disabled:cursor-not-allowed disabled:opacity-40",
                    p.id === id ? "border-signal bg-signal/10 text-ink-primary" : "border-line-control text-ink-secondary hover:border-signal/60 hover:text-signal",
                  )}
                >
                  {p.label}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-2 text-ui text-ink-muted">
                <span>All 57</span>
                <select value={id} onChange={(e) => setId(e.target.value)} className="rounded-pill border border-line-control bg-surface-panel px-3 py-1 text-ui text-ink-body">
                  {PREVIEW_TRANSACTION_DETAILS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {shortId(d.id)} · {d.outcome} · {d.policy ? POLICY_NAMES[d.policy] : "no policy"} · {formatUsd(d.amountUsd)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Everything below is keyed by the record, so choosing another one replays the whole page. */}
            <div key={detail.id} className="space-y-8">
              <header className="space-y-5">
                <a href="/prototype-history.html" className="inline-flex items-center gap-1.5 rounded-pill border border-line-control px-4 py-1.5 text-ui font-medium text-ink-secondary hover:border-signal/60 hover:text-signal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal">
                  <Icon name="arrowRight" size={14} className="rotate-180" />
                  Back to history
                </a>
                <div className="flex flex-wrap items-end justify-between gap-6">
                  <div className="min-w-0 space-y-3">
                    <p className="eyebrow text-signal">Transaction</p>
                    <h1 className="font-serif-display text-heading-sm text-ink-primary">Transaction details</h1>
                    <p className="break-all font-mono text-ui text-ink-secondary">{detail.id}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <MandatoryLabel kind="simulated" />
                      <ProvenanceChip prefix="Source" label="Preview data" caution />
                      <Badge variant="plain" className="border-line bg-surface-panel/40 text-ink-secondary">
                        <span className="h-1.5 w-1.5 rounded-full bg-steel" aria-hidden="true" />
                        Not connected
                      </Badge>
                    </div>
                  </div>
                </div>
              </header>

              {/* The outcome, first: a seal that draws and is pressed once, with the record's own words for it. */}
              <Card aria-label="Outcome" as="section" className="relative overflow-hidden">
                <div className="relative grid gap-6 px-8 py-7 lg:grid-cols-[auto_1fr_auto] lg:items-center">
                  <div className="td-stamp relative" data-play="true">
                    {outcomeStep ? (
                      <div data-play="true">
                        <StatusMark step={outcomeStep} size={72} />
                      </div>
                    ) : null}
                  </div>
                  <div className="min-w-0 space-y-2">
                    <div className="td-sheen relative inline-flex overflow-hidden rounded-pill">
                      <OutcomeBadge outcome={detail.outcome} />
                    </div>
                    <p className="text-body-sm text-ink-secondary">{OUTCOME_TEXT[detail.outcome]}</p>
                    <p className="text-ui text-ink-muted">Created {formatDateTime(detail.createdAt)}</p>
                  </div>
                  <div className="space-y-1 lg:text-right">
                    <p className="font-serif-display text-heading-sm leading-none text-ink-primary">
                      {detail.senderCountry} <span className="text-ink-muted">→</span> {detail.receiverCountry}
                    </p>
                    <p className="text-ui text-ink-muted">
                      Corridor: {detail.corridor ? <span className="text-ink-secondary">{formatCorridor(detail.corridor)}</span> : <Dash />}
                    </p>
                  </div>
                </div>
              </Card>

              <RouteJourney detail={detail} paused={paused} reduced={reduced} onTogglePause={() => setPaused((p) => !p)} />

              <SummaryPanel detail={detail} />

              <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
                <LifecycleTimeline detail={detail} />
                {/* Provenance, then the venue split, so this column runs with the lifecycle instead of ending early. */}
                <div className="space-y-6">
                  <ProvenancePanel detail={detail} />
                  <VenueSplit detail={detail} />
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
