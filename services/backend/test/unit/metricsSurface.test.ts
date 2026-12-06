import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FORBIDDEN_LABEL_NAMES, SPECS, createObservabilityRegistry } from "../../src/metrics/catalogue.js";
import { createCollector, createInstruments } from "../../src/metrics/instruments.js";
import { MAX_SERIES_PER_METRIC, MetricError, createRegistry } from "../../src/metrics/registry.js";
import { EXPOSITION_CONTENT_TYPE, SurfaceError, bearerAccepted, createSurface, handle } from "../../src/metrics/surface.js";
import { parseExposition, quantile } from "../../src/metrics/alerts.js";
import { createObservationStore } from "../../src/observations/store.js";
import { SOURCE_ID } from "../../src/observations/constants.js";
import { silentLogger } from "../helpers/server.js";
import { eventAt } from "../helpers/observations.js";

// Phase 3.7-S, slice S1: acceptance criterion A-1 / AD-8 N-8 — "§7.1's metrics
// all exist with bounded cardinality, and §7.2's prohibitions hold under a
// surface scan". These are the surface tests; the alert rules are in
// metricsAlerts.test.ts.

const T0 = Date.parse("2026-12-04T10:00:00.000Z");

describe("AD-8 §7.1: the metric catalogue exists on the surface (N-8)", () => {
  // Every metric AD-8 §7.1 names, including the ones nothing in 3.7-S
  // increments. A declared metric with no samples still renders HELP and TYPE,
  // which is what the surface check reads; the evidence note says which are
  // wired and which are declared only, so no reader takes an absent series for
  // a measured zero.
  const EXPECTED = [
    "observation_delivery_latency_ms",
    "observation_segment_latency_ms",
    "observation_source_delay_ms",
    "observation_events_total",
    "observation_quarantine_total",
    "observation_source_status",
    "observation_adapter_faults_total",
    "observation_breaker_state",
    "observation_value_age_ms",
    "observation_freshness_state",
    "stream_connections",
    "stream_connect_duration_ms",
    "stream_reconnects_total",
    "stream_rejections_total",
    "stream_backpressure_events_total",
    "stream_coalesced_updates_total",
    "stream_newest_dropped_total",
    "observation_unaccounted_total",
    "observation_buffer_exhausted_total",
    "observation_buffer_expired_total",
    "observation_buffer_entries",
    "observation_buffer_bytes",
    "observation_buffer_oldest_age_ms",
    "observation_restart_gap_marker",
    "stream_destroyed_no_drain_total",
  ];

  it("declares every §7.1 metric, and nothing else", () => {
    assert.deepEqual([...SPECS.map((s) => s.name)].sort(), [...EXPECTED].sort());
  });

  it("renders a HELP and TYPE line for every metric, samples or not", () => {
    const text = createObservabilityRegistry().render();
    for (const name of EXPECTED) {
      assert.ok(text.includes(`# HELP ${name} `), `${name} has no HELP line`);
      assert.match(text, new RegExp(`^# TYPE ${name} (counter|gauge|histogram)$`, "m"));
    }
  });

  it("serves the exposition on GET /metrics and nothing else", () => {
    const registry = createObservabilityRegistry();
    let collected = 0;
    const answer = handle({ registry, collect: () => (collected += 1) }, "GET", "/metrics");
    assert.equal(answer.status, 200);
    assert.equal(answer.contentType, EXPOSITION_CONTENT_TYPE);
    assert.equal(collected, 1, "the gauges are refreshed before the exposition is rendered");
    assert.equal(handle({ registry }, "GET", "/").status, 404);
    assert.equal(handle({ registry }, "POST", "/metrics").status, 405);
  });

  it("reports the observation path's readiness separately from the API's", () => {
    const registry = createObservabilityRegistry();
    const down = handle({ registry, ready: () => ({ ready: false, detail: { status: "outage" } }) }, "GET", "/ready");
    assert.equal(down.status, 503);
    assert.match(down.body, /"status":"outage"/);
    const up = handle({ registry, ready: () => ({ ready: true, detail: {} }) }, "GET", "/ready");
    assert.equal(up.status, 200);
  });

  it("refuses to listen on anything but loopback (Q-7; Gate 4 stays CLOSED)", () => {
    const registry = createObservabilityRegistry();
    assert.throws(() => createSurface({ registry, logger: silentLogger, host: "0.0.0.0" }), SurfaceError);
    assert.throws(() => createSurface({ registry, logger: silentLogger, host: "10.0.0.5" }), SurfaceError);
    // Loopback is accepted and nothing is listening yet.
    assert.ok(createSurface({ registry, logger: silentLogger, host: "127.0.0.1", port: 0 }));
  });
});

