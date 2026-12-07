import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page, type Request } from "@playwright/test";
import { analystToken, signIn, watchBrowser } from "../tests/helpers";

/*
 * Phase 3.5-S2 exit requirements 6 and 8 (docs/PHASE3_35S2_AUTHORIZATION.md §9.3), in a real
 * browser against a real stack. Run by e2e/p3_context_claim_role.py, which first repoints the
 * backend at the `cbdc_app` role, so the claim this test sends is written by a server holding
 * nothing but INSERT on the table.
 *
 * Requirement 6: the browser sends a claim the server ACCEPTS, and sends none with the flag off.
 * Requirement 8 (AD-6 T-9): the routing result is identical whether the claim was recorded,
 *   skipped or failed -- a claim can never change what routing returned.
 *
 * TWO TABS, and that is the feature, not a trick. `ObservationsSection` is mounted only on the
 * dashboard (pages/DashboardDesktop.tsx), so the panel, its stream, the route-status store and the
 * capture hook exist only while a dashboard is open. The form page displays no observation, so
 * there is no displayed context there to claim, and a claim naming rows the user never saw would
 * be false. AD-7 Section 5.2 names this case exactly -- a request "possibly in another tab" --
 * which is why the status arrives on the dashboard's stream. The limitation this implies is real
 * and is recorded in the evidence: context is captured only when a dashboard is open somewhere at
 * the moment the status arrives.
 *
 * Tagged @t9, so no other run collects it. The web image must be built VITE_CONTEXT_CLAIMS=on.
 */

const CLAIM_PATH = "/api/rt/v1/context-claims";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Reports go to E2E_REPORT_DIR, NOT E2E_OUTPUT_DIR: the latter is Playwright's own `outputDir`
// (e2e/playwright.config.ts), which Playwright CLEARS at the start of every run -- so a second
// phase deleted the first phase's report. E2E_OUTPUT_DIR stays the fallback for a direct run.
const REPORT_DIR = process.env.E2E_REPORT_DIR ?? process.env.E2E_OUTPUT_DIR;
const BASE_URL = process.env.E2E_BASE_URL ?? "";

type Claim = { status: number; body: unknown; path: string };

/** Records every context-claim POST and its outcome, plus the routing result it belongs to. */
function trackClaims(page: Page) {
  const claims: Claim[] = [];
  const posted: Request[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === CLAIM_PATH) posted.push(r);
  });
  page.on("response", async (res) => {
    const url = new URL(res.url());
    if (res.request().method() !== "POST" || url.pathname !== CLAIM_PATH) return;
    let body: unknown = null;
    try {
      body = JSON.parse(res.request().postData() ?? "null");
    } catch {
      body = "(unparsable)";
    }
    claims.push({ status: res.status(), body, path: url.pathname });
  });
  return { claims, posted };
}

