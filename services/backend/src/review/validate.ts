// Phase 3.6-S4: intake validation for the review path (AD-4 §4, §6; AD-12
// Part B §6.1). The closed AD-4 schema, restricted to the two reviewable
// types, plus the rules that keep this path synthetic-only.
//
// This is the trust boundary for the quarantine store. What it refuses matters
// more than what it accepts:
//
//   * any `event_type` but `announcement` and `bank_holiday`. An `fx_rate` is a
//     displayable VALUE, and whether a quarantined FX observation can ever be
//     released is still [OPEN] in AD-12 §6.2 — admitting one here would decide
//     that open question by accident;
//   * anything not synthetic on all four AD-4 §3.2 markers. The table has no
//     privilege-level provenance separation (AD11-D5 unimplemented; 3.4-S exit
//     L-5), so real observed data must never be admitted on this path;
//   * `validation.status: validated`. An item arrives for review BECAUSE it is
//     quarantined; an already-validated announcement would skip review;
//   * a `review` block. Review happens here, from an authenticated reviewer,
//     and is never asserted by the submitter;
//   * non-ASCII and control characters in any text. Announcement text is
//     untrusted plain text (AD-4 §4) and is stored and returned as such: it is
//     never rendered as HTML, never executed and never put into a model prompt.
//     The ASCII restriction also matches the P-9 canonicalizer's subset, so a
//     payload that could not be hashed identically in both languages cannot be
//     stored.
//
// shortcut: the intake checks that `payload_sha256` is a well-formed SHA-256
// but does NOT recompute it. The RFC 8785 canonicalizer lives in
// `observations/canonical.ts`, and AD-6 B-3's import boundary (asserted by
// test/unit/observationIsolation.test.ts) forbids this module from importing
// it; moving it to a neutral module would be a refactor of approved 3.4-S and
// 3.5-S code, which this slice is not authorized to make. Upgrade when a
// shared AD-4 envelope module is approved: then recompute the hash here and
// refuse a mismatch, as the observation path already does.

import { createHash } from "node:crypto";
import {
  MAX_REASON_CHARS,
  QUARANTINE_REASONS,
  REVIEWABLE_EVENT_TYPES,
  REVIEW_OUTCOMES,
  type QuarantineItem,
  type QuarantineReason,
  type ReviewOutcome,
  type ReviewableEventType,
} from "./port.js";

const ENVELOPE_KEYS = [
  "schema_version",
  "event_id",
  "event_type",
  "usage",
  "source",
  "provenance_class",
  "derived_from",
  "derivation",
  "timestamps",
  "source_sequence",
  "payload",
  "payload_sha256",
  "raw_sha256",
  "validation",
  "extraction",
  "review",
  "supersedes",
  "synthetic",
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const TIMESTAMP =
  /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]\.[0-9]{3}Z$/;
/** A local calendar date, with no time zone conversion (AD-4 §4). */
const LOCAL_DATE = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const COUNTRY = /^[A-Z]{3}$/;
/** AD-4 §3.2: a synthetic source_id begins `synthetic.`. */
const SYNTHETIC_SOURCE_ID = /^synthetic\.[a-z0-9]+([._-][a-z0-9]+)*$/;
/** Printable ASCII only: no control character, no non-ASCII (see the header). */
const PRINTABLE_ASCII = /^[\x20-\x7e]+$/;
const MAX_SAFE = 9007199254740991;
const MAX_TEXT = 200;
const MAX_SUMMARY = 2000;

type Obj = Record<string, unknown>;

function isObject(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Exactly these keys: the AD-4 schema is closed at every level. */
function hasExactKeys(value: Obj, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(value, k));
}

function text(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= max && PRINTABLE_ASCII.test(value);
}

/** Milliseconds for an AD-4 timestamp naming a real calendar instant, else undefined. */
function timestampMs(value: string): number | undefined {
  if (!TIMESTAMP.test(value)) return undefined;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return undefined;
  // Date.parse rolls impossible dates over (2026-02-30 -> 2026-03-02).
  return new Date(ms).toISOString() === value ? ms : undefined;
}

/** A real calendar date, not just a well-shaped one. */
function isLocalDate(value: unknown): value is string {
  if (typeof value !== "string" || !LOCAL_DATE.test(value)) return false;
  return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
}

