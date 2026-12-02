import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../../src/middleware/errors.js";
import { originGuard, rateLimit, REQUIRED_CSRF_HEADER } from "../../src/middleware/requestGuards.js";
import { fakeSecurityLog } from "../helpers/sessions.js";

// The contract v0.5 §4 origin and Fetch Metadata tables, the X-Requested-With
// requirement and the §6 per-user limits (AD10-D5, AD10-D7). D-27 §6 tests
// G-1 to G-4.

const APP_ORIGIN = "http://localhost:8080";

type Headers = Record<string, string | undefined>;

/** Runs a middleware and returns the error it passed on, if any. */
function run(
  middleware: ReturnType<typeof originGuard>,
  options: { method?: string; path?: string; headers?: Headers; user?: { userId: string } },
): unknown {
  const headers = options.headers ?? {};
  const req = {
    method: options.method ?? "GET",
    path: options.path ?? "/api/v1/transactions",
    requestId: "req-1",
    user: options.user,
    get: (name: string) => headers[name],
  };
  let passed: unknown = "not called";
  middleware(req as never, { once: () => {} } as never, ((error?: unknown) => {
    passed = error === undefined ? "next" : error;
  }) as never);
  return passed;
}

function assertRefused(result: unknown, code: string): void {
  assert.ok(result instanceof ApiError, `expected ${code}, got ${String(result)}`);
  assert.equal(result.status, 403);
  assert.equal(result.code, code);
}

const sameOrigin = { Origin: APP_ORIGIN, [REQUIRED_CSRF_HEADER]: "fetch" };

describe("origin guard: non-safe methods (G-1, G-2)", () => {
  const guard = originGuard({ appOrigin: APP_ORIGIN });

  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    it(`allows ${method} from our own origin with the custom header`, () => {
      assert.equal(run(guard, { method, headers: sameOrigin }), "next");
    });

    it(`refuses ${method} from a foreign origin (G-1)`, () => {
      assertRefused(run(guard, { method, headers: { ...sameOrigin, Origin: "http://evil.test" } }), "ORIGIN_REFUSED");
    });

    it(`refuses ${method} with no Origin at all (G-1)`, () => {
      assertRefused(run(guard, { method, headers: { [REQUIRED_CSRF_HEADER]: "fetch" } }), "ORIGIN_REFUSED");
    });

    it(`refuses ${method} with Origin: null (G-3)`, () => {
      assertRefused(run(guard, { method, headers: { ...sameOrigin, Origin: "null" } }), "ORIGIN_REFUSED");
    });

    it(`refuses ${method} without ${REQUIRED_CSRF_HEADER} (G-2)`, () => {
      assertRefused(run(guard, { method, headers: { Origin: APP_ORIGIN } }), "CSRF_REFUSED");
    });
  }

  it("refuses an origin that merely starts with ours", () => {
    assertRefused(
      run(guard, { method: "POST", headers: { ...sameOrigin, Origin: "http://localhost:8080.evil.test" } }),
      "ORIGIN_REFUSED",
    );
  });

  it("applies by prefix, not by a route list, so a later endpoint cannot fall through", () => {
    // /api/rt/v1 has no mutation route today (D-27 R6 drops its rate-limit
    // row), but the rule must already cover one.
    for (const path of ["/api/rt/v1/context-claims", "/api/v2/anything", "/api/whatever/deeper"]) {
      assertRefused(run(guard, { method: "POST", path, headers: { Origin: APP_ORIGIN } }), "CSRF_REFUSED");
    }
  });

  it("leaves non-/api/ paths alone", () => {
    for (const path of ["/", "/index.html", "/assets/app.js"]) {
      assert.equal(run(guard, { method: "POST", path, headers: {} }), "next");
    }
  });

  it("exempts the OIDC callback, which is protected by state, PKCE and nonce", () => {
    const withExempt = originGuard({ appOrigin: APP_ORIGIN, exemptPaths: ["/api/v1/auth/callback"] });
    assert.equal(
      run(withExempt, { method: "GET", path: "/api/v1/auth/callback", headers: { "Sec-Fetch-Site": "cross-site" } }),
      "next",
    );
  });
});

