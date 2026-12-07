import type { RouteStatus } from "../routeStatus/types";
import { freshnessOf } from "./freshness";
import { PAIRS, SOURCE_STATUSES, type Freshness, type Profile, type ProvenanceClass, type SourceState, type SourceStatus } from "./types";

/*
 * Client-side validation of one stream message (AD-1 v0.5 §3.3.3). The client trusts nothing it
 * is sent: a message that breaks the protocol is a *fault*; a single value that fails its
 * per-value checks is *withheld* (shown Unavailable, no number) and the rest of the message is used.
 * The client never re-derives a rate and never checks `payload_sha256`: Express owns that (§3.4).
 */

/** A value as decoded from a message, before the controller stamps its receipt time. */
export type DecodedValue = {
  base: string;
  quote: string;
  rate: string | null;
  sourceId: string | null;
  /** From the envelope (3.3-L S4). Null when no value is shown. */
  provenanceClass: ProvenanceClass | null;
  transport: string | null;
  /**
   * Phase 3.5-L: the value's own `source_timestamp`. Gate 3's **binding L-C1**
   * requires a displayed ECB value to carry attribution **and the value's
   * timestamp**, and an age in seconds is not a timestamp. Checked as an AD-4
   * instant, so a malformed one withholds the value rather than printing
   * whatever arrived.
   */
  sourceTimestamp: string | null;
  /**
   * Phase 3.5-L: the profile the server judged THIS value against, when it
   * sent one — an observed value from a source whose thresholds are not the
   * stream's. Null means the connection's profile applies, which is every
   * value of the D-24 synthetic path.
   */
  profile: Profile | null;
  ageMs: number | null;
  unavailable: boolean;
  /** True when a per-value check failed (as opposed to the server saying it is unavailable). */
  withheld: boolean;
};

export type Decoded =
  | { kind: "fault"; reason: string }
  | { kind: "stop"; reason: "unsupported_version" }
  /** An unknown `type`: ignored, but its `stream_seq` was checked and counts. */
  | { kind: "ignored"; seq: number }
  | { kind: "snapshot"; seq: number; source: SourceState; profile: Profile; values: DecodedValue[] }
  | { kind: "update"; seq: number; source: SourceState; value: DecodedValue }
  | { kind: "heartbeat"; seq: number; source: SourceState }
  /**
   * A protocol 1.1 `route_status` (AD-7 §5). It carries no observation and no
   * routing detail: only the kind, the persisted record id, the terminal
   * status and, on a persisted failure, the v0.4 error code. The controller
   * hands it straight out to a separate store; it never touches observation
   * state (AD-6 B-8).
   */
  | { kind: "route_status"; seq: number; status: RouteStatus };

export type DecodeContext = {
  /** The last `stream_seq` accepted on this connection; 0 before the first message. */
  lastSeq: number;
  /** The current connection's profile, null until its snapshot was accepted. */
  profile: Profile | null;
};

const fault = (reason: string): Decoded => ({ kind: "fault", reason });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

// Exactly the AD-4 schema's `$defs.timestamp` and `$defs.positive_decimal` (contracts/events/event-envelope.v1.schema.json).
const TIMESTAMP = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]\.[0-9]{3}Z$/;
const RATE = /^(0\.[0-9]*[1-9][0-9]*|[1-9][0-9]*(\.[0-9]+)?)$/;
const RATE_MAX_LENGTH = 40;

/** Days in a month of the proleptic Gregorian calendar: a year is a leap year if divisible by 4, except centuries not divisible by 400. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/**
 * An AD-4 timestamp: the schema's exact format (three fractional digits, a trailing Z, month 01-12, hour 00-23,
 * minute and second 00-59) AND a date that exists. The schema pattern alone lets 02-30 or a non-leap 02-29
 * through, so the day is checked against the month's real length (AD-1 §3.4: "real dates"). It does not
 * depend on how an engine's `Date.parse` treats an impossible date.
 */
export function isAd4Timestamp(text: string): boolean {
  if (!TIMESTAMP.test(text)) return false;
  const year = Number(text.slice(0, 4));
  const month = Number(text.slice(5, 7));
  const day = Number(text.slice(8, 10));
  return day <= daysInMonth(year, month);
}
const VERSION = /^(\d+)\.(\d+)$/;

const isPositiveInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

/** The snapshot's profile. Null thresholds, missing fields and wrong ordering are all faults; nothing is guessed. */
export function parseProfile(raw: unknown): Profile | null {
  if (!isObj(raw)) return null;
  const { expected_interval_ms: e, live_max_age_ms: l, stale_after_ms: s, unavailable_after_ms: u, clock_tolerance_ms: c } = raw;
  if (!isPositiveInt(e) || !isPositiveInt(s) || !isPositiveInt(u) || !isPositiveInt(c)) return null;
  if (l !== null && !(typeof l === "number" && Number.isInteger(l) && l > 0)) return null;
  if (l !== null && l > s) return null;
  if (s > u) return null;
  return { expectedIntervalMs: e, liveMaxAgeMs: l, staleAfterMs: s, unavailableAfterMs: u, clockToleranceMs: c };
}

