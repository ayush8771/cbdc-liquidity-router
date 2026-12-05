/*
 * Phase 3.3-L S4 (owner decision 3 of 5 December 2026): the W-1 fix.
 *
 * W-1 was that `ObservationPanel`'s copy hard-coded `SIMULATED`, so a **real**
 * ECB rate would have been labelled simulated -- the inverse of AD-4 §8.1 and a
 * false provenance statement. These are the cases that must hold for an ECB
 * value to be displayable at all (D-1 to D-5).
 */
import { describe, expect, it } from "vitest";
// Phase 3.5-L: the presentation map moved to types.ts so the displayed-context
// claim can use the same labels the panel renders, with no import cycle.
import { PRESENTATION, presentationFor } from "../../src/features/observations/types";
import { decodeMessage } from "../../src/features/observations/validate";
import type { ObservationValue } from "../../src/features/observations/types";
import { ECB_PROFILE, makeEvent, makeRealEcbEvent } from "./fixtures";

const ctx = { lastSeq: 0, acceptMinor: false } as never;

/**
 * A §3.4 snapshot: **exactly four values, in the fixed pair order**. That is the
 * protocol, and it is also what D-5 means in practice -- EUR/USD is one of the
 * four pairs, so a real ECB value **replaces** the synthetic EUR/USD rather
 * than sitting beside it, and the other three rows stay synthetic. The panel
 * therefore shows mixed provenance, each row labelled for what it is.
 */
function snapshot(eurUsd: unknown, profile: unknown = ECB_PROFILE): string {
  const synthetic = (base: string, quote: string): unknown =>
    value(makeEvent(base, quote, "1.2345"), 1000, "fresh", base, quote);
  return JSON.stringify({
    protocol_version: "1.0",
    type: "snapshot",
    stream_seq: 1,
    server_time: "2026-12-03T15:03:00.000Z",
    source: { source_id: "ecb.fx.reference", status: "ok" },
    profile,
    values: [synthetic("AED", "MXN"), eurUsd, synthetic("GBP", "PHP"), synthetic("USD", "INR")],
  });
}

function value(event: unknown, ageMs: number, freshness: string, base = "EUR", quote = "USD"): unknown {
  return { base_currency: base, quote_currency: quote, event, age_ms: ageMs, freshness };
}

/** The EUR/USD row of a decoded snapshot: the second of the four. */
const EUR_USD = 1;

function asValue(over: Partial<ObservationValue> = {}): ObservationValue {
  return {
    base: "EUR", quote: "USD", rate: "1.0734", sourceId: "ecb.fx.reference",
    provenanceClass: "real", transport: "scheduled", ageAtReceiptMs: 1000,
    receivedAtMs: 10, unavailable: false, ...over,
  };
}

