import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "../../components/ui/Icon";
import { Notice } from "../vendor/components/ui/Notice";
import { ProtoRail } from "../shared/ProtoNav";
import { modeName } from "../../features/bridges/types";
import { dataSourceName, formatFeeFraction, provenanceName } from "../../features/network/types";
import { cx } from "../../lib/cx";
import { formatCorridor, formatDate, formatUsd } from "../vendor/lib/format";
import type { Selection } from "./createNetworkGlobe";
import { CORRIDORS, CSS_COLOR, FIXTURE_DATE, NETWORK, PLACES, REFERENCE, corridorOf, placeName, simulatedFor } from "./data";
import { Globe3D } from "./Globe3D";
import { Card } from "../shared/ui/card";
import { Button } from "../shared/ui/button";
import { Badge, MandatoryLabel, ProvenanceChip } from "../shared/ui/badge";

/*
 * DESIGN PROTOTYPE of the desktop Network page, as an interactive 3D globe. It replaces nothing: the real page is
 * src/pages/NetworkPage.tsx (a reference table per corridor), and the app's own globe lives on the Bridge monitor.
 *
 * What each thing on the globe is:
 *   Reference     the corridors, their venues, fees, baseline capacity and data-source tags, and the single-transfer limit
 *                 (the shared network fixture). Static project data.
 *   Simulated     a venue state for a date. The fixtures have one: GBR->PHL on 2024-06-14. Always labelled Simulated.
 *   Illustrative  the country positions (approximate capitals) and the signals that travel along an arc. The signals are an
 *                 illustration of direction. They are not transactions, and nothing is live.
 * There is no availability, health, balance or status anywhere, because the data model has none.
 */

type Kind = "reference" | "illustrative" | "none";
function KindChip({ kind }: { kind: Kind }) {
  if (kind === "illustrative") return <Badge variant="plain" className="border-dotted border-iris/70 text-iris">Illustrative</Badge>;
  if (kind === "none") return <Badge variant="plain" className="nw-hatch border-dashed border-line text-ink-muted">Not in the fixtures</Badge>;
  return <Badge variant="plain" className="border-line-control text-ink-secondary">Reference</Badge>;
}