function parseSource(raw: unknown): SourceState | null {
  if (!isObj(raw)) return null;
  const { source_id: id, status } = raw;
  if (typeof id !== "string" || id === "") return null;
  if (typeof status !== "string" || !SOURCE_STATUSES.includes(status as SourceStatus)) return null;
  return { sourceId: id, status: status as SourceStatus };
}

/**
 * The per-value checks (§3.3.3): anything else is withheld, **never relabelled**.
 *
 * Phase 3.3-L S4 (owner decision 3) makes this provenance-aware. It was
 * `provenance_class !== "synthetic" -> withhold`, so an ECB value would have
 * been withheld rather than mislabelled; the W-1 defect was in the panel, which
 * hard-coded "SIMULATED". Both are fixed here and there, and the rule is now:
 *
 * * the four markers must **agree** (AD-4 §3.2) — a `synthetic` value needs the
 *   `synthetic` transport and a `synthetic.` source id; a `real` value needs the
 *   `scheduled` transport and a source id on the approved list;
 * * the approved list is **exactly one source**, the Gate 3-approved
 *   `ecb.fx.reference`. Any other real source is withheld, because nothing
 *   approves it;
 * * `derived` and `assumed` are withheld outright (X-2).
 *
 * Returns the rate **and** the class, so the caller cannot label a value
 * without having read its provenance from the envelope.
 */
const APPROVED_REAL_SOURCES: readonly string[] = ["ecb.fx.reference"];

function eventIsShowable(
  event: Obj,
  base: string,
  quote: string,
): { rate: string; provenanceClass: ProvenanceClass; transport: string } | null {
  if (event.event_type !== "fx_rate") return null;
  if (event.usage !== "display_only") return null;
  const provenance = event.provenance_class;
  if (provenance !== "synthetic" && provenance !== "real") return null;
  const source = event.source;
  if (!isObj(source)) return null;
  const sourceId = source.source_id;
  const transport = source.transport;
  if (typeof sourceId !== "string" || sourceId === "") return null;
  if (typeof transport !== "string" || transport === "") return null;
  if (provenance === "synthetic") {
    if (transport !== "synthetic" || !sourceId.startsWith("synthetic.")) return null;
  } else {
    // A real value: the transport must be the approved one, the source id must
    // be the approved source, and the `synthetic.` prefix must be absent
    // (AD-4 §3.2, in both directions).
    if (transport !== "scheduled") return null;
    if (sourceId.startsWith("synthetic.")) return null;
    if (!APPROVED_REAL_SOURCES.includes(sourceId)) return null;
  }
  const validation = event.validation;
  if (!isObj(validation) || validation.status !== "validated") return null;
  const payload = event.payload;
  if (!isObj(payload)) return null;
  if (payload.base_currency !== base || payload.quote_currency !== quote || payload.rate_type !== "mid") return null;
  if (typeof payload.rate !== "string" || payload.rate.length > RATE_MAX_LENGTH || !RATE.test(payload.rate)) return null;
  return { rate: payload.rate, provenanceClass: provenance, transport };
}

function decodeValue(raw: unknown, streamProfile: Profile): DecodedValue | { fault: string } {
  if (!isObj(raw)) return { fault: "value is not an object" };
  const { base_currency: base, quote_currency: quote, event, age_ms: age, freshness } = raw;
  // A per-value profile is used when present and is a **fault** when malformed:
  // nothing here is guessed, and falling back to the stream's thresholds would
  // judge one source's value against another's (3.3-L S4's refusal, client side).
  const ownProfile = raw.profile === undefined ? null : parseProfile(raw.profile);
  if (raw.profile !== undefined && ownProfile === null) {
    return { fault: "a value's own profile is malformed, out of order or without a withdrawal threshold" };
  }
  const profile = ownProfile ?? streamProfile;
  if (typeof base !== "string" || typeof quote !== "string") return { fault: "value has no currencies" };
  if (freshness !== "fresh" && freshness !== "stale" && freshness !== "unavailable") return { fault: "unknown freshness" };
  const unavailable = (withheld: boolean): DecodedValue => ({
    base, quote, rate: null, sourceId: null, provenanceClass: null, transport: null,
    sourceTimestamp: null, profile: null, ageMs: null, unavailable: true, withheld,
  });

  if (event === null) {
    if (age !== null || freshness !== "unavailable") return { fault: "a value with no event must be unavailable with no age" };
    return unavailable(false);
  }
  if (!isObj(event)) return { fault: "event is not an object" };
  if (typeof age !== "number" || !Number.isFinite(age)) return { fault: "event has no usable age" };

  const showable = eventIsShowable(event, base, quote);
  if (showable === null) return unavailable(true);
  // L-C1's timestamp half. A value shown without it would not meet the
  // condition, so a missing or malformed one is withheld, never displayed bare.
  const timestamps = event.timestamps;
  const sourceTimestamp = isObj(timestamps) ? timestamps.source_timestamp : undefined;
  if (typeof sourceTimestamp !== "string" || !isAd4Timestamp(sourceTimestamp)) return unavailable(true);

  const ageMs = age < 0 ? 0 : age;
  const recomputed: Freshness = freshnessOf(ageMs, profile);
  if (recomputed !== freshness) return { fault: "freshness disagrees with the age and profile" };
  if (recomputed === "unavailable") return unavailable(false);
  return {
    base,
    quote,
    rate: showable.rate,
    sourceId: (event.source as Obj).source_id as string,
    provenanceClass: showable.provenanceClass,
    transport: showable.transport,
    sourceTimestamp,
    profile: ownProfile,
    ageMs,
    unavailable: false,
    withheld: false,
  };
}

