import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RULES, evaluate, parseExposition, type Snapshot } from "../../src/metrics/alerts.js";
import { createObservabilityRegistry } from "../../src/metrics/catalogue.js";
import type { Registry } from "../../src/metrics/registry.js";

// Phase 3.7-S, slice S1: acceptance criterion A-2 / AD-8 N-9 — "§7.3's alerts
// fire on their conditions and do NOT fire on the excluded states". Owner
// decision Q-4 keeps alerts as RULE DEFINITIONS AND TESTS, with no outbound
// delivery of any kind (X-10), so this file IS the acceptance evidence for the
// rules themselves: each test is a synthetic fault injected into the metric
// samples, with its negative control.

const T0 = Date.parse("2026-12-04T10:00:00.000Z");
const MINUTE = 60_000;

/** A series of snapshots from one registry mutator, one per step. */
function series(steps: ReadonlyArray<(r: Registry) => void>, stepMs = MINUTE): Snapshot[] {
  const registry = createObservabilityRegistry();
  const snapshots: Snapshot[] = [];
  for (const [i, step] of steps.entries()) {
    step(registry);
    snapshots.push({ atMs: T0 + i * stepMs, samples: parseExposition(registry.render()) });
  }
  return snapshots;
}

/** Thirty minutes of identical samples: enough to cover every window but F-1's. */
function steady(step: (r: Registry) => void): Snapshot[] {
  return series(new Array(31).fill(step));
}

const ids = (snapshots: readonly Snapshot[]): string[] => evaluate(snapshots).map((f) => f.id);

describe("AD-8 §7.3: every alert has a definition, a window and a responder", () => {
  it("covers exactly the §7.3 table", () => {
    assert.deepEqual(
      RULES.map((r) => r.id),
      ["L-1", "L-2", "S-1", "S-2", "S-3", "Q-1", "Q-2", "F-1", "C-1", "C-2", "G-1", "G-2", "B-1"],
    );
    for (const rule of RULES) {
      assert.ok(rule.responder.length > 20, `${rule.id} has no responder action`);
      assert.ok(["warning", "error", "error_paged"].includes(rule.severity));
    }
  });

  it("fires nothing at all on an idle, healthy surface (the negative control)", () => {
    assert.deepEqual(ids(steady(() => {})), []);
  });
});

describe("latency alerts L-1 and L-2", () => {
  it("L-1 fires when the p95 of delivery latency stays above 1000 ms", () => {
    const fired = ids(
      steady((r) => {
        for (const ms of [2000, 2000, 2000]) {
          r.observe("observation_delivery_latency_ms", { source_id: "s", event_type: "fx_rate" }, ms);
        }
      }),
    );
    assert.ok(fired.includes("L-1"));
  });

  it("L-1 does not fire on latency inside the budget", () => {
    const fired = ids(
      steady((r) => r.observe("observation_delivery_latency_ms", { source_id: "s", event_type: "fx_rate" }, 300)),
    );
    assert.ok(!fired.includes("L-1"));
    assert.ok(!fired.includes("L-2"));
  });

  it("L-1 does not fire from a single breaching sample: its window is 5 min", () => {
    const snapshots = series([
      (r) => r.observe("observation_delivery_latency_ms", { source_id: "s", event_type: "fx_rate" }, 4000),
    ]);
    assert.ok(!ids(snapshots).includes("L-1"), "one sample never covers a 5-minute window");
  });

  it("L-2 fires on an event past the 5000 ms hard ceiling", () => {
    const fired = ids(
      steady((r) => r.observe("observation_delivery_latency_ms", { source_id: "s", event_type: "fx_rate" }, 9000)),
    );
    assert.ok(fired.includes("L-2"));
  });
});

describe("source alerts S-1, S-2 and S-3", () => {
  const status = (value: string) => (r: Registry) => {
    for (const name of ["starting", "ok", "outage", "down"]) {
      r.set("observation_source_status", { source_id: "s", status: name }, name === value ? 1 : 0);
    }
  };

  it("S-1 fires on a source in outage for at least 60 s", () => {
    assert.ok(ids(steady(status("outage"))).includes("S-1"));
  });

  it("S-1 does not fire on `starting`, which is not an outage", () => {
    assert.ok(!ids(steady(status("starting"))).includes("S-1"));
  });

  it("S-2 fires on the INTERNAL `down` status, which never reaches the wire", () => {
    const fired = ids(steady(status("down")));
    assert.ok(fired.includes("S-2"));
    const paged = RULES.find((r) => r.id === "S-2");
    assert.equal(paged?.severity, "error_paged", "a permanent fault is paged: it never self-heals");
  });

  it("S-2 does not fire on an ordinary outage, which it must stay distinguishable from", () => {
    assert.ok(!ids(steady(status("outage"))).includes("S-2"));
  });

  it("S-3 fires on rate_limited faults rising for the whole window", () => {
    assert.ok(ids(steady((r) => r.inc("observation_adapter_faults_total", { source_id: "s", class: "rate_limited" }))).includes("S-3"));
  });

  it("S-3 does not fire on a flat fault counter, or on another fault class", () => {
    const once = series([
      (r: Registry) => r.inc("observation_adapter_faults_total", { source_id: "s", class: "rate_limited" }),
      ...new Array(30).fill(() => {}),
    ]);
    assert.ok(!ids(once).includes("S-3"), "a single fault is not a retry storm");
    assert.ok(!ids(steady((r) => r.inc("observation_adapter_faults_total", { source_id: "s", class: "timeout" }))).includes("S-3"));
  });
});

