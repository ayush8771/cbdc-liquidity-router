import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_STREAMS_TOTAL, PROFILE, SOURCE_ID } from "../../src/observations/constants.js";
import { createObservationStore } from "../../src/observations/store.js";
import { createStreamHub, type Slot } from "../../src/observations/streamHub.js";
import { createInstruments } from "../../src/metrics/instruments.js";
import { parseExposition, sum } from "../../src/metrics/alerts.js";
import { FakeClock, FakeSink, eventAt, iso } from "../helpers/observations.js";
import { silentLogger } from "../helpers/server.js";

// Phase 3.7-S, slice S3 — resilience and degradation.
//
// AD-9 §3.1 to §3.3 at their exact boundaries, with a FAKE CLOCK as AD-1 §3.7
// requires for threshold tests, read from the frames the REAL hub writes rather
// than from the pure freshness function: these are the wire values a browser
// would receive. Acceptance: A-5's boundary half, AD-8 N-5, N-6's server side,
// N-16's server side, and R-6's graceful shutdown under full load.
//
// What this file deliberately does NOT claim:
//   - the browser half of N-6 (the panel's own states) is Dev C's acceptance
//     suite and the Playwright run, not a node:test;
//   - AD-9 §4.2's no-silent-policy-substitution rule is already enforced and
//     already tested on the routing side (comparisons.test.ts: an unavailable
//     policy is reported in `skipped` with the engine's own message, and a
//     result for a policy that was not requested makes the response invalid);
//     3.7-S asserts it by citation, and adds no second copy of those tests.

const T0 = Date.parse("2026-12-04T10:00:00.000Z");

function harness(options: { instruments?: ReturnType<typeof createInstruments> } = {}) {
  const clock = new FakeClock(T0);
  const bundle = options.instruments;
  const store = createObservationStore({ logger: silentLogger, now: () => clock.now(), instruments: bundle?.instruments });
  let status: "starting" | "ok" | "outage" = "ok";
  const hub = createStreamHub({
    lookup: (base, quote) => store.current(base, quote),
    sourceStatus: () => status,
    logger: silentLogger,
    clock,
    instruments: bundle?.instruments,
  });
  const open = (sink = new FakeSink(), user = "u1") => {
    const reserved = hub.reserve(user);
    assert.ok(reserved.ok, "a slot was expected");
    hub.open((reserved as { slot: Slot }).slot, sink);
    return sink;
  };
  return { clock, store, hub, open, setStatus: (s: typeof status) => (status = s) };
}

/** The USD/INR value of the newest message on a sink. */
function newestValue(sink: FakeSink): { age_ms: number | null; freshness: string; hasEvent: boolean } {
  const message = sink.messages()[sink.messages().length - 1];
  assert.ok(message !== undefined);
  const data = message.data as Record<string, unknown>;
  const value =
    data.type === "snapshot"
      ? (data.values as Array<Record<string, unknown>>).find((v) => v.quote_currency === "INR")
      : (data.value as Record<string, unknown>);
  assert.ok(value !== undefined, "no USD/INR value in the newest message");
  return {
    age_ms: value.age_ms as number | null,
    freshness: value.freshness as string,
    hasEvent: value.event !== null,
  };
}

describe("AD-9 §3.1: the fresh, stale and unavailable boundaries (N-5)", () => {
  it("is fresh at exactly stale_after_ms and stale one millisecond later", () => {
    const { clock, store, open } = harness();
    store.ingest(eventAt(T0), T0);
    clock.set(T0 + PROFILE.stale_after_ms);
    assert.deepEqual(newestValue(open()), { age_ms: 6000, freshness: "fresh", hasEvent: true });
    clock.set(T0 + PROFILE.stale_after_ms + 1);
    assert.deepEqual(newestValue(open()), { age_ms: 6001, freshness: "stale", hasEvent: true });
  });

  it("is stale at exactly unavailable_after_ms and unavailable one millisecond later", () => {
    const { clock, store, open } = harness();
    store.ingest(eventAt(T0), T0);
    clock.set(T0 + 30000);
    assert.deepEqual(newestValue(open()), { age_ms: 30000, freshness: "stale", hasEvent: true });
    clock.set(T0 + 30001);
    // AD-9 §3.2: withdrawn. No number, no event, no age.
    assert.deepEqual(newestValue(open()), { age_ms: null, freshness: "unavailable", hasEvent: false });
  });

  it("keeps the watermark after withdrawal, so a later event is still ordered against it (AD-1 §3.4)", () => {
    const { clock, store, open } = harness();
    store.ingest(eventAt(T0), T0);
    clock.set(T0 + 60000);
    assert.equal(newestValue(open()).hasEvent, false, "the number is withheld");
    assert.ok(store.current("USD", "INR") !== undefined, "the event itself is kept as the watermark");
    // An OLDER event is still late against the withdrawn watermark: withdrawal
    // is a display rule, never a reset of the ordering state.
    assert.equal(store.ingest(eventAt(T0 - 1000), clock.now()).kind, "late");
  });
});