export interface ValidIntake {
  readonly item: Omit<QuarantineItem, "submittedBy">;
}
export type IntakeResult = { ok: true; item: Omit<QuarantineItem, "submittedBy"> } | { ok: false; errors: string[] };

/** The AD-4 §4 payload for each reviewable type. Both are minimal, as AD-4 says. */
function checkPayload(eventType: ReviewableEventType, p: Obj, errors: string[]): string | undefined {
  if (eventType === "announcement") {
    if (!hasExactKeys(p, ["issuer", "title", "summary", "country"])) {
      errors.push("payload: an announcement carries exactly issuer, title, summary and country");
      return undefined;
    }
    if (!text(p.issuer, MAX_TEXT)) errors.push("payload.issuer: printable ASCII, 1 to 200 characters");
    if (!text(p.title, MAX_TEXT)) errors.push("payload.title: printable ASCII, 1 to 200 characters");
    if (!text(p.summary, MAX_SUMMARY)) errors.push("payload.summary: printable ASCII, 1 to 2000 characters");
    if (typeof p.country !== "string" || !COUNTRY.test(p.country)) {
      errors.push("payload.country: ISO 3166-1 alpha-3, upper case");
    }
    // The subject identifies the queue entry; it is never a displayed value.
    return typeof p.country === "string" && typeof p.issuer === "string" ? `announcement.${p.country}` : undefined;
  }
  if (!hasExactKeys(p, ["country", "date", "name"])) {
    errors.push("payload: a bank_holiday carries exactly country, date and name");
    return undefined;
  }
  if (typeof p.country !== "string" || !COUNTRY.test(p.country)) {
    errors.push("payload.country: ISO 3166-1 alpha-3, upper case");
  }
  // A local calendar date, with no time zone conversion (AD-4 §4).
  if (!isLocalDate(p.date)) errors.push("payload.date: a real local calendar date, YYYY-MM-DD");
  if (!text(p.name, MAX_TEXT)) errors.push("payload.name: printable ASCII, 1 to 200 characters");
  return typeof p.country === "string" ? `bank_holiday.${p.country}` : undefined;
}

