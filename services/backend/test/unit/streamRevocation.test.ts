import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createObservationStore } from "../../src/observations/store.js";
import { createStreamHub, type StreamHub } from "../../src/observations/streamHub.js";
import { silentLogger } from "../helpers/server.js";
import { FakeClock, FakeSink } from "../helpers/observations.js";

// Session-specific stream revocation (AD10-D13 with D-27 correction C1).
// D-27 §6 tests S-1, S-2 and S-3 at the hub, plus the AD-6 B-3 boundary: the
// hub learns about sessions only through plain function values passed in by
// app.ts or server.ts, never through an import.

function hub(options: { verifySession?: (id: string) => Promise<boolean> } = {}): {
  hub: StreamHub;
  clock: FakeClock;
} {
  const clock = new FakeClock();
  const store = createObservationStore({ logger: silentLogger, now: () => clock.now() });
  return {
    clock,
    hub: createStreamHub({
      lookup: (b, q) => store.current(b, q),
      sourceStatus: () => "ok",
      logger: silentLogger,
      clock,
      verifySession: options.verifySession,
    }),
  };
}

/** Opens a stream for one user and session, and returns its sink. */
function open(h: StreamHub, userId: string, sessionIdSha256?: string): FakeSink {
  const reserved = h.reserve(userId, sessionIdSha256);
  assert.ok(reserved.ok, "a slot was expected");
  const sink = new FakeSink();
  h.open(reserved.slot, sink);
  return sink;
}

const SESSION_A = "a".repeat(64);
const SESSION_B = "b".repeat(64);

describe("closeSession (S-1, S-2)", () => {
  it("closes the streams of one session", () => {
    const { hub: h } = hub();
    const sink = open(h, "u-analyst-1", SESSION_A);
    assert.equal(h.stats().total, 1);

    assert.equal(h.closeSession(SESSION_A), 1);
    assert.equal(h.stats().total, 0);
    assert.equal(h.stats().reserved, 0, "the slot is released");
    assert.ok(sink.destroyed, "the connection is destroyed");
  });

  it("leaves the SAME user's other session open (C1)", () => {
    const { hub: h } = hub();
    // One user, two sessions: two browsers, or two devices.
    const first = open(h, "u-analyst-1", SESSION_A);
    const second = open(h, "u-analyst-1", SESSION_B);

    assert.equal(h.closeSession(SESSION_A), 1);
    assert.ok(first.destroyed);
    assert.ok(!second.destroyed, "revoking one session must not end the user's other session");
    assert.equal(h.stats().total, 1);
    assert.equal(h.stats().byUser["u-analyst-1"], 1);

    // The second session still receives data.
    const before = second.writes.length;
    h.publishHeartbeat();
    assert.ok(second.writes.length > before);
  });

  it("closes every stream of the revoked session, and only those", () => {
    const { hub: h } = hub();
    const mineOne = open(h, "u-analyst-1", SESSION_A);
    const mineTwo = open(h, "u-analyst-1", SESSION_A);
    const other = open(h, "u-analyst-1", SESSION_B);
    const someoneElse = open(h, "u-viewer-1", SESSION_B);

    assert.equal(h.closeSession(SESSION_A), 2);
    assert.ok(mineOne.destroyed);
    assert.ok(mineTwo.destroyed);
    assert.ok(!other.destroyed);
    assert.ok(!someoneElse.destroyed);
  });

  it("is a no-op for an unknown session, and for dev-mode streams with none", () => {
    const { hub: h } = hub();
    const devStream = open(h, "u-analyst-1"); // AUTH_MODE=dev: no session
    assert.equal(h.closeSession(SESSION_A), 0);
    assert.equal(h.closeSession("c".repeat(64)), 0);
    assert.ok(!devStream.destroyed, "a dev-mode stream is never revoked");
    assert.equal(h.stats().total, 1);
  });

  it("closing twice is harmless", () => {
    const { hub: h } = hub();
    open(h, "u-analyst-1", SESSION_A);
    assert.equal(h.closeSession(SESSION_A), 1);
    assert.equal(h.closeSession(SESSION_A), 0);
  });

  it("frees the slot, so the user can open a new stream at the limit", () => {
    const { hub: h } = hub();
    for (let i = 0; i < 3; i += 1) open(h, "u-analyst-1", SESSION_A);
    assert.equal(h.reserve("u-analyst-1", SESSION_A).ok, false, "at the per-user limit of 3");
    h.closeSession(SESSION_A);
    assert.equal(h.reserve("u-analyst-1", SESSION_A).ok, true);
  });
});

describe("the heartbeat backstop (S-3)", () => {
  it("closes a stream whose session has vanished from the store", async () => {
    const live = new Set([SESSION_A]);
    const { hub: h, clock } = hub({ verifySession: async (id) => live.has(id) });
    const sink = open(h, "u-analyst-1", SESSION_A);

    clock.advance(15000); // one heartbeat
    await Promise.resolve();
    assert.ok(!sink.destroyed, "a live session survives its heartbeat");

    live.delete(SESSION_A);
    clock.advance(15000);
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(sink.destroyed, "a session gone from the store closes within one heartbeat");
    assert.equal(h.stats().total, 0);
  });

  it("checks only the stream's own session, so one user's other session survives", async () => {
    const live = new Set([SESSION_B]);
    const { hub: h, clock } = hub({ verifySession: async (id) => live.has(id) });
    const revoked = open(h, "u-analyst-1", SESSION_A);
    const kept = open(h, "u-analyst-1", SESSION_B);

    clock.advance(15000);
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(revoked.destroyed);
    assert.ok(!kept.destroyed);
  });

  it("closes the stream when the backstop throws, within one heartbeat (AD-10 §4.3 item 9)", async () => {
    const { hub: h, clock } = hub({
      verifySession: async () => {
        throw new Error("store down");
      },
    });
    const sink = open(h, "u-analyst-1", SESSION_A);
    clock.advance(15000);
    await new Promise((resolve) => setImmediate(resolve));
    // A rejected check cannot confirm the session, so the stream closes rather
    // than staying open for the length of the outage. The client reconnects and
    // the middleware answers 503, never 401.
    assert.ok(sink.destroyed);
    assert.equal(h.stats().total, 0);
  });

  it("never asks about a dev-mode stream, which has no session", async () => {
    const asked: string[] = [];
    const { hub: h, clock } = hub({
      verifySession: async (id) => {
        asked.push(id);
        return false;
      },
    });
    const sink = open(h, "u-analyst-1");
    clock.advance(15000);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(asked, []);
    assert.ok(!sink.destroyed);
  });

  it("still sends the heartbeat it is attached to", async () => {
    const { hub: h, clock } = hub({ verifySession: async () => true });
    const sink = open(h, "u-analyst-1", SESSION_A);
    const before = sink.writes.length;
    clock.advance(15000);
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(sink.writes.length > before, "the backstop must not replace the heartbeat");
    assert.ok(sink.writes.join("").includes("heartbeat"));
  });
});
