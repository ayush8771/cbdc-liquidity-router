// Phase 3.3-L S2 (owner approval M-1 to M-4, 5 December 2026): the four
// behaviours the owner named for the corrected DuplicateLookup, R-A to R-D of
// docs/PHASE3_33L_S2_MIGRATION_PROPOSAL.md §6.1, against a real PostgreSQL with
// the migration and db-roles.sql applied.
//
// Three connections, because the property under test is a privilege boundary
// and a single-role test could not see it:
//   DATABASE_URL                     the owner: fixtures and cleanup only
//   CBDC_APP_DATABASE_URL            cbdc_app: the writer and synthetic reader
//   CBDC_OBS_READER_DATABASE_URL     cbdc_obs_reader_observed: read-only
//
// The `real` rows here are TEST FIXTURES written by the owner connection, not
// provider data: no adapter, no network and no ECB request exists (D-16, D-17).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import {
  persistEvent,
  provenanceAwareLookup,
  syntheticOnlyLookup,
  viewForClasses,
  type NewObservationEvent,
  type RawSql,
} from "../../src/observations/replayStore.js";
import { e2eGate } from "../helpers/e2eGate.js";

const DATABASE_URL = process.env.DATABASE_URL;
const APP_URL = process.env.CBDC_APP_DATABASE_URL;
const OBS_URL = process.env.CBDC_OBS_READER_DATABASE_URL;

const missing =
  DATABASE_URL === undefined ? "DATABASE_URL is unset"
  : APP_URL === undefined ? "CBDC_APP_DATABASE_URL is unset"
  : OBS_URL === undefined ? "CBDC_OBS_READER_DATABASE_URL is unset"
  : false;

function event(overrides: Partial<NewObservationEvent> = {}): NewObservationEvent {
  return {
    eventId: randomUUID(),
    subject: "EUR/USD",
    sourceId: "synthetic.fx",
    payloadHash: "a".repeat(64),
    sourceTimestamp: new Date("2026-12-05T15:00:00.000Z"),
    envelope: { usage: "display_only" },
    provenanceClass: "synthetic",
    ...overrides,
  };
}

