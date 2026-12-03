import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ABSOLUTE_TIMEOUT_MS,
  clearedCookieHeader,
  cookieHeader,
  createSessionAuth,
  IDLE_TIMEOUT_MS,
  newSessionId,
  readCookie,
  SESSION_COOKIE,
  sha256Hex,
} from "../../src/auth/session.js";
import { ApiError } from "../../src/middleware/errors.js";
import { ANALYST, fakeSecurityLog, fakeStore } from "../helpers/sessions.js";

// Phase 3.2 cookie sessions (contract v0.5 §2; AD10-D4). D-27 §6 tests
// A-1, A-2, A-3 and A-4.

/** Runs the middleware and returns either the request state or the error. */
async function authenticate(
  auth: ReturnType<typeof createSessionAuth>,
  cookie: string | undefined,
): Promise<{ user?: unknown; session?: { sessionIdSha256: string }; error?: unknown }> {
  const req = {
    requestId: "req-1",
    get: (name: string) => (name === "Cookie" ? cookie : undefined),
  } as unknown as Parameters<typeof auth.middleware>[0];
  return await new Promise((resolve) => {
    auth.middleware(req, {} as never, ((error?: unknown) => {
      if (error !== undefined) resolve({ error });
      else resolve({ user: req.user, session: req.session });
    }) as never);
  });
}

describe("session cookie", () => {
  it("is HttpOnly, SameSite=Lax, Path=/, and Secure only with TLS", () => {
    const insecure = cookieHeader(SESSION_COOKIE, "abc", { secure: false });
    assert.match(insecure, /^cbdc_session=abc; Path=\/; HttpOnly; SameSite=Lax$/);
    // SameSite=Lax, not Strict: the OIDC callback is a cross-site top-level
    // GET and Strict would withhold the cookie on it (contract v0.5 §2).
    assert.doesNotMatch(insecure, /SameSite=Strict/);
    assert.ok(cookieHeader(SESSION_COOKIE, "abc", { secure: true }).includes("; Secure"));
  });

  it("clears with Max-Age=0 and a past Expires", () => {
    const cleared = clearedCookieHeader(SESSION_COOKIE, { secure: false });
    assert.ok(cleared.includes("Max-Age=0"));
    assert.ok(cleared.includes("Expires=Thu, 01 Jan 1970"));
  });

  it("reads one cookie out of several, and ignores a flag-only entry", () => {
    assert.equal(readCookie("a=1; cbdc_session=xyz; b=2", SESSION_COOKIE), "xyz");
    assert.equal(readCookie("  cbdc_session=xyz  ", SESSION_COOKIE), "xyz");
    assert.equal(readCookie("flag; cbdc_session=xyz", SESSION_COOKIE), "xyz");
    assert.equal(readCookie("other=1", SESSION_COOKIE), undefined);
    assert.equal(readCookie("cbdc_session=", SESSION_COOKIE), undefined);
    assert.equal(readCookie(undefined, SESSION_COOKIE), undefined);
    // A cookie whose name merely ends with ours must not match.
    assert.equal(readCookie("xcbdc_session=no", SESSION_COOKIE), undefined);
  });

  it("issues 256 bits of entropy, different every time", () => {
    const ids = new Set(Array.from({ length: 64 }, () => newSessionId()));
    assert.equal(ids.size, 64);
    assert.equal(Buffer.from([...ids][0]!, "base64url").length, 32);
  });
});

describe("session authentication (A-1)", () => {
  it("refuses a missing, unknown or malformed cookie with one message", async () => {
    const store = fakeStore([ANALYST]);
    const auth = createSessionAuth({ store, securityLog: fakeSecurityLog().log });
    for (const cookie of [undefined, "", "other=1", `${SESSION_COOKIE}=nope`]) {
      const result = await authenticate(auth, cookie);
      assert.ok(result.error instanceof ApiError, `cookie ${JSON.stringify(cookie)}`);
      assert.equal(result.error.status, 401);
      assert.equal(result.error.code, "UNAUTHENTICATED");
      assert.equal(result.error.message, "Missing or invalid session.");
    }
  });

  it("accepts a live session and never stores the id itself", async () => {
    const store = fakeStore([ANALYST]);
    const auth = createSessionAuth({ store, securityLog: fakeSecurityLog().log });
    const setCookie = await auth.issue({
      userId: ANALYST.userId,
      idpIssuer: "https://idp.test",
      idpSubject: "sub-1",
      secure: false,
    });
    const id = /cbdc_session=([^;]+)/.exec(setCookie)![1]!;
    // AD-11 Part A §2: the row is keyed by the hash, and the id appears nowhere.
    assert.ok(store.rows.has(sha256Hex(id)));
    assert.ok(!JSON.stringify([...store.rows.values()]).includes(id));

    const result = await authenticate(auth, `${SESSION_COOKIE}=${id}`);
    assert.deepEqual(result.user, ANALYST);
    assert.equal(result.session?.sessionIdSha256, sha256Hex(id));
  });

  it("refuses a session whose user is no longer seeded", async () => {
    const store = fakeStore([ANALYST]);
    const auth = createSessionAuth({ store, securityLog: fakeSecurityLog().log });
    const setCookie = await auth.issue({
      userId: ANALYST.userId,
      idpIssuer: "i",
      idpSubject: "s",
      secure: false,
    });
    const id = /cbdc_session=([^;]+)/.exec(setCookie)![1]!;
    store.users.clear();
    const result = await authenticate(auth, `${SESSION_COOKIE}=${id}`);
    assert.ok(result.error instanceof ApiError);
    assert.equal(result.error.status, 401);
  });
});

