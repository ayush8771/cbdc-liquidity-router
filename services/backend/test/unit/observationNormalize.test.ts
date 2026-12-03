import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { payloadSha256 } from "../../src/observations/canonical.js";
import { normalizeEvent } from "../../src/observations/normalize.js";
import { makeEvent, uuid } from "../helpers/observations.js";

// Phase 3.4-S2 acceptance criteria B1 and B2
// (docs/PHASE3_34S2_AUTHORIZATION.md §3). No database and no clock.

describe("B1: normalization yields the storage shape and repairs nothing", () => {
  it("maps a valid envelope to subject, source, the envelope's own hash and its source_timestamp", () => {
    const raw = makeEvent({ base: "GBP", quote: "PHP", rate: "70.5", sourceTimestamp: "2026-11-24T10:00:00.000Z" });
    const result = normalizeEvent(raw);
    assert.ok(result.ok);
    const event = result.event;
    assert.equal(event.eventId, raw.event_id);
    assert.equal(event.subject, "GBP/PHP");
    assert.equal(event.sourceId, "synthetic.fx");
    assert.equal(event.payloadHash, raw.payload_sha256, "the storage hash is the envelope's own");
    assert.equal(event.payloadHash, payloadSha256("fx_rate", raw.payload));
    assert.equal(event.sourceTimestamp?.toISOString(), "2026-11-24T10:00:00.000Z");
    assert.equal(event.sourceMs, Date.parse("2026-11-24T10:00:00.000Z"));
    assert.equal(event.provenance, "synthetic");
    assert.equal(event.supersedes, null);
    assert.deepEqual(event.envelope, raw, "the envelope is stored as it arrived, unrepaired");
  });

  it("carries supersedes through without inferring it", () => {
    const corrected = uuid();
    const result = normalizeEvent(makeEvent({ supersedes: corrected }));
    assert.ok(result.ok);
    assert.equal(result.event.supersedes, corrected);
  });

  it("refuses exactly what the validator refuses, with its reason", () => {
    const cases: Array<[string, unknown, string]> = [
      ["not an envelope", { junk: true }, "schema"],
      ["bad hash", { ...makeEvent(), payload_sha256: "0".repeat(64) }, "hash_mismatch"],
      ["pair outside the allowlist", makeEvent({ base: "USD", quote: "JPY" }), "pair_not_allowed"],
      ["quarantined", makeEvent({ status: "quarantined" }), "not_validated"],
      ["null source_timestamp", makeEvent({ sourceTimestamp: null }), "null_source_timestamp"],
    ];
    for (const [name, raw, reason] of cases) {
      const result = normalizeEvent(raw);
      assert.equal(result.ok, false, name);
      if (!result.ok) assert.equal(result.reason, reason, name);
    }
  });

  it("reports the quarantine reasons without storing the event", () => {
    const result = normalizeEvent(makeEvent({ status: "quarantined", reasons: ["VALUE_JUMP"] }));
    assert.equal(result.ok, false);
    if (!result.ok) assert.deepEqual(result.quarantineReasons, ["VALUE_JUMP"]);
  });
});

describe("B2: normalization is pure — no clock reaches any timestamp", () => {
  it("gives the same result whatever Date.now returns", () => {
    const raw = makeEvent();
    const real = Date.now;
    try {
      Date.now = () => 0;
      const atZero = normalizeEvent(raw);
      Date.now = () => 4_000_000_000_000;
      const atFuture = normalizeEvent(raw);
      assert.ok(atZero.ok && atFuture.ok);
      assert.deepEqual(atZero.event, atFuture.event);
      assert.equal(
        atZero.event.sourceTimestamp?.toISOString(),
        (raw.timestamps as { source_timestamp: string }).source_timestamp,
        "the stored timestamp comes from the envelope, never from the clock",
      );
    } finally {
      Date.now = real;
    }
  });
});
