// AD-8 §7.3's alert rules, as definitions plus their tests (Phase 3.7-S, S1).
//
// Owner decision Q-4: alerts stay RULE DEFINITIONS AND TESTS. Nothing here
// delivers anywhere — no pager, e-mail, webhook or external service — because
// an outbound channel is egress (exclusion X-10) and there is no second
// responder under D-26. N-9 is satisfiable without delivery: a rule is a pure
// function of metric samples, so "fires on its condition and does NOT fire on
// the excluded states" is a unit test.
//
// Each rule carries its condition, its window and what the responder does, as
// §7.3 requires. A rule is evaluated over a SERIES of exposition snapshots: a
// "for 5 min" condition fires only when it holds in every sample covering the
// window, which is also the debounce §7.3 asks for ("a flapping source must
// not drown the signal").
//
// No rule is wired to a routing action (AD-6 §1, §4): an alert is a verdict
// about samples, and this module has no engine, policy, scenario or request in
// scope at all.

export type Severity = "warning" | "error" | "error_paged";

export interface Sample {
  readonly name: string;
  readonly labels: Readonly<Record<string, string>>;
  readonly value: number;
}

/** One parsed exposition, with the moment it was taken. */
export interface Snapshot {
  readonly atMs: number;
  readonly samples: readonly Sample[];
}

export interface AlertRule {
  readonly id: string;
  readonly title: string;
  readonly severity: Severity;
  /** The window the condition must hold over, in ms; 0 means "any single sample". */
  readonly windowMs: number;
  readonly responder: string;
  /** True when the condition holds in this one snapshot, given the previous one. */
  holds(now: Snapshot, previous: Snapshot | undefined): boolean;
}

const MINUTE = 60_000;

/** Parses Prometheus text exposition back into samples. Comments are skipped. */
export function parseExposition(text: string): readonly Sample[] {
  const samples: Sample[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const match = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{[^}]*\})?\s+(-?[0-9.eE+]+|[+-]?Inf|NaN)$/.exec(line);
    if (match === null) continue;
    const labels: Record<string, string> = {};
    const block = match[2];
    if (block !== undefined) {
      for (const pair of block.slice(1, -1).split(",")) {
        if (pair === "") continue;
        const eq = pair.indexOf("=");
        if (eq < 0) continue;
        labels[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim().replace(/^"|"$/g, "");
      }
    }
    samples.push({ name: match[1] as string, labels, value: Number(match[3]) });
  }
  return samples;
}

export function sum(snapshot: Snapshot, name: string, match: Readonly<Record<string, string>> = {}): number {
  let total = 0;
  for (const s of snapshot.samples) {
    if (s.name !== name) continue;
    if (Object.entries(match).some(([k, v]) => s.labels[k] !== v)) continue;
    total += s.value;
  }
  return total;
}

/**
 * A quantile of a histogram, from its cumulative buckets, interpolated inside
 * the bucket as Prometheus does. Returns undefined with no observations, so
 * "no data" is never read as a zero latency.
 */
export function quantile(
  snapshot: Snapshot,
  name: string,
  q: number,
  match: Readonly<Record<string, string>> = {},
): number | undefined {
  const buckets: { le: number; count: number }[] = [];
  for (const s of snapshot.samples) {
    if (s.name !== `${name}_bucket`) continue;
    if (Object.entries(match).some(([k, v]) => s.labels[k] !== v)) continue;
    const le = s.labels.le === "+Inf" ? Number.POSITIVE_INFINITY : Number(s.labels.le);
    const found = buckets.find((b) => b.le === le);
    if (found === undefined) buckets.push({ le, count: s.value });
    else found.count += s.value;
  }
  if (buckets.length === 0) return undefined;
  buckets.sort((a, b) => a.le - b.le);
  const total = buckets[buckets.length - 1]?.count ?? 0;
  if (total === 0) return undefined;
  const target = q * total;
  let lower = 0;
  let lowerCount = 0;
  for (const bucket of buckets) {
    if (bucket.count >= target) {
      if (!Number.isFinite(bucket.le)) return lower; // past the last finite bound
      if (bucket.count === lowerCount) return bucket.le;
      const span = bucket.le - lower;
      return lower + (span * (target - lowerCount)) / (bucket.count - lowerCount);
    }
    lower = bucket.le;
    lowerCount = bucket.count;
  }
  return buckets[buckets.length - 1]?.le;
}

/** True when the counter is strictly greater than it was in the previous snapshot. */
function rising(now: Snapshot, previous: Snapshot | undefined, name: string, match: Readonly<Record<string, string>> = {}): boolean {
  if (previous === undefined) return false;
  return sum(now, name, match) > sum(previous, name, match);
}

