import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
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
// Phase 3.7-S: the synthetic load mode the stack was built with, recorded in the report so a
// T1-to-T6 figure is never read without the rate it was measured at. "off" is the D-24 2/s.
const LOAD_MODE = process.env.E2E_LOAD_MODE ?? "off";
// AD-8 §6.2 authorizes the 100/s burst for up to 10 s. N-1's "at least 500 delivered events over
// at least 300 s" is a SUSTAINED criterion: a 10 s window cannot deliver 500 frames through a path
// that polls every 500 ms, so asserting it on a burst would fail the assertion, not the system.
const BURST = LOAD_MODE === "peak_a";
const MIN_SAMPLES = BURST ? 50 : 500;
const T5_T6_BUDGET_MS = 250;        // AD-8 §3.2
const T1_T6_BUDGET_MS = 1000;       // AD-8 §3.1
const FIRST_SNAPSHOT_BUDGET_MS = 500;   // AD-8 §3.4, to arrival
const RECONNECT_BUDGET_MS = 5000;       // AD-8 §3.4, to render

type Sample = { seq: number; arrivalMs: number; renderMs: number | null; ageMs: number | null };
type Connect = { attempt: number; startMs: number; snapshotMs: number | null; renderMs: number | null };

type Probe = { __t6?: Sample[]; __t6c?: Connect[] };

// Reports go to E2E_REPORT_DIR, NOT E2E_OUTPUT_DIR: the latter is Playwright's own `outputDir`
// (e2e/playwright.config.ts), which Playwright CLEARS at the start of every run -- so a second
// phase deleted the first phase's report. E2E_OUTPUT_DIR stays the fallback for a direct run.
const REPORT_DIR = process.env.E2E_REPORT_DIR ?? process.env.E2E_OUTPUT_DIR;
const PYTHON = process.env.E2E_PYTHON ?? "python";
const BASE_URL = process.env.E2E_BASE_URL ?? "";
/** How many real backend restarts the reconnect measurement performs. */
const RECONNECTS = Number(process.env.E2E_RECONNECTS ?? 8);

/** Bounces the backend through the stack harness; returns at once, without waiting for health. */
function restartBackend(): void {
  const project = process.env.E2E_STACK_PROJECT;
  const root = process.env.E2E_STACK_ROOT;
  if (!project || !root) throw new Error("E2E_STACK_PROJECT and E2E_STACK_ROOT are required for the reconnect measurement.");
  execFileSync(
    PYTHON,
    [process.env.E2E_P3_STACK ?? "../infra/scripts/p3_stack.py", "restart", "--root", root, "--project", project, "--service", "backend"],
    { stdio: "pipe", timeout: 180_000 },
  );
}

/**
 * AD-8 §3.4's start point: "the moment the backend is reachable THROUGH THE EDGE PROXY".
 * Polled on the published port at 50 ms, far below the 5 000 ms budget. A sample counts only
 * once the outage has actually been observed, so a restart too quick to see is discarded
 * rather than reported as a fast reconnect.
 */
