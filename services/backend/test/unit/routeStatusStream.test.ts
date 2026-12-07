import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createApp } from "../../src/app.js";
import { PROTOCOL_ACCEPT_HEADER, STREAM_PATH } from "../../src/observations/constants.js";
import { createObservationService } from "../../src/observations/service.js";
import { createRouteStatusPort } from "../../src/routeStatus/port.js";
import { newToken, sha256Hex } from "../helpers/devTokens.js";
import { latestBody, openStream, sendJson, startFakeIngestion, waitFor } from "../helpers/observations.js";
import { silentLogger, startServer } from "../helpers/server.js";
import { engineRouteResponse, requestBody } from "../helpers/transactions.js";

// Phase 3.5-S: route_status END TO END, over a real SSE connection.
//
// routeStatus.test.ts drives the hub directly through a FakeSink. This file
// closes the remaining gap: a real HTTP SSE stream, a real POST
// /api/v1/transactions, and the 1.1 `route_status` frame as it arrives on the
// wire. Everything it asserts is AD-7 §5: who receives a status, who does not,
// and what the frame may contain.

const OWNER = "u-analyst-1";
const OTHER = "u-viewer-1";
const ownerToken = newToken();
const otherToken = newToken();
const users = [
  { userId: OWNER, email: "analyst@example.test", role: "analyst" as const, tokenSha256: sha256Hex(ownerToken) },
  { userId: OTHER, email: "viewer@example.test", role: "viewer" as const, tokenSha256: sha256Hex(otherToken) },
];
const RECORD = "c0a8012e-7d3b-4f5e-9a51-2b1f3c4d5e6f";
/** The accept header a 1.1-capable client sends (AD7-D7(a)). */
const ACCEPT_11 = { [PROTOCOL_ACCEPT_HEADER]: "1.0, 1.1" };

async function startStack() {
  const ingestion = await startFakeIngestion((_req, res) => sendJson(res, 200, latestBody([])));
  const service = createObservationService({ url: ingestion.url, logger: silentLogger });
  const port = createRouteStatusPort();
  port.subscribe((entry) => service.hub.publishRouteStatus(entry));
  const saved = { id: RECORD, createdAt: new Date("2026-12-04T09:00:00.000Z") };
  const { createInferenceClient } = await import("../../src/inferenceClient/client.js");
  const app = createApp({
    logger: silentLogger,
    users,
    observationStreams: service.hub,
    routeStatusPort: port,
    inferenceClient: createInferenceClient(
      { url: "http://inference.invalid", mode: "mock", timeoutMs: 1000 },
      {
        logger: silentLogger,
        mockHandler: () => ({ status: 200, body: engineRouteResponse() }),
      },
    ),
    transactionPersistence: {
      async userExists() {
        return true;
      },
      async saveRouted() {
        return saved;
      },
      async saveFailed() {
        return saved;
      },
    },
  });
  const server = await startServer(app);
  return {
    baseUrl: server.baseUrl,
    streamUrl: server.baseUrl + STREAM_PATH,
    post: (token: string) =>
      fetch(`${server.baseUrl}/api/v1/transactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(requestBody()),
      }),
    /** Refused by request validation, so no record is ever persisted. */
    postInvalid: (token: string) =>
      fetch(`${server.baseUrl}/api/v1/transactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...requestBody(), amountUsd: -5 }),
      }),
    async close() {
      await service.shutdown();
      await server.close();
      await ingestion.close();
    },
  };
}

/**
 * Waits until a stream has received at least `count` frames. openStream's
 * next(n) waits for n MORE frames, which races with a snapshot that has
 * already arrived; this is absolute, so it cannot.
 */
const atLeast = (stream: { messages: unknown[] }, count: number) =>
  waitFor(() => stream.messages.length >= count);

