import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { createApp } from "../../src/app.js";
import type { DevUser } from "../../src/config/devAuth.js";
import {
  CLAIM_RATE_LIMIT,
  CLAIM_WINDOW_MS,
  MAX_BODY_BYTES,
  MAX_ITEMS,
  type ContextClaim,
  type ContextClaimStore,
  type OwnedRecord,
  type RequestKind,
} from "../../src/contextClaims/port.js";
import { createPrismaContextClaimStore } from "../../src/contextClaims/store.js";
import { validateClaim } from "../../src/contextClaims/validate.js";
import { newToken, sha256Hex } from "../helpers/devTokens.js";
import { silentLogger } from "../helpers/server.js";

// Phase 3.5-S2: browser-context claims (AD-7 §8, §8.1; AD-11 P-6; AD6-Q3/T-9).
// Authorized in docs/PHASE3_35S2_AUTHORIZATION.md. Synthetic-only, off by
// default, and never able to touch a v0.4 response or a routing record.

const PATH = "/api/rt/v1/context-claims";
const OWNER = "u-analyst-1";
const OTHER = "u-viewer-1";
const RECORD = "11111111-2222-4333-8444-555555555555";
const EVENT = "99999999-8888-4777-8666-555555555555";

const ownerToken = newToken();
const otherToken = newToken();
const users: DevUser[] = [
  { userId: OWNER, email: "analyst@example.test", role: "analyst", tokenSha256: sha256Hex(ownerToken) },
  { userId: OTHER, email: "viewer@example.test", role: "viewer", tokenSha256: sha256Hex(otherToken) },
] as DevUser[];

/** A claim body that passes every check, so each test can break exactly one thing. */
const validBody = (over: Record<string, unknown> = {}) => ({
  request_kind: "transaction",
  record_id: RECORD,
  captured_at: "2026-12-04T09:00:00.000Z",
  items: [{ event_id: EVENT, subject: "GBR->PHL", label: "SIMULATED", freshness: "fresh", age_ms: 1200 }],
  ...over,
});

interface Fake extends ContextClaimStore {
  readonly stored: ContextClaim[];
  reads: Array<[RequestKind, string]>;
}

function fakeStore(options: { record?: OwnedRecord | undefined; conflict?: boolean; throws?: boolean } = {}): Fake {
  const stored: ContextClaim[] = [];
  const reads: Array<[RequestKind, string]> = [];
  // The default record must be INSIDE AD-7 §8.1 step 6's five-minute window, so it is relative to
  // now. It used to be the fixed instant 2026-12-04T09:00:00Z, which made every test that relies on
  // the default pass only during the five minutes after that timestamp and return 422 at any other
  // time of day -- a clock-dependent suite, not a test of the check. A test that wants a record
  // outside the window passes its own.
  const record =
    "record" in options ? options.record : { id: RECORD, createdById: OWNER, createdAt: new Date(Date.now() - 1000) };
  return {
    stored,
    reads,
    async findRecord(kind, recordId) {
      reads.push([kind, recordId]);
      return record !== undefined && record.id === recordId ? record : undefined;
    },
    async insert(claim) {
      if (options.throws === true) throw new Error("storage is down");
      if (options.conflict === true) return false;
      stored.push(claim);
      return true;
    },
  };
}

async function startStack(store: ContextClaimStore | undefined) {
  const app = createApp({
    logger: silentLogger,
    users,
    ...(store === undefined ? {} : { contextClaims: store }),
  });
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url: base + PATH,
    base,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function post(
  url: string,
  options: { token?: string; body?: unknown; raw?: string; contentType?: string } = {},
): Promise<{ status: number; body: Record<string, unknown> | undefined }> {
  const headers: Record<string, string> = { "Content-Type": options.contentType ?? "application/json" };
  if (options.token !== undefined) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: options.raw ?? JSON.stringify(options.body ?? validBody()),
  });
  const text = await res.text();
  let body: Record<string, unknown> | undefined;
  try {
    body = text === "" ? undefined : (JSON.parse(text) as Record<string, unknown>);
  } catch {
    body = undefined;
  }
  return { status: res.status, body };
}