describe("origin guard: safe methods and Fetch Metadata (G-3)", () => {
  const guard = originGuard({ appOrigin: APP_ORIGIN });
  const stream = "/api/rt/v1/observations/stream";

  it("allows a same-origin GET with no Origin and no Sec-Fetch-Site", () => {
    // Browsers commonly omit Origin on a same-origin GET, which is how the
    // fetch-based stream is opened; old browsers omit Sec-Fetch-Site too.
    assert.equal(run(guard, { method: "GET", path: stream, headers: {} }), "next");
  });

  it("allows Sec-Fetch-Site: same-origin and none", () => {
    for (const site of ["same-origin", "none"]) {
      assert.equal(run(guard, { method: "GET", path: stream, headers: { "Sec-Fetch-Site": site } }), "next");
    }
  });

  it("refuses Sec-Fetch-Site: same-site and cross-site on a GET", () => {
    for (const site of ["same-site", "cross-site"]) {
      assertRefused(run(guard, { method: "GET", path: stream, headers: { "Sec-Fetch-Site": site } }), "ORIGIN_REFUSED");
    }
  });

  it("refuses Origin: null on a GET", () => {
    assertRefused(run(guard, { method: "GET", path: stream, headers: { Origin: "null" } }), "ORIGIN_REFUSED");
  });

  it("refuses a foreign Origin on a GET", () => {
    assertRefused(
      run(guard, { method: "GET", path: stream, headers: { Origin: "http://evil.test" } }),
      "ORIGIN_REFUSED",
    );
  });

  it("needs no custom header on a safe method", () => {
    assert.equal(run(guard, { method: "GET", path: stream, headers: { Origin: APP_ORIGIN } }), "next");
  });
});

describe("origin guard: records refusals", () => {
  it("writes an origin_refused or csrf_refused security event, with no header values", () => {
    const security = fakeSecurityLog();
    const guard = originGuard({ appOrigin: APP_ORIGIN, securityLog: security.log });
    run(guard, { method: "POST", headers: { Origin: "http://evil.test", [REQUIRED_CSRF_HEADER]: "x" } });
    run(guard, { method: "POST", headers: { Origin: APP_ORIGIN } });
    assert.deepEqual(security.actions(), ["origin_refused", "csrf_refused"]);
    assert.ok(!JSON.stringify(security.events).includes("evil.test"), "the refused origin is not recorded verbatim");
  });

  it("records an unrecognised Sec-Fetch-Site without echoing it", () => {
    const security = fakeSecurityLog();
    const guard = originGuard({ appOrigin: APP_ORIGIN, securityLog: security.log });
    run(guard, { method: "GET", headers: { "Sec-Fetch-Site": "<script>" } });
    assert.deepEqual(security.actions(), ["origin_refused"]);
    assert.ok(!JSON.stringify(security.events).includes("<script>"));
  });
});

describe("origin guard without a configured origin", () => {
  it("still enforces Fetch Metadata, Origin: null and the custom header", () => {
    const guard = originGuard({ appOrigin: undefined });
    assertRefused(run(guard, { method: "POST", headers: { Origin: APP_ORIGIN } }), "CSRF_REFUSED");
    assertRefused(run(guard, { method: "POST", headers: { Origin: "null" } }), "ORIGIN_REFUSED");
    assertRefused(run(guard, { method: "GET", headers: { "Sec-Fetch-Site": "cross-site" } }), "ORIGIN_REFUSED");
    // With no origin to compare against, a foreign Origin cannot be detected;
    // that is why appOrigin is configured in oidc mode.
    assert.equal(run(guard, { method: "POST", headers: { Origin: "http://other.test", [REQUIRED_CSRF_HEADER]: "x" } }), "next");
  });
});