/** Long enough for an asynchronous publication to arrive if one is coming. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 250));

describe("Phase 3.5-S route_status over a real SSE stream", () => {
  it("delivers a terminal route_status to the submitting user's own 1.1 stream", async () => {
    const stack = await startStack();
    try {
      const stream = await openStream(stack.streamUrl, ownerToken, { headers: ACCEPT_11 });
      assert.equal(stream.response.status, 200);
      assert.equal(stream.response.headers.get("content-type")?.startsWith("text/event-stream"), true);
      await atLeast(stream, 1); // the opening snapshot

      const routing = await stack.post(ownerToken);
      assert.equal(routing.status, 201);

      await atLeast(stream, 2);
      const status = stream.messages[1]!;
      assert.equal(status.event, "route_status");
      assert.equal(status.data.protocol_version, "1.1");
      assert.equal(status.data.request_kind, "transaction");
      assert.equal(status.data.record_id, RECORD);
      assert.equal(status.data.status, "completed");
      // AD-7 §5 "Content": nothing about the routing itself ever travels here.
      for (const forbidden of ["amount", "amount_usd", "corridor", "allocations", "policy", "decision_id", "requestId"]) {
        assert.equal(Object.prototype.hasOwnProperty.call(status.data, forbidden), false, forbidden);
      }
      stream.abort();
    } finally {
      await stack.close();
    }
  });

  it("sends nothing to a 1.0 client, which never negotiated 1.1 (AD7-D7(a))", async () => {
    const stack = await startStack();
    try {
      // No accept header at all: exactly what a merged D-24 client sends.
      const legacy = await openStream(stack.streamUrl, ownerToken);
      await atLeast(legacy, 1);

      assert.equal((await stack.post(ownerToken)).status, 201);
      // Give the asynchronous publication a chance to arrive before asserting
      // that it did not.
      await settle();
      assert.deepEqual(
        legacy.messages.map((m) => m.event),
        ["snapshot"],
      );
      legacy.abort();
    } finally {
      await stack.close();
    }
  });

  it("sends nothing to another user's stream, however capable it is (AD-7 §5 recipients)", async () => {
    const stack = await startStack();
    try {
      const mine = await openStream(stack.streamUrl, ownerToken, { headers: ACCEPT_11 });
      const theirs = await openStream(stack.streamUrl, otherToken, { headers: ACCEPT_11 });
      await atLeast(mine, 1);
      await atLeast(theirs, 1);

      assert.equal((await stack.post(ownerToken)).status, 201);
      await atLeast(mine, 2);
      await settle();

      assert.equal(mine.messages[1]?.event, "route_status");
      assert.deepEqual(
        theirs.messages.map((m) => m.event),
        ["snapshot"],
        "a status reached a user who did not submit the request",
      );
      mine.abort();
      theirs.abort();
    } finally {
      await stack.close();
    }
  });

  it("produces no status for a 422, which persists no record (AD-7 §5.3)", async () => {
    const stack = await startStack();
    try {
      const stream = await openStream(stack.streamUrl, ownerToken, { headers: ACCEPT_11 });
      await atLeast(stream, 1);

      const routing = await stack.postInvalid(ownerToken);
      assert.equal(routing.status, 422);

      await settle();
      assert.deepEqual(
        stream.messages.map((m) => m.event),
        ["snapshot"],
        "a rejected request must produce no route_status",
      );
      stream.abort();
    } finally {
      await stack.close();
    }
  });

  it("keeps stream_seq consecutive across the snapshot and the status", async () => {
    const stack = await startStack();
    try {
      const stream = await openStream(stack.streamUrl, ownerToken, { headers: ACCEPT_11 });
      await atLeast(stream, 1);
      assert.equal((await stack.post(ownerToken)).status, 201);
      await atLeast(stream, 2);

      const seqs = stream.messages.map((m) => m.data.stream_seq);
      assert.deepEqual(seqs, [1, 2]);
      stream.abort();
    } finally {
      await stack.close();
    }
  });
});
