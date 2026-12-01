import { useEffect, useId, useRef, useState } from "react";
import type { CorridorRef } from "../../features/newTransaction/types";
import { cx } from "../../lib/cx";
import { formatFeeFraction } from "../vendor/lib/format";
import { Card } from "../shared/ui/card";
import { Badge } from "../shared/ui/badge";

/*
 * The liquidity network: the page's second major visual, drawn at full width below the route stage and the
 * form. It shows only what the reference fixtures already hold: every corridor, its sender and receiver
 * country, and its venues with their fee and data-source tag. It does NOT show a routing decision, a split,
 * a balance or any live activity — the engine decides those and this prototype never routes. The travelling
 * dots are an illustrative rhythm, not transactions.
 *
 * `onPreview` lets a reader bring any corridor forward here without changing the form's own selection, so the
 * figure is explorable on its own rather than a passive mirror of the form. The form's own choice always wins
 * once made; the preview is for corridors the form has not chosen.
 *
 * Venues are named "Venue 1..n" in fee order, never by their raw bridge id, and the data-source tag is turned
 * into a sentence a reader can use. The lowest-fee venue is marked only from the fixture fee values.
 *
 * Motion is SMIL (<animateMotion>), so the browser runs it off the main thread and one pauseAnimations() call
 * freezes every lane at once. Reduced motion drops the dots entirely and leaves the network drawn at rest.
 */

const W = 1200;
const ROW_H = 258;
const TOP = 150;
const X_SOURCE = 140;
const X_MID = 600;
const X_DEST = 1060;
/** Venue lanes fan out from the corridor's centre line, lowest fee on top. */
const FAN = [-68, 0, 68];

type Row = { corridor: CorridorRef; y: number };

/** The fixtures' data-source tags, as something a reader can act on. Nothing here is a live feed. */
const SOURCE_WORDS: Record<string, string> = {
  real_static_bridge: "Anchored to real corridor data",
  synthetic_bridge_expansion: "Modelled venue",
  synthetic_no_real_anchor: "Modelled, no real anchor",
};
const sourceWords = (tag: string | undefined) => (tag ? (SOURCE_WORDS[tag] ?? "Modelled venue") : "Modelled venue");

/** Source -> venue -> destination, as one smooth path through the venue node. */
function lanePath(y: number, vy: number): string {
  return `M ${X_SOURCE} ${y} Q ${(X_SOURCE + X_MID) / 2} ${vy} ${X_MID} ${vy} Q ${(X_MID + X_DEST) / 2} ${vy} ${X_DEST} ${y}`;
}

function fanOf(count: number): number[] {
  if (count <= 1) return [0];
  if (count === 2) return [-46, 46];
  return FAN.slice(0, count);
}

/** The lowest fee in a corridor, and only when every venue in it actually carries a fee. */
function cheapestFee(corridor: CorridorRef): number | null {
  const fees = corridor.venues.map((v) => v.feePct);
  if (fees.length === 0 || fees.some((f) => typeof f !== "number" || !Number.isFinite(f))) return null;
  const min = Math.min(...fees);
  // A tie is not a single cheapest venue, so nothing is marked.
  return fees.filter((f) => f === min).length === 1 ? min : null;
}

