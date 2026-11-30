import { useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Globe } from "../globe/Globe";
import { GlobeControls } from "../globe/GlobeControls";
import { ILLUSTRATIVE_CORRIDORS, ILLUSTRATIVE_LOCATIONS } from "../globe/illustrativeData";
import { formatCorridor } from "../../lib/format";
import { useMediaQuery } from "../../lib/useMediaQuery";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

const GLOBE_LABEL =
  "A rotating globe with markers for the United States, India, the United Kingdom, the Philippines, the United Arab Emirates and Mexico, and arcs for the three corridors: United States to India, United Kingdom to Philippines, and United Arab Emirates to Mexico. Illustrative only.";

type CorridorGlobePanelProps = {
  /** The corridor currently chosen in the form, e.g. "USA->IND", or "" for none. */
  selectedCorridor: string;
};

/**
 * The screen's one rich visual, and its opening panel: the illustrative
 * corridor globe, large enough to read.
 *
 * It is deliberately NOT driven by the routing result. The globe is always
 * given all three corridors — the same arrays on every render — so changing
 * the form never rebuilds the WebGL scene; the chosen corridor is brought
 * forward with a uniform write (`highlightConnectionId`) and is also named in
 * text beside the globe, so the highlight is never the only signal. Nothing
 * here shows liquidity, availability, progress or settlement: the backend has
 * no such data, and the Routing journey panel carries the real result.
 */
export function CorridorGlobePanel({ selectedCorridor }: CorridorGlobePanelProps) {
  const reducedMotion = useMediaQuery(REDUCED_MOTION);
  // People who ask for reduced motion get a still globe and choose to start it.
  const [paused, setPaused] = useState(reducedMotion);
  // Only the three supported corridors exist in this data; anything else highlights nothing.
  const selected = ILLUSTRATIVE_CORRIDORS.find((c) => c.corridor === selectedCorridor) ?? null;

  return (
    <Card as="section" aria-labelledby="corridor-globe-heading" padded={false} className="overflow-hidden">
      <h2 id="corridor-globe-heading" className="sr-only">
        Illustrative corridor globe
      </h2>
      {/* The globe leads and takes the width it needs; the legend sits beside it from 1024px. */}
      <div className="grid grid-cols-1 gap-6 p-6 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] xl:items-center xl:gap-8">
        <Globe
          className="h-[clamp(18rem,52vh,34rem)] w-full max-w-[34rem] justify-self-center"
          locations={ILLUSTRATIVE_LOCATIONS}
          connections={ILLUSTRATIVE_CORRIDORS}
          paused={paused}
          reducedMotion={reducedMotion}
          highlightConnectionId={selected?.id ?? null}
          label={GLOBE_LABEL}
        />

        <div className="flex flex-col items-center gap-5 text-center xl:items-start xl:text-left">
          <div className="space-y-1">
            <p className="text-ui font-medium text-ink-body">Illustrative — not live bridge availability.</p>
            <p className="text-meta text-ink-muted">
              Arcs mark the three supported corridors, and locations are approximate. They show no liquidity,
              availability, progress or routing result.
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-meta text-ink-muted">
              {selected ? `Selected in the form: ${formatCorridor(selected.corridor)}` : "No corridor chosen yet."}
            </p>
            <ul aria-label="Corridors shown" className="flex flex-wrap justify-center gap-2 xl:justify-start">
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
          </div>
          <GlobeControls paused={paused} onToggle={() => setPaused((p) => !p)} />
        </div>
      </div>
    </Card>
  );
}