describe("per-user rate limit (G-4)", () => {
  /** Drives the limiter, returning the error or "next", and settling the response. */
  function call(limiter: ReturnType<typeof rateLimit>, userId: string, settle = true): unknown {
    const listeners: Array<() => void> = [];
    const req = { method: "POST", path: "/api/v1/transactions", requestId: "r", user: { userId }, get: () => undefined };
    const res = { once: (_event: string, listener: () => void) => void listeners.push(listener) };
    let passed: unknown = "not called";
    limiter(req as never, res as never, ((error?: unknown) => {
      passed = error === undefined ? "next" : error;
    }) as never);
    if (settle) for (const listener of listeners) listener();
    return passed;
  }

  it("refuses past the limit with 429 and Retry-After, and lets another user through", () => {
    let at = 0;
    const security = fakeSecurityLog();
    const limiter = rateLimit({ limit: 3, windowMs: 60_000, now: () => at, securityLog: security.log });
    for (let i = 0; i < 3; i += 1) assert.equal(call(limiter, "u-a"), "next", `request ${i}`);

    const refused = call(limiter, "u-a");
    assert.ok(refused instanceof ApiError);
    assert.equal(refused.status, 429);
    assert.equal(refused.code, "RATE_LIMITED");
    assert.equal(refused.headers["Retry-After"], "60");
    assert.deepEqual(security.actions(), ["rate_limited"]);
    assert.equal(security.events[0]!.userId, "u-a");

    // Per user, not global: a second user is unaffected.
    assert.equal(call(limiter, "u-b"), "next");
  });

  it("starts a fresh window once it has passed", () => {
    let at = 0;
    const limiter = rateLimit({ limit: 1, windowMs: 1000, now: () => at });
    assert.equal(call(limiter, "u-a"), "next");
    assert.ok(call(limiter, "u-a") instanceof ApiError);
    at += 1000;
    assert.equal(call(limiter, "u-a"), "next");
  });

  it("limits concurrent requests and releases the slot when the response settles", () => {
    const limiter = rateLimit({ limit: 100, windowMs: 60_000, inFlight: 2 });
    const pending: Array<Array<() => void>> = [];
    /** Starts a request without settling it. */
    const start = () => {
      const listeners: Array<() => void> = [];
      const req = { method: "POST", path: "/api/v1/transactions", requestId: "r", user: { userId: "u-a" }, get: () => undefined };
      const res = { once: (_e: string, l: () => void) => void listeners.push(l) };
      let passed: unknown = "not called";
      limiter(req as never, res as never, ((error?: unknown) => {
        passed = error === undefined ? "next" : error;
      }) as never);
      pending.push(listeners);
      return passed;
    };
    assert.equal(start(), "next");
    assert.equal(start(), "next");
    const third = start();
    assert.ok(third instanceof ApiError);
    assert.equal(third.status, 429);
    // Settle the first; a slot frees up.
    for (const listener of pending[0]!) listener();
    assert.equal(start(), "next");
  });

  it("releases an in-flight slot only once, however many events fire", () => {
    const limiter = rateLimit({ limit: 100, windowMs: 60_000, inFlight: 1 });
    const listeners: Array<() => void> = [];
    const req = { method: "POST", path: "/api/v1/x", requestId: "r", user: { userId: "u-a" }, get: () => undefined };
    const res = { once: (_e: string, l: () => void) => void listeners.push(l) };
    limiter(req as never, res as never, (() => {}) as never);
    // Express fires both "finish" and "close" on a normal response.
    for (const listener of listeners) listener();
    for (const listener of listeners) listener();
    // Only one slot was ever taken, so exactly one is now free.
    assert.equal(call(limiter, "u-a", false), "next");
    assert.ok(call(limiter, "u-a", false) instanceof ApiError);
  });

  it("does nothing without an authenticated user", () => {
    const limiter = rateLimit({ limit: 0, windowMs: 60_000 });
    const req = { method: "POST", path: "/api/v1/x", requestId: "r", get: () => undefined };
    let passed: unknown = "not called";
    limiter(req as never, { once: () => {} } as never, ((error?: unknown) => {
      passed = error === undefined ? "next" : error;
    }) as never);
    assert.equal(passed, "next");
  });
});