describe("AD-8 §7.2: what is never recorded", () => {
  it("declares no forbidden label name anywhere in the catalogue", () => {
    for (const spec of SPECS) {
      for (const label of spec.labels) {
        assert.ok(
          !FORBIDDEN_LABEL_NAMES.includes(label),
          `${spec.name} declares the forbidden label ${label} (§7.2)`,
        );
      }
    }
  });

  it("scans a populated exposition for a forbidden field, a token or a rate", () => {
    const { registry, instruments } = createInstruments(SOURCE_ID);
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments });
    // A real accepted event, so the scan runs over labels the pipeline actually
    // produces rather than over an empty surface.
    assert.equal(store.ingest(eventAt(T0, { rate: "1.234500" }), T0 + 10).kind, "update");
    const collect = createCollector(registry, {
      sourceId: SOURCE_ID,
      status: () => "ok",
      connections: () => 2,
      values: () => [{ subject: "USD/INR", ageMs: 10, freshness: "fresh" }],
    });
    collect();
    const text = registry.render();
    for (const forbidden of FORBIDDEN_LABEL_NAMES) {
      assert.ok(!text.includes(`${forbidden}="`), `the exposition carries a ${forbidden} label`);
    }
    // No payload value, no credential, no URL, no announcement text.
    assert.ok(!text.includes("1.234500"), "a rate reached the exposition");
    assert.ok(!/Bearer|eyJ|Authorization/i.test(text));
    assert.ok(!/https?:\/\//.test(text));
    // What it DOES carry: the bounded labels of §7.1.
    assert.match(text, /observation_events_total\{source_id="synthetic\.fx",outcome="validated"\} 1/);
    assert.match(text, /observation_value_age_ms\{source_id="synthetic\.fx",subject="USD\/INR"\} 10/);
    assert.match(text, /stream_connections 2/);
  });
});

describe("bounded cardinality (§7.1)", () => {
  it("refuses an undeclared label rather than inventing a series", () => {
    const registry = createObservabilityRegistry();
    assert.throws(() => registry.inc("observation_events_total", { outcome: "validated", user_id: "u1" }), MetricError);
  });

  it("refuses a series past the per-metric bound and counts the overflow", () => {
    const registry = createRegistry([
      { name: "t_total", type: "counter", help: "test", labels: ["k"] },
    ]);
    for (let i = 0; i < MAX_SERIES_PER_METRIC + 5; i += 1) registry.inc("t_total", { k: `k${i}` });
    const lines = registry.render().split("\n").filter((l) => l.startsWith("t_total"));
    assert.equal(lines.length, MAX_SERIES_PER_METRIC);
    assert.equal(registry.overflows().t_total, 5);
  });

  it("clears gauges between scrapes, so a subject that went away leaves no series", () => {
    const registry = createObservabilityRegistry();
    let subjects = [{ subject: "USD/INR", ageMs: 5, freshness: "fresh" }];
    const collect = createCollector(registry, {
      sourceId: SOURCE_ID,
      status: () => "ok",
      connections: () => 0,
      values: () => subjects,
    });
    collect();
    assert.match(registry.render(), /subject="USD\/INR"/);
    subjects = [];
    collect();
    assert.ok(!registry.render().includes('subject="USD/INR"'));
  });

  it("writes no age gauge for an unavailable value (AD-4 §8.1)", () => {
    const registry = createObservabilityRegistry();
    createCollector(registry, {
      sourceId: SOURCE_ID,
      status: () => "outage",
      connections: () => 0,
      values: () => [{ subject: "EUR/USD", ageMs: null, freshness: "unavailable" }],
    })();
    const text = registry.render();
    assert.ok(!text.includes("observation_value_age_ms{"), "an unavailable value was given an age");
    assert.match(text, /observation_freshness_state\{source_id="synthetic\.fx",freshness="unavailable"\} 1/);
    assert.match(text, /observation_source_status\{source_id="synthetic\.fx",status="outage"\} 1/);
    assert.match(text, /observation_source_status\{source_id="synthetic\.fx",status="ok"\} 0/);
  });
});

