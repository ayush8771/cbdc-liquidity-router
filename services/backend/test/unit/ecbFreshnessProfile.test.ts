// Phase 3.3-L S4 (owner decision 3): the per-source freshness rules.
//
// A source whose thresholds differ must carry its own profile, or its values
// are judged against another source's. With the synthetic profile an ECB
// reference rate would be `unavailable` 30 seconds after publication, which is
// false -- and with the ECB profile a synthetic value would stay "fresh" for a
// day and a half, which is equally false. Both directions are asserted.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ECB_PROFILE,
  ECB_SOURCE_ID,
  PROFILE,
  SOURCE_ID,
  profileFor,
} from "../../src/observations/constants.js";
import { freshnessOf } from "../../src/observations/freshness.js";
import { LATE_HORIZON_MS, lateHorizonFor } from "../../src/observations/acceptance.js";

const DAY = 86_400_000;

describe("Phase 3.3-L per-source freshness profiles", () => {
  it("the ECB profile carries D-G3-11's approved values", () => {
    assert.equal(ECB_PROFILE.expected_interval_ms, DAY);
    assert.equal(ECB_PROFILE.stale_after_ms, 129_600_000, "stale at 1.5 days");
    assert.equal(ECB_PROFILE.unavailable_after_ms, 604_800_000, "withdrawn at 7 days");
    assert.equal(ECB_PROFILE.clock_tolerance_ms, 60_000);
  });

  it("D-4: live_max_age_ms is null, so no ECB value can ever be Live", () => {
    assert.equal(ECB_PROFILE.live_max_age_ms, null);
    // The synthetic panel has never shown Live either; asserted so a future
    // edit cannot introduce one on either source.
    assert.equal(PROFILE.live_max_age_ms, null);
  });

  it("the profile is chosen by source id, and an unknown source is refused", () => {
    assert.equal(profileFor(SOURCE_ID), PROFILE);
    assert.equal(profileFor(ECB_SOURCE_ID), ECB_PROFILE);
    assert.throws(() => profileFor("some.other.provider"), /must carry its own thresholds/);
  });

  it("a published rate is fresh within the day, stale past 1.5 days, withdrawn past 7", () => {
    assert.equal(freshnessOf(3_600_000, ECB_PROFILE), "fresh");
    assert.equal(freshnessOf(DAY, ECB_PROFILE), "fresh");
    assert.equal(freshnessOf(130_000_000, ECB_PROFILE), "stale");
    assert.equal(freshnessOf(700_000_000, ECB_PROFILE), "unavailable");
  });

  it("the weekend case: Friday's rate is legitimately stale by Sunday, and is not corrected", () => {
    // D-G3-8 item 2 in terms: age keeps running across a closing day and the
    // threshold is NOT widened to hide the weekend.
    const fridayToSunday = 1.8 * DAY;
    assert.equal(freshnessOf(fridayToSunday, ECB_PROFILE), "stale");
    assert.ok(ECB_PROFILE.stale_after_ms < 2 * DAY,
      "a threshold past two days would hide a weekend, which D-G3-8 forbids");
  });

  it("the two profiles are not interchangeable, in either direction", () => {
    // The real value, judged by the synthetic profile: wrongly withdrawn.
    assert.equal(freshnessOf(3_600_000, PROFILE), "unavailable");
    // A synthetic value a few seconds old, judged by the ECB profile: "fresh",
    // where its own profile already calls it stale at 6 s.
    assert.equal(freshnessOf(10_000, ECB_PROFILE), "fresh");
    assert.equal(freshnessOf(10_000, PROFILE), "stale");
    assert.equal(freshnessOf(40_000, PROFILE), "unavailable");
  });

  // Phase 3.4-L F-1: the late horizon, which is a different threshold from the
  // display freshness above and is chosen per source. Runs without a database,
  // unlike the integration proof in observedStorage.test.ts.
  it("the late horizon is the ECB profile's own figure, and only for that source", () => {
    assert.equal(lateHorizonFor(ECB_SOURCE_ID), 7 * DAY);
    assert.equal(lateHorizonFor(ECB_SOURCE_ID), ECB_PROFILE.unavailable_after_ms);
    // Every other source keeps the synthetic default: an unknown source id must
    // not inherit the long horizon, or a stale value would be stored as late.
    assert.equal(lateHorizonFor(SOURCE_ID), LATE_HORIZON_MS);
    assert.equal(lateHorizonFor("ecb.fx.reference.evil"), LATE_HORIZON_MS);
    assert.equal(lateHorizonFor(""), LATE_HORIZON_MS);
    // And the horizon is longer than a weekend, which is the case F-1 recorded.
    assert.ok(lateHorizonFor(ECB_SOURCE_ID) > 3 * DAY);
  });

  it("the ordering invariant holds, so Express will serve the profile (AD-4 §7)", () => {
    assert.ok(ECB_PROFILE.stale_after_ms >= ECB_PROFILE.expected_interval_ms);
    assert.ok((ECB_PROFILE.unavailable_after_ms as number) > ECB_PROFILE.stale_after_ms);
  });
});