const errorCode = (body: Record<string, unknown> | undefined): unknown =>
  (body?.error as Record<string, unknown> | undefined)?.code;

// ------------------------------------------------- off by default (D-24)

describe("AD-7 §8 context claims: off by default", () => {
  it("is not mounted without a store, so the path is an ordinary 404 and nothing is stored", async () => {
    const stack = await startStack(undefined);
    try {
      const res = await post(stack.url, { token: ownerToken });
      assert.equal(res.status, 404);
      assert.equal(errorCode(res.body), "NOT_FOUND");
    } finally {
      await stack.close();
    }
  });

  it("leaves every v0.4 route reachable when it is mounted (D-24 defaults unchanged)", async () => {
    const stack = await startStack(fakeStore());
    try {
      const res = await fetch(`${stack.base}/api/v1/health/live`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { status: "ok" });
    } finally {
      await stack.close();
    }
  });
});

// ------------------------------------------------- the check order (§8.1)

describe("AD-7 §8.1 check order", () => {
  it("step 1: no token is 401, before the body is looked at at all", async () => {
    const store = fakeStore();
    const stack = await startStack(store);
    try {
      // A body that would fail validation: the 401 must win anyway.
      const res = await post(stack.url, { body: { nonsense: true } });
      assert.equal(res.status, 401);
      assert.deepEqual(store.reads, []);
      assert.deepEqual(store.stored, []);
    } finally {
      await stack.close();
    }
  });

  it("step 5: a closed schema — an unknown field is 422 and nothing is read or stored", async () => {
    const store = fakeStore();
    const stack = await startStack(store);
    try {
      const res = await post(stack.url, { token: ownerToken, body: validBody({ session_id: "s-1" }) });
      assert.equal(res.status, 422);
      assert.equal(errorCode(res.body), "VALIDATION_ERROR");
      assert.deepEqual(store.reads, []);
      assert.deepEqual(store.stored, []);
    } finally {
      await stack.close();
    }
  });

  it("step 6: an unknown record is 404 and stores nothing", async () => {
    const store = fakeStore({ record: undefined });
    const stack = await startStack(store);
    try {
      const res = await post(stack.url, { token: ownerToken });
      assert.equal(res.status, 404);
      assert.equal(errorCode(res.body), "NOT_FOUND");
      assert.deepEqual(store.stored, []);
    } finally {
      await stack.close();
    }
  });

  it("step 6: a non-owner is 403 and stores nothing, though v0.4 would let them READ the record", async () => {
    const store = fakeStore();
    const stack = await startStack(store);
    try {
      const res = await post(stack.url, { token: otherToken });
      assert.equal(res.status, 403);
      assert.equal(errorCode(res.body), "FORBIDDEN");
      assert.deepEqual(store.stored, []);
    } finally {
      await stack.close();
    }
  });

  it("step 6: ownership is decided from the record id only, never from a client-supplied correlation string", async () => {
    const store = fakeStore();
    const stack = await startStack(store);
    try {
      const res = await post(stack.url, { token: ownerToken });
      assert.equal(res.status, 204);
      // The lookup used exactly the record_id, and the stored row carries the
      // authenticated user — not anything the client sent.
      assert.deepEqual(store.reads, [["transaction", RECORD]]);
      assert.equal(store.stored[0]?.userId, OWNER);
      assert.equal(store.stored[0]?.recordId, RECORD);
    } finally {
      await stack.close();
    }
  });

  it("step 6: a record older than the five-minute window is 422", async () => {
    const old = new Date(Date.now() - CLAIM_WINDOW_MS - 1000);
    const store = fakeStore({ record: { id: RECORD, createdById: OWNER, createdAt: old } });
    const stack = await startStack(store);
    try {
      const res = await post(stack.url, { token: ownerToken });
      assert.equal(res.status, 422);
      assert.match(JSON.stringify(res.body), /five-minute claim window/);
      assert.deepEqual(store.stored, []);
    } finally {
      await stack.close();
    }
  });

  it("step 6: a record inside the window is accepted", async () => {
    const recent = new Date(Date.now() - 1000);
    const store = fakeStore({ record: { id: RECORD, createdById: OWNER, createdAt: recent } });
    const stack = await startStack(store);
    try {
      assert.equal((await post(stack.url, { token: ownerToken })).status, 204);
      assert.equal(store.stored.length, 1);
    } finally {
      await stack.close();
    }
  });

  it("step 7: a second claim for the same record is 409, as the unique constraint reports it", async () => {
    const store = fakeStore({ conflict: true });
    const stack = await startStack(store);
    try {
      const res = await post(stack.url, { token: ownerToken });
      assert.equal(res.status, 409);
      assert.equal(errorCode(res.body), "CLAIM_EXISTS");
    } finally {
      await stack.close();
    }
  });

  it("a storage fault is a 500 with no detail leaked, and never a silent success", async () => {
    const stack = await startStack(fakeStore({ throws: true }));
    try {
      const res = await post(stack.url, { token: ownerToken });
      assert.equal(res.status, 500);
      assert.equal(errorCode(res.body), "INTERNAL_ERROR");
      assert.doesNotMatch(JSON.stringify(res.body), /storage is down/);
    } finally {
      await stack.close();
    }
  });

  it("stores a comparison claim against the comparison table", async () => {
    const store = fakeStore();
    const stack = await startStack(store);
    try {
      const res = await post(stack.url, { token: ownerToken, body: validBody({ request_kind: "comparison" }) });
      assert.equal(res.status, 204);
      assert.deepEqual(store.reads, [["comparison", RECORD]]);
      assert.equal(store.stored[0]?.requestKind, "comparison");
    } finally {
      await stack.close();
    }
  });
});

