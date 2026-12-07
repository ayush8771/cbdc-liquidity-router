import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { validateEnvelope, APPROVED_OBSERVED_SOURCES } from "../../src/observations/envelope.js";
import { normalizeEvent } from "../../src/observations/normalize.js";
import { createObservationStore } from "../../src/observations/store.js";
import { silentLogger } from "../helpers/server.js";
import {
  CAPTURED_BODY,
  CAPTURED_BODY_SHA256,
  CAPTURED_RATE,
  CAPTURED_SOURCE_TIMESTAMP,
  ECB_SOURCE_ID,
  makeObservedEvent,
} from "../helpers/ecbFixture.js";

// Phase 3.4-L S1: the trust boundary admits the ONE Gate 3-approved real
// source, and nothing else, with all four AD-4 §3.2 markers required to agree.
// Authorized by docs/PHASE3_34L_AUTHORIZATION.md §2 S1, acceptance criteria 1,
// 2, 6, 7 and 8.
//
// No network, no database, no provider request.

describe("Phase 3.4-L S1: the captured fixture is the captured response", () => {
  it("is byte-for-byte the response the provider returned", () => {
    // The G-9 evidence stored the hash, not the body. This proves the
    // reconstruction against it, so no test here rests on an assumption.
    assert.equal(CAPTURED_BODY.length, 133);
    assert.equal(createHash("sha256").update(CAPTURED_BODY).digest("hex"), CAPTURED_BODY_SHA256);
  });

  it("carries the published figure unmodified", () => {
    const event = makeObservedEvent();
    const payload = event.payload as { rate: string };
    // Unrounded, unscaled, uninverted, never crossed (L-C3, X-2).
    assert.equal(payload.rate, CAPTURED_RATE);
    assert.equal(payload.rate, "1.0801");
    assert.ok(CAPTURED_BODY.toString("utf8").includes(`,${CAPTURED_RATE}\r\n`));
  });
});

describe("Phase 3.4-L S1: the observed opt-in is off by default", () => {
  it("rejects the approved real source when the caller has not opted in", () => {
    // The D-24 state: every pre-3.4-L caller passes no options at all.
    assert.deepEqual(validateEnvelope(makeObservedEvent()), {
      ok: false,
      reason: "not_synthetic",
      eventId: "00000000-0000-5000-8000-00000ecb0001",
    });
  });

  it("rejects it on the in-memory display store, whatever the flag says", () => {
    // store.ts is NOT given the option, structurally: there is no argument a
    // caller could pass to make it admit a real value, so none can reach
    // /v1/latest or the stream (authorization §3 exclusion 4).
    const store = createObservationStore({ logger: silentLogger });
    const result = store.ingest(makeObservedEvent(), Date.now());
    assert.deepEqual(result, { kind: "rejected", reason: "not_synthetic" });
    assert.equal(store.current("EUR", "USD"), undefined);
    assert.equal(store.size(), 0);
  });

  it("still accepts the synthetic source with the opt-in on", async () => {
    const { makeEvent } = await import("../helpers/observations.js");
    assert.equal(validateEnvelope(makeEvent(), { allowObserved: true }).ok, true);
    assert.equal(validateEnvelope(makeEvent()).ok, true);
  });
});

