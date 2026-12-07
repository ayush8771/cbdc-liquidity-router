import { normalizeEvent, type NormalizedEvent, type NormalizeReason } from "./normalize.js";
import { persistEvent, type ConflictRule, type DuplicateLookup, type RawSql } from "./replayStore.js";
import { ECB_SOURCE_ID, ECB_PROFILE } from "./constants.js";

// Phase 3.4-S2 acceptance: normalization, late-event handling and corrections
// in front of 3.4-S1's durable store. Authorized by
// docs/PHASE3_34S2_AUTHORIZATION.md §2.2; nothing in replayStore.ts changes.
//
// Lateness is decided against the subject's newest accepted `source_timestamp`
// only (AD-2 R-4) and NEVER rejects (AD-2 §6, last row). Inside the 24 h
// late-tracking horizon a late event is stored and never becomes current.
// Beyond it the event is not stored and is counted `late_outside_retention`:
// AD-2 §6's "eligible late history" row needs the source's Gate 3 terms to
// permit history for that period, and no source here has a Gate 3 record
// (D-17), so a refusal is the only available answer. It is a retention and
// permission refusal, not a validation rejection, and is counted apart.
//
// This module is NOT wired into the D-24 observation path, which stays
// in-memory and unchanged (store.ts).

export const LATE_HORIZON_MS = 24 * 60 * 60 * 1000;

/**
 * Phase 3.4-L: the late horizon is **per source** (finding F-1 of the 3.4-L
 * authorization, now fixed under the amended §2 S6).
 *
 * `LATE_HORIZON_MS` is tuned for the D-24 synthetic stream at about 2 events/s.
 * A daily reference rate is routinely older than 24 h — fetched the next
 * morning it is ~17 h, but after a weekend or a TARGET closing day it is 48 h
 * or more — so under the synthetic horizon the acceptor would answer
 * `late_outside_retention` and **store nothing**, silently dropping Monday's
 * publication. `ecb.fx.reference` therefore uses its own profile's
 * `unavailable_after_ms` (7 days), which is the figure D-G3-11 approved for it.
 *
 * Only this one Gate 3-approved source has a horizon of its own; every other
 * source keeps `LATE_HORIZON_MS`, so no synthetic default changes. An explicit
 * `horizonMs` still wins, because a caller that names one means it.
 */
// `unavailable_after_ms` is nullable in the profile type (the synthetic panel's
// `live_max_age_ms` is null), so the default is the fallback rather than a cast:
// a profile that later carries no figure must not turn the horizon into NaN.
export const ECB_LATE_HORIZON_MS = ECB_PROFILE.unavailable_after_ms ?? LATE_HORIZON_MS;

export function lateHorizonFor(sourceId: string): number {
  return sourceId === ECB_SOURCE_ID ? ECB_LATE_HORIZON_MS : LATE_HORIZON_MS;
}

export type LateBucket = "le_1m" | "le_1h" | "le_24h";

export type AcceptResult =
  | { kind: "accepted"; event: NormalizedEvent; current: boolean }
  | { kind: "late"; event: NormalizedEvent; bucket: LateBucket }
  | { kind: "late_outside_retention"; eventId: string; lagMs: number }
  | { kind: "duplicate"; eventId: string }
  | { kind: "conflict"; eventId: string }
  | { kind: "tie_conflict"; eventId: string }
  | { kind: "refused"; reason: NormalizeReason; eventId?: string };

export interface Acceptor {
  /** Normalizes, classifies and persists one raw event. */
  accept(raw: unknown): Promise<AcceptResult>;
  /** The subject's current event id and `source_timestamp`, by AD-4 §5. */
  current(subject: string): { eventId: string; sourceMs: number } | undefined;
  counters(): Record<string, number>;
}

export interface AcceptorOptions {
  /** Which same-`event_id` rule applies on this path (owner decision P-4). */
  conflictRule?: ConflictRule;
  horizonMs?: number;
  /**
   * Phase 3.3-L S2: the provenance-aware duplicate lookup. Omitted, the writer
   * can classify its own (synthetic) family only and an observed event fails
   * closed — which is correct for every D-24 and 3.4-S path, none of which
   * carries observed data.
   */
  duplicateLookup?: DuplicateLookup;
  /**
   * Phase 3.4-L S1: admit the one Gate 3-approved real source on this path.
   * **Off by default** (OBSERVED_INGEST absent), which is the D-24 state: the
   * acceptance path then admits synthetic envelopes only, exactly as 3.4-S
   * approved. With it on, an observed event also needs `duplicateLookup` —
   * without one the writer cannot classify its family and fails closed.
   */
  allowObserved?: boolean;
}

function bucketFor(lagMs: number): LateBucket {
  if (lagMs <= 60_000) return "le_1m";
  if (lagMs <= 3_600_000) return "le_1h";
  return "le_24h";
}

export function createAcceptor(sql: RawSql, options: AcceptorOptions = {}): Acceptor {
  const conflictRule = options.conflictRule ?? "payload_hash";
  const explicitHorizonMs = options.horizonMs;
  const currents = new Map<string, { eventId: string; sourceMs: number }>();
  /** Ids a stored correction has superseded: never current again (AD-4 §8.1). */
  const superseded = new Set<string>();
  const counts = new Map<string, number>();
  const count = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);

  async function accept(raw: unknown): Promise<AcceptResult> {
    const normalized = normalizeEvent(raw, { allowObserved: options.allowObserved === true });
    if (!normalized.ok) {
      count(`refused.${normalized.reason}`);
      return { kind: "refused", reason: normalized.reason, eventId: normalized.eventId };
    }
    const event = normalized.event;
    const held = currents.get(event.subject);
    const lagMs = held === undefined ? 0 : held.sourceMs - event.sourceMs;

    // Beyond the horizon: refused before any write, so nothing is stored.
    const horizonMs = explicitHorizonMs ?? lateHorizonFor(event.sourceId);
    if (lagMs > horizonMs) {
      count("late_outside_retention");
      return { kind: "late_outside_retention", eventId: event.eventId, lagMs };
    }

    // `event` already carries `provenanceClass` through NormalizedEvent, so the
    // stored column and the envelope can never disagree.
    const stored = await persistEvent(sql, event, conflictRule, options.duplicateLookup);
    if (stored.kind !== "stored") {
      count(stored.kind);
      return { kind: stored.kind, eventId: event.eventId };
    }
    count("stored");
    if (event.supersedes !== null) {
      superseded.add(event.supersedes);
      count("correction");
      // A superseded event that is current loses that status immediately, even
      // if the correction itself is not the newest (AD-4 §8.1).
      if (held?.eventId === event.supersedes) currents.delete(event.subject);
    }

    const base = currents.get(event.subject);
    if (lagMs > 0) {
      const bucket = bucketFor(lagMs);
      count(`late.${bucket}`);
      return { kind: "late", event, bucket };
    }
    if (base !== undefined && event.sourceMs === base.sourceMs) {
      count("tie_conflict");
      return { kind: "tie_conflict", eventId: event.eventId };
    }
    if (superseded.has(event.eventId)) {
      // Already corrected by an earlier-arriving correction: stored, not current.
      count("accepted.superseded");
      return { kind: "accepted", event, current: false };
    }
    currents.set(event.subject, { eventId: event.eventId, sourceMs: event.sourceMs });
    count("accepted");
    return { kind: "accepted", event, current: true };
  }

  return {
    accept,
    current: (subject) => currents.get(subject),
    counters: () => Object.fromEntries(counts),
  };
}