export function validateIntake(body: unknown): IntakeResult {
  const errors: string[] = [];
  if (!isObject(body)) return { ok: false, errors: ["body: must be a JSON object"] };
  if (!hasExactKeys(body, ENVELOPE_KEYS)) {
    const own = new Set(Object.keys(body));
    for (const key of ENVELOPE_KEYS) if (!own.has(key)) errors.push(`body: missing field "${key}"`);
    for (const key of own) if (!ENVELOPE_KEYS.includes(key as never)) errors.push(`body: unknown field "${key}"`);
    return { ok: false, errors };
  }

  if (body.schema_version !== "1.0") errors.push('schema_version: must be "1.0"');
  const eventId = typeof body.event_id === "string" && UUID.test(body.event_id) ? body.event_id : undefined;
  if (eventId === undefined) errors.push("event_id: must be a UUID");
  if (body.usage !== "display_only") errors.push('usage: must be "display_only"');

  const eventType = REVIEWABLE_EVENT_TYPES.find((t) => t === body.event_type);
  if (eventType === undefined) {
    errors.push(`event_type: must be one of ${REVIEWABLE_EVENT_TYPES.join(", ")}`);
  }

  // AD-4 §3.2's four synthetic markers, all of them, plus the empty Gate 3
  // reference. This is the check that keeps real observed data off the path.
  const s = body.source;
  let sourceId: string | undefined;
  if (!isObject(s) || !hasExactKeys(s, ["source_id", "transport", "source_url", "gate3_decision_ref"])) {
    errors.push("source: must carry exactly source_id, transport, source_url and gate3_decision_ref");
  } else {
    if (typeof s.source_id !== "string" || !SYNTHETIC_SOURCE_ID.test(s.source_id) || s.source_id.length > 100) {
      errors.push('source.source_id: must be synthetic, beginning "synthetic."');
    } else sourceId = s.source_id;
    if (s.transport !== "synthetic") errors.push('source.transport: must be "synthetic"');
    if (s.source_url !== null) errors.push("source.source_url: must be null on a synthetic event");
    if (s.gate3_decision_ref !== null) errors.push("source.gate3_decision_ref: must be null; Gate 3 is CLOSED");
  }
  if (body.provenance_class !== "synthetic") errors.push('provenance_class: must be "synthetic"');
  if (!isObject(body.synthetic) || !hasExactKeys(body.synthetic, ["generator_version", "seed", "case_id"])) {
    errors.push("synthetic: the block is required and carries generator_version, seed and case_id");
  } else {
    const y = body.synthetic;
    if (!text(y.generator_version, MAX_TEXT)) errors.push("synthetic.generator_version: printable ASCII, 1 to 200");
    if (!text(y.case_id, MAX_TEXT)) errors.push("synthetic.case_id: printable ASCII, 1 to 200");
    if (typeof y.seed !== "number" || !Number.isInteger(y.seed) || y.seed < 0 || y.seed > MAX_SAFE) {
      errors.push("synthetic.seed: an integer in [0, 2^53 - 1]");
    }
  }

  // A derivation names its inputs and its method together (AD-4 §3.1).
  const derivedFrom = body.derived_from;
  if (!Array.isArray(derivedFrom) || derivedFrom.length > 50 || !derivedFrom.every((v) => typeof v === "string" && UUID.test(v))) {
    errors.push("derived_from: an array of at most 50 UUIDs");
  } else if (new Set(derivedFrom).size !== derivedFrom.length) {
    errors.push("derived_from: must not repeat an event id");
  } else if (derivedFrom.length > 0 ? !text(body.derivation, MAX_TEXT) : body.derivation !== null) {
    errors.push("derivation: required with derived_from, and null without it");
  }

  const t = body.timestamps;
  let sourceTimestamp: Date | null = null;
  if (!isObject(t) || !hasExactKeys(t, ["source_timestamp", "source_timestamp_basis", "retrieved_at", "emitted_at"])) {
    errors.push("timestamps: must carry exactly the four AD-4 §5 fields");
  } else {
    const retrieved = typeof t.retrieved_at === "string" ? timestampMs(t.retrieved_at) : undefined;
    const emitted = typeof t.emitted_at === "string" ? timestampMs(t.emitted_at) : undefined;
    if (retrieved === undefined) errors.push("timestamps.retrieved_at: an AD-4 §5 timestamp");
    if (emitted === undefined) errors.push("timestamps.emitted_at: an AD-4 §5 timestamp");
    if (retrieved !== undefined && emitted !== undefined && retrieved > emitted) {
      errors.push("timestamps: retrieved_at must not follow emitted_at (AD-4 §5)");
    }
    if (t.source_timestamp === null) {
      if (t.source_timestamp_basis !== "none") errors.push('timestamps.source_timestamp_basis: "none" without a source timestamp');
    } else {
      const ms = typeof t.source_timestamp === "string" ? timestampMs(t.source_timestamp) : undefined;
      if (ms === undefined) errors.push("timestamps.source_timestamp: an AD-4 §5 timestamp, or null");
      else sourceTimestamp = new Date(ms);
      if (t.source_timestamp_basis !== "observed" && t.source_timestamp_basis !== "published") {
        errors.push('timestamps.source_timestamp_basis: "observed" or "published"');
      }
    }
  }

  if (body.source_sequence !== null && !text(body.source_sequence, 100)) {
    errors.push("source_sequence: printable ASCII, 1 to 100 characters, or null");
  }
  const payloadHash = typeof body.payload_sha256 === "string" && SHA256.test(body.payload_sha256) ? body.payload_sha256 : undefined;
  if (payloadHash === undefined) errors.push("payload_sha256: lowercase hexadecimal SHA-256");
  if (body.raw_sha256 !== null && !(typeof body.raw_sha256 === "string" && SHA256.test(body.raw_sha256))) {
    errors.push("raw_sha256: lowercase hexadecimal SHA-256, or null");
  }

  // The item must arrive QUARANTINED. An already-validated announcement would
  // bypass review, which is the one thing this path exists to prevent.
  const v = body.validation;
  let reason: QuarantineReason | undefined;
  if (!isObject(v) || !hasExactKeys(v, ["status", "reasons"])) {
    errors.push("validation: must carry exactly status and reasons");
  } else if (v.status !== "quarantined") {
    errors.push('validation.status: must be "quarantined"; an item reaches review because it is withheld');
  } else if (!Array.isArray(v.reasons) || v.reasons.length !== 1) {
    errors.push("validation.reasons: exactly one reason in this slice");
  } else {
    const first: unknown = (v.reasons as unknown[])[0];
    reason = QUARANTINE_REASONS.find((r) => r === first);
    if (reason === undefined) errors.push(`validation.reasons[0]: must be one of ${QUARANTINE_REASONS.join(", ")}`);
    else if (reason !== "REVIEW_REQUIRED") {
      // The other three reasons belong to FX values, whose release is [OPEN].
      errors.push('validation.reasons[0]: only REVIEW_REQUIRED is reviewable in this slice (AD-12 §6.2 keeps FX release OPEN)');
    }
  }

  // An extraction block is permitted and is itself subject to review (AD-4 §6:
  // REVIEW_REQUIRED covers every unreviewed announcement OR extracted item).
  // No extraction TOOL is approved — C-13 and ScrapeGraphAI stay unapproved and
  // nothing here runs one; this validates a block that arrived with the item.
  const x = body.extraction;
  if (x !== null) {
    if (!isObject(x) || !hasExactKeys(x, ["tool", "tool_version", "status", "confidence"])) {
      errors.push("extraction: null, or exactly tool, tool_version, status and confidence");
    } else {
      if (!text(x.tool, MAX_TEXT)) errors.push("extraction.tool: printable ASCII, 1 to 200 characters");
      if (!text(x.tool_version, MAX_TEXT)) errors.push("extraction.tool_version: printable ASCII, 1 to 200");
      if (x.status !== "complete" && x.status !== "partial") errors.push('extraction.status: "complete" or "partial"');
      if (typeof x.confidence !== "number" || !Number.isFinite(x.confidence) || x.confidence < 0 || x.confidence > 1) {
        errors.push("extraction.confidence: a number in [0, 1]");
      }
    }
  }

  // The submitter never asserts a review, and never supersedes. Both are
  // outcomes of a decision by an authenticated reviewer, written by the server.
  if (body.review !== null) errors.push("review: must be null on intake; a review is recorded by the reviewer, not the submitter");
  if (body.supersedes !== null) errors.push("supersedes: must be null on intake");

  let subject: string | undefined;
  if (!isObject(body.payload)) errors.push("payload: must be an object");
  else if (eventType !== undefined) subject = checkPayload(eventType, body.payload, errors);

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    item: {
      eventId: eventId!,
      eventType: eventType!,
      subject: subject!,
      sourceId: sourceId!,
      reason: reason!,
      payloadHash: payloadHash!,
      sourceTimestamp,
      envelope: body,
    },
  };
}

