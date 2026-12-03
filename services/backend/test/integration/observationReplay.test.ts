// Phase 3.4-S1 acceptance tests (docs/PHASE3_34S_AUTHORIZATION.md v1.0 §4),
// against a real PostgreSQL. Skipped when DATABASE_URL is unset, like the other
// integration suites. Synthetic data only; no network, provider or transport.
//
// A1   concurrent writers, the lower sequence committing last
// A1b  sequence/XID inversion
// A2   window boundary on the injected clock, and resync
// A3   event_id idempotency, both conflict rules (P-4, per path)
// A3b  crash between delivery and position persistence
// A4   retention boundary: rows deleted, position itself expired
// A5   the injected clock is not a source of envelope timestamps
// A6   watermark stall detected and counted
// A8   replay order and current-value order are separate
// plus cursor concurrency: FOR UPDATE NOWAIT and the compare-and-set
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import {
  createReplayReader,
  persistEvent,
  REPLAY_WINDOW_MS,
  type NewObservationEvent,
  type TxRunner,
} from "../../src/observations/replayStore.js";

const DATABASE_URL = process.env.DATABASE_URL;

function event(subject: string, hash = "h1"): NewObservationEvent {
  return {
    eventId: randomUUID(),
    subject,
    sourceId: "synthetic-d24",
    payloadHash: hash,
    sourceTimestamp: new Date("2026-12-03T00:00:00.000Z"),
    envelope: { subject, usage: "display_only" },
  };
}

