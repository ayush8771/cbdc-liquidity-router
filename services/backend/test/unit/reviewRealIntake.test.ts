// Phase 3.6-L-partial S3: the review intake admits ONE Gate 3-approved real
// source, off by default and fail-closed.
//
// No row with provenanceClass 'real' is written anywhere by this file: these
// are pure validator and configuration tests. A real row reaches a database
// only through a running intake with REVIEW_REAL_INTAKE=on, which no test
// enables against a live database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, it } from "node:test";

import { REAL_SOURCE, validateIntake } from "../../src/review/validate.js";
import { ConfigError, loadConfig } from "../../src/config/config.js";
import { makeTempDir, validTokenFile } from "../helpers/devTokens.js";

const EVENT = "9f1d2c3b-4a5e-4b7c-8d9e-0f1a2b3c4d5e";

/** A complete, valid REAL bank_holiday envelope, so each test can break one thing. */
const real = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema_version: "1.0",
  event_id: EVENT,
  event_type: "bank_holiday",
  usage: "display_only",
  source: {
    source_id: REAL_SOURCE.sourceId,
    transport: REAL_SOURCE.transport,
    source_url: REAL_SOURCE.sourceUrl,
    gate3_decision_ref: REAL_SOURCE.gate3Ref,
  },
  provenance_class: "real",
  derived_from: [],
  derivation: null,
  timestamps: {
    source_timestamp: "2026-12-04T00:00:00.000Z",
    source_timestamp_basis: "published",
    retrieved_at: "2026-12-05T10:54:30.000Z",
    emitted_at: "2026-12-05T10:54:30.000Z",
  },
  source_sequence: "1",
  payload: { country: "GBR", date: "2027-01-01", name: "New Year's Day" },
  payload_sha256: "b".repeat(64),
  raw_sha256: null,
  validation: { status: "quarantined", reasons: ["REVIEW_REQUIRED"] },
  extraction: null,
  review: null,
  supersedes: null,
  synthetic: null,
  ...over,
});

const ON = { allowRealSource: true };

function refused(body: Record<string, unknown>, expected: RegExp, options = ON) {
  const result = validateIntake(body, options);
  assert.equal(result.ok, false, `expected a refusal, got ok for ${expected}`);
  if (result.ok) return;
  assert.ok(result.errors.some((e) => expected.test(e)),
    `expected ${expected} in ${JSON.stringify(result.errors)}`);
}

describe("Phase 3.6-L-partial S3: the real source is OFF by default", () => {
  it("refuses a perfect real envelope when the caller passes nothing", () => {
    refused(real(), /provenance_class: must be "synthetic"/, {});
  });

  it("refuses it when the caller passes false, and never admits a truthy non-true", () => {
    refused(real(), /provenance_class: must be "synthetic"/, { allowRealSource: false });
    // Fail closed: the check is `=== true`, so no other value opens the path.
    for (const value of [1, "on", "true", {}, []] as unknown[]) {
      refused(real(), /provenance_class: must be "synthetic"/,
        { allowRealSource: value } as { allowRealSource?: boolean });
    }
  });

  it("the default-off refusal names the synthetic requirement, not the real one", () => {
    const result = validateIntake(real(), {});
    assert.equal(result.ok, false);
    if (result.ok) return;
    // With the flag off a real envelope must not be told how to become
    // acceptable as real: the path does not exist for it.
    assert.ok(!result.errors.some((e) => e.includes(REAL_SOURCE.sourceId)),
      `the off-path leaked the approved source id: ${JSON.stringify(result.errors)}`);
  });
});

