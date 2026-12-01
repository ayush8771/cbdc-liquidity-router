import { useId, useState, type CSSProperties } from "react";
import { Icon } from "../../components/ui/Icon";
import type { TransactionDetailView } from "../../features/transactions/detailTypes";
import { cx } from "../../lib/cx";
import { formatFeeFraction, formatUsd } from "../vendor/lib/format";
import { LaneMark, laneStyle } from "./lanes";
import { Card } from "../shared/ui/card";
import { MandatoryLabel } from "../shared/ui/badge";

/*
 * The route journey of one transaction, source to destination. It draws only what the stored record has: the sender and
 * receiver countries and, when a decision allocated anything, each venue's requested and executed amount. A lane is as
 * wide as its share of the requested amount: wide on the way in (requested), narrower on the way out (executed), so a
 * clipped amount is visible as the narrowing. Venues are told apart by their position in the record (colour, line
 * pattern and shape) and by their own ID. A rejection shows a closed gate; a failed call shows that the route is not
 * established. All text is HTML laid over the picture, so it keeps its size at every width. No venue decision is invented.
 */

type Props = { detail: TransactionDetailView; paused: boolean; reduced: boolean; onTogglePause: () => void };

const W = 1000;
const widthOf = (share: number) => 3 + 16 * Math.min(1, Math.max(0, share));
type P = { x: number; y: number };
const bez = (a: P, b: P, c: P, d: P, t: number): P => {
  const u = 1 - t;
  return { x: u ** 3 * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t ** 3 * d.x, y: u ** 3 * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t ** 3 * d.y };
};
const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function Pill({ at, H, children, tone }: { at: P; H: number; children: string; tone: "lane" | "money"; }) {
  return (
    <span
      className={cx("pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-pill bg-surface-card/90 px-2 py-0.5 text-[12px] font-medium tabular-nums", tone === "money" ? "text-copper" : "text-ink-secondary")}
      style={{ left: pct(at.x, W), top: pct(at.y, H) }}
    >
      {children}
    </span>
  );
}