describe("session expiry (A-2)", () => {
  const idpIssuer = "https://idp.test";
  const idpSubject = "sub-1";

  /** A session auth whose clock the test moves. */
  function withClock() {
    let at = new Date("2026-12-02T10:00:00.000Z");
    const store = fakeStore([ANALYST]);
    const security = fakeSecurityLog();
    const ended: string[] = [];
    const auth = createSessionAuth({
      store,
      securityLog: security.log,
      now: () => at,
      onSessionEnded: (id) => void ended.push(id),
    });
    return { auth, store, security, ended, advance: (ms: number) => void (at = new Date(at.getTime() + ms)) };
  }

  it("expires on the idle timeout, removes the row and ends the session", async () => {
    const { auth, store, security, ended, advance } = withClock();
    const setCookie = await auth.issue({ userId: ANALYST.userId, idpIssuer, idpSubject, secure: false });
    const id = /cbdc_session=([^;]+)/.exec(setCookie)![1]!;

    advance(IDLE_TIMEOUT_MS - 1000);
    assert.ok((await authenticate(auth, `${SESSION_COOKIE}=${id}`)).user !== undefined, "still live just before");

    advance(IDLE_TIMEOUT_MS);
    const result = await authenticate(auth, `${SESSION_COOKIE}=${id}`);
    assert.ok(result.error instanceof ApiError);
    assert.equal(result.error.status, 401);
    assert.equal(store.rows.size, 0, "the expired row is removed");
    assert.ok(security.actions().includes("session_expired"));
    // AD10-D13: the stream of an expired session closes too.
    assert.deepEqual(ended, [sha256Hex(id)]);
  });

  it("expires on the absolute timeout even while in constant use", async () => {
    const { auth, advance } = withClock();
    const setCookie = await auth.issue({ userId: ANALYST.userId, idpIssuer, idpSubject, secure: false });
    const id = /cbdc_session=([^;]+)/.exec(setCookie)![1]!;
    // Used every 20 minutes, so the idle window never lapses.
    for (let elapsed = 0; elapsed < ABSOLUTE_TIMEOUT_MS - 20 * 60 * 1000; elapsed += 20 * 60 * 1000) {
      advance(20 * 60 * 1000);
      assert.ok((await authenticate(auth, `${SESSION_COOKIE}=${id}`)).user !== undefined, `at ${elapsed}ms`);
    }
    advance(ABSOLUTE_TIMEOUT_MS);
    const result = await authenticate(auth, `${SESSION_COOKIE}=${id}`);
    assert.ok(result.error instanceof ApiError, "the absolute lifetime is never extended");
    assert.equal(result.error.status, 401);
  });

  it("issues a new id on every login, so a fixated id is useless", async () => {
    const { auth } = withClock();
    const ids = new Set<string>();
    for (let i = 0; i < 5; i += 1) {
      const setCookie = await auth.issue({ userId: ANALYST.userId, idpIssuer, idpSubject, secure: false });
      ids.add(/cbdc_session=([^;]+)/.exec(setCookie)![1]!);
    }
    assert.equal(ids.size, 5);
  });

  it("sets expiresAt to createdAt plus the absolute lifetime", async () => {
    const { auth, store } = withClock();
    await auth.issue({ userId: ANALYST.userId, idpIssuer, idpSubject, secure: false });
    const row = [...store.rows.values()][0]!;
    assert.equal(row.expiresAt.getTime() - row.createdAt.getTime(), ABSOLUTE_TIMEOUT_MS);
  });
});

