// Phase 3.6-L-partial S6: the observed-family review wiring and the
// source-scoped `retrieved` basis.
//
// Pure validator, configuration and store-wiring tests: no database, no
// provider and no row. The live privilege and end-to-end halves are
// `infra/scripts/review_stack.sh` with CBDC_REVIEW_OBSERVED=1.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, it } from "node:test";

import { ConfigError, loadConfig } from "../../src/config/config.js";
import { REAL_SOURCE, validateIntake } from "../../src/review/validate.js";
import {
  QUARANTINE_OBSERVED_VIEW,
  QUARANTINE_SYNTHETIC_VIEW,
  createPrismaReviewStore,
  quarantineViewFor,
} from "../../src/review/store.js";
import { makeTempDir, validTokenFile } from "../helpers/devTokens.js";

const EVENT = "9f1d2c3b-4a5e-4b7c-8d9e-0f1a2b3c4d5e";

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
    source_timestamp: "2026-12-06T14:51:43.000Z",
    source_timestamp_basis: "retrieved",
    retrieved_at: "2026-12-06T14:51:43.000Z",
    emitted_at: "2026-12-06T14:51:43.000Z",
  },
  source_sequence: null,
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

const synthetic = (basis: string): Record<string, unknown> => ({
  ...real(),
  source: { source_id: "synthetic.fx", transport: "synthetic", source_url: null, gate3_decision_ref: null },
  provenance_class: "synthetic",
  event_type: "announcement",
  synthetic: { generator_version: "1.0.0", seed: 1, case_id: "c1" },
  timestamps: { ...(real().timestamps as object), source_timestamp_basis: basis },
});

describe("S6: `retrieved` is admitted for the one real source only", () => {
  it("accepts a retrieved basis on the approved real source", () => {
    const result = validateIntake(real(), { allowRealSource: true });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? "" : result.errors));
  });

  it("still accepts published and observed on that source", () => {
    for (const basis of ["published", "observed"]) {
      const stamps = { ...(real().timestamps as Record<string, unknown>), source_timestamp_basis: basis };
      assert.equal(validateIntake(real({ timestamps: stamps }), { allowRealSource: true }).ok, true, basis);
    }
  });

  it("refuses retrieved on a synthetic envelope, with the flag on or off", () => {
    for (const options of [{ allowRealSource: true }, {}]) {
      const result = validateIntake(synthetic("retrieved"), options);
      assert.equal(result.ok, false);
      if (result.ok) return;
      assert.ok(result.errors.some((e) => /source_timestamp_basis: "observed" or "published"$/.test(e)),
        JSON.stringify(result.errors));
    }
  });

  it("refuses retrieved when the real branch is off, and never names the source", () => {
    const result = validateIntake(real(), {});
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(!result.errors.join(" ").includes(REAL_SOURCE.sourceId));
  });

  it("refuses an unknown basis", () => {
    const stamps = { ...(real().timestamps as Record<string, unknown>), source_timestamp_basis: "guessed" };
    assert.equal(validateIntake(real({ timestamps: stamps }), { allowRealSource: true }).ok, false);
  });
});

describe("S6: the store reads one family, on the connection it is given", () => {
  it("maps each family to its own view", () => {
    assert.equal(quarantineViewFor("observed"), QUARANTINE_OBSERVED_VIEW);
    assert.equal(quarantineViewFor("synthetic"), QUARANTINE_SYNTHETIC_VIEW);
    assert.notEqual(QUARANTINE_OBSERVED_VIEW, QUARANTINE_SYNTHETIC_VIEW);
  });

  it("reads the observed view on the reader's connection, not the writer's", async () => {
    const reads: { sql: string; on: string }[] = [];
    const reader = { $queryRawUnsafe: async (sql: string) => { reads.push({ sql, on: "reader" }); return []; } };
    const writer = {
      $queryRawUnsafe: async (sql: string) => { reads.push({ sql, on: "writer" }); return []; },
      reviewRecord: { findMany: async () => [] },
    };
    const store = createPrismaReviewStore(
      writer as never, { family: "observed", reader: reader as never },
    );
    await store.queue(10);
    await store.findItem(EVENT);
    assert.equal(reads.length, 2);
    for (const read of reads) {
      assert.equal(read.on, "reader");
      assert.ok(read.sql.includes(QUARANTINE_OBSERVED_VIEW));
      assert.ok(!read.sql.includes(QUARANTINE_SYNTHETIC_VIEW));
    }
  });

  it("defaults to the synthetic view on the writer's own connection", async () => {
    const seen: string[] = [];
    const writer = {
      $queryRawUnsafe: async (sql: string) => { seen.push(sql); return []; },
      reviewRecord: { findMany: async () => [] },
    };
    await createPrismaReviewStore(writer as never).queue(10);
    assert.ok(seen[0]?.includes(QUARANTINE_SYNTHETIC_VIEW));
  });
});

