import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AUTH_PUBLIC_PATHS, AUTH_ROUTES, createApp, type AuthProvider } from "../../src/app.js";
import { createSessionAuth, SESSION_COOKIE, sha256Hex } from "../../src/auth/session.js";
import { createSecurityLog } from "../../src/db/sessions.js";
import { ANALYST, fakeSecurityLog, fakeStore, throwingSecurityLog, VIEWER } from "../helpers/sessions.js";
import { captureLogger, silentLogger, startServer } from "../helpers/server.js";

// The app wired for AUTH_MODE=oidc (contract v0.5). D-27 §6 tests A-3 and A-4
// at the HTTP level, plus the parts of G-1 to G-4 that only the composed app
// can show: that the guards are mounted before every route, and that dev mode
// is untouched.

const APP_ORIGIN = "http://127.0.0.1:1";
const CSRF = { "X-Requested-With": "fetch", Origin: APP_ORIGIN };

interface Harness {
  baseUrl: string;
  close: () => Promise<void>;
  store: ReturnType<typeof fakeStore>;
  security: ReturnType<typeof fakeSecurityLog>;
  /** A live session's cookie header. */
  cookie: string;
  sessionIdSha256: string;
}

async function harness(options: { securityLog?: ReturnType<typeof fakeSecurityLog>["log"] } = {}): Promise<Harness> {
  const store = fakeStore([ANALYST, VIEWER]);
  const security = fakeSecurityLog();
  const securityLog = options.securityLog ?? security.log;
  const sessions = createSessionAuth({ store, securityLog });
  const auth: AuthProvider = {
    mode: "oidc",
    authenticate: sessions.middleware,
    logout: (req, res, next) => {
      void sessions
        .revoke(req.session!.sessionIdSha256, "logout", req.requestId)
        .then(() => res.status(204).end(), next);
    },
  };
  const setCookie = await sessions.issue({
    userId: ANALYST.userId,
    idpIssuer: "https://idp.test",
    idpSubject: "sub-1",
    secure: false,
  });
  const id = /cbdc_session=([^;]+)/.exec(setCookie)![1]!;
  const app = createApp({ logger: silentLogger, auth, appOrigin: APP_ORIGIN, securityLog });
  const server = await startServer(app);
  return {
    ...server,
    store,
    security,
    cookie: `${SESSION_COOKIE}=${id}`,
    sessionIdSha256: sha256Hex(id),
  };
}

describe("the oidc app authenticates by cookie", () => {
  it("answers /auth/me from the cookie and reports the mode", async () => {
    const h = await harness();
    try {
      const response = await fetch(`${h.baseUrl}/api/v1/auth/me`, { headers: { Cookie: h.cookie } });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        userId: ANALYST.userId,
        email: ANALYST.email,
        role: ANALYST.role,
        authMode: "oidc",
        permissions: { experimentalPolicies: true },
      });
    } finally {
      await h.close();
    }
  });

  // Contract v0.5 §9 (D-28): health reported the literal "dev" in every mode.
  it("reports the active mode on the public health endpoint", async () => {
    const h = await harness();
    try {
      const response = await fetch(`${h.baseUrl}/api/v1/health`);
      const body = (await response.json()) as { authMode: string };
      assert.deepEqual(Object.keys(body), ["status", "database", "inference", "authMode", "time"]);
      assert.equal(body.authMode, "oidc");
    } finally {
      await h.close();
    }
  });

  it("refuses a bearer token: one mode per process, no dual accept", async () => {
    const h = await harness();
    try {
      const response = await fetch(`${h.baseUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${"a".repeat(64)}` },
      });
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error.code, "UNAUTHENTICATED");
    } finally {
      await h.close();
    }
  });

  it("keeps 401 before 405 on the new auth paths (Q14)", async () => {
    const h = await harness();
    try {
      // /auth/logout exists for POST only; without a session it is still 401.
      const unauthenticated = await fetch(`${h.baseUrl}/api/v1/auth/logout`, { method: "DELETE", headers: CSRF });
      assert.equal(unauthenticated.status, 401);
      assert.equal(unauthenticated.headers.get("Allow"), null);

      const authenticated = await fetch(`${h.baseUrl}/api/v1/auth/logout`, {
        method: "DELETE",
        headers: { ...CSRF, Cookie: h.cookie },
      });
      assert.equal(authenticated.status, 405);
      assert.equal(authenticated.headers.get("Allow"), "POST");
    } finally {
      await h.close();
    }
  });

  it("logs out: the session is gone, the cookie is cleared, and it is 204", async () => {
    const h = await harness();
    try {
      const response = await fetch(`${h.baseUrl}/api/v1/auth/logout`, {
        method: "POST",
        headers: { ...CSRF, Cookie: h.cookie },
      });
      assert.equal(response.status, 204);
      assert.equal(h.store.rows.size, 0);
      assert.ok(h.security.actions().includes("logout"));
      // The cookie no longer authenticates anything.
      const after = await fetch(`${h.baseUrl}/api/v1/auth/me`, { headers: { Cookie: h.cookie } });
      assert.equal(after.status, 401);
    } finally {
      await h.close();
    }
  });
});

