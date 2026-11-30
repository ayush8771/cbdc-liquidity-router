import { useCallback, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Globe } from "../globe/Globe";
import { GlobeControls } from "../globe/GlobeControls";
import { ILLUSTRATIVE_CORRIDORS, ILLUSTRATIVE_LOCATIONS } from "../globe/illustrativeData";
import { formatCorridor } from "../../lib/format";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { RouteWalkthrough } from "./RouteWalkthrough";
import { stepIndexAt } from "./walkthroughSteps";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

const GLOBE_LABEL =
  "A rotating globe with markers for the United States, India, the United Kingdom, the Philippines, the United Arab Emirates and Mexico, and arcs for the three corridors: United States to India, United Kingdom to Philippines, and United Arab Emirates to Mexico. Illustrative only.";

const placeName = (id: string) => ILLUSTRATIVE_LOCATIONS.find((l) => l.id === id)?.name ?? id;

/** The illustrative corridor for an API corridor code, or null for one the globe has no arc for. */
const corridorArc = (corridor: string) => ILLUSTRATIVE_CORRIDORS.find((c) => c.corridor === corridor) ?? null;

type CorridorGlobePanelProps = {
  /** The corridor currently chosen in the form, e.g. "USA->IND", or "" for none. */
  selectedCorridor: string;
  /**
   * The corridor of the last routed result, when there is one. It only decides whether the
   * walkthrough is offered; no amount, allocation, venue, timing or outcome reaches the globe.
   */
  resultCorridor?: string | null;
};

/**
 * The screen's one rich visual: the illustrative corridor globe.
 *
 * It is deliberately NOT driven by the routing result. The globe is always given all three
 * corridors — the same arrays on every render — so changing the form never rebuilds the WebGL
 * scene; selecting a corridor turns the globe to frame its two endpoints, brings its arc
 * forward and emphasises its origin and destination markers, all through uniform and rotation
 * writes on the live scene. Which place is the origin and which the destination is also stated
 * in words, so the marker colours are never the only signal.
 *
 * Nothing here shows liquidity, availability, progress or settlement: the backend has no such
 * data. The walkthrough is a geography lesson; the Routing journey and Allocations panels carry
 * the actual decision.
 */
export function CorridorGlobePanel({ selectedCorridor, resultCorridor = null }: CorridorGlobePanelProps) {
  const reducedMotion = useMediaQuery(REDUCED_MOTION);
  // People who ask for reduced motion get a still globe and choose to start it.
  const [paused, setPaused] = useState(reducedMotion);
  const [replaySignal, setReplaySignal] = useState(0);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  // Only the three supported corridors exist in this data; anything else selects nothing.
  const selected = corridorArc(selectedCorridor);
  // The walkthrough needs the result's corridor to be the one on screen, so the route it walks
  // is the corridor the result is about and not whatever the form was changed to afterwards.
  const walkthrough = selected !== null && resultCorridor !== null && resultCorridor === selectedCorridor;

  // Called on every frame of a replay. Returning the current value makes React bail out of the
  // re-render, so only the four step changes cost anything.
  const onReplayProgress = useCallback((progress: number) => {
    setActiveStep((current) => {
      const next = progress >= 1 ? null : stepIndexAt(progress);
      return next === current ? current : next;
    });
  }, []);

  return (
    <Card as="section" aria-labelledby="corridor-globe-heading" padded={false} className="overflow-hidden">
      <h2 id="corridor-globe-heading" className="sr-only">
        Illustrative corridor globe
      </h2>
      <div className="flex flex-col gap-6 p-6">
        <Globe
          className="h-[clamp(17rem,46vh,30rem)] w-full"
          locations={ILLUSTRATIVE_LOCATIONS}
          connections={ILLUSTRATIVE_CORRIDORS}
          paused={paused}
          reducedMotion={reducedMotion}
          highlightConnectionId={selected?.id ?? null}
          replaySignal={replaySignal}
          onReplayProgress={onReplayProgress}
          label={GLOBE_LABEL}
        />

        <div className="space-y-4">
          <div className="space-y-2">
            <ul aria-label="Corridors shown" className="flex flex-wrap gap-2">
              {ILLUSTRATIVE_CORRIDORS.map((c) => {
                const chosen = c.id === selected?.id;
                return (
                  <li key={c.id}>
                    <Badge tone={chosen ? "category" : "tag"} className={chosen ? undefined : "opacity-60"}>
                      {formatCorridor(c.corridor)}
                      {chosen ? <span className="sr-only"> — selected in the form</span> : null}
                    </Badge>
                  </li>
                );
              })}
            </ul>
            <p className="text-ui text-ink-body">
              {selected ? (
                <>
                  Origin <span className="font-medium text-ink-primary">{placeName(selected.from)}</span>, destination{" "}
                  <span className="font-medium text-ink-primary">{placeName(selected.to)}</span>.
                </>
              ) : (
                <span className="text-ink-muted">Choose a corridor and the globe turns to frame it.</span>
              )}
            </p>
            <p className="text-meta text-ink-muted">
              Illustrative geography, at approximate capitals. No liquidity, availability, progress or routing
              result is shown here.
            </p>
          </div>

          {walkthrough ? (
            <RouteWalkthrough
              origin={placeName(selected.from)}
              destination={placeName(selected.to)}
              activeIndex={activeStep}
              reducedMotion={reducedMotion}
              onPlay={() => setReplaySignal((n) => n + 1)}
            />
          ) : null}

          <GlobeControls
            paused={paused}
            onToggle={() => setPaused((p) => !p)}
            className="items-start"
            hint={selected ? "Held on the selected corridor. Drag the globe to look elsewhere." : undefined}
          />
        </div>
      </div>
    </Card>
  );
}
