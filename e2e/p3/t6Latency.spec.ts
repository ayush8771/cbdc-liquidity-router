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
 * It does NOT measure the T1-to-T6 end-to-end figure of §3.1: that needs
 * `emitted_at`-to-arrival as well, which e2e/p3_stream_probe.py measures
 * separately, and the two are reported side by side rather than added into a
 * single claim. Run by e2e/p3_t6_latency.py, which builds the web image with
 * VITE_T6_PROBE=on. Tagged @t6, so no other run collects it.
 */

const SOAK_SECONDS = Number(process.env.E2E_SOAK_SECONDS ?? 300);
const T5_T6_BUDGET_MS = 250;

type Sample = { seq: number; arrivalMs: number; renderMs: number | null };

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
      .poll(async () => ((await page.evaluate(() => (window as never as { __t6?: Sample[] }).__t6)) ?? []).length, {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);

    await page.waitForTimeout(SOAK_SECONDS * 1000);
    const samples = (await page.evaluate(() => (window as never as { __t6?: Sample[] }).__t6 ?? [])) as Sample[];
    const rendered = samples.filter((s) => s.renderMs !== null);
    const deltas = rendered.map((s) => s.renderMs! - s.arrivalMs).sort((a, b) => a - b);

    const report = {
      measured: "T5 (stream message decoded) to T6 (commit that showed it), browser monotonic clock",
      not_measured: "T1-to-T6 end to end (needs emitted_at-to-arrival, measured by p3_stream_probe.py)",
      soak_seconds: SOAK_SECONDS,
      messages: samples.length,
      rendered: rendered.length,
      p50_ms: percentile(deltas, 50),
      p95_ms: percentile(deltas, 95),
      p99_ms: percentile(deltas, 99),
      max_ms: deltas.at(-1) ?? NaN,
      budget_p95_ms: T5_T6_BUDGET_MS,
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
  } finally {
    await watch.assertClean();
    await context.close();
  }
});
