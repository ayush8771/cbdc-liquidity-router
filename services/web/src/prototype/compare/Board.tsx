import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { modeName } from "../../features/bridges/types";
import type { ComparedAllocationView, ComparedDecisionView, ComparisonView, PolicyColumnView } from "../../features/compare/types";
import { POLICY_NAMES, type PolicyTier } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { formatCorridor, formatDate, formatFeeFraction, formatPercent, formatUsd } from "../vendor/lib/format";
import { Card } from "../shared/ui/card";
import { Badge, MandatoryLabel, OutcomeBadge, PolicyCell } from "../shared/ui/badge";

/*
 * The comparison board: one column per policy, in the order they were asked for, and aligned rows underneath.
 * Every number is the engine's, as the fixture gives it. Nothing is ranked, scored, recommended or coloured as better or
 * worse, and there are no differences-as-savings: where policies differ, the board only marks the row "differs" and draws
 * the values on one shared scale. What is drawn by this page rather than given by the engine is marked "Calculated".
 */

type ResultColumn = Extract<PolicyColumnView, { kind: "result" }>;
// A skipped policy carries no tier of its own: the contract's fixed tiers, so the experimental policy keeps its Experimental label.
const TIER_OF: Record<string, PolicyTier> = { waterfall: "default", cheapestFeasible: "baseline", ppoProjected: "experimental" };

type Kind = "engine" | "simulated" | "placeholder" | "calculated";

export function KindChip({ kind }: { kind: Kind | "none" }) {
  if (kind === "simulated") return <MandatoryLabel kind="simulated" />;
  if (kind === "placeholder") return <MandatoryLabel kind="placeholderWeights" />;
  if (kind === "calculated") return <Badge variant="plain" className="cp-chip border-dashed border-signal/60 text-signal">Calculated</Badge>;
  if (kind === "none") return <Badge variant="plain" className="cp-hatch border-dashed border-line text-ink-muted">Not provided</Badge>;
  return <Badge variant="plain" className="border-line-control text-ink-secondary">Engine</Badge>;
}

const raw = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const ordinal = (n: number) => (n === 0 ? "Shown first" : n === 1 ? "Shown second" : n === 2 ? "Shown third" : `Shown #${n + 1}`);

/** A bar on a scale the whole row shares. Decorative: the number is always written beside it. */
function ScaleBar({ share, col, tone = "signal" }: { share: number; col: number; tone?: "signal" | "money" | "hatch" }) {
  const s = Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
  return (
    <span aria-hidden="true" className="block h-2 overflow-hidden rounded-[3px] bg-surface-floating/70">
      <span
        className={cx("cp-grow block h-full rounded-[3px]", tone === "signal" && "bg-signal/70", tone === "money" && "bg-copper")}
        style={{ width: `${s * 100}%`, "--col": col, ...(tone === "hatch" ? { backgroundImage: "repeating-linear-gradient(135deg, rgb(var(--c-fog) / 0.7) 0 2px, transparent 2px 6px)" } : {}) } as CSSProperties}
      />
    </span>
  );
}

type Ctx = { amount: number; maxFee: number };
type Def = {
  id: string;
  label: ReactNode;
  kind: Kind | null;
  hint?: string;
  /** What is compared to decide whether the row differs. */
  value: (d: ComparedDecisionView) => unknown;
  cell: (d: ComparedDecisionView, col: number, ctx: Ctx) => ReactNode;
};

const two = (label: string, value: ReactNode) => (
  <span className="block text-meta text-ink-muted">
    {label} <span className="tabular-nums text-ink-secondary">{value}</span>
  </span>
);