describe("session store failure fails closed (A-3)", () => {
  it("is 503 with Retry-After, never 401 and never a granted request", async () => {
    const store = fakeStore([ANALYST]);
    const auth = createSessionAuth({ store, securityLog: fakeSecurityLog().log });
    const setCookie = await auth.issue({
      userId: ANALYST.userId,
      idpIssuer: "i",
      idpSubject: "s",
      secure: false,
    });
    const id = /cbdc_session=([^;]+)/.exec(setCookie)![1]!;

    store.fail = new Error("connection refused");
    const result = await authenticate(auth, `${SESSION_COOKIE}=${id}`);
    assert.ok(result.error instanceof ApiError);
    assert.equal(result.error.status, 503);
    assert.equal(result.error.code, "SESSION_STORE_UNAVAILABLE");
    assert.equal(result.error.headers["Retry-After"], "2");
    // Not a 401, so it never triggers the client's sign-in handling, and the
    // request is certainly not granted (D-27 C4).
    assert.equal(result.user, undefined);
  });

  it("is 503, not an unmapped user, when only the user lookup fails", async () => {
    const store = fakeStore([ANALYST]);
    const auth = createSessionAuth({ store, securityLog: fakeSecurityLog().log });
    store.fail = new Error("down");
    await assert.rejects(() => auth.findUser(ANALYST.userId), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 503);
      return true;
    });
  });

  it("issuing a session on a failed store is 503, not a cookie for nothing", async () => {
    const store = fakeStore([ANALYST]);
    const auth = createSessionAuth({ store, securityLog: fakeSecurityLog().log });
    store.fail = new Error("down");
    await assert.rejects(
      () => auth.issue({ userId: ANALYST.userId, idpIssuer: "i", idpSubject: "s", secure: false }),
      (error: unknown) => error instanceof ApiError && error.status === 503,
    );
  });

  it("reports not-live when the backstop cannot reach the store, so the stream closes (AD-10 §4.3 item 9)", async () => {
    const store = fakeStore([ANALYST]);
    const auth = createSessionAuth({ store, securityLog: fakeSecurityLog().log });
    store.fail = new Error("down");
    // Cannot confirm, so not live: the stream closes within one backstop
    // interval instead of staying open for the length of the outage. The
    // reconnect gets 503 from the middleware, never 401, so nobody is signed
    // out by a database fault.
    assert.equal(await auth.isLive("a".repeat(64)), false);
  });
});

describe("revocation and the backstop (S-3)", () => {
  it("removes the row, logs the event and ends exactly that session", async () => {
    const store = fakeStore([ANALYST]);
    const security = fakeSecurityLog();
    const ended: string[] = [];
    const auth = createSessionAuth({
      store,
      securityLog: security.log,
      onSessionEnded: (id) => void ended.push(id),
    });
    const first = /cbdc_session=([^;]+)/.exec(
      await auth.issue({ userId: ANALYST.userId, idpIssuer: "i", idpSubject: "s", secure: false }),
    )![1]!;
    const second = /cbdc_session=([^;]+)/.exec(
      await auth.issue({ userId: ANALYST.userId, idpIssuer: "i", idpSubject: "s", secure: false }),
    )![1]!;

    await auth.revoke(sha256Hex(first), "logout");
    assert.deepEqual(ended, [sha256Hex(first)]);
    assert.ok(security.actions().includes("logout"));
    // D-27 C1: the same user's other session is untouched.
    assert.ok(store.rows.has(sha256Hex(second)));
    assert.ok((await authenticate(auth, `${SESSION_COOKIE}=${second}`)).user !== undefined);
    assert.ok((await authenticate(auth, `${SESSION_COOKIE}=${first}`)).error !== undefined);
  });

  it("revoking an already-gone session logs nothing and ends nothing", async () => {
    const store = fakeStore([ANALYST]);
    const security = fakeSecurityLog();
    const ended: string[] = [];
    const auth = createSessionAuth({ store, securityLog: security.log, onSessionEnded: (id) => void ended.push(id) });
    await auth.revoke("b".repeat(64), "session_revoked");
    assert.deepEqual(security.events, []);
    assert.deepEqual(ended, []);
  });

  it("reports a session removed from the store as not live", async () => {
    const store = fakeStore([ANALYST]);
    const auth = createSessionAuth({ store, securityLog: fakeSecurityLog().log });
    const id = /cbdc_session=([^;]+)/.exec(
      await auth.issue({ userId: ANALYST.userId, idpIssuer: "i", idpSubject: "s", secure: false }),
    )![1]!;
    assert.equal(await auth.isLive(sha256Hex(id)), true);
    store.rows.clear();
    assert.equal(await auth.isLive(sha256Hex(id)), false);
  });
});