// ------------------------------------------------- bounds and the allowlist

describe("AD-7 §8 bounds and allowlist", () => {
  it(`rejects a body over ${MAX_BODY_BYTES} bytes before it is parsed`, async () => {
    const store = fakeStore();
    const stack = await startStack(store);
    try {
      // Valid JSON, but far past 8 KiB.
      const raw = JSON.stringify(validBody({ captured_at: `2026-12-04T09:00:00.000Z${"x".repeat(MAX_BODY_BYTES)}` }));
      assert.ok(raw.length > MAX_BODY_BYTES);
      const res = await post(stack.url, { token: ownerToken, raw });
      assert.equal(res.status, 400);
      assert.equal(errorCode(res.body), "MALFORMED_REQUEST");
      assert.deepEqual(store.stored, []);
    } finally {
      await stack.close();
    }
  });

  it(`accepts ${MAX_ITEMS} items and rejects one more`, () => {
    const item = { event_id: null, subject: "s", label: "SIMULATED", freshness: "stale", age_ms: 7000 };
    const ok = validateClaim(validBody({ items: Array.from({ length: MAX_ITEMS }, () => item) }));
    assert.equal(ok.ok, true);
    const tooMany = validateClaim(validBody({ items: Array.from({ length: MAX_ITEMS + 1 }, () => item) }));
    assert.equal(tooMany.ok, false);
    assert.ok(!tooMany.ok && tooMany.errors.some((e) => e.includes(`at most ${MAX_ITEMS}`)));
  });

  it("never accepts a token, cookie, session id, amount, URL or user text, because the schema is closed", () => {
    for (const field of [
      "token",
      "access_token",
      "cookie",
      "session_id",
      "amount_usd",
      "url",
      "note",
      "request_id",
      "requestId",
      "trust_level",
      "received_at",
      "user_id",
    ]) {
      const result = validateClaim(validBody({ [field]: "anything" }));
      assert.equal(result.ok, false, field);
      assert.ok(!result.ok && result.errors.some((e) => e.includes(`unknown field "${field}"`)), field);
    }
  });

  it("rejects an unknown field inside an item too", () => {
    const result = validateClaim(
      validBody({ items: [{ event_id: null, subject: "s", label: "l", freshness: "fresh", age_ms: 0, token: "t" }] }),
    );
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.errors.some((e) => e.includes('items[0]: unknown field "token"')));
  });

  it("the server sets trustLevel and the user; the client cannot choose either", async () => {
    const store = fakeStore();
    const stack = await startStack(store);
    try {
      assert.equal((await post(stack.url, { token: ownerToken })).status, 204);
      const claim = store.stored[0]!;
      assert.equal(claim.userId, OWNER);
      // trustLevel and receivedAt are column defaults, so the claim handed to
      // the store carries neither: there is no field for a client to set.
      assert.equal("trustLevel" in claim, false);
      assert.equal("receivedAt" in claim, false);
    } finally {
      await stack.close();
    }
  });

  it("validates each closed field: kind, record id, timestamp, freshness and age", () => {
    const bad: Array<[string, Record<string, unknown>]> = [
      ["request_kind", validBody({ request_kind: "routing" })],
      ["record_id", validBody({ record_id: "not-a-uuid" })],
      ["record_id", validBody({ record_id: 17 })],
      ["captured_at", validBody({ captured_at: "the other day" })],
      ["items", validBody({ items: "none" })],
      ["freshness", validBody({ items: [{ event_id: null, subject: "s", label: "l", freshness: "live", age_ms: 0 }] })],
      ["age_ms", validBody({ items: [{ event_id: null, subject: "s", label: "l", freshness: "fresh", age_ms: -1 }] })],
      ["age_ms", validBody({ items: [{ event_id: null, subject: "s", label: "l", freshness: "fresh", age_ms: 1.5 }] })],
      ["event_id", validBody({ items: [{ event_id: "nope", subject: "s", label: "l", freshness: "fresh", age_ms: 0 }] })],
    ];
    for (const [field, body] of bad) {
      const result = validateClaim(body);
      assert.equal(result.ok, false, field);
      assert.ok(!result.ok && result.errors.some((e) => e.includes(field)), `${field}: ${JSON.stringify(result)}`);
    }
  });

  it("accepts a null event_id, which is how a displayed value with no observation is reported", () => {
    const result = validateClaim(
      validBody({ items: [{ event_id: null, subject: "s", label: "SIMULATED", freshness: "unavailable", age_ms: 0 }] }),
    );
    assert.equal(result.ok, true);
    assert.ok(result.ok && result.claim.items[0]?.event_id === null);
  });

  it("requires event_id to be present, so a missing key is not silently a null", () => {
    const result = validateClaim(
      validBody({ items: [{ subject: "s", label: "l", freshness: "fresh", age_ms: 0 }] }),
    );
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.errors.some((e) => e.includes("event_id")));
  });
});

