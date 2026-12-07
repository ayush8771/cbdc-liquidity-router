import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Configuration, type AuthorizationCodeGrantChecks, type IDToken } from "openid-client";
import { createOidcAuth, FLOW_COOKIE, FLOW_TTL_MS } from "../../src/auth/oidc.js";
import { createSessionAuth, SESSION_COOKIE } from "../../src/auth/session.js";
import type { OidcAuthConfig } from "../../src/config/config.js";
import { ApiError } from "../../src/middleware/errors.js";
import { ANALYST, fakeSecurityLog, fakeStore } from "../helpers/sessions.js";
import { silentLogger } from "../helpers/server.js";

// The OIDC authorization code flow (contract v0.5 §3; AD10-D3 with D-27
// correction C2). D-27 §6 tests O-1 to O-6.
//
// `exchange` stands in for `openid-client`'s authorizationCodeGrant, so these
// tests assert WHICH checks are handed to the vetted library and how each
// refusal is classified and recorded. The cryptographic verification itself —
// signature, issuer, audience, expiry — is the library's, and is exercised
// only against a live identity provider, which these tests do not start.

const CONFIG: OidcAuthConfig = {
  mode: "oidc",
  issuerUrl: "http://keycloak:8080/realms/cbdc",
  clientId: "cbdc-backend",
  clientSecret: "client-secret",
  redirectUri: "http://localhost:8080/api/v1/auth/callback",
  userIdClaim: "preferred_username",
  allowInsecureIssuer: true,
  metadataUrl: undefined,
};

/**
 * A minimal Express response double. `finished` resolves as soon as the
 * handler sends something, so no test has to poll or race a timer.
 */
function fakeResponse() {
  const headers = new Map<string, string | string[]>();
  const state: { status?: number; location?: string } = {};
  let end: () => void;
  const finished = new Promise<void>((resolve) => (end = resolve));
  return {
    headers,
    state,
    finished,
    setCookies: () => {
      const value = headers.get("Set-Cookie");
      return value === undefined ? [] : Array.isArray(value) ? value : [String(value)];
    },
    res: {
      getHeader: (name: string) => headers.get(name),
      setHeader: (name: string, value: string | string[]) => void headers.set(name, value),
      redirect: (status: number, location: string) => {
        state.status = status;
        state.location = location;
        end();
      },
      status: (code: number) => {
        state.status = code;
        return { end: () => end() };
      },
    },
  };
}

function fakeRequest(options: { url?: string; cookie?: string } = {}) {
  return {
    requestId: "req-1",
    originalUrl: options.url ?? "/api/v1/auth/callback?code=the-code&state=the-state",
    protocol: "http",
    get: (name: string) => (name === "Cookie" ? options.cookie : undefined),
  };
}

interface Harness {
  auth: ReturnType<typeof createOidcAuth>;
  security: ReturnType<typeof fakeSecurityLog>;
  store: ReturnType<typeof fakeStore>;
  checks: AuthorizationCodeGrantChecks[];
  /** Starts a login and returns the flow cookie the browser would hold. */
  startLogin(): Promise<{ flowCookie: string; location: string }>;
  callback(options: { cookie?: string; url?: string }): Promise<{
    error?: unknown;
    status?: number;
    location?: string;
    setCookies: string[];
  }>;
}

