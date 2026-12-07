// Phase 3.4-S2 acceptance criteria B3 to B10
// (docs/PHASE3_34S2_AUTHORIZATION.md §3), against a real PostgreSQL. Skipped
// when DATABASE_URL is unset, like the other integration suites. Synthetic data
// only; no network, provider or transport — publication is in-process.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../../src/app.js";
import type { DevUser } from "../../src/config/devTokens.js";
import { createInferenceClient, type InferenceRequest, type JsonObject } from "../../src/inferenceClient/client.js";
import { createAcceptor, LATE_HORIZON_MS } from "../../src/observations/acceptance.js";
import { e2eGate } from "../helpers/e2eGate.js";
import { createPublisher, createSubscribingConsumer } from "../../src/observations/publisher.js";
import { persistEvent, type StoredObservationEvent, type TxRunner } from "../../src/observations/replayStore.js";
import { newToken, sha256Hex } from "../helpers/devTokens.js";
import { iso, makeEvent, uuid } from "../helpers/observations.js";
import { silentLogger, startServer } from "../helpers/server.js";

const DATABASE_URL = process.env.DATABASE_URL;
const T0 = Date.parse("2026-11-24T10:00:00.000Z");

describe("Phase 3.4-S2 acceptance, late events and publication", {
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
  });

  const stored = async () =>
    (await prisma.$queryRawUnsafe<{ n: bigint }>(`SELECT count(*) AS n FROM "ObservationEvent"`))[0]!.n;

  // ----------------------------------------------------------------- B3, B4

  it("B3: late arrivals are stored, never current, and counted by bucket; lateness never rejects", async () => {
    const acceptor = createAcceptor(db);
    const current = await acceptor.accept(makeEvent({ sourceTimestamp: iso(T0) }));
    assert.equal(current.kind, "accepted");

    const lags: Array<[number, string]> = [
      [30_000, "le_1m"],
      [30 * 60_000, "le_1h"],
      [20 * 3_600_000, "le_24h"],
    ];
    for (const [lag, bucket] of lags) {
      const late = await acceptor.accept(makeEvent({ sourceTimestamp: iso(T0 - lag) }));
      assert.equal(late.kind, "late", `lag ${lag} is late, not rejected`);
      if (late.kind === "late") assert.equal(late.bucket, bucket);
    }
    assert.equal(await stored(), 4n, "every late event is stored");
    assert.equal(
      acceptor.current("USD/INR")!.sourceMs,
      T0,
      "no late event became current",
    );
    const counters = acceptor.counters();
    assert.deepEqual(
      { m: counters["late.le_1m"], h: counters["late.le_1h"], d: counters["late.le_24h"] },
      { m: 1, h: 1, d: 1 },
    );
    assert.equal(counters["refused.schema"], undefined, "lateness alone never rejects");
  });

  it("B4: beyond the 24 h horizon nothing is stored and late_outside_retention is counted", async () => {
    const acceptor = createAcceptor(db);
    await acceptor.accept(makeEvent({ sourceTimestamp: iso(T0) }));
    assert.equal(await stored(), 1n);

    // The horizon is crossed by the stored timestamps, not by waiting.
    const result = await acceptor.accept(makeEvent({ sourceTimestamp: iso(T0 - LATE_HORIZON_MS - 1000) }));
    assert.equal(result.kind, "late_outside_retention");
    assert.equal(await stored(), 1n, "the refused event was never written");
    const counters = acceptor.counters();
    assert.equal(counters["late_outside_retention"], 1);
    assert.equal(
      Object.keys(counters).some((k) => k.startsWith("refused.")),
      false,
      "counted apart from validation rejections",
    );
  });

  it("B5: a correction is stored, the superseded event is unchanged and never current again", async () => {
    const acceptor = createAcceptor(db);
    const firstId = uuid();
    await acceptor.accept(makeEvent({ eventId: firstId, sourceTimestamp: iso(T0), rate: "1.0" }));
    assert.equal(acceptor.current("USD/INR")!.eventId, firstId);

    // A correction older than the subject's current value: stored, not current.
    const correction = await acceptor.accept(
      makeEvent({ supersedes: firstId, sourceTimestamp: iso(T0 - 1000), rate: "2.0" }),
    );
    assert.equal(correction.kind, "late");
    assert.equal(acceptor.current("USD/INR"), undefined, "the superseded event is no longer current");

    const row = await prisma.$queryRawUnsafe<{ payloadHash: string; envelope: { payload: { rate: string } } }>(
      `SELECT "payloadHash", "envelope" FROM "ObservationEvent" WHERE "eventId" = $1::uuid`,
      firstId,
    );
    assert.equal(row[0]!.envelope.payload.rate, "1.0", "the superseded event is kept unchanged");

    // A newer correction is current; the superseded one never is again.
    const newerId = uuid();
    const newer = await acceptor.accept(
      makeEvent({ eventId: newerId, supersedes: firstId, sourceTimestamp: iso(T0 + 1000), rate: "3.0" }),
    );
    assert.equal(newer.kind, "accepted");
    assert.equal(acceptor.current("USD/INR")!.eventId, newerId);
    assert.equal(await stored(), 3n);
    assert.equal(acceptor.counters()["correction"], 2);

    // Re-offering the superseded event: stored already, so a duplicate, and
    // still not current.
    const again = await acceptor.accept(makeEvent({ eventId: firstId, sourceTimestamp: iso(T0), rate: "1.0" }));
    assert.equal(again.kind, "duplicate");
    assert.equal(acceptor.current("USD/INR")!.eventId, newerId);
  });

  // --------------------------------------------------------------- B6, B7, B8

  it("B6: normalized events are read back gap-safely in (commitXid, seq) order", async () => {
    const acceptor = createAcceptor(db);
    const consumer = createSubscribingConsumer("b6");
    const publisher = createPublisher(db, { consumerId: "b6", subscribers: [consumer] });
    await publisher.reader.register();

    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const raw = makeEvent({ sourceTimestamp: iso(T0 + i * 1000) });
      ids.push(raw.event_id as string);
      assert.equal((await acceptor.accept(raw)).kind, "accepted");
    }
    const pass = await publisher.runOnce();
    assert.equal(pass.kind, "published");
    if (pass.kind !== "published") return;
    assert.equal(pass.rows, 5);
    assert.ok(pass.advanced);
    assert.equal(consumer.applied(), 5);
    assert.equal(consumer.current("USD/INR")!.eventId, ids[4], "newest source_timestamp is current");
  });

  it("B7: the cursor advances only once every subscriber is durable; a failure redelivers", async () => {
    const acceptor = createAcceptor(db);
    const good = createSubscribingConsumer("b7-good");
    let fail = true;
    const delivered: string[][] = [];
    const flaky = {
      id: "b7-flaky",
      async deliver(rows: readonly StoredObservationEvent[]) {
        delivered.push(rows.map((r) => r.eventId));
        if (fail) throw new Error("not durable");
      },
    };
    const publisher = createPublisher(db, { consumerId: "b7", subscribers: [good, flaky] });
    await publisher.reader.register();
    await acceptor.accept(makeEvent({ sourceTimestamp: iso(T0) }));
    await acceptor.accept(makeEvent({ sourceTimestamp: iso(T0 + 1000) }));

    const first = await publisher.runOnce();
    assert.equal(first.kind, "published");
    if (first.kind !== "published") return;
    assert.deepEqual(first.failed, ["b7-flaky"]);
    assert.equal(first.advanced, false, "the cursor did not move");

    fail = false;
    const second = await publisher.runOnce();
    assert.equal(second.kind, "published");
    if (second.kind !== "published") return;
    assert.equal(second.rows, first.rows, "the same window is redelivered — no row is lost");
    assert.ok(second.advanced);
    assert.deepEqual(delivered[0], delivered[1], "the identical window, twice");

    // B8: the redelivery had no second effect on the healthy consumer.
    assert.equal(good.applied(), 2);
    assert.equal(good.counters()["redelivered"], 2);
    assert.equal(publisher.counters().redelivered, 2);
    assert.equal(publisher.counters().subscriberFailures, 1);

    const third = await publisher.runOnce();
    assert.equal(third.kind, "empty");
  });

  it("B8: the consumer is idempotent by event_id and ordered by source_timestamp, not replay order", async () => {
    const consumer = createSubscribingConsumer("b8");
    const publisher = createPublisher(db, { consumerId: "b8", subscribers: [consumer] });
    await publisher.reader.register();

    // Stored newest-first, so replay order and source_timestamp order differ.
    const newer = makeEvent({ sourceTimestamp: iso(T0 + 5000), rate: "9.9" });
    const older = makeEvent({ sourceTimestamp: iso(T0), rate: "1.1" });
    for (const raw of [newer, older]) {
      const normalized = (await createAcceptor(db).accept(raw)) as { kind: string };
      assert.equal(normalized.kind, "accepted");
    }
    assert.equal((await publisher.runOnce()).kind, "published");
    assert.equal(consumer.current("USD/INR")!.eventId, newer.event_id);
    assert.equal(consumer.counters()["not_current"], 1);

    // Delivering the same rows again changes nothing.
    const before = consumer.current("USD/INR");
    await consumer.deliver([consumer.current("USD/INR")!]);
    assert.equal(consumer.applied(), 2);
    assert.equal(consumer.current("USD/INR"), before);
  });

  // -------------------------------------------------------------------- B9

  it("B9: an observed-only subscriber sees zero synthetic events, and the reverse", async () => {
    // `validateEnvelope` accepts only synthetic provenance in this slice, so
    // the observed rows are stored directly.
    //
    // **Phase 3.3-L S2 changed what enforces this.** It was the publisher's
    // filter on the stored envelope, with one reader seeing every class. Under
    // AD11-D5 isolation the two families are read by DIFFERENT ROLES through
    // different views, so one reader reads one family and "every class" is no
    // longer expressible. Each family therefore gets its own publisher, and the
    // separation is a PRIVILEGE, not a predicate (proposal P-3) -- which is
    // strictly stronger than what this test asserted before.
    const syntheticEvent = makeEvent({ sourceTimestamp: iso(T0) });
    const observedEvent = makeEvent({ base: "EUR", quote: "USD", sourceTimestamp: iso(T0), provenanceClass: "real" });
    for (const raw of [syntheticEvent, observedEvent]) {
      const r = await persistEvent(db, {
        eventId: raw.event_id as string,
        subject: "x",
        sourceId: "synthetic.fx",
        payloadHash: raw.payload_sha256 as string,
        sourceTimestamp: new Date(T0),
        envelope: raw,
        provenanceClass: raw.provenance_class as string,
      });
      assert.equal(r.kind, "stored");
    }

    const observedOnly = createSubscribingConsumer("b9-observed", ["real", "derived"]);
    const syntheticOnly = createSubscribingConsumer("b9-synthetic", ["synthetic"]);
    const observedPub = createPublisher(db, { consumerId: "b9-obs", subscribers: [observedOnly] });
    const syntheticPub = createPublisher(db, { consumerId: "b9-syn", subscribers: [syntheticOnly] });
    for (const pub of [observedPub, syntheticPub]) await pub.reader.register();
    // Register after the writes, so each window is read from the start.
    // The observed reader's durable row is namespaced by its family (3.4-L
    // positionKeyFor), so the rewind names each reader's own key.
    await prisma.$executeRawUnsafe(
      `UPDATE "ObservationConsumerPosition" SET "positionXid" = '0'::xid8
        WHERE "consumerId" IN ($1, $2)`,
      observedPub.reader.positionKey,
      syntheticPub.reader.positionKey,
    );

    assert.equal((await observedPub.runOnce()).kind, "published");
    assert.equal((await syntheticPub.runOnce()).kind, "published");
    assert.equal(observedOnly.applied(), 1);
    assert.equal(syntheticOnly.applied(), 1);
    assert.equal(observedOnly.counters()["applied.real"], 1);
    assert.equal(observedOnly.counters()["applied.synthetic"], undefined, "zero synthetic events (R-14)");
    assert.equal(syntheticOnly.counters()["applied.synthetic"], 1);
    assert.equal(syntheticOnly.counters()["applied.real"], undefined, "zero observed events");
    // Separate state: both subjects are "x", and each consumer's current value
    // is its own class's event, so the two maps never mix.
    assert.equal(observedOnly.current("x")!.eventId, observedEvent.event_id);
    assert.equal(syntheticOnly.current("x")!.eventId, syntheticEvent.event_id);
    assert.deepEqual(observedPub.counters().byProvenance, { real: 1 });
    assert.deepEqual(syntheticPub.counters().byProvenance, { synthetic: 1 });
  });

  it("B9a: one publisher cannot serve both provenance families (3.3-L S2)", () => {
    // The refusal is at construction, not at read time: a publisher that
    // silently served half a window would under-deliver a replay.
    assert.throws(
      () => createPublisher(db, {
        consumerId: "b9-mixed",
        subscribers: [createSubscribingConsumer("b9-both", ["synthetic", "real"])],
      }),
      /different roles/,
    );
    // A subscriber that names NO class is not refused: it reads the family its
    // connection may read, which is the synthetic one here. The privilege is
    // what decides that, so an observed subscriber must name its classes AND
    // run on the observed reader's connection.
    const anyClass = createPublisher(db, {
      consumerId: "b9-any",
      subscribers: [createSubscribingConsumer("b9-unscoped", undefined)],
    });
    assert.ok(anyClass.reader, "an unscoped subscriber reads the synthetic family");
  });

  // ------------------------------------------------------------------- B10

  it("B10: publication load leaves routing and Phase 2 records untouched (AD-6 T-1, T-2)", async () => {
    const token = newToken();
    const users: DevUser[] = [
      { userId: "u-analyst-b10", email: "analyst@example.test", role: "analyst", tokenSha256: sha256Hex(token) },
    ];
    const STATE_PATH = "/api/v1/state?corridor=GBR-%3EPHL&mode=historicalReplay&date=2024-06-14";
    const fixture = JSON.parse(
      readFileSync(new URL("../../../../contracts/fixtures/inference/state/200_replay_gbr_phl.json", import.meta.url), "utf8"),
    ) as { response: { body: JsonObject } };
    const calls: InferenceRequest[] = [];
    const client = createInferenceClient(
      { url: "http://inference.invalid", mode: "mock", timeoutMs: 1000 },
      {
        logger: silentLogger,
        mockHandler: (request) => {
          calls.push(request as InferenceRequest);
          return request.path === "/v1/state" ? { status: 200, body: fixture.response.body } : undefined;
        },
      },
    );
    const server = await startServer(createApp({ logger: silentLogger, users, inferenceClient: client }));
    const get = async () => {
      const r = await fetch(server.baseUrl + STATE_PATH, { headers: { Authorization: `Bearer ${token}` } });
      return { status: r.status, body: await r.text() };
    };
    const phase2 = async () => ({
      transactionRequest: await prisma.transactionRequest.count(),
      routingDecision: await prisma.routingDecision.count(),
      allocation: await prisma.allocation.count(),
      comparison: await prisma.comparison.count(),
      explanation: await prisma.explanation.count(),
      auditLog: await prisma.auditLog.count(),
      user: await prisma.user.count(),
    });

    try {
      const baseline = await get();
      assert.equal(baseline.status, 200);
      const baselineCalls = calls.length;
      const before2 = await phase2();

      const acceptor = createAcceptor(db);
      const consumer = createSubscribingConsumer("b10");
      const publisher = createPublisher(db, { consumerId: "b10", subscribers: [consumer] });
      await publisher.reader.register();
      let stop = false;
      const load = (async () => {
        let t = T0;
        while (!stop) {
          for (let i = 0; i < 10; i += 1) {
            t += 1000;
            await acceptor.accept(makeEvent({ sourceTimestamp: iso(t) }));
          }
          await publisher.runOnce();
        }
      })();

      for (let i = 0; i < 10; i += 1) {
        const r = await get();
        assert.equal(r.status, baseline.status);
        assert.equal(r.body, baseline.body, "routing response unchanged under publication load (T-1)");
      }
      stop = true;
      await load;
      assert.ok(consumer.applied() > 0, "the load really did publish");

      const strip = (c: InferenceRequest[]) => c.map(({ requestId: _id, ...rest }) => rest);
      const first = strip(calls.slice(0, baselineCalls));
      for (let i = baselineCalls; i < calls.length; i += baselineCalls) {
        assert.deepEqual(strip(calls.slice(i, i + baselineCalls)), first, "same inference requests (T-1)");
      }
      assert.deepEqual(await phase2(), before2, "no Phase 2 record changed (T-2, AD-3 H-6)");
    } finally {
      await server.close();
    }
  });
});
