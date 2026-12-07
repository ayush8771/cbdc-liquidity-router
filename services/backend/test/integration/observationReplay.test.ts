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
// A7   replay load does not affect routing or Phase 2 records
// plus cursor concurrency: FOR UPDATE NOWAIT and the compare-and-set
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../../src/app.js";
import type { DevUser } from "../../src/config/devTokens.js";
import { createInferenceClient, type InferenceRequest, type JsonObject } from "../../src/inferenceClient/client.js";
import { e2eGate } from "../helpers/e2eGate.js";
import { newToken, sha256Hex } from "../helpers/devTokens.js";
import { silentLogger, startServer } from "../helpers/server.js";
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

describe("Phase 3.4-S1 gap-safe replay", { skip: e2eGate(DATABASE_URL === undefined ? "DATABASE_URL is unset" : false) }, () => {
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

  // Phase 3.6-S test-only correction, authorized by the project owner on
  // 4 December 2026 (docs/PHASE3_36S_VERIFICATION.md §4.5 option (a)).
  //
  // WHAT WAS WRONG. The earlier version reserved the sequence value with
  // `nextval` INSIDE an open transaction that then parked, on the stated
  // premise that "writer A reserves a sequence value before it has an XID".
  // That premise is false: `nextval` assigns a real transaction id exactly when
  // it WAL-logs the sequence — the first call on a fresh sequence, after each
  // SEQ_LOG_VALS block, and after a checkpoint — and takes none for the cached
  // calls in between. When it did take one, the parked writer pinned
  // `pg_snapshot_xmin(pg_current_snapshot())` below the committed row's
  // `commitXid`, so the reader CORRECTLY withheld that row and the first
  // assertion failed with `empty`. Measured in that record §4.3: XID 783
  // assigned on a fresh sequence, `NONE` on the two calls after it. The result
  // was a test that flipped between pass and fail with no code change, and it
  // made the `phase34-handoff-e2e` job need a rerun at two commits.
  //
  // THE CORRECTION. The reservation now happens in its own COMMITTED
  // statement, so whatever XID it takes is released at once and no transaction
  // is in flight during the first read. Writer A then inserts at the reserved
  // value AFTER the first read, so it still commits with the higher XID.
  //
  // NOTHING IS WEAKENED, AND NOTHING IS RETRIED. The inversion is still built
  // and still asserted, both original assertions stand verbatim, and two new
  // ones are added: the reservation really does leave a gap below the
  // committed row, and no transaction holds an XID when the first read runs.
  // Those are the preconditions the old version assumed; asserting them is why
  // a future regression fails with its own reason instead of a bare `empty`.
  // There is no retry, no tolerance window and no skip: if a precondition does
  // not hold, the test fails and says which one.
  it("A1b: delivers a row whose seq is lower but whose commitXid is higher", async () => {
    const r = await reader("a1b");
    const early = event("GBP/PHP");
    const late = event("GBP/PHP");

    // Reserve the lower seq in a committed statement of its own. A sequence is
    // non-transactional, so the value is consumed whether or not any row ever
    // uses it: this leaves a permanent gap at `reserved` that writer A fills
    // later, which is exactly the inversion under test.
    const [{ reserved }] = await prisma.$queryRawUnsafe<{ reserved: bigint }>(
      `SELECT nextval('"ObservationEvent_seq_seq"') AS reserved`,
    );

    // Precondition 1: no transaction anywhere holds an XID, so the row writer B
    // is about to commit cannot be withheld by the watermark. This is the
    // condition the old version got wrong.
    const [{ pinned }] = await prisma.$queryRawUnsafe<{ pinned: string }>(
      `SELECT coalesce(
         (SELECT count(*)::text FROM pg_stat_activity WHERE backend_xid IS NOT NULL), '0') AS pinned`,
    );
    assert.equal(pinned, "0", "precondition: no in-flight XID may pin the watermark below writer B's row");

    // Writer B commits at the NEXT sequence value, so it sits above the gap.
    await persistEvent(db, late);

    // Precondition 2: the gap is real, so the row delivered first is genuinely
    // the higher-seq one.
    const first = await r.read();
    assert.equal(first.kind, "delivered", "the higher-seq row is deliverable on its own");
    if (first.kind !== "delivered") throw new Error("unreachable");
    assert.deepEqual(first.rows.map((row) => row.eventId), [late.eventId]);
    const firstSeq = first.rows[0]!.seq;
    assert.ok(reserved < firstSeq, "precondition: the reservation must sit below the committed row's seq");
    assert.ok(await r.commitPosition(first.position, first.nextPosition));

    // Writer A now fills the gap, committing with a HIGHER XID than B even
    // though its seq is lower. The position has already advanced past B, so a
    // reader that ordered by seq alone would skip this row for ever.
    await prisma.$executeRawUnsafe(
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

// ------------------------------------------------------------------------ A7
// AD-6 non-interference T-1, T-2 (AD-3 H-7) for the *replay* path. The S1
// suite above covered the reader's own behaviour; the ten tests it ran did not
// include A7, whose focused coverage this block adds. The in-memory D-24 path's
// T-1/T-2 are tested in test/unit/observationIsolation.test.ts; replay load is
// a different load, so it gets its own check.
describe("A7: replay load does not affect routing or Phase 2 records (AD-6 T-1, T-2)", {
  skip: e2eGate(DATABASE_URL === undefined ? "DATABASE_URL is unset" : false),
}, () => {
  const token = newToken();
  const users: DevUser[] = [
    { userId: "u-analyst-a7", email: "analyst@example.test", role: "analyst", tokenSha256: sha256Hex(token) },
  ];
  const STATE_PATH = "/api/v1/state?corridor=GBR-%3EPHL&mode=historicalReplay&date=2024-06-14";
  let prisma: PrismaClient;
  let db: TxRunner;

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL! } } });
    db = prisma as unknown as TxRunner;
    await prisma.$connect();
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationEvent"`);
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationConsumerPosition"`);
  });

  after(async () => {
    await prisma.$disconnect();
  });

  function stateFixture(): JsonObject {
    const url = new URL("../../../../contracts/fixtures/inference/state/200_replay_gbr_phl.json", import.meta.url);
    const parsed = JSON.parse(readFileSync(url, "utf8")) as { response: { body: JsonObject } };
    return parsed.response.body;
  }

  /** Phase 2 record state: the row counts no observation write may touch. */
  async function phase2Snapshot(): Promise<Record<string, number>> {
    return {
      transactionRequest: await prisma.transactionRequest.count(),
      routingDecision: await prisma.routingDecision.count(),
      allocation: await prisma.allocation.count(),
      comparison: await prisma.comparison.count(),
      explanation: await prisma.explanation.count(),
      auditLog: await prisma.auditLog.count(),
      user: await prisma.user.count(),
    };
  }

  async function routingStack() {
    const calls: InferenceRequest[] = [];
    const body = stateFixture();
    const client = createInferenceClient(
      { url: "http://inference.invalid", mode: "mock", timeoutMs: 1000 },
      {
        logger: silentLogger,
        mockHandler: (request) => {
          calls.push(request as InferenceRequest);
          return request.path === "/v1/state" ? { status: 200, body } : undefined;
        },
      },
    );
    const server = await startServer(createApp({ logger: silentLogger, users, inferenceClient: client }));
    const get = async () => {
      const r = await fetch(server.baseUrl + STATE_PATH, { headers: { Authorization: `Bearer ${token}` } });
      return { status: r.status, body: await r.text() };
    };
    return { calls, get, close: server.close };
  }

  it("routing responses, inference requests and Phase 2 row counts are identical with replay load running", async () => {
    const stack = await routingStack();
    try {
      const baseline = await stack.get();
      assert.equal(baseline.status, 200);
      const baselineCalls = stack.calls.length;
      const before2 = await phase2Snapshot();

      // Replay load: 200 persisted events and repeated reader passes, running
      // while the routing-side requests are in flight.
      const reader = createReplayReader(db, { consumerId: "a7" });
      await reader.register();
      let stop = false;
      const load = (async () => {
        let delivered = 0;
        while (!stop) {
          for (let i = 0; i < 20; i += 1) await persistEvent(db, event("GBP/PHP"));
          const pass = await reader.read();
          if (pass.kind === "delivered") {
            delivered += pass.rows.length;
            await reader.commitPosition(pass.position, pass.nextPosition);
          }
        }
        return delivered;
      })();

      const under: Array<{ status: number; body: string }> = [];
      for (let i = 0; i < 10; i += 1) under.push(await stack.get());
      stop = true;
      const delivered = await load;

      assert.ok(delivered > 0, "the replay load really did deliver rows");
      for (const r of under) {
        assert.equal(r.status, baseline.status);
        assert.equal(r.body, baseline.body, "routing response unchanged under replay load (T-1)");
      }
      // requestId is a fresh random id per HTTP request; everything else must match.
      const strip = (c: InferenceRequest[]) => c.map(({ requestId: _id, ...rest }) => rest);
      const first = strip(stack.calls.slice(0, baselineCalls));
      for (let i = baselineCalls; i < stack.calls.length; i += baselineCalls) {
        assert.deepEqual(strip(stack.calls.slice(i, i + baselineCalls)), first, "same inference requests (T-1)");
      }
      assert.deepEqual(await phase2Snapshot(), before2, "no Phase 2 record changed (T-2, AD-3 H-6)");
    } finally {
      await stack.close();
    }
  });
});
