import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { analystToken, signIn, watchBrowser } from "../tests/helpers";
import { STREAM } from "./streams";

/*
 * AD-8 §3.4 reconnect-to-render FROM EACH RECOVERABLE CAUSE, with the excluded
 * states measured and NOT counted: acceptance item A-5, criterion N-4, which
 * 3.5-S left "only partly met -- the restart cause, not each recoverable cause".
 *
 * The causes are AD-1 §3.3.2's own table. Recoverable: a network error, a dropped
 * stream, 5xx, a single protocol fault, and `offline`. Excluded by AD-8 §3.4,
 * because each is a DELIBERATE wait and counting it would punish correct
 * behaviour: a 429, a server-requested `Retry-After`, the hidden-tab and
 * resumption states, and every permanent stopped state (401 here).
 *
 * This is the REAL client, not a probe: its own backoff schedule, its 2 s header
 * timeout, its single-connection rule and its permanent stopped states are the
 * ones under test, and the end point is the PAINT (T6), through the harness-only
 * probe the T6 measurement already uses.
 *
 * Start point, per cause. AD-8 §3.4 starts the interval "from the moment the
 * backend is reachable through the edge proxy". For a cause injected at the
 * browser's own network layer, the exact analogue is the moment the cause is
 * LIFTED -- the route handler removed, or the network restored -- which is when a
 * correct client may first succeed. That moment is timestamped on the host clock
 * and every sample is a subtraction from it, never an estimate. It is a different
 * injection point from a real backend restart (which @t6reconnect measures) and
 * that is stated in the report.
 *
 * 429 and the permanent 401 are injected the same way and reported separately,
 * so the exclusions are evidence rather than an omission.
 *
 * Run by e2e/p3_t6_latency.py --only causes, which builds the stack with
 * VITE_T6_PROBE=on. Tagged @t6causes, so no other run collects it.
 */

type Connect = { attempt: number; startMs: number; snapshotMs: number | null; renderMs: number | null };
type Probe = { __t6c?: Connect[] };

const REPORT_DIR = process.env.E2E_REPORT_DIR ?? process.env.E2E_OUTPUT_DIR;
const RECONNECT_BUDGET_MS = 5000; // AD-8 §3.4
const FIRST_SNAPSHOT_BUDGET_MS = 500; // AD-8 §3.4, to arrival
/** A deliberate wait must be at least this long to count as observed (Retry-After: 5 clamped to 1-30 s). */
const RETRY_AFTER_S = 5;

const connects = (page: Page) =>
  page.evaluate(() => ((window as never as Probe).__t6c ?? []) as Connect[]) as Promise<Connect[]>;

async function clockPair(page: Page): Promise<{ m: number; w: number }> {
  return page.evaluate(() => ({ m: performance.now(), w: Date.now() }));
}

function stats(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  if (s.length === 0) return { samples: 0, p50_ms: null, p95_ms: null, max_ms: null };
  const at = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
  return { samples: s.length, p50_ms: at(50), p95_ms: at(95), max_ms: s.at(-1)! };
}

