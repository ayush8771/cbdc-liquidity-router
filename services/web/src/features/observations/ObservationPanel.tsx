import { useEffect, useReducer } from "react";
import { useDataMode } from "../../api/dataMode";
import { useObservationSession } from "../../auth/observationSession";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardHeader } from "../../components/ui/Card";
import { Notice } from "../../components/ui/Notice";
import { StatusIndicator, type StatusTone } from "../../components/ui/StatusIndicator";
import { Table, type TableColumn } from "../../components/ui/Table";
import { RouteStatusIndicator } from "../routeStatus/RouteStatusIndicator";
import { useObservationsFlag } from "./flags";
import { currentAgeMs, msUntilNextChange, valueFreshness } from "./freshness";
import { useContextCapture } from "./contextCapture";
import { recordT6Render } from "./t6Probe";
import { useObservationStream } from "./useObservationStream";
import type {
  ObservationState,
  ObservationValue,
  Profile,
  ProvenanceClass,
  ProvenancePresentation,
  StopReason,
} from "./types";

/**
 * Visible text. Nothing here says live or market (AD-4 §8, AD-6 T-8).
 *
 * **Phase 3.3-L S4 fixes W-1.** `simulated: "SIMULATED"` used to be applied to
 * every row from a constant, so a **real** ECB rate would have been labelled
 * SIMULATED — the inverse of AD-4 §8.1 and a false provenance statement. The
 * per-row label now comes from `PRESENTATION[value.provenanceClass]`, and the
 * only way to render a row is to have read its class from the envelope.
 *
 * The panel-level copy stays, because the **panel** is still primarily the
 * synthetic four-pair view; a row of another provenance carries its own label,
 * its own attribution and its own disclaimer (D-5: mixed provenance is
 * explicit, with no shared heading that misstates either).
 */
export const OBSERVATION_COPY = {
  title: "FX observations",
  description: "Synthetic FX rates from a local generator, labelled per row. Real values carry their source and its disclaimer.",
  context: "Observations are shown for context. They do not affect routing.",
  simulated: "SIMULATED",
  unavailable: "Unavailable",
  mixed: "Each row is labelled with the provenance of its own value.",
} as const;

/**
 * How each provenance class is presented (3.3-L S4, owner decision 3).
 *
 * For `real`, Gate 3's **binding** conditions: **L-C1** attribution plus the
 * value's timestamp, **L-C2** the ECB disclaimer **by reference** and
 * "Reference rate — information only, not a transactable price". **D-4**:
 * `neverLive` is true for both classes, so no row can ever be labelled Live
 * whatever its age.
 */
export const PRESENTATION: Record<ProvenanceClass, ProvenancePresentation> = {
  synthetic: {
    label: "SIMULATED",
    title: "Simulated value",
    description: "Synthetic FX rate from a local generator. The value is deliberately unrealistic.",
    attribution: null,
    informationOnly: null,
    disclaimerHref: null,
    neverLive: true,
  },
  real: {
    label: "REAL",
    title: "Published reference rate",
    description: "A published daily reference rate, shown for information only.",
    attribution: "Source: ECB statistics",
    informationOnly: "Reference rate — information only, not a transactable price",
    disclaimerHref: "https://www.ecb.europa.eu/services/disclaimer/html/index.en.html",
    neverLive: true,
  },
};

/**
 * The presentation for one row, or `null` when the row carries no value.
 *
 * **There is no default.** A row whose class the panel does not know is shown
 * as unavailable rather than guessed at: labelling an unknown provenance would
 * be the W-1 defect again, in the other direction.
 */
export function presentationFor(value: ObservationValue): ProvenancePresentation | null {
  const provenance = value.provenanceClass;
  if (provenance === null) return null;
  return PRESENTATION[provenance] ?? null;
}

const STOP_TEXT: Record<StopReason, string> = {
  unauthenticated: "Observations stopped: your session has ended.",
  unavailable: "Observations unavailable.",
  unsupported_version: "Observations unavailable: the stream uses a protocol version this page can't read.",
  protocol_faults: "Observations stopped: the stream sent messages that couldn't be read.",
};

function connectionStatus(state: ObservationState): { tone: StatusTone; label: string } {
  switch (state.phase) {
    case "connecting":
      return { tone: "neutral", label: "Connecting" };
    case "streaming":
      return { tone: "success", label: "Receiving" };
    case "waiting":
      return state.tooManyStreams
        ? { tone: "warning", label: "Too many streams, waiting to retry" }
        : { tone: "warning", label: "Disconnected, reconnecting" };
    case "paused":
      return { tone: "neutral", label: "Paused (tab hidden)" };
    case "offline":
      return { tone: "warning", label: "Offline" };
    case "stopped":
      return { tone: "danger", label: "Stopped" };
    default:
      return { tone: "neutral", label: "Not connected" };
  }
}

type Row = { value: ObservationValue; pair: string; freshness: ReturnType<typeof valueFreshness>; age: number | null };

function formatAge(ms: number): string {
  return `${Math.floor(ms / 1000)} s`;
}

