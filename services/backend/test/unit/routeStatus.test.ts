import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RequestHandler, Request, Response } from "express";
import { PROFILE, type SourceStatus } from "../../src/observations/constants.js";
import { createObservationStore } from "../../src/observations/store.js";
import { createStreamHub } from "../../src/observations/streamHub.js";
import { acceptsMinorProtocol } from "../../src/observations/route.js";
import { createRouteStatusPort } from "../../src/routeStatus/port.js";
import { routeStatusProducer } from "../../src/routeStatus/producer.js";
import { silentLogger } from "../helpers/server.js";
import { FakeClock, FakeSink } from "../helpers/observations.js";

// Phase 3.5-S: route statuses (AD-7 §5, §5.1(a), §5.2, §5.3, §7; AD7-D7(a)).
// Synthetic-only, off by default, and never able to touch a v0.4 response.

function hub(clock: FakeClock, status: SourceStatus = "ok") {
  const store = createObservationStore({ logger: silentLogger, now: () => clock.now() });
  return createStreamHub({
    lookup: (b, q) => store.current(b, q),
    sourceStatus: () => status,
    logger: silentLogger,
    clock,
    profile: PROFILE,
  });
}

function open(h: ReturnType<typeof hub>, user: string, acceptsMinor: boolean) {
  const r = h.reserve(user);
  assert.ok(r.ok);
  const sink = new FakeSink();
  h.open(r.slot, sink, { acceptsMinor });
  return sink;
}

const entry = (userId: string, recordId: string, status: "completed" | "failed" = "completed", code?: string) =>
  ({ userId, kind: "transaction" as const, recordId, status, code });