// ------------------------------------------------- AD-10: the guards hold

describe("AD-10: the existing guards cover this path unchanged", () => {
  it("under dev auth the endpoint needs a bearer token, and a bad one is 401", async () => {
    const stack = await startStack(fakeStore());
    try {
      assert.equal((await post(stack.url, { token: "wrong" })).status, 401);
    } finally {
      await stack.close();
    }
  });

  it("a non-JSON content type is refused before the body is read", async () => {
    const store = fakeStore();
    const stack = await startStack(store);
    try {
      const res = await post(stack.url, { token: ownerToken, contentType: "text/plain", raw: "request_kind=x" });
      assert.equal(res.status, 400);
      assert.equal(errorCode(res.body), "MALFORMED_REQUEST");
      assert.deepEqual(store.stored, []);
    } finally {
      await stack.close();
    }
  });

  it("GET on the path is not registered as a read-back: the claim is write-only", async () => {
    const stack = await startStack(fakeStore());
    try {
      const res = await fetch(stack.url, { headers: { Authorization: `Bearer ${ownerToken}` } });
      assert.ok(res.status === 404 || res.status === 405, `got ${res.status}`);
    } finally {
      await stack.close();
    }
  });

  it("the per-user limit is AD-10 §5.3's 30 a minute", () => {
    assert.equal(CLAIM_RATE_LIMIT, 30);
  });
});