function harness(
  overrides: {
    claims?: Partial<IDToken> | null;
    exchangeError?: Error;
    users?: typeof ANALYST[];
    now?: () => number;
    config?: Partial<OidcAuthConfig>;
    maxFlows?: number;
  } = {},
): Harness {
  const store = fakeStore(overrides.users ?? [ANALYST]);
  const security = fakeSecurityLog();
  const sessions = createSessionAuth({ store, securityLog: security.log });
  const checks: AuthorizationCodeGrantChecks[] = [];
  const auth = createOidcAuth({
    config: { ...CONFIG, ...overrides.config },
    sessions,
    securityLog: security.log,
    logger: silentLogger,
    now: overrides.now,
    maxFlows: overrides.maxFlows,
    // A real Configuration built from fixed metadata, so the authorization URL
    // is built by the library exactly as in production. No network: discovery
    // is replaced, and `exchange` replaces the only other call that would make
    // a request.
    discover: async () =>
      new Configuration(
        {
          issuer: CONFIG.issuerUrl,
          authorization_endpoint: `${CONFIG.issuerUrl}/protocol/openid-connect/auth`,
          token_endpoint: `${CONFIG.issuerUrl}/protocol/openid-connect/token`,
          jwks_uri: `${CONFIG.issuerUrl}/protocol/openid-connect/certs`,
        },
        CONFIG.clientId,
        CONFIG.clientSecret,
      ),
    exchange: async (_configuration, _url, given) => {
      checks.push(given);
      if (overrides.exchangeError !== undefined) throw overrides.exchangeError;
      return {
        claims: () =>
          overrides.claims === null
            ? undefined
            : ({
                iss: CONFIG.issuerUrl,
                sub: "idp-subject-1",
                aud: CONFIG.clientId,
                nonce: given.expectedNonce,
                preferred_username: ANALYST.userId,
                ...overrides.claims,
              } as IDToken),
      };
    },
  });

  return {
    auth,
    security,
    store,
    checks,
    async startLogin() {
      const { res, state, setCookies, finished } = fakeResponse();
      const failed = new Promise<never>((_resolve, reject) => {
        auth.login(fakeRequest() as never, res as never, ((error?: unknown) => reject(error)) as never);
      });
      await Promise.race([finished, failed]);
      const flowCookie = setCookies().find((c) => c.startsWith(`${FLOW_COOKIE}=`))!;
      return { flowCookie, location: state.location! };
    },
    async callback({ cookie, url }) {
      const { res, state, setCookies, finished } = fakeResponse();
      const nexted = new Promise<unknown>((resolve) => {
        auth.callback(fakeRequest({ cookie, url }) as never, res as never, ((e?: unknown) => resolve(e)) as never);
      });
      const error = await Promise.race([nexted, finished.then(() => undefined)]);
      return { error, status: state.status, location: state.location, setCookies: setCookies() };
    },
  };
}

/** The flow id out of a Set-Cookie value, as a Cookie header. */
function asCookie(setCookie: string): string {
  return setCookie.split(";")[0]!;
}

describe("login start (O-1)", () => {
  it("redirects with PKCE S256, state and nonce, and keeps the secrets server-side", async () => {
    const h = harness();
    const { flowCookie, location } = await h.startLogin();
    const url = new URL(location);
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.ok(url.searchParams.get("code_challenge"));
    assert.ok(url.searchParams.get("state"));
    assert.ok(url.searchParams.get("nonce"));
    assert.equal(url.searchParams.get("redirect_uri"), CONFIG.redirectUri);
    assert.match(url.searchParams.get("scope")!, /\bopenid\b/);

    // The verifier never leaves the server: the authorization request carries
    // only the challenge, and the cookie carries only an opaque flow id.
    const verifierLike = /[A-Za-z0-9_-]{43,}/;
    assert.ok(!location.includes("code_verifier"));
    const flowId = asCookie(flowCookie).split("=")[1]!;
    assert.match(flowId, verifierLike);
    assert.notEqual(flowId, url.searchParams.get("state"));
    assert.notEqual(flowId, url.searchParams.get("nonce"));

    // The flow cookie is HttpOnly, scoped to the auth paths, and short-lived.
    assert.ok(flowCookie.includes("HttpOnly"));
    assert.ok(flowCookie.includes("Path=/api/v1/auth"));
    assert.ok(flowCookie.includes(`Max-Age=${FLOW_TTL_MS / 1000}`));
  });

  it("hands all three checks to the library, matching what it sent the IdP", async () => {
    const h = harness();
    const { flowCookie, location } = await h.startLogin();
    await h.callback({ cookie: asCookie(flowCookie) });
    assert.equal(h.checks.length, 1);
    const given = h.checks[0]!;
    // C2: none of the three may be absent when the token request is made.
    assert.ok(given.pkceCodeVerifier);
    assert.equal(given.expectedState, new URL(location).searchParams.get("state"));
    assert.equal(given.expectedNonce, new URL(location).searchParams.get("nonce"));
  });

  it("at the in-flight cap refuses the new attempt and keeps the existing ones usable", async () => {
    const h = harness({ maxFlows: 2 });
    const first = await h.startLogin();
    await h.startLogin();

    // The cap is reached: a further start is refused with a 503 carrying
    // Retry-After, rather than silently evicting someone else's attempt.
    await assert.rejects(
      h.startLogin(),
      (error: unknown) =>
        error instanceof ApiError && error.status === 503 && error.headers?.["Retry-After"] === "5",
    );
    assert.ok(h.security.events.some((e) => e.action === "rate_limited" && e.outcome === "refused"));

    // The decisive part: the FIRST attempt, which the old eviction would have
    // dropped as the oldest, still completes. A flood denies only itself.
    const done = await h.callback({ cookie: asCookie(first.flowCookie) });
    assert.equal(done.status, 302);
  });
});