describe("Phase 3.4-L S1: with the opt-in on, one source is admitted", () => {
  const on = { allowObserved: true } as const;

  it("accepts the Gate 3-approved ECB envelope", () => {
    const result = validateEnvelope(makeObservedEvent(), on);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.event.provenance_class, "real");
    assert.equal(result.event.source.source_id, ECB_SOURCE_ID);
    assert.equal(result.event.timestamps.source_timestamp, CAPTURED_SOURCE_TIMESTAMP);
    assert.equal(result.event.timestamps.source_timestamp_basis, "published");
  });

  it("normalizes it to the observed storage shape", () => {
    const result = normalizeEvent(makeObservedEvent(), on);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.event.provenanceClass, "real");
    assert.equal(result.event.provenance, "real");
    assert.equal(result.event.sourceId, ECB_SOURCE_ID);
    assert.equal(result.event.subject, "EUR/USD");
    assert.equal(result.event.sourceTimestamp.toISOString(), CAPTURED_SOURCE_TIMESTAMP);
    // The stored hash is the envelope's own verified payload_sha256.
    assert.equal(result.event.payloadHash, (makeObservedEvent() as { payload_sha256: string }).payload_sha256);
  });

  it("is the only approved real source", () => {
    assert.deepEqual([...APPROVED_OBSERVED_SOURCES], [ECB_SOURCE_ID]);
  });

  // Each case makes exactly ONE marker disagree. AD-4 §3.2 is checked in both
  // directions, so any single disagreement is a refusal, never a relabelling.
  const disagreements: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    ["another real source id", { sourceId: "boe.fx.reference" }],
    ["a synthetic source id on a real class", { sourceId: "synthetic.fx" }],
    ["the synthetic transport", { transport: "synthetic" }],
    ["a websocket transport", { transport: "websocket" }],
    ["a manual transport", { transport: "manual" }],
    ["a synthetic block present", { synthetic: { generator_version: "1", seed: 1, case_id: "c" } }],
    ["no Gate 3 decision reference", { gate3Ref: null }],
    ["no source url", { sourceUrl: null }],
    ["the observed basis instead of published", { basis: "observed" }],
    ["no source timestamp at all", { sourceTimestamp: null }],
  ];

  for (const [name, overrides] of disagreements) {
    it(`refuses ${name}`, () => {
      const result = validateEnvelope(makeObservedEvent(overrides), on);
      assert.equal(result.ok, false);
      if (result.ok) return;
      assert.equal(result.reason, "observed_source_not_approved");
    });
  }

  it("refuses an empty Gate 3 decision reference at the schema, which is stricter", () => {
    // The closed AD-4 schema requires a non-empty text field, so this never
    // reaches the provenance rule. Recorded rather than relaxed.
    const result = validateEnvelope(makeObservedEvent({ gate3Ref: "" }), on);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.reason, "schema");
  });

  it("refuses a real envelope that names derivation inputs (X-2)", () => {
    // A `real` class and a derivation are a contradiction: no crossing,
    // inversion or rescaling may be stored as a published figure.
    const event = makeObservedEvent();
    event.derived_from = ["00000000-0000-5000-8000-0000000000ff"];
    event.derivation = "inverted from USD/EUR";
    const result = validateEnvelope(event, on);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.reason, "observed_source_not_approved");
  });

  it("refuses the derived and assumed classes outright (X-2)", () => {
    for (const provenanceClass of ["derived", "assumed"] as const) {
      const result = validateEnvelope(makeObservedEvent({ provenanceClass }), on);
      assert.equal(result.ok, false);
      if (result.ok) return;
      assert.equal(result.reason, "observed_source_not_approved");
    }
  });

  it("refuses a pair that is not on the allowlist", () => {
    const result = validateEnvelope(makeObservedEvent({ base: "EUR", quote: "CHF" }), on);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.reason, "pair_not_allowed");
  });

  it("refuses a tampered figure", () => {
    // The hash is recomputed over the payload, so changing the rate after the
    // fact cannot pass: the figure and its hash travel together.
    const event = makeObservedEvent();
    (event.payload as { rate: string }).rate = "1.9999";
    const result = validateEnvelope(event, on);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.reason, "hash_mismatch");
  });
});

describe("Phase 3.4-L: quarantine rules are preserved (criterion 6)", () => {
  it("withholds a quarantined real envelope instead of storing it", () => {
    // AD-12 §6.2 leaves the `fx_rate` release [OPEN], so a non-validated real
    // observation is refused here and no release path exists anywhere.
    const result = normalizeEvent(
      makeObservedEvent({ status: "quarantined", reasons: ["VALUE_OUT_OF_RANGE"] }),
      { allowObserved: true },
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.reason, "not_validated");
    assert.deepEqual([...(result.quarantineReasons ?? [])], ["VALUE_OUT_OF_RANGE"]);
  });

  it("the envelope itself still validates, so the refusal is a withholding", () => {
    // The distinction matters: the envelope is well formed, it is the VALUE
    // that is withheld, which is what AD-4 §6 requires.
    assert.equal(validateEnvelope(makeObservedEvent({ status: "quarantined" }), { allowObserved: true }).ok, true);
  });
});