// ------------------------------------------------- the P-6 constraint

describe("AD-11 P-6: the duplicate is decided by the insert's own count, not by an error shape", () => {
  // This was a real defect, found by e2e/p3_context_claim_role.py against a live stack: with
  // INSERT-only privileges the store must use `createMany`, and `createMany` does not report the
  // unique violation in the P2002 shape `create` does -- so sniffing the error metadata turned a
  // genuine duplicate into a 500 instead of the 409. The store now asks the database and reads the
  // count, so there is no error shape to get wrong.
  const claim = {
    requestKind: "transaction" as const,
    recordId: RECORD,
    capturedAt: new Date("2026-12-04T09:00:00.000Z"),
    userId: OWNER,
    items: [{ event_id: EVENT, subject: "GBR->PHL", label: "SIMULATED", freshness: "fresh" as const, age_ms: 1200 }],
  };

  /** A Prisma double that records the call and returns the count it was given. */
  function store(count: number) {
    const calls: Record<string, unknown>[] = [];
    const prisma = {
      contextClaim: {
        createMany: async (args: Record<string, unknown>) => {
          calls.push(args);
          return { count };
        },
      },
    } as unknown as Parameters<typeof createPrismaContextClaimStore>[0];
    return { store: createPrismaContextClaimStore(prisma), calls };
  }

  it("reports a stored claim when one row was inserted", async () => {
    const { store: s, calls } = store(1);
    assert.equal(await s.insert(claim), true);
    assert.equal(calls.length, 1);
    // ON CONFLICT DO NOTHING is what makes the count meaningful.
    assert.equal((calls[0] as { skipDuplicates?: boolean }).skipDuplicates, true);
  });

  it("reports the duplicate -- the 409 -- when no row was inserted", async () => {
    const { store: s } = store(0);
    assert.equal(await s.insert(claim), false);
  });

  it("never invents the server-set columns: trustLevel and receivedAt are left to their defaults", async () => {
    const { store: s, calls } = store(1);
    await s.insert(claim);
    const data = (calls[0] as { data: Record<string, unknown> }).data;
    assert.deepEqual(Object.keys(data).sort(), ["capturedAt", "id", "items", "recordId", "requestKind", "userId"]);
    assert.equal(data.requestKind, "transaction");
    assert.equal(data.recordId, RECORD);
    assert.equal(data.userId, OWNER);
  });

  it("lets a real database fault surface, rather than reporting it as a duplicate", async () => {
    const prisma = {
      contextClaim: { createMany: async () => { throw new Error("connection reset"); } },
    } as unknown as Parameters<typeof createPrismaContextClaimStore>[0];
    await assert.rejects(createPrismaContextClaimStore(prisma).insert(claim), /connection reset/);
  });
});

// ------------------------------------------------- AD-6 T-9

