import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { cx } from "../../lib/cx";
import { formatFeeFraction } from "../vendor/lib/format";
import { Card } from "../shared/ui/card";
import { MandatoryLabel } from "../shared/ui/badge";

/*
 * The central route visualisation. It draws only what the form already knows: the chosen corridor (a sender and a
 * receiver country), the entered amount, the chosen policy, and the corridor's venues from the reference data.
 * It does NOT show which venue a policy would use or how an amount would be split: that is decided by the engine
 * when a transaction is routed, which this prototype never does.
 */

const W = 1000;
const S = { x: 150, y: 380 };
const D = { x: 850, y: 380 };
/** A cubic arc between the nodes; `h` is how far the control points rise. */
const arc = (h: number) => `M ${S.x} ${S.y} C ${S.x + 190} ${S.y - h}, ${D.x - 190} ${D.y - h}, ${D.x} ${D.y}`;
const MAIN = arc(260);
const LANES = [330, 260, 190];

// Wide screens show the full scene; narrower ones crop the empty top so the stage stays short and the form keeps room.
const VIEW_WIDE = { y: 20, h: 520 };
const VIEW_NARROW = { y: 40, h: 480 };

export type Lane = { bridgeUid: string; feePct: number; synthetic: boolean };

type RouteStageProps = {
  source: string | null;
  destination: string | null;
  /** The entered amount, already formatted (for example "$300,000"), or null. */
  amount: string | null;
  policy: ReactNode;
  /** The corridor's venues, cheapest fee first. */
  lanes: Lane[];
  activeLane: number | null;
  onLane: (index: number | null) => void;
  /** The last step: rings tighten and the path brightens. */
  armed: boolean;
  /** Bumped on a change that should fire the travelling signal. */
  signalKey: number;
  paused: boolean;
  reduced: boolean;
  onTogglePause: () => void;
};

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1280px)").matches);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 1280px)");
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return wide;
}

function Ring({ left, top, width, rx, dashed, spin, color, dot, reverse }: { left: string; top: string; width: string; rx: number; dashed?: boolean; spin: number; color: string; dot?: string; reverse?: boolean }) {
  return (
    <div className="nt-ring-wrap" style={{ left, top, width, "--rx": `${rx}deg` } as CSSProperties} aria-hidden="true">
      <div className={cx("nt-ring nt-spin", dashed && "dashed")} style={{ "--spin": `${spin}s`, "--rc": color, "--rc2": dot, animationDirection: reverse ? "reverse" : "normal" } as CSSProperties}>
        {dot ? <span className="nt-sat" /> : null}
      </div>
    </div>
  );
}

