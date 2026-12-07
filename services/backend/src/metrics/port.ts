// The instrument port (Phase 3.7-S, S1).
//
// A NEUTRAL interface, deliberately outside src/observations/: the observation
// module reports what it does through this type and nothing else — no metric
// registry, no exposition format, no surface — and nothing on the metrics side
// imports an observation module back. So the AD-6 B-3 graph gains no edge in
// either direction, the "nothing but app.ts and server.ts imports
// observations/" rule is untouched, and the D-24 behaviour with NO_INSTRUMENTS
// is byte-for-byte what it was. server.ts, the composer, is the only module
// that supplies a real implementation (src/metrics/instruments.ts).
//
// Every method must be a cheap, non-throwing, non-blocking record of something
// that already happened. An instrument never changes a decision here: a
// counter that fails must not cost an event or a stream, so implementations
// swallow their own errors.

/** AD-8 §7.1's `outcome` label, the closed set of §6.1. */
export type EventOutcome = "validated" | "quarantined" | "rejected" | "duplicate" | "late" | "conflict";

/** AD-8 §3.2's segment labels. */
export type Segment = "T1-T2" | "T2-T3" | "T3-T4" | "T4-T5" | "T5-T6";

export interface ObservationInstruments {
  /** One accepted or refused event (§6.1). */
  event(outcome: EventOutcome): void;
  /** One quarantined event, by its AD-4 §6 reason code (§4.4). */
  quarantined(reason: string): void;
  /** One §3.2 segment sample, in ms on this host's clock. */
  segment(segment: Segment, ms: number): void;
  /** T0 to T1, the source's own delay (§3.3). Reported, never budgeted. */
  sourceDelay(ms: number): void;
  /** T1 to the wire, per delivered message (§3.1). T5 to T6 is the browser probe's. */
  delivery(ms: number, eventType: string): void;
  /** A stream (re)connection, by reason (§3.4). */
  streamOpened(reason: string): void;
  /** A refused stream, by its response code (§6.3). */
  streamRejected(code: string): void;
  /** A write that reported a full buffer (§6.3). */
  backpressure(): void;
  /** A superseded update not transmitted. G-2, expected, not a defect. */
  coalesced(): void;
  /** G-2 DEFECT: a dropped value that was not superseded. Must stay zero. */
  newestDropped(): void;
  /** A stream destroyed after no drain within 10 s (§6.3). */
  destroyedNoDrain(): void;
  /**
   * One adapter fault, by its AD-5 §7.1 class (Phase 3.7-L S4).
   *
   * The counter was in AD-8's catalogue from the start but nothing wrote it, so
   * three of §7.3's rules — S-2, S-3 and B-1 — could only ever be asserted
   * silent, which is what L-A2 records as a limitation rather than a pass. The
   * class is a plain string for the same reason `sourceId` is: this module
   * imports no observation constant.
   */
  adapterFault(cls: string): void;
}

/** The default: records nothing, so OBSERVABILITY=off changes no behaviour. */
export const NO_INSTRUMENTS: ObservationInstruments = Object.freeze({
  event: () => {},
  quarantined: () => {},
  segment: () => {},
  sourceDelay: () => {},
  delivery: () => {},
  streamOpened: () => {},
  streamRejected: () => {},
  backpressure: () => {},
  coalesced: () => {},
  newestDropped: () => {},
  destroyedNoDrain: () => {},
  adapterFault: () => {},
});