describe("AD-9 §3.2: a value only degrades, and nothing substitutes for it", () => {
  it("degrades fresh, then stale, then unavailable, and never improves without an event", () => {
    const { clock, store, hub, open } = harness();
    store.ingest(eventAt(T0), T0);
    const sink = open();
    const seen: string[] = [newestValue(sink).freshness];
    for (const at of [T0 + 6001, T0 + 20000, T0 + 30001, T0 + 45000]) {
      clock.set(at);
      hub.publishUpdate("USD", "INR");
      seen.push(newestValue(sink).freshness);
    }
    assert.deepEqual(seen, ["fresh", "stale", "stale", "unavailable", "unavailable"]);
  });

  it("only a newer event improves a value, and it rebases the age", () => {
    const { clock, store, hub, open } = harness();
    store.ingest(eventAt(T0), T0);
    const sink = open();
    clock.set(T0 + 31000);
    hub.publishUpdate("USD", "INR");
    assert.equal(newestValue(sink).freshness, "unavailable");
    const t2 = T0 + 31500;
    store.ingest(eventAt(t2), t2);
    clock.set(t2 + 10);
    hub.publishUpdate("USD", "INR");
    assert.deepEqual(newestValue(sink), { age_ms: 10, freshness: "fresh", hasEvent: true });
  });

  it("never carries another pair's value into an unavailable one", () => {
    const { clock, store, open } = harness();
    store.ingest(eventAt(T0, { base: "EUR", quote: "USD" }), T0);
    clock.set(T0 + 100);
    const snapshot = (open().messages()[0] as { data: Record<string, unknown> }).data;
    const values = snapshot.values as Array<Record<string, unknown>>;
    assert.equal(values.length, 4, "exactly the four allowlisted pairs, in their fixed order");
    const inr = values.find((v) => v.quote_currency === "INR");
    assert.deepEqual([inr?.event, inr?.age_ms, inr?.freshness], [null, null, "unavailable"]);
    const usd = values.find((v) => v.quote_currency === "USD");
    assert.equal(usd?.freshness, "fresh", "the pair that has an event is unaffected");
  });
});

describe("AD-9 §3.3: an outage and a reconnect do not refresh an age", () => {
  it("a source outage leaves the age advancing on the same thresholds", () => {
    const { clock, store, hub, open, setStatus } = harness();
    store.ingest(eventAt(T0), T0);
    const sink = open();
    setStatus("outage");
    hub.publishHeartbeat();
    clock.set(T0 + 7000);
    hub.publishUpdate("USD", "INR");
    const value = newestValue(sink);
    assert.equal(value.freshness, "stale", "an outage does not reset the age");
    assert.equal(value.age_ms, 7000);
    const heartbeat = sink.messages().find((m) => m.event === "heartbeat");
    assert.equal((heartbeat?.data.source as { status: string }).status, "outage", "the outage is reported apart from the value");
  });

  it("a reconnect alone refreshes nothing: the new snapshot carries the same aged value", () => {
    const { clock, store, open } = harness();
    store.ingest(eventAt(T0), T0);
    open();
    clock.set(T0 + 9000);
    // A second stream is a reconnection as far as the server is concerned.
    assert.deepEqual(newestValue(open()), { age_ms: 9000, freshness: "stale", hasEvent: true });
  });

  it("a poll that brings no new event does not change the value either", () => {
    const { clock, store, hub, open } = harness();
    const event = eventAt(T0);
    store.ingest(event, T0);
    const sink = open();
    clock.set(T0 + 8000);
    // The SAME event redelivered, event_id included: a duplicate, which
    // changes no state. (A second event with the same source_timestamp but a
    // different id is a tie conflict, which is a different rule.)
    assert.equal(store.ingest(JSON.parse(JSON.stringify(event)), clock.now()).kind, "duplicate");
    hub.publishUpdate("USD", "INR");
    assert.equal(newestValue(sink).age_ms, 8000);
  });
});

