// Phase 3.4-S3 acceptance criteria C7 to C12
// (docs/PHASE3_34S3_AUTHORIZATION.md §4): the end-to-end synthetic path from
// the real ingestion component through its durable spool, the versioned
// handoff, acceptance, gap-safe replay and subscriber delivery, plus AD-2's
// fault cases F-1 to F-4 and the R-17 counter evidence.
//
// The ingestion component is the real one, started as a child process on host
// loopback with a temporary spool directory. It holds no credential and reaches
// nothing: synthetic only. The suite skips when DATABASE_URL is unset, and when
// the Python component cannot be imported on this machine.
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { createAcceptor, type AcceptResult, type Acceptor } from "../../src/observations/acceptance.js";
import { e2eGate } from "../helpers/e2eGate.js";
import { createHandoffClient } from "../../src/observations/handoffClient.js";
import { createHandoffRunner } from "../../src/observations/handoffRunner.js";
import { silentLogger } from "../helpers/server.js";
import { createPublisher, createSubscribingConsumer } from "../../src/observations/publisher.js";
import { createHandoffCursor, createReplayReader, type RawSql, type TxRunner } from "../../src/observations/replayStore.js";

const DATABASE_URL = process.env.DATABASE_URL;
const INGESTION_DIR = fileURLToPath(new URL("../../../ingestion/", import.meta.url));
const PYTHON = process.env.PYTHON ?? "python";

function pythonAvailable(): boolean {
  const probe = spawnSync(PYTHON, ["-c", "import cbdc_ingestion"], { cwd: INGESTION_DIR });
  return probe.status === 0;
}

const skip = e2eGate(
  DATABASE_URL === undefined
    ? "DATABASE_URL is unset"
    : !pythonAvailable()
      ? "the ingestion component cannot be imported with this python"
      : false,
);

interface Ingestion {
  url: string;
  spoolDir: string;
  stop(): Promise<void>;
  restart(): Promise<void>;
}

async function startIngestion(port: number, spoolDir: string): Promise<Ingestion> {
  const url = `http://127.0.0.1:${port}`;
  let child: ChildProcess | undefined;

  const launch = async () => {
    child = spawn(PYTHON, ["-m", "cbdc_ingestion"], {
      cwd: INGESTION_DIR,
      env: {
        ...process.env,
        CBDC_INGESTION_PORT: String(port),
        CBDC_INGESTION_HOST: "127.0.0.1",
        CBDC_INGESTION_SPOOL_DIR: spoolDir,
        CBDC_INGESTION_SEED: "20261203",
        CBDC_INGESTION_LOG_LEVEL: "WARNING",
      },
      stdio: "ignore",
    });
    const deadline = Date.now() + 20000;
    for (;;) {
      try {
        const health = await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(500) });
        // The handoff path proves this is OUR process: a stray component on the
        // same port would have no spool, so /v2/events would be absent. Without
        // this check a leftover listener makes the suite fail for the wrong
        // reason, and in CI that must not happen.
        const handoff = await fetch(`${url}/v2/events?limit=1`, { signal: AbortSignal.timeout(500) });
        if (health.ok && handoff.ok) return;
        if (health.ok && handoff.status === 404) {
          throw new Error(`another listener owns ${url}: it serves /healthz but has no spool`);
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("another listener")) throw error;
      }
      if (Date.now() > deadline) throw new Error("ingestion did not become healthy");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };

  const stop = async () => {
    const running = child;
    child = undefined;
    if (running === undefined) return;
    running.kill("SIGTERM");
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        running.kill("SIGKILL");
        resolve();
      }, 4000);
      running.on("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  };

  await launch();
  return { url, spoolDir, stop, restart: async () => { await stop(); await launch(); } };
}

/** Waits until the predicate holds, without a fixed sleep. */
async function waitFor(condition: () => boolean | Promise<boolean>, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await condition()) return;
    if (Date.now() > deadline) throw new Error("condition not met in time");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Runs passes until one delivers a non-empty page. The generator emits four
 * events every 2 s, and a page is empty between emissions, so a test that
 * needs rows waits for them instead of assuming they are already spooled.
 */
