// AD-7 §8's CLOSED schema. Unknown fields are a 422, never ignored, which is
// what keeps the allowlist meaningful: a token, cookie, session id, form value,
// amount, URL, rate or any other payload field cannot be stored even by
// accident, because no field outside this file's two tables is accepted.

import { MAX_ITEMS, type ClaimItem, type RequestKind } from "./port.js";

const CLAIM_FIELDS = ["request_kind", "record_id", "captured_at", "items"] as const;
const ITEM_FIELDS = ["event_id", "subject", "label", "freshness", "age_ms"] as const;
const KINDS: readonly RequestKind[] = ["transaction", "comparison"];
const FRESHNESS = ["fresh", "stale", "unavailable"] as const;

// Lowercase canonical UUID, as Postgres returns and as the v0.4 201 carries.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Labels and subjects are short display strings, never user prose. */
const MAX_TEXT = 120;

export interface ValidClaim {
  readonly requestKind: RequestKind;
  readonly recordId: string;
  readonly capturedAt: Date;
  readonly items: readonly ClaimItem[];
}

export type ValidationResult = { ok: true; claim: ValidClaim } | { ok: false; errors: string[] };

function unknownFields(value: Record<string, unknown>, allowed: readonly string[], at: string): string[] {
  return Object.keys(value)
    .filter((key) => !allowed.includes(key))
    .map((key) => `${at}: unknown field "${key}"`);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateItem(raw: unknown, index: number, errors: string[]): ClaimItem | undefined {
  const at = `items[${index}]`;
  if (!isObject(raw)) {
    errors.push(`${at}: must be an object`);
    return undefined;
  }
  errors.push(...unknownFields(raw, ITEM_FIELDS, at));

  // null is meaningful here (a displayed value with no observation behind it),
  // so it is accepted while undefined is not.
  let eventId: string | null = null;
  if (raw.event_id === undefined) errors.push(`${at}.event_id: required (use null when there is none)`);
  else if (raw.event_id === null) eventId = null;
  else if (typeof raw.event_id === "string" && UUID.test(raw.event_id)) eventId = raw.event_id;
  else errors.push(`${at}.event_id: must be a UUID or null`);

  const text = (field: "subject" | "label"): string | undefined => {
    const value = raw[field];
    if (typeof value !== "string" || value.length === 0) {
      errors.push(`${at}.${field}: must be a non-empty string`);
      return undefined;
    }
    if (value.length > MAX_TEXT) {
      errors.push(`${at}.${field}: must be at most ${MAX_TEXT} characters`);
      return undefined;
    }
    return value;
  };
  const subject = text("subject");
  const label = text("label");

  const freshness = FRESHNESS.find((state) => state === raw.freshness);
  if (freshness === undefined) errors.push(`${at}.freshness: must be one of ${FRESHNESS.join(", ")}`);

  const age = raw.age_ms;
  if (typeof age !== "number" || !Number.isSafeInteger(age) || age < 0) {
    errors.push(`${at}.age_ms: must be an integer of at least 0`);
  }

  if (subject === undefined || label === undefined || freshness === undefined || typeof age !== "number") {
    return undefined;
  }
  return { event_id: eventId, subject, label, freshness, age_ms: age };
}

export function validateClaim(body: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObject(body)) return { ok: false, errors: ["body: must be a JSON object"] };
  errors.push(...unknownFields(body, CLAIM_FIELDS, "body"));

  const requestKind = KINDS.find((kind) => kind === body.request_kind);
  if (requestKind === undefined) errors.push(`request_kind: must be one of ${KINDS.join(", ")}`);

  const recordId = typeof body.record_id === "string" && UUID.test(body.record_id) ? body.record_id : undefined;
  if (recordId === undefined) errors.push("record_id: must be the persisted record id, as a UUID");

  // Informational only (AD-7 §8): it is validated as a timestamp so the column
  // is well-formed, but it is never used for ordering, freshness or the
  // 5-minute window, which is decided from the record's own createdAt.
  let capturedAt: Date | undefined;
  if (typeof body.captured_at !== "string") {
    errors.push("captured_at: must be an ISO 8601 timestamp string");
  } else {
    const parsed = new Date(body.captured_at);
    if (Number.isNaN(parsed.getTime())) errors.push("captured_at: must be an ISO 8601 timestamp string");
    else capturedAt = parsed;
  }

  let items: ClaimItem[] | undefined;
  if (!Array.isArray(body.items)) {
    errors.push("items: must be an array");
  } else if (body.items.length > MAX_ITEMS) {
    errors.push(`items: must contain at most ${MAX_ITEMS} entries`);
  } else {
    const validated = body.items.map((raw, index) => validateItem(raw, index, errors));
    if (validated.every((item): item is ClaimItem => item !== undefined)) items = validated;
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, claim: { requestKind: requestKind!, recordId: recordId!, capturedAt: capturedAt!, items: items! } };
}