describe("W-1: labelling is driven by the envelope, never by a constant", () => {
  it("a real ECB value decodes with provenance 'real' and the scheduled transport", () => {
    const decoded = decodeMessage("snapshot", snapshot(value(makeRealEcbEvent(), 1000, "fresh")), ctx);
    expect(decoded.kind === "fault" ? decoded.reason : decoded.kind).toBe("snapshot");
    if (decoded.kind !== "snapshot") return;
    const first = decoded.values[EUR_USD];
    expect(first!.rate).toBe("1.0734");
    expect(first!.provenanceClass).toBe("real");
    expect(first!.transport).toBe("scheduled");
    expect(first!.sourceId).toBe("ecb.fx.reference");
  });

  it("a real value is labelled REAL and never SIMULATED", () => {
    const presentation = presentationFor(asValue());
    expect(presentation).not.toBeNull();
    expect(presentation!.label).toBe("REAL");
    expect(presentation!.label).not.toBe("SIMULATED");
  });

  it("a synthetic value is still labelled SIMULATED", () => {
    expect(presentationFor(asValue({ provenanceClass: "synthetic", sourceId: "synthetic.fx", transport: "synthetic" }))!.label)
      .toBe("SIMULATED");
  });

  it("L-C1 and L-C2: a real value carries attribution, the information-only statement and the disclaimer by reference", () => {
    const presentation = PRESENTATION.real;
    expect(presentation.attribution).toBe("Source: ECB statistics");
    expect(presentation.informationOnly).toBe("Reference rate — information only, not a transactable price");
    expect(presentation.disclaimerHref).toMatch(/^https:\/\/www\.ecb\.europa\.eu\//);
  });

  it("D-4: no provenance may ever be labelled Live", () => {
    for (const presentation of Object.values(PRESENTATION)) {
      expect(presentation.neverLive).toBe(true);
      expect(`${presentation.label} ${presentation.title} ${presentation.description}`.toLowerCase())
        .not.toMatch(/\blive\b/);
    }
    expect(ECB_PROFILE.live_max_age_ms).toBeNull();
  });

  it("D-5: the real EUR/USD row and the three synthetic rows are each labelled for what they are", () => {
    const decoded = decodeMessage("snapshot", snapshot(value(makeRealEcbEvent(), 1000, "fresh")), ctx);
    if (decoded.kind !== "snapshot") throw new Error("expected a snapshot");
    expect(decoded.values.map((v) => v.provenanceClass)).toEqual([
      "synthetic", "real", "synthetic", "synthetic",
    ]);
    expect(decoded.values.map((v) => v.transport)).toEqual([
      "synthetic", "scheduled", "synthetic", "synthetic",
    ]);
    const labels = decoded.values.map((v) => presentationFor(v as unknown as ObservationValue)!.label);
    expect(labels).toEqual(["SIMULATED", "REAL", "SIMULATED", "SIMULATED"]);
  });

  it("a value whose provenance the panel does not know is shown as unavailable, not guessed", () => {
    expect(presentationFor(asValue({ provenanceClass: null }))).toBeNull();
  });

  it("the four AD-4 §3.2 markers must agree: a real value with the synthetic transport is withheld", () => {
    const mismatched = makeRealEcbEvent("1.0734", {
      source: { source_id: "ecb.fx.reference", transport: "synthetic", source_url: null, gate3_decision_ref: null },
    });
    const decoded = decodeMessage("snapshot", snapshot(value(mismatched, 1000, "fresh")), ctx);
    if (decoded.kind !== "snapshot") throw new Error("expected a snapshot");
    expect(decoded.values[EUR_USD]!.withheld).toBe(true);
    expect(decoded.values[EUR_USD]!.rate).toBeNull();
    expect(decoded.values[EUR_USD]!.provenanceClass).toBeNull();
  });

  it("a real value from a source Gate 3 did not approve is withheld", () => {
    const other = makeRealEcbEvent("1.0734", {
      source: { source_id: "some.other.provider", transport: "scheduled", source_url: null, gate3_decision_ref: null },
    });
    const decoded = decodeMessage("snapshot", snapshot(value(other, 1000, "fresh")), ctx);
    if (decoded.kind !== "snapshot") throw new Error("expected a snapshot");
    expect(decoded.values[EUR_USD]!.withheld).toBe(true);
  });

  it("a derived or assumed value is withheld outright (X-2)", () => {
    for (const provenance of ["derived", "assumed"]) {
      const event = makeRealEcbEvent("1.0734", { provenance_class: provenance });
      const decoded = decodeMessage("snapshot", snapshot(value(event, 1000, "fresh")), ctx);
      if (decoded.kind !== "snapshot") throw new Error("expected a snapshot");
      expect(decoded.values[EUR_USD]!.withheld).toBe(true);
    }
  });

  it("a synthetic value without the synthetic. prefix is withheld, in both directions", () => {
    const event = makeEvent("EUR", "USD", "1.2345", {
      source: { source_id: "ecb.fx.reference", transport: "synthetic", source_url: null, gate3_decision_ref: null },
    });
    const decoded = decodeMessage("snapshot", snapshot(value(event, 1000, "fresh"), {
      expected_interval_ms: 2000, live_max_age_ms: null, stale_after_ms: 6000,
      unavailable_after_ms: 30000, clock_tolerance_ms: 1000,
    }), ctx);
    if (decoded.kind !== "snapshot") throw new Error("expected a snapshot");
    expect(decoded.values[EUR_USD]!.withheld).toBe(true);
  });

  it("the ECB thresholds are the approved ones, so a published rate is not stale within the day", () => {
    // With the synthetic profile a reference rate would be `unavailable` 30
    // seconds after publication, which is false. This is why the profile is
    // per source (D-G3-11).
    const decoded = decodeMessage("snapshot", snapshot(value(makeRealEcbEvent(), 3_600_000, "fresh")), ctx);
    expect(decoded.kind).toBe("snapshot");
    if (decoded.kind !== "snapshot") return;
    expect(decoded.values[EUR_USD]!.rate).toBe("1.0734");
    expect(decoded.values[EUR_USD]!.unavailable).toBe(false);
  });

  it("a published rate past 1.5 days is stale, and past 7 days is withdrawn", () => {
    const stale = decodeMessage("snapshot", snapshot(value(makeRealEcbEvent(), 150_000_000, "stale")), ctx);
    if (stale.kind !== "snapshot") throw new Error("expected a snapshot");
    expect(stale.values[EUR_USD]!.rate).toBe("1.0734");
    const withdrawn = decodeMessage("snapshot", snapshot(value(makeRealEcbEvent(), 700_000_000, "unavailable")), ctx);
    if (withdrawn.kind !== "snapshot") throw new Error("expected a snapshot");
    expect(withdrawn.values[EUR_USD]!.unavailable).toBe(true);
    expect(withdrawn.values[EUR_USD]!.rate).toBeNull();
  });
});
