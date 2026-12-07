import { createRegistry, LATENCY_BUCKETS_MS, type MetricSpec, type Registry } from "./registry.js";

// AD-8 §7.1's metric catalogue, declared in one place (Phase 3.7-S, S1).
//
// Every metric of §7.1 is declared here, including the ones nothing in 3.7-S
// can increment: AD-2's producer buffer is not implemented (X-4, X-11), so its
// occupancy gauges and loss counters stay at no series. A declared metric
// renders its HELP and TYPE lines with no samples, which is what "the metrics
// all exist" means for a surface check (A-1, N-8); the 3.7-S evidence note
// says which are wired and which are declared only, so a reader never mistakes
// an absent series for a measured zero.
//
// §7.2 — what is never recorded — is enforced at the declaration: the label
// names below are the ONLY ones any instrument may carry (registry.ts refuses
// an undeclared label), and FORBIDDEN_LABEL_NAMES is the explicit list a
// surface scan asserts against. `subject` is bounded by the four-pair
// allowlist, and `user_id`, `session`, `token`, `url` and `payload` appear
// nowhere.

/** §7.2: a label or metric name that would carry forbidden content. */
export const FORBIDDEN_LABEL_NAMES: readonly string[] = Object.freeze([
  "user",
  "user_id",
  "userid",
  "subject_id",
  "session",
  "session_id",
  "token",
  "authorization",
  "credential",
  "secret",
  "password",
  "url",
  "uri",
  "endpoint",
  "provider",
  "provider_url",
  "payload",
  "value",
  "rate",
  "text",
  "announcement",
  "reviewer",
  "email",
  "ip",
]);

const h = (name: string, help: string, labels: readonly string[]): MetricSpec => ({
  name,
  type: "histogram",
  help,
  labels,
  buckets: LATENCY_BUCKETS_MS,
});
const c = (name: string, help: string, labels: readonly string[] = []): MetricSpec => ({
  name,
  type: "counter",
  help,
  labels,
});
const g = (name: string, help: string, labels: readonly string[] = []): MetricSpec => ({
  name,
  type: "gauge",
  help,
  labels,
});

/** AD-8 §7.1, row for row. */
export const SPECS: readonly MetricSpec[] = Object.freeze([
  h("observation_delivery_latency_ms", "AD-8 §3.1 delivery latency, T1 to the wire (T5). T5-T6 is the browser probe's.", [
    "source_id",
    "event_type",
  ]),
  h("observation_segment_latency_ms", "AD-8 §3.2 per-segment latency on one host's clock.", ["segment", "source_id"]),
  h("observation_source_delay_ms", "AD-8 §3.3 source delay, T0 to T1. Reported, not budgeted.", ["source_id"]),
  c("observation_events_total", "AD-8 §6.1 events by outcome.", ["source_id", "outcome"]),
  c("observation_quarantine_total", "AD-8 §4.4 quarantined events by AD-4 §6 reason code.", ["source_id", "reason"]),
  g("observation_source_status", "AD-8 §5.1 source status, 1 for the active status. The INTERNAL set (AD-5 §9.2).", [
    "source_id",
    "status",
  ]),
  c("observation_adapter_faults_total", "AD-5 §7.1 adapter fault classes.", ["source_id", "class"]),
  g("observation_breaker_state", "AD-5 §7.4 breaker state: 0 closed, 1 half-open, 2 open.", ["source_id"]),
  g("observation_value_age_ms", "AD-8 §4 age of the current value per subject.", ["source_id", "subject"]),
  g("observation_freshness_state", "AD-8 §5 freshness per state, 1 for the subject's current state.", [
    "source_id",
    "freshness",
  ]),
  g("stream_connections", "AD-8 §6.3 open observation streams."),
  h("stream_connect_duration_ms", "AD-8 §3.4 stream connect duration by outcome.", ["outcome"]),
  c("stream_reconnects_total", "AD-8 §3.4 stream (re)connections by reason.", ["reason"]),
  c("stream_rejections_total", "AD-8 §6.3 refused streams by code.", ["code"]),
  c("stream_backpressure_events_total", "AD-8 §6.3 writes that reported a full buffer."),
  c("stream_coalesced_updates_total", "G-2: a superseded update not transmitted. Expected, not a defect.", [
    "source_id",
  ]),
  c("stream_newest_dropped_total", "G-2 DEFECT counter: a dropped value that was not superseded. Must stay zero.", [
    "source_id",
  ]),
  c("observation_unaccounted_total", "G-1 DEFECT counter: an emitted event that reached no outcome. Must stay zero.", [
    "source_id",
  ]),
  c("observation_buffer_exhausted_total", "AD-8 §6.1a measured loss (AD-2 L-1). Not implemented in 3.7-S.", [
    "source_id",
  ]),
  c("observation_buffer_expired_total", "AD-8 §6.1a measured loss (AD-2 L-2). Not implemented in 3.7-S.", [
    "source_id",
  ]),
  g("observation_buffer_entries", "AD-2 R-7 occupancy. Not implemented in 3.7-S.", ["source_id"]),
  g("observation_buffer_bytes", "AD-2 R-7 occupancy. Not implemented in 3.7-S.", ["source_id"]),
  g("observation_buffer_oldest_age_ms", "AD-2 R-7 occupancy. Not implemented in 3.7-S.", ["source_id"]),
  c("observation_restart_gap_marker", "A process-lifetime boundary (AD-2 L-3). Never a count of lost events.", [
    "source_id",
  ]),
  c("stream_destroyed_no_drain_total", "AD-8 §6.3 streams destroyed after no drain within 10 s."),
]);

/** AD-8 §3.2's segment labels, the closed set `segment` may take. */
export const SEGMENTS: readonly string[] = Object.freeze(["T1-T2", "T2-T3", "T3-T4", "T4-T5", "T5-T6"]);

export function createObservabilityRegistry(): Registry {
  return createRegistry(SPECS);
}