// The property this whole slice exists to establish (AD-6 §6.1, AD6-Q3): a
// context claim is captured AFTER a finalized v0.4 response, so with the claim
// recorded, absent or failing, the engine request, the response body and the
// decision_id are identical. A claim that fails is a gap, never an error the
// routing path can see.
describe("AD-6 T-9: a context claim never changes routing", () => {
  it("engine requests, response bodies and decision_ids are identical whether the claim is recorded, absent or failing", async () => {
    const { createInferenceClient } = await import("../../src/inferenceClient/client.js");
    const { startServer } = await import("../helpers/server.js");
    const { engineRouteResponse, requestBody } = await import("../helpers/transactions.js");
    // Relative to now, for the same reason as fakeStore's default: a fixed instant puts the record
    // outside AD-7 §8.1 step 6's five-minute window at every other time of day.
    const saved = { id: RECORD, createdAt: new Date(Date.now() - 1000) };

    async function run(mode: "recorded" | "absent" | "failing") {
      const engineRequests: unknown[] = [];
      const persisted: unknown[] = [];
      const store =
        mode === "absent" ? undefined : mode === "failing" ? fakeStore({ throws: true }) : fakeStore({ record: { ...saved, createdById: OWNER } });
      const app = createApp({
        logger: silentLogger,
        users,
        inferenceClient: createInferenceClient(
          { url: "http://inference.invalid", mode: "mock", timeoutMs: 1000 },
          {
            logger: silentLogger,
            mockHandler: (request) => {
              // requestId is a per-request correlation string, generated fresh
              // for every HTTP request, so it differs between runs by design
              // and is normalized exactly as the AD-6 T-1 test does. It is
              // never an identifier for ownership (AD-7 §8.1).
              engineRequests.push({ ...(request as object), requestId: "<generated>" });
              return { status: 200, body: engineRouteResponse() };
            },
          },
        ),
        transactionPersistence: {
          async userExists() {
            return true;
          },
          async saveRouted(input) {
            persisted.push({ ...input, requestId: "<generated>" });
            return saved;
          },
          async saveFailed() {
            return saved;
          },
        },
        ...(store === undefined ? {} : { contextClaims: store }),
      });
      const server = await startServer(app);
      try {
        const routing = await fetch(`${server.baseUrl}/api/v1/transactions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${ownerToken}` },
          body: JSON.stringify(requestBody()),
        });
        const body = await routing.text();

        // Now attach the claim, exactly as the browser would after the 201.
        const claim = await post(`${server.baseUrl}${PATH}`, { token: ownerToken });

        return {
          status: routing.status,
          body,
          // The decision_id as it reached persistence: the fake store above
          // replaces the layer that would build it into the 201 body.
          decisionId: (persisted[0] as { engineResponse?: { decision_id?: unknown } } | undefined)?.engineResponse
            ?.decision_id,
          engineRequests,
          persisted,
          claimStatus: claim.status,
        };
      } finally {
        await server.close();
      }
    }

    const recorded = await run("recorded");
    const absent = await run("absent");
    const failing = await run("failing");

    // The claim really did take each of its three paths, so the comparison
    // below is not vacuous.
    assert.equal(recorded.claimStatus, 204);
    assert.equal(absent.claimStatus, 404, "with no store the path is not mounted");
    assert.equal(failing.claimStatus, 500);

    assert.equal(recorded.status, 201);
    assert.equal(recorded.decisionId, "sha256:9f2c");
    for (const [name, other] of [
      ["absent", absent],
      ["failing", failing],
    ] as const) {
      assert.equal(other.status, recorded.status, name);
      assert.equal(other.body, recorded.body, name);
      assert.equal(other.decisionId, recorded.decisionId, name);
      assert.deepEqual(other.engineRequests, recorded.engineRequests, name);
      assert.deepEqual(other.persisted, recorded.persisted, name);
    }
  });
});

// ------------------------------------------------- AD-10 under oidc