function venueDef(venue: ComparedAllocationView): Def {
  const find = (d: ComparedDecisionView) => d.allocations.find((a) => a.bridgeUid === venue.bridgeUid);
  return {
    id: `venue-${venue.bridgeUid}`,
    label: (
      <span className="block space-y-1">
        <span className="block font-mono text-ui text-ink-primary">{venue.bridgeUid}</span>
        <span className="block text-meta text-ink-muted">
          {formatFeeFraction(venue.feePct)} fee · {formatUsd(venue.liquidityUsd)} liquidity
        </span>
        {venue.dataSourceTag === "synthetic_bridge_expansion" ? <MandatoryLabel kind="syntheticVenue" /> : null}
      </span>
    ),
    kind: "simulated",
    hint: "Fee and liquidity are the venue's values in the compared state.",
    value: (d) => {
      const a = find(d);
      return a ? [a.shareRequested, a.amountRequestedUsd, a.amountExecutedUsd] : null;
    },
    cell: (d, col) => {
      const a = find(d);
      if (!a) return <span className="text-ink-muted">—</span>;
      if (a.amountRequestedUsd === 0 && a.shareRequested === 0) {
        return (
          <span className="block space-y-1.5">
            <span className="block text-ui tabular-nums text-ink-secondary">{formatPercent(0)}</span>
            <ScaleBar share={0} col={col} />
            <span className="block text-meta text-ink-muted">Not requested</span>
          </span>
        );
      }
      const used = a.liquidityUsd > 0 ? a.amountExecutedUsd / a.liquidityUsd : null;
      return (
        <span className="block space-y-1.5">
          <span className="block text-body-xs font-semibold tabular-nums text-ink-primary">{formatPercent(a.shareRequested)}</span>
          <ScaleBar share={a.shareRequested} col={col} />
          {two("Requested", formatUsd(a.amountRequestedUsd))}
          {two("Executed", <span className="text-copper tabular-nums">{formatUsd(a.amountExecutedUsd)}</span>)}
          {a.amountClippedUsd > 0 ? <span className="block text-meta font-medium text-status-warning tabular-nums">Clipped {formatUsd(a.amountClippedUsd)}</span> : null}
          {used !== null ? (
            <span className="block text-meta text-ink-muted">
              Uses <span className="tabular-nums text-ink-secondary">{formatPercent(used)}</span> of its liquidity <KindChip kind="calculated" />
            </span>
          ) : null}
        </span>
      );
    },
  };
}

function sectionsFor(results: ResultColumn[]): { title: string; right?: ReactNode; rows: Def[] }[] {
  const seen = new Set<string>();
  const venues: ComparedAllocationView[] = [];
  for (const r of results) {
    for (const a of r.decision.allocations) {
      if (seen.has(a.bridgeUid)) continue;
      seen.add(a.bridgeUid);
      venues.push(a);
    }
  }
  return [
    {
      title: "Outcome",
      rows: [
        { id: "outcome", label: "Outcome", kind: "engine", value: (d) => d.outcome, cell: (d) => <OutcomeBadge outcome={d.outcome} /> },
        {
          id: "feasibility",
          label: "Feasibility",
          kind: "engine",
          value: (d) => [d.feasibility.allowed, d.feasibility.reason],
          cell: (d) => (
            <span className="block text-ui text-ink-body">
              {d.feasibility.allowed ? "Allowed" : "Not allowed"}
              {d.feasibility.reason ? <span className="block text-meta text-ink-muted">{d.feasibility.reason}</span> : null}
            </span>
          ),
        },
      ],
    },
    {
      title: "Amounts",
      rows: [
        {
          id: "executed",
          label: "Executed",
          kind: "engine",
          hint: "Bars use one scale: the requested amount.",
          value: (d) => d.totals.executedUsd,
          cell: (d, col, ctx) => (
            <span className="block space-y-1.5">
              <span className="block text-body-xs font-semibold tabular-nums text-copper">{formatUsd(d.totals.executedUsd)}</span>
              <ScaleBar share={d.totals.executedUsd / ctx.amount} col={col} tone="money" />
            </span>
          ),
        },
        {
          id: "unrouted",
          label: "Unrouted",
          kind: "engine",
          hint: "Requested amount minus executed.",
          value: (d) => d.totals.unroutedAmountBasedUsd,
          cell: (d, col, ctx) => (
            <span className="block space-y-1.5">
              <span className="block text-body-xs font-semibold tabular-nums text-copper">{formatUsd(d.totals.unroutedAmountBasedUsd)}</span>
              <ScaleBar share={d.totals.unroutedAmountBasedUsd / ctx.amount} col={col} tone="hatch" />
            </span>
          ),
        },
        {
          id: "completion",
          label: "Completion",
          kind: "engine",
          value: (d) => d.totals.completionRatio,
          cell: (d, col) => (
            <span className="block space-y-1.5">
              <span className="block text-body-xs font-semibold tabular-nums text-ink-primary">{formatPercent(d.totals.completionRatio)}</span>
              <ScaleBar share={d.totals.completionRatio} col={col} />
            </span>
          ),
        },
        { id: "bridges", label: "Bridges used", kind: "engine", value: (d) => d.totals.bridgesUsed, cell: (d) => <span className="text-body-xs font-semibold tabular-nums text-ink-primary">{d.totals.bridgesUsed}</span> },
      ],
    },
    {
      title: "Metrics",
      right: <MandatoryLabel kind="placeholderWeights" />,
      rows: [
        {
          id: "fee",
          label: "Fee cost",
          kind: "engine",
          hint: "Bars use one scale: the largest fee cost on the board.",
          value: (d) => d.metrics.feeCostUsd,
          cell: (d, col, ctx) => (
            <span className="block space-y-1.5">
              <span className="block text-body-xs font-semibold tabular-nums text-copper">{formatUsd(d.metrics.feeCostUsd)}</span>
              <ScaleBar share={ctx.maxFee > 0 ? d.metrics.feeCostUsd / ctx.maxFee : 0} col={col} tone="money" />
            </span>
          ),
        },
        { id: "latency", label: "Latency term", kind: "placeholder", hint: "Raw: no unit is stated.", value: (d) => d.metrics.latencyTerm, cell: (d) => <span className="tabular-nums text-ui text-ink-body">{raw.format(d.metrics.latencyTerm)}</span> },
        { id: "risk", label: "Risk term", kind: "placeholder", hint: "Raw: no unit is stated.", value: (d) => d.metrics.riskTerm, cell: (d) => <span className="tabular-nums text-ui text-ink-body">{raw.format(d.metrics.riskTerm)}</span> },
        { id: "reward", label: "Reward (amount-based)", kind: "placeholder", hint: "Raw: no unit is stated.", value: (d) => d.metrics.rewardAmountBased, cell: (d) => <span className="tabular-nums text-ui text-ink-body">{raw.format(d.metrics.rewardAmountBased)}</span> },
      ],
    },
    { title: "Allocation by venue", rows: venues.map(venueDef) },
    {
      title: "Warnings",
      rows: [
        {
          id: "warnings",
          label: "Warnings",
          kind: "engine",
          value: (d) => d.warnings.map((w) => w.code),
          cell: (d) =>
            d.warnings.length === 0 ? (
              <span className="text-ui text-ink-muted">No warnings.</span>
            ) : (
              <ul className="space-y-2">
                {d.warnings.map((w) => (
                  <li key={`${w.code}:${w.message}`} className="space-y-1">
                    <code className="rounded-pill border border-line px-2 py-0.5 text-meta text-ink-secondary">{w.code}</code>
                    <span className="block text-meta text-ink-body">{w.message}</span>
                  </li>
                ))}
              </ul>
            ),
        },
      ],
    },
  ];
}

