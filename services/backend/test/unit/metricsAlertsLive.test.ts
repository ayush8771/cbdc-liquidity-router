import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate, parseExposition, type Snapshot } from "../../src/metrics/alerts.js";
import { createCollector, createInstruments } from "../../src/metrics/instruments.js";
import { handle } from "../../src/metrics/surface.js";
import { createPoller, faultClassFor, type FetchOutcome } from "../../src/observations/poller.js";
import { createObservationStore } from "../../src/observations/store.js";
import { FakeClock, eventAt, latestBody, makeEvent, uuid } from "../helpers/observations.js";
import { silentLogger } from "../helpers/server.js";

// Phase 3.7-L, slice S4: the five alerts 3.7-S could only assert SILENT.
//
// `metricsAlerts.test.ts` proves every §7.3 rule against hand-built samples,
// which is what Q-4 asked for and remains the authority on the WINDOW
// semantics. What it could not do is fire Q-1, Q-2, S-2, S-3 and B-1: three of
// them read counters nothing in the backend wrote, and `down` was a status the
// backend could not reach. 3.7-S recorded that as limitation L-A2 — "asserted
// silent is not a pass".
//
// So every sample here comes from the REAL producers: the real instruments on
// the real registry, the real store and the real poller recording into them,
// the real gauge collector, and the exposition text rendered by the real
// metrics surface and parsed back the way a scrape would. The only thing this
// file constructs is the fault itself.
//
// The envelopes come from the existing test helper and reach nothing but a
// store built here (owner decision Q-6): there is no path from this file into
// the service, no route, no socket and no database.
//
// What stays a limitation, and does not become a pass here: the three windows
// no test can cover (Q-1's 15 minutes, F-1's 24 hours, L-1/L-2's 5 minutes) are
// still the other file's to assert. This one fires the CONDITIONS.

const T0 = Date.parse("2026-12-06T10:00:00.000Z");
const MINUTE = 60_000;

/** The exposition a scrape would read, through the real surface. */
function scrape(registry: Parameters<typeof handle>[0]["registry"], collect?: () => void): string {
  const answer = handle({ registry, collect }, "GET", "/metrics");
  assert.equal(answer.status, 200);
  return answer.body;
}

/**
 * `steps` mutations of the live registry, one snapshot after each, a minute
 * apart. Long enough to cover every window these five rules use.
 */
function series(bundle: ReturnType<typeof createInstruments>, steps: number, step: (n: number) => void, collect?: () => void): Snapshot[] {
  const snapshots: Snapshot[] = [];
  for (let n = 0; n < steps; n += 1) {
    step(n);
    snapshots.push({ atMs: T0 + n * MINUTE, samples: parseExposition(scrape(bundle.registry, collect)) });
  }
  return snapshots;
}

/** Lets the poll in flight settle; FakeClock drives time, not the microtask queue. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

const firing = (snapshots: readonly Snapshot[]): string[] => evaluate(snapshots).map((f) => f.id);

/** Criterion 4's other half: the defect counters never move. */
function assertNoDefect(snapshots: readonly Snapshot[]): void {
  const ids = firing(snapshots);
  assert.ok(!ids.includes("G-1"), "G-1 (unaccounted event) must not fire");
  assert.ok(!ids.includes("G-2"), "G-2 (newest value dropped) must not fire");
  const text = snapshots[snapshots.length - 1]?.samples ?? [];
  for (const name of ["observation_unaccounted_total", "stream_newest_dropped_total"]) {
    const total = text.filter((s) => s.name === name).reduce((a, s) => a + s.value, 0);
    assert.equal(total, 0, `${name} must stay zero`);
  }
}

