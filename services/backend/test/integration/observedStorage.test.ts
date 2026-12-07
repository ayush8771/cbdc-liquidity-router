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
import { createPublisher, createSubscribingConsumer } from "../../src/observations/publisher.js";
import { LATE_HORIZON_MS } from "../../src/observations/acceptance.js";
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
  // 24 h — after a weekend it is 48 h or more. **No horizon is passed here any
  // more:** finding F-1 is fixed, and `lateHorizonFor` gives this source its own
  // profile's 7 days, so the default path is what the tests exercise.
  /** The acceptance path with the observed opt-in on, as OBSERVED_INGEST=on sets it. */
  function acceptor() {
    return createAcceptor(app as unknown as RawSql, {
      duplicateLookup: lookup,
      allowObserved: true,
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
      duplicateLookup: lookup,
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
      duplicateLookup: lookup,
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

  it("replays and distributes the observed row on the observed reader's connection", async () => {
    // The grant of 5 December 2026 (PHASE3_34L_REPLAY_GRANT_PROPOSAL.md,
    // approved and applied in db-roles.sql) lets the observed reader record its
    // own replay position. It still reads through the observed view only, and
    // holds no privilege on the base table — V-10 and V-11 of
    // verify-db-roles.mjs assert that unchanged.
    const consumer = createSubscribingConsumer("observed", ["real"]);
    const publisher = createPublisher(obs as unknown as TxRunner, {
      consumerId: `test-observed-${randomUUID()}`,
      subscribers: [consumer],
    });
    // `register()` starts the position at the current watermark, so the
    // observation must be committed after it to fall inside the first window.
    await publisher.reader.register();

    const eventId = observedEventId();
    assert.ok(["accepted", "late"].includes((await acceptor().accept(makeObservedEvent({ eventId }))).kind));

    const pass = await publisher.runOnce();
    assert.equal(pass.kind, "published");
    if (pass.kind === "published") assert.equal(pass.advanced, true);
    assert.equal(consumer.applied(), 1);
    const current = consumer.current("EUR/USD");
    assert.equal(current?.eventId, eventId);
    // criterion 7 again, this time on the delivered row: unrounded, uncrossed.
    assert.equal((current!.envelope as { payload: { rate: string } }).payload.rate, CAPTURED_RATE);

    // Idempotency: the position was committed, so a second pass delivers nothing
    // and the consumer applies nothing twice.
    const second = await publisher.runOnce();
    assert.equal(second.kind, "empty");
    assert.equal(consumer.applied(), 1);
    assert.equal(consumer.counters().redelivered, undefined);
  });

  it("the observed reader's replay never carries a synthetic row", async () => {
    // Cross-family isolation on the distribution path, not only on the store:
    // both families exist, and the observed replay sees exactly one of them.
    const delivered: string[] = [];
    const publisher = createPublisher(obs as unknown as TxRunner, {
      consumerId: `test-observed-${randomUUID()}`,
      subscribers: [{
        id: "observed",
        accepts: ["real"],
        deliver: async (rows) => { delivered.push(...rows.map((r) => r.eventId)); },
      }],
    });
    await publisher.reader.register();

    const observedId = observedEventId();
    const syntheticId = observedEventId();
    assert.ok(["accepted", "late"].includes((await acceptor().accept(makeObservedEvent({ eventId: observedId }))).kind));
    const synthetic = createAcceptor(app as unknown as RawSql, { duplicateLookup: lookup });
    assert.ok(["accepted", "late"].includes((await synthetic.accept(makeEvent({ eventId: syntheticId }))).kind));

    await publisher.runOnce();
    assert.deepEqual(delivered, [observedId]);

    // The SQL class filter alone would also have excluded the synthetic row, so
    // the privilege is asserted as well: this connection cannot reach the
    // synthetic family by any route, filter or no filter.
    await assert.rejects(
      obs.$queryRawUnsafe(`SELECT 1 FROM "${SYNTHETIC_VIEW}" LIMIT 1`), /permission denied/i);
    await assert.rejects(
      obs.$queryRawUnsafe(`SELECT 1 FROM "ObservationEvent" LIMIT 1`), /permission denied/i);
  });

  it("an observed and a synthetic reader sharing a consumer id own different rows", async () => {
    // Without this the shared cursor table loses events rather than redelivering
    // them: one row, two different unread sets, and whichever family commits
    // first carries the other past rows it never read. The observed family's
    // durable key is namespaced (positionKeyFor), so the collision cannot form.
    const shared = `test-shared-${randomUUID()}`;
    const observed = createPublisher(obs as unknown as TxRunner, {
      consumerId: shared,
      subscribers: [{ id: "observed", accepts: ["real"], deliver: async () => {} }],
    });
    const synthetic = createPublisher(app as unknown as TxRunner, {
      consumerId: shared,
      subscribers: [{ id: "synthetic", accepts: ["synthetic"], deliver: async () => {} }],
    });
    assert.notEqual(observed.reader.positionKey, synthetic.reader.positionKey);
    assert.equal(synthetic.reader.positionKey, shared);
    await observed.reader.register();
    await synthetic.reader.register();

    // Two rows, so advancing one leaves the other exactly where it was.
    const rows = await owner.$queryRawUnsafe<{ consumerId: string }>(
      `SELECT "consumerId" FROM "ObservationConsumerPosition"
        WHERE "consumerId" = $1 OR "consumerId" = $2 ORDER BY "consumerId"`,
      observed.reader.positionKey, synthetic.reader.positionKey);
    assert.equal(rows.length, 2);

    const eventId = observedEventId();
    assert.ok(["accepted", "late"].includes((await acceptor().accept(makeObservedEvent({ eventId }))).kind));
    // The synthetic pass advances its own row; the observed row still delivers.
    await synthetic.runOnce();
    const delivered: string[] = [];
    const observedAgain = createPublisher(obs as unknown as TxRunner, {
      consumerId: shared,
      subscribers: [{
        id: "observed",
        accepts: ["real"],
        deliver: async (r) => { delivered.push(...r.map((x) => x.eventId)); },
      }],
    });
    const pass = await observedAgain.runOnce();
    assert.equal(pass.kind, "published");
    assert.deepEqual(delivered, [eventId]);
  });

  it("a position row written by one role carries no observation data", async () => {
    // The accepted residual of the grant is that both roles share the position
    // table, and this test shows it: the observed reader CAN read (and advance)
    // a cbdc_app consumer's row. What it cannot do is learn anything about an
    // observation from it — an opaque XID and a timestamp is all there is. That
    // the two FAMILIES cannot collide on one row is the test above.
    const consumerId = `test-synthetic-${randomUUID()}`;
    const appPublisher = createPublisher(app as unknown as TxRunner, {
      consumerId,
      subscribers: [{ id: "synthetic", accepts: ["synthetic"], deliver: async () => {} }],
    });
    await appPublisher.reader.register();
    const rows = await obs.$queryRawUnsafe<{ positionXid: string; updatedAt: Date }>(
      `SELECT "positionXid"::text AS "positionXid", "updatedAt"
         FROM "ObservationConsumerPosition" WHERE "consumerId" = $1`, consumerId);
    assert.equal(rows.length, 1);
    // All it carries is an opaque XID and a timestamp: no subject, rate,
    // source, hash or envelope, so the shared table moves nothing across the
    // AD11-D5 boundary.
    assert.match(rows[0]!.positionXid, /^\d+$/);
    // And the grant's three columns are all there is to read: a fourth would
    // mean the table had grown something that is not a position.
    const columns = await owner.$queryRawUnsafe<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'ObservationConsumerPosition' ORDER BY column_name`);
    assert.deepEqual(columns.map((c) => c.column_name), ["consumerId", "positionXid", "updatedAt"]);
  });

  // ---------------------------------- F-1 fixed: the per-source late horizon
  it("accepts a publication older than the synthetic 24 h horizon, as a weekend one is", async () => {
    // Monday's pass sees Friday's rate still current and Monday's arriving:
    // a lag of three days, which the synthetic horizon would refuse outright.
    const accept = acceptor();
    const current = observedEventId();
    assert.ok(["accepted", "late"].includes(
      (await accept.accept(makeObservedEvent({ eventId: current }))).kind));

    const weekend = observedEventId();
    const result = await accept.accept(makeObservedEvent({
      eventId: weekend,
      rate: "1.0795",
      sourceTimestamp: "2026-12-01T15:00:00.000Z",
    }));
    assert.equal(result.kind, "late");
    const rows = await owner.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "ObservationEvent" WHERE "eventId" = $1::uuid`, weekend);
    assert.equal(Number(rows[0]!.n), 1);
  });

  it("the same publication is refused under an explicitly passed synthetic horizon", async () => {
    // The other direction, so the wiring is proved rather than assumed: with
    // the 24 h figure the three-day-old publication is dropped and stored
    // nowhere, which is exactly what F-1 recorded.
    const accept = createAcceptor(app as unknown as RawSql, {
      duplicateLookup: lookup, allowObserved: true, horizonMs: LATE_HORIZON_MS,
    });
    assert.ok(["accepted", "late"].includes(
      (await accept.accept(makeObservedEvent({ eventId: observedEventId() }))).kind));
    const weekend = observedEventId();
    const result = await accept.accept(makeObservedEvent({
      eventId: weekend,
      rate: "1.0795",
      sourceTimestamp: "2026-12-01T15:00:00.000Z",
    }));
    assert.equal(result.kind, "late_outside_retention");
    const rows = await owner.$queryRawUnsafe<{ n: bigint }>(
      `SELECT count(*) AS n FROM "ObservationEvent" WHERE "eventId" = $1::uuid`, weekend);
    assert.equal(Number(rows[0]!.n), 0);
  });
});
