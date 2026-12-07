/*
 * Phase 3.5-L: a value's own freshness profile.
 *
 * The server judges each value against its own source's thresholds and sends
 * the profile beside the value when it is not the stream's. The client must use
 * it — for the snapshot recomputation and for the ageing it does afterwards —
 * or an ECB reference rate would be called stale six seconds after a page load
 * while the server called it fresh, which is a protocol fault on every message.
 */
import { describe, expect, it } from "vitest";
import { decodeMessage } from "../../src/features/observations/validate";
import { msUntilNextChange, valueFreshness } from "../../src/features/observations/freshness";
import type { ObservationValue, Profile } from "../../src/features/observations/types";
import { ECB_PROFILE, PROFILE, freshValues, makeRealEcbEvent, makeValue, snapshot } from "./fixtures";

const json = (v: unknown) => JSON.stringify(v);
const ctx0 = { lastSeq: 0, profile: null };

const DAY = 86_400_000;

/** The four values, with EUR/USD a real ECB value carrying its own profile. */
function valuesWithEcb(ageMs = DAY, over: Record<string, unknown> = {}) {
  const values = freshValues(1000);
  values[1] = {
    base_currency: "EUR",
    quote_currency: "USD",
    event: makeRealEcbEvent(),
    age_ms: ageMs,
    freshness: "fresh",
    profile: ECB_PROFILE,
    ...over,
  };
  return values;
}

const clientProfile: Profile = {
  expectedIntervalMs: PROFILE.expected_interval_ms,
  liveMaxAgeMs: null,
  staleAfterMs: PROFILE.stale_after_ms,
  unavailableAfterMs: PROFILE.unavailable_after_ms,
  clockToleranceMs: PROFILE.clock_tolerance_ms,
};
const ecbClientProfile: Profile = {
  expectedIntervalMs: ECB_PROFILE.expected_interval_ms,
  liveMaxAgeMs: null,
  staleAfterMs: ECB_PROFILE.stale_after_ms,
  unavailableAfterMs: ECB_PROFILE.unavailable_after_ms,
  clockToleranceMs: ECB_PROFILE.clock_tolerance_ms,
};

describe("a value's own profile (3.5-L)", () => {
  it("is used for the recomputation, so a day-old published rate is fresh", () => {
    const decoded = decodeMessage("snapshot", json(snapshot(1, valuesWithEcb())), ctx0);
    expect(decoded.kind).toBe("snapshot");
    if (decoded.kind !== "snapshot") return;
    const eur = decoded.values[1]!;
    expect(eur.provenanceClass).toBe("real");
    expect(eur.rate).toBe("1.0734");
    expect(eur.unavailable).toBe(false);
    expect(eur.profile).toEqual(ecbClientProfile);
    // The connection's profile is still the synthetic one.
    expect(decoded.profile).toEqual(clientProfile);
    expect(decoded.values[0]!.profile).toBeNull();
  });

  it("without it, the same value would be a fault — which is why it is sent", () => {
    const values = valuesWithEcb(DAY);
    delete (values[1] as Record<string, unknown>).profile;
    expect(decodeMessage("snapshot", json(snapshot(1, values)), ctx0)).toMatchObject({ kind: "fault" });
  });

  it("a malformed per-value profile is a fault, never a fallback", () => {
    for (const bad of [
      { ...ECB_PROFILE, stale_after_ms: 0 },
      { ...ECB_PROFILE, unavailable_after_ms: null },
      { ...ECB_PROFILE, stale_after_ms: ECB_PROFILE.unavailable_after_ms + 1 },
      "not an object",
    ]) {
      const decoded = decodeMessage("snapshot", json(snapshot(1, valuesWithEcb(DAY, { profile: bad }))), ctx0);
      expect(decoded.kind, JSON.stringify(bad)).toBe("fault");
    }
  });

  it("an update carries it too, and is decoded against it", () => {
    const snap = decodeMessage("snapshot", json(snapshot(1, valuesWithEcb())), ctx0);
    expect(snap.kind).toBe("snapshot");
    if (snap.kind !== "snapshot") return;
    const ctx1 = { lastSeq: 1, profile: snap.profile };
    const value = { ...makeValue("EUR", "USD", DAY, "fresh"), event: makeRealEcbEvent(), profile: ECB_PROFILE };
    const decoded = decodeMessage("update", json({ ...snapshot(2), type: "update", value, profile: undefined }), ctx1);
    // The message above is a snapshot shape reused as an update: `type` and the
    // value are what matter, and `values` is ignored for an update.
    expect(decoded.kind === "update" ? decoded.value.profile : null).toEqual(ecbClientProfile);
  });
});

