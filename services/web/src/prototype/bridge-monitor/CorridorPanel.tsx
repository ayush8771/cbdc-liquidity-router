import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "../../components/ui/Icon";
import { modeName, valuesProvenanceName, type VenueStateView } from "../../features/bridges/types";
import { dataSourceName, formatFeeFraction, type CorridorView, type VenueView } from "../../features/network/types";
import { formatDate, formatPercent, formatUsd } from "../vendor/lib/format";
import { SCENARIOS, scenarioName, type HistoryView, type StateFixture } from "./data";
import { Button } from "../shared/ui/button";
import { Badge, MandatoryLabel, ProvenanceChip } from "../shared/ui/badge";
import { Card } from "../shared/ui/card";

/*
 * One corridor. Four kinds of information are kept visibly apart, because the data model keeps them apart:
 *   Reference    static project data: fee, baseline capacity, data-source tag (never live liquidity)
 *   Simulated    a state for a date or scenario: liquidity, congestion, corridor risk, baseline cost (never live)
 *   Placeholder  a value the engine filled with a fixed stand-in (corridor risk 0.0 when its warning says so)
 *   Not provided availability, health and status: the API has none, so none is shown and none is worked out
 * A level (the tank) is liquidity against the venue's baseline capacity, both exactly as the fixtures give them.
 */

const raw = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });

export function Kind({ kind }: { kind: "reference" | "placeholder" | "unavailable" }) {
  if (kind === "placeholder") return <ProvenanceChip label="Placeholder" caution />;
  if (kind === "reference") return <Badge variant="plain" className="border-line-control text-ink-secondary">Reference</Badge>;
  return <Badge variant="plain" className="bm-hatch border-dashed border-line text-ink-body">Not provided</Badge>;
}

function Row({ term, children }: { term: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-4 border-b border-line-subtle py-2.5 text-ui last:border-b-0">
      <dt className="text-ink-muted">{term}</dt>
      <dd className="min-w-0 text-ink-body">{children}</dd>
    </div>
  );
}

const Unavailable = ({ children = "Not provided by the API" }: { children?: ReactNode }) => (
  <span className="inline-flex flex-wrap items-center gap-2 text-ink-muted">
    <span aria-hidden="true">—</span>
    <span className="sr-only">Not available. </span>
    {children}
  </span>
);

