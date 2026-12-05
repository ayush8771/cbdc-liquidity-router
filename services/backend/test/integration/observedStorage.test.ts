// Phase 3.4-L: the captured real observation stored, and provenance isolation
// proved live. Authorized by docs/PHASE3_34L_AUTHORIZATION.md §2 S2, acceptance
// criteria 1, 3, 4, 5 and 6.
//
// Three connections, because the property under test is a privilege boundary:
//   DATABASE_URL                     the owner: fixtures and cleanup only
//   CBDC_APP_DATABASE_URL            cbdc_app: the writer, synthetic reader
//   CBDC_OBS_READER_DATABASE_URL     cbdc_obs_reader_observed: read-only
//
// **No provider request is made.** The value is the captured G-9 response,
// reconstructed and verified against its recorded SHA-256 (see
// test/helpers/ecbFixture.ts). No adapter, no transport and no network exists
// on this path (D-16, D-17).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { createAcceptor } from "../../src/observations/acceptance.js";
import {
  OBSERVED_VIEW,
  SYNTHETIC_VIEW,
  persistEvent,
  provenanceAwareLookup,
  viewForClasses,
  type RawSql,
  type TxRunner,
} from "../../src/observations/replayStore.js";
import { createPublisher } from "../../src/observations/publisher.js";
import { ECB_PROFILE } from "../../src/observations/constants.js";
import { e2eGate } from "../helpers/e2eGate.js";
import { makeEvent } from "../helpers/observations.js";
import { CAPTURED_RATE, ECB_SOURCE_ID, makeObservedEvent } from "../helpers/ecbFixture.js";

const DATABASE_URL = process.env.DATABASE_URL;
const APP_URL = process.env.CBDC_APP_DATABASE_URL;
const OBS_URL = process.env.CBDC_OBS_READER_DATABASE_URL;

const missing =
  DATABASE_URL === undefined ? "DATABASE_URL is unset"
  : APP_URL === undefined ? "CBDC_APP_DATABASE_URL is unset"
  : OBS_URL === undefined ? "CBDC_OBS_READER_DATABASE_URL is unset"
  : false;

function observedEventId(): string {
  return randomUUID();
}