describe("Phase 3.6-L-partial S3: with the flag on, every marker must match", () => {
  it("accepts the one approved source and reports provenanceClass real", () => {
    const result = validateIntake(real(), ON);
    assert.equal(result.ok, true, JSON.stringify(result.ok ? [] : result.errors));
    if (!result.ok) return;
    assert.equal(result.item.provenanceClass, "real");
    assert.equal(result.item.sourceId, REAL_SOURCE.sourceId);
    assert.equal(result.item.subject, "bank_holiday.GBR");
    assert.equal(result.item.reason, "REVIEW_REQUIRED");
  });

  it("refuses a different source_id, even a plausible one", () => {
    for (const sourceId of ["govuk.bank_holiday", "govuk.bank_holidays.v2", "ecb.fx.reference", "synthetic.announcements"]) {
      refused(real({ source: { ...(real().source as object), source_id: sourceId } }),
        /source\.source_id: the only approved real source/);
    }
  });

  it("refuses a different transport, url or Gate 3 reference", () => {
    const base = real().source as Record<string, unknown>;
    refused(real({ source: { ...base, transport: "poll" } }), /source\.transport/);
    refused(real({ source: { ...base, transport: "synthetic" } }), /source\.transport/);
    refused(real({ source: { ...base, source_url: "https://www.gov.uk/bank-holidays" } }), /source\.source_url/);
    refused(real({ source: { ...base, source_url: null } }), /source\.source_url/);
    refused(real({ source: { ...base, gate3_decision_ref: null } }), /gate3_decision_ref/);
    // A STRING, as the normative envelope contract requires on a `real`
    // envelope. The decision's active STATUS is the registry's own and is
    // asserted by the producer (govuk_intake.gate3_ref) before an envelope
    // exists; it was never a fact this boundary could verify from the wire.
    refused(real({ source: { ...base, gate3_decision_ref: { ref: REAL_SOURCE.gate3Ref, status: "active" } } }),
      /gate3_decision_ref/);
    refused(real({ source: { ...base, gate3_decision_ref: "docs/OTHER.md" } }),
      /gate3_decision_ref/);
  });

  it("refuses every event type but bank_holiday for this source", () => {
    refused(real({ event_type: "announcement",
                   payload: { issuer: "x", title: "y", summary: "z", country: "GBR" } }),
      /event_type/);
    // fx_rate stays refused for every source: AD-12 §6.2 leaves the release of
    // a quarantined FX value OPEN, and admitting one would decide it by accident.
    refused(real({ event_type: "fx_rate" }), /event_type/);
  });

  it("refuses a real envelope that still carries a synthetic block", () => {
    refused(real({ synthetic: { generator_version: "0.1.0", seed: 1, case_id: "x" } }),
      /synthetic: must be null on a real event/);
  });

  it("still accepts a synthetic envelope, unchanged, with the flag on", () => {
    const synthetic = {
      ...real(),
      event_type: "announcement",
      source: { source_id: "synthetic.announcements", transport: "synthetic", source_url: null, gate3_decision_ref: null },
      provenance_class: "synthetic",
      payload: { issuer: "SYNTHETIC x", title: "SYNTHETIC y", summary: "SYNTHETIC z", country: "PHL" },
      timestamps: { ...(real().timestamps as object), source_timestamp_basis: "observed" },
      synthetic: { generator_version: "0.1.0", seed: 1, case_id: "x" },
    };
    const result = validateIntake(synthetic, ON);
    assert.equal(result.ok, true, JSON.stringify(result.ok ? [] : result.errors));
    if (result.ok) assert.equal(result.item.provenanceClass, "synthetic");
  });

  it("refuses an unapproved provenance class either way", () => {
    for (const value of ["derived", "assumed", "REAL", "", null]) {
      refused(real({ provenance_class: value }), /provenance_class/);
    }
  });
});