describe("Phase 3.5-S route statuses", () => {
  it("AD7-D7(a): 1.1 is sent only to a client that accepted it, and 1.0 messages are unchanged", () => {
    assert.equal(acceptsMinorProtocol("1.0, 1.1"), true);
    assert.equal(acceptsMinorProtocol("1.1"), true);
    assert.equal(acceptsMinorProtocol("1.0"), false);
    assert.equal(acceptsMinorProtocol(undefined), false);
    assert.equal(acceptsMinorProtocol("1.10"), false);

    const clock = new FakeClock();
    const h = hub(clock);
    const modern = open(h, "u1", true);
    const legacy = open(h, "u1", false);
    assert.equal(h.publishRouteStatus(entry("u1", "rec-1")), 1);

    const sent = modern.messages();
    assert.equal(sent.length, 2);
    assert.equal(sent[0]?.event, "snapshot");
    assert.equal(sent[0]?.data.protocol_version, "1.0");
    const status = sent[1]!;
    assert.equal(status.event, "route_status");
    assert.equal(status.data.protocol_version, "1.1");
    assert.equal(status.data.stream_seq, 2);
    assert.deepEqual(status.data.record_id, "rec-1");
    assert.equal(status.data.request_kind, "transaction");
    assert.equal(status.data.status, "completed");
    assert.match(String(status.data.at), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    // AD-7 §5 "Content": nothing about the routing itself.
    for (const forbidden of ["amount", "corridor", "allocations", "policy", "value", "values", "requestId"]) {
      assert.equal(Object.prototype.hasOwnProperty.call(status.data, forbidden), false, forbidden);
    }
    // The 1.0 client got its snapshot and nothing else.
    assert.deepEqual(legacy.messages().map((m) => m.event), ["snapshot"]);
  });

  it("AD-7 §5 Recipients: only the submitting user's own streams", () => {
    const clock = new FakeClock();
    const h = hub(clock);
    const mine = open(h, "u1", true);
    const other = open(h, "u2", true);
    assert.equal(h.publishRouteStatus(entry("u1", "rec-2", "failed", "INFERENCE_FAILED")), 1);
    assert.deepEqual(mine.messages().map((m) => m.event), ["snapshot", "route_status"]);
    assert.equal(mine.messages()[1]?.data.code, "INFERENCE_FAILED");
    assert.deepEqual(other.messages().map((m) => m.event), ["snapshot"]);
  });

  it("AD-7 §5/§7: blocked streams coalesce by record id, stay bounded at 20, and flush on drain", () => {
    const clock = new FakeClock();
    const h = hub(clock);
    const sink = open(h, "u1", true);
    sink.full = true;
    h.publishRouteStatus(entry("u1", "rec-A")); // written, then the stream is blocked
    for (let i = 0; i < 25; i++) h.publishRouteStatus(entry("u1", `rec-${i}`));
    h.publishRouteStatus(entry("u1", "rec-24")); // a repeat coalesces, it does not add
    assert.equal(h.routeStatusDrops(), 5);

    sink.full = false;
    sink.emit("drain");
    const statuses = sink.messages().filter((m) => m.event === "route_status");
    // One written before the block, then exactly the bounded 20 pending, oldest dropped first.
    assert.equal(statuses.length, 21);
    assert.deepEqual(statuses.at(-1)?.data.record_id, "rec-24");
    assert.deepEqual(statuses[1]?.data.record_id, "rec-5");
    // stream_seq is assigned at write and stays consecutive (AD-1 §3.5).
    assert.deepEqual(
      sink.messages().map((m) => m.data.stream_seq),
      sink.messages().map((_, i) => i + 1),
    );
  });

  it("the port is bounded and lossy, and a throwing subscriber is counted, never surfaced", () => {
    const run: Array<() => void> = [];
    const port = createRouteStatusPort({ maxQueue: 2, schedule: (fn) => run.push(fn) });
    port.subscribe(() => {
      throw new Error("subscriber");
    });
    port.publish(entry("u1", "a"));
    port.publish(entry("u1", "b"));
    port.publish(entry("u1", "c")); // queue full: the new entry is dropped
    run.forEach((fn) => fn());
    assert.deepEqual(port.stats(), { published: 2, droppedQueueFull: 1, subscriberErrors: 2 });
  });

  it("AD-7 §5.3: the producer reads only the permitted fields, after a finalized response", async () => {
    const published: unknown[] = [];
    const port = createRouteStatusPort({ schedule: (fn) => fn() });
    port.subscribe((e) => published.push(e));

    const call = async (handler: RequestHandler, status: number, body: unknown, finish = true) => {
      const listeners: Array<() => void> = [];
      const res = {
        statusCode: 200,
        json(this: unknown, payload?: unknown) {
          void payload;
          return this;
        },
        on(event: string, listener: () => void) {
          if (event === "finish") listeners.push(listener);
          return this;
        },
      } as unknown as Response;
      const req = { user: { userId: "u1" } } as unknown as Request;
      await new Promise<void>((resolve) => handler(req, res, () => resolve()));
      res.statusCode = status;
      res.json(body);
      if (finish) listeners.forEach((l) => l());
    };

    const transactions = routeStatusProducer(port, "transaction");
    await call(transactions, 201, { id: "tx-1", amount: "100.00", allocations: [{ bridge: "b" }] });
    await call(transactions, 500, { error: { code: "INFERENCE_FAILED", details: { transactionId: "tx-2" } } });
    await call(transactions, 422, { error: { code: "VALIDATION_ERROR", details: { errors: [] } } });
    await call(transactions, 201, { id: "tx-3" }, false); // no finish: a client abort
    await call(routeStatusProducer(port, "comparison"), 201, { id: "cmp-1" });

    assert.deepEqual(published, [
      { userId: "u1", kind: "transaction", recordId: "tx-1", status: "completed" },
      { userId: "u1", kind: "transaction", recordId: "tx-2", status: "failed", code: "INFERENCE_FAILED" },
      { userId: "u1", kind: "comparison", recordId: "cmp-1", status: "completed" },
    ]);
  });

  it("AD-7 §5.3: only the first successful res.json is captured, and a throwing one captures nothing", async () => {
    const published: unknown[] = [];
    const port = createRouteStatusPort({ schedule: (fn) => fn() });
    port.subscribe((e) => published.push(e));
    const finishers: Array<() => void> = [];
    let thrown = 0;
    const res = {
      statusCode: 201,
      calls: 0,
      json(this: { calls: number }, _payload?: unknown) {
        this.calls += 1;
        if (this.calls === 2) throw new Error("ERR_HTTP_HEADERS_SENT");
        return this;
      },
      on(event: string, listener: () => void) {
        if (event === "finish") finishers.push(listener);
        return this;
      },
    } as unknown as Response;
    const req = { user: { userId: "u1" } } as unknown as Request;
    await new Promise<void>((resolve) => routeStatusProducer(port, "transaction")(req, res, () => resolve()));
    res.json({ id: "rec-D" });
    res.statusCode = 500;
    try {
      res.json({ error: { code: "X", details: { transactionId: "rec-E" } } });
    } catch {
      thrown += 1;
    }
    finishers.forEach((l) => l());
    assert.equal(thrown, 1, "the original error propagates unchanged");
    assert.deepEqual(published, [{ userId: "u1", kind: "transaction", recordId: "rec-D", status: "completed" }]);
  });
});

// AD-6 T-1 / AD-7 §5.3 step 5, at the HTTP boundary: with the port absent,
// throwing or blocked, POST /api/v1/transactions answers identically.
describe("Phase 3.5-S: routing is independent of the status path", () => {
  it("the response, body and persisted record are identical with no port, a throwing port and a full port", async () => {
    const { createApp } = await import("../../src/app.js");
    const { createInferenceClient } = await import("../../src/inferenceClient/client.js");
    const { newToken, sha256Hex } = await import("../helpers/devTokens.js");
    const { startServer } = await import("../helpers/server.js");
    const { engineRouteResponse, requestBody } = await import("../helpers/transactions.js");
    const token = newToken();
    const users = [
      { userId: "u-analyst-1", email: "analyst@example.test", role: "analyst" as const, tokenSha256: sha256Hex(token) },
    ];
    const saved = { id: "c0a8012e-7d3b-4f5e-9a51-2b1f3c4d5e6f", createdAt: new Date("2026-11-02T10:00:00.123Z") };

    async function run(port: ReturnType<typeof createRouteStatusPort> | undefined) {
      const routed: unknown[] = [];
      const app = createApp({
        logger: silentLogger,
        users,
        inferenceClient: createInferenceClient(
          { url: "http://inference.invalid", mode: "mock", timeoutMs: 1000 },
          { logger: silentLogger, mockHandler: () => ({ status: 200, body: engineRouteResponse() }) },
        ),
        transactionPersistence: {
          async userExists() {
            return true;
          },
          async saveRouted(input) {
            // The per-request id is generated per run; everything else must match.
            routed.push({ ...input, requestId: "<generated>" });
            return saved;
          },
          async saveFailed() {
            return saved;
          },
        },
        ...(port !== undefined && { routeStatusPort: port }),
      });
      const server = await startServer(app);
      try {
        const res = await fetch(`${server.baseUrl}/api/v1/transactions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(requestBody()),
        });
        return { status: res.status, body: await res.text(), routed };
      } finally {
        await server.close();
      }
    }

    const withoutPort = await run(undefined);
    const throwing = await run({
      publish() {
        throw new Error("port is broken");
      },
      subscribe() {},
      stats: () => ({ published: 0, droppedQueueFull: 0, subscriberErrors: 0 }),
    });
    const full = await run(createRouteStatusPort({ maxQueue: 0 }));

    assert.equal(withoutPort.status, 201);
    for (const other of [throwing, full]) {
      assert.equal(other.status, withoutPort.status);
      assert.equal(other.body, withoutPort.body);
      assert.deepEqual(other.routed, withoutPort.routed);
    }
  });
});