describe("callback refusals (O-2 to O-5)", () => {
  it("refuses a callback with no flow cookie (O-2)", async () => {
    const h = harness();
    await h.startLogin();
    const result = await h.callback({});
    assert.ok(result.error instanceof ApiError);
    assert.equal(result.error.status, 403);
    assert.equal(result.error.code, "LOGIN_REFUSED");
    assert.deepEqual(h.security.actions(), ["login_refused_state"]);
    // No token request was made at all.
    assert.equal(h.checks.length, 0);
    assert.equal(h.store.rows.size, 0);
  });

  it("refuses an unknown flow id, and never says which check failed (O-2)", async () => {
    const h = harness();
    await h.startLogin();
    const result = await h.callback({ cookie: `${FLOW_COOKIE}=not-a-real-flow` });
    assert.ok(result.error instanceof ApiError);
    assert.equal(result.error.message, "Sign-in could not be completed. Start again.");
    assert.deepEqual(h.security.actions(), ["login_refused_replay"]);
  });

  it("refuses a state the library rejects, and records it as a state refusal (O-2)", async () => {
    const h = harness({ exchangeError: new Error("unexpected state parameter value") });
    const { flowCookie } = await h.startLogin();
    const result = await h.callback({ cookie: asCookie(flowCookie) });
    assert.ok(result.error instanceof ApiError);
    assert.equal(result.error.status, 403);
    assert.deepEqual(h.security.actions(), ["login_refused_state"]);
    assert.equal(h.store.rows.size, 0, "no session is issued");
  });

  it("refuses a nonce the library rejects (O-3)", async () => {
    const h = harness({ exchangeError: new Error("unexpected ID Token nonce claim value") });
    const { flowCookie } = await h.startLogin();
    await h.callback({ cookie: asCookie(flowCookie) });
    assert.deepEqual(h.security.actions(), ["login_refused_nonce"]);
  });

  it("refuses a nonce that does not match the flow, even if the library passed it (O-3)", async () => {
    // Belt and braces: the module re-compares the claim itself, so a change to
    // the library's defaults cannot silently drop the check.
    const h = harness({ claims: { nonce: "someone-elses-nonce" } });
    const { flowCookie } = await h.startLogin();
    const result = await h.callback({ cookie: asCookie(flowCookie) });
    assert.ok(result.error instanceof ApiError);
    assert.deepEqual(h.security.actions(), ["login_refused_nonce"]);
    assert.equal(h.store.rows.size, 0);
  });

  it("refuses a response with no id_token (O-3)", async () => {
    const h = harness({ claims: null });
    const { flowCookie } = await h.startLogin();
    const result = await h.callback({ cookie: asCookie(flowCookie) });
    assert.ok(result.error instanceof ApiError);
    assert.deepEqual(h.security.actions(), ["login_refused_nonce"]);
  });

  it("refuses when the PKCE exchange fails (O-4)", async () => {
    const h = harness({ exchangeError: new Error("invalid_grant: PKCE verification failed") });
    const { flowCookie } = await h.startLogin();
    await h.callback({ cookie: asCookie(flowCookie) });
    assert.deepEqual(h.security.actions(), ["login_refused_pkce"]);
  });

  it("refuses a replayed callback: the flow is consumed on first use (O-5)", async () => {
    const h = harness();
    const { flowCookie } = await h.startLogin();
    const first = await h.callback({ cookie: asCookie(flowCookie) });
    assert.equal(first.error, undefined);
    assert.equal(first.status, 302);

    const replay = await h.callback({ cookie: asCookie(flowCookie) });
    assert.ok(replay.error instanceof ApiError);
    assert.deepEqual(h.security.actions(), ["login", "login_refused_replay"]);
    // Exactly one session exists: the replay issued nothing.
    assert.equal(h.store.rows.size, 1);
  });

  it("refuses an expired flow (O-5)", async () => {
    let at = 1_000_000;
    const h = harness({ now: () => at });
    const { flowCookie } = await h.startLogin();
    at += FLOW_TTL_MS + 1;
    const result = await h.callback({ cookie: asCookie(flowCookie) });
    assert.ok(result.error instanceof ApiError);
    assert.deepEqual(h.security.actions(), ["login_refused_replay"]);
  });

  it("clears the flow cookie on every outcome", async () => {
    for (const broken of [true, false]) {
      const h = harness(broken ? { exchangeError: new Error("invalid_grant") } : {});
      const { flowCookie } = await h.startLogin();
      const result = await h.callback({ cookie: asCookie(flowCookie) });
      const cleared = result.setCookies.find((c) => c.startsWith(`${FLOW_COOKIE}=;`));
      assert.ok(cleared, `flow cookie not cleared (broken=${broken})`);
      assert.ok(cleared.includes("Max-Age=0"));
    }
  });
});