/** AD-8 §7.3, row for row. Order is the document's. */
export const RULES: readonly AlertRule[] = Object.freeze([
  {
    id: "L-1",
    title: "Delivery latency breach",
    severity: "warning",
    windowMs: 5 * MINUTE,
    responder: "Read the §3.2 segment histograms and attribute the breach to a segment.",
    holds: (now) => (quantile(now, "observation_delivery_latency_ms", 0.95) ?? 0) > 1000,
  },
  {
    id: "L-2",
    title: "Severe latency breach",
    severity: "error",
    windowMs: 5 * MINUTE,
    responder: "Treat as a capacity or stall problem; the event is still delivered, never dropped.",
    holds: (now) =>
      (quantile(now, "observation_delivery_latency_ms", 0.99) ?? 0) > 5000 ||
      sum(now, "observation_delivery_latency_ms_bucket", { le: "+Inf" }) >
        sum(now, "observation_delivery_latency_ms_bucket", { le: "5000" }),
  },
  {
    id: "S-1",
    title: "Source outage",
    severity: "warning",
    // 3 × expected_interval_ms (2 s) is 6 s, and §7.3 also requires at least 60 s.
    windowMs: 60_000,
    responder: "Check the fake provider or the generator; the panel already shows the outage.",
    holds: (now) => sum(now, "observation_source_status", { status: "outage" }) > 0,
  },
  {
    id: "S-2",
    title: "Source down (permanent fault)",
    severity: "error_paged",
    windowMs: 0,
    responder:
      "A permanent fault: authentication, authorization or a contract violation. It never self-heals, and it is " +
      "indistinguishable from `outage` on the wire, so this alert is the only place the difference is actionable.",
    holds: (now) => sum(now, "observation_source_status", { status: "down" }) > 0,
  },
  {
    id: "S-3",
    title: "Retry storm",
    severity: "error",
    windowMs: 10 * MINUTE,
    responder: "Back the adapter off; a rate-limited source must not be hammered.",
    holds: (now, previous) => rising(now, previous, "observation_adapter_faults_total", { class: "rate_limited" }),
  },
  {
    id: "Q-1",
    title: "Quarantine rate above 5%",
    severity: "warning",
    windowMs: 15 * MINUTE,
    responder: "Read the quarantine reasons; a schema or plausibility change at the source is the usual cause.",
    holds: (now) => {
      const quarantined = sum(now, "observation_events_total", { outcome: "quarantined" });
      const total = sum(now, "observation_events_total");
      return total > 0 && quarantined / total > 0.05;
    },
  },
  {
    id: "Q-2",
    title: "Conflict loop",
    severity: "error",
    windowMs: 5 * MINUTE,
    responder: "The C-1 defect presented exactly this way and failed silently in a counter. Inspect the subject.",
    holds: (now, previous) => {
      if (previous === undefined) return false;
      return sum(now, "observation_events_total", { outcome: "conflict" }) - sum(previous, "observation_events_total", { outcome: "conflict" }) >= 2;
    },
  },
  {
    id: "F-1",
    title: "Freshness attainment below 95%",
    severity: "warning",
    windowMs: 24 * 60 * MINUTE,
    responder: "Compare the source's expected interval with its measured one.",
    holds: (now) => {
      const fresh = sum(now, "observation_freshness_state", { freshness: "fresh" });
      const total = sum(now, "observation_freshness_state");
      return total > 0 && fresh / total < 0.95;
    },
  },
  {
    id: "C-1",
    title: "Stream capacity",
    severity: "warning",
    windowMs: 0,
    responder: "20 streams is the pilot's size; a user has 3. Expect a 429 with Retry-After, never an eviction.",
    holds: (now, previous) =>
      sum(now, "stream_connections") >= 0.9 * 20 ||
      rising(now, previous, "stream_rejections_total", { code: "STREAM_LIMIT" }),
  },
  {
    id: "C-2",
    title: "Backpressure",
    severity: "warning",
    windowMs: 0,
    responder: "A client that cannot drain within 10 s loses its stream and resyncs by snapshot.",
    holds: (now, previous) => rising(now, previous, "stream_destroyed_no_drain_total"),
  },
  {
    id: "G-1",
    title: "Unaccounted event",
    severity: "error",
    windowMs: 0,
    responder: "G-1 is a no-loss guarantee: a single unaccounted event is a defect, not a budget overrun.",
    holds: (now) => sum(now, "observation_unaccounted_total") > 0,
  },
  {
    id: "G-2",
    title: "Newest value dropped",
    severity: "error",
    windowMs: 0,
    responder: "Coalescing may only ever drop a superseded value.",
    holds: (now) => sum(now, "stream_newest_dropped_total") > 0,
  },
  {
    id: "B-1",
    title: "Boundary violation",
    severity: "error_paged",
    windowMs: 0,
    responder: "A safety property, not a performance one: stop and investigate before anything else.",
    holds: (now) => sum(now, "observation_adapter_faults_total", { class: "boundary" }) > 0,
  },
]);

export interface Firing {
  readonly id: string;
  readonly severity: Severity;
  readonly title: string;
}

/**
 * Which rules fire over `snapshots`, oldest first.
 *
 * A rule with a window fires only when its condition holds in EVERY snapshot
 * that falls inside the window and the samples actually cover it: a 5-minute
 * rule is never claimed from one sample. A rule with windowMs 0 fires on the
 * newest snapshot alone.
 */
export function evaluate(snapshots: readonly Snapshot[], rules: readonly AlertRule[] = RULES): readonly Firing[] {
  if (snapshots.length === 0) return [];
  const newest = snapshots[snapshots.length - 1] as Snapshot;
  const firing: Firing[] = [];
  for (const rule of rules) {
    let fires: boolean;
    if (rule.windowMs === 0) {
      fires = rule.holds(newest, snapshots[snapshots.length - 2]);
    } else {
      const from = newest.atMs - rule.windowMs;
      // The window must be covered by samples: a 5-minute condition is never
      // claimed from a shorter series. The predecessor of the first sample in
      // the window comes from OUTSIDE it, so a "rising" rule is evaluated at
      // the window's own start rather than skipped there.
      const first = snapshots.findIndex((s) => s.atMs >= from);
      fires =
        first >= 0 &&
        (snapshots[0] as Snapshot).atMs <= from &&
        snapshots.slice(first).every((s, i) => rule.holds(s, snapshots[first + i - 1]));
    }
    if (fires) firing.push({ id: rule.id, severity: rule.severity, title: rule.title });
  }
  return firing;
}