// The guards and the per-user limit are mounted only under AUTH_MODE=oidc
// (D-27 §3: a bearer token is not sent automatically, so in dev mode they
// would add nothing). These exercise them for real on this path.
describe("AD-10 under oidc: Origin, CSRF and the 30/min limit on /api/rt/v1", () => {
  const APP_ORIGIN = "http://127.0.0.1:1";
  const CSRF = { "X-Requested-With": "fetch", Origin: APP_ORIGIN };

  async function oidcStack(store: ContextClaimStore) {
    const { createSessionAuth, SESSION_COOKIE } = await import("../../src/auth/session.js");
    const { ANALYST, VIEWER, fakeSecurityLog, fakeStore } = await import("../helpers/sessions.js");
    const { startServer } = await import("../helpers/server.js");
    const sessions = createSessionAuth({ store: fakeStore([ANALYST, VIEWER]), securityLog: fakeSecurityLog().log });
    const setCookie = await sessions.issue({
      userId: ANALYST.userId,
      idpIssuer: "https://idp.test",
      idpSubject: "sub-1",
      secure: false,
    });
    const id = /cbdc_session=([^;]+)/.exec(setCookie)![1]!;
    const app = createApp({
      logger: silentLogger,
      auth: { mode: "oidc", authenticate: sessions.middleware },
      appOrigin: APP_ORIGIN,
      contextClaims: store,
    });
    const server = await startServer(app);
    return { ...server, cookie: `${SESSION_COOKIE}=${id}`, userId: ANALYST.userId };
  }

  /** The record is owned by the session's user, so only the guards can refuse. */
  const ownedBy = (userId: string) =>
    fakeStore({ record: { id: RECORD, createdById: userId, createdAt: new Date() } });

  it("refuses a cross-origin POST before the body is read", async () => {
    const store = ownedBy("placeholder");
    const stack = await oidcStack(store);
    try {
      const res = await fetch(`${stack.baseUrl}${PATH}`, {
        method: "POST",
        headers: { ...CSRF, Origin: "http://evil.test", "Content-Type": "application/json", Cookie: stack.cookie },
        body: JSON.stringify(validBody()),
      });
      assert.equal(res.status, 403);
      assert.equal(errorCode((await res.json()) as Record<string, unknown>), "ORIGIN_REFUSED");
      assert.deepEqual(store.reads, [], "the body was read despite a foreign Origin");
    } finally {
      await stack.close();
    }
  });

  it("refuses a POST with no custom header, which a cross-site form cannot set", async () => {
    const store = ownedBy("placeholder");
    const stack = await oidcStack(store);
    try {
      const res = await fetch(`${stack.baseUrl}${PATH}`, {
        method: "POST",
        headers: { Origin: APP_ORIGIN, "Content-Type": "application/json", Cookie: stack.cookie },
        body: JSON.stringify(validBody()),
      });
      assert.equal(res.status, 403);
      assert.equal(errorCode((await res.json()) as Record<string, unknown>), "CSRF_REFUSED");
      assert.deepEqual(store.reads, []);
    } finally {
      await stack.close();
    }
  });

  it(`returns 429 past ${CLAIM_RATE_LIMIT} claims a minute, with Retry-After`, async () => {
    const stack = await oidcStack(ownedBy("x"));
    try {
      const send = () =>
        fetch(`${stack.baseUrl}${PATH}`, {
          method: "POST",
          headers: { ...CSRF, "Content-Type": "application/json", Cookie: stack.cookie },
          body: JSON.stringify(validBody()),
        });
      // The record is owned by someone else, so each of these is a 403: the
      // limiter runs BEFORE ownership, which is what is being measured.
      for (let i = 0; i < CLAIM_RATE_LIMIT; i += 1) {
        assert.equal((await send()).status, 403, `request ${i + 1} should have passed the limiter`);
      }
      const limited = await send();
      assert.equal(limited.status, 429);
      assert.equal(errorCode((await limited.json()) as Record<string, unknown>), "RATE_LIMITED");
      assert.ok(Number(limited.headers.get("Retry-After")) >= 1);
    } finally {
      await stack.close();
    }
  });

  it("accepts the owner's own claim through the full guard chain", async () => {
    const { ANALYST } = await import("../helpers/sessions.js");
    // Owned by the session's user, so nothing but a guard could refuse it.
    const store = ownedBy(ANALYST.userId);
    const stack = await oidcStack(store);
    try {
      const res = await fetch(`${stack.baseUrl}${PATH}`, {
        method: "POST",
        headers: { ...CSRF, "Content-Type": "application/json", Cookie: stack.cookie },
        body: JSON.stringify(validBody()),
      });
      assert.equal(res.status, 204);
      assert.equal(store.stored.length, 1);
      assert.equal(store.stored[0]?.userId, ANALYST.userId);
    } finally {
      await stack.close();
    }
  });
});
