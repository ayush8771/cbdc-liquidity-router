import type { ObservationInstruments } from "./port.js";
import { createObservabilityRegistry } from "./catalogue.js";
import type { Registry } from "./registry.js";

// The registry-backed implementation of the instrument port (Phase 3.7-S, S1).
//
// It is created only with OBSERVABILITY=on, by server.ts. Every method
// swallows its own errors: a counter must never cost an event or a stream
// (AD-6 T-1 — the observation path may fail in every way without touching
// routing, and that holds for its own instrumentation too).
//
// `sourceId` arrives as a plain string, so this module imports no constant,
// profile or envelope of the observation module and stays a neutral recorder.

export interface InstrumentsBundle {
  readonly registry: Registry;
  readonly instruments: ObservationInstruments;
}

export function createInstruments(sourceId: string, registry: Registry = createObservabilityRegistry()): InstrumentsBundle {
  const source = { source_id: sourceId };
  const guard = (fn: () => void): void => {
    try {
      fn();
    } catch {
      // An instrument that throws is a defect in this file, never a reason to
      // lose an event. It is invisible rather than fatal, by design.
    }
  };
  const instruments: ObservationInstruments = {
    event: (outcome) => guard(() => registry.inc("observation_events_total", { ...source, outcome })),
    quarantined: (reason) => guard(() => registry.inc("observation_quarantine_total", { ...source, reason })),
    segment: (segment, ms) => guard(() => registry.observe("observation_segment_latency_ms", { ...source, segment }, ms)),
    sourceDelay: (ms) => guard(() => registry.observe("observation_source_delay_ms", source, ms)),
    delivery: (ms, eventType) =>
      guard(() => registry.observe("observation_delivery_latency_ms", { ...source, event_type: eventType }, ms)),
    streamOpened: (reason) => guard(() => registry.inc("stream_reconnects_total", { reason })),
    streamRejected: (code) => guard(() => registry.inc("stream_rejections_total", { code })),
    backpressure: () => guard(() => registry.inc("stream_backpressure_events_total")),
    coalesced: () => guard(() => registry.inc("stream_coalesced_updates_total", source)),
    newestDropped: () => guard(() => registry.inc("stream_newest_dropped_total", source)),
    destroyedNoDrain: () => guard(() => registry.inc("stream_destroyed_no_drain_total")),
    adapterFault: (cls) => guard(() => registry.inc("observation_adapter_faults_total", { ...source, class: cls })),
  };
  return { registry, instruments };
}

/** What the gauges are read from at scrape time (§7.1's Gauge rows). */
export interface GaugeSources {
  readonly sourceId: string;
  /** The INTERNAL status set of AD-5 §9.2, which includes `down`. */
  status(): string;
  /**
   * Phase 3.7-L S4: true when the current failure is a class that never
   * self-heals, which makes the INTERNAL status `down` rather than `outage`.
   * Absent leaves every status exactly as it was, so the D-24 gauge is
   * unchanged without it. Nothing on the wire or in the panel sees this: the
   * source's PUBLISHED status set is still the approved three values.
   */
  permanentFault?(): boolean;
  /** Open streams (§6.3). */
  connections(): number;
  /** Per subject: its age in ms and its freshness, or null when unavailable. */
  values(): ReadonlyArray<{ subject: string; ageMs: number | null; freshness: string }>;
  /** AD-5 §7.4: 0 closed, 1 half-open, 2 open. Absent leaves the gauge unset. */
  breaker?(): number | undefined;
}

/** The statuses the gauge enumerates, so a change of status clears the old one. */
const STATUSES: readonly string[] = Object.freeze(["starting", "ok", "outage", "down"]);
const FRESHNESS: readonly string[] = Object.freeze(["fresh", "stale", "unavailable"]);

/**
 * Refreshes every gauge from the live state. Gauges are cleared first, so a
 * subject or a status that has gone away leaves no stale series behind —
 * which is also what keeps their cardinality bounded over a long soak.
 */
export function createCollector(registry: Registry, sources: GaugeSources): () => void {
  const source = { source_id: sources.sourceId };
  return () => {
    try {
      registry.resetGauge("observation_source_status");
      registry.resetGauge("observation_value_age_ms");
      registry.resetGauge("observation_freshness_state");
      registry.resetGauge("stream_connections");
      registry.resetGauge("observation_breaker_state");
      const reported = sources.status();
      // `down` is the §9.2 INTERNAL status, and this is the only place it is
      // ever derived: an unrecoverable fault presents as an outage everywhere
      // else, which is precisely why AD-8 §7.3 makes S-2 the actionable signal.
      const status = reported === "outage" && sources.permanentFault?.() === true ? "down" : reported;
      for (const name of STATUSES) {
        registry.set("observation_source_status", { ...source, status: name }, name === status ? 1 : 0);
      }
      registry.set("stream_connections", {}, sources.connections());
      const counts = new Map<string, number>(FRESHNESS.map((f) => [f, 0]));
      for (const value of sources.values()) {
        // An unavailable value carries no number (AD-4 §8.1), so no age gauge
        // is written for it: an absent series is not a zero age.
        if (value.ageMs !== null) {
          registry.set("observation_value_age_ms", { ...source, subject: value.subject }, value.ageMs);
        }
        counts.set(value.freshness, (counts.get(value.freshness) ?? 0) + 1);
      }
      for (const [freshness, count] of counts) {
        registry.set("observation_freshness_state", { ...source, freshness }, count);
      }
      const breaker = sources.breaker?.();
      if (breaker !== undefined) registry.set("observation_breaker_state", source, breaker);
    } catch {
      // As above: a scrape that cannot be filled returns what it has.
    }
  };
}