export function RouteJourney({ detail, paused, reduced, onTogglePause }: Props) {
  const uid = useId().replace(/:/g, "");
  const [active, setActive] = useState<number | null>(null);
  const decision = detail.outcome === "failed" ? null : detail.decision;
  const allocations = decision?.allocations ?? [];
  const mode = !decision ? "unknown" : !decision.feasibility.allowed ? "rejected" : allocations.length === 0 ? "empty" : "routed";
  const n = Math.max(1, allocations.length);
  const H = mode === "routed" ? 120 + n * 118 : 300;
  const mid = H / 2;
  const S = { x: 110, y: mid };
  const D = { x: 890, y: mid };
  const G = 500;
  const laneY = (k: number) => mid + (k - (n - 1) / 2) * 118;
  const amount = detail.amountUsd || 1;

  const summary =
    mode === "routed"
      ? `Route from ${detail.senderCountry} to ${detail.receiverCountry} through ${allocations.length} venue${allocations.length === 1 ? "" : "s"}.`
      : mode === "rejected"
        ? `Route from ${detail.senderCountry} to ${detail.receiverCountry}: not allowed, so nothing was allocated.`
        : mode === "empty"
          ? `Route from ${detail.senderCountry} to ${detail.receiverCountry}: the decision contains no allocations.`
          : `Route from ${detail.senderCountry} to ${detail.receiverCountry} is not established: no decision was recorded.`;

  const node = (p: P, code: string, caption: string, color: string, captionClass: string) => (
    <>
      <span className="td-node absolute flex h-[4.25rem] w-[4.25rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] bg-surface-card text-[1.0625rem] font-bold text-ink-primary" style={{ left: pct(p.x, W), top: pct(p.y, H), borderColor: color }}>
        {code || "—"}
      </span>
      <span className={cx("pointer-events-none absolute -translate-x-1/2 text-[0.75rem] font-semibold uppercase tracking-[0.12em]", captionClass)} style={{ left: pct(p.x, W), top: `calc(${pct(p.y, H)} + 2.9rem)` }}>
        {caption}
      </span>
    </>
  );

  return (
    <Card aria-label="Route journey" as="section" className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-6">
        <div className="space-y-1">
          <h2 className="text-body-sm font-medium text-ink-primary">Route journey</h2>
          <p className="text-ui text-ink-muted">
            {mode === "routed"
              ? "Each lane is as wide as its share of the requested amount: what went in, then what came out."
              : mode === "rejected"
                ? "The gate stayed closed: the feasibility rules did not allow this transaction."
                : mode === "empty"
                  ? "Allowed, but the decision contains no allocations."
                  : "No decision was recorded, so the route is not established."}
          </p>
        </div>
        {mode === "routed" ? (
          <button
            type="button"
            aria-pressed={paused || reduced}
            disabled={reduced}
            onClick={onTogglePause}
            className="inline-flex items-center gap-2 rounded-pill border border-line px-3 py-1.5 text-meta font-medium text-ink-secondary transition-colors duration-hover hover:border-signal/60 hover:text-signal disabled:cursor-not-allowed disabled:text-ink-disabled"
          >
            <span aria-hidden="true" className="flex h-3 w-3 items-center justify-center">
              {paused || reduced ? <span className="ml-0.5 h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-current" /> : <span className="flex gap-[2px]"><span className="h-2.5 w-[3px] bg-current" /><span className="h-2.5 w-[3px] bg-current" /></span>}
            </span>
            {reduced ? "Motion reduced by your system" : paused ? "Play flow" : "Pause flow"}
          </button>
        ) : null}
      </div>

      <div
        data-paused={paused || reduced}
        className="px-4 pb-2 pt-4"
        style={{
        }}
      >
        <div role="group" aria-label={summary} className="relative mx-auto w-full" style={{ aspectRatio: `${W} / ${H}`, maxWidth: 1180 }}>
          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id={`out${uid}`} x1="500" x2="890" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="rgb(var(--c-copper))" stopOpacity="0.55" />
                <stop offset="1" stopColor="rgb(var(--c-copper))" stopOpacity="0.95" />
              </linearGradient>
              <marker id={`ah${uid}`} viewBox="0 0 12 12" refX="7" refY="6" markerUnits="userSpaceOnUse" markerWidth="22" markerHeight="22" orient="auto">
                <path d="M2 2 L9 6 L2 10" fill="none" stroke="rgb(var(--c-copper))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </marker>
            </defs>

            {mode === "routed"
              ? allocations.map((a, k) => {
                  const gy = laneY(k);
                  const ls = laneStyle(k);
                  const dim = active !== null && active !== k;
                  const requested = a.amountRequestedUsd > 0;
                  const inPath = `M ${S.x + 34} ${S.y} C ${S.x + 190} ${S.y}, ${G - 190} ${gy}, ${G - 96} ${gy}`;
                  const outPath = `M ${G + 96} ${gy} C ${G + 190} ${gy}, ${D.x - 190} ${D.y}, ${D.x - 34} ${D.y}`;
                  return (
                    <g key={a.bridgeUid} style={{ "--d": k, opacity: dim ? 0.22 : 1, transition: "opacity 240ms" } as CSSProperties}>
                      {requested ? (
                        <>
                          <path d={inPath} pathLength={1} fill="none" stroke={ls.color} strokeOpacity="0.55" strokeWidth={widthOf(a.amountRequestedUsd / amount)} strokeLinecap="round" className="td-lane" />
                          {a.amountExecutedUsd > 0 ? <path d={outPath} pathLength={1} fill="none" stroke={`url(#out${uid})`} strokeWidth={widthOf(a.amountExecutedUsd / amount)} strokeLinecap="round" markerEnd={`url(#ah${uid})`} className="td-lane" /> : null}
                          {/* The lane's own line pattern runs along its centre, source to destination. */}
                          {!reduced ? (
                            <>
                              <path d={inPath} fill="none" stroke={ls.color} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={ls.dash ?? "14 8"} className="td-flow" />
                              {a.amountExecutedUsd > 0 ? <path d={outPath} fill="none" stroke={ls.color} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={ls.dash ?? "14 8"} className="td-flow" /> : null}
                            </>
                          ) : (
                            <>
                              <path d={inPath} fill="none" stroke={ls.color} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={ls.dash} />
                              {a.amountExecutedUsd > 0 ? <path d={outPath} fill="none" stroke={ls.color} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={ls.dash} /> : null}
                            </>
                          )}
                        </>
                      ) : (
                        <path d={inPath} fill="none" stroke="rgb(var(--c-steel))" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" />
                      )}
                    </g>
                  );
                })
              : (
                <path d={`M ${S.x + 34} ${S.y} L ${D.x - 34} ${D.y}`} fill="none" stroke="rgb(var(--c-steel))" strokeWidth="2.5" strokeDasharray="3 10" strokeLinecap="round" strokeOpacity="0.8" />
              )}
          </svg>

          {/* Every label is HTML over the picture, so it keeps its size at 1024px and below. */}
          {mode === "routed"
            ? allocations.map((a, k) => {
                const gy = laneY(k);
                const ls = laneStyle(k);
                const dim = active !== null && active !== k;
                const requested = a.amountRequestedUsd > 0;
                const inAt = bez({ x: S.x + 34, y: S.y }, { x: S.x + 190, y: S.y }, { x: G - 190, y: gy }, { x: G - 96, y: gy }, 0.42);
                const outAt = bez({ x: G + 96, y: gy }, { x: G + 190, y: gy }, { x: D.x - 190, y: D.y }, { x: D.x - 34, y: D.y }, 0.62);
                return (
                  <div key={a.bridgeUid} style={{ opacity: dim ? 0.3 : 1, transition: "opacity 240ms" }}>
                    <button
                      type="button"
                      onMouseEnter={() => setActive(k)}
                      onMouseLeave={() => setActive(null)}
                      onFocus={() => setActive(k)}
                      onBlur={() => setActive(null)}
                      aria-label={`Venue ${k + 1}: lights this venue's lane`}
                      className={cx("td-node absolute -translate-x-1/2 -translate-y-1/2 rounded-card border bg-surface-panel px-2.5 py-2 text-left", requested ? "" : "border-dashed")}
                      style={{ left: pct(G, W), top: pct(gy, H), width: "20%", minWidth: 124, borderColor: requested ? ls.color : "rgb(var(--c-smoke))", animationDelay: `${k * 140 + 300}ms` }}
                    >
                      <span className="flex items-center gap-1.5">
                        <LaneMark index={k} size={11} />
                        <span className="truncate text-[12.5px] font-medium text-ink-primary">Venue {k + 1}</span>
                      </span>
                      <span className="mt-0.5 block text-[12px] text-ink-muted">{formatFeeFraction(a.feePct)} fee{requested ? "" : " · not requested"}</span>
                    </button>
                    {a.amountClippedUsd > 0 ? (
                      <span className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap text-[12px] font-semibold text-status-warning" style={{ left: pct(G, W), top: `calc(${pct(gy, H)} + 2.2rem)` }}>
                        clipped {formatUsd(a.amountClippedUsd)}
                      </span>
                    ) : null}
                    {requested ? <Pill at={inAt} H={H} tone="lane">{formatUsd(a.amountRequestedUsd)}</Pill> : null}
                    {a.amountExecutedUsd > 0 ? <Pill at={outAt} H={H} tone="money">{formatUsd(a.amountExecutedUsd)}</Pill> : null}
                  </div>
                );
              })
            : (
              <div className="td-node absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 text-center" style={{ left: pct(G, W), top: pct(mid, H) }}>
                <span className={cx("flex h-14 w-14 items-center justify-center rounded-full border-2 bg-surface-card text-ink-secondary", mode === "rejected" ? "border-line-strong" : "border-dashed border-line-control")}>
                  {mode === "rejected" ? <Icon name="close" size={24} /> : <span className="text-[1.5rem] font-semibold text-ink-muted">{mode === "empty" ? "0" : "?"}</span>}
                </span>
                <span className="text-ui text-ink-secondary">{mode === "rejected" ? "Not allowed" : mode === "empty" ? "No allocations" : "Not established"}</span>
              </div>
            )}

          {node(S, detail.senderCountry, "Source", "rgb(var(--c-silver))", "text-silver")}
          {node(D, detail.receiverCountry, "Destination", "rgb(var(--c-signal))", "text-signal")}
        </div>
      </div>

      {/* The venue key: one button per venue, in the record's order. Hovering or focusing one lights its lane. */}
      {mode === "routed" ? (
        <ul className="grid grid-cols-1 gap-2 border-t border-line-subtle px-6 py-4 md:grid-cols-3">
          {allocations.map((a, k) => (
            <li key={a.bridgeUid}>
              <button
                type="button"
                onMouseEnter={() => setActive(k)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(k)}
                onBlur={() => setActive(null)}
                className={cx("flex w-full flex-col items-start gap-1.5 rounded-card border px-3 py-2.5 text-left transition-colors duration-hover", active === k ? "border-signal/60 bg-signal/[0.06]" : "border-line-subtle bg-surface-panel/40 hover:border-line")}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <LaneMark index={k} />
                  <span className="text-meta font-medium text-ink-secondary">Venue {k + 1}</span>
                  {a.dataSourceTag === "synthetic_bridge_expansion" ? <MandatoryLabel kind="syntheticVenue" /> : null}
                </span>
                <span className="text-ui text-ink-body">
                  {a.amountRequestedUsd > 0 ? (
                    <>
                      <span className="text-ink-muted">Requested </span>
                      <span className="tabular-nums">{formatUsd(a.amountRequestedUsd)}</span>
                      <span className="text-ink-muted"> · Executed </span>
                      <span className="tabular-nums text-copper">{formatUsd(a.amountExecutedUsd)}</span>
                    </>
                  ) : (
                    <span className="text-ink-muted">Not requested</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-line-subtle px-6 py-4 text-meta text-ink-muted">{summary}</p>
      )}
      {mode === "routed" ? (
        <p className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-line-subtle px-6 py-3 text-meta text-ink-muted">
          <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-1.5 w-6 rounded-pill bg-iris/70" />Requested into the venue</span>
          <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-1.5 w-6 rounded-pill bg-copper" />Executed out of it</span>
          <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="font-semibold text-status-warning">clipped</span>requested but not executed</span>
        </p>
      ) : null}
    </Card>
  );
}
