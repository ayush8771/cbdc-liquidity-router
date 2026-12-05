import { expect, test, type Locator, type Page } from "@playwright/test";
import { analystToken, signIn, watchBrowser } from "../tests/helpers";

/*
 * Phase 3.5-L: the captured ECB observation on the private dashboard, in a real browser,
 * against the stack built by infra/scripts/observed_dashboard_stack.sh — PostgreSQL with
 * db-roles applied, the backend as cbdc_app, and the observed family read on
 * cbdc_obs_reader_observed. That script inserts the fixture row before running this file.
 *
 * It is NOT part of e2e/p3_browser_acceptance.py's flavours: that harness builds stacks with
 * no roles and no observed reader, where these assertions could not hold. Tagged @observed so
 * neither harness can select the other's tests.
 *
 * No provider request is made by anything here: the only datum is the 3.3-L capture, from the
 * fixture 3.4-L verified against the recorded body SHA-256.
 */

const FORBIDDEN = /live routing|routing on live data|real-time optimal route|real-time data|market data|\blive\b/i;
const panel = (page: Page) => page.getByTestId("observation-panel");
const rows = (page: Page) => panel(page).getByRole("table").locator("tbody tr");
const cells = async (row: Locator) => (await row.locator("td").allInnerTexts()).map((c) => c.trim());

test.describe("@observed the real value on the panel", () => {
  test.describe.configure({ mode: "serial" });

  test("@observed EUR/USD reads REAL with the captured rate; the other three stay SIMULATED", async ({ browser }) => {
    const token = analystToken();
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const watch = await watchBrowser(page, [token]);
    try {
      await page.goto("/");
      await signIn(page, token);
      await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
      await expect(panel(page)).toBeVisible();
      await expect(rows(page)).toHaveCount(4);

      // The reader polls once a minute, and the row may have been inserted after its first
      // pass, so the panel is given time to receive the update rather than asserted at once.
      await expect
        .poll(async () => (await cells(rows(page).nth(1)))[2], { timeout: 150_000, intervals: [2000] })
        .toContain("REAL");

      const [pair, rate, label, age, source, transport, attribution] = await cells(rows(page).nth(1));
      expect(pair).toBe("EUR/USD");
      expect(rate).toBe("1.0801");
      // The badge is REAL, with "· stale" appended once the value passes the ECB profile's
      // 1.5-day threshold. Which of the two it is depends on how old the captured publication
      // is today, so both are accepted and the age is checked against the threshold below.
      // It is never "Live", at any age (D-4, W-2).
      expect(label).toMatch(/^REAL( · stale)?$/);
      expect(label).not.toMatch(/SIMULATED|LIVE/i);
      const ageSeconds = Number.parseInt(age, 10);
      expect(label === "REAL · stale").toBe(ageSeconds * 1000 > 129_600_000);
      expect(source).toBe("ecb.fx.reference");
      expect(transport).toBe("scheduled");
      // The per-source profile is what keeps the number on screen: on the synthetic profile
      // this age (> 30 s) would have been withdrawn, with no rate at all.
      expect(Number.parseInt(age, 10)).toBeGreaterThan(30);
      // Gate 3's binding L-C1 and L-C2, rendered beside the value, in the exact words the
      // panel uses: attribution, **the value's own publication timestamp**, the
      // information-only statement, and the disclaimer by reference. Not a paraphrase —
      // the point is that the binding wording is on screen.
      expect(attribution).toContain("Source: ECB statistics");
      // L-C1's timestamp half (3.5-L). The captured publication instant, not the age:
      // the Age cell is a duration and does not satisfy the condition.
      expect(attribution).toContain("Published 2026-12-04T15:00:00.000Z");
      expect(attribution).toContain("information only, not a transactable price");
      expect(attribution).toContain("ECB disclaimer");
      // The timestamp is machine-readable too, and is the value's own.
      const published = await rows(page).nth(1).locator("time").innerText();
      expect(published.trim()).toBe("2026-12-04T15:00:00.000Z");

      for (const index of [0, 2, 3]) {
        const row = await cells(rows(page).nth(index));
        expect(row[2], `${row[0]} label`).toBe("SIMULATED");
        expect(row[4], `${row[0]} source`).toMatch(/^synthetic\./);
        expect(row[5], `${row[0]} transport`).toBe("synthetic");
      }

      expect(await panel(page).innerText()).not.toMatch(FORBIDDEN);
      watch.assertClean();
    } finally {
      await context.close();
    }
  });
});
