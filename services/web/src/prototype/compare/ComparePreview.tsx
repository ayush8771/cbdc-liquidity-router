import { useEffect, useId, useRef, useState } from "react";
import type { PolicyRef } from "../../features/newTransaction/types";
import { POLICY_NAMES, type PolicyKey } from "../../features/transactions/types";
import { Card } from "../shared/ui/card";
import { Badge } from "../shared/ui/badge";

/*
 * What the page is about to do, drawn instead of an empty box: one transaction, one shared state, and a lane per
 * policy. It deliberately shows NO result — every lane ends in an open marker, because nothing is computed until
 * the engine runs the comparison. No allocation, cost, ranking or recommendation is implied or invented here.
 *
 * Motion is SMIL, so it runs off the main thread and one pauseAnimations() freezes it; reduced motion drops it.
 */

const W = 1000;
const TOP = 96;
const ROW_H = 92;
const X_TX = 132;
const X_STATE = 404;
const X_POLICY = 690;
const X_OUT = 904;

export function ComparePreview({ all, selected, corridor, amount, reduced }: { all: PolicyRef[]; selected: PolicyKey[]; corridor: string | null; amount: string | null; reduced: boolean }) {
  const uid = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (paused || reduced) svg.pauseAnimations();
    else svg.unpauseAnimations();
  }, [paused, reduced, selected.length]);

  const rows = all.map((p, i) => ({ ref: p, y: TOP + i * ROW_H }));
  const height = TOP + all.length * ROW_H - 26;
  const spineTop = rows[0] ? rows[0].y : TOP;
  const spineBottom = rows[rows.length - 1] ? rows[rows.length - 1]!.y : TOP;
  const midY = (spineTop + spineBottom) / 2;
  const anyChosen = selected.length > 0;

  return (
    <Card as="figure" className="overflow-hidden">
      <figcaption className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-6 py-4">
        <div className="min-w-0">
          <h2 className="text-ui font-medium text-ink-primary">No comparison yet</h2>
          <p className="mt-0.5 text-meta text-ink-muted">
            {anyChosen ? `${selected.length} of ${all.length} policies chosen.` : "Choose a transaction and at least two policies, then compare them."} Each one is run on the same transaction against the same
            state.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="plain" className="border-iris/50 bg-iris/[0.08] text-iris">Illustrative</Badge>
          {reduced ? null : (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-pressed={paused}
              className="inline-flex items-center gap-2 rounded-pill border border-line-control px-3 py-1.5 text-meta font-medium text-ink-secondary transition-colors duration-hover ease-command hover:border-signal/60 hover:text-signal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian"
            >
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
              {paused ? "Play" : "Pause"}
            </button>
          )}
        </div>
      </figcaption>

      <div
        style={{
        }}
      >
      <svg ref={svgRef} viewBox={`0 0 ${W} ${height}`} className="block h-auto w-full" role="img" aria-label={`One transaction is run against the same state by ${all.length} policies. No result is shown: nothing is computed until the comparison runs.`}>
        {/* The transaction, and the one state every policy sees */}
        <text x={X_TX} y={midY - 34} textAnchor="middle" fill="rgb(var(--c-copper))" fontSize="19" fontWeight="600" letterSpacing="-0.02em">
          {corridor ?? "Your transaction"}
        </text>
        {amount ? (
          <text x={X_TX} y={midY + 46} textAnchor="middle" fill="rgb(var(--c-mist))" fontSize="19" fontWeight="600" style={{ fontVariantNumeric: "tabular-nums" }}>
            {amount}
          </text>
        ) : null}
        <circle cx={X_TX} cy={midY} r="15" fill="rgb(var(--c-carbon))" stroke="rgb(var(--c-steel))" strokeWidth="1.6" />

        <line x1={X_TX + 15} y1={midY} x2={X_STATE} y2={midY} stroke="rgb(var(--c-smoke))" strokeWidth="1.4" strokeOpacity="0.8" />
        <line x1={X_STATE} y1={spineTop - 14} x2={X_STATE} y2={spineBottom + 14} stroke="rgb(var(--c-slate))" strokeWidth="2" strokeLinecap="round" />
        <text x={X_STATE} y={spineTop - 32} textAnchor="middle" fill="rgb(var(--c-fog))" fontSize="18" fontWeight="600">
          Same state
        </text>

        {rows.map((row, i) => {
          const on = selected.includes(row.ref.policy);
          const pid = `${uid}-lane-${i}`;
          const stroke = on ? "rgb(var(--c-signal))" : "rgb(var(--c-smoke))";
          // Dim the graphics only, never the type: a faded group drags its labels under 4.5:1.
          const graphicOpacity = anyChosen && !on ? 0.55 : 1;
          const d = `M ${X_STATE} ${midY} C ${X_STATE + 110} ${midY}, ${X_POLICY - 120} ${row.y}, ${X_POLICY} ${row.y}`;
          return (
            <g key={row.ref.policy}>
              <path id={pid} d={d} fill="none" stroke={stroke} strokeOpacity={on ? 0.9 : 0.6} strokeWidth={on ? 1.8 : 1.2} strokeLinecap="round" opacity={graphicOpacity} />

              <circle cx={X_POLICY} cy={row.y} r={on ? 7 : 5.5} fill={on ? "rgb(var(--c-signal))" : "rgb(var(--c-smoke))"} stroke="rgb(var(--c-obsidian))" strokeWidth="2.5" opacity={graphicOpacity} />
              <text x={X_POLICY + 18} y={row.y + 5} fill={on ? "rgb(var(--c-paper-white))" : "rgb(var(--c-fog))"} fontSize="18" fontWeight={on ? 600 : 500}>
                {POLICY_NAMES[row.ref.policy] ?? row.ref.policy}
              </text>

              {/* The result is deliberately open: nothing is computed until the comparison runs. */}
              <line x1={X_POLICY + 7} y1={row.y} x2={X_OUT - 14} y2={row.y} stroke={stroke} strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="3 5" opacity={graphicOpacity} />
              <circle cx={X_OUT} cy={row.y} r="11" fill="none" stroke={on ? "rgb(var(--c-signal))" : "rgb(var(--c-steel))"} strokeOpacity="0.7" strokeWidth="1.4" strokeDasharray="3 4" opacity={graphicOpacity} />
              <text x={X_OUT} y={row.y + 5} textAnchor="middle" fill={on ? "rgb(var(--c-mist))" : "rgb(var(--c-fog))"} fontSize="17" fontWeight="600">
                ?
              </text>

              {reduced ? null : (
                <circle r={on ? 4 : 2.8} fill={on ? "rgb(var(--c-signal))" : "rgb(var(--c-steel))"} opacity={graphicOpacity * (on ? 1 : 0.7)}>
                  <animateMotion dur={`${3.6 + i * 0.6}s`} repeatCount="indefinite" begin={`-${i * 1.1}s`}>
                    <mpath href={`#${pid}`} />
                  </animateMotion>
                </circle>
              )}
            </g>
          );
        })}
      </svg>
      </div>

      <p className="border-t border-line-subtle px-6 py-3.5 text-meta text-ink-muted">
        Illustrative only. The open markers are not results: no allocation, cost, latency or ranking exists until the engine runs the comparison. Nothing on this page is scored or recommended.
      </p>
    </Card>
  );
}