describe("data-quality alerts Q-1 and Q-2", () => {
  it("Q-1 fires above 5% quarantined and not below it", () => {
    const high = steady((r) => {
      r.inc("observation_events_total", { source_id: "s", outcome: "validated" }, 90);
      r.inc("observation_events_total", { source_id: "s", outcome: "quarantined" }, 10);
    });
    assert.ok(ids(high).includes("Q-1"));
    const low = steady((r) => {
      r.inc("observation_events_total", { source_id: "s", outcome: "validated" }, 100);
      r.inc("observation_events_total", { source_id: "s", outcome: "quarantined" }, 1);
    });
    assert.ok(!ids(low).includes("Q-1"));
  });

  it("Q-2 fires on two conflicts for the same subject inside 5 min", () => {
    const fired = ids(steady((r) => r.inc("observation_events_total", { source_id: "s", outcome: "conflict" }, 2)));
    assert.ok(fired.includes("Q-2"), "the C-1 defect presented exactly this way");
  });

  it("Q-2 does not fire on one conflict", () => {
    // One conflict in the whole series: the step that adds it is a +1, which
    // is below Q-2's "twice in 5 min", and every later step adds nothing.
    const snapshots = series([
      ...new Array(30).fill(() => {}),
      (r: Registry) => r.inc("observation_events_total", { source_id: "s", outcome: "conflict" }, 1),
      () => {},
    ]);
    assert.ok(!ids(snapshots).includes("Q-2"));
  });
});

describe("freshness, capacity and backpressure alerts F-1, C-1 and C-2", () => {
  it("F-1 fires below 95% fresh and not at full freshness", () => {
    const stale = series(
      new Array(26).fill((r: Registry) => {
        r.set("observation_freshness_state", { source_id: "s", freshness: "fresh" }, 3);
        r.set("observation_freshness_state", { source_id: "s", freshness: "stale" }, 1);
      }),
      60 * MINUTE,
    );
    assert.ok(ids(stale).includes("F-1"));
    const fresh = series(
      new Array(26).fill((r: Registry) => r.set("observation_freshness_state", { source_id: "s", freshness: "fresh" }, 4)),
      60 * MINUTE,
    );
    assert.ok(!ids(fresh).includes("F-1"));
  });

  it("C-1 fires at 90% of the 20-stream limit, and on a rising STREAM_LIMIT counter", () => {
    assert.ok(ids(steady((r) => r.set("stream_connections", {}, 18))).includes("C-1"));
    assert.ok(ids(steady((r) => r.inc("stream_rejections_total", { code: "STREAM_LIMIT" }))).includes("C-1"));
    assert.ok(!ids(steady((r) => r.set("stream_connections", {}, 4))).includes("C-1"));
  });

  it("C-1 does not fire on a SHUTTING_DOWN rejection, which is not a capacity signal", () => {
    assert.ok(!ids(steady((r) => r.inc("stream_rejections_total", { code: "SHUTTING_DOWN" }))).includes("C-1"));
  });

  it("C-2 fires only while streams are actually being destroyed for no drain", () => {
    assert.ok(ids(steady((r) => r.inc("stream_destroyed_no_drain_total"))).includes("C-2"));
    const stopped = series([
      (r) => r.inc("stream_destroyed_no_drain_total"),
      () => {},
    ]);
    assert.ok(!ids(stopped).includes("C-2"));
  });

  it("coalescing alone fires nothing: it is expected, not a defect (G-2 §6.0)", () => {
    const fired = ids(steady((r) => r.inc("stream_coalesced_updates_total", { source_id: "s" }, 50)));
    assert.deepEqual(fired, [], "a superseded update not transmitted is not a loss");
  });
});

describe("the defect alerts G-1, G-2 and B-1 fire on a single occurrence", () => {
  it("G-1 fires on one unaccounted event", () => {
    assert.ok(ids(series([(r) => r.inc("observation_unaccounted_total", { source_id: "s" })])).includes("G-1"));
  });

  it("G-2 fires on one newest value dropped", () => {
    assert.ok(ids(series([(r) => r.inc("stream_newest_dropped_total", { source_id: "s" })])).includes("G-2"));
  });

  it("B-1 fires on one boundary violation, and is paged", () => {
    const fired = evaluate(series([(r) => r.inc("observation_adapter_faults_total", { source_id: "s", class: "boundary" })]));
    assert.ok(fired.some((f) => f.id === "B-1" && f.severity === "error_paged"));
  });
});

describe("Q-4: no rule has any delivery path (X-10)", () => {
  it("every rule is a pure predicate over samples", () => {
    for (const rule of RULES) {
      const text = rule.holds.toString();
      assert.ok(!/fetch|http|request|webhook|smtp|mail|exec|spawn/i.test(text), `${rule.id} looks like it delivers`);
    }
  });
});