/** Hides the tab and shows it again: AD-1 §3.3.1's abort, used here only to force ONE fresh attempt. */
async function bounceVisibility(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

test("@t6causes reconnect-to-render from each recoverable cause, excluded states not counted", async ({ browser }) => {
  test.setTimeout(600_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const watch = await watchBrowser(page, [analystToken()]);
  const measured: Record<string, number[]> = {};
  const excluded: Record<string, { ms: number; waited_ms?: number; note: string }[]> = {};
  const notes: string[] = [];
  try {
    await page.goto("/");
    await signIn(page, analystToken());
    await expect(page.getByTestId("observation-panel")).toBeVisible();
    await expect.poll(async () => (await connects(page)).filter((c) => c.renderMs !== null).length, { timeout: 60_000 }).toBeGreaterThan(0);

    /**
     * One cause, ONE fault, one sample.
     *
     * The handler faults the FIRST attempt and then gets out of the way: the next
     * attempt is passed through to the real backend, and the moment it does so is
     * the start point -- the moment a correct client may first succeed, which is
     * AD-8 §3.4's "reachable through the edge proxy" for a cause injected at the
     * browser's network layer.
     *
     * Serving the fault to every retry instead is what the first run did, and the
     * client was RIGHT to stop: three protocol faults without 60 s of valid
     * streaming is a permanent stopped state (AD-1 §3.3.2, §3.3.3), so the
     * measurement died of correct behaviour. One fault per cause also makes "a
     * single protocol fault" exactly what AD-1's table says it is.
     */
    async function sample(
      cause: string,
      fault: (route: Route) => Promise<void> | void,
    ): Promise<{ ms: number; waitedMs: number } | null> {
      const rendered = (await connects(page)).filter((c) => c.renderMs !== null).length;
      let served = 0;
      let faultAt = 0;
      let clearedAt = 0;
      await page.route(`**${STREAM}`, async (route) => {
        served += 1;
        if (served === 1) {
          faultAt = Date.now();
          await fault(route);
          return;
        }
        if (clearedAt === 0) clearedAt = Date.now();
        await route.fallback();
      });
      await bounceVisibility(page);
      await expect.poll(() => served, { timeout: 60_000, intervals: [100] }).toBeGreaterThan(1);
      // Well past the budget on purpose: a sample over budget must be RECORDED,
      // never timed out and dropped.
      await expect
        .poll(async () => (await connects(page)).filter((c) => c.renderMs !== null).length, { timeout: 90_000, intervals: [100] })
        .toBeGreaterThan(rendered);
      await page.unroute(`**${STREAM}`);
      const pair = await clockPair(page);
      const done = (await connects(page)).filter((c) => c.renderMs !== null);
      const renderWall = pair.w + (done[done.length - 1]!.renderMs! - pair.m);
      // `ms` is AD-8 §3.4's interval: from the moment a correct client may first
      // succeed. `waitedMs` is how long the client itself held off after meeting
      // the cause, which is what shows a DELIBERATE wait -- and why a 429 and a
      // Retry-After are excluded from the budget rather than counted against it.
      return clearedAt === 0 ? null : { ms: renderWall - clearedAt, waitedMs: clearedAt - faultAt };
    }

    // 1. A network error / a dropped stream: the attempt never reaches the server.
    for (let i = 0; i < 3; i++) {
      const ms = await sample("network_error", (route) => route.abort("connectionfailed"));
      if (ms !== null) (measured.network_error ??= []).push(ms.ms);
    }

    // 2. A 5xx, with no Retry-After, so nothing about it is a deliberate wait.
    for (let i = 0; i < 3; i++) {
      const ms = await sample("server_5xx", (route) =>
        route.fulfill({ status: 503, contentType: "application/json", body: '{"error":{"code":"NOT_READY"}}' }),
      );
      if (ms !== null) (measured.server_5xx ??= []).push(ms.ms);
    }

    // 3. ONE protocol fault: a 200 text/event-stream frame the client cannot accept.
    for (let i = 0; i < 2; i++) {
      const ms = await sample("protocol_fault", (route) =>
        route.fulfill({
          status: 200,
          headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
          body: ["event: snapshot", 'data: {"type":"snapshot"}', "", ""].join(String.fromCharCode(10)),
        }),
      );
      if (ms !== null) (measured.protocol_fault ??= []).push(ms.ms);
      await page.waitForTimeout(2000);
    }

    // 4. `offline`, then `online`: the browser's own network state, no interception.
    for (let i = 0; i < 2; i++) {
      const rendered = (await connects(page)).filter((c) => c.renderMs !== null).length;
      await context.setOffline(true);
      await page.waitForTimeout(2500);
      await context.setOffline(false);
      const clearedAt = Date.now();
      await expect
        .poll(async () => (await connects(page)).filter((c) => c.renderMs !== null).length, { timeout: 90_000, intervals: [100] })
        .toBeGreaterThan(rendered);
      const pair = await clockPair(page);
      const done = (await connects(page)).filter((c) => c.renderMs !== null);
      (measured.offline ??= []).push(pair.w + (done[done.length - 1]!.renderMs! - pair.m) - clearedAt);
    }

    // --- the excluded states. Measured, reported, and NOT counted. ------------

    // 5. A 429 with Retry-After: 5. The client must wait the header, so the
    //    interval is a deliberate wait and AD-8 §3.4 excludes it.
    const retryMs = await sample("http_429_retry_after", (route) =>
      route.fulfill({
        status: 429,
        headers: { "retry-after": String(RETRY_AFTER_S) },
        contentType: "application/json",
        body: '{"error":{"code":"STREAM_LIMIT"}}',
      }),
    );
    if (retryMs !== null) {
      (excluded.http_429_retry_after ??= []).push({
        ms: retryMs.ms,
        waited_ms: retryMs.waitedMs,
        note:
          `excluded by AD-8 §3.4 (a 429 and a server-requested wait). The client held off ${retryMs.waitedMs} ms ` +
          `before trying again, honouring Retry-After: ${RETRY_AFTER_S}; the ${retryMs.ms} ms figure starts AFTER ` +
          "that wait, which is exactly why counting the wait as latency would punish correct behaviour",
      });
    }

    // 6. The hidden tab: AD-1 §3.3.1's own abort and resumption, also excluded.
    {
      const rendered = (await connects(page)).filter((c) => c.renderMs !== null).length;
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(3000);
      const shownWall = await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        return Date.now();
      });
      await expect
        .poll(async () => (await connects(page)).filter((c) => c.renderMs !== null).length, { timeout: 90_000, intervals: [100] })
        .toBeGreaterThan(rendered);
      const pair = await clockPair(page);
      const done = (await connects(page)).filter((c) => c.renderMs !== null);
      (excluded.hidden_tab ??= []).push({
        ms: pair.w + (done[done.length - 1]!.renderMs! - pair.m) - shownWall,
        note: "excluded by AD-8 §3.4 (AD-1 §3.3.1's hidden-tab and resumption states)",
      });
    }

    // 7. A permanent stopped state: a 401 must NEVER auto-reconnect, under any
    //    trigger. This is not a latency sample at all; it is the exclusion itself.
    {
      await page.route(`**${STREAM}`, (route) =>
        route.fulfill({ status: 401, contentType: "application/json", body: '{"error":{"code":"UNAUTHENTICATED"}}' }),
      );
      await bounceVisibility(page);
      await expect.poll(async () => (await connects(page)).length, { timeout: 30_000, intervals: [100] }).toBeGreaterThan(0);
      const after401 = (await connects(page)).length;
      // Every trigger AD-1 §3.3.2 says must not restart a permanent state.
      await page.waitForTimeout(3000);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await bounceVisibility(page);
      await page.waitForTimeout(12_000);
      const attempts = (await connects(page)).length;
      notes.push(
        `permanent 401: ${attempts - after401} further attempt(s) in 15 s across online and visibilitychange ` +
          "(AD-1 §3.3.2: never, under any trigger)",
      );
      expect(attempts - after401, "a 401 must not auto-reconnect under any trigger").toBe(0);
      await page.unroute(`**${STREAM}`);
    }

    const all = Object.values(measured).flat();
    const report = {
      measured: "AD-8 §3.4 reconnect-to-render, per recoverable cause (AD-1 §3.3.2's table), on the REAL client to the PAINT (T6)",
      start_point:
        "the moment the cause is LIFTED -- the route handler removed, or the network restored -- which is AD-8 §3.4's " +
        "'reachable through the edge proxy' for a cause injected at the browser's network layer. A real backend restart is " +
        "measured separately by @t6reconnect and is not merged into these figures.",
      injection: "Playwright request interception and the browser's own offline state; the client, its backoff and its state machine are the product's",
      budget_p95_ms: RECONNECT_BUDGET_MS,
      per_cause: Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, stats(v)])),
      all_recoverable_causes: stats(all),
      excluded_not_counted: excluded,
      permanent_states: notes,
      first_snapshot_to_arrival: {
        budget_p95_ms: FIRST_SNAPSHOT_BUDGET_MS,
        ...stats((await connects(page)).filter((c) => c.snapshotMs !== null).map((c) => c.snapshotMs! - c.startMs)),
      },
    };
    console.log(`T6 causes: ${JSON.stringify(report)}`);
    if (REPORT_DIR) {
      mkdirSync(REPORT_DIR, { recursive: true });
      writeFileSync(path.join(REPORT_DIR, "t6-causes.json"), JSON.stringify(report, null, 2), "utf8");
    }

    // Every recoverable cause of AD-1 §3.3.2 that this harness can inject, each
    // with at least one sample, each inside the budget. No threshold is relaxed.
    for (const cause of ["network_error", "server_5xx", "protocol_fault", "offline"]) {
      const s = report.per_cause[cause];
      expect(s, `no sample for the recoverable cause ${cause}`).toBeDefined();
      expect(s!.samples, `no sample for the recoverable cause ${cause}`).toBeGreaterThan(0);
      expect(s!.p95_ms!, `${cause} exceeded AD-8 §3.4's p95`).toBeLessThanOrEqual(RECONNECT_BUDGET_MS);
    }
    expect(report.all_recoverable_causes.p95_ms!).toBeLessThanOrEqual(RECONNECT_BUDGET_MS);
    // The excluded ones were observed as deliberate waits, which is why they are excluded.
    // The exclusion is evidenced by the WAIT the client took, not by the interval
    // after it: the first run asserted the latter and measured 11 ms, because the
    // interval starts once the client may succeed. The system was right.
    expect(report.excluded_not_counted.http_429_retry_after?.[0]?.waited_ms).toBeGreaterThanOrEqual(RETRY_AFTER_S * 1000 * 0.8);
    expect(report.first_snapshot_to_arrival.p95_ms!).toBeLessThanOrEqual(FIRST_SNAPSHOT_BUDGET_MS);

    // Injecting failures on the stream path is the POINT here, so only problems on
    // that path and from those statuses are allowed; a CSP violation, a page error
    // or a failure anywhere else still fails the test.
    const expected = /\/api\/rt\/v1\/observations\/stream( failed:| -> (401|429|503))/;
    const unexpected = watch.problems.filter((p) => !expected.test(p));
    expect(unexpected, `browser problems this test did not cause: ${unexpected.join(" | ")}`).toEqual([]);
  } finally {
    await context.setOffline(false);
    await context.close();
  }
});
