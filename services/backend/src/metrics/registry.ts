// A tiny in-process metric registry with Prometheus text exposition
// (AD-8 §7.1). Phase 3.7-S, slice S1. No dependency, no scraper, no image:
// Q-7 chose in-process, loopback-only instruments over a Prometheus and
// Grafana overlay, because every AD-8 §9 criterion is a recorded percentile
// with its window and sample size, not a dashboard.
//
// Two properties this file exists to guarantee:
//   - **Bounded cardinality.** "An unbounded label is an outage of its own"
//     (§7.1). Each metric declares its label names, and only those; a series
//     past MAX_SERIES_PER_METRIC is refused and counted, never stored.
//   - **Nothing forbidden is recorded.** §7.2 forbids a payload value, a
//     credential, a token, a user identifier beyond an opaque reference, a
//     provider URL and announcement text. This module stores label VALUES
//     verbatim, so the guard is at the declaration: see catalogue.ts, which
//     holds the only label-name allowlist, and the surface scan in the tests.

export type MetricType = "counter" | "gauge" | "histogram";

export interface MetricSpec {
  readonly name: string;
  readonly type: MetricType;
  readonly help: string;
  /** The only label names this metric may carry, in exposition order. */
  readonly labels: readonly string[];
  /** Histogram upper bounds in ms; ignored for other types. */
  readonly buckets?: readonly number[];
}

/** Past this many distinct label sets a metric refuses new series (§7.1). */
export const MAX_SERIES_PER_METRIC = 1000;

/** AD-8 §3: the budgets these histograms are read against. */
export const LATENCY_BUCKETS_MS: readonly number[] = Object.freeze([
  5, 10, 25, 50, 100, 250, 500, 800, 1000, 2000, 5000, 10000,
]);

export type Labels = Readonly<Record<string, string>>;

interface Series {
  readonly labels: Labels;
  value: number;
  /** Histograms only: cumulative counts per bucket, then +Inf. */
  counts?: number[];
  sum?: number;
  count?: number;
}

export interface Registry {
  /** Adds one to a counter. */
  inc(name: string, labels?: Labels, by?: number): void;
  /** Sets a gauge. */
  set(name: string, labels: Labels | undefined, value: number): void;
  /** Records one histogram sample, in milliseconds. */
  observe(name: string, labels: Labels | undefined, value: number): void;
  /** Drops every series of one gauge, before it is refilled at scrape time. */
  resetGauge(name: string): void;
  /** Prometheus text exposition, version 0.0.4. */
  render(): string;
  /** Series refused by the per-metric bound, by metric name. */
  overflows(): Readonly<Record<string, number>>;
  readonly specs: readonly MetricSpec[];
}

function keyOf(spec: MetricSpec, labels: Labels): string {
  return spec.labels.map((name) => `${name}=${labels[name] ?? ""}`).join("\u0000");
}

function escape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, '\\"');
}

function renderLabels(spec: MetricSpec, labels: Labels, extra?: [string, string]): string {
  const parts = spec.labels
    .filter((name) => labels[name] !== undefined)
    .map((name) => `${name}="${escape(labels[name] as string)}"`);
  if (extra !== undefined) parts.push(`${extra[0]}="${escape(extra[1])}"`);
  return parts.length === 0 ? "" : `{${parts.join(",")}}`;
}

export class MetricError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MetricError";
  }
}

export function createRegistry(specs: readonly MetricSpec[]): Registry {
  const byName = new Map<string, MetricSpec>();
  for (const spec of specs) {
    if (byName.has(spec.name)) throw new MetricError(`duplicate metric ${spec.name}`);
    byName.set(spec.name, spec);
  }
  const series = new Map<string, Map<string, Series>>(specs.map((s) => [s.name, new Map()]));
  const overflow = new Map<string, number>();

  /** The spec, with its type checked: a wrong call is a programming error. */
  function specFor(name: string, type: MetricType): MetricSpec {
    const spec = byName.get(name);
    if (spec === undefined) throw new MetricError(`unknown metric ${name}`);
    if (spec.type !== type) throw new MetricError(`${name} is a ${spec.type}, not a ${type}`);
    return spec;
  }

  /** The series for these labels, or undefined when the bound refuses it. */
  function seriesFor(spec: MetricSpec, labels: Labels): Series | undefined {
    for (const name of Object.keys(labels)) {
      // An undeclared label is a cardinality risk and a §7.2 risk at once.
      if (!spec.labels.includes(name)) throw new MetricError(`${spec.name} has no label ${name}`);
    }
    const map = series.get(spec.name) as Map<string, Series>;
    const key = keyOf(spec, labels);
    const found = map.get(key);
    if (found !== undefined) return found;
    if (map.size >= MAX_SERIES_PER_METRIC) {
      overflow.set(spec.name, (overflow.get(spec.name) ?? 0) + 1);
      return undefined;
    }
    const fresh: Series = { labels: { ...labels }, value: 0 };
    if (spec.type === "histogram") {
      fresh.counts = new Array((spec.buckets ?? LATENCY_BUCKETS_MS).length + 1).fill(0);
      fresh.sum = 0;
      fresh.count = 0;
    }
    map.set(key, fresh);
    return fresh;
  }

  return {
    specs,
    inc(name, labels = {}, by = 1) {
      const entry = seriesFor(specFor(name, "counter"), labels);
      if (entry !== undefined) entry.value += by;
    },
    set(name, labels = {}, value) {
      const entry = seriesFor(specFor(name, "gauge"), labels);
      if (entry !== undefined) entry.value = value;
    },
    observe(name, labels = {}, value) {
      const spec = specFor(name, "histogram");
      const entry = seriesFor(spec, labels);
      if (entry === undefined) return;
      const bounds = spec.buckets ?? LATENCY_BUCKETS_MS;
      const counts = entry.counts as number[];
      let index = bounds.findIndex((bound) => value <= bound);
      if (index < 0) index = bounds.length; // the +Inf bucket
      counts[index] = (counts[index] as number) + 1;
      entry.sum = (entry.sum as number) + value;
      entry.count = (entry.count as number) + 1;
    },
    resetGauge(name) {
      (series.get(specFor(name, "gauge").name) as Map<string, Series>).clear();
    },
    overflows: () => Object.fromEntries(overflow),
    render() {
      const lines: string[] = [];
      for (const spec of specs) {
        lines.push(`# HELP ${spec.name} ${spec.help.replace(/\n/g, " ")}`);
        lines.push(`# TYPE ${spec.name} ${spec.type}`);
        const map = series.get(spec.name) as Map<string, Series>;
        for (const entry of map.values()) {
          if (spec.type !== "histogram") {
            lines.push(`${spec.name}${renderLabels(spec, entry.labels)} ${entry.value}`);
            continue;
          }
          const bounds = spec.buckets ?? LATENCY_BUCKETS_MS;
          const counts = entry.counts as number[];
          let cumulative = 0;
          for (const [i, bound] of bounds.entries()) {
            cumulative += counts[i] as number;
            lines.push(`${spec.name}_bucket${renderLabels(spec, entry.labels, ["le", String(bound)])} ${cumulative}`);
          }
          cumulative += counts[bounds.length] as number;
          lines.push(`${spec.name}_bucket${renderLabels(spec, entry.labels, ["le", "+Inf"])} ${cumulative}`);
          lines.push(`${spec.name}_sum${renderLabels(spec, entry.labels)} ${entry.sum}`);
          lines.push(`${spec.name}_count${renderLabels(spec, entry.labels)} ${entry.count}`);
        }
      }
      return `${lines.join("\n")}\n`;
    },
  };
}