describe("3.7-L S4: Q-1 fires from the real store's own quarantine outcomes", () => {
  it("one quarantined envelope in eleven puts the real counter over 5%", () => {
    const bundle = createInstruments("fx.sim.local");
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments: bundle.instruments });
    // 9.1% quarantined: over the threshold, and not by a hair's breadth.
    const snapshots = series(bundle, 20, (n) => {
      if (n !== 0) return;
      store.ingest(makeEvent({ status: "quarantined" }), T0);
      for (let i = 0; i < 10; i += 1) store.ingest(eventAt(T0 + i * 2000), T0 + i * 2000);
    });
    assert.ok(firing(snapshots).includes("Q-1"), `Q-1 did not fire: ${firing(snapshots).join(",")}`);
    assertNoDefect(snapshots);
  });

  it("and does not fire when every event validates: the negative control", () => {
    const bundle = createInstruments("fx.sim.local");
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments: bundle.instruments });
    const snapshots = series(bundle, 20, (n) => {
      store.ingest(eventAt(T0 + n * 2000), T0 + n * 2000);
    });
    assert.ok(!firing(snapshots).includes("Q-1"));
  });
});

describe("3.7-L S4: Q-2 fires from the real store's own event_id conflicts", () => {
  it("two conflicts between consecutive scrapes fire the conflict loop", () => {
    const bundle = createInstruments("fx.sim.local");
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments: bundle.instruments });
    const snapshots = series(bundle, 10, (n) => {
      // The C-1 failure mode: one id, then the same id with other content.
      for (const pair of [["USD", "INR"], ["EUR", "USD"]] as const) {
        const id = uuid();
        const at = T0 + n * 4000;
        store.ingest(eventAt(at, { eventId: id, base: pair[0], quote: pair[1], rate: "1.0" }), at);
        store.ingest(eventAt(at + 1000, { eventId: id, base: pair[0], quote: pair[1], rate: "2.0" }), at + 1000);
      }
    });
    assert.ok(firing(snapshots).includes("Q-2"), `Q-2 did not fire: ${firing(snapshots).join(",")}`);
    assertNoDefect(snapshots);
  });

  it("and one conflict per interval is below the threshold: the negative control", () => {
    const bundle = createInstruments("fx.sim.local");
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments: bundle.instruments });
    const snapshots = series(bundle, 10, (n) => {
      const id = uuid();
      const at = T0 + n * 4000;
      store.ingest(eventAt(at, { eventId: id, rate: "1.0" }), at);
      store.ingest(eventAt(at + 1000, { eventId: id, rate: "2.0" }), at + 1000);
    });
    assert.ok(!firing(snapshots).includes("Q-2"));
  });
});

describe("3.7-L S4: B-1 fires from a real trust-boundary refusal", () => {
  it("real data offered where only synthetic is admitted is a boundary fault, not a schema slip", () => {
    const bundle = createInstruments("fx.sim.local");
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments: bundle.instruments });
    const snapshots = series(bundle, 3, (n) => {
      if (n !== 0) return;
      // `not_synthetic`: the refusal AD11-D5 and D-16 exist for. The envelope
      // is otherwise valid, so this is the boundary's decision and not a parser's.
      const refused = store.ingest(makeEvent({ provenanceClass: "real" }), T0);
      assert.deepEqual(refused, { kind: "rejected", reason: "not_synthetic" });
    });
    assert.ok(firing(snapshots).includes("B-1"), `B-1 did not fire: ${firing(snapshots).join(",")}`);
    assertNoDefect(snapshots);
  });

  it("a malformed envelope is NOT a boundary violation: the negative control", () => {
    const bundle = createInstruments("fx.sim.local");
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments: bundle.instruments });
    const snapshots = series(bundle, 3, (n) => {
      if (n !== 0) return;
      assert.equal(store.ingest({ not: "an envelope" }, T0).kind, "rejected");
    });
    assert.ok(!firing(snapshots).includes("B-1"), "a schema refusal must not raise a safety alert");
  });
});

