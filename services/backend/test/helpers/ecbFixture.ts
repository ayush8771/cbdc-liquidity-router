import { payloadSha256 } from "../../src/observations/canonical.js";

// Phase 3.4-L: the captured ECB observation, as an AD-4 envelope.
//
// **No provider request is made by anything here** (authorization §2 S4). The
// figure, the publication date and the timestamp are the ones recorded in
// `infra/ecb_fetch/evidence/ecb_single_fetch_20261205T105430Z.json` from the
// single authorized G-9 fetch of 5 December 2026:
//
//   EUR/USD 1.0801, published 2026-12-04, source_timestamp 2026-12-04T15:00:00Z
//   (16:00 CET on the published date), basis `published`, body sha256
//   19ee5c1a…3021.
//
// The response body itself was not stored, only its hash; the 133 CRLF bytes
// below are a reconstruction **verified against that hash**, so they are
// byte-for-byte what the provider returned. `CAPTURED_BODY_SHA256` is asserted
// against them in the tests, so a drift in either fails rather than passes.

export const CAPTURED_RATE = "1.0801";
export const CAPTURED_PUBLICATION = "2026-12-04";
export const CAPTURED_SOURCE_TIMESTAMP = "2026-12-04T15:00:00.000Z";
export const CAPTURED_BODY_SHA256 =
  "19ee5c1a9c344a54646cd448b60f3d3f7b481f78de244d5ce6f381e594733021";
export const CAPTURED_BODY = Buffer.from(
  "KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE\r\n" +
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-04,1.0801\r\n",
  "utf8",
);

export const ECB_SOURCE_ID = "ecb.fx.reference";
export const GATE3_DECISION_REF = "PHASE3_GATE3_APPROVAL.md#ecb.fx.reference";

export interface ObservedEventOptions {
  eventId?: string;
  rate?: string;
  sourceId?: string;
  transport?: string;
  provenanceClass?: "real" | "derived" | "synthetic" | "assumed";
  sourceTimestamp?: string | null;
  basis?: string;
  gate3Ref?: string | null;
  sourceUrl?: string | null;
  /** Present on a synthetic envelope, and forbidden on an observed one. */
  synthetic?: Record<string, unknown> | null;
  status?: "validated" | "quarantined";
  reasons?: string[];
  base?: string;
  quote?: string;
}

/**
 * The captured observation as a real `ecb.fx.reference` envelope, with a
 * correct `payload_sha256`. Each option exists so a test can make exactly one
 * of AD-4 §3.2's markers disagree and assert the refusal.
 */
export function makeObservedEvent(options: ObservedEventOptions = {}): Record<string, unknown> {
  const base = options.base ?? "EUR";
  const quote = options.quote ?? "USD";
  const payload = {
    base_currency: base,
    quote_currency: quote,
    rate: options.rate ?? CAPTURED_RATE,
    rate_type: "mid",
  };
  const sourceTimestamp =
    options.sourceTimestamp === undefined ? CAPTURED_SOURCE_TIMESTAMP : options.sourceTimestamp;
  const status = options.status ?? "validated";
  return {
    schema_version: "1.0",
    event_id: options.eventId ?? "00000000-0000-5000-8000-00000ecb0001",
    event_type: "fx_rate",
    usage: "display_only",
    source: {
      source_id: options.sourceId ?? ECB_SOURCE_ID,
      transport: options.transport ?? "scheduled",
      source_url:
        options.sourceUrl === undefined
          ? "https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A"
          : options.sourceUrl,
      gate3_decision_ref: options.gate3Ref === undefined ? GATE3_DECISION_REF : options.gate3Ref,
    },
    provenance_class: options.provenanceClass ?? "real",
    derived_from: [],
    derivation: null,
    timestamps: {
      source_timestamp: sourceTimestamp,
      source_timestamp_basis:
        options.basis ?? (sourceTimestamp === null ? "none" : "published"),
      retrieved_at: "2026-12-05T10:54:30.000Z",
      emitted_at: "2026-12-05T10:54:30.000Z",
    },
    source_sequence: null,
    payload,
    payload_sha256: payloadSha256("fx_rate", payload),
    raw_sha256: CAPTURED_BODY_SHA256,
    validation: { status, reasons: status === "quarantined" ? options.reasons ?? ["VALUE_OUT_OF_RANGE"] : [] },
    extraction: null,
    review: null,
    supersedes: null,
    synthetic: options.synthetic === undefined ? null : options.synthetic,
  };
}