export function ComparisonBoard({ comparison }: { comparison: ComparisonView }) {
  const [onlyDiff, setOnlyDiff] = useState(false);
  const cols = comparison.columns;
  const n = cols.length;
  const results = cols.filter((c): c is ResultColumn => c.kind === "result");
  const sections = useMemo(() => sectionsFor(results), [results]);
  const ctx: Ctx = { amount: comparison.transaction.amountUsd || 1, maxFee: Math.max(0, ...results.map((r) => r.decision.metrics.feeCostUsd)) };
  const differs = (def: Def) => results.length > 1 && new Set(results.map((r) => JSON.stringify(def.value(r.decision)))).size > 1;
  const allRows = sections.flatMap((s) => s.rows);
  const diffCount = allRows.filter(differs).length;
  const template = `minmax(9rem,13rem) repeat(${n}, minmax(0, 1fr))`;

  return (
    <section aria-label="Comparison board" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-body-sm font-medium text-ink-primary">Side by side</h2>
        <label className="inline-flex cursor-pointer items-center gap-3 rounded-pill border border-line-control px-4 py-1.5 text-ui font-medium text-ink-secondary focus-within:ring-2 focus-within:ring-signal focus-within:ring-offset-2 focus-within:ring-offset-obsidian hover:border-signal/60">
          <input type="checkbox" role="switch" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} disabled={results.length < 2} className="sr-only" />
          <span aria-hidden="true" className={cx("relative h-4 w-7 rounded-pill border transition-colors duration-hover", onlyDiff ? "border-signal bg-signal/30" : "border-line-control bg-surface-panel")}>
            {/* The knob travels on transform, not `left`: `left` relays out the track every frame, and
                `transition: all` would animate whatever property changed next. */}
            <span
              className={cx(
                "absolute left-0.5 top-0.5 h-2.5 w-2.5 rounded-full transition-[transform,background-color] duration-hover ease-command",
                onlyDiff ? "translate-x-3 bg-signal" : "translate-x-0 bg-ink-muted",
              )}
            />
          </span>
          Only rows that differ
          <KindChip kind="calculated" />
          <span className="text-meta text-ink-muted">{results.length < 2 ? "needs two results" : `${diffCount} of ${allRows.length}`}</span>
        </label>
      </div>

      <Card role="table" aria-label="Policies side by side" className="cp-board overflow-hidden">
        {/* The policies, dealt onto the board in the order they were chosen. */}
        <div role="row" className="grid items-stretch gap-0 border-b border-line" style={{ gridTemplateColumns: template }}>
          <div role="columnheader" className="flex items-end px-4 pb-3 pt-4 text-meta font-medium text-ink-muted">Policy</div>
          {cols.map((c, i) => (
            <div key={c.policy} role="columnheader" data-col={i} className="cp-cell p-3">
              <div className="cp-deal h-full space-y-2 rounded-card border border-line bg-surface-panel p-4" style={{ "--col": i } as CSSProperties}>
                <p className="eyebrow">{ordinal(i)}</p>
                <h3 className="text-body-xs font-semibold text-ink-primary">{POLICY_NAMES[c.policy] ?? c.policy}</h3>
                <div className="text-ui">
                  <PolicyCell policy={c.policy} tier={c.kind === "result" ? c.decision.policyTier : (TIER_OF[c.policy] ?? null)} />
                </div>
                {c.kind === "result" ? (
                  <p className="font-mono text-meta text-ink-muted" title={c.decision.decisionId}>
                    {c.decision.decisionId.slice(0, 14)}…
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-2 text-meta font-medium text-ink-secondary">
                    <Badge variant="plain" className="cp-hatch border-dashed border-line">Skipped</Badge>
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        {sections.map((section) => (
          <div key={section.title} role="rowgroup">
            <div className="flex items-center justify-between gap-3 border-b border-line-subtle bg-surface-panel/50 px-4 py-2">
              <h3 className="eyebrow">{section.title}</h3>
              {section.right}
            </div>
            {section.rows.map((def) => {
              const d = differs(def);
              const hidden = onlyDiff && !d;
              return (
                <div key={def.id} className="cp-fold" data-hidden={hidden} aria-hidden={hidden || undefined} inert={hidden}>
                  <div>
                    <div role="row" className="cp-row grid items-stretch border-b border-line-subtle" style={{ gridTemplateColumns: template }}>
                      <div role="rowheader" className="cp-cell space-y-1 px-4 py-3">
                        <span className="block text-ui font-medium text-ink-body">{def.label}</span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          {def.kind ? <KindChip kind={def.kind} /> : null}
                          {d ? <Badge variant="plain" className="border-iris/50 text-iris">differs</Badge> : null}
                        </span>
                        {def.hint ? <span className="block text-meta text-ink-muted">{def.hint}</span> : null}
                      </div>
                      {cols.map((c, i) => (
                        <div key={c.policy} role="cell" data-col={i} className="cp-cell min-w-0 px-4 py-3">
                          {c.kind === "result" ? def.cell(c.decision, i, ctx) : <span className="cp-hatch block rounded-[4px] px-2 py-1 text-meta text-ink-muted"><span className="rounded-[3px] bg-surface-card/90 px-1.5 py-0.5">No result</span></span>}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </Card>

      {cols.some((c) => c.kind === "skipped") ? (
        <ul aria-label="Skipped policies" className="space-y-2">
          {cols.flatMap((c) =>
            c.kind === "skipped"
              ? [
                  <li key={c.policy} className="rounded-card border border-dashed border-line px-4 py-3 text-ui text-ink-secondary">
                    <span className="font-medium text-ink-body">{POLICY_NAMES[c.policy] ?? c.policy} was skipped.</span> The engine did not run this policy, so there is no result for it. The comparison was still saved.{" "}
                    <code className="text-ink-body">{c.code}</code>: {c.message}
                  </li>,
                ]
              : [],
          )}
        </ul>
      ) : null}

      <p className="text-meta text-ink-muted">
        Latency, risk and reward use reward weights that are placeholders ({results[0]?.decision.metrics.weightsStatus ?? "placeholder"}). They have no stated unit, so they are shown as the engine gave them.
        {" "}{modeName(comparison.stateMode)}, {formatDate(comparison.transaction.simulationDate)}
        {comparison.transaction.corridor ? `, ${formatCorridor(comparison.transaction.corridor)}` : ""}.
      </p>
    </section>
  );
}