describe("AD-8 §6.3: backpressure keeps the newest value and counts what it drops (N-14)", () => {
  it("coalesces superseded updates, sends the newest on drain, and drops nothing unsuperseded", () => {
    const bundle = createInstruments(SOURCE_ID);
    const { clock, store, hub, open } = harness({ instruments: bundle });
    store.ingest(eventAt(T0), T0);
    const sink = open();
    sink.full = true;
    // One blocked write, then three updates that supersede each other.
    hub.publishUpdate("USD", "INR");
    for (const [i, at] of [T0 + 2000, T0 + 4000, T0 + 6000].entries()) {
      store.ingest(eventAt(at, { rate: `1.00000${i}` }), at);
      clock.set(at);
      hub.publishUpdate("USD", "INR");
    }
    sink.full = false;
    sink.emit("drain");
    const snapshot = { atMs: clock.now(), samples: parseExposition(bundle.registry.render()) };
    assert.equal(sum(snapshot, "stream_newest_dropped_total"), 0, "G-2: only superseded values may be dropped");
    assert.ok(sum(snapshot, "stream_coalesced_updates_total") >= 2, "the superseded updates were counted");
    assert.ok(sum(snapshot, "stream_backpressure_events_total") >= 1);
    // The value written after the drain is the CURRENT one, rebuilt at write.
    const last = newestValue(sink);
    assert.equal(last.age_ms, 0);
    assert.equal(last.freshness, "fresh");
  });

  it("destroys a stream that does not drain within the timeout, and counts it", () => {
    const bundle = createInstruments(SOURCE_ID);
    const { clock, store, hub, open } = harness({ instruments: bundle });
    store.ingest(eventAt(T0), T0);
    const sink = open();
    sink.full = true;
    hub.publishUpdate("USD", "INR");
    assert.equal(sink.destroyed, false);
    clock.advance(10_000);
    assert.equal(sink.destroyed, true, "no drain within 10 s destroys the stream");
    const snapshot = { atMs: clock.now(), samples: parseExposition(bundle.registry.render()) };
    assert.equal(sum(snapshot, "stream_destroyed_no_drain_total"), 1);
    assert.equal(hub.stats().total, 0, "the slot was released");
  });

  it("refuses a stream past the limits and counts the refusal, without evicting one", () => {
    const bundle = createInstruments(SOURCE_ID);
    const { hub } = harness({ instruments: bundle });
    const sinks: FakeSink[] = [];
    for (let i = 0; i < MAX_STREAMS_TOTAL; i += 1) {
      const reserved = hub.reserve(`user${i}`);
      assert.ok(reserved.ok, `slot ${i}`);
      const sink = new FakeSink();
      sinks.push(sink);
      hub.open((reserved as { slot: Slot }).slot, sink);
    }
    const refused = hub.reserve("user-last");
    assert.deepEqual(refused, { ok: false, reason: "limit" });
    assert.equal(hub.stats().total, MAX_STREAMS_TOTAL, "no existing stream was evicted");
    assert.ok(sinks.every((s) => !s.destroyed));
    const snapshot = { atMs: T0, samples: parseExposition(bundle.registry.render()) };
    assert.equal(sum(snapshot, "stream_rejections_total", { code: "STREAM_LIMIT" }), 1);
  });
});

describe("AD-8 §8.2 and R-6: graceful shutdown under full load", () => {
  it("ends every one of the 20 streams and settles well inside the 10 s grace period", async () => {
    const { clock, store, hub } = harness();
    store.ingest(eventAt(T0), T0);
    const sinks: FakeSink[] = [];
    for (let i = 0; i < MAX_STREAMS_TOTAL; i += 1) {
      const reserved = hub.reserve(`user${i}`);
      assert.ok(reserved.ok);
      const sink = new FakeSink();
      // Every stream is blocked mid-write: the tightest case, which is why
      // R-6 is measured under load rather than idle.
      sink.full = true;
      sinks.push(sink);
      hub.open((reserved as { slot: Slot }).slot, sink);
    }
    hub.publishUpdate("USD", "INR");
    const started = clock.now();
    const done = hub.shutdown();
    // The refusal is immediate, before any stream has gone.
    assert.equal(hub.isShuttingDown(), true);
    assert.deepEqual(hub.reserve("new-user"), { ok: false, reason: "shutting_down" });
    // end() was called on each; a sink that never closes is destroyed after 1 s.
    assert.ok(sinks.every((s) => s.ended));
    clock.advance(1000);
    await done;
    assert.ok(sinks.every((s) => s.destroyed || s.ended));
    assert.equal(hub.stats().total, 0, "every slot was released");
    assert.ok(clock.now() - started <= 1000, "the stream half of the budget is 1 s of the 10 s grace period");
  });

  it("leaves no timer behind, so the process has nothing holding it open", async () => {
    const { clock, hub } = harness();
    for (let i = 0; i < 5; i += 1) {
      const reserved = hub.reserve(`user${i}`);
      assert.ok(reserved.ok);
      const sink = new FakeSink();
      hub.open((reserved as { slot: Slot }).slot, sink);
      sink.emit("close");
    }
    const done = hub.shutdown();
    clock.advance(1000);
    await done;
    assert.equal(clock.pending(), 0, "no heartbeat or drain timer survives the shutdown");
  });
});

describe("AD-5 §8.4 / N-16: a source with no timestamp is never served", () => {
  it("rejects a null source_timestamp rather than ageing it from retrieved_at", () => {
    const { store } = harness();
    const result = store.ingest(eventAt(T0, { sourceTimestamp: null }), T0);
    assert.deepEqual(result, { kind: "rejected", reason: "null_source_timestamp" });
    assert.equal(store.current("USD", "INR"), undefined);
  });

  it("withholds a future timestamp instead of showing it as current", () => {
    const { store } = harness();
    const future = store.ingest(eventAt(T0 + 5000), T0);
    assert.equal(future.kind, "future");
    assert.equal(store.current("USD", "INR"), undefined);
    // Exactly at the 1 s tolerance it is accepted, which is the boundary.
    assert.equal(store.ingest(eventAt(T0 + 1000, { retrievedAt: iso(T0), emittedAt: iso(T0) }), T0).kind, "update");
  });
});
