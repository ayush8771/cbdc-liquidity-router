import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Notice } from "../vendor/components/ui/Notice";
import { cx } from "../../lib/cx";
import type { GlobeCorridor, GlobePlace, LabelPos, NetworkGlobe, Selection } from "./createNetworkGlobe";

type Props = {
  places: GlobePlace[];
  corridors: GlobeCorridor[];
  selection: Selection;
  paused: boolean;
  reducedMotion: boolean;
  onPick: (s: Selection) => void;
  onClear: () => void;
  onTogglePause: () => void;
  /** Colour of each country's label, so it matches its corridor. */
  colorOf: (placeId: string) => string;
  className?: string;
};

const BASE = import.meta.env.BASE_URL;

function Btn({ label, onClick, children, pressed }: { label: string; onClick: () => void; children: React.ReactNode; pressed?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick} className="nw-chip inline-flex h-9 min-w-9 items-center justify-center gap-2 rounded-pill border border-line bg-surface-card/80 px-3 text-ui font-medium text-ink-secondary backdrop-blur-sm hover:border-signal/60 hover:text-signal">
      {children}
    </button>
  );
}

/**
 * The 3D globe and everything that must live with it: the canvas, the country labels (real buttons, positioned every frame by the
 * scene), the zoom, reset and pause controls, and the keyboard. If the browser has no WebGL the canvas is replaced by a notice and the
 * rest of the page, including the corridor list, still works.
 */
export function Globe3D({ places, corridors, selection, paused, reducedMotion, onPick, onClear, onTogglePause, colorOf, className }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const globe = useRef<NetworkGlobe | null>(null);
  const labels = useRef(new Map<string, HTMLButtonElement>());
  const pickRef = useRef(onPick);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const pausedRef = useRef(paused);
  // The scene is built once and calls back into the latest handlers through refs.
  useEffect(() => {
    pickRef.current = onPick;
    pausedRef.current = paused;
  }, [onPick, paused]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    let made: NetworkGlobe | null = null;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "display:block;width:100%;height:100%";
    el.prepend(canvas);
    (async () => {
      try {
        const { createNetworkGlobe } = await import("./createNetworkGlobe");
        if (cancelled) return;
        const g = await createNetworkGlobe({
          canvas,
          container: el,
          places,
          corridors,
          lightsUrl: `${BASE}textures/earth-lights.jpg`,
          landUrl: `${BASE}textures/earth-land.png`,
          reducedMotion,
          paused: pausedRef.current,
          onPick: (s) => pickRef.current(s),
          onHover: () => {},
          onLabels: (list: LabelPos[]) => {
            for (const l of list) {
              const b = labels.current.get(l.id);
              if (!b) continue;
              b.style.transform = `translate3d(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px, 0)`;
              b.style.visibility = l.visible ? "visible" : "hidden";
            }
          },
          onContextLost: () => {
            if (!cancelled) setStatus("unavailable");
          },
        });
        if (cancelled) {
          g.dispose();
          return;
        }
        made = g;
        globe.current = g;
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("unavailable");
      }
    })();
    return () => {
      cancelled = true;
      made?.dispose();
      globe.current = null;
      canvas.remove();
    };
  }, [places, corridors, reducedMotion]);

  // The page's choice drives the globe: its view glides to the selection.
  useEffect(() => {
    if (status === "ready") globe.current?.select(selection);
  }, [selection, status]);
  useEffect(() => {
    globe.current?.setPaused(paused);
  }, [paused, status]);

  const onKey = (e: KeyboardEvent) => {
    const g = globe.current;
    if (!g) return;
    const step = 0.14;
    if (e.key === "ArrowLeft") g.rotateBy(-step, 0);
    else if (e.key === "ArrowRight") g.rotateBy(step, 0);
    else if (e.key === "ArrowUp") g.rotateBy(0, -step);
    else if (e.key === "ArrowDown") g.rotateBy(0, step);
    else if (e.key === "+" || e.key === "=") g.zoomBy(0.85);
    else if (e.key === "-" || e.key === "_") g.zoomBy(1.18);
    else if (e.key === "Home") g.reset();
    else if (e.key === "Escape") onClear();
    else return;
    e.preventDefault();
  };

  return (
    <div className={cx("overflow-hidden", className)}>
      <div className="nw-ring" aria-hidden="true" />
      <div
        ref={host}
        tabIndex={0}
        role="group"
        aria-label="Interactive globe of the three supported corridors. Drag to turn it, scroll to zoom. With the keyboard: arrow keys turn it, plus and minus zoom, Home resets the view, Escape clears the selection."
        onKeyDown={onKey}
        className="absolute inset-0 rounded-card focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian"
      >
        {/* Country labels: real buttons, moved onto their places every frame. */}
        {places.map((p) => {
          const on = selection?.kind === "country" && selection.id === p.id;
          return (
            <button
              key={p.id}
              ref={(el) => {
                if (el) labels.current.set(p.id, el);
                else labels.current.delete(p.id);
              }}
              type="button"
              onClick={() => onPick({ kind: "country", id: p.id })}
              aria-pressed={on}
              aria-label={`${p.name}: show its details`}
              className="nw-label z-10"
              style={{ visibility: "hidden" }}
            >
              <span className={cx("nw-chip -translate-x-1/2 -translate-y-[170%] whitespace-nowrap rounded-pill border px-2.5 py-1 text-meta font-semibold backdrop-blur-sm focus-visible:ring-2 focus-visible:ring-signal", on ? "border-paper-white/70 bg-surface-card text-ink-primary" : "border-line bg-surface-card/70 text-ink-secondary hover:text-ink-primary")} style={{ display: "inline-block", boxShadow: `inset 0 -2px 0 ${colorOf(p.id)}` }}>
                {p.id}
              </span>
            </button>
          );
        })}
      </div>

      {status === "loading" ? (
        <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="sr-only">Loading the globe</span>
          <span aria-hidden="true" className="h-3/5 w-3/5 animate-pulse rounded-full border border-line-subtle motion-reduce:animate-none" />
        </div>
      ) : null}
      {status === "unavailable" ? (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="max-w-sm">
            <Notice tone="info" role="status" title="The globe can't be shown">
              Your browser or device doesn&apos;t support the 3D graphics it needs, or they are turned off. The corridor list and the panel next to it still work.
            </Notice>
          </div>
        </div>
      ) : null}

      <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2">
        <Btn label={paused ? "Resume motion" : "Pause motion"} pressed={paused} onClick={onTogglePause}>
          <span aria-hidden="true" className="flex h-3 w-3 items-center justify-center">
            {paused ? <span className="ml-0.5 h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-current" /> : <span className="flex gap-[2px]"><span className="h-2.5 w-[3px] bg-current" /><span className="h-2.5 w-[3px] bg-current" /></span>}
          </span>
          {paused ? "Resume" : "Pause"}
        </Btn>
        <Btn label="Zoom in" onClick={() => globe.current?.zoomBy(0.8)}>
          <span aria-hidden="true" className="text-body-xs leading-none">+</span>
        </Btn>
        <Btn label="Zoom out" onClick={() => globe.current?.zoomBy(1.25)}>
          <span aria-hidden="true" className="text-body-xs leading-none">−</span>
        </Btn>
        <Btn label="Reset the view" onClick={() => { onClear(); globe.current?.reset(); }}>
          Reset
        </Btn>
      </div>
    </div>
  );
}