describe("S6: REVIEW_OBSERVED is off by default and fails closed", () => {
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
  const READER = "postgresql://cbdc_review_reader_observed:s3cret-db-password@localhost:5432/cbdc";

  const problemsFor = (over: Record<string, string>): readonly string[] => {
    try {
      loadConfig(env(over));
    } catch (error) {
      assert.ok(error instanceof ConfigError, String(error));
      return error.problems;
    }
    assert.fail("expected loadConfig to throw ConfigError");
  };

  it("is false when unset, and the reader URL is absent", () => {
    const config = loadConfig(env());
    assert.equal(config.reviewObserved, false);
    assert.equal(config.reviewReaderUrl, undefined);
  });

  it("is on only with the queue and the reader connection", () => {
    const config = loadConfig(env({
      REVIEW_QUEUE: "on", REVIEW_OBSERVED: "on", REVIEW_READER_DATABASE_URL: READER,
    }));
    assert.equal(config.reviewObserved, true);
    assert.equal(config.reviewReaderUrl, READER);
  });

  it("requires REVIEW_QUEUE=on", () => {
    assert.ok(problemsFor({ REVIEW_OBSERVED: "on", REVIEW_READER_DATABASE_URL: READER })
      .some((p) => /REVIEW_OBSERVED=on requires REVIEW_QUEUE=on/.test(p)));
  });

  it("requires the reader connection, naming the role", () => {
    assert.ok(problemsFor({ REVIEW_QUEUE: "on", REVIEW_OBSERVED: "on" })
      .some((p) => /requires REVIEW_READER_DATABASE_URL.*cbdc_review_reader_observed/.test(p)));
  });

  it("refuses a truthy-but-not-on value rather than defaulting off", () => {
    for (const value of ["1", "true", "ON", "yes"]) {
      assert.ok(problemsFor({ REVIEW_QUEUE: "on", REVIEW_OBSERVED: value })
        .some((p) => /REVIEW_OBSERVED must be/.test(p)), `${value} was accepted`);
    }
  });

  it("refuses a reader URL that is not PostgreSQL, and one with no writer", () => {
    assert.ok(problemsFor({ REVIEW_READER_DATABASE_URL: "http://localhost" })
      .some((p) => /REVIEW_READER_DATABASE_URL must be a postgresql/.test(p)));
    const noWriter = { ...env({ REVIEW_READER_DATABASE_URL: READER }) };
    delete noWriter.DATABASE_URL;
    try {
      loadConfig(noWriter);
      assert.fail("expected ConfigError");
    } catch (error) {
      assert.ok(error instanceof ConfigError && error.problems
        .some((p) => /REVIEW_READER_DATABASE_URL requires DATABASE_URL/.test(p)));
    }
  });
});