function columns(): TableColumn<Row>[] {
  return [
    { key: "pair", header: "Pair", cell: (r) => <span className="font-medium text-ink-primary">{r.pair}</span> },
    {
      key: "rate",
      header: "Rate",
      numeric: true,
      cell: (r) => (r.freshness === "unavailable" ? <span className="text-ink-muted">{OBSERVATION_COPY.unavailable}</span> : r.value.rate),
    },
    {
      key: "label",
      header: "Label",
      cell: (r) => {
        const presentation = presentationFor(r.value);
        // No value, or a provenance this panel does not know: unavailable, not
        // a guessed label (W-1).
        if (r.freshness === "unavailable" || presentation === null) {
          return <Badge tone="tag">{OBSERVATION_COPY.unavailable}</Badge>;
        }
        return (
          <Badge tone={r.freshness === "stale" ? "warning" : "tag"} title={presentation.title}>
            {r.freshness === "stale" ? `${presentation.label} · stale` : presentation.label}
          </Badge>
        );
      },
    },
    { key: "age", header: "Age", numeric: true, cell: (r) => (r.freshness === "unavailable" || r.age === null ? "" : formatAge(r.age)) },
    { key: "source", header: "Source", cell: (r) => (r.freshness === "unavailable" ? "" : r.value.sourceId) },
    // From the envelope, not a constant: `synthetic` or `scheduled`.
    { key: "transport", header: "Transport", cell: (r) => (r.freshness === "unavailable" ? "" : r.value.transport) },
    {
      key: "attribution",
      header: "Attribution",
      cell: (r) => {
        const presentation = presentationFor(r.value);
        if (r.freshness === "unavailable" || presentation === null || presentation.attribution === null) return "";
        // L-C1 and L-C2, per row: attribution, the information-only statement
        // and the disclaimer by reference. Shown with the value, not in a
        // footnote that could be scrolled away from it.
        return (
          <span className="text-xs text-ink-secondary">
            {presentation.attribution}
            {" · "}
            {presentation.informationOnly}
            {presentation.disclaimerHref === null ? null : (
              <>
                {" · "}
                <a href={presentation.disclaimerHref} target="_blank" rel="noreferrer noopener" className="underline">
                  ECB disclaimer
                </a>
              </>
            )}
          </span>
        );
      },
    },
  ];
}

function rowsOf(values: readonly ObservationValue[], profile: Profile, now: number): Row[] {
  return values.map((value) => ({
    value,
    pair: `${value.base}/${value.quote}`,
    freshness: valueFreshness(value, profile, now),
    age: currentAgeMs(value, now),
  }));
}

/** The panel itself. Mounted only through ObservationsSection, which checks both flags and the session. */
export function ObservationPanel() {
  const { state, controller } = useObservationStream();
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const now = controller.now();
  // Phase 3.5-S2: records what this panel is showing against a completed
  // routing record. Off by default, and it never affects what is rendered.
  useContextCapture(state, now);
  const { values, profile } = state;

  // Re-render when a value crosses a threshold, and at least once a second so ages advance.
  // A value only degrades between messages (fresh, stale, unavailable); a new message replaces it.
  useEffect(() => {
    if (!values || !profile) return;
    const id = setTimeout(rerender, msUntilNextChange(values, profile, controller.now(), 1000));
    return () => clearTimeout(id);
  });

  // T6 (AD8-Q9), harness only: the commit that showed what has arrived.
  // shortcut: a passive effect, not a paint callback, so it is a lower bound on
  // T6 by one frame; upgrade to requestAnimationFrame if that frame matters.
  useEffect(() => {
    recordT6Render(controller.now());
  });

  const status = connectionStatus(state);
  const rows = values && profile ? rowsOf(values, profile, now) : [];
  const sourceOutage = state.source?.status === "outage";

  return (
    <Card aria-label="FX observations" data-testid="observation-panel">
      <CardHeader
        title={OBSERVATION_COPY.title}
        description={OBSERVATION_COPY.description}
        actions={
          <>
            {/* The panel-level badge states the mixed case rather than one
                provenance: a single SIMULATED badge over a table containing a
                real value is the W-1 defect at panel level. */}
            <Badge tone="tag" title={OBSERVATION_COPY.mixed}>Per-row provenance</Badge>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => controller.retryNow()}
              disabled={state.phase === "connecting" || state.phase === "idle" || state.phase === "offline"}
            >
              Retry now
            </Button>
          </>
        }
      />

      <RouteStatusIndicator />

      <div className="mb-4 flex flex-wrap items-center gap-2" role="status">
        <StatusIndicator tone={status.tone} label={status.label} />
        {state.source ? (
          <StatusIndicator tone={sourceOutage ? "warning" : "neutral"} label={`Source ${state.source.sourceId}: ${state.source.status}`} />
        ) : null}
      </div>

      {state.phase === "stopped" && state.stopReason ? (
        <div className="mb-4">
          <Notice tone="danger" role="alert" title="Observations unavailable">
            {STOP_TEXT[state.stopReason]} Use Retry now to try again.
          </Notice>
        </div>
      ) : null}
      {sourceOutage ? (
        <div className="mb-4">
          <Notice tone="warning" title="The simulated source reports an outage">
            Values keep ageing and are withdrawn when they pass the withdrawal threshold.
          </Notice>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <Table
          caption="FX observations, labelled per row by provenance"
          columns={columns()}
          rows={rows}
          getRowKey={(r) => r.pair}
        />
      ) : (
        <p className="text-ui text-ink-muted">No observations are shown yet.</p>
      )}

      <p className="mt-5 border-t border-line-subtle pt-4 text-meta text-ink-muted">{OBSERVATION_COPY.context}</p>
    </Card>
  );
}

/**
 * The only thing the dashboard mounts (AD-1 §3.3.4). The panel exists only when the data mode is
 * live AND the build flag VITE_OBSERVATIONS is "on" AND the session is signed in. Otherwise this
 * renders nothing: no request, no listener, no Retry now. Preview mode is unchanged.
 */
export function ObservationsSection() {
  const live = useDataMode() === "live";
  const enabled = useObservationsFlag();
  const { status } = useObservationSession();
  if (!live || !enabled || status !== "signedIn") return null;
  return <ObservationPanel />;
}