export function LiquidityFlow({
  corridors,
  selected,
  reduced,
  onPreview,
}: {
  corridors: CorridorRef[];
  selected: string | null;
  reduced: boolean;
  /** Optional: lets the figure's own corridor pills bring a corridor forward without touching the form. */
  onPreview?: (corridor: string) => void;
}) {
  const uid = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  // One call freezes or resumes every <animateMotion> in the figure.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (paused || reduced) svg.pauseAnimations();
    else svg.unpauseAnimations();
  }, [paused, reduced, selected]);

  const shown = hover ?? selected;

  // Venues are ordered by fee so "Venue 1" is always the lowest-fee lane of its corridor.
  const rows: Row[] = corridors.map((c, i) => ({
    corridor: { ...c, venues: [...c.venues].sort((a, b) => a.feePct - b.feePct) },
    y: TOP + i * ROW_H,
  }));
  const height = TOP + Math.max(rows.length, 1) * ROW_H - 110;
  const anyShown = shown !== null;
  const activeName = rows.find((r) => r.corridor.corridor === shown)?.corridor;
  const allFees = corridors.flatMap((c) => c.venues.map((v) => v.feePct));
  const maxFee = allFees.length > 0 ? Math.max(...allFees) : 1;

  return (
    <Card as="figure" className="overflow-hidden">
      <style>{`
        .lf-path { fill: none; stroke-linecap: round; transition: stroke 260ms var(--ease-command), stroke-opacity 260ms var(--ease-command), stroke-width 260ms var(--ease-command); }
        .lf-node { transition: fill 260ms var(--ease-command), stroke 260ms var(--ease-command), r 260ms var(--ease-command); }
        .lf-label { transition: fill 260ms var(--ease-command), opacity 260ms var(--ease-command); }
        .lf-fee { transform-origin: left; transition: transform 320ms var(--ease-command); }
        @media (prefers-reduced-motion: reduce) { .lf-path, .lf-node, .lf-label, .lf-fee { transition: none; } }
      `}</style>

      <figcaption className="flex flex-wrap items-center justify-between gap-4 border-b border-line-subtle px-6 py-5">
        <div className="min-w-0 space-y-1">
          <p className="eyebrow">Network</p>
          <h2 className="font-serif-display text-title leading-none text-ink-primary">Liquidity network</h2>
          <p className="mt-1 text-ui text-ink-muted">
            {activeName ? (
              <>
                <span className="text-ink-secondary">
                  {activeName.senderCountry} → {activeName.receiverCountry}
                </span>{" "}
                highlighted · {activeName.venues.length} venues
              </>
            ) : (
              <>Every corridor and its venues, from the reference fixtures.</>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {/* Corridor pills: hover or focus brings a corridor forward in the figure without touching the form. */}
          <div role="group" aria-label="Preview a corridor" className="flex items-center gap-1.5 rounded-pill border border-line-control bg-surface-panel/50 p-1">
            {corridors.map((c) => {
              const isForm = c.corridor === selected;
              return (
                <button
                  key={c.corridor}
                  type="button"
                  onMouseEnter={() => setHover(c.corridor)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(c.corridor)}
                  onBlur={() => setHover(null)}
                  onClick={() => onPreview?.(c.corridor)}
                  aria-pressed={isForm}
                  className={cx(
                    "rounded-pill px-3 py-1.5 text-meta font-medium transition-colors duration-hover",
                    isForm ? "bg-signal text-black" : "text-ink-secondary hover:bg-surface-card hover:text-ink-primary",
                  )}
                >
                  {c.senderCountry} → {c.receiverCountry}
                </button>
              );
            })}
          </div>
          <Badge variant="plain" className="border-iris/50 bg-iris/[0.08] text-iris">Illustrative</Badge>
          {reduced ? null : (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-pressed={paused}
              className="inline-flex items-center gap-2 rounded-pill border border-line-control px-3 py-1.5 text-meta font-medium text-ink-secondary transition-colors duration-hover ease-command hover:border-signal/60 hover:text-signal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian"
            >
              {/* Same glyph the route stage uses, drawn in CSS so no shared icon set changes. */}
              <span aria-hidden="true" className="flex h-3 w-3 items-center justify-center">
                {paused ? (
                  <span className="ml-0.5 h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-current" />
                ) : (
                  <span className="flex gap-[2px]">
                    <span className="h-2.5 w-[3px] bg-current" />
                    <span className="h-2.5 w-[3px] bg-current" />
                  </span>
                )}
              </span>
              {paused ? "Play" : "Pause"} flow
            </button>
          )}
        </div>
      </figcaption>

      <div
        className="relative px-3 py-6"
        style={{
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${height}`}
          className="block h-auto w-full"
          style={{ minHeight: "22rem" }}
          role="img"
          aria-label={
            activeName
              ? `Liquidity network. ${activeName.senderCountry} to ${activeName.receiverCountry} is highlighted, with ${activeName.venues.length} venues. Illustrative only.`
              : `Liquidity network: ${corridors.length} corridors and their venues. Illustrative only.`
          }
        >
          <defs>
            <radialGradient id={`${uid}-halo`}>
              <stop offset="0%" stopColor="rgb(var(--c-signal))" stopOpacity="0.32" />
              <stop offset="100%" stopColor="rgb(var(--c-signal))" stopOpacity="0" />
            </radialGradient>
            <filter id={`${uid}-glow`} x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="6" />
            </filter>
          </defs>

          {/* Stage band: which column of the figure is what. Drawn once, quiet, so the rows read as one diagram. */}
          <g aria-hidden="true">
            {[
              { x: X_SOURCE, label: "Source" },
              { x: X_MID, label: "Venues" },
              { x: X_DEST, label: "Destination" },
            ].map((c) => (
              <g key={c.label}>
                <text x={c.x} y={46} textAnchor="middle" fill="rgb(var(--c-fog))" fontSize="16" fontWeight="500" letterSpacing="0.01em">
                  {c.label}
                </text>
                <line x1={c.x} y1={66} x2={c.x} y2={height - 20} stroke="rgb(var(--c-paper-white))" strokeOpacity="0.05" strokeWidth="1" strokeDasharray="2 11" />
              </g>
            ))}
            <line x1={28} y1={84} x2={W - 28} y2={84} stroke="rgb(var(--c-paper-white))" strokeOpacity="0.07" strokeWidth="1" />
          </g>

          {rows.map((row, ri) => {
            const on = row.corridor.corridor === shown;
            const dim = anyShown && !on;
            const venues = row.corridor.venues;
            const fan = fanOf(venues.length);
            const lowest = cheapestFee(row.corridor);
            // A resting corridor still has to read as connected, so its lanes stay visible rather than fading out.
            const stroke = on ? "rgb(var(--c-signal))" : "rgb(var(--c-smoke))";
            const pathOpacity = dim ? 0.45 : on ? 0.95 : 0.72;
            // Dimming is applied to the graphics only. Text keeps full strength so every label stays at or above
            // 4.5:1; fading a whole group would drag its type under the contrast floor.
            const graphicOpacity = dim ? 0.48 : 1;

            return (
              <g key={row.corridor.corridor}>
                {/* a soft glow bar behind the selected corridor's row, so it reads as the one in focus at a glance */}
                {on ? <rect x={16} y={row.y - 104} width={W - 32} height={192} rx={16} fill="rgb(var(--c-signal) / 0.045)" /> : null}

                {/* corridor label, in champagne: a category label, per the design system */}
                <text x={40} y={row.y - 78} className="lf-label" fill={on ? "rgb(var(--c-copper))" : "rgb(var(--c-fog))"} fontSize="21" fontWeight="600" letterSpacing="-0.02em">
                  {row.corridor.senderCountry} → {row.corridor.receiverCountry}
                </text>
                {on ? (
                  <text x={40} y={row.y - 56} className="lf-label" fill="rgb(var(--c-mist))" fontSize="13.5" fontWeight="500">
                    {row.corridor.corridor === selected ? "Selected corridor" : "Previewing"}
                  </text>
                ) : null}

                {venues.map((v, vi) => {
                  const vy = row.y + (fan[vi] ?? 0);
                  const d = lanePath(row.y, vy);
                  const pid = `${uid}-p-${ri}-${vi}`;
                  const isLowest = lowest !== null && v.feePct === lowest;
                  const feeShare = maxFee > 0 ? v.feePct / maxFee : 0;
                  return (
                    <g key={v.bridgeUid}>
                      {on ? <path d={d} fill="none" stroke="rgb(var(--c-signal))" strokeOpacity="0.5" strokeWidth="7" filter={`url(#${uid}-glow)`} /> : null}
                      <path id={pid} d={d} className="lf-path" stroke={stroke} strokeOpacity={pathOpacity} strokeWidth={on ? 2.1 : 1.1} opacity={graphicOpacity} />

                      {/* venue node; the lowest-fee venue of the chosen corridor carries a ring */}
                      {on && isLowest ? <circle cx={X_MID} cy={vy} r="18" fill="none" stroke="rgb(var(--c-copper))" strokeOpacity="0.6" strokeWidth="1.4" opacity={graphicOpacity} /> : null}
                      <circle cx={X_MID} cy={vy} r={on ? 9 : 6} className="lf-node" fill={on ? "rgb(var(--c-iris))" : "rgb(var(--c-smoke))"} stroke="rgb(var(--c-obsidian))" strokeWidth="3" opacity={graphicOpacity} />

                      {/* venue name and what its data is, never the raw bridge id */}
                      <text x={X_MID + 30} y={vy - 8} className="lf-label" fill={on ? "rgb(var(--c-paper-white))" : "rgb(var(--c-fog))"} fontSize="16.5" fontWeight="500">
                        Venue {vi + 1}
                        {on && isLowest ? <tspan fill="rgb(var(--c-copper))" fontWeight="600"> · lowest fee</tspan> : null}
                      </text>
                      <text x={X_MID + 30} y={vy + 13} className="lf-label" fill="rgb(var(--c-fog))" fontSize="13">
                        {sourceWords(v.dataSourceTag)}
                      </text>
                      {/* fee weighed against the highest fee on the page, so the lanes carry one more true comparison */}
                      <rect x={X_MID + 30} y={vy + 22} width={150} height={4} rx={2} fill="rgb(var(--c-paper-white) / 0.08)" />
                      <rect className="lf-fee" x={X_MID + 30} y={vy + 22} width={150 * feeShare} height={4} rx={2} fill={on ? "rgb(var(--c-signal))" : "rgb(var(--c-steel))"} opacity={graphicOpacity} />

                      {/* the fee is the figure worth reading, so champagne when its corridor is shown */}
                      <text
                        x={X_MID - 30}
                        y={vy - 10}
                        textAnchor="end"
                        className="lf-label tabular-nums"
                        fill={on ? "rgb(var(--c-copper))" : "rgb(var(--c-fog))"}
                        fontSize="17"
                        fontWeight="600"
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {formatFeeFraction(v.feePct)}
                      </text>

                      {/* travelling signal: illustrative rhythm, never a transaction */}
                      {reduced ? (
                        <circle r="2.8" cx={X_MID} cy={vy} fill={on ? "rgb(var(--c-signal))" : "rgb(var(--c-smoke))"} opacity={graphicOpacity * 0.8} />
                      ) : (
                        // The shown corridor carries three signals per lane, so it reads as the busy, alive one.
                        (on ? [0, 1, 2] : [0]).map((k) => (
                          <circle key={k} r={on ? 5.2 : 3.4} fill={on ? "rgb(var(--c-signal))" : "rgb(var(--c-steel))"} opacity={graphicOpacity * (on ? 1 : 0.7)}>
                            <animateMotion dur={`${(on ? 3.2 : 6.4) + vi * 0.5}s`} repeatCount="indefinite" begin={`-${ri * 1.3 + vi * 0.9 + k * (on ? 1.05 : 0)}s`} rotate="auto">
                              <mpath href={`#${pid}`} />
                            </animateMotion>
                          </circle>
                        ))
                      )}
                    </g>
                  );
                })}

                {/* endpoints, drawn last so they sit above the lanes */}
                {[
                  { x: X_SOURCE, label: row.corridor.senderCountry, tone: "silver" },
                  { x: X_DEST, label: row.corridor.receiverCountry, tone: "signal" },
                ].map((n) => (
                  <g key={n.x}>
                    {on ? <circle cx={n.x} cy={row.y} r="56" fill={`url(#${uid}-halo)`} /> : null}
                    <circle cx={n.x} cy={row.y} r={on ? 17 : 11} className="lf-node" fill="rgb(var(--c-carbon))" stroke={on ? `rgb(var(--c-${n.tone}))` : "rgb(var(--c-steel))"} strokeWidth={on ? 3 : 1.6} opacity={graphicOpacity} />
                    <text x={n.x} y={row.y + 48} textAnchor="middle" className="lf-label" fill={on ? "rgb(var(--c-paper-white))" : "rgb(var(--c-fog))"} fontSize="19" fontWeight="600" letterSpacing="0.02em">
                      {n.label}
                    </text>
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      <p className="border-t border-line-subtle px-6 py-4 text-meta text-ink-muted">
        Illustrative only. The moving dots show the shape of the network, not live transactions, balances or routing decisions. Corridors, venue fees and the data source of each venue come from the reference
        fixtures; which venue a policy would use, and how an amount would be split, is decided by the engine when a transaction is routed.
      </p>
    </Card>
  );
}