describe("the guards are mounted before every route (G-1, G-2)", () => {
  it("refuses a cross-origin POST, and a POST without the custom header", async () => {
    const h = await harness();
    try {
      const foreign = await fetch(`${h.baseUrl}/api/v1/transactions`, {
        method: "POST",
        headers: { Origin: "http://evil.test", "X-Requested-With": "fetch", Cookie: h.cookie },
        body: "{}",
      });
      assert.equal(foreign.status, 403);
      assert.equal((await foreign.json()).error.code, "ORIGIN_REFUSED");

      const noHeader = await fetch(`${h.baseUrl}/api/v1/transactions`, {
        method: "POST",
        headers: { Origin: APP_ORIGIN, Cookie: h.cookie },
        body: "{}",
      });
      assert.equal(noHeader.status, 403);
      assert.equal((await noHeader.json()).error.code, "CSRF_REFUSED");
    } finally {
      await h.close();
    }
  });

  it("refuses before authentication, so an unauthenticated cross-origin POST is 403 not 401", async () => {
    const h = await harness();
    try {
      const response = await fetch(`${h.baseUrl}/api/v1/transactions`, {
        method: "POST",
        headers: { Origin: "http://evil.test" },
        body: "{}",
      });
      assert.equal(response.status, 403);
    } finally {
      await h.close();
    }
  });

  it("refuses an unknown /api/ path's POST too, by prefix", async () => {
    const h = await harness();
    try {
      const response = await fetch(`${h.baseUrl}/api/v1/not-a-route`, {
        method: "POST",
        headers: { Origin: APP_ORIGIN },
        body: "{}",
      });
      assert.equal(response.status, 403, "the guard runs before routing, so 403 precedes 404");
    } finally {
      await h.close();
    }
  });

  it("leaves the public health paths reachable", async () => {
    const h = await harness();
    try {
      assert.equal((await fetch(`${h.baseUrl}/api/v1/health/live`)).status, 200);
    } finally {
      await h.close();
    }
  });
});

describe("a session-store failure fails closed (A-3)", () => {
  it("is 503 SESSION_STORE_UNAVAILABLE with Retry-After, never 401", async () => {
    const h = await harness();
    try {
      h.store.fail = new Error("connection refused");
      const response = await fetch(`${h.baseUrl}/api/v1/auth/me`, { headers: { Cookie: h.cookie } });
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("Retry-After"), "2");
      const body = await response.json();
      assert.equal(body.error.code, "SESSION_STORE_UNAVAILABLE");
      // Distinct from the shutdown 503, so the cause is never mislabelled.
      assert.notEqual(body.error.code, "SHUTTING_DOWN");
    } finally {
      await h.close();
    }
  });

  it("never grants the request while the store is unreadable", async () => {
    const h = await harness();
    try {
      h.store.fail = new Error("down");
      for (const path of ["/api/v1/auth/me", "/api/v1/meta", "/api/v1/dashboard/summary"]) {
        const response = await fetch(`${h.baseUrl}${path}`, { headers: { Cookie: h.cookie } });
        assert.equal(response.status, 503, path);
      }
    } finally {
      await h.close();
    }
  });
});