describe("B1-A: the optional ISO 3166-2 subdivision", () => {
  const withSub = (subdivision: unknown) => real({
    payload: { country: "GBR", subdivision, date: "2027-01-01", name: "New Year's Day" },
  });

  it("accepts each approved subdivision and puts it in the subject", () => {
    for (const [code, subject] of [["GB-EAW", "bank_holiday.GBR.GB-EAW"],
                                   ["GB-SCT", "bank_holiday.GBR.GB-SCT"],
                                   ["GB-NIR", "bank_holiday.GBR.GB-NIR"]] as const) {
      const result = validateIntake(withSub(code), { allowRealSource: true });
      assert.equal(result.ok, true, code);
      if (!result.ok) return;
      assert.equal(result.item.subject, subject);
    }
  });

  it("leaves an existing three-key payload valid, with its subject unchanged", () => {
    const result = validateIntake(real(), { allowRealSource: true });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.item.subject, "bank_holiday.GBR");
  });

  it("refuses a subdivision outside the closed list", () => {
    for (const code of ["GB-WLS", "GB-ENG", "gb-sct", "GBR", "GB-SCTX", "", 7, null]) {
      const result = validateIntake(withSub(code), { allowRealSource: true });
      assert.equal(result.ok, false, String(code));
      if (result.ok) return;
      assert.ok(result.errors.some((e) => /payload.subdivision: one of GB-EAW, GB-SCT, GB-NIR/.test(e)),
        JSON.stringify(result.errors));
    }
  });

  it("still refuses an unknown fifth key", () => {
    const result = validateIntake(real({
      payload: { country: "GBR", subdivision: "GB-SCT", date: "2027-01-01", name: "x", bunting: true },
    }), { allowRealSource: true });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.errors.some((e) => /optional subdivision/.test(e)));
  });

  it("applies to a synthetic bank_holiday too, which is the contract being optional", () => {
    const body = {
      ...real(),
      source: { source_id: "synthetic.fx", transport: "synthetic", source_url: null, gate3_decision_ref: null },
      provenance_class: "synthetic",
      synthetic: { generator_version: "1.0.0", seed: 1, case_id: "c1" },
      timestamps: { ...(real().timestamps as Record<string, unknown>), source_timestamp_basis: "observed" },
      payload: { country: "GBR", subdivision: "GB-NIR", date: "2027-03-17", name: "St Patrick's Day" },
    };
    const result = validateIntake(body);
    assert.equal(result.ok, true, JSON.stringify(result.ok ? "" : result.errors));
    if (!result.ok) return;
    assert.equal(result.item.subject, "bank_holiday.GBR.GB-NIR");
  });
});

describe("B1-B (ii): a bank holiday's name may carry provider Unicode", () => {
  const named = (name: unknown) => real({
    payload: { country: "GBR", subdivision: "GB-SCT", date: "2027-01-01", name },
  });
  const APOSTROPHE = String.fromCharCode(0x2019);

  it("accepts U+2019, which 54 of the 253 real titles carry", () => {
    const title = `New Year${APOSTROPHE}s Day`;
    const result = validateIntake(named(title), { allowRealSource: true });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? "" : result.errors));
    if (!result.ok) return;
    // Verbatim: nothing transliterates, normalizes or rewrites provider text.
    assert.equal((result.item.envelope as { payload: { name: string } }).payload.name, title);
  });

  it("accepts accents and non-BMP code points", () => {
    for (const name of ["Café Day", "元旦", "🇦🇪 day"]) {
      assert.equal(validateIntake(named(name), { allowRealSource: true }).ok, true, name);
    }
  });

  it("refuses what cannot be canonicalized: controls, non-characters, lone surrogates", () => {
    for (const name of ["a\u0001b", "a\u007fb", "a\u009fb", "a￾b", "a￿b",
                        "\ud800", "x\udc00"]) {
      const result = validateIntake(named(name), { allowRealSource: true });
      assert.equal(result.ok, false, JSON.stringify(name));
      if (result.ok) return;
      assert.ok(result.errors.some((e) => /no control character or unpaired surrogate/.test(e)));
    }
  });

  it("counts length in code points, so a 200-emoji name is not refused as 400", () => {
    const emoji = "🎉";
    assert.equal(validateIntake(named(emoji.repeat(200)), { allowRealSource: true }).ok, true);
    assert.equal(validateIntake(named(emoji.repeat(201)), { allowRealSource: true }).ok, false);
  });

  it("leaves announcement text printable-ASCII only", () => {
    const body = {
      ...real(),
      event_type: "announcement",
      payload: { issuer: "x", title: `a${APOSTROPHE}b`, summary: "s", country: "GBR" },
    };
    const result = validateIntake(body, { allowRealSource: true });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.errors.some((e) => /payload.title: printable ASCII/.test(e))
      || result.errors.some((e) => /bank_holiday/.test(e)), JSON.stringify(result.errors));
  });
});

