// Phase 3.4-S4 Parts A and B (docs/PHASE3_34S4_MIGRATION_PROPOSAL.md): the
// durable handoff cursor, the SQL-level provenance filter and missing-offset
// detection. Synthetic data only; the handoff producer here is a stub `fetch`,
// so no process and no network is involved. Skipped without DATABASE_URL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { createAcceptor } from "../../src/observations/acceptance.js";
import { createHandoffClient } from "../../src/observations/handoffClient.js";
import { createPublisher, createSubscribingConsumer } from "../../src/observations/publisher.js";
import {
  createHandoffCursor,
  createReplayReader,
  persistEvent,
  type NewObservationEvent,
  type TxRunner,
} from "../../src/observations/replayStore.js";
import { e2eGate } from "../helpers/e2eGate.js";
import { iso, makeEvent } from "../helpers/observations.js";

const DATABASE_URL = process.env.DATABASE_URL;
const T0 = Date.parse("2026-11-24T10:00:00.000Z");

/** A page in the /v2/events shape, served by a stub producer. */
function page(events: Array<Record<string, unknown>>, after_: number, positions?: number[]) {
  const offsets = positions ?? events.map((_e, i) => after_ + i + 1);
  return {
    protocol_version: "2.0",
    instance_id: "11111111-1111-4111-8111-111111111111",
    source_id: "synthetic.fx",
    position: { after: after_, next: offsets.length === 0 ? after_ : offsets[offsets.length - 1]! },
    events,
    positions: offsets,
  };
}