describe("subject mapping (O-6)", () => {
  it("refuses an unmapped subject, records it, and creates no user", async () => {
    const h = harness({ users: [] });
    const { flowCookie } = await h.startLogin();
    const result = await h.callback({ cookie: asCookie(flowCookie) });
    assert.ok(result.error instanceof ApiError);
    assert.equal(result.error.status, 403);
    const event = h.security.events.at(-1)!;
    // D-27 R8: login never creates a User row.
    assert.equal(event.action, "login_refused_unmapped_subject");
    assert.equal(event.outcome, "refused");
    assert.equal(event.idpIssuer, CONFIG.issuerUrl);
    assert.equal(event.idpSubject, "idp-subject-1");
    assert.equal(h.store.users.size, 0);
    assert.equal(h.store.rows.size, 0);
    assert.ok(!h.store.calls.includes("create"));
  });

  it("refuses a missing or blank mapping claim", async () => {
    for (const value of [undefined, "", "   "]) {
      const h = harness({ claims: { preferred_username: value } as Partial<IDToken> });
      const { flowCookie } = await h.startLogin();
      const result = await h.callback({ cookie: asCookie(flowCookie) });
      assert.ok(result.error instanceof ApiError, `claim ${JSON.stringify(value)}`);
      assert.equal(h.security.events.at(-1)!.action, "login_refused_unmapped_subject");
    }
  });

  it("refuses a non-string mapping claim", async () => {
    const h = harness({ claims: { preferred_username: 42 } as unknown as Partial<IDToken> });
    const { flowCookie } = await h.startLogin();
    const result = await h.callback({ cookie: asCookie(flowCookie) });
    assert.ok(result.error instanceof ApiError);
  });

  it("takes the role from the seeded user, never from a claim", async () => {
    const h = harness({ claims: { role: "analyst", roles: ["admin"] } as unknown as Partial<IDToken> });
    h.store.users.set(ANALYST.userId, { ...ANALYST, role: "viewer" });
    const { flowCookie } = await h.startLogin();
    await h.callback({ cookie: asCookie(flowCookie) });
    const row = [...h.store.rows.values()][0]!;
    assert.equal(row.userId, ANALYST.userId);
    // AD10-D18: no IdP-driven authorization and no new roles.
    assert.equal(h.store.users.get(ANALYST.userId)!.role, "viewer");
  });
});

describe("successful login", () => {
  it("issues a session cookie, records the event and redirects locally", async () => {
    const h = harness();
    const { flowCookie } = await h.startLogin();
    const result = await h.callback({ cookie: asCookie(flowCookie) });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 302);
    // A fixed local path, never a target taken from the request.
    assert.equal(result.location, "/");
    const session = result.setCookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!;
    assert.ok(session.includes("HttpOnly"));
    assert.ok(session.includes("SameSite=Lax"));
    assert.equal(h.store.rows.size, 1);
    const row = [...h.store.rows.values()][0]!;
    assert.equal(row.idpIssuer, CONFIG.issuerUrl);
    assert.equal(row.idpSubject, "idp-subject-1");

    const event = h.security.events.at(-1)!;
    assert.equal(event.action, "login");
    assert.equal(event.outcome, "success");
    assert.equal(event.userId, ANALYST.userId);
  });

  it("never puts a code, a cookie or a session id in a security event", async () => {
    const h = harness();
    const { flowCookie } = await h.startLogin();
    await h.callback({ cookie: asCookie(flowCookie), url: "/api/v1/auth/callback?code=secret-code&state=s" });
    const text = JSON.stringify(h.security.events);
    assert.ok(!text.includes("secret-code"));
    assert.ok(!text.includes(asCookie(flowCookie).split("=")[1]!));
  });
});