/**
 * Decodes one SSE event. `eventName` is the SSE `event:` name (or "message" when absent), `data`
 * the joined data lines. Returns a fault, a stop, or the checked message.
 */
export function decodeMessage(eventName: string, data: string, ctx: DecodeContext): Decoded {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return fault("data is not JSON");
  }
  if (!isObj(parsed)) return fault("data is not a JSON object");

  const version = parsed.protocol_version;
  if (typeof version !== "string") return fault("protocol_version missing or not a string");
  const match = VERSION.exec(version);
  if (!match) return fault("protocol_version is not major.minor");
  if (match[1] !== "1") return { kind: "stop", reason: "unsupported_version" };

  const type = parsed.type;
  if (typeof type !== "string") return fault("type missing or not a string");
  if (type !== eventName) return fault("type does not match the SSE event name");

  const seq = parsed.stream_seq;
  if (typeof seq !== "number" || !Number.isInteger(seq)) return fault("stream_seq is not an integer");
  if (seq !== ctx.lastSeq + 1) return fault(ctx.lastSeq === 0 ? "first stream_seq is not 1" : "stream_seq gap or repeat");

  const serverTime = parsed.server_time;
  if (typeof serverTime !== "string" || !isAd4Timestamp(serverTime)) {
    return fault("server_time is not a timestamp");
  }
  const source = parseSource(parsed.source);
  if (!source) return fault("source missing or malformed");

  if (ctx.lastSeq === 0 && type !== "snapshot") return fault("the first message is not a snapshot");

  if (type === "heartbeat") return { kind: "heartbeat", seq, source };

  if (type === "snapshot") {
    if (ctx.lastSeq !== 0) return fault("a second snapshot on one connection");
    const profile = parseProfile(parsed.profile);
    if (!profile) return fault("profile missing, malformed, out of order or without a withdrawal threshold");
    const rawValues = parsed.values;
    if (!Array.isArray(rawValues) || rawValues.length !== PAIRS.length) return fault("snapshot does not carry exactly four values");
    const values: DecodedValue[] = [];
    for (let i = 0; i < PAIRS.length; i++) {
      const decoded = decodeValue(rawValues[i], profile);
      if ("fault" in decoded) return fault(decoded.fault);
      const pair = PAIRS[i] as (typeof PAIRS)[number];
      if (decoded.base !== pair.base || decoded.quote !== pair.quote) return fault("values are not the four pairs in order");
      values.push(decoded);
    }
    return { kind: "snapshot", seq, source, profile, values };
  }

  if (type === "route_status") {
    const kind = parsed.request_kind;
    const recordId = parsed.record_id;
    const status = parsed.status;
    const at = parsed.at;
    if (kind !== "transaction" && kind !== "comparison") return fault("route_status request_kind is not a known kind");
    if (typeof recordId !== "string" || recordId === "" || recordId.length > 64) return fault("route_status record_id is missing or implausible");
    if (status !== "completed" && status !== "failed") return fault("route_status status is not terminal");
    if (typeof at !== "string" || !isAd4Timestamp(at)) return fault("route_status at is not a timestamp");
    const code = typeof parsed.code === "string" && parsed.code.length <= 64 ? parsed.code : null;
    return { kind: "route_status", seq, status: { requestKind: kind, recordId, status, at, code } };
  }

  if (type === "update") {
    if (!ctx.profile) return fault("an update before a snapshot");
    const decoded = decodeValue(parsed.value, ctx.profile);
    if ("fault" in decoded) return fault(decoded.fault);
    if (!PAIRS.some((p) => p.base === decoded.base && p.quote === decoded.quote)) return fault("an update for a pair outside the allowlist");
    return { kind: "update", seq, source, value: decoded };
  }

  return { kind: "ignored", seq };
}
