/*
 * T6 render instrumentation (AD-8 §2.4 gap 1a, decision AD8-Q9: "a
 * harness-only hook in a test build or behind a test-only flag, so no timing
 * path exists in the production bundle").
 *
 * The flag is read through `import.meta.env`, which Vite replaces with a
 * literal at build time, so a default build minifies every call below to
 * nothing. With the flag on, the harness reads `window.__t6`:
 *
 *   arrivalMs  monotonic time the message was decoded in the stream reader (T5)
 *   renderMs   monotonic time of the first paint that showed it (T6)
 *   ageMs      the message's own age at receipt, as the envelope reported it
 *   t1Ms       `timestamps.retrieved_at` of the value's event: AD-8 §2.2's T1
 *   serverMs   the message's `server_time`: AD-8 §2.4's correlated marker
 *
 * and `window.__t6c`, one entry per connection attempt (AD-8 S3.4):
 *
 *   startMs      monotonic time the attempt began
 *   snapshotMs   monotonic time its first snapshot frame was decoded (to ARRIVAL)
 *   renderMs     monotonic time of the paint that showed that snapshot (to RENDER)
 *
 * `t1Ms` and `serverMs` are epoch milliseconds taken from the message the
 * server sent; `ageMs` is a duration it computed. No wall clock is read in the
 * browser here and no clock is compared here: the harness pairs these with a
 * monotonic-to-wall reading it takes itself, which is AD-8 §2.4's "correlated
 * marker" method (Express stamps `server_time`, the client records a monotonic
 * timestamp at render, the harness derives the figure). In the single-host
 * pilot (F-6) the browser and the containers share one host clock.
 *
 * That makes two different T1-to-T6 figures available, and they are reported
 * separately and never merged:
 *   - MEASURED:    renderWall - t1Ms, the full AD-8 §3.1 interval.
 *   - LOWER BOUND: ageMs + (renderMs - arrivalMs), which omits server-to-
 *                  browser transit. Kept for continuity with the first run.
 *
 * Only `stream_seq` and these durations are kept. No rate, pair, timestamp,
 * user, token or payload is recorded, and nothing is sent anywhere.
 */

export const T6_ENABLED = import.meta.env.VITE_T6_PROBE === "on";

export type T6Sample = {
  seq: number;
  arrivalMs: number;
  renderMs: number | null;
  ageMs: number | null;
  /** AD-8 T1 (`retrieved_at`) and the `server_time` marker, epoch ms, as sent. Null when absent. */
  t1Ms: number | null;
  serverMs: number | null;
};

/** One connection attempt (AD-8 S3.4: first snapshot, and reconnect-to-render). */
export type T6Connect = { attempt: number; startMs: number; snapshotMs: number | null; renderMs: number | null };

type T6Window = Window & { __t6?: T6Sample[]; __t6c?: T6Connect[] };

/** At most this many samples are kept, so a long soak cannot grow without bound. */
const MAX_SAMPLES = 5000;

function samples(): T6Sample[] | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as T6Window;
  if (!w.__t6) w.__t6 = [];
  return w.__t6;
}

function connects(): T6Connect[] | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as T6Window;
  if (!w.__t6c) w.__t6c = [];
  return w.__t6c;
}

/** T5: one arriving stream message, as the reader decoded it. */
export function recordT6Sample(seq: number, arrivalMs: number, ageMs: number | null = null, raw?: string): void {
  if (!T6_ENABLED) return;
  const all = samples();
  if (!all || all.length >= MAX_SAMPLES) return;
  const marks = raw === undefined ? { t1Ms: null, serverMs: null } : marksOf(raw);
  all.push({ seq, arrivalMs, renderMs: null, ageMs, ...marks });
}

/**
 * Pulls AD-8's T1 and its `server_time` marker out of the raw message text.
 * Exported for its unit test: the figures the harness reports are only as good
 * as this parse, and the flag is off in the test suite, so there is no other
 * way to check it.
 * Parsed here, and only with the flag on, so the decoded value's type carries
 * no timing field and the product path is untouched (AD8-Q9). Any shape this
 * does not recognise yields nulls: a measurement may be missing, never wrong.
 */
export function marksOf(raw: string): { t1Ms: number | null; serverMs: number | null } {
  try {
    const m = JSON.parse(raw) as {
      server_time?: unknown;
      value?: { event?: { timestamps?: { retrieved_at?: unknown } } };
    };
    return { t1Ms: epoch(m.value?.event?.timestamps?.retrieved_at), serverMs: epoch(m.server_time) };
  } catch {
    return { t1Ms: null, serverMs: null };
  }
}

function epoch(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * The start of one connection attempt. `attempt` 1 is the first since the page
 * loaded; every later entry is a reconnect, so a reconnect figure never
 * includes the initial load.
 */
export function recordT6Connect(startMs: number): void {
  if (!T6_ENABLED) return;
  const all = connects();
  if (!all || all.length >= MAX_SAMPLES) return;
  all.push({ attempt: all.length + 1, startMs, snapshotMs: null, renderMs: null });
}

/** The attempt's first snapshot frame, as decoded (AD-8 S3.4 measures this one to ARRIVAL). */
export function recordT6Snapshot(snapshotMs: number): void {
  if (!T6_ENABLED) return;
  const all = connects();
  const last = all?.[all.length - 1];
  if (last && last.snapshotMs === null) last.snapshotMs = snapshotMs;
}

/** T6: the paint that showed everything received so far. */
export function recordT6Render(renderMs: number): void {
  if (!T6_ENABLED) return;
  const all = samples();
  if (!all) return;
  for (let i = all.length - 1; i >= 0; i--) {
    const sample = all[i];
    if (sample === undefined || sample.renderMs !== null) break;
    sample.renderMs = renderMs;
  }
  // The same paint closes the pending connection attempt, if its snapshot has
  // arrived and nothing has shown it yet.
  const conns = connects();
  const last = conns?.[conns.length - 1];
  if (last && last.snapshotMs !== null && last.renderMs === null) last.renderMs = renderMs;
}
