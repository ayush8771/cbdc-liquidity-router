import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = new URL(process.argv[2]);
assert.equal(origin.hostname, "localhost");
const password = process.env.OIDC_SMOKE_PASSWORD;
assert.ok(password, "OIDC_SMOKE_PASSWORD is required");
const me = new URL("/api/v1/auth/me", origin).href;
const logout = new URL("/api/v1/auth/logout", origin).href;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const continueButton = page.getByRole("button", { name: "Continue to sign-in" });
  const signOut = page.getByRole("button", { name: "Sign out", exact: true });
  const retry = page.getByRole("button", { name: "Retry sign-out" });

  async function login() {
    await continueButton.click();
    const username = page.locator("#username");
    await username.or(signOut).waitFor();
    if (await username.isVisible()) {
      await username.fill("u-analyst-1");
      await page.locator("#password").fill(password);
      await page.locator("#kc-login").click();
    }
    await signOut.waitFor();
    assert.equal((await page.request.get(me)).status(), 200);
  }

  await page.goto(origin.href);
  await login();

  // The server refuses a genuine same-origin browser request without the CSRF header.
  await page.route(logout, async (route) => {
    const headers = { ...route.request().headers() };
    delete headers["x-requested-with"];
    await route.continue({ headers });
  }, { times: 1 });
  const rejected = page.waitForResponse((response) => response.url() === logout);
  await signOut.click();
  assert.equal((await rejected).status(), 403);
  await retry.waitFor();
  assert.equal((await page.request.get(me)).status(), 200);
  await page.reload();
  await retry.waitFor();
  assert.equal(await signOut.count(), 0);
  assert.equal(await continueButton.count(), 0);
  console.log("PASS refused logout leaves the cookie accepted by the server but reload stays signed out");

  // A request that never reaches the server must leave the same recovery state.
  await page.route(logout, (route) => route.abort("failed"), { times: 1 });
  const disconnected = page.waitForEvent("requestfailed", (request) => request.url() === logout);
  await retry.click();
  await disconnected;
  await page.reload();
  await retry.waitFor();
  assert.equal((await page.request.get(me)).status(), 200);
  console.log("PASS transport failure preserves the pending sign-out across reload");

  const confirmed = page.waitForResponse((response) => response.url() === logout);
  await retry.click();
  assert.equal((await confirmed).status(), 204);
  await continueButton.waitFor();
  assert.equal((await page.request.get(me)).status(), 401);
  assert.equal((await page.context().cookies()).some(({ name }) => name === "cbdc_session"), false);
  const restored = page.waitForResponse((response) => response.url() === me);
  await page.reload();
  assert.equal((await restored).status(), 401);
  await continueButton.waitFor();
  await login();
  console.log("PASS retry revokes and clears the cookie, reload stays signed out, and fresh sign-in works");
} finally {
  await browser.close();
}