/** A glowing comet with a tail: a bright head and fading beads that follow it along the route. */
function Comet({ mainId, filterId, dur, loop, tint }: { mainId: string; filterId: string; dur: number; loop: boolean; tint: string }) {
  const group = useRef<SVGGElement>(null);
  useEffect(() => {
    if (loop) return;
    group.current?.querySelectorAll<SVGAnimationElement>("[data-delay]").forEach((a) => a.beginElementAt(Number(a.dataset.delay)));
  }, [loop]);
  // The head travels in the first 30% of each cycle, eased, then waits for the next one.
  const motion = loop
    ? { keyPoints: "0;1;1", keyTimes: "0;0.3;1", calcMode: "spline" as const, keySplines: "0.45 0 0.2 1;0 0 1 1", repeatCount: "indefinite" }
    : { keyPoints: "0;1", keyTimes: "0;1", calcMode: "spline" as const, keySplines: "0.45 0 0.2 1", repeatCount: "1", fill: "freeze" as const };
  const fade = loop ? { values: [0, 1, 1, 0, 0], keyTimes: "0;0.02;0.27;0.32;1" } : { values: [0, 1, 1, 0], keyTimes: "0;0.08;0.85;1" };
  const scaled = (k: number) => fade.values.map((v) => String(v * k)).join(";");
  const beads = [0, 1, 2, 3, 4, 5, 6];
  return (
    <g ref={group}>
      {beads.map((k) => (
        <circle key={k} r={k === 0 ? 8 : 6.5 - k * 0.75} fill={k === 0 ? "#fff" : tint} opacity="0">
          <animateMotion dur={`${dur}s`} begin={loop ? `${k * 0.055}s` : "indefinite"} data-delay={k * 0.055} {...motion}>
            <mpath href={`#${mainId}`} />
          </animateMotion>
          <animate attributeName="opacity" dur={`${dur}s`} begin={loop ? `${k * 0.055}s` : "indefinite"} data-delay={k * 0.055} repeatCount={motion.repeatCount} fill={loop ? "remove" : "freeze"} values={scaled(1 - k * 0.11)} keyTimes={fade.keyTimes} />
        </circle>
      ))}
      <circle r="26" fill={tint} opacity="0" filter={`url(#${filterId})`}>
        <animateMotion dur={`${dur}s`} begin={loop ? "0s" : "indefinite"} data-delay={0} {...motion}>
          <mpath href={`#${mainId}`} />
        </animateMotion>
        <animate attributeName="opacity" dur={`${dur}s`} begin={loop ? "0s" : "indefinite"} data-delay={0} repeatCount={motion.repeatCount} fill={loop ? "remove" : "freeze"} values={scaled(0.6)} keyTimes={fade.keyTimes} />
      </circle>
    </g>
  );
}

