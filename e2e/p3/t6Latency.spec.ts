import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { analystToken, signIn, watchBrowser } from "../tests/helpers";

/*
 * T6 render instrumentation (AD-8 §2.4 gap 1a, AD8-Q9; evidence E-3), Phase 3.5-S.
 *
 * It measures the ONE segment nothing measured before: T5 (the stream message
 * decoded in the browser) to T6 (the commit that showed it), on the browser's
 * monotonic clock, so no clock correction is involved. The budget is AD-8
 * §3.2's "Wire to render p95 <= 250 ms".
 *
 * With the probe's connection log and per-message age it now also reports:
 *
 *   §3.1 T1-to-T6, as a LOWER BOUND. Composed per message as the age the
 *        envelope carried plus (render - arrival). It omits the server-to-
 *        browser transit, which no browser clock can see, so it under-reports.
 *        e2e/p3_stream_probe.py measures the `emitted_at`-to-arrival half at
 *        the host, clock-skew-corrected; the two stay separate figures and are
 *        never added into one claim.
 *   §3.4 first snapshot after connect, to ARRIVAL, against p95 <= 500 ms.
 *   §3.4 reconnect-to-render is INSTRUMENTED but UNMEASURED: a soak opens one
 *        connection and the t6 stack has no way to force a recoverable
 *        backend-side disconnect, so no attempt after the first is recorded.
 *        The budget is asserted only if a sample exists.
 *
 * Run by e2e/p3_t6_latency.py, which builds the web image with
 * VITE_T6_PROBE=on. Tagged @t6, so no other run collects it.
 */

const SOAK_SECONDS = Number(process.env.E2E_SOAK_SECONDS ?? 300);
const T5_T6_BUDGET_MS = 250;        // AD-8 §3.2
const T1_T6_BUDGET_MS = 1000;       // AD-8 §3.1
const FIRST_SNAPSHOT_BUDGET_MS = 500;   // AD-8 §3.4, to arrival
const RECONNECT_BUDGET_MS = 5000;       // AD-8 §3.4, to render

type Sample = { seq: number; arrivalMs: number; renderMs: number | null; ageMs: number | null };
type Connect = { attempt: number; startMs: number; snapshotMs: number | null; renderMs: number | null };

type Probe = { __t6?: Sample[]; __t6c?: Connect[] };

/** p50/p95/p99/max of an unsorted series, or nulls when it is empty. */
function stats(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  if (s.length === 0) return { samples: 0, p50_ms: null, p95_ms: null, p99_ms: null, max_ms: null };
  return {
    samples: s.length,
    p50_ms: percentile(s, 50),
    p95_ms: percentile(s, 95),
    p99_ms: percentile(s, 99),
    max_ms: s.at(-1)!,
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index]!;
}

test("@t6 T5-to-T6 render latency stays inside the AD-8 §3.2 budget", async ({ browser }) => {
  test.setTimeout((SOAK_SECONDS + 120) * 1000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const watch = await watchBrowser(page, [analystToken()]);
  try {
    // Without this the page stays on about:blank, so the sign-in field never
    // exists and signIn()'s fill() waits for it with Playwright's default
    // action timeout — which is unbounded — until the whole test times out and
    // no report is written. watchBrowser is awaited above it because its CSP
    // listener must be installed before the first navigation.
    await page.goto("/");
    await signIn(page, analystToken());
    await expect(page.getByTestId("observation-panel")).toBeVisible();
    // The probe must be in this build, or the measurement would silently be empty.
    await expect
      .poll(async () => ((await page.evaluate(() => (window as never as Probe).__t6)) ?? []).length, {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);

    await page.waitForTimeout(SOAK_SECONDS * 1000);
    const samples = (await page.evaluate(() => (window as never as Probe).__t6 ?? [])) as Sample[];
    const connects = (await page.evaluate(() => (window as never as Probe).__t6c ?? [])) as Connect[];
    const rendered = samples.filter((s) => s.renderMs !== null);
    const deltas = rendered.map((s) => s.renderMs! - s.arrivalMs).sort((a, b) => a - b);

    // §3.1, lower bound: the age the envelope already carried, plus this
    // browser's own wire-to-render. Only `update` messages carry an age.
    const t1t6 = rendered.filter((s) => s.ageMs !== null).map((s) => s.ageMs! + (s.renderMs! - s.arrivalMs));
    // §3.4: the first attempt is the page load; every later one is a reconnect.
    const firstSnapshot = connects.filter((c) => c.snapshotMs !== null).map((c) => c.snapshotMs! - c.startMs);
    const reconnect = connects.filter((c) => c.attempt > 1 && c.renderMs !== null).map((c) => c.renderMs! - c.startMs);

    const report = {
      measured: "T5 (stream message decoded) to T6 (commit that showed it), browser monotonic clock",
      soak_seconds: SOAK_SECONDS,
      messages: samples.length,
      rendered: rendered.length,
      p50_ms: percentile(deltas, 50),
      p95_ms: percentile(deltas, 95),
      p99_ms: percentile(deltas, 99),
      max_ms: deltas.at(-1) ?? NaN,
      budget_p95_ms: T5_T6_BUDGET_MS,
      t1_to_t6_lower_bound: {
        note: "age at receipt + (render - arrival). Omits server-to-browser transit, so it UNDER-reports.",
        budget_p95_ms: T1_T6_BUDGET_MS,
        ...stats(t1t6),
      },
      first_snapshot_to_arrival: {
        note: "AD-8 §3.4, connect attempt start to the first snapshot frame decoded.",
        budget_p95_ms: FIRST_SNAPSHOT_BUDGET_MS,
        ...stats(firstSnapshot),
      },
      reconnect_to_render: {
        note: "AD-8 §3.4. Instrumented here; a soak forces no recoverable backend-side disconnect, so 0 samples is expected and is NOT a measurement.",
        budget_p95_ms: RECONNECT_BUDGET_MS,
        connection_attempts: connects.length,
        ...stats(reconnect),
      },
    };
    console.log(`T6 latency: ${JSON.stringify(report)}`);
    const out = process.env.E2E_OUTPUT_DIR;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(path.join(out, "t6-latency.json"), JSON.stringify(report, null, 2), "utf8");
    }

    // A soak that saw too few messages is not evidence (AD-8 §3.1 asks for at
    // least 500 delivered events over at least 300 s).
    expect(rendered.length).toBeGreaterThan(50);
    expect(report.p95_ms).toBeLessThanOrEqual(T5_T6_BUDGET_MS);
    // The composed §3.1 figure, and the one connect the soak always makes.
    expect(report.t1_to_t6_lower_bound.samples).toBeGreaterThan(50);
    expect(report.t1_to_t6_lower_bound.p95_ms!).toBeLessThanOrEqual(T1_T6_BUDGET_MS);
    expect(report.first_snapshot_to_arrival.samples).toBeGreaterThan(0);
    expect(report.first_snapshot_to_arrival.p95_ms!).toBeLessThanOrEqual(FIRST_SNAPSHOT_BUDGET_MS);
    // Asserted only when a reconnect actually happened: 0 samples is not a pass.
    if (report.reconnect_to_render.samples > 0) {
      expect(report.reconnect_to_render.p95_ms!).toBeLessThanOrEqual(RECONNECT_BUDGET_MS);
    }
  } finally {
    await watch.assertClean();
    await context.close();
  }
});