/** The decision body: a closed pair of fields, nothing else. */
export type DecisionResult = { ok: true; outcome: ReviewOutcome; reason: string } | { ok: false; errors: string[] };

export function validateDecision(body: unknown): DecisionResult {
  const errors: string[] = [];
  if (!isObject(body)) return { ok: false, errors: ["body: must be a JSON object"] };
  for (const key of Object.keys(body)) {
    if (key !== "outcome" && key !== "reason") errors.push(`body: unknown field "${key}"`);
  }
  const outcome = REVIEW_OUTCOMES.find((o) => o === body.outcome);
  if (outcome === undefined) errors.push(`outcome: must be one of ${REVIEW_OUTCOMES.join(", ")}`);
  // A cited reason is required for BOTH outcomes: AD-12 §6 requires a named
  // reviewer and a cited source for anything that moves, and a refusal is a
  // record of a decision, not an absence of one (AD11-D4).
  if (!text(body.reason, MAX_REASON_CHARS)) {
    errors.push(`reason: printable ASCII, 1 to ${MAX_REASON_CHARS} characters, and it is required for both outcomes`);
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, outcome: outcome!, reason: body.reason as string };
}

/**
 * AD11-D12 option (b): a NON-PAYLOAD digest of the evidence, so a review
 * record stays verifiable after its evidence is deleted by retention, without
 * copying the payload into P-5. Derived from already-digested material, so no
 * announcement text is hashed here and no canonicalizer is needed.
 */
export function evidenceDigest(eventId: string, payloadHash: string, reason: string): string {
  return createHash("sha256").update(`${eventId}|${payloadHash}|${reason}`, "utf8").digest("hex");
}