async function backendReachableAt(): Promise<{ readyWall: number; sawOutage: boolean }> {
  let sawOutage = false;
  for (let i = 0; i < 1200; i++) {
    let ok = false;
    try {
      const r = await fetch(`${BASE_URL}/api/v1/health`, { cache: "no-store" });
      ok = r.ok;
      await r.text();
    } catch {
      ok = false;
    }
    if (!ok) sawOutage = true;
    else if (sawOutage) return { readyWall: Date.now(), sawOutage: true };
    else if (i > 4) return { readyWall: Date.now(), sawOutage: false };
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("the backend did not come back through the edge proxy");
}

/** One monotonic/wall pair, so a monotonic render stamp can be placed on the host clock. */
async function clockPair(page: Page): Promise<{ m: number; w: number }> {
  return page.evaluate(() => ({ m: performance.now(), w: Date.now() }));
}

const read = (page: Page) =>
  page.evaluate(() => ({
    samples: (window as never as Probe).__t6 ?? [],
    connects: (window as never as Probe).__t6c ?? [],
  })) as Promise<{ samples: Sample[]; connects: Connect[] }>;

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
    const pair = await clockPair(page);
    const { samples, connects } = await read(page);
    const rendered = samples.filter((s) => s.renderMs !== null);
    /** A monotonic stamp placed on the host wall clock (AD-8 §2.4's correlated marker). */
    const wallOf = (mono: number) => pair.w + (mono - pair.m);
    const deltas = rendered.map((s) => s.renderMs! - s.arrivalMs).sort((a, b) => a - b);

    // §3.1 MEASURED: the whole interval, T1 (`retrieved_at`) to T6 (the paint).
    // One host, one clock (F-6), so this is a subtraction, not an estimate.
    const t1t6Measured = rendered.filter((s) => s.t1Ms !== null).map((s) => wallOf(s.renderMs!) - s.t1Ms!);
    // §3.1 LOWER BOUND, kept for continuity with the first run: the age the
    // envelope carried plus this browser's wire-to-render, which omits transit.
    const t1t6 = rendered.filter((s) => s.ageMs !== null).map((s) => s.ageMs! + (s.renderMs! - s.arrivalMs));
    // The clock agreement this rests on: arrival wall minus the message's own
    // `server_time`. It is one-way transit plus any skew, reported, never applied.
    const skew = rendered.filter((s) => s.serverMs !== null).map((s) => wallOf(s.arrivalMs) - s.serverMs!);
    // §3.4: the first attempt is the page load; every later one is a reconnect.
    const firstSnapshot = connects.filter((c) => c.snapshotMs !== null).map((c) => c.snapshotMs! - c.startMs);
    const reconnect = connects.filter((c) => c.attempt > 1 && c.renderMs !== null).map((c) => c.renderMs! - c.startMs);

    const report = {
      measured: "T5 (stream message decoded) to T6 (commit that showed it), browser monotonic clock",
      soak_seconds: SOAK_SECONDS,
      load_mode: LOAD_MODE,
      min_samples_asserted: MIN_SAMPLES,
      messages: samples.length,
      rendered: rendered.length,
      p50_ms: percentile(deltas, 50),
      p95_ms: percentile(deltas, 95),
      p99_ms: percentile(deltas, 99),
      max_ms: deltas.at(-1) ?? NaN,
      budget_p95_ms: T5_T6_BUDGET_MS,
      t1_to_t6_measured: {
        note: "AD-8 §3.1 in full: T1 (retrieved_at) to T6 (the paint), on one host clock (F-6). A subtraction, not an estimate.",
        budget_p95_ms: T1_T6_BUDGET_MS,
        ...stats(t1t6Measured),
      },
      clock_agreement_ms: {
        note: "arrival wall minus the message's own server_time: one-way transit plus any skew. Reported, never applied.",
        ...stats(skew),
      },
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
    const out = REPORT_DIR;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(path.join(out, "t6-latency.json"), JSON.stringify(report, null, 2), "utf8");
    }

    // A soak that saw too few messages is not evidence (AD-8 §3.1 asks for at
    // least 500 delivered events over at least 300 s).
    expect(rendered.length).toBeGreaterThan(BURST ? 20 : 50);
    expect(report.p95_ms).toBeLessThanOrEqual(T5_T6_BUDGET_MS);
    // AD-8 §3.1 asks for at least 500 delivered events over at least 300 s; on a burst the
    // window itself cannot deliver that many, which MIN_SAMPLES records rather than hides.
    expect(report.t1_to_t6_measured.samples).toBeGreaterThanOrEqual(MIN_SAMPLES);
    expect(report.t1_to_t6_measured.p95_ms!).toBeLessThanOrEqual(T1_T6_BUDGET_MS);
    expect(report.t1_to_t6_lower_bound.samples).toBeGreaterThan(BURST ? 20 : 50);
    expect(report.t1_to_t6_lower_bound.p95_ms!).toBeLessThanOrEqual(T1_T6_BUDGET_MS);
    expect(report.first_snapshot_to_arrival.samples).toBeGreaterThan(0);
    expect(report.first_snapshot_to_arrival.p95_ms!).toBeLessThanOrEqual(FIRST_SNAPSHOT_BUDGET_MS);
    // The soak forces no disconnect, so this one is measured by the reconnect test.
    if (report.reconnect_to_render.samples > 0) {
      expect(report.reconnect_to_render.p95_ms!).toBeLessThanOrEqual(RECONNECT_BUDGET_MS);
    }
  } finally {
    await watch.assertClean();
    await context.close();
  }
});