/** Submits one transaction through the real form and returns its persisted id and result text. */
async function routeTransaction(page: Page): Promise<{ id: string; summary: string }> {
  await page.goto("/transactions/new");
  const region = page.getByRole("region", { name: "New transaction form" });
  await expect(region).toBeVisible();
  const corridor = region.getByLabel("Corridor");
  await expect(corridor.locator("option", { hasText: "GBR → PHL" })).toHaveCount(1);
  await corridor.selectOption({ label: "GBR → PHL" });
  await region.getByLabel("Amount (USD)").fill("300000");
  await region.getByLabel("Date").fill("2024-06-14");

  const created = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/transactions");
  await region.getByRole("button", { name: "Route transaction" }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const result = page.getByRole("region", { name: "Result" });
  await expect(result).toBeVisible();
  const id = (await result.locator("dd").first().innerText()).trim();
  expect(id).toMatch(UUID);
  // The whole result region: requirement 8 compares this, not one field.
  return { id, summary: (await result.innerText()).trim() };
}

test("@t9 the browser records displayed context, and routing is identical either way", async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // The dashboard tab: it holds the panel, so it is the one that captures.
  const page = await context.newPage();
  const watch = await watchBrowser(page, [analystToken()]);
  const { claims, posted } = trackClaims(page);
  // The form tab: the same session, routing transactions.
  const formPage = await context.newPage();
  const formWatch = await watchBrowser(formPage, [analystToken()]);
  try {
    await page.goto("/");
    await signIn(page, analystToken());
    await formPage.goto("/");
    await signIn(formPage, analystToken());
    // The panel must be streaming, or there is no displayed context to claim.
    await expect(page.getByTestId("observation-panel")).toBeVisible();
    await expect(page.getByTestId("observation-panel").getByRole("table")).toBeVisible();

    const first = await routeTransaction(formPage);

    // The claim is sent when the route_status frame arrives on the stream, so it
    // follows the result rather than blocking it.
    await expect.poll(() => claims.length, { timeout: 60_000, intervals: [250] }).toBeGreaterThan(0);
    const claim = claims[0]!;
    const body = claim.body as { request_kind?: string; record_id?: string; items?: unknown[] };

    // --- requirement 6: the server accepted it -------------------------------
    // 204, not 201: a claim is write-only and is never read back, so the route
    // returns no body and no location (src/contextClaims/route.ts).
    expect(claim.status, `server refused the claim with ${claim.status}`).toBe(204);
    expect(body.request_kind).toBe("transaction");
    expect(body.record_id).toBe(first.id);
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items!.length).toBeGreaterThan(0);
    expect(body.items!.length).toBeLessThanOrEqual(50);
    // AD-7 §8 §5 "Never accepted": the closed schema, and nothing else.
    for (const item of body.items as Record<string, unknown>[]) {
      expect(Object.keys(item).sort()).toEqual(["age_ms", "event_id", "freshness", "label", "subject"]);
      expect(["fresh", "stale", "unavailable"]).toContain(item.freshness);
      expect(Number.isInteger(item.age_ms)).toBe(true);
      expect(item.age_ms as number).toBeGreaterThanOrEqual(0);
    }
    expect(Object.keys(body).sort()).toEqual(["captured_at", "items", "record_id", "request_kind"]);
    // No token, cookie, amount, corridor, rate or user text may be in it.
    const raw = JSON.stringify(body);
    for (const forbidden of ["300000", "GBR", "PHL", analystToken(), "Authorization", "rate"]) {
      expect(raw, `the claim body leaked ${forbidden}`).not.toContain(forbidden);
    }

    // --- requirement 7's 409, through the endpoint ---------------------------
    // A second claim for the SAME record is the P-6 duplicate. Sent from the test rather than
    // from the page, because dev auth keeps the bearer token inside the auth module where
    // page.evaluate cannot reach it; a page-side fetch is simply unauthenticated (401). This is
    // still the real route, with the real token and the real Origin and CSRF headers, so the
    // status comes from the real check order (AD-7 §8.1 step 7).
    const replayResponse = await fetch(`${BASE_URL}${CLAIM_PATH}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
        Origin: new URL(BASE_URL).origin,
        Authorization: `Bearer ${analystToken()}`,
      },
      body: JSON.stringify(body),
    });
    const replay = replayResponse.status;
    await replayResponse.text();
    expect(replay, "a duplicate claim must be 409, from the P-6 unique constraint").toBe(409);

    // --- requirement 8 (AD-6 T-9): routing is unaffected ---------------------
    // A second transaction, identical inputs, with the claim path made to FAIL.
    await page.route(CLAIM_PATH, (route) => route.abort("failed"));
    const claimsBefore = claims.length;
    const second = await routeTransaction(formPage);
    // The result must be there and must read the same, apart from its own id.
    expect(second.summary.replace(second.id, "<id>")).toBe(first.summary.replace(first.id, "<id>"));
    expect(second.id).not.toBe(first.id);
    expect(claims.length, "an aborted claim must never reach the server").toBe(claimsBefore);
    // The failure stayed invisible: the result is still there, on the form tab.
    await expect(formPage.getByRole("region", { name: "Result" })).toBeVisible();
    await page.unroute(CLAIM_PATH);

    const report = {
      measured: "browser displayed-context capture against a cbdc_app-backed server (3.5-S2 §9.3 reqs 6, 8; 409 for req 7)",
      accepted_status: 204,
      claims_sent: claims.length,
      claim_statuses: claims.map((c) => c.status),
      duplicate_status: replay,
      items_in_first_claim: (body.items ?? []).length,
      routing_identical_with_claim_failing: true,
      first_record_id: first.id,
      second_record_id: second.id,
      posted_paths: [...new Set(posted.map((r) => new URL(r.url()).pathname))],
    };
    console.log(`T9 capture: ${JSON.stringify(report)}`);
    const out = REPORT_DIR;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(path.join(out, "t9-capture.json"), JSON.stringify(report, null, 2), "utf8");
    }
    // As in the reconnect test: this one deliberately aborts the claim request and deliberately
    // replays a duplicate for its 409, so assertClean() cannot be used unchanged. The watcher is
    // not weakened -- every problem must be one of the two this test caused, and anything else,
    // a CSP violation or a page error included, still fails here.
    const expected = /\/api\/rt\/v1\/context-claims( failed:| -> 409)/;
    const unexpected = [...watch.problems, ...formWatch.problems].filter((p) => !expected.test(p));
    expect(unexpected, `browser problems this test did not cause: ${unexpected.join(" | ")}`).toEqual([]);
  } finally {
    await context.close();
  }
});