describe("ageing a value on its own profile (3.5-L)", () => {
  const value = (profile: Profile | null, ageAtReceiptMs: number): ObservationValue => ({
    base: "EUR",
    quote: "USD",
    rate: "1.0734",
    sourceId: "ecb.fx.reference",
    provenanceClass: "real",
    transport: "scheduled",
    profile,
    ageAtReceiptMs,
    receivedAtMs: 0,
    unavailable: false,
  });

  it("stays fresh for a day and a half, not six seconds", () => {
    const v = value(ecbClientProfile, DAY);
    expect(valueFreshness(v, clientProfile, 0)).toBe("fresh");
    expect(valueFreshness(v, clientProfile, 50_000)).toBe("fresh");
    // 1.5 days is the ECB withdrawal-to-stale boundary.
    expect(valueFreshness(v, clientProfile, 129_600_000 - DAY + 1)).toBe("stale");
    expect(valueFreshness(v, clientProfile, 604_800_000 - DAY + 1)).toBe("unavailable");
  });

  it("a value with no profile of its own still uses the connection's", () => {
    const v = value(null, 1000);
    expect(valueFreshness(v, clientProfile, 0)).toBe("fresh");
    expect(valueFreshness(v, clientProfile, 6000)).toBe("stale");
  });

  it("the re-render timer is scheduled on each value's own threshold", () => {
    const ecb = value(ecbClientProfile, DAY);
    const synthetic = { ...value(null, 1000), base: "AED", quote: "MXN" };
    // The synthetic value changes state in 5001 ms; the ECB one in far longer.
    expect(msUntilNextChange([ecb, synthetic], clientProfile, 0, 1_000_000)).toBe(5001);
    // Alone, the ECB value does not wake the panel every five seconds.
    expect(msUntilNextChange([ecb], clientProfile, 0, 1_000_000)).toBe(1_000_000);
  });
});

describe("the published timestamp a value carries (3.5-L, Gate 3 L-C1)", () => {
  it("is decoded from the envelope and withheld, never invented, when malformed", () => {
    const snap = decodeMessage("snapshot", json(snapshot(1, valuesWithEcb())), ctx0);
    expect(snap.kind).toBe("snapshot");
    if (snap.kind !== "snapshot") return;
    // makeRealEcbEvent's own publication instant, carried through unchanged.
    expect(snap.values[1]!.sourceTimestamp).toBe("2026-12-03T15:00:00.000Z");
    expect(snap.values[0]!.sourceTimestamp).toBe("2026-11-24T10:00:00.000Z");

    // A value whose timestamp is not an AD-4 instant cannot satisfy L-C1, so it
    // is withheld (shown Unavailable, no number) rather than printed as it came.
    for (const bad of ["2026-12-03T15:00:00Z", "not a timestamp", "2026-02-30T15:00:00.000Z", 1764780000000, null]) {
      const values = valuesWithEcb();
      const event = values[1]!.event as Record<string, unknown>;
      values[1] = {
        ...values[1]!,
        event: { ...event, timestamps: { ...(event.timestamps as object), source_timestamp: bad } },
      };
      const decoded = decodeMessage("snapshot", json(snapshot(1, values)), ctx0);
      expect(decoded.kind, JSON.stringify(bad)).toBe("snapshot");
      if (decoded.kind !== "snapshot") return;
      const row = decoded.values[1]!;
      expect(row.unavailable, JSON.stringify(bad)).toBe(true);
      expect(row.withheld, JSON.stringify(bad)).toBe(true);
      expect(row.rate, JSON.stringify(bad)).toBeNull();
      expect(row.sourceTimestamp, JSON.stringify(bad)).toBeNull();
      // One bad value is withheld; the other three rows are still used.
      expect(decoded.values[0]!.rate).not.toBeNull();
    }
  });
});