describe("3.7-L S4: S-3 fires from the real poller's own rate-limited faults", () => {
  const throttled: FetchOutcome = {
    kind: "response",
    status: 429,
    contentType: "application/json",
    retryAfter: "1",
    body: Buffer.from("{}"),
  };

  it("a source answering 429 raises the rate_limited class on every poll", async () => {
    const bundle = createInstruments("fx.sim.local");
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments: bundle.instruments });
    const clock = new FakeClock(T0);
    const poller = createPoller({
      fetch: async () => throttled,
      store,
      logger: silentLogger,
      clock,
      instruments: bundle.instruments,
    });
    poller.start();
    const snapshots: Snapshot[] = [];
    for (let n = 0; n < 12; n += 1) {
      await settle();
      // Labelled from the clock that drove the poller, not from the loop counter: a
      // snapshot stamped a minute apart while the producer advanced a second is the
      // mislabelling L-N3 records, and it would misrepresent the rule's own window.
      snapshots.push({ atMs: clock.now(), samples: parseExposition(scrape(bundle.registry)) });
      clock.advance(60_000);
    }
    poller.stop();
    assert.ok(firing(snapshots).includes("S-3"), `S-3 did not fire: ${firing(snapshots).join(",")}`);
    assertNoDefect(snapshots);
  });

  it("the classes are the adapter's own set, and 429 is the only rate-limited one", () => {
    assert.equal(faultClassFor("http_429"), "rate_limited");
    assert.equal(faultClassFor("http_5xx"), "provider_unavailable");
    assert.equal(faultClassFor("network"), "transient_network");
    assert.equal(faultClassFor("contract_fault"), "contract_violation");
  });
});

describe("3.7-L S4: S-2 fires when the source is down rather than merely out", () => {
  /**
   * A REAL poller driven to the outcome under test, with the collector reading its real
   * `permanentFault()` — not a hand-written lambda. The adversarial review of this milestone
   * caught that: with a stubbed GaugeSources, `Poller.permanentFault` could be deleted
   * outright and this suite would still pass while `down` became unreachable in production.
   *
   * `contract_fault` is a real 403 from the source; the recoverable control is a real 500.
   */
  async function snapshotsFor(outcome: FetchOutcome): Promise<Snapshot[]> {
    const bundle = createInstruments("fx.sim.local");
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments: bundle.instruments });
    const clock = new FakeClock(T0);
    const poller = createPoller({
      fetch: async () => outcome,
      store,
      logger: silentLogger,
      clock,
      instruments: bundle.instruments,
    });
    const collect = createCollector(bundle.registry, {
      sourceId: "fx.sim.local",
      status: () => poller.status(),
      permanentFault: () => poller.permanentFault(),
      connections: () => 0,
      values: () => [],
    });
    poller.start();
    const snapshots: Snapshot[] = [];
    // Enough failed polls, and enough elapsed time to COVER S-1's own 60 s window — the
    // negative control asserts S-1 fires, and a rule with a window is never claimed from a
    // shorter series.
    for (let n = 0; n < 10; n += 1) {
      await settle();
      clock.advance(15_000);
      await settle();
      // atMs comes from the clock that drove the producer, never from a separate count:
      // a label that disagrees with the samples is the L-N3 defect class.
      snapshots.push({ atMs: clock.now(), samples: parseExposition(scrape(bundle.registry, collect)) });
    }
    poller.stop();
    return snapshots;
  }

  const refused: FetchOutcome = {
    kind: "response",
    status: 403,
    contentType: "application/json",
    retryAfter: undefined,
    body: Buffer.from("{}"),
  };
  const unavailable: FetchOutcome = { ...refused, status: 500 };

  it("a permanent fault under an outage is `down`, and S-2 is paged", async () => {
    const snapshots = await snapshotsFor(refused);
    const ids = firing(snapshots);
    assert.ok(ids.includes("S-2"), `S-2 did not fire: ${ids.join(",")}`);
    assert.equal(evaluate(snapshots).find((f) => f.id === "S-2")?.severity, "error_paged");
    // The difference S-2 exists to make actionable: `outage` is gone, so the
    // two are never both claimed of one source.
    const newest = snapshots[snapshots.length - 1]?.samples ?? [];
    const at = (status: string) =>
      newest.find((s) => s.name === "observation_source_status" && s.labels.status === status)?.value;
    assert.equal(at("down"), 1);
    assert.equal(at("outage"), 0);
    assertNoDefect(snapshots);
  });

  it("a recoverable outage stays `outage`, and only S-1 fires: the negative control", async () => {
    const snapshots = await snapshotsFor(unavailable);
    const ids = firing(snapshots);
    assert.ok(!ids.includes("S-2"), "a recoverable outage must never page S-2");
    assert.ok(ids.includes("S-1"));
  });
});