function producer(pages: (position: number) => ReturnType<typeof page>): typeof fetch {
  return (async (url: string | URL) => {
    const asked = Number(new URL(String(url)).searchParams.get("after") ?? "0");
    return new Response(JSON.stringify(pages(asked)), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
}

describe("Phase 3.4-S4 durable cursor and SQL provenance isolation", {
  skip: e2eGate(DATABASE_URL === undefined ? "DATABASE_URL is unset" : false),
}, () => {
  let prisma: PrismaClient;
  let db: TxRunner;

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL! } } });
    db = prisma as unknown as TxRunner;
    await prisma.$connect();
  });

  after(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationEvent"`);
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationConsumerPosition"`);
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationHandoffCursor"`);
  });

  // ------------------------------------------------- Part A: durable cursor

  it("the cursor is written only after acceptance, and a restart resumes from it", async () => {
    const acceptor = createAcceptor(db);
    const cursor = createHandoffCursor(db, "synthetic.fx");
    const events = [0, 1, 2].map((i) => makeEvent({ sourceTimestamp: iso(T0 + i * 1000) }));
    const client = createHandoffClient({
      url: "http://producer.invalid",
      acceptor,
      cursor,
      fetchImpl: producer((position) => page(position === 0 ? events : [], position)),
    });

    await client.start();
    assert.equal(client.position(), 0, "no stored cursor yet");
    const first = await client.runOnce();
    assert.equal(first.kind, "delivered");
    assert.equal(client.position(), 3);
    assert.deepEqual(await cursor.load(), {
      position: 3,
      instanceId: "11111111-1111-4111-8111-111111111111",
    });

    // The restart: a brand-new client resumes from the stored position and is
    // offered nothing, so it re-accepts nothing.
    const restarted = createHandoffClient({
      url: "http://producer.invalid",
      acceptor: createAcceptor(db),
      cursor: createHandoffCursor(db, "synthetic.fx"),
      fetchImpl: producer((position) => page(position === 0 ? events : [], position)),
    });
    await restarted.start();
    assert.equal(restarted.position(), 3, "the position survived the restart");
    assert.equal((await restarted.runOnce()).kind, "empty");
    assert.equal(restarted.counters().received, 0, "nothing was re-read");
  });

  it("a crash before the cursor write redelivers the page, and the second run is a no-op", async () => {
    const acceptor = createAcceptor(db);
    const events = [makeEvent({ sourceTimestamp: iso(T0) })];
    const serve = producer((position) => page(position === 0 ? events : [], position));

    // The crash: the events are committed but the cursor is never written,
    // which is what a client without a cursor handle leaves behind.
    const crashing = createHandoffClient({ url: "http://p.invalid", acceptor, fetchImpl: serve });
    await crashing.runOnce();
    assert.equal(acceptor.counters()["stored"], 1);
    assert.deepEqual(await createHandoffCursor(db, "synthetic.fx").load(), { position: 0, instanceId: "" });

    // The restart reads position 0, is offered the same page, and stores nothing
    // a second time: the row is already there under the same event_id.
    const resumed = createHandoffClient({
      url: "http://p.invalid",
      acceptor,
      cursor: createHandoffCursor(db, "synthetic.fx"),
      fetchImpl: serve,
    });
    await resumed.start();
    assert.equal(resumed.position(), 0);
    await resumed.runOnce();
    assert.equal(resumed.counters().duplicates, 1, "redelivery, absorbed by event_id");
    assert.equal(resumed.counters().accepted, 0);
    assert.equal((await createHandoffCursor(db, "synthetic.fx").load()).position, 1);
    const rows = await prisma.$queryRawUnsafe<{ n: bigint }>(`SELECT count(*) AS n FROM "ObservationEvent"`);
    assert.equal(Number(rows[0]!.n), 1, "the event is stored exactly once");
  });

  it("the cursor advance is a compare-and-set, so it cannot move backwards", async () => {
    const cursor = createHandoffCursor(db, "synthetic.fx");
    assert.equal(await cursor.commit(0, 10, "i-1"), true);
    assert.equal(await cursor.commit(0, 5, "i-2"), false, "a stale expected value is refused");
    assert.equal((await cursor.load()).position, 10);
    assert.equal(await cursor.commit(10, 20, "i-1"), true);
    assert.equal(await cursor.commit(10, 15, "i-1"), false);
    assert.equal((await cursor.load()).position, 20);
  });

  it("a second worker's advance is refused and the page is not acknowledged", async () => {
    const acceptor = createAcceptor(db);
    const cursor = createHandoffCursor(db, "synthetic.fx");
    await cursor.commit(0, 7, "i-other");
    const client = createHandoffClient({
      url: "http://p.invalid",
      acceptor,
      cursor,
      fetchImpl: producer((position) => page([makeEvent({ sourceTimestamp: iso(T0) })], position)),
    });
    // The client starts at 7, reads a page, and meanwhile another worker moves
    // the stored cursor on.
    await client.start();
    await cursor.commit(7, 99, "i-other");
    const outcome = await client.runOnce();
    assert.equal(outcome.kind, "delivered");
    if (outcome.kind === "delivered") assert.equal(outcome.acknowledged, false);
    assert.equal(client.counters().cursorConflicts, 1);
    assert.equal(client.position(), 7, "the client did not force the value");
  });

  // ------------------------------------------------- missing spool offsets

  it("a page with a missing offset is refused and counted, and nothing is accepted", async () => {
    const acceptor = createAcceptor(db);
    const events = [0, 1, 2].map((i) => makeEvent({ sourceTimestamp: iso(T0 + i * 1000) }));
    const client = createHandoffClient({
      url: "http://p.invalid",
      acceptor,
      cursor: createHandoffCursor(db, "synthetic.fx"),
      // Positions 1, 2, 4: offset 3 is missing.
      fetchImpl: producer((position) => page(events, position, [1, 2, 4])),
    });
    await client.start();
    assert.deepEqual(await client.runOnce(), { kind: "refused", reason: "position_gap" });
    assert.equal(client.counters().positionGaps, 1);
    assert.equal(client.counters().received, 0, "a page with a hole is not accepted");
    assert.equal(client.position(), 0);
    assert.deepEqual(acceptor.counters(), {});

    // A whole page from the same producer is accepted.
    const whole = createHandoffClient({
      url: "http://p.invalid",
      acceptor,
      cursor: createHandoffCursor(db, "synthetic.fx"),
      fetchImpl: producer((position) => page(position === 0 ? events : [], position)),
    });
    await whole.start();
    assert.equal((await whole.runOnce()).kind, "delivered");
    assert.equal(whole.counters().positionGaps, 0);
  });

  it("a page starting above `after` + 1 is accepted: the gap is an acknowledged prefix", async () => {
    // What a consumer sees when an earlier one acknowledged positions 1 to 9 and
    // the producer discarded them: the oldest surviving entry is 10, and that is
    // not a hole. Only a hole INSIDE the page is a gap.
    const client = createHandoffClient({
      url: "http://p.invalid",
      acceptor: createAcceptor(db),
      cursor: createHandoffCursor(db, "synthetic.fx"),
      fetchImpl: producer((position) =>
        position === 0
          ? page([makeEvent({ sourceTimestamp: iso(T0) }), makeEvent({ sourceTimestamp: iso(T0 + 1000) })], 0, [10, 11])
          : page([], position)),
    });
    await client.start();
    const outcome = await client.runOnce();
    assert.equal(outcome.kind, "delivered");
    assert.equal(client.counters().positionGaps, 0);
    assert.equal(client.position(), 11);
  });

  it("a page whose first position is not above `after` is refused", async () => {
    const client = createHandoffClient({
      url: "http://p.invalid",
      acceptor: createAcceptor(db),
      fetchImpl: producer((position) => page([makeEvent()], position, [position])),
    });
    assert.deepEqual(await client.runOnce(), { kind: "refused", reason: "position" });
  });

  it("a positions array that does not match the events is refused", async () => {
    const client = createHandoffClient({
      url: "http://p.invalid",
      acceptor: createAcceptor(db),
      fetchImpl: producer((position) => {
        const body = page([makeEvent()], position);
        return { ...body, positions: [] } as unknown as ReturnType<typeof page>;
      }),
    });
    assert.deepEqual(await client.runOnce(), { kind: "refused", reason: "body_shape" });
  });

  // ------------------------------------------- Part B: SQL provenance filter

  it("an observed-only reader's window is narrowed in SQL, not after the read", async () => {
    const stored: NewObservationEvent[] = [
      { eventId: randomUUID(), subject: "USD/INR", sourceId: "s", payloadHash: "h1",
        sourceTimestamp: new Date(T0), envelope: { provenance_class: "synthetic" }, provenanceClass: "synthetic" },
      { eventId: randomUUID(), subject: "EUR/USD", sourceId: "s", payloadHash: "h2",
        sourceTimestamp: new Date(T0), envelope: { provenance_class: "real" }, provenanceClass: "real" },
    ];
    for (const event of stored) assert.equal((await persistEvent(db, event)).kind, "stored");

    const observed = createReplayReader(db, { consumerId: "obs", provenance: ["real", "derived"] });
    await observed.register();
    // An observed reader's durable row is namespaced by its family (3.4-L
    // positionKeyFor), so the rewind must name the key, not the consumer id.
    await prisma.$executeRawUnsafe(
      `UPDATE "ObservationConsumerPosition" SET "positionXid" = '0'::xid8 WHERE "consumerId" = $1`,
      observed.positionKey,
    );
    const pass = await observed.read();
    assert.equal(pass.kind, "delivered");
    if (pass.kind !== "delivered") return;
    assert.equal(pass.rows.length, 1, "the synthetic row was never read");
    assert.equal(pass.rows[0]!.eventId, stored[1]!.eventId);

    // The column carries the class, and the CHECK constraint bounds it.
    const classes = await prisma.$queryRawUnsafe<{ provenanceClass: string }>(
      `SELECT DISTINCT "provenanceClass" FROM "ObservationEvent" ORDER BY "provenanceClass"`,
    );
    assert.deepEqual(classes.map((row) => row.provenanceClass), ["real", "synthetic"]);
    await assert.rejects(
      prisma.$executeRawUnsafe(
        `INSERT INTO "ObservationEvent" ("eventId","subject","sourceId","payloadHash","envelope","provenanceClass")
         VALUES (gen_random_uuid(), 's', 's', 'h', '{}'::jsonb, 'invented')`,
      ),
      /provenanceClass_check/,
      "a class outside AD-4's four cannot be stored",
    );
  });

  it("the publisher narrows the read to the union of its subscribers' classes", async () => {
    const syntheticEvent = makeEvent({ sourceTimestamp: iso(T0) });
    const observedRow: NewObservationEvent = {
      eventId: randomUUID(), subject: "EUR/USD", sourceId: "s", payloadHash: "h",
      sourceTimestamp: new Date(T0), envelope: { provenance_class: "real" }, provenanceClass: "real",
    };
    await createAcceptor(db).accept(syntheticEvent);
    await persistEvent(db, observedRow);

    const observedOnly = createSubscribingConsumer("obs-only", ["real", "derived"]);
    const publisher = createPublisher(db, { consumerId: "pub-obs", subscribers: [observedOnly] });
    await publisher.reader.register();
    await prisma.$executeRawUnsafe(
      `UPDATE "ObservationConsumerPosition" SET "positionXid" = '0'::xid8 WHERE "consumerId" = $1`,
      publisher.reader.positionKey,
    );
    const pass = await publisher.runOnce();
    assert.equal(pass.kind, "published");
    if (pass.kind === "published") assert.equal(pass.rows, 1, "only the observed row was read");
    assert.deepEqual(publisher.counters().byProvenance, { real: 1 });
    assert.equal(observedOnly.applied(), 1);
    assert.equal(observedOnly.counters()["applied.synthetic"], undefined);
  });
});