describe("security logging is the only fail-open path (A-4)", () => {
  it("a throwing security log never breaks a request, a sign-out or authentication", async () => {
    // The log is the one component allowed to fail silently (D-27 C4). If it
    // throws, every other path must still behave exactly as before.
    const h = await harness({ securityLog: throwingSecurityLog() });
    try {
      assert.equal((await fetch(`${h.baseUrl}/api/v1/auth/me`, { headers: { Cookie: h.cookie } })).status, 200);

      // A refusal that writes an event: still a clean 403, not a 500.
      const refused = await fetch(`${h.baseUrl}/api/v1/transactions`, {
        method: "POST",
        headers: { Origin: "http://evil.test", Cookie: h.cookie },
        body: "{}",
      });
      assert.equal(refused.status, 403);

      // Sign-out still succeeds and still removes the session.
      const logout = await fetch(`${h.baseUrl}/api/v1/auth/logout`, {
        method: "POST",
        headers: { ...CSRF, Cookie: h.cookie },
      });
      assert.equal(logout.status, 204);
      assert.equal(h.store.rows.size, 0);
    } finally {
      await h.close();
    }
  });

  it("falls back to stdout, marked not durable, with no database", () => {
    const captured = captureLogger();
    const log = createSecurityLog(undefined, captured.logger);
    log({ action: "login", outcome: "success", userId: ANALYST.userId, requestId: "req-1", detail: "no db" });
    const entry = captured.entries().at(-1)!;
    assert.equal(entry.durable, false);
    assert.equal(entry.action, "login");
    assert.equal(entry.userId, ANALYST.userId);
    assert.equal(entry.reason, "no database configured");
  });

  it("never records a cookie, a session id or a token", () => {
    const captured = captureLogger();
    const log = createSecurityLog(undefined, captured.logger);
    // Only the declared fields are written, so a caller cannot smuggle more in.
    log({
      action: "login_refused_state",
      outcome: "refused",
      sessionIdSha256: "f".repeat(64),
      detail: "no login flow cookie",
    });
    const text = captured.lines.join("\n");
    assert.ok(text.includes("login_refused_state"));
    // The event's own hash field is not written to the fallback line, because
    // the fallback carries only what a human needs to see the gap.
    assert.ok(!text.includes("f".repeat(64)));
  });
});

describe("dev mode is untouched (R-1)", () => {
  it("has no auth routes, and no origin or CSRF requirement", async () => {
    // The v0.4 contract's behaviour, preserved exactly (D-27 §3).
    const app = createApp({ logger: silentLogger, users: [] });
    const server = await startServer(app);
    try {
      for (const path of Object.keys(AUTH_ROUTES)) {
        const response = await fetch(`${server.baseUrl}${path}`);
        assert.equal(response.status, 404, `${path} must not exist in dev mode`);
      }
      // A cross-origin POST is NOT refused by the guard: without a cookie
      // there is nothing for a foreign site to abuse, and 401 comes first.
      const response = await fetch(`${server.baseUrl}/api/v1/transactions`, {
        method: "POST",
        headers: { Origin: "http://evil.test" },
        body: "{}",
      });
      assert.equal(response.status, 401);
    } finally {
      await server.close();
    }
  });

  it("declares the auth paths public, so login needs no session", () => {
    assert.deepEqual([...AUTH_PUBLIC_PATHS], ["/api/v1/auth/login", "/api/v1/auth/callback"]);
    assert.ok(!AUTH_PUBLIC_PATHS.includes("/api/v1/auth/logout"), "logout must require a session");
  });
});