describe("Phase 3.6-L-partial S3: REVIEW_REAL_INTAKE is off by default", () => {
  const tmp = makeTempDir();
  const tokenPath = tmp.write("dev-tokens.json", validTokenFile());
  after(() => tmp.cleanup());

  const env = (over: Record<string, string> = {}): NodeJS.ProcessEnv => ({
    AUTH_MODE: "dev",
    ALLOW_DEV_AUTH: "true",
    DATABASE_URL: "postgresql://cbdc:s3cret-db-password@localhost:5432/cbdc",
    DEV_TOKENS_FILE: tokenPath,
    ...over,
  });

  const problemsFor = (over: Record<string, string>): readonly string[] => {
    try {
      loadConfig(env(over));
    } catch (error) {
      assert.ok(error instanceof ConfigError, `expected ConfigError, got ${String(error)}`);
      return error.problems;
    }
    assert.fail("expected loadConfig to throw ConfigError");
  };

  it("is false when unset", () => {
    assert.equal(loadConfig(env()).reviewRealIntake, false);
  });

  it("is false when off, and true only with the whole observed configuration", () => {
    assert.equal(loadConfig(env({ REVIEW_REAL_INTAKE: "off" })).reviewRealIntake, false);
    // Review finding 2, 7 December 2026: REVIEW_QUEUE=on alone is no longer
    // enough -- a real item lands in the observed family, so the observed
    // reader must be configured too, or the item would be unreviewable.
    const on = loadConfig(env({
      REVIEW_QUEUE: "on",
      REVIEW_REAL_INTAKE: "on",
      REVIEW_OBSERVED: "on",
      REVIEW_READER_DATABASE_URL: "postgresql://r:p@127.0.0.1:5432/cbdc",
    }));
    assert.equal(on.reviewRealIntake, true);
    assert.equal(on.reviewQueue, true);
    assert.equal(on.reviewObserved, true);
  });

  it("refuses to start with the real intake on and the queue off", () => {
    assert.ok(problemsFor({ REVIEW_REAL_INTAKE: "on" })
      .some((p) => /REVIEW_REAL_INTAKE=on requires REVIEW_QUEUE=on/.test(p)));
  });

// ----------------------------------- review finding 2, 7 December 2026

  describe("REVIEW_REAL_INTAKE=on requires REVIEW_OBSERVED=on", () => {
    it("refuses the combination that would accept real items nobody can read", () => {
      // A real envelope is quarantined with provenanceClass 'real', so the row
      // lands in the OBSERVED family. With REVIEW_OBSERVED off the store reads
      // the SYNTHETIC view, so the item is accepted and then invisible.
      assert.ok(problemsFor({ REVIEW_QUEUE: "on", REVIEW_REAL_INTAKE: "on" })
        .some((p) => /REVIEW_REAL_INTAKE=on requires REVIEW_OBSERVED=on/.test(p)));
    });

    it("still refuses the real intake with the observed family but no reader URL", () => {
      assert.ok(problemsFor({ REVIEW_QUEUE: "on", REVIEW_REAL_INTAKE: "on", REVIEW_OBSERVED: "on" })
        .some((p) => /REVIEW_OBSERVED=on requires REVIEW_READER_DATABASE_URL/.test(p)));
    });
  });

  it("refuses an unrecognized value rather than treating it as off", () => {
    for (const value of ["yes", "1", "ON", "true"]) {
      assert.ok(problemsFor({ REVIEW_QUEUE: "on", REVIEW_REAL_INTAKE: value })
        .some((p) => /REVIEW_REAL_INTAKE must be/.test(p)), `${value} was accepted`);
    }
  });
});

// ----------------------------------- review finding 1, 7 December 2026

describe("the review queue's reads are bounded", () => {
  const source = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../../src/review/store.ts"), "utf8");

  it("pages the view with LIMIT and OFFSET instead of reading all of it", () => {
    assert.match(source, /LIMIT \$\{limit\} OFFSET \$\{offset\}/);
    assert.ok(!/ORDER BY "insertedAt" ASC, "eventId" ASC`/.test(source),
      "an unbounded ordered read remains in store.ts");
  });

  it("asks about the decided ids in its own page only, never every decision", () => {
    assert.match(source, /where: \{ quarantineEventId: \{ in: page\.map/);
    assert.ok(!/reviewRecord\.findMany\(\{ select:/.test(source),
      "an unscoped findMany over every decision remains in store.ts");
  });

  it("bounds the number of passes, so one request cannot walk the whole table", () => {
    assert.match(source, /const QUEUE_PASS_CAP = \d+;/);
    assert.match(source, /pass < QUEUE_PASS_CAP && collected\.length < limit/);
  });
});
