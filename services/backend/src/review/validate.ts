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
//   * anything not synthetic on all four AD-4 §3.2 markers, UNLESS the caller
//     passes Phase 3.6-L-partial S3's one approved real source, which is
//     OFF BY DEFAULT and fails closed (see REAL_SOURCE below). Before S3 the
//     table had no privilege-level provenance separation (3.4-S exit L-5); S2
//     implemented AD11-D5 for "QuarantinedEvent", so a real row is now
//     readable only by `cbdc_review_reader_observed`;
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

/**
 * B1-A: the only subdivisions this path admits. A closed list, not a pattern
 * over `GB-???`: Gate 3 approves one source whose document carries exactly
 * these three divisions, and a fourth would be a provider change to review.
 */
export const SUBDIVISIONS = ["GB-EAW", "GB-SCT", "GB-NIR"] as const;
const SUBDIVISION = /^GB-(EAW|SCT|NIR)$/;
/** B1-B (ii): no C0 or C1 control character, and no non-character. */
const CONTROL_OR_NONCHARACTER = /[\u0000-\u001f\u007f-\u009f￾￿]/;
const SURROGATE_PAIR = /[\ud800-\udbff][\udc00-\udfff]/g;
const ANY_SURROGATE = /[\ud800-\udfff]/;

/** B1-B (ii): text in the canonicalizable Unicode subset. Length in code points. */
function unicodeText(value: unknown, max: number): value is string {
  if (typeof value !== "string") return false;
  const points = [...value];
  if (points.length < 1 || points.length > max) return false;
  if (CONTROL_OR_NONCHARACTER.test(value)) return false;
  // An unpaired surrogate has no UTF-8 encoding and cannot be canonicalized.
  return !ANY_SURROGATE.test(value.replace(SURROGATE_PAIR, ""));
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
  // B1-A, owner approval of 7 December 2026: `subdivision` is OPTIONAL, so
  // every payload written before it stays valid byte for byte and its subject is
  // unchanged. It exists because ISO 3166-1 alpha-3 -- which `country` requires
  // -- has NO code for England and Wales, Scotland or Northern Ireland: those
  // are ISO 3166-2, and without this field the division a holiday belongs to is
  // invisible to the reviewer.
  const withSubdivision = hasExactKeys(p, ["country", "date", "name", "subdivision"]);
  if (!withSubdivision && !hasExactKeys(p, ["country", "date", "name"])) {
    errors.push("payload: a bank_holiday carries country, date and name, with an optional subdivision");
    return undefined;
  }
  if (typeof p.country !== "string" || !COUNTRY.test(p.country)) {
    errors.push("payload.country: ISO 3166-1 alpha-3, upper case");
  }
  // A local calendar date, with no time zone conversion (AD-4 §4).
  if (!isLocalDate(p.date)) errors.push("payload.date: a real local calendar date, YYYY-MM-DD");
  // B1-B option (ii), owner approval of 7 December 2026: a bank holiday's NAME
  // may carry non-ASCII text, because the provider's own titles do -- 54 of the
  // 253 GOV.UK titles contain U+2019 -- and rewriting provider text to fit a
  // validator is not an option this path takes. The subset is deliberately
  // narrow: no control character, no unpaired surrogate, no non-character, which
  // is exactly what the RFC 8785 canonicalizer producing the hash can serialise.
  // `announcement` text is UNCHANGED and stays printable ASCII.
  if (!unicodeText(p.name, MAX_TEXT)) {
    errors.push("payload.name: 1 to 200 characters, no control character or unpaired surrogate");
  }
  if (withSubdivision && !SUBDIVISION.test(String(p.subdivision))) {
    errors.push(`payload.subdivision: one of ${SUBDIVISIONS.join(", ")}`);
  }
  if (typeof p.country !== "string") return undefined;
  // The subject identifies the queue entry and is never a displayed value. With
  // no subdivision it is byte for byte what it always was.
  return withSubdivision && SUBDIVISION.test(String(p.subdivision))
    ? `bank_holiday.${p.country}.${String(p.subdivision)}`
    : `bank_holiday.${p.country}`;
}

/**
 * Phase 3.6-L-partial S3: the ONE real source this path may admit, and every
 * value it must present. Owner approvals Y-7 and the Gate 3 decision of
 * 6 December 2026 (`docs/PHASE3_GATE3_GOVUK_DECISION_PACK.md` v1.2, D-2).
 *
 * Every field is an exact literal, so a real envelope is admitted only if it
 * matches **all** of them. There is no pattern, no prefix and no list: a
 * second real source needs its own Gate 3 decision and its own entry here.
 *
 * `event_type` is `bank_holiday` ALONE. Gate 3 approves no other type for this
 * source, and `fx_rate` stays refused for every source, because AD-12 §6.2
 * leaves the release of a quarantined FX value `[OPEN]`.
 */
export const REAL_SOURCE = {
  sourceId: "govuk.bank_holidays",
  transport: "scheduled",
  sourceUrl: "https://www.gov.uk/bank-holidays.json",
  gate3Ref: "docs/PHASE3_GATE3_GOVUK_DECISION_PACK.md",
  eventType: "bank_holiday",
} as const;