describe("Phase 3.4-L observed storage and isolation", { skip: e2eGate(missing) }, () => {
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
    // The owner deletes; no application role may.
    await owner.$executeRawUnsafe(`DELETE FROM "ObservationEvent"`);
  });

  // A DAILY published rate is routinely older than the 3.4-S late horizon of
  // 24 h — after a weekend it is 48 h or more — so with the default horizon the
  // captured observation is dropped as `late_outside_retention` and never
  // stored. The horizon here is the ECB profile's own
  // `unavailable_after_ms` (7 days), which is the figure that matches this
  // source. Wiring a PER-SOURCE horizon in the service is NOT done in this
  // slice: it is recorded as a finding, because `profileFor` has no production
  // caller yet and choosing the horizon is a tuning decision, not a defect fix.
  const OBSERVED_HORIZON_MS = ECB_PROFILE.unavailable_after_ms as number;

  /** The acceptance path with the observed opt-in on, as OBSERVED_INGEST=on sets it. */
  function acceptor() {
    return createAcceptor(app as unknown as RawSql, {
      duplicateLookup: lookup,
      allowObserved: true,
      horizonMs: OBSERVED_HORIZON_MS,
    });
  }

  // ------------------------------------------------------- criterion 1: storage
  it("stores the captured real observation through the acceptance path", async () => {
    const eventId = observedEventId();
    const result = await acceptor().accept(makeObservedEvent({ eventId }));
    // "accepted" is a store; "late" is also a store, for an older publication.
    assert.ok(result.kind === "accepted" || result.kind === "late",
              `expected a store, got ${result.kind}`);

    // The owner can see exactly one row, with the real class and the figure.
    const rows = await owner.$queryRawUnsafe<{
      provenanceClass: string; sourceId: string; subject: string; envelope: unknown;
    }>(
      `SELECT "provenanceClass", "sourceId", "subject", "envelope"
         FROM "ObservationEvent" WHERE "eventId" = $1::uuid`,
      eventId,
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.provenanceClass, "real");
    assert.equal(rows[0]!.sourceId, ECB_SOURCE_ID);
    assert.equal(rows[0]!.subject, "EUR/USD");
    const envelope = rows[0]!.envelope as { payload: { rate: string } };
    // criterion 7: byte-identical, end to end.
    assert.equal(envelope.payload.rate, CAPTURED_RATE);
  });

  it("refuses the same envelope with the opt-in off, and stores nothing", async () => {
    const eventId = observedEventId();
    const off = createAcceptor(app as unknown as RawSql, {
      duplicateLookup: lookup, horizonMs: OBSERVED_HORIZON_MS,
    });
    const result = await off.accept(makeObservedEvent({ eventId }));
    assert.equal(result.kind, "refused");
    if (result.kind === "refused") assert.equal(result.reason, "not_synthetic");
    const rows = await owner.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "ObservationEvent" WHERE "eventId" = $1::uuid`, eventId);
    assert.equal(Number(rows[0]!.n), 0);
  });

  // ------------------------------------------- criterion 3: isolation by privilege
  it("the stored real row is unreadable on cbdc_app and readable on the observed reader", async () => {
    const eventId = observedEventId();
    assert.ok(["accepted", "late"].includes((await acceptor().accept(makeObservedEvent({ eventId }))).kind));

    // cbdc_app's own view does not contain it: the view, not a predicate.
    const viaApp = await app.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "${SYNTHETIC_VIEW}" WHERE "eventId" = $1::uuid`, eventId);
    assert.equal(Number(viaApp[0]!.n), 0);

    // And it cannot reach the base table at all: a column privilege covers the
    // WHERE clause too, so even a filtered count is denied.
    await assert.rejects(
      app.$queryRawUnsafe(
        `SELECT count(*) FROM "ObservationEvent" WHERE "eventId" = $1::uuid`, eventId),
      /permission denied/i,
    );

    // The observed reader sees it, with the captured figure.
    const viaObs = await obs.$queryRawUnsafe<{ envelope: unknown; provenanceClass: string }>(
      `SELECT "envelope", "provenanceClass" FROM "${OBSERVED_VIEW}" WHERE "eventId" = $1::uuid`,
      eventId,
    );
    assert.equal(viaObs.length, 1);
    assert.equal(viaObs[0]!.provenanceClass, "real");
    assert.equal((viaObs[0]!.envelope as { payload: { rate: string } }).payload.rate, CAPTURED_RATE);
  });

  it("the observed reader cannot see a synthetic row, and holds no write privilege", async () => {
    const eventId = observedEventId();
    const synthetic = createAcceptor(app as unknown as RawSql, {
      duplicateLookup: lookup, horizonMs: OBSERVED_HORIZON_MS,
    });
    assert.ok(["accepted", "late"].includes((await synthetic.accept(makeEvent({ eventId }))).kind));

    const viaObs = await obs.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "${OBSERVED_VIEW}" WHERE "eventId" = $1::uuid`, eventId);
    assert.equal(Number(viaObs[0]!.n), 0);

    // Read-only, asserted rather than assumed.
    await assert.rejects(
      obs.$executeRawUnsafe(`DELETE FROM "${OBSERVED_VIEW}" WHERE "eventId" = $1::uuid`, eventId),
      /permission denied/i,
    );
  });

  it("a cross-provenance event_id collision is a conflict, never a duplicate", async () => {
    // The whole point of the corrected lookup: a real row and a synthetic
    // event sharing an event_id must not be reported as the same observation.
    const eventId = observedEventId();
    assert.ok(["accepted", "late"].includes((await acceptor().accept(makeObservedEvent({ eventId }))).kind));
    const second = await acceptor().accept(makeEvent({ eventId }));
    assert.equal(second.kind, "conflict");
  });

  it("a real retry is a duplicate, classified on the observed reader", async () => {
    const eventId = observedEventId();
    assert.ok(["accepted", "late"].includes((await acceptor().accept(makeObservedEvent({ eventId }))).kind));
    assert.equal((await acceptor().accept(makeObservedEvent({ eventId }))).kind, "duplicate");
  });

  it("fails closed when no observed reader is configured", async () => {
    // syntheticOnlyLookup is the default: without the observed reader an
    // observed event cannot be classified, and guessing would hide a collision.
    const eventId = observedEventId();
    assert.ok(["accepted", "late"].includes((await acceptor().accept(makeObservedEvent({ eventId }))).kind));
    await assert.rejects(
      persistEvent(
        app as unknown as RawSql,
        {
          eventId,
          subject: "EUR/USD",
          sourceId: ECB_SOURCE_ID,
          payloadHash: "b".repeat(64),
          sourceTimestamp: new Date("2026-12-04T15:00:00.000Z"),
          envelope: { usage: "display_only" },
          provenanceClass: "real",
        },
        "payload_hash",
      ),
      /no observed-family reader is configured/,
    );
  });

  // ------------------------------------------- criterion 6: quarantine preserved
  it("refuses a quarantined real observation and stores nothing", async () => {
    // AD-12 §6.2 leaves the fx_rate release [OPEN]: it is withheld, and there
    // is no release path to exercise.
    const eventId = observedEventId();
    const result = await acceptor().accept(
      makeObservedEvent({ eventId, status: "quarantined", reasons: ["VALUE_OUT_OF_RANGE"] }),
    );
    assert.equal(result.kind, "refused");
    if (result.kind === "refused") assert.equal(result.reason, "not_validated");
    const rows = await owner.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "ObservationEvent" WHERE "eventId" = $1::uuid`, eventId);
    assert.equal(Number(rows[0]!.n), 0);
  });

  // --------------------------------------- criteria 4 and 5: replay, and its limit
  it("a mixed-family replay request is refused, not half-served", () => {
    assert.throws(() => viewForClasses(["real", "synthetic"]), /cannot mix observed and synthetic/);
    assert.equal(viewForClasses(["real"]), OBSERVED_VIEW);
    assert.equal(viewForClasses(["synthetic"]), SYNTHETIC_VIEW);
    assert.equal(viewForClasses(undefined), SYNTHETIC_VIEW);
  });

  it("a replay on cbdc_app cannot see the observed row at all", async () => {
    const eventId = observedEventId();
    assert.ok(["accepted", "late"].includes((await acceptor().accept(makeObservedEvent({ eventId }))).kind));

    const delivered: string[] = [];
    const publisher = createPublisher(app as unknown as TxRunner, {
      consumerId: `test-synthetic-${randomUUID()}`,
      subscribers: [{
        id: "synthetic",
        accepts: ["synthetic"],
        deliver: async (rows) => { delivered.push(...rows.map((r) => r.eventId)); },
      }],
    });
    // The durable position must exist before a pass; cbdc_app may create it,
    // which is exactly the privilege the observed reader lacks.
    await publisher.reader.register();
    await publisher.runOnce();
    assert.equal(delivered.includes(eventId), false);
  });

  it("DOCUMENTED LIMIT: observed replay is blocked by privilege, and the refusal is proved", async () => {
    // The replay reader records its position in "ObservationConsumerPosition".
    // cbdc_obs_reader_observed holds SELECT on one view and nothing else, so a
    // replay of the observed family CANNOT run on the role that is allowed to
    // read it. Closing this needs a minimal, owner-granted privilege, derived
    // in docs/PHASE3_34L_REPLAY_GRANT_PROPOSAL.md and NOT applied here.
    //
    // This asserts the blocker rather than describing it, so the day the grant
    // is applied this test fails and must be replaced by the real replay.
    await assert.rejects(
      obs.$queryRawUnsafe(
        `INSERT INTO "ObservationConsumerPosition" ("consumerId", "positionXid")
         VALUES ($1, pg_current_xact_id())`,
        `test-observed-${randomUUID()}`,
      ),
      /permission denied/i,
    );
  });
});