describe("Phase 3.3-L S2 provenance isolation (R-A to R-D)", {
  skip: e2eGate(missing),
}, () => {
  let owner: PrismaClient;
  let app: PrismaClient;
  let obs: PrismaClient;
  let lookup: ReturnType<typeof provenanceAwareLookup>;

  before(async () => {
    owner = new PrismaClient({ datasources: { db: { url: DATABASE_URL! } } });
    app = new PrismaClient({ datasources: { db: { url: APP_URL! } } });
    obs = new PrismaClient({ datasources: { db: { url: OBS_URL! } } });
    await Promise.all([owner.$connect(), app.$connect(), obs.$connect()]);
    lookup = provenanceAwareLookup(app as unknown as RawSql, obs as unknown as RawSql);
  });

  after(async () => {
    await Promise.all([owner.$disconnect(), app.$disconnect(), obs.$disconnect()]);
  });

  beforeEach(async () => {
    // The owner deletes; no application role may (V-7, V-11).
    await owner.$executeRawUnsafe(`DELETE FROM "ObservationEvent"`);
  });

  /** Rows as the owner sees them: the premise behind every classification. */
  async function rowCount(eventId: string): Promise<number> {
    const rows = await owner.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "ObservationEvent" WHERE "eventId" = $1::uuid`, eventId);
    return Number(rows[0]!.n);
  }

  const write = (e: NewObservationEvent, rule: "payload_hash" | "event_id" = "payload_hash") =>
    persistEvent(app as unknown as RawSql, e, rule, lookup);

  // ------------------------------------------------ R-A: retries stay idempotent
  it("R-A a synthetic retry is a duplicate, with the same row and no second write", async () => {
    const e = event();
    const first = await write(e);
    assert.equal(first.kind, "stored");
    const second = await write(e);
    assert.deepEqual(second, { kind: "duplicate" });
    assert.equal(await rowCount(e.eventId), 1);
  });

  it("R-A a real retry is a duplicate, classified on the observed reader's connection", async () => {
    const e = event({ provenanceClass: "real", sourceId: "ecb.fx.reference" });
    assert.equal((await write(e)).kind, "stored");
    assert.deepEqual(await write(e), { kind: "duplicate" });
    assert.equal(await rowCount(e.eventId), 1);
  });

  it("R-A holds under the event_id rule too, for both families", async () => {
    for (const provenanceClass of ["synthetic", "real"]) {
      const e = event({ provenanceClass });
      assert.equal((await write(e, "event_id")).kind, "stored");
      assert.deepEqual(await write(e, "event_id"), { kind: "duplicate" });
    }
  });

  // --------------------------------------- R-B: different payloads are conflicts
  it("R-B a different payload on the same event_id is a conflict, and stores nothing", async () => {
    for (const provenanceClass of ["synthetic", "real"]) {
      const e = event({ provenanceClass });
      assert.equal((await write(e)).kind, "stored");
      const changed = { ...e, payloadHash: "b".repeat(64) };
      assert.deepEqual(await write(changed), { kind: "conflict" });
      assert.equal(await rowCount(e.eventId), 1, "the first row is kept and never overwritten");
      const stored = await owner.$queryRawUnsafe<{ payloadHash: string }>(
        `SELECT "payloadHash" FROM "ObservationEvent" WHERE "eventId" = $1::uuid`, e.eventId);
      assert.equal(stored[0]!.payloadHash, e.payloadHash);
    }
  });

  it("R-B under the event_id rule the same input is a duplicate, by that rule's definition", async () => {
    // Stated explicitly rather than left ambiguous: this rule treats one
    // event_id as one event, so the hash is not consulted. It is still a
    // same-family answer -- R-C covers the cross-family case under this rule.
    const e = event();
    assert.equal((await write(e, "event_id")).kind, "stored");
    assert.deepEqual(await write({ ...e, payloadHash: "c".repeat(64) }, "event_id"), { kind: "duplicate" });
    assert.equal(await rowCount(e.eventId), 1);
  });

  // ------------------- R-C: a cross-provenance collision is never a duplicate
  for (const rule of ["payload_hash", "event_id"] as const) {
    it(`R-C synthetic row, then the same event_id as real, is a conflict (${rule} rule)`, async () => {
      const e = event();
      assert.equal((await write(e, rule)).kind, "stored");
      const crossed = { ...e, provenanceClass: "real" };
      assert.deepEqual(await write(crossed, rule), { kind: "conflict" },
        "the observed view shows no row, and the insert conflicted: the row is in the other family");
      // The premise, asserted rather than assumed (§6.1): the row really is
      // there, and really is in the other family. Without this a lookup that
      // returned undefined for a MISSING row would keep passing silently.
      assert.equal(await rowCount(e.eventId), 1);
      const classes = await owner.$queryRawUnsafe<{ provenanceClass: string }>(
        `SELECT "provenanceClass" FROM "ObservationEvent" WHERE "eventId" = $1::uuid`, e.eventId);
      assert.equal(classes[0]!.provenanceClass, "synthetic");
      assert.equal(await lookup(e.eventId, "synthetic"), e.payloadHash, "visible in its own family");
      assert.equal(await lookup(e.eventId, "real"), undefined, "invisible in the other");
    });

    it(`R-C real row, then the same event_id as synthetic, is a conflict (${rule} rule)`, async () => {
      const e = event({ provenanceClass: "real", sourceId: "ecb.fx.reference" });
      assert.equal((await write(e, rule)).kind, "stored");
      assert.deepEqual(await write({ ...e, provenanceClass: "synthetic" }, rule), { kind: "conflict" });
      assert.equal(await rowCount(e.eventId), 1);
      assert.equal(await lookup(e.eventId, "real"), e.payloadHash);
      assert.equal(await lookup(e.eventId, "synthetic"), undefined);
    });
  }

  it("R-C 'assumed' is read with the synthetic family and 'derived' with the observed one", async () => {
    const assumed = event({ provenanceClass: "assumed" });
    assert.equal((await write(assumed)).kind, "stored");
    assert.equal(await lookup(assumed.eventId, "assumed"), assumed.payloadHash);
    assert.equal(await lookup(assumed.eventId, "real"), undefined);
    const derived = event({ provenanceClass: "derived" });
    assert.equal((await write(derived)).kind, "stored");
    assert.equal(await lookup(derived.eventId, "derived"), derived.payloadHash);
    assert.equal(await lookup(derived.eventId, "synthetic"), undefined);
  });

  // ------------------------- R-D: neither role reads the other family's data
  it("R-D cbdc_app cannot read an observed row's data or metadata", async () => {
    const e = event({ provenanceClass: "real", sourceId: "ecb.fx.reference" });
    assert.equal((await write(e)).kind, "stored");
    // Its own view withholds it.
    const throughView = await app.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "ObservationEventSynthetic" WHERE "eventId" = $1::uuid`, e.eventId);
    assert.equal(Number(throughView[0]!.n), 0);
    // The observed view and every base-table data column are denied outright.
    await assert.rejects(() => app.$queryRawUnsafe(`SELECT * FROM "ObservationEventObserved" LIMIT 1`));
    for (const column of ["eventId", "subject", "sourceId", "payloadHash", "envelope",
                          "provenanceClass", "sourceTimestamp", "insertedAt", "commitXid"]) {
      await assert.rejects(() => app.$queryRawUnsafe(`SELECT "${column}" FROM "ObservationEvent" LIMIT 1`),
        `cbdc_app must not read ${column}`);
    }
    // The narrow metadata exception, and its limit: unfiltered "seq" only.
    await app.$queryRawUnsafe(`SELECT "seq" FROM "ObservationEvent" LIMIT 1`);
    await assert.rejects(() => app.$queryRawUnsafe(
      `SELECT "seq" FROM "ObservationEvent" WHERE "eventId" IS NOT NULL`),
      "a predicate on another column is denied, so no filtered base-table read exists");
  });

  it("R-D the observed reader cannot read a synthetic row, the base table, or write", async () => {
    const e = event();
    assert.equal((await write(e)).kind, "stored");
    assert.equal(Number((await obs.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "ObservationEventObserved"`))[0]!.n), 0);
    await assert.rejects(() => obs.$queryRawUnsafe(`SELECT * FROM "ObservationEventSynthetic" LIMIT 1`));
    await assert.rejects(() => obs.$queryRawUnsafe(`SELECT "seq" FROM "ObservationEvent" LIMIT 1`));
    await assert.rejects(() => obs.$executeRawUnsafe(
      `UPDATE "ObservationEventObserved" SET "subject" = "subject" WHERE false`));
    await assert.rejects(() => obs.$executeRawUnsafe(`DELETE FROM "ObservationEventObserved" WHERE false`));
  });

  it("R-D an observed event fails closed when no observed reader is configured", async () => {
    // The lookup runs only on a conflict, so the event is stored first and then
    // retried: that retry is exactly the case that must not be guessed.
    const e = event({ provenanceClass: "real", sourceId: "ecb.fx.reference" });
    assert.equal((await write(e)).kind, "stored");
    await assert.rejects(
      () => persistEvent(app as unknown as RawSql, e, "payload_hash", syntheticOnlyLookup(app as unknown as RawSql)),
      /OBSERVED_READER_DATABASE_URL/,
      "guessing 'duplicate' would hide a cross-provenance collision",
    );
    // The retry stored nothing, and the first row is untouched.
    assert.equal(await rowCount(e.eventId), 1);
  });

  it("R-D a replay request mixing the two families is refused", () => {
    assert.equal(viewForClasses(undefined), "ObservationEventSynthetic");
    assert.equal(viewForClasses(["synthetic"]), "ObservationEventSynthetic");
    assert.equal(viewForClasses(["real", "derived"]), "ObservationEventObserved");
    assert.throws(() => viewForClasses(["synthetic", "real"]), /different roles/);
  });
});