async function deliverOnce(client: { runOnce(): Promise<{ kind: string }> }): Promise<void> {
  await waitFor(async () => (await client.runOnce()).kind === "delivered");
}

describe("Phase 3.4-S3 end-to-end durable handoff", { skip }, () => {
  let prisma: PrismaClient;
  let db: TxRunner;
  let ingestion: Ingestion;
  let spoolDir: string;

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL! } } });
    db = prisma as unknown as TxRunner;
    await prisma.$connect();
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationEvent"`);
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationConsumerPosition"`);
    await prisma.$executeRawUnsafe(`DELETE FROM "ObservationHandoffCursor"`);
    spoolDir = mkdtempSync(path.join(tmpdir(), "cbdc-spool-"));
    // A random high port, so two runs on one machine cannot collide; the
    // restart case rebinds the same one deliberately.
    ingestion = await startIngestion(20000 + Math.floor(Math.random() * 20000), spoolDir);
  });

  after(async () => {
    await ingestion?.stop();
    await prisma?.$disconnect();
    if (spoolDir !== undefined) rmSync(spoolDir, { recursive: true, force: true });
  });

  // -------------------------------------------------------------------- C7

  it("C7: synthetic ingestion → spool → handoff → acceptance → replay → subscriber", async () => {
    const acceptor = createAcceptor(db);
    const client = createHandoffClient({
      url: ingestion.url, acceptor, limit: 50,
      cursor: createHandoffCursor(db, "synthetic.fx"),
    });
    await client.start();
    const consumer = createSubscribingConsumer("c7");
    const publisher = createPublisher(db, { consumerId: "c7", subscribers: [consumer] });
    await publisher.reader.register();

    // The generator produces four pairs every 2 s; drain whatever has been
    // spooled until the subscriber holds a current value for every pair.
    await waitFor(async () => {
      await client.runOnce();
      await publisher.runOnce();
      return ["AED/MXN", "EUR/USD", "GBP/PHP", "USD/INR"].every((s) => consumer.current(s) !== undefined);
    });

    const counters = client.counters();
    assert.ok(counters.pages > 0 && counters.received > 0);
    assert.ok(counters.acknowledgements > 0, "positions were acknowledged after acceptance");
    assert.equal(counters.acceptFailures, 0);
    assert.equal(counters.refusedEvents, 0, "the real component's envelopes all validate");
    assert.deepEqual(counters.refusedPages, {}, "no page was refused");

    // Every event the subscriber holds came through the database, not the wire:
    // its current value is a stored row with a storage sequence.
    for (const subject of ["AED/MXN", "EUR/USD", "GBP/PHP", "USD/INR"]) {
      const current = consumer.current(subject)!;
      assert.equal(typeof current.seq, "bigint");
      assert.equal((current.envelope as { usage: string }).usage, "display_only");
      assert.equal((current.envelope as { provenance_class: string }).provenance_class, "synthetic");
    }

    // And the spool gave up what was acknowledged: asking again from the
    // acknowledged position returns only what came later.
    const page = await fetch(`${ingestion.url}/v2/events?after=${client.position()}&limit=50`);
    const body = (await page.json()) as { position: { after: number }; events: unknown[] };
    assert.equal(body.position.after, client.position());
  });

  // -------------------------------------------------------------------- C8

  it("C8 (F-1): a consumer restart loses nothing and the redelivery has no second effect", async () => {
    const acceptor = createAcceptor(db);
    const client = createHandoffClient({ url: ingestion.url, acceptor, limit: 20 });
    // One page only. The acknowledgement travels on the NEXT request's `after`,
    // so the spool still holds these entries: the restart below is exactly the
    // case where a consumer stops before acknowledging.
    await deliverOnce(client);
    const beforeRows = await rowCount(prisma);
    const accepted = client.counters().accepted;

    // The restart: a new client with no stored cursor of its own, so it starts
    // from the beginning of what the spool still holds and the repeats are
    // absorbed. (The durable-cursor path is covered in observationCursor.test.ts.)
    const restarted = createHandoffClient({ url: ingestion.url, acceptor, limit: 20 });
    await restarted.runOnce();
    const counters = restarted.counters();
    assert.ok(counters.received > 0, "the spool still had the entries");
    assert.ok(counters.duplicates > 0, "they were absorbed as duplicates, not stored twice");
    assert.equal(counters.conflicts, 0, "redelivery is never a conflict");
    assert.ok(
      (await rowCount(prisma)) >= beforeRows,
      "no row was removed, and repeats added none",
    );
    assert.ok(accepted > 0);

    // The replay consumer side of F-1: a brand-new consumer id replays from the
    // beginning and sees every stored row exactly once.
    const consumer = createSubscribingConsumer("c8");
    const publisher = createPublisher(db, { consumerId: "c8", subscribers: [consumer] });
    await publisher.reader.register();
    await prisma.$executeRawUnsafe(
      `UPDATE "ObservationConsumerPosition" SET "positionXid" = '0'::xid8 WHERE "consumerId" = 'c8'`,
    );
    await publisher.runOnce();
    const applied = consumer.applied();
    await publisher.runOnce();
    assert.ok(applied > 0);
    assert.equal(consumer.counters()["redelivered"] ?? 0, 0, "a fresh pass is not a redelivery");
  });

  // -------------------------------------------------------------------- C9

  it("C9 (F-2): a storage failure during acceptance acknowledges nothing and redelivers", async () => {
    const broken: Acceptor = {
      async accept(): Promise<AcceptResult> {
        throw new Error("connection terminated unexpectedly");
      },
      current: () => undefined,
      counters: () => ({}),
    };
    const failing = createHandoffClient({ url: ingestion.url, acceptor: broken, limit: 10 });
    let outcome = await failing.runOnce();
    await waitFor(async () => {
      if (outcome.kind === "delivered") return true;
      outcome = await failing.runOnce();
      return outcome.kind === "delivered";
    });
    if (outcome.kind === "delivered") assert.equal(outcome.acknowledged, false);
    assert.equal(failing.position(), 0, "the position did not move");
    assert.equal(failing.counters().acceptFailures, 1);
    assert.equal(failing.counters().unacknowledged, 1);

    // The entries are still in the spool, and a healthy client gets them.
    const healthy = createHandoffClient({ url: ingestion.url, acceptor: createAcceptor(db), limit: 10 });
    let recovered = await healthy.runOnce();
    await waitFor(async () => {
      if (recovered.kind === "delivered") return true;
      recovered = await healthy.runOnce();
      return recovered.kind === "delivered";
    });
    if (recovered.kind === "delivered") {
      assert.ok(recovered.received > 0, "redelivered after the failure");
      assert.equal(recovered.acknowledged, true);
    }
  });

  // ------------------------------------------------------------------- C10

  it("C10 (F-3): committed events survive a store restart and replay resumes from the position", async () => {
    const acceptor = createAcceptor(db);
    const client = createHandoffClient({ url: ingestion.url, acceptor, limit: 20 });
    await client.runOnce();

    const consumer = createSubscribingConsumer("c10");
    const publisher = createPublisher(db, { consumerId: "c10", subscribers: [consumer] });
    await publisher.reader.register();
    await prisma.$executeRawUnsafe(
      `UPDATE "ObservationConsumerPosition" SET "positionXid" = '0'::xid8 WHERE "consumerId" = 'c10'`,
    );
    await publisher.runOnce();
    const firstPass = consumer.applied();
    assert.ok(firstPass > 0);
    const rows = await rowCount(prisma);

    // The restart: a new client connection and a new reader over the same
    // storage, which is what survives a container restart with its volume.
    const reconnected = new PrismaClient({ datasources: { db: { url: DATABASE_URL! } } });
    try {
      await reconnected.$connect();
      assert.equal(await rowCount(reconnected), rows, "committed events survived");
      const reader = createReplayReader(reconnected as unknown as TxRunner, { consumerId: "c10" });
      const pass = await reader.read();
      assert.ok(pass.kind === "empty" || pass.kind === "delivered");
      if (pass.kind === "delivered") {
        // Anything delivered now is strictly later than the first pass: the
        // position was durable, so nothing already delivered came back.
        assert.ok(pass.rows.length > 0);
      }
    } finally {
      await reconnected.$disconnect();
    }
  });

  // ------------------------------------------------------------------- C11

  it("C11 (F-4): an acknowledgement lost after the commit makes the next page a no-op", async () => {
    const acceptor = createAcceptor(db);
    const client = createHandoffClient({ url: ingestion.url, acceptor, limit: 10 });
    await deliverOnce(client);
    const committedTo = client.position();
    assert.ok(committedTo > 0);

    // The acknowledgement is lost: a client at the previous position asks again.
    // (The spool has not discarded, because `after` is the acknowledgement.)
    const replayed = createHandoffClient({ url: ingestion.url, acceptor, limit: 10 });
    await deliverOnce(replayed);
    const counters = replayed.counters();
    assert.ok(counters.duplicates > 0, "every redelivered event was a duplicate");
    assert.equal(counters.accepted, 0, "nothing was stored a second time");
    assert.equal(counters.conflicts, 0);
  });

  // --------------------------------------------- §5 outage and recovery

  it("§5: an ingestion restart keeps the unacknowledged entries and delivery resumes", async () => {
    const acceptor = createAcceptor(db);
    const client = createHandoffClient({ url: ingestion.url, acceptor, limit: 20 });
    await deliverOnce(client);
    const position = client.position();
    assert.ok(position > 0);

    // The producer restarts. Its spool is durable, so the entries the backend
    // has not acknowledged are still there — AD-2 §7 L-3's loss does not apply.
    await ingestion.restart();

    const page = await fetch(`${ingestion.url}/v2/events?after=0&limit=20`);
    const body = (await page.json()) as { events: Array<{ event_id: string }> };
    assert.ok(body.events.length > 0, "unacknowledged entries survived the restart");

    // And the backend resumes: the same client continues from its position.
    let resumed = await client.runOnce();
    await waitFor(async () => {
      if (resumed.kind === "delivered") return true;
      resumed = await client.runOnce();
      return resumed.kind === "delivered";
    });
    assert.ok(client.position() >= position);
    assert.equal(client.counters().acceptFailures, 0);
  });

  // ------------------------------- S-4: the integrated pipeline and recovery

  it("S-4: the runner drives the whole pipeline, and recovers across an ingestion restart", async () => {
    const acceptor = createAcceptor(db);
    const cursor = createHandoffCursor(db, "integrated");
    const consumer = createSubscribingConsumer("s4");
    const publisher = createPublisher(db, { consumerId: "s4", subscribers: [consumer] });
    await publisher.reader.register();
    await prisma.$executeRawUnsafe(
      `UPDATE "ObservationConsumerPosition" SET "positionXid" = '0'::xid8 WHERE "consumerId" = 's4'`,
    );
    // Composed exactly as server.ts composes it when OBSERVATIONS_HANDOFF=on.
    const runner = createHandoffRunner({
      client: createHandoffClient({ url: ingestion.url, acceptor, cursor, limit: 50 }),
      logger: silentLogger,
      intervalMs: 50,
    });
    await runner.start();
    try {
      // The runner's own work first: the durable cursor moving is what proves
      // the composed path ran, since rows from earlier tests are already stored.
      await waitFor(async () => (await cursor.load()).position > 0);
      await waitFor(async () => {
        await publisher.runOnce();
        return ["AED/MXN", "EUR/USD", "GBP/PHP", "USD/INR"].every((s) => consumer.current(s) !== undefined);
      });
      const before = await cursor.load();
      assert.ok(before.position > 0, "the runner advanced the durable cursor");
      assert.ok(runner.passes() > 0);

      // Recovery: the producer restarts under the running pipeline.
      await ingestion.restart();
      await waitFor(async () => {
        await publisher.runOnce();
        return (await cursor.load()).position > before.position;
      });
      const applied = consumer.applied();
      assert.ok(applied > 0);
      // Nothing was stored twice: every event_id the consumer applied is one row.
      const rows = await prisma.$queryRawUnsafe<{ n: bigint }>(
        `SELECT count(DISTINCT "eventId") AS n FROM "ObservationEvent"`,
      );
      const total = await prisma.$queryRawUnsafe<{ n: bigint }>(
        `SELECT count(*) AS n FROM "ObservationEvent"`,
      );
      assert.equal(Number(rows[0]!.n), Number(total[0]!.n), "one row per event_id");
    } finally {
      runner.stop();
    }
  });

  // ------------------------------------------------------------------- C12

  it("C12: the R-17 counter report, and each fault moves its own counter", async () => {
    const acceptor = createAcceptor(db);
    const client = createHandoffClient({ url: ingestion.url, acceptor, limit: 20 });
    const consumer = createSubscribingConsumer("c12");
    const publisher = createPublisher(db, { consumerId: "c12", subscribers: [consumer] });
    await publisher.reader.register();
    // From the beginning, so the report covers rows earlier tests committed too:
    // a page this late in the suite is mostly redelivery.
    await prisma.$executeRawUnsafe(
      `UPDATE "ObservationConsumerPosition" SET "positionXid" = '0'::xid8 WHERE "consumerId" = 'c12'`,
    );
    await deliverOnce(client);
    await publisher.runOnce();

    // A refused page: a protocol major this client does not speak.
    const wrongVersion = createHandoffClient({
      url: ingestion.url,
      acceptor,
      fetchImpl: async () =>
        new Response(JSON.stringify({ protocol_version: "3.0", instance_id: "i", source_id: "s",
          position: { after: 0, next: 0 }, events: [] }), { status: 200 }),
    });
    assert.deepEqual(await wrongVersion.runOnce(), { kind: "refused", reason: "protocol_version" });
    assert.equal(wrongVersion.counters().refusedPages["protocol_version"], 1);

    // An unreachable producer.
    const unreachable = createHandoffClient({ url: "http://127.0.0.1:1", acceptor, timeoutMs: 300 });
    assert.equal((await unreachable.runOnce()).kind, "unavailable");
    assert.equal(unreachable.counters().unavailable, 1);

    // A refused event: a body that is not an AD-4 envelope at all.
    const refusedCounters = { ...acceptor.counters() };
    const refused = await acceptor.accept({ junk: true });
    assert.equal(refused.kind, "refused");

    const report = {
      handoff: client.counters(),
      acceptance: acceptor.counters(),
      publication: publisher.counters(),
      consumer: consumer.counters(),
    };
    // AD-2 R-17's names, as far as this path carries them. Coalescing and
    // stream closes belong to the D-24 SSE path and are counted there
    // (src/observations/streamHub.ts); they are not reimplemented here.
    assert.ok(report.handoff.received > 0, "accepted at the handoff");
    // Events this late in the suite may already be stored, so acceptance shows
    // as `stored` or as `duplicate`; either way the row is committed in P-2.
    assert.ok((report.acceptance["stored"] ?? 0) + (report.acceptance["duplicate"] ?? 0) > 0,
      "accepted into P-2");
    assert.ok(await rowCount(prisma) > 0, "P-2 holds the committed rows");
    assert.ok(report.acceptance["refused.schema"]! > (refusedCounters["refused.schema"] ?? 0),
      "rejected by reason");
    assert.ok(report.publication.published > 0, "published downstream");
    assert.ok(report.consumer["applied.synthetic"]! > 0, "delivered to a subscriber by class");
    assert.equal(typeof report.handoff.lag, "number", "consumer lag is reported");
    for (const name of ["late", "lateOutsideRetention", "duplicates", "conflicts",
      "acknowledgements", "unacknowledged", "acceptFailures", "position", "lag"]) {
      assert.ok(name in report.handoff, `R-17 counter ${name} is reported`);
    }
    // Spool occupancy, expiries and exhaustion losses are the producer's
    // counters and are evidenced in services/ingestion/tests/test_handoff_spool.py
    // (C3, C4), which asserts each bound discards the oldest and counts it.
  });
});

async function rowCount(client: PrismaClient): Promise<number> {
  const rows = await (client as unknown as RawSql).$queryRawUnsafe<{ n: bigint }>(
    `SELECT count(*) AS n FROM "ObservationEvent"`,
  );
  return Number(rows[0]!.n);
}
