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
 *
 * and `window.__t6c`, one entry per connection attempt (AD-8 S3.4):
 *
 *   startMs      monotonic time the attempt began
 *   snapshotMs   monotonic time its first snapshot frame was decoded (to ARRIVAL)
 *   renderMs     monotonic time of the paint that showed that snapshot (to RENDER)
 *
 * `ageMs` is the only non-monotonic number, and it is a duration the server
 * already computed and sent: no wall clock is read here and no clock is
 * compared. T1-to-T6 is composed as ageMs + (renderMs - arrivalMs), which
 * omits network transit and is therefore a LOWER BOUND.
 *
 * Only `stream_seq` and these durations are kept. No rate, pair, timestamp,
 * user, token or payload is recorded, and nothing is sent anywhere.
 */

export const T6_ENABLED = import.meta.env.VITE_T6_PROBE === "on";

export type T6Sample = { seq: number; arrivalMs: number; renderMs: number | null; ageMs: number | null };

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
export function recordT6Sample(seq: number, arrivalMs: number, ageMs: number | null = null): void {
  if (!T6_ENABLED) return;
  const all = samples();
  if (!all || all.length >= MAX_SAMPLES) return;
  all.push({ seq, arrivalMs, renderMs: null, ageMs });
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
