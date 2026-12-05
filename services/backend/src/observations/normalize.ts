import { pairKey } from "./constants.js";
import { timestampMs, validateEnvelope, type FxEnvelope, type RejectReason, type ValidateOptions } from "./envelope.js";
import type { NewObservationEvent } from "./replayStore.js";

// Phase 3.4-S2 normalization: one validated AD-4 envelope to the storage shape
// 3.4-S1 defined. Authorized by docs/PHASE3_34S2_AUTHORIZATION.md §2.1.
//
// It reuses envelope.ts's validator — the existing first trust boundary — and
// adds no second validator and no schema library. It is pure: no clock, no
// I/O, and it never repairs or rewrites an event (AD-4 §6). The storage hash is
// the envelope's own verified `payload_sha256`, so the two cannot diverge.

export type NormalizeReason = RejectReason | "null_source_timestamp" | "not_validated";

export interface NormalizedEvent extends NewObservationEvent {
  /** AD-4 §3.2: the class that keeps observed and simulated state distinct. */
  provenance: FxEnvelope["provenance_class"];
  /** AD-4 §8.1: the event this one corrects, or null. Never inferred. */
  supersedes: string | null;
  /** `source_timestamp` in ms. The only ordering input (AD-2 R-4). */
  sourceMs: number;
}

export type NormalizeResult =
  | { ok: true; event: NormalizedEvent }
  | { ok: false; reason: NormalizeReason; eventId?: string; quarantineReasons?: readonly string[] };

export function normalizeEvent(raw: unknown, options: ValidateOptions = {}): NormalizeResult {
  // Phase 3.4-L S1: `options` carries nothing but the observed opt-in, and it
  // defaults to off, so this stays the 3.4-S path unless a caller says otherwise.
  const validated = validateEnvelope(raw, options);
  if (!validated.ok) return { ok: false, reason: validated.reason, eventId: validated.eventId };

  const event = validated.event;
  // A well-formed `quarantined` envelope passes validation and is withheld
  // here, exactly as the in-memory store withholds it (AD-4 §6).
  if (event.validation.status !== "validated") {
    return {
      ok: false,
      reason: "not_validated",
      eventId: event.event_id,
      quarantineReasons: event.validation.reasons,
    };
  }
  const sourceTimestamp = event.timestamps.source_timestamp;
  if (sourceTimestamp === null) return { ok: false, reason: "null_source_timestamp", eventId: event.event_id };

  return {
    ok: true,
    event: {
      eventId: event.event_id,
      subject: pairKey(event.payload.base_currency, event.payload.quote_currency),
      sourceId: event.source.source_id,
      payloadHash: event.payload_sha256,
      sourceTimestamp: new Date(sourceTimestamp),
      envelope: event,
      provenance: event.provenance_class,
      // The stored column (3.4-S4 Part B) takes the same value, from the
      // validated envelope and never inferred.
      provenanceClass: event.provenance_class,
      supersedes: event.supersedes,
      // validateEnvelope has already checked this is a real instant.
      sourceMs: timestampMs(sourceTimestamp) as number,
    },
  };
}