// ----------------------------------- review finding 6, 7 December 2026

describe("B-9: the TypeScript canonicalizer is ASCII-only, and that is FAIL CLOSED", () => {
  it("throws on the provider's own U+2019 rather than producing a different hash", async () => {
    // Blocker B-9: the Python P-9 canonicalizer is RFC 8785 over full Unicode,
    // the TypeScript one is printable ASCII. The mismatch is not reachable on
    // the GOV.UK review path -- the intake does not recompute
    // `payload_sha256`, and AD-6 B-3's import boundary keeps `src/review/`
    // away from `src/observations/canonical.ts` -- and if anything ever did
    // recompute it, this is the failure it would get: a THROW, not a wrong
    // digest silently disagreeing with the producer. Asserted rather than
    // assumed, because the whole safety argument rests on it.
    const { canonicalize, CanonicalizationError } = await import("../../src/observations/canonical.js");
    const title = `New Year${String.fromCharCode(0x2019)}s Day`;
    assert.throws(() => canonicalize({ country: "GBR", date: "2027-01-01", name: title }),
      (error: unknown) => error instanceof CanonicalizationError);
    // The ASCII equivalent still canonicalizes, so this is about the character.
    assert.equal(typeof canonicalize({ country: "GBR", date: "2027-01-01", name: "New Years Day" }),
      "string");
  });
});

describe("B-9's ACTIVATION RESTRICTION: nothing on the review path may recompute the hash", () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const reviewDir = path.join(dir, "../../src/review");

  it("no review module imports the RFC 8785 canonicalizer or a hash of a payload", () => {
    // Finding 6 is a DEFERRED limitation: the Python canonicalizer is RFC 8785
    // over full Unicode, the TypeScript one is printable ASCII. The restriction
    // that makes it safe is that NOTHING here recomputes `payload_sha256` --
    // L-6 -- so the two never have to agree. That restriction is asserted at
    // source level here, not merely written down, so adding a recomputation
    // fails this test and forces B-9 to be resolved first.
    for (const file of readdirSync(reviewDir).filter((f) => f.endsWith(".ts"))) {
      const raw = readFileSync(path.join(reviewDir, file), "utf8");
      // COMMENTS ARE STRIPPED FIRST. These modules discuss the canonicalizer
      // and B-9 at length, and a whole-file substring scan would match the
      // prose and prove nothing -- which is review finding 7's exact error,
      // and which this test made on its first attempt.
      const code = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      for (const forbidden of ["observations/canonical", "canonicalize", "rfc8785"]) {
        assert.ok(!code.includes(forbidden),
          `src/review/${file} reaches for ${forbidden}: B-9 must be resolved before the ` +
          "review path can recompute a payload hash");
      }
      // The strip must not have removed everything: a scan over an empty
      // string passes vacuously.
      assert.ok(code.trim().length > raw.length / 4,
        `src/review/${file}: comment stripping left too little code to scan`);
      // `evidenceDigest` hashes the event id, the stored hash and the reason --
      // never a payload field. A createHash over anything named payload would
      // be the recomputation this forbids.
      assert.ok(!/createHash\([^)]*\)[\s\S]{0,200}?\.payload\b/.test(code),
        `src/review/${file} appears to hash a payload directly`);
    }
  });

  it("the intake validates the hash's SHAPE and takes the producer's value", () => {
    const code = readFileSync(path.join(reviewDir, "validate.ts"), "utf8");
    assert.match(code, /SHA256\.test\(body\.payload_sha256\)/);
    assert.match(code, /but does NOT recompute it/);
  });
});
