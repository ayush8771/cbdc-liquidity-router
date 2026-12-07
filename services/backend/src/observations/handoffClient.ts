import type { Acceptor, AcceptResult } from "./acceptance.js";
import type { HandoffCursor } from "./replayStore.js";

// Phase 3.4-S3: the backend half of AD-3 H-1's durable handoff, decided by the
// owner on 3 December 2026. Authorized by docs/PHASE3_34S3_AUTHORIZATION.md §3
// item 3.
//
// It polls ingestion's versioned `GET /v2/events`, hands each envelope to the
// 3.4-S2 acceptor — which validates, normalizes and COMMITS it in P-2 — and
// only then acknowledges the position by sending it as `after` on the next
// request (AD-3 H-5). If any event of a page fails to be accepted, the position
// is not advanced and the whole page is redelivered: at-least-once with an
// idempotent effect through `event_id` (H-2(a)), never exactly-once.
//
// The page is an external input and is validated as one (AD-4 §6, AD-1 §3.7):
// the body shape, the protocol major version, the position arithmetic and the
// page size are all checked before any event is accepted. A refused page
// advances nothing.
//
// The position is **durable** since 3.4-S4 Part A: it is loaded from
// `ObservationHandoffCursor` at construction and written by compare-and-set
// after the page's events are committed, never before. A crash between the two
// redelivers that page; a cursor written first would skip it.
//
// Missing offsets are detected, not assumed away: the producer returns a
// `positions` array beside `events`, and a page whose positions are not
// contiguous from `after` is **refused** and counted rather than accepted as a
// whole sequence.
//
// AD-6 B-3: this module imports nothing from routing, mappers, the inference
// client, the database layer or config. The acceptor, the cursor and `fetch`
// come in by injection.

export const HANDOFF_PATH = "/v2/events";
export const SUPPORTED_PROTOCOL_MAJOR = 2;
export const DEFAULT_PAGE_LIMIT = 100;
/** A page larger than this is refused unread: ingestion's own cap is 500. */
export const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
/** The closed set of top-level fields the 200 body may carry. */
export const PAGE_KEYS = ["protocol_version", "instance_id", "source_id", "position", "events", "positions"];

export interface HandoffPosition {
  after: number;
  next: number;
}

export type HandoffOutcome =
  | { kind: "delivered"; received: number; accepted: number; position: HandoffPosition; acknowledged: boolean }
  | { kind: "empty"; position: HandoffPosition }
  | { kind: "refused"; reason: HandoffRefusal }
  | { kind: "unavailable"; status?: number };

export type HandoffRefusal =
  | "body_shape"
  | "protocol_version"
  | "position"
  | "position_gap"
  | "page_too_large"
  | "not_json";

export interface HandoffCounters {
  passes: number;
  pages: number;
  received: number;
  accepted: number;
  late: number;
  lateOutsideRetention: number;
  duplicates: number;
  conflicts: number;
  refusedEvents: number;
  acknowledgements: number;
  /** Pages whose events were delivered but not acknowledged, so they redeliver. */
  unacknowledged: number;
  acceptFailures: number;
  refusedPages: Record<string, number>;
  unavailable: number;
  /** The position acknowledged so far: the consumer's durable frontier. */
  position: number;
  /** Pages refused because a spool offset was missing (AD-3 §6 gap counters). */
  positionGaps: number;
  /** Cursor advances refused by compare-and-set: another worker moved it. */
  cursorConflicts: number;
  /** How far the last page's `next` ran ahead of the acknowledged position. */
  lag: number;
}