/** A trace over the 30 days the scenario fixture carries. The ends are printed; nothing is read into the shape. */
function Trace({ values, dates, label, format }: { values: number[]; dates: string[]; label: string; format: (n: number) => string }) {
  const w = 220;
  const h = 40;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / Math.max(1, values.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 4 - ((v - min) / span) * (h - 8)).toFixed(1)}`);
  const first = values[0];
  const last = values[values.length - 1];
  const summary = first === undefined || last === undefined ? label : `${label}: ${format(first)} on ${formatDate(dates[0] ?? "")} to ${format(last)} on ${formatDate(dates[dates.length - 1] ?? "")}`;
  return (
    <figure className="space-y-1.5">
      <figcaption className="text-meta font-medium text-ink-muted">{label}</figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-10 w-full max-w-[14rem]" role="img" aria-label={summary}>
        <line x1="2" x2={w - 2} y1={h - 2} y2={h - 2} stroke="rgb(var(--c-slate))" strokeWidth="1" />
        <polyline points={pts.join(" ")} pathLength={1} fill="none" stroke="rgb(var(--c-signal))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="bm-draw" />
      </svg>
      <p className="text-meta text-ink-muted">
        <span className="tabular-nums text-ink-secondary">{first === undefined ? "—" : format(first)}</span> → <span className="tabular-nums text-ink-secondary">{last === undefined ? "—" : format(last)}</span>
        <span className="ml-2">{dates.length} days</span>
      </p>
    </figure>
  );
}

/** A venue's level: how much of its baseline capacity the simulated liquidity is. Absent state is hatched, never empty-looking. */
function Tank({ venue, live, index }: { venue: VenueView; live: VenueStateView | undefined; index: number }) {
  const capacity = venue.baselineCapacityUsd;
  const liquidity = live?.liquidityUsd;
  const share = liquidity === undefined ? null : liquidity / capacity;
  const level = share === null ? 0 : Math.min(1, Math.max(0, share));
  return (
    <li className="bm-in flex min-w-0 flex-col items-center gap-2.5 text-center" style={{ "--i": index + 1 } as CSSProperties}>
      <div className="min-h-[2.75rem]">
        {liquidity === undefined ? (
          <p className="text-ui text-ink-muted">
            <span aria-hidden="true">—</span>
            <span className="sr-only">Liquidity not available. </span>
            <span className="block text-meta">Not in the fixtures</span>
          </p>
        ) : (
          <>
            <p className="text-body-sm font-semibold tabular-nums text-copper">{formatUsd(liquidity)}</p>
            <p className="text-meta text-ink-muted">simulated liquidity</p>
          </>
        )}
      </div>
      <div className="relative h-44 w-full max-w-[7rem] overflow-hidden rounded-[14px] border border-line-control bg-surface-panel/60" style={{ "--tank-h": "11rem" } as CSSProperties}>
        {/* The baseline capacity is the top of the tank. */}
        <span aria-hidden="true" className="absolute inset-x-0 top-0 z-10 border-t border-dashed border-ink-muted/60" />
        {liquidity === undefined ? (
          <div aria-hidden="true" className="bm-hatch absolute inset-0" />
        ) : (
          <div
            role="meter"
            aria-label={`Venue ${venue.slot + 1} simulated liquidity against its baseline capacity`}
            aria-valuemin={0}
            aria-valuemax={capacity}
            aria-valuenow={Math.min(liquidity, capacity)}
            aria-valuetext={`${formatUsd(liquidity)} of ${formatUsd(capacity)} baseline capacity (${formatPercent(share ?? 0)})`}
            className="bm-level absolute inset-0 origin-bottom bg-gradient-to-t from-signal/25 to-signal/60"
            style={{ "--level": level } as CSSProperties}
          />
        )}
        {/* The bright meniscus rides on its own transform, so neither it nor the fill animates a layout property. */}
        {liquidity === undefined ? null : <span aria-hidden="true" className="bm-cap absolute inset-x-0 bottom-0 h-0.5 bg-signal" style={{ "--level": level } as CSSProperties} />}
      </div>
      <div className="space-y-1">
        <p className="text-meta text-ink-muted">
          <span className="tabular-nums text-ink-secondary">{share === null ? "—" : formatPercent(share)}</span> of {formatUsd(capacity)} <span className="sr-only">baseline capacity</span>
        </p>
        <p className="flex flex-wrap items-center justify-center gap-1.5">
          <span className="text-meta font-medium text-ink-primary">Venue {venue.slot + 1}</span>
        </p>
        <p className="text-meta text-ink-muted tabular-nums">{formatFeeFraction(venue.feePct)} fee</p>
        <div className="flex min-h-[1.5rem] justify-center">{venue.dataSourceTag === "synthetic_bridge_expansion" ? <MandatoryLabel kind="syntheticVenue" /> : <span className="text-meta text-ink-muted">{dataSourceName(venue.dataSourceTag)}</span>}</div>
      </div>
    </li>
  );
}

function VenueDetail({ venue, live, history, open, onToggle }: { venue: VenueView; live: VenueStateView | undefined; history: HistoryView | undefined; open: boolean; onToggle: () => void }) {
  const uid = useId();
  const share = live ? live.liquidityUsd / venue.baselineCapacityUsd : null;
  return (
    <li className="border-t border-line-subtle first:border-t-0">
      <h4>
        <button type="button" id={`${uid}-b`} aria-expanded={open} aria-controls={`${uid}-p`} onClick={onToggle} className="flex w-full items-center gap-4 rounded-card px-4 py-3 text-left">
          <span className="min-w-0 flex-1">
            <span className="text-ui font-medium text-ink-primary">Venue {venue.slot + 1}</span>
            <span className="ml-3 text-meta text-ink-muted">
              {formatFeeFraction(venue.feePct)} fee · baseline {formatUsd(venue.baselineCapacityUsd)}
              {live ? ` · liquidity ${formatUsd(live.liquidityUsd)}` : ""}
            </span>
          </span>
          <Icon name="chevronDown" size={16} className="bm-chevron shrink-0 text-ink-muted" />
        </button>
      </h4>
      <div id={`${uid}-p`} role="region" aria-labelledby={`${uid}-b`} className="bm-acc" data-open={open} inert={!open}>
        <div>
          <div className="bm-acc-inner border-t border-line-subtle px-4 pb-4 pt-2">
            <dl>
              <Row term="Fee">
                {formatFeeFraction(venue.feePct)} <Kind kind="reference" />
              </Row>
              <Row term="Data source">
                <span className="inline-flex flex-wrap items-center gap-2">
                  {dataSourceName(venue.dataSourceTag)}
                  {venue.dataSourceTag === "synthetic_bridge_expansion" ? <MandatoryLabel kind="syntheticVenue" /> : null}
                  <Kind kind="reference" />
                </span>
              </Row>
              <Row term="Baseline capacity">
                <span className="inline-flex flex-wrap items-center gap-2">
                  {formatUsd(venue.baselineCapacityUsd)} <Kind kind="reference" />
                  <span className="text-meta text-ink-muted">static metadata, not live liquidity</span>
                </span>
              </Row>
              <Row term="Liquidity">
                {live ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className="tabular-nums text-copper">{formatUsd(live.liquidityUsd)}</span>
                    <MandatoryLabel kind="simulated" />
                    <span className="text-meta text-ink-muted">{share === null ? "" : `${formatPercent(share)} of baseline`}</span>
                  </span>
                ) : (
                  <Unavailable>Not in the fixtures for this selection</Unavailable>
                )}
              </Row>
              <Row term="Congestion">
                {live ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className="tabular-nums">{raw.format(live.congestion)}</span>
                    <MandatoryLabel kind="simulated" />
                    <span className="text-meta text-ink-muted">raw number: the contract gives it no unit or scale</span>
                  </span>
                ) : (
                  <Unavailable>Not in the fixtures for this selection</Unavailable>
                )}
              </Row>
              <Row term="Values">{live ? valuesProvenanceName(live.valuesProvenance) : <Unavailable>—</Unavailable>}</Row>
            </dl>
            {history ? (
              <div className="mt-3 grid gap-5 border-t border-line-subtle pt-4 sm:grid-cols-2">
                <Trace label="Liquidity, 30 days" values={history.liquidityUsd} dates={history.dates} format={formatUsd} />
                <Trace label="Congestion (raw), 30 days" values={history.congestion} dates={history.dates} format={(n) => raw.format(n)} />
              </div>
            ) : live ? (
              <p className="mt-3 border-t border-line-subtle pt-3 text-meta text-ink-muted">This fixture carries no history for the venue.</p>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}

type PanelProps = {
  corridor: CorridorView;
  state: StateFixture | null;
  /** Why there is no state, in words; shown instead of numbers. */
  missing: string | null;
  /** Identifiers behind the missing state (scenario ID, endpoint): diagnostic, shown under the sentence. */
  missingDetail?: string;
  mode: string;
  scenarioId: string | undefined;
  index: number;
  /** Changes when the selection does, so the levels animate to their new values. */
  animKey: string;
};

export function CorridorPanel({ corridor, state, missing, missingDetail, mode, scenarioId, index }: PanelProps) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const view = state?.view;
  const scenario = scenarioId ? SCENARIOS.find((s) => s.scenarioId === scenarioId) : undefined;
  const placeholderRisk = view?.warnings.some((w) => w.code === "RISK_FALLBACK_USED") ?? false;
  const [from = "", to = ""] = corridor.corridor.split("->");

  // A level rises from empty when it first appears (CSS), and moves to the new value when the selection changes (transition).
  const toggle = (uid: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  const allOpen = open.size === corridor.venues.length;

  return (
    <Card
      as="section"
      active={!!view}
      aria-label={`Bridge state ${from} to ${to}`}
      className="bm-in relative overflow-hidden"
      style={{ "--i": index } as CSSProperties}
    >
      <header className="relative flex flex-wrap items-center justify-between gap-4 border-b border-line-subtle px-6 py-5">
        <div className="min-w-0 space-y-1">
          <h3 className="font-serif-display text-title leading-none text-ink-primary">
            <span className="text-silver">{from}</span> <span className="text-ink-muted">→</span> <span className="text-signal">{to}</span>
          </h3>
          <p className="text-ui text-ink-muted">
            {view ? `${formatDate(view.date)} · ${modeName(view.mode)}${view.scenarioId ? ` · ${scenarioName(view.scenarioId)}` : ""}` : `${corridor.venues.length} venues · reference data only for this selection`}
          </p>
        </div>
        <MandatoryLabel kind="simulated" />
      </header>

      <div className="relative grid gap-8 p-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="eyebrow">Liquidity against baseline capacity</h4>
            <p className="text-meta text-ink-muted">Dashed line: baseline capacity (reference). Level: simulated liquidity.</p>
          </div>
          <ul className="grid grid-cols-3 gap-4">
            {corridor.venues.map((v, i) => (
              <Tank key={v.bridgeUid} venue={v} live={view?.venues.find((x) => x.bridgeUid === v.bridgeUid)} index={i} />
            ))}
          </ul>
          {missing ? (
            /* One flat notice, not a panel inside a panel: the hatch marks "absent" as a left edge, so the
               sentence sits on a plain surface and keeps its contrast. */
            <div role="status" className="flex items-stretch gap-3 border-l-2 border-dashed border-line pl-3">
              <span aria-hidden="true" className="bm-hatch w-1.5 shrink-0 rounded-pill" />
              <div className="space-y-1 py-1">
                <p className="text-ui text-ink-secondary">{missing}</p>
                {missingDetail ? <p className="font-mono text-meta text-ink-muted">{missingDetail}</p> : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-5">
          <dl>
            <Row term="Corridor risk">
              {view ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="tabular-nums">{raw.format(view.corridorRisk)}</span>
                  {placeholderRisk ? <Kind kind="placeholder" /> : <MandatoryLabel kind="simulated" />}
                </span>
              ) : (
                <Unavailable>Not in the fixtures for this selection</Unavailable>
              )}
            </Row>
            <Row term="Baseline cost">
              {view ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="tabular-nums">{raw.format(view.baselineCostPct)}</span>
                  <MandatoryLabel kind="simulated" />
                  <span className="text-meta text-ink-muted">raw, no unit stated</span>
                </span>
              ) : (
                <Unavailable>Not in the fixtures for this selection</Unavailable>
              )}
            </Row>
            <Row term="Data split">{view ? <Badge variant="plain" className="border-line-control text-ink-primary">{view.split}</Badge> : <Unavailable>—</Unavailable>}</Row>
            {mode === "scenario" && scenario ? (
              <Row term="Scenario">
                <span className="block">{scenario.description}</span>
                <span className="mt-1 block text-meta text-ink-muted">
                  Liquidity ×{raw.format(scenario.liquidityMultiplier)} · congestion ×{raw.format(scenario.congestionMultiplier)} · fee-cheapest venue liquidity ×{raw.format(scenario.cheapestVenueLiquidityMultiplier)}
                </span>
              </Row>
            ) : null}
            <Row term="Availability">
              <Kind kind="unavailable" />
            </Row>
            <Row term="Health">
              <Kind kind="unavailable" />
            </Row>
            <Row term="Status">
              <Kind kind="unavailable" />
            </Row>
          </dl>
          {view && view.warnings.length > 0 ? (
            <section aria-label={`Warnings for ${from} to ${to}`} className="space-y-2.5">
              <h4 className="eyebrow">Warnings</h4>
              <ul className="space-y-2.5">
                {view.warnings.map((w) => (
                  <li key={`${w.code}:${w.message}`} className="space-y-1 text-ui">
                    <p className="text-ink-body">{w.message}</p>
                    <p className="text-meta text-ink-muted">
                      Code <code className="font-mono text-ink-secondary">{w.code}</code>
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>

      <div className="relative border-t border-line-subtle px-6 pb-6 pt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-body-xs font-medium text-ink-primary">Venue details</h4>
          <Button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set(corridor.venues.map((v) => v.bridgeUid)))} variant="outline" size="sm" className="bm-chip">
            {allOpen ? "Collapse all" : "Expand all"}
          </Button>
        </div>
        {/* A hairline-divided list, not a stack of cards: the corridor panel is already the card. */}
        <ul>
          {corridor.venues.map((v) => (
            <VenueDetail key={v.bridgeUid} venue={v} live={view?.venues.find((x) => x.bridgeUid === v.bridgeUid)} history={state?.history?.[v.bridgeUid]} open={open.has(v.bridgeUid)} onToggle={() => toggle(v.bridgeUid)} />
          ))}
        </ul>
      </div>
    </Card>
  );
}