/*
 * AD-8 §3.4, both figures, with real recoverable disconnects.
 *
 * The cause is a genuine backend restart through the stack harness, which ends every SSE stream —
 * the recoverable cause the real client must reconnect from (AD-1 §3.3). None of AD-8 §3.4's
 * excluded cases is involved: no permanent stop, no 429, no `Retry-After`, no hidden tab.
 *
 * The start point is AD-8's own: "the moment the backend is reachable through the edge proxy",
 * polled on the published port at 50 ms. The end point is T6, the paint that showed the snapshot,
 * placed on the host clock through the correlated marker of §2.4. This also answers the first half
 * of N-4 — the REAL client's reconnect, with its own backoff, timeouts and single-connection rule,
 * not the programmatic probe's.
 *
 * Each restart also opens a connection, so the same run supplies the first-snapshot samples that
 * a soak can only produce once.
 */
test("@t6reconnect reconnect-to-render and first snapshot stay inside the AD-8 §3.4 budgets", async ({ browser }) => {
  test.setTimeout((RECONNECTS * 90 + 180) * 1000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const watch = await watchBrowser(page, [analystToken()]);
  try {
    await page.goto("/");
    await signIn(page, analystToken());
    await expect(page.getByTestId("observation-panel")).toBeVisible();
    await expect.poll(async () => (await read(page)).connects.filter((c) => c.renderMs !== null).length, { timeout: 60_000 }).toBeGreaterThan(0);

    const reconnectMs: number[] = [];
    const discarded: string[] = [];
    for (let i = 0; i < RECONNECTS; i++) {
      const before = (await read(page)).connects.filter((c) => c.renderMs !== null).length;
      restartBackend();
      const { readyWall, sawOutage } = await backendReachableAt();
      // The client's own backoff can be seconds, so allow well past the budget:
      // a sample over budget must be RECORDED, never timed out and dropped.
      await expect
        .poll(async () => (await read(page)).connects.filter((c) => c.renderMs !== null).length, { timeout: 75_000, intervals: [250] })
        .toBeGreaterThan(before);
      const pair = await clockPair(page);
      const done = (await read(page)).connects.filter((c) => c.renderMs !== null);
      const renderWall = pair.w + (done[done.length - 1]!.renderMs! - pair.m);
      if (!sawOutage) {
        // The restart was never observed as an outage, so `readyWall` is not a
        // start point. Counting it would flatter the figure.
        discarded.push(`restart ${i + 1}: no outage observed`);
        continue;
      }
      reconnectMs.push(renderWall - readyWall);
    }

    const { connects } = await read(page);
    const firstSnapshot = connects.filter((c) => c.snapshotMs !== null).map((c) => c.snapshotMs! - c.startMs);
    const report = {
      measured: "AD-8 §3.4: backend reachable through the edge proxy -> the paint that showed the snapshot",
      cause: "a real backend restart; no excluded case (no permanent stop, 429, Retry-After or hidden tab)",
      restarts_requested: RECONNECTS,
      discarded,
      connection_attempts: connects.length,
      reconnect_to_render: { budget_p95_ms: RECONNECT_BUDGET_MS, ...stats(reconnectMs) },
      first_snapshot_to_arrival: { budget_p95_ms: FIRST_SNAPSHOT_BUDGET_MS, ...stats(firstSnapshot) },
    };
    console.log(`T6 reconnect: ${JSON.stringify(report)}`);
    const out = REPORT_DIR;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(path.join(out, "t6-reconnect.json"), JSON.stringify(report, null, 2), "utf8");
    }

    // Enough samples that a p95 means something, and both budgets met.
    expect(report.reconnect_to_render.samples).toBeGreaterThanOrEqual(5);
    expect(report.reconnect_to_render.p95_ms!).toBeLessThanOrEqual(RECONNECT_BUDGET_MS);
    expect(report.first_snapshot_to_arrival.samples).toBeGreaterThanOrEqual(5);
    expect(report.first_snapshot_to_arrival.p95_ms!).toBeLessThanOrEqual(FIRST_SNAPSHOT_BUDGET_MS);

    // assertClean() cannot be used as-is here: restarting the backend is the POINT of this test,
    // and it necessarily makes the open stream fail or answer 5xx through the proxy. So instead of
    // weakening the watcher -- it is also the CSP evidence for every other browser test -- every
    // problem must be one this test caused. A CSP violation, a page error or a failure on any other
    // path still fails, because none of them matches.
    const expected = /\/api\/rt\/v1\/observations\/stream( failed:| -> 5\d\d)/;
    const unexpected = watch.problems.filter((p) => !expected.test(p));
    expect(unexpected, `browser problems this test did not cause: ${unexpected.join(" | ")}`).toEqual([]);
  } finally {
    await context.close();
  }
});