/**
 * Options for `validateIntake`. **The default is synthetic-only**, byte for
 * byte the behaviour before S3: a caller that passes nothing — or that passes
 * `allowRealSource: false` — admits no real envelope at all. That is the
 * fail-closed direction, and it is why the flag is read once at start-up and
 * passed in rather than consulted here.
 */
export interface IntakeOptions {
  readonly allowRealSource?: boolean;
}

export function validateIntake(body: unknown, options: IntakeOptions = {}): IntakeResult {
  // Fail closed: anything but an explicit `true` is synthetic-only.
  const allowReal = options.allowRealSource === true;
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

  // The provenance branch. `real` is taken ONLY when S3 is enabled AND the
  // envelope itself says `real`; every other value, and every real envelope
  // with the flag off, goes down the synthetic branch and is refused there.
  // So the default path is unchanged and a real envelope cannot slip through
  // by omitting a field.
  const wantsReal = body.provenance_class === "real";
  const asReal = allowReal && wantsReal;
  const s = body.source;
  let sourceId: string | undefined;
  let provenanceClass: "synthetic" | "real" = "synthetic";

  if (!isObject(s) || !hasExactKeys(s, ["source_id", "transport", "source_url", "gate3_decision_ref"])) {
    errors.push("source: must carry exactly source_id, transport, source_url and gate3_decision_ref");
  } else if (asReal) {
    // S3: every marker must equal the ONE approved source's literal. A
    // mismatch on any of them is a refusal, never a coerced default.
    provenanceClass = "real";
    if (s.source_id !== REAL_SOURCE.sourceId) {
      errors.push(`source.source_id: the only approved real source is "${REAL_SOURCE.sourceId}"`);
    } else sourceId = s.source_id;
    if (s.transport !== REAL_SOURCE.transport) {
      errors.push(`source.transport: must be "${REAL_SOURCE.transport}" for the approved real source`);
    }
    if (s.source_url !== REAL_SOURCE.sourceUrl) {
      errors.push(`source.source_url: must be exactly "${REAL_SOURCE.sourceUrl}"`);
    }
    // A STRING naming the decision, which is what the normative envelope
    // contract requires on a `real` envelope
    // (contracts/events/event-envelope.v1.schema.json) and what the
    // observation envelope contract the ECB real path already uses requires
    // (src/observations/envelope.ts). The decision's ACTIVE status is the
    // registry's own and is asserted by the producer before an envelope exists;
    // it was never a fact this boundary could verify from the wire.
    if (s.gate3_decision_ref !== REAL_SOURCE.gate3Ref) {
      errors.push("source.gate3_decision_ref: must name the active Gate 3 decision for this source");
    }
    // Gate 3 approves one event type for this source, and only this type.
    if (body.event_type !== REAL_SOURCE.eventType) {
      errors.push(`event_type: the approved real source may emit "${REAL_SOURCE.eventType}" only`);
    }
  } else {
    if (typeof s.source_id !== "string" || !SYNTHETIC_SOURCE_ID.test(s.source_id) || s.source_id.length > 100) {
      errors.push('source.source_id: must be synthetic, beginning "synthetic."');
    } else sourceId = s.source_id;
    if (s.transport !== "synthetic") errors.push('source.transport: must be "synthetic"');
    if (s.source_url !== null) errors.push("source.source_url: must be null on a synthetic event");
    if (s.gate3_decision_ref !== null) {
      // Phase 3.6-L-partial S3 corrects this message. Gate 3 is APPROVED for
      // two sources; what makes a Gate 3 reference wrong HERE is that this
      // envelope is being validated as synthetic, and a synthetic event has no
      // provider decision behind it (AD-4 §3.2).
      errors.push("source.gate3_decision_ref: must be null on a synthetic event");
    }
  }

  if (asReal) {
    // AD-4 §3.2: the synthetic block belongs to synthetic events alone.
    if (body.synthetic !== null) errors.push("synthetic: must be null on a real event");
  } else {
    if (body.provenance_class !== "synthetic") {
      errors.push(allowReal
        ? 'provenance_class: must be "synthetic" or "real"'
        : 'provenance_class: must be "synthetic"');
    }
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
      // Phase 3.6-L-partial S6, under the owner's approval of F-2A-1 option (i):
      // `retrieved` — the instant of OUR own fetch — is admitted ONLY on the real
      // branch, which has already required every REAL_SOURCE literal, so it is
      // admitted for `govuk.bank_holidays` and for nothing else. The provider
      // publishes no instant (no `Last-Modified`; `Date` and `Age` are CDN
      // artefacts), so `published` there would be invented. A synthetic envelope,
      // and any other source, still may use `observed` or `published` only.
      const bases = asReal ? ["observed", "published", "retrieved"] : ["observed", "published"];
      if (typeof t.source_timestamp_basis !== "string" || !bases.includes(t.source_timestamp_basis)) {
        errors.push(`timestamps.source_timestamp_basis: ${bases.map((b) => `"${b}"`).join(" or ")}`);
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
      // S3: carried from the branch above, never from the submitter's word
      // alone -- `real` is reachable only when every REAL_SOURCE literal
      // matched AND the caller enabled it.
      provenanceClass,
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