export function RouteStage({ source, destination, amount, policy, lanes, activeLane, onLane, armed, signalKey, paused, reduced, onTogglePause }: RouteStageProps) {
  const uid = useId().replace(/:/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const kick = useRef<HTMLDivElement>(null);
  const live = source !== null && destination !== null;
  const motion = !reduced;
  const firstCorridor = useRef(true);
  const wide = useWide();
  const view = wide ? VIEW_WIDE : VIEW_NARROW;

  // Pause or resume the SVG path animations together with the CSS ones.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    if (paused || reduced) el.pauseAnimations();
    else el.unpauseAnimations();
  }, [paused, reduced, signalKey, source, destination]);

  // When the corridor changes, the whole scene yaws a little toward the new route, then settles.
  const corridorKey = `${source ?? ""}>${destination ?? ""}`;
  useEffect(() => {
    if (firstCorridor.current) {
      firstCorridor.current = false;
      return;
    }
    if (reduced) return;
    kick.current?.animate(
      [{ transform: "rotateY(18deg) rotateX(6deg) scale(0.985)" }, { transform: "none" }],
      { duration: 1100, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [corridorKey, reduced]);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = scene.current;
    if (!el || reduced || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    el.style.setProperty("--ty", `${(((e.clientX - r.left) / r.width - 0.5) * 10).toFixed(2)}deg`);
    el.style.setProperty("--tx", `${((0.5 - (e.clientY - r.top) / r.height) * 7).toFixed(2)}deg`);
  };
  const onLeave = () => {
    scene.current?.style.setProperty("--ty", "0deg");
    scene.current?.style.setProperty("--tx", "0deg");
  };

  const px = (x: number) => `${(x / W) * 100}%`;
  const py = (y: number) => `${((y - view.y) / view.h) * 100}%`;
  const gid = `g${uid}`;
  const mainId = `m${uid}`;
  const blurId = `b${uid}`;

  return (
    <Card aria-label="Route visualisation" as="section" className="overflow-hidden">
      <div
        data-paused={paused || reduced}
        data-armed={armed}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        className="nt-stage relative w-full overflow-hidden"
        style={{
          aspectRatio: `${W} / ${view.h}`,
        }}
      >
        {/* Overlay controls, so the picture itself gets the whole stage. */}
        <div className="absolute left-5 top-4 z-20 space-y-0.5">
          <p className="eyebrow">Route</p>
          <p className="text-meta text-ink-muted">{live ? "The chosen corridor and its venues." : "Choose a corridor to draw the route."}</p>
        </div>
        <button
          type="button"
          aria-pressed={paused || reduced}
          disabled={reduced}
          onClick={onTogglePause}
          className="absolute right-4 top-4 z-20 inline-flex items-center gap-2 rounded-pill border border-line bg-surface-card/70 px-3 py-1.5 text-meta font-medium text-ink-secondary backdrop-blur-sm transition-colors duration-hover hover:border-signal/60 hover:text-signal disabled:cursor-not-allowed disabled:text-ink-disabled"
        >
          <span aria-hidden="true" className="flex h-3 w-3 items-center justify-center">
            {paused || reduced ? (
              <span className="ml-0.5 h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-current" />
            ) : (
              <span className="flex gap-[2px]">
                <span className="h-2.5 w-[3px] bg-current" />
                <span className="h-2.5 w-[3px] bg-current" />
              </span>
            )}
          </span>
          {reduced ? "Motion reduced by your system" : paused ? "Play ambient motion" : "Pause ambient motion"}
        </button>

        <div ref={kick} className="nt-kick absolute inset-0">
          <div ref={scene} className="nt-scene absolute inset-0">
            {/* A faint floor grid under the route gives the scene a ground to stand on. */}
            <div className="nt-ring-wrap nt-floor" style={{ left: px(500), top: py(470), width: "92%", "--rx": "76deg" } as CSSProperties} aria-hidden="true" />
            {/* Orbits: two around the whole route, one around each node. The satellites make the rotation easy to see. */}
            <Ring left={px(500)} top={py(440)} width="88%" rx={74} dashed spin={64} color="rgb(var(--c-paper-white) / 0.16)" />
            <Ring left={px(500)} top={py(440)} width="64%" rx={68} spin={30} reverse color="rgb(var(--c-iris) / 0.34)" dot="rgb(var(--c-iris))" />
            <Ring left={px(S.x)} top={py(S.y)} width="22%" rx={66} spin={14} color={live ? "rgb(var(--c-silver) / 0.7)" : "rgb(var(--c-steel) / 0.4)"} dot={live ? "rgb(var(--c-silver))" : undefined} />
            <Ring left={px(D.x)} top={py(D.y)} width="22%" rx={66} spin={18} reverse color={live ? "rgb(var(--c-signal) / 0.75)" : "rgb(var(--c-steel) / 0.4)"} dot={live ? "rgb(var(--c-signal))" : undefined} />

            <svg ref={svg} viewBox={`0 ${view.y} ${W} ${view.h}`} className="absolute inset-0 h-full w-full" role="img" aria-label={live ? `Route from ${source} to ${destination}` : "No corridor chosen"}>
              <defs>
                <linearGradient id={gid} x1={S.x} x2={D.x} y1="0" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="rgb(var(--c-silver))" />
                  <stop offset="1" stopColor="rgb(var(--c-signal))" />
                </linearGradient>
                <filter id={blurId} x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="8" />
                </filter>
                <marker id={`a${uid}`} viewBox="0 0 12 12" refX="8" refY="6" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                  <path d="M2 2 L9 6 L2 10" fill="none" stroke="rgb(var(--c-signal))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </marker>
              </defs>

              {/* The corridor's venues, as thin lanes. Hovering a venue (or focusing its inputs) lights its lane. */}
              {live
                ? lanes.map((lane, i) => (
                    <path
                      key={`${corridorKey}-${lane.bridgeUid}`}
                      d={arc(LANES[i] ?? 300)}
                      fill="none"
                      stroke="rgb(var(--c-iris))"
                      strokeOpacity={activeLane === null ? 0.22 : activeLane === i ? 1 : 0.08}
                      strokeWidth={activeLane === i ? 3.4 : 1.4}
                      strokeDasharray={activeLane === i ? undefined : "2 7"}
                      strokeLinecap="round"
                      className="nt-lane"
                    />
                  ))
                : null}

              {/* The route itself. It draws from the source whenever the corridor changes. */}
              <path id={mainId} d={MAIN} fill="none" stroke="none" />
              <g key={corridorKey} opacity={live ? 1 : 0.4}>
                <path d={MAIN} fill="none" stroke={`url(#${gid})`} strokeWidth={armed ? 20 : 14} strokeOpacity={armed ? 0.36 : 0.24} filter={`url(#${blurId})`} />
                <path
                  d={MAIN}
                  pathLength={1}
                  fill="none"
                  stroke={live ? `url(#${gid})` : "rgb(var(--c-steel))"}
                  strokeWidth={live ? 4.5 : 2.5}
                  strokeLinecap="round"
                  strokeDasharray={live ? undefined : "3 9"}
                  markerEnd={live ? `url(#a${uid})` : undefined}
                  className={live && motion ? "nt-draw" : undefined}
                />
              </g>

              {/* Directional particles, an idle comet every few seconds, and a faster, brighter one when something changes. */}
              {live && motion
                ? [0, 1, 2, 3, 4, 5].map((k) => (
                    <circle key={`p${k}${corridorKey}`} r="3.6" fill="rgb(160 228 221)">
                      <animateMotion dur="5.4s" begin={`${-k * 0.9}s`} repeatCount="indefinite">
                        <mpath href={`#${mainId}`} />
                      </animateMotion>
                      <animate attributeName="opacity" values="0;0.9;0.9;0" keyTimes="0;0.12;0.86;1" dur="5.4s" begin={`${-k * 0.9}s`} repeatCount="indefinite" />
                    </circle>
                  ))
                : null}
              {live && motion ? (
                <g key={`idle${corridorKey}`}>
                  <Comet mainId={mainId} filterId={blurId} dur={4.4} loop tint="rgb(140 230 221)" />
                  {/* The destination answers when the comet arrives. */}
                  <circle cx={D.x} cy={D.y} r="30" fill="none" stroke="rgb(var(--c-signal))" strokeWidth="3" opacity="0">
                    <animate attributeName="r" values="30;30;62;62" keyTimes="0;0.3;0.46;1" dur="4.4s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0;0;0.85;0;0" keyTimes="0;0.3;0.33;0.46;1" dur="4.4s" repeatCount="indefinite" />
                  </circle>
                </g>
              ) : null}
              {live && motion ? (
                <g key={`burst${signalKey}${corridorKey}`}>
                  <Comet mainId={mainId} filterId={blurId} dur={1.3} loop={false} tint="rgb(var(--c-signal))" />
                </g>
              ) : null}

              {/* Nodes: distinct colours (source cyan, destination violet), so they never read as the same thing. */}
              <g key={`s${source}`}>
                <circle cx={S.x} cy={S.y} r="30" fill="rgb(var(--c-onyx))" stroke={live ? "rgb(var(--c-silver))" : "rgb(var(--c-steel))"} strokeWidth="3" strokeDasharray={live ? undefined : "4 5"} />
                <circle cx={S.x} cy={S.y} r="12" fill={live ? "rgb(var(--c-silver))" : "rgb(var(--c-smoke))"} />
                {live && motion ? <circle cx={S.x} cy={S.y} r="30" fill="none" stroke="rgb(var(--c-silver))" strokeWidth="3" className="nt-node-ping" /> : null}
              </g>
              <g key={`d${destination}`}>
                <circle cx={D.x} cy={D.y} r="30" fill="rgb(var(--c-onyx))" stroke={live ? "rgb(var(--c-signal))" : "rgb(var(--c-steel))"} strokeWidth="3" strokeDasharray={live ? undefined : "4 5"} />
                <circle cx={D.x} cy={D.y} r="12" fill={live ? "rgb(var(--c-signal))" : "rgb(var(--c-smoke))"} />
                {live && motion ? <circle cx={D.x} cy={D.y} r="30" fill="none" stroke="rgb(var(--c-signal))" strokeWidth="3" className="nt-node-ping" style={{ animationDelay: "700ms" }} /> : null}
              </g>
            </svg>

            {/* Readable labels live outside the SVG so they never shrink with it. */}
            <div className="pointer-events-none absolute" style={{ left: px(S.x), top: py(S.y + 62), transform: "translate(-50%, 0) translateZ(30px)" }}>
              <div key={source ?? "none"} className="nt-label-in text-center">
                <p className="text-meta font-medium uppercase tracking-wide text-silver">Source</p>
                <p className="mt-0.5 text-subheading font-semibold leading-none text-ink-primary">{source ?? "—"}</p>
              </div>
            </div>
            <div className="pointer-events-none absolute" style={{ left: px(D.x), top: py(D.y + 62), transform: "translate(-50%, 0) translateZ(30px)" }}>
              <div key={destination ?? "none"} className="nt-label-in text-center">
                <p className="text-meta font-medium uppercase tracking-wide text-signal">Destination</p>
                <p className="mt-0.5 text-subheading font-semibold leading-none text-ink-primary">{destination ?? "—"}</p>
              </div>
            </div>

            {/* The entered amount and the chosen policy ride above the route's midpoint. */}
            {live && (amount || policy) ? (
              <div className="pointer-events-none absolute" style={{ left: px(500), top: py(view.y + 86), transform: "translate(-50%, 0) translateZ(50px)" }}>
                <div className="nt-label-in flex flex-col items-center gap-2 text-center">
                  {amount ? <p className="font-serif-display text-heading-sm leading-none text-copper drop-shadow-[0_2px_12px_rgb(0_0_0/0.6)]">{amount}</p> : null}
                  <div className="rounded-pill border border-line-subtle bg-surface-card/70 px-3 py-1 text-ui backdrop-blur-sm">{policy}</div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* The venues of this corridor: real reference data, cheapest fee first. */}
      <div className="border-t border-line-subtle px-5 py-4">
        <p className="mb-3 text-meta font-medium text-ink-muted">Venues in this corridor, lowest fee first</p>
        {live ? (
          <ul className="grid grid-cols-3 items-stretch gap-2">
            {lanes.map((lane, i) => (
              <li key={lane.bridgeUid}>
                <button
                  type="button"
                  onMouseEnter={() => onLane(i)}
                  onMouseLeave={() => onLane(null)}
                  onFocus={() => onLane(i)}
                  onBlur={() => onLane(null)}
                  aria-label={`Venue ${i + 1}${i === 0 && lanes.length > 1 && lanes[1] !== undefined && lanes[1].feePct !== lane.feePct ? ", lowest fee" : ""}, fee ${formatFeeFraction(lane.feePct)}. Highlights this venue's lane.`}
                  className={cx(
                    "flex h-full w-full flex-col items-start gap-1.5 rounded-card border px-3 py-2.5 text-left transition-colors duration-hover",
                    activeLane === i ? "border-signal/60 bg-signal/[0.07]" : "border-line-subtle bg-surface-panel/40 hover:border-line",
                  )}
                >
                  <span className="text-meta text-ink-secondary">
                    Venue {i + 1}
                    {i === 0 && lanes.length > 1 && lanes[1] !== undefined && lanes[1].feePct !== lane.feePct ? <span className="ml-1.5 font-medium text-copper">lowest fee</span> : null}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-ui text-ink-body">
                    <span className="tabular-nums">{formatFeeFraction(lane.feePct)} fee</span>
                    {lane.synthetic ? <MandatoryLabel kind="syntheticVenue" /> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ui text-ink-muted">The venues appear once a corridor is chosen.</p>
        )}
      </div>
    </Card>
  );
}