describe("histogram exposition and percentiles", () => {
  it("renders cumulative buckets, a sum and a count", () => {
    const registry = createObservabilityRegistry();
    for (const ms of [5, 40, 900, 9000]) registry.observe("observation_source_delay_ms", { source_id: "s" }, ms);
    const samples = parseExposition(registry.render());
    const inf = samples.find((s) => s.name === "observation_source_delay_ms_bucket" && s.labels.le === "+Inf");
    assert.equal(inf?.value, 4);
    assert.equal(samples.find((s) => s.name === "observation_source_delay_ms_count")?.value, 4);
    assert.equal(samples.find((s) => s.name === "observation_source_delay_ms_sum")?.value, 9945);
    const le50 = samples.find((s) => s.name === "observation_source_delay_ms_bucket" && s.labels.le === "50");
    assert.equal(le50?.value, 2, "buckets are cumulative");
  });

  it("returns undefined for a percentile with no observations", () => {
    const registry = createObservabilityRegistry();
    const snapshot = { atMs: T0, samples: parseExposition(registry.render()) };
    assert.equal(quantile(snapshot, "observation_delivery_latency_ms", 0.95), undefined);
  });
});

describe("the instrument port cannot cost an event (AD-6 T-1)", () => {
  it("records the §3.2 segments and §3.3 source delay of an accepted event", () => {
    const { registry, instruments } = createInstruments(SOURCE_ID);
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments });
    assert.equal(store.ingest(eventAt(T0), T0 + 120).kind, "update");
    const text = registry.render();
    assert.match(text, /observation_segment_latency_ms_count\{segment="T1-T2",source_id="synthetic\.fx"\} 1/);
    assert.match(text, /observation_segment_latency_ms_count\{segment="T3-T4",source_id="synthetic\.fx"\} 1/);
    assert.match(text, /observation_source_delay_ms_count\{source_id="synthetic\.fx"\} 1/);
  });

  it("swallows an instrument failure instead of losing the event", () => {
    const broken = createRegistry([]);
    const { instruments } = createInstruments(SOURCE_ID, broken);
    const store = createObservationStore({ logger: silentLogger, now: () => T0, instruments });
    // Every instrument call hits "unknown metric"; the event is still accepted.
    assert.equal(store.ingest(eventAt(T0), T0 + 10).kind, "update");
    assert.equal(store.counters().accepted, 1);
  });
});

// Phase 3.7-L S6: authentication on the metrics surface (P-4).
describe("3.7-L S6: the metrics surface can require a bearer token", () => {
  const registry = createObservabilityRegistry();
  const token = "tkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk";

  it("without a token configured, nothing changes: this is the D-24 default", () => {
    assert.equal(handle({ registry }, "GET", "/metrics").status, 200);
    assert.equal(handle({ registry, token: undefined }, "GET", "/metrics").status, 200);
    assert.equal(handle({ registry, token: "" }, "GET", "/metrics").status, 200);
  });

  it("with a token configured, /metrics without it is 401 and exposes no counter", () => {
    const answer = handle({ registry, token }, "GET", "/metrics");
    assert.equal(answer.status, 401);
    assert.doesNotMatch(answer.body, /observation_/);
  });

  it("a wrong token, a wrong scheme and a prefix of the right token are all refused", () => {
    for (const header of [
      "Bearer wrong",
      `Basic ${token}`,
      token,
      `Bearer ${token.slice(0, -1)}`,
      `Bearer ${token}x`,
      "Bearer ",
    ]) {
      assert.equal(handle({ registry, token }, "GET", "/metrics", header).status, 401, header);
    }
  });

  it("the right token is accepted, and the scheme is case-insensitive as RFC 7235 requires", () => {
    for (const header of [`Bearer ${token}`, `bearer ${token}`, `BEARER  ${token}  `]) {
      assert.equal(handle({ registry, token }, "GET", "/metrics", header).status, 200, header);
    }
  });

  it("/ready stays open, so a token can never stop a restart from being observed", () => {
    const answer = handle({ registry, token, ready: () => ({ ready: true, detail: {} }) }, "GET", "/ready");
    assert.equal(answer.status, 200);
  });

  it("the comparison does not throw on a length mismatch, which would itself leak the length", () => {
    assert.equal(bearerAccepted(token, "Bearer short"), false);
    assert.equal(bearerAccepted(token, `Bearer ${"x".repeat(500)}`), false);
    assert.equal(bearerAccepted(token, undefined), false);
    assert.equal(bearerAccepted(undefined, undefined), true);
  });
});