describe("Phase 3.4-S1 gap-safe replay", { skip: DATABASE_URL === undefined ? "DATABASE_URL unset" : false }, () => {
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
  });

  async function reader(id: string, now?: () => number, windowMs?: number) {
    const r = createReplayReader(db, { consumerId: id, now, windowMs });
    await r.register();
    return r;
  }

  it("A1: withholds a committed row whose lower-XID neighbour is still open, then delivers both", async () => {
    const r = await reader("a1");
    const a = event("EUR/USD");
    const b = event("EUR/USD");

    // Writer A opens a transaction, inserts (taking the lower seq and XID) and
    // stays open. Writer B then inserts and commits on another connection.
    let releaseA: () => void = () => {};
    const aDone = new Promise<void>((resolve) => (releaseA = resolve));
    const aTx = prisma.$transaction(async (tx) => {
      await persistEvent(tx as unknown as TxRunner, a);
      await aDone;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await persistEvent(db, b);

      const during = await r.read();
      assert.equal(during.kind, "empty", "B is committed but must be withheld while A is open");
    } finally {
      releaseA();
      await aTx;
    }

    const afterCommit = await r.read();
    assert.equal(afterCommit.kind, "delivered");
    if (afterCommit.kind !== "delivered") return;
    assert.deepEqual(
      afterCommit.rows.map((row) => row.eventId),
      [a.eventId, b.eventId],
      "both rows, once each, in (commitXid, seq) order",
    );
    assert.ok(await r.commitPosition(afterCommit.position, afterCommit.nextPosition));
    const drained = await r.read();
    assert.equal(drained.kind, "empty", "no redelivery once the position is advanced");
  });

  it("A1b: delivers a row whose seq is lower but whose commitXid is higher", async () => {
    const r = await reader("a1b");
    const early = event("GBP/PHP");
    const late = event("GBP/PHP");

    // Writer A reserves a sequence value before it has an XID, so it ends up
    // with the lower seq and the higher commitXid.
    let releaseA: () => void = () => {};
    const aDone = new Promise<void>((resolve) => (releaseA = resolve));
    const aTx = prisma.$transaction(async (tx) => {
      const [{ reserved }] = await (tx as unknown as TxRunner).$queryRawUnsafe<{ reserved: bigint }>(
        `SELECT nextval('"ObservationEvent_seq_seq"') AS reserved`,
      );
      await aDone;
      await (tx as unknown as TxRunner).$executeRawUnsafe(
        `INSERT INTO "ObservationEvent"
           ("seq", "eventId", "subject", "sourceId", "payloadHash", "sourceTimestamp", "envelope")
         VALUES ($1::bigint, $2::uuid, $3, $4, $5, $6::timestamptz, $7::jsonb)`,
        reserved.toString(),
        early.eventId,
        early.subject,
        early.sourceId,
        early.payloadHash,
        early.sourceTimestamp,
        JSON.stringify(early.envelope),
      );
    });
    let firstSeq: bigint;
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await persistEvent(db, late);

      const first = await r.read();
      assert.equal(first.kind, "delivered", "the higher-seq row is deliverable on its own");
      if (first.kind !== "delivered") throw new Error("unreachable");
      assert.deepEqual(first.rows.map((row) => row.eventId), [late.eventId]);
      firstSeq = first.rows[0]!.seq;
      assert.ok(await r.commitPosition(first.position, first.nextPosition));
    } finally {
      releaseA();
      await aTx;
    }

    const second = await r.read();
    assert.equal(second.kind, "delivered", "the lower-seq, higher-XID row is never skipped");
    if (second.kind !== "delivered") return;
    assert.deepEqual(second.rows.map((row) => row.eventId), [early.eventId]);
    assert.ok(second.rows[0]!.seq < firstSeq, "the inversion is real: lower seq delivered later");
  });

  it("A2: inside the window delivers everything; past it reports outside_window and does not advance", async () => {
    let clock = Date.parse("2026-12-03T12:00:00.000Z");
    const r = await reader("a2", () => clock, REPLAY_WINDOW_MS);
    const e = event("USD/INR");
    await persistEvent(db, e);
    await prisma.$executeRawUnsafe(
      `UPDATE "ObservationEvent" SET "insertedAt" = $1::timestamptz WHERE "eventId" = $2::uuid`,
      new Date(clock - 60 * 60 * 1000),
      e.eventId,
    );

    const inside = await r.read();
    assert.equal(inside.kind, "delivered", "one hour old is inside the 24 h window");

    clock += 25 * 60 * 60 * 1000; // injected, never a wall-clock wait
    const outside = await r.read();
    assert.equal(outside.kind, "outside_window");
    if (outside.kind !== "outside_window") return;
    assert.equal(outside.oldestUndeliveredAt?.getTime(), new Date(clock - 26 * 60 * 60 * 1000).getTime());

    const before = await prisma.$queryRawUnsafe<{ positionXid: string }>(
      `SELECT "positionXid"::text AS "positionXid" FROM "ObservationConsumerPosition" WHERE "consumerId" = 'a2'`,
    );
    assert.equal(before[0]!.positionXid, outside.position, "the position is not advanced");
  });

  it("A3: same event_id is a no-op; different content conflicts under the payload-hash rule only", async () => {
    const e = event("EUR/USD", "hash-a");
    assert.equal((await persistEvent(db, e, "payload_hash")).kind, "stored");
    assert.equal((await persistEvent(db, e, "payload_hash")).kind, "duplicate");

    const changed = { ...e, payloadHash: "hash-b" };
    assert.equal(
      (await persistEvent(db, changed, "payload_hash")).kind,
      "conflict",
      "general path: payload-hash inequality is a conflict",
    );
    assert.equal(
      (await persistEvent(db, changed, "event_id")).kind,
      "duplicate",
      "adapter path: one event_id is one event, content is not compared",
    );

    const stored = await prisma.$queryRawUnsafe<{ payloadHash: string; n: bigint }>(
      `SELECT "payloadHash", count(*) OVER () AS n FROM "ObservationEvent" WHERE "eventId" = $1::uuid`,
      e.eventId,
    );
    assert.equal(stored.length, 1);
    assert.equal(stored[0]!.payloadHash, "hash-a", "the first row is kept and never overwritten");
  });

  it("A3b: a crash between delivery and position persistence redelivers the window, with no second effect", async () => {
    const r = await reader("a3b");
    const e = event("GBP/PHP");
    await persistEvent(db, e);

    const first = await r.read();
    assert.equal(first.kind, "delivered");
    if (first.kind !== "delivered") return;
    // The consumer "crashes" here: the window was delivered, the position was not stored.

    const afterRestart = await createReplayReader(db, { consumerId: "a3b" }).read();
    assert.equal(afterRestart.kind, "delivered", "at-least-once: the window is redelivered");
    if (afterRestart.kind !== "delivered") return;
    assert.deepEqual(afterRestart.rows.map((row) => row.eventId), [e.eventId], "no row is lost");

    // The effect is idempotent, so the redelivery changes nothing downstream.
    assert.equal((await persistEvent(db, e)).kind, "duplicate");
  });

  it("A4: retention deleting the rows still reports outside_window, through the position's own age", async () => {
    let clock = Date.parse("2026-12-03T12:00:00.000Z");
    const r = await reader("a4", () => clock, REPLAY_WINDOW_MS);
    await persistEvent(db, event("USD/INR"));
    // Retention (cbdc_retention, not this slice) removes the rows; the consumer
    // must not be told it is caught up.
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationEvent"`);
    clock += 31 * 24 * 60 * 60 * 1000;

    const pass = await r.read();
    assert.equal(pass.kind, "outside_window");
    if (pass.kind !== "outside_window") return;
    assert.equal(pass.oldestUndeliveredAt, null, "no rows remain, and the answer is still not 'caught up'");
  });

  it("A5: the injected clock is not the source of any stored timestamp", async () => {
    const clock = () => Date.parse("1999-01-01T00:00:00.000Z");
    const r = await reader("a5", clock, REPLAY_WINDOW_MS);
    const e = event("EUR/USD");
    await persistEvent(db, e);
    const [row] = await prisma.$queryRawUnsafe<{ insertedAt: Date; sourceTimestamp: Date }>(
      `SELECT "insertedAt", "sourceTimestamp" FROM "ObservationEvent" WHERE "eventId" = $1::uuid`,
      e.eventId,
    );
    assert.ok(row!.insertedAt.getTime() > clock(), "insertedAt comes from the database, not the injected clock");
    assert.equal(row!.sourceTimestamp.getTime(), e.sourceTimestamp!.getTime(), "envelope timestamp unchanged");
    // The injected clock only decides the window. Against a 1999 clock nothing
    // stored is expired, so the row is simply delivered.
    assert.equal((await r.read()).kind, "delivered");
  });

  it("A6: a watermark stall is counted, not silently absorbed", async () => {
    const r = await reader("a6");
    // A stall is observable only when a committed row is withheld behind an open
    // lower-XID writer: an uncommitted row is invisible and cannot be counted.
    let release: () => void = () => {};
    const done = new Promise<void>((resolve) => (release = resolve));
    const open = prisma.$transaction(async (t) => {
      await persistEvent(t as unknown as TxRunner, event("EUR/USD"));
      await done;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await persistEvent(db, event("GBP/PHP"));

      const stalled = await r.read();
      assert.equal(stalled.kind, "empty");
      assert.equal(r.counters().watermarkStalls, 1, "a committed row exists but nothing is deliverable");
      assert.ok(r.counters().lastStallAgeMs >= 0);
    } finally {
      release();
      await open;
    }
    assert.equal((await r.read()).kind, "delivered");
  });

  it("A8: replay order is (commitXid, seq); the current value is still decided by source_timestamp", async () => {
    const r = await reader("a8");
    const older = { ...event("EUR/USD"), sourceTimestamp: new Date("2026-12-03T00:00:02.000Z") };
    const newer = { ...event("EUR/USD"), sourceTimestamp: new Date("2026-12-03T00:00:01.000Z") };
    await persistEvent(db, older);
    await persistEvent(db, newer);

    const pass = await r.read();
    assert.equal(pass.kind, "delivered");
    if (pass.kind !== "delivered") return;
    assert.deepEqual(
      pass.rows.map((row) => row.eventId),
      [older.eventId, newer.eventId],
      "replay order follows storage, not source_timestamp",
    );
    assert.ok(
      pass.rows[0]!.sourceTimestamp!.getTime() > pass.rows[1]!.sourceTimestamp!.getTime(),
      "so the two orders really do differ",
    );
  });

  it("cursor concurrency: a second concurrent pass is busy, and a stale advance is refused", async () => {
    const r = await reader("cursor");
    await persistEvent(db, event("USD/INR"));

    // Another pass holds the cursor row: FOR UPDATE NOWAIT makes this one busy.
    let release: () => void = () => {};
    const done = new Promise<void>((resolve) => (release = resolve));
    const holder = prisma.$transaction(async (tx) => {
      await (tx as unknown as TxRunner).$queryRawUnsafe(
        `SELECT "positionXid"::text FROM "ObservationConsumerPosition" WHERE "consumerId" = 'cursor' FOR UPDATE`,
      );
      await done;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      assert.equal((await r.read()).kind, "busy");
      assert.equal(r.counters().busy, 1);
    } finally {
      release();
      await holder;
    }

    const pass = await r.read();
    assert.equal(pass.kind, "delivered");
    if (pass.kind !== "delivered") return;
    assert.ok(await r.commitPosition(pass.position, pass.nextPosition), "the first advance wins");
    assert.equal(
      await r.commitPosition(pass.position, pass.nextPosition),
      false,
      "a second advance from the same expected value is refused, so the cursor cannot move backwards",
    );
    assert.equal(r.counters().cursorConflicts, 1);
  });
});