const dms = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? pos : neg}`;

function Rail() {
  return <ProtoRail active="/network" />;
}

function Section({ title, kind, extra, children, i = 0 }: { title: string; kind?: ReactNode; extra?: ReactNode; children: ReactNode; i?: number }) {
  return (
    <section className="nw-row space-y-3 border-t border-line-subtle pt-5" style={{ "--i": i } as React.CSSProperties}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="eyebrow">{title}</h3>
        <span className="flex items-center gap-2">
          {kind}
          {extra}
        </span>
      </div>
      {children}
    </section>
  );
}

function CorridorPanel({ id }: { id: string }) {
  const ref = REFERENCE[id];
  const state = simulatedFor(id);
  if (!ref) return null;
  const color = CSS_COLOR[id];
  return (
    <div className="nw-scan space-y-5">
      <header className="space-y-1.5">
        <p className="flex items-center gap-2 text-meta font-medium text-ink-muted">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
          Corridor
        </p>
        <h2 className="font-serif-display text-title leading-none text-ink-primary">{formatCorridor(id)}</h2>
        <p className="text-ui text-ink-muted">
          {placeName(ref.senderCountry)} to {placeName(ref.receiverCountry)} · {ref.venues.length} {ref.venues.length === 1 ? "venue" : "venues"}
        </p>
      </header>

      <Section title="Venues" kind={<KindChip kind="reference" />} i={1}>
        <ul className="space-y-2">
          {ref.venues.map((v, i) => (
            <li key={v.bridgeUid} className="nw-row space-y-1.5 rounded-card border border-line-subtle bg-surface-panel/40 px-3.5 py-3" style={{ "--i": i + 2 } as React.CSSProperties}>
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-ui text-ink-primary">{v.bridgeUid}</span>
                {v.dataSourceTag === "synthetic_bridge_expansion" ? <MandatoryLabel kind="syntheticVenue" /> : null}
              </p>
              <dl className="grid grid-cols-3 gap-2 text-meta">
                <div>
                  <dt className="text-ink-muted">Fee</dt>
                  <dd className="tabular-nums text-ink-body">{formatFeeFraction(v.feePct)}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Baseline capacity</dt>
                  <dd className="tabular-nums text-copper">{formatUsd(v.baselineCapacityUsd)}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Data source</dt>
                  <dd className="text-ink-body">{dataSourceName(v.dataSourceTag)}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
        <p className="text-meta text-ink-muted">Baseline capacity is static reference metadata. It is not live liquidity or current availability.</p>
      </Section>

      <Section title="Venue state" kind={state ? <MandatoryLabel kind="simulated" /> : <KindChip kind="none" />} i={5}>
        {state ? (
          <>
            <p className="text-ui text-ink-secondary">
              {formatDate(state.view.date)} · {modeName(state.view.mode)} · {state.view.split} split
            </p>
            <ul className="space-y-1.5">
              {state.view.venues.map((v) => (
                <li key={v.bridgeUid} className="flex flex-wrap items-baseline justify-between gap-2 text-ui">
                  <span className="font-mono text-meta text-ink-secondary">{v.bridgeUid}</span>
                  <span className="tabular-nums text-copper">{formatUsd(v.liquidityUsd)}</span>
                  <span className="text-meta text-ink-muted">congestion {v.congestion} (raw)</span>
                </li>
              ))}
            </ul>
            {state.view.warnings.map((w) => (
              <p key={w.code} className="text-meta text-ink-muted">
                <code className="mr-2 rounded-pill border border-line px-2 py-0.5 text-ink-secondary">{w.code}</code>
                {w.message}
              </p>
            ))}
          </>
        ) : (
          <p className="nw-hatch rounded-card border border-dashed border-line p-3 text-ui text-ink-secondary">
            <span className="rounded-[3px] bg-surface-card/90 px-1.5 py-0.5">There is no venue state for this corridor in the fixtures (they hold {formatCorridor("GBR->PHL")} on {formatDate(FIXTURE_DATE)}).</span>
          </p>
        )}
        <a href={`/prototype-bridge-monitor.html?corridor=${encodeURIComponent(id)}`} className="inline-flex items-center gap-1.5 rounded-pill text-ui font-medium text-signal underline-offset-2 hover:underline">
          Open in the Bridge monitor prototype <Icon name="arrowRight" size={14} />
        </a>
      </Section>

      <Section title="The moving signals" kind={<KindChip kind="illustrative" />} i={6}>
        <p className="text-ui text-ink-secondary">The lights travelling along this arc only show its direction. They are not live transactions, and they show no liquidity, availability or status.</p>
      </Section>
    </div>
  );
}

function CountryPanel({ id, onPick }: { id: string; onPick: (s: Selection) => void }) {
  const place = PLACES.find((p) => p.id === id);
  const corridor = corridorOf(id);
  if (!place) return null;
  const role = corridor?.from === id ? "Sender" : "Receiver";
  return (
    <div className="nw-scan space-y-5">
      <header className="space-y-1.5">
        <p className="text-meta font-medium text-ink-muted">Country</p>
        <h2 className="font-serif-display text-title leading-none text-ink-primary">{place.name}</h2>
        <p className="font-mono text-ui text-ink-muted">{place.id}</p>
      </header>
      {corridor ? (
        <Section title="Corridor" kind={<KindChip kind="reference" />} i={1}>
          <p className="text-ui text-ink-secondary">
            {role} in {formatCorridor(corridor.id)}, which has {REFERENCE[corridor.id]?.venues.length ?? 0} venues.
          </p>
          <Button type="button" onClick={() => onPick({ kind: "corridor", id: corridor.id })} variant="outline" className="nw-chip">
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: CSS_COLOR[corridor.id] }} />
            Show {formatCorridor(corridor.id)}
          </Button>
        </Section>
      ) : null}
      <Section title="Position on the globe" kind={<KindChip kind="illustrative" />} i={2}>
        <p className="tabular-nums text-ui text-ink-body">
          {dms(place.lat, "N", "S")}, {dms(place.lon, "E", "W")}
        </p>
        <p className="text-meta text-ink-muted">Approximate, at the capital city. It shows where the corridor is, not where any bridge is.</p>
      </Section>
      <Section title="What the data has for a country" kind={<KindChip kind="none" />} i={3}>
        <p className="text-ui text-ink-secondary">Nothing beyond its code, its name and the corridor it belongs to. There is no country-level liquidity, availability or status.</p>
      </Section>
    </div>
  );
}

function Overview({ onPick }: { onPick: (s: Selection) => void }) {
  return (
    <div className="nw-scan space-y-5">
      <header className="space-y-1.5">
        <p className="text-meta font-medium text-ink-muted">Network</p>
        <h2 className="font-serif-display text-title leading-none text-ink-primary">Three corridors</h2>
        <p className="text-ui text-ink-muted">Choose a corridor or a country on the globe, or from this list.</p>
      </header>
      <ul className="space-y-2">
        {CORRIDORS.map((c, i) => (
          <li key={c.id} className="nw-row" style={{ "--i": i + 1 } as React.CSSProperties}>
            <button type="button" onClick={() => onPick({ kind: "corridor", id: c.id })} className="nw-chip flex w-full items-center gap-3 rounded-card border border-line-control bg-surface-panel/50 px-4 py-3 text-left hover:border-signal/60">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: CSS_COLOR[c.id] }} />
              <span className="min-w-0 flex-1">
                <span className="block text-ui font-semibold text-ink-primary">{formatCorridor(c.id)}</span>
                <span className="block text-meta text-ink-muted">{placeName(c.from)} to {placeName(c.to)} · {REFERENCE[c.id]?.venues.length} venues</span>
              </span>
              <Icon name="arrowRight" size={14} className="text-ink-muted" />
            </button>
          </li>
        ))}
      </ul>
      <Section title="Venues across the network" kind={<KindChip kind="reference" />} i={3}>
        <ul className="space-y-4">
          {CORRIDORS.map((c) => {
            const venues = [...(REFERENCE[c.id]?.venues ?? [])].sort((a, b) => a.feePct - b.feePct);
            const fees = venues.map((v) => v.feePct);
            const top = fees.length > 0 ? Math.max(...fees) : 0;
            const min = fees.length > 0 ? Math.min(...fees) : null;
            // Only mark a lowest fee when the fixture fees single one out.
            const lowest = min !== null && fees.filter((f) => f === min).length === 1 ? min : null;
            return (
              <li key={c.id} className="space-y-2">
                <div className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: CSS_COLOR[c.id] }} />
                  <span className="text-meta font-medium text-ink-secondary">{formatCorridor(c.id)}</span>
                </div>
                <ul className="space-y-1.5">
                  {venues.map((v, i) => (
                    <li key={v.bridgeUid} className="grid grid-cols-[4.5rem_minmax(0,1fr)_3.5rem] items-center gap-3">
                      <span className="text-meta text-ink-muted">Venue {i + 1}</span>
                      <span className="h-1 overflow-hidden rounded-pill bg-surface-panel">
                        <span className="block h-full rounded-pill bg-signal/55" style={{ width: `${top > 0 ? ((v.feePct / top) * 100).toFixed(1) : 0}%` }} />
                      </span>
                      <span className={cx("text-right text-meta tabular-nums", lowest !== null && v.feePct === lowest ? "font-semibold text-copper" : "text-ink-secondary")}>{formatFeeFraction(v.feePct)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
        <p className="text-meta text-ink-muted">Fee against the highest fee in each corridor. Champagne marks the lowest fee where the fixtures single one out. Reference data, not a cost estimate.</p>
      </Section>
      <Section title="Single-transfer limit" kind={<KindChip kind="reference" />} i={4}>
        <p className="font-serif-display tabular-nums text-title leading-none text-copper">{formatUsd(NETWORK.maxSingleTransferUsd)}</p>
        <p className="text-meta text-ink-muted">Provenance: {provenanceName(NETWORK.maxSingleTransferProvenance)}. A project constraint, not a real regulation. A larger amount is rejected by the feasibility rules.</p>
      </Section>
    </div>
  );
}

function Legend() {
  return (
    <ul aria-label="Legend" className="space-y-2 rounded-card border border-line-subtle bg-surface-card/80 p-3.5 backdrop-blur-sm">
      <li className="flex items-start gap-2.5 text-meta text-ink-muted">
        <KindChip kind="reference" />
        <span>Static project data: venues, fees, baseline capacity.</span>
      </li>
      <li className="flex items-start gap-2.5 text-meta text-ink-muted">
        <MandatoryLabel kind="simulated" />
        <span>A venue state for a date. Never live.</span>
      </li>
      <li className="flex items-start gap-2.5 text-meta text-ink-muted">
        <KindChip kind="illustrative" />
        <span>Moving signals and country positions. Not transactions.</span>
      </li>
    </ul>
  );
}

function readSelection(): Selection {
  const q = new URLSearchParams(window.location.search);
  const c = q.get("corridor");
  if (c && CORRIDORS.some((x) => x.id === c)) return { kind: "corridor", id: c };
  const k = q.get("country");
  if (k && PLACES.some((p) => p.id === k)) return { kind: "country", id: k };
  return null;
}

export function ProtoNetwork() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [selection, setSelection] = useState<Selection>(() => readSelection());
  const [paused, setPaused] = useState(reduced);
  const [anim] = useState(reduced);

  const choose = (s: Selection) => {
    setSelection(s);
    const q = new URLSearchParams();
    if (s?.kind === "corridor") q.set("corridor", s.id);
    if (s?.kind === "country") q.set("country", s.id);
    window.history.replaceState(null, "", `${window.location.pathname}${q.toString() ? `?${q}` : ""}`);
  };
  useEffect(() => {
    const on = () => setSelection(readSelection());
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  const colorOf = (placeId: string) => CSS_COLOR[corridorOf(placeId)?.id ?? ""] ?? "#ffffff";
  const selId = selection ? `${selection.kind}:${selection.id}` : "none";

  return (
    <div className="min-h-screen">
      <div className="border-b border-status-warning/30 bg-status-warning/[0.06] px-4 py-1.5 text-center text-meta font-medium text-status-warning">
        <Icon name="alert" size={12} className="mr-1.5 inline -translate-y-px" />
        Development authentication — not secure
      </div>
      <div className="border-b border-line-subtle bg-surface-panel/60 px-4 py-1.5 text-center text-meta text-ink-secondary">Design prototype · the shared network fixture and illustrative positions only · nothing here is live</div>

      <div className="flex">
        <Rail />
        <main className="min-w-0 flex-1 px-8 py-8 xl:px-10">
          <div className="mx-auto max-w-[min(1680px,100%)] space-y-6">
            <header className="space-y-3">
              <p className="eyebrow text-signal">Reference</p>
              <h1 className="font-serif-display text-heading-sm text-ink-primary">Network</h1>
              <p className="max-w-3xl text-body-sm font-light text-ink-muted">Supported corridors and their bridge venues, with fees, baseline capacity and data source.</p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <ProvenanceChip prefix="Source" label="Fixture data" caution />
                <KindChip kind="illustrative" />
                <Badge variant="plain" className="border-line bg-surface-panel/40 text-ink-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-steel" aria-hidden="true" />
                  Not connected
                </Badge>
              </div>
            </header>

            <Notice title="Baseline capacity is reference data">
              Baseline capacity is static reference metadata. It is not live liquidity or current availability. Execution uses the dynamic liquidity of the state on the day, which the{" "}
              <a href="/prototype-bridge-monitor.html" className="rounded-pill text-ink-body underline underline-offset-2 hover:text-paper-white">
                Bridge monitor
              </a>{" "}
              shows, together with congestion.
            </Notice>

            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_25rem]">
              <section aria-label="Globe" className="nw-stage relative h-[min(82vh,860px)] min-h-[540px] overflow-hidden rounded-hero border border-line-subtle shadow-[0_30px_60px_-40px_rgb(0_0_0/0.9),inset_0_1px_0_rgb(var(--c-paper-white)/0.05)]">
                <Globe3D className="absolute inset-0" places={PLACES} corridors={CORRIDORS} selection={selection} paused={paused} reducedMotion={anim} onPick={choose} onClear={() => choose(null)} onTogglePause={() => setPaused((p) => !p)} colorOf={colorOf} />

                <div role="group" aria-label="Corridors" className="absolute left-4 top-4 z-20 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-2">
                  <button type="button" aria-pressed={selection === null} onClick={() => choose(null)} className={cx("nw-chip rounded-pill border px-3.5 py-1.5 text-ui font-medium backdrop-blur-sm", selection === null ? "border-signal bg-signal/10 text-ink-primary" : "border-line-control bg-surface-card/70 text-ink-secondary hover:border-signal/60 hover:text-signal")}>
                    Overview
                  </button>
                  {CORRIDORS.map((c) => {
                    const on = selection?.kind === "corridor" && selection.id === c.id;
                    return (
                      <button key={c.id} type="button" aria-pressed={on} onClick={() => choose({ kind: "corridor", id: c.id })} className={cx("nw-chip inline-flex items-center gap-2 rounded-pill border px-3.5 py-1.5 text-ui font-medium backdrop-blur-sm", on ? "border-paper-white/60 bg-surface-card text-ink-primary" : "border-line-control bg-surface-card/70 text-ink-secondary hover:border-signal/60 hover:text-ink-primary")}>
                        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: CSS_COLOR[c.id] }} />
                        {formatCorridor(c.id)}
                      </button>
                    );
                  })}
                </div>

                <div className="absolute bottom-4 left-4 z-20 max-w-[19rem]">
                  <Legend />
                </div>
                <p className="pointer-events-none absolute bottom-[4.25rem] right-4 z-20 hidden max-w-[15rem] text-right text-meta text-ink-muted xl:block">Drag to turn · scroll to zoom · arrow keys, + and − when focused</p>
              </section>

              <Card aria-label="Details" aria-live="polite" as="aside" className="min-w-0 p-6 xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto">
                <div key={selId}>
                  {selection?.kind === "corridor" ? <CorridorPanel id={selection.id} /> : selection?.kind === "country" ? <CountryPanel id={selection.id} onPick={choose} /> : <Overview onPick={choose} />}
                </div>
              </Card>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
