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
 *
 * Only `stream_seq` and two monotonic numbers are kept. No rate, pair,
 * timestamp, user, token or payload is recorded, and nothing is sent anywhere.
 */

export const T6_ENABLED = import.meta.env.VITE_T6_PROBE === "on";

export type T6Sample = { seq: number; arrivalMs: number; renderMs: number | null };

type T6Window = Window & { __t6?: T6Sample[] };

/** At most this many samples are kept, so a long soak cannot grow without bound. */
const MAX_SAMPLES = 5000;

function samples(): T6Sample[] | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as T6Window;
  if (!w.__t6) w.__t6 = [];
  return w.__t6;
}

/** T5: one arriving stream message, as the reader decoded it. */
export function recordT6Sample(seq: number, arrivalMs: number): void {
  if (!T6_ENABLED) return;
  const all = samples();
  if (!all || all.length >= MAX_SAMPLES) return;
  all.push({ seq, arrivalMs, renderMs: null });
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
}