export interface HandoffClientOptions {
  /** Ingestion's base URL. A fixed value from configuration, never from a request. */
  url: string;
  acceptor: Acceptor;
  /**
   * The durable cursor. Omitted keeps the position in memory only, which is
   * for tests that have no database; the service path always passes one.
   */
  cursor?: HandoffCursor;
  limit?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface HandoffClient {
  /** Loads the durable position. Call once before the first pass. */
  start(): Promise<void>;
  /** One page: fetch, accept, then acknowledge if every event was accepted. */
  runOnce(): Promise<HandoffOutcome>;
  counters(): HandoffCounters;
  /** The acknowledged position. Exposed for tests and diagnostics. */
  position(): number;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function createHandoffClient(options: HandoffClientOptions): HandoffClient {
  const limit = options.limit ?? DEFAULT_PAGE_LIMIT;
  const timeoutMs = options.timeoutMs ?? 2000;
  const doFetch = options.fetchImpl ?? fetch;
  let position = 0;
  const counters: HandoffCounters = {
    passes: 0,
    pages: 0,
    received: 0,
    accepted: 0,
    late: 0,
    lateOutsideRetention: 0,
    duplicates: 0,
    conflicts: 0,
    refusedEvents: 0,
    acknowledgements: 0,
    unacknowledged: 0,
    acceptFailures: 0,
    refusedPages: {},
    unavailable: 0,
    position: 0,
    positionGaps: 0,
    cursorConflicts: 0,
    lag: 0,
  };
  let instanceId = "";

  const refuse = (reason: HandoffRefusal): HandoffOutcome => {
    counters.refusedPages[reason] = (counters.refusedPages[reason] ?? 0) + 1;
    return { kind: "refused", reason };
  };

  function tally(result: AcceptResult): void {
    switch (result.kind) {
      case "accepted":
        counters.accepted += 1;
        break;
      case "late":
        counters.late += 1;
        break;
      case "late_outside_retention":
        counters.lateOutsideRetention += 1;
        break;
      case "duplicate":
        counters.duplicates += 1;
        break;
      case "conflict":
      case "tie_conflict":
        counters.conflicts += 1;
        break;
      default:
        counters.refusedEvents += 1;
    }
  }

  return {
    position: () => position,

    async start(): Promise<void> {
      if (options.cursor === undefined) return;
      const stored = await options.cursor.load();
      position = stored.position;
      counters.position = stored.position;
    },

    async runOnce(): Promise<HandoffOutcome> {
      counters.passes += 1;
      const target = `${options.url}${HANDOFF_PATH}?after=${position}&limit=${limit}`;
      let response: Response;
      try {
        response = await doFetch(target, {
          signal: AbortSignal.timeout(timeoutMs),
          headers: { Accept: "application/json" },
        });
      } catch {
        counters.unavailable += 1;
        return { kind: "unavailable" };
      }
      if (!response.ok) {
        counters.unavailable += 1;
        return { kind: "unavailable", status: response.status };
      }
      const declared = Number(response.headers.get("content-length") ?? "0");
      if (declared > MAX_RESPONSE_BYTES) return refuse("page_too_large");

      let body: unknown;
      try {
        const text = await response.text();
        if (text.length > MAX_RESPONSE_BYTES) return refuse("page_too_large");
        body = JSON.parse(text);
      } catch {
        return refuse("not_json");
      }

      if (!isObject(body) || !Array.isArray(body.events) || !isObject(body.position)) {
        return refuse("body_shape");
      }
      // The contract is CLOSED at every level, like AD-4's envelope
      // (contracts/events/handoff-page.v1.schema.json): an unknown field means
      // a producer this client does not understand, not a field to ignore.
      if (Object.keys(body).some((key) => !PAGE_KEYS.includes(key))
          || Object.keys(body.position).some((key) => !["after", "next"].includes(key))) {
        return refuse("body_shape");
      }
      if (typeof body.protocol_version !== "string") return refuse("body_shape");
      if (Number(body.protocol_version.split(".")[0]) !== SUPPORTED_PROTOCOL_MAJOR) {
        return refuse("protocol_version");
      }
      const after = body.position.after;
      const next = body.position.next;
      if (!isWholeNumber(after) || !isWholeNumber(next)) return refuse("position");
      // The server must answer the position asked for, and may never move it
      // backwards or past a page it did not send.
      if (after !== position || next < position || body.events.length > limit) return refuse("position");
      // Each event's spool offset, so a hole is visible instead of assumed away.
      const positions = body.positions;
      if (!Array.isArray(positions) || positions.length !== body.events.length
          || !positions.every(isWholeNumber)) {
        return refuse("body_shape");
      }
      // Contiguity is checked BETWEEN the page's own entries. The first entry
      // may legitimately sit above `after` + 1: the producer discards what an
      // earlier consumer acknowledged, so a consumer starting below that
      // frontier is served from the oldest entry that still exists. A hole
      // inside the producer's kept window is what this catches, and the
      // producer counts the same thing as `position_gaps` on its side.
      if (positions.length > 0 && (positions[0] as number) <= after) return refuse("position");
      for (let i = 1; i < positions.length; i += 1) {
        if (positions[i] !== (positions[i - 1] as number) + 1) {
          counters.positionGaps += 1;
          return refuse("position_gap");
        }
      }
      if (positions.length > 0 && positions[positions.length - 1] !== next) return refuse("position");
      if (typeof body.instance_id === "string") instanceId = body.instance_id;

      counters.pages += 1;
      counters.lag = next - position;
      if (body.events.length === 0) {
        // Nothing to commit, so nothing to acknowledge; `next` equals the
        // position in this case and re-sending it is harmless.
        return { kind: "empty", position: { after, next } };
      }

      counters.received += body.events.length;
      let failed = false;
      for (const event of body.events) {
        try {
          tally(await options.acceptor.accept(event));
        } catch {
          // A storage failure (AD-2 F-2): the page is not acknowledged, so
          // ingestion keeps every entry and the next pass redelivers them.
          counters.acceptFailures += 1;
          failed = true;
          break;
        }
      }
      if (failed) {
        counters.unacknowledged += 1;
        return { kind: "delivered", received: body.events.length, accepted: 0, position: { after, next }, acknowledged: false };
      }
      // Durably accepted, so the position may advance: the cursor is written
      // only now, and the next request's `after` is the acknowledgement to the
      // producer (AD-3 H-5).
      if (options.cursor !== undefined) {
        const advanced = await options.cursor.commit(position, next, instanceId);
        if (!advanced) {
          counters.cursorConflicts += 1;
          counters.unacknowledged += 1;
          return { kind: "delivered", received: body.events.length, accepted: body.events.length, position: { after, next }, acknowledged: false };
        }
      }
      position = next;
      counters.position = next;
      counters.lag = 0;
      counters.acknowledgements += 1;
      return { kind: "delivered", received: body.events.length, accepted: body.events.length, position: { after, next }, acknowledged: true };
    },

    counters() {
      return { ...counters, refusedPages: { ...counters.refusedPages } };
    },
  };
}
