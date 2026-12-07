import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { createApp } from "../../src/app.js";
import type { DevUser } from "../../src/config/devTokens.js";
import {
  MAX_QUEUE_LIMIT,
  REVIEWABLE_EVENT_TYPES,
  REVIEW_SECURITY_ACTIONS,
  SecurityLogUnavailableError,
  type Decision,
  type KnowledgeRecord,
  type KnowledgeWrite,
  type QuarantineItem,
  type QueueEntry,
  type ReviewSecurityEvent,
  type ReviewStore,
  type ReviewerIdentity,
} from "../../src/review/port.js";
import {
  OGL_ATTRIBUTION,
  OGL_LICENCE_URL,
  OGL_NON_ENDORSEMENT,
  PAYLOAD_WITHHELD,
  reviewerObservedPayload,
} from "../../src/review/routes.js";
import { evidenceDigest, validateDecision, validateIntake } from "../../src/review/validate.js";
import { newToken, sha256Hex } from "../helpers/devTokens.js";
import { silentLogger } from "../helpers/server.js";

// Phase 3.6-S: the quarantine store and human review queue (AD-12 Part B §6;
// AD-11 P-4, P-5, P-10; AD-1 §2.2 C-11, C-12). Authorized in
// docs/PHASE3_36S_AUTHORIZATION.md and granted by the owner's decisions D-1 to
// D-5 of 4 December 2026.
//
// Synthetic-only, off by default, append-only, and with NO path to the
// knowledge layer: Gate 2 is APPROVED and authorizes NO knowledge write (O-2).
//
// The live PostgreSQL privilege split that makes "append-only" a PRIVILEGE
// rather than a convention is asserted separately, against a real database, by
// `npm run db:roles:verify` over `infra/scripts/db-roles.sql`. The tests here
// are the in-process half: the check order, the role rule, the closed schema
// and the import boundary.

const INTAKE = "/api/rt/v1/review/quarantine";
const QUEUE = "/api/rt/v1/review/queue";
const decisionPath = (eventId: string) => `/api/rt/v1/review/items/${eventId}/decision`;

const EVENT = "11111111-2222-4333-8444-555555555555";
const SUBMITTER = "u-analyst-1";
const REVIEWER = "u-reviewer-1";
const VIEWER = "u-viewer-1";

const submitterToken = newToken();
const reviewerToken = newToken();
const viewerToken = newToken();
const users: DevUser[] = [
  { userId: SUBMITTER, email: "analyst@example.test", role: "analyst", tokenSha256: sha256Hex(submitterToken) },
  { userId: REVIEWER, email: "reviewer@example.test", role: "reviewer", tokenSha256: sha256Hex(reviewerToken) },
  { userId: VIEWER, email: "viewer@example.test", role: "viewer", tokenSha256: sha256Hex(viewerToken) },
] as DevUser[];

/** A complete, valid synthetic announcement, so each test can break one thing. */
const envelope = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema_version: "1.0",
  event_id: EVENT,
  event_type: "announcement",
  usage: "display_only",
  source: {
    source_id: "synthetic.announcements",
    transport: "synthetic",
    source_url: null,
    gate3_decision_ref: null,
  },
  provenance_class: "synthetic",
  derived_from: [],
  derivation: null,
  timestamps: {
    source_timestamp: "2026-12-04T09:00:00.000Z",
    source_timestamp_basis: "observed",
    retrieved_at: "2026-12-04T09:00:00.000Z",
    emitted_at: "2026-12-04T09:00:00.000Z",
  },
  source_sequence: "1",
  payload: {
    issuer: "SYNTHETIC Example Monetary Authority",
    title: "SYNTHETIC notice 1 for PHL (test data)",
    summary: "SYNTHETIC review fixture. It has no legal force.",
    country: "PHL",
  },
  payload_sha256: "a".repeat(64),
  raw_sha256: null,
  validation: { status: "quarantined", reasons: ["REVIEW_REQUIRED"] },
  extraction: null,
  review: null,
  supersedes: null,
  synthetic: { generator_version: "0.1.0", seed: 20261204, case_id: "review" },
  ...over,
});

interface Fake extends ReviewStore {
  readonly quarantined: QuarantineItem[];
  readonly decisions: Decision[];
  readonly enrolments: string[];
  /** Case (a) events, in order, as the store would have written them. */
  readonly events: ReviewSecurityEvent[];
  /** A-1: knowledge writes the store received, in order. */
  readonly knowledgeWrites: KnowledgeWrite[];
}

/**
 * An in-memory ReviewStore with the real store's observable behaviour: both
 * tables are append-only, a duplicate event is a false return rather than a
 * throw, and one decision per item is enforced by the collection, not by the
 * caller -- the same division of labour as the unique index in the database.
 */
function fakeStore(
  options: {
    conflict?: boolean;
    inactive?: boolean;
    throws?: boolean;
    logUnavailable?: "decide" | "enrol";
    /** The provenance family, as the real store reports it. */
    family?: "synthetic" | "observed";
  } = {},
): Fake {
  const quarantined: QuarantineItem[] = [];
  const decisions: Decision[] = [];
  const enrolments: string[] = [];
  const events: ReviewSecurityEvent[] = [];
  const knowledgeWrites: KnowledgeWrite[] = [];
  const updates: KnowledgeRecord[] = [];
  const refs = new Map<string, string>();

  const entryOf = (item: QuarantineItem): QueueEntry => ({
    eventId: item.eventId,
    eventType: item.eventType,
    subject: item.subject,
    sourceId: item.sourceId,
    reason: item.reason,
    payloadHash: item.payloadHash,
    insertedAt: new Date("2026-12-04T09:00:01.000Z"),
    envelope: item.envelope,
  });

  return {
    family: options.family ?? "synthetic",
    quarantined,
    decisions,
    enrolments,
    events,
    knowledgeWrites,
    async quarantine(item) {
      if (options.throws === true) throw new Error("storage is down");
      if (options.conflict === true) return false;
      if (quarantined.some((i) => i.eventId === item.eventId)) return false;
      quarantined.push(item);
      return true;
    },
    async queue(limit) {
      const decided = new Set(decisions.map((d) => d.quarantineEventId));
      return quarantined.filter((item) => !decided.has(item.eventId)).slice(0, limit).map(entryOf);
    },
    async findItem(eventId) {
      // An item stays findable after a decision: nothing is deleted, and the
      // duplicate is reported by `decide`, not hidden by a missing row.
      const item = quarantined.find((i) => i.eventId === eventId);
      return item === undefined ? undefined : entryOf(item);
    },
    async decide(decision, event, knowledge) {
      if (decisions.some((d) => d.quarantineEventId === decision.quarantineEventId)) return false;
      // Models the real store's ONE transaction: if the event cannot be
      // written, the decision is rolled back and nothing partial remains.
      if (options.logUnavailable === "decide") throw new SecurityLogUnavailableError(new Error("log down"));
      decisions.push(decision);
      events.push(event);
      // The knowledge row joins the same transaction, past the one-per-item
      // guard, so a duplicate decision never double-writes (A-1).
      if (knowledge !== undefined) {
        knowledgeWrites.push(knowledge);
        updates.push({ ...knowledge, id: `k-${updates.length + 1}`, createdAt: new Date("2026-12-07T00:00:00.000Z") });
      }
      return true;
    },
    async knowledgeUpdates(limit) {
      return updates.slice().reverse().slice(0, limit);
    },
    async reviewerIdentity(issuer, subject, _userId, event): Promise<ReviewerIdentity> {
      const key = `${issuer}|${subject}`;
      if (!refs.has(key)) {
        if (options.logUnavailable === "enrol") throw new SecurityLogUnavailableError(new Error("log down"));
        refs.set(key, `99999999-8888-4777-8666-00000000000${refs.size + 1}`);
        enrolments.push(key);
        events.push({ ...event, action: "reviewer_enrolled" });
      }
      return { reviewerRef: refs.get(key)!, active: options.inactive !== true };
    },
  };
}

async function startStack(store: ReviewStore | undefined) {
  const app = createApp({ logger: silentLogger, users, ...(store === undefined ? {} : { review: store }) });
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => new Promise<void>((resolve) => void server.close(() => resolve())) };
}

async function call(
  url: string,
  options: { method?: string; token?: string; body?: unknown; raw?: string } = {},
): Promise<{ status: number; body: Record<string, unknown> | undefined }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.token !== undefined) headers.Authorization = `Bearer ${options.token}`;
  const method = options.method ?? "POST";
  const res = await fetch(url, {
    method,
    headers,
    ...(method === "GET" ? {} : { body: options.raw ?? JSON.stringify(options.body ?? envelope()) }),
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

const REVIEW_SRC_DIR = fileURLToPath(new URL("../../src/review/", import.meta.url));

/**
 * One review module's source with its comments stripped.
 *
 * The scans below are about what the CODE can do. These files discuss the
 * knowledge layer, Gate 2, waivers and bypassing review at length in their
 * comments -- deliberately, because that is where the reasoning belongs -- so a
 * raw substring scan would match the prose explaining why something is absent
 * and prove nothing about whether it is.
 */
function reviewCode(file: string): string {
  return readFileSync(path.join(REVIEW_SRC_DIR, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const reviewFiles = (): string[] => readdirSync(REVIEW_SRC_DIR).filter((f) => f.endsWith(".ts"));

/** Runs one scenario against a fresh stack, always closing the server. */
async function withStack(store: ReviewStore | undefined, run: (base: string) => Promise<void>): Promise<void> {
  const stack = await startStack(store);
  try {
    await run(stack.base);
  } finally {
    await stack.close();
  }
}

// ------------------------------------------------- A-12: off by default (D-24)

describe("Phase 3.6-S review queue: off by default", () => {
  it("mounts none of the three routes without a store, so each path is an ordinary 404", async () => {
    await withStack(undefined, async (base) => {
      for (const [method, url] of [
        ["POST", base + INTAKE],
        ["GET", base + QUEUE],
        ["POST", base + decisionPath(EVENT)],
      ] as const) {
        const res = await call(url, { method, token: reviewerToken, body: { outcome: "refused", reason: "no" } });
        assert.equal(res.status, 404, `${method} ${url}`);
        assert.equal(errorCode(res.body), "NOT_FOUND");
      }
    });
  });

  it("leaves the v0.4 routes untouched when the store IS provided", async () => {
    // A-12's other half: turning the feature on must change nothing the D-24
    // build already served.
    await withStack(fakeStore(), async (base) => {
      const res = await fetch(`${base}/api/v1/health/live`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { status: "ok" });
    });
  });
});

// ------------------------------------------------- A-7: reviewer authorization

describe("Phase 3.6-S reviewer authorization (AD-10 S-11, §5.7)", () => {
  it("refuses an unauthenticated caller on every route", async () => {
    await withStack(fakeStore(), async (base) => {
      for (const [method, url] of [
        ["POST", base + INTAKE],
        ["GET", base + QUEUE],
        ["POST", base + decisionPath(EVENT)],
      ] as const) {
        const res = await call(url, { method, body: { outcome: "refused", reason: "x" } });
        assert.equal(res.status, 401, `${method} ${url}`);
      }
    });
  });

  it("refuses a non-reviewer on the queue and on a decision, leaving no record", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      for (const token of [submitterToken, viewerToken]) {
        const queue = await call(base + QUEUE, { method: "GET", token });
        assert.equal(queue.status, 403);
        assert.equal(errorCode(queue.body), "FORBIDDEN");
        const decide = await call(base + decisionPath(EVENT), { token, body: { outcome: "approved", reason: "x" } });
        assert.equal(decide.status, 403);
      }
      assert.deepEqual(store.decisions, [], "a refused caller must leave no decision");
    });
  });

  it("logs a refusal as a security event, and authorization still fails CLOSED", async () => {
    // D-27 C4: logging fails open, authorization never does. A logging fault
    // must not turn a 403 into a 500, and must never turn it into a grant.
    const events: Array<Record<string, unknown>> = [];
    const store = fakeStore();
    const app = createApp({
      logger: silentLogger,
      users,
      review: store,
      securityLog: (event) => {
        events.push(event as unknown as Record<string, unknown>);
        throw new Error("the security log is down");
      },
    });
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const res = await call(base + QUEUE, { method: "GET", token: viewerToken });
      assert.equal(res.status, 403, "a throwing security log must not change the verdict");
      assert.equal(events.length, 1);
      assert.equal(events[0]!.action, "authz_refused");
      assert.equal(events[0]!.outcome, "refused");
      assert.equal(events[0]!.userId, VIEWER);
      // A fixed reason string: never a token, cookie, claim set or payload.
      assert.match(String(events[0]!.detail), /^review: /);
      assert.ok(!JSON.stringify(events[0]).includes(viewerToken), "a token must never be logged");
    } finally {
      await new Promise<void>((resolve) => void server.close(() => resolve()));
    }
  });

  it("refuses a reviewer whose P-10 reference has been deactivated", async () => {
    await withStack(fakeStore({ inactive: true }), async (base) => {
      const res = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.equal(res.status, 403);
    });
  });

  it("does not let the reviewer role request ppoProjected", async () => {
    // `reviewer` grants exactly one thing. canUseExperimentalPolicies stays
    // analyst-only: Gate 1 governs ppo_projected and has not moved.
    const { canUseExperimentalPolicies } = await import("../../src/auth/policies.js");
    assert.equal(canUseExperimentalPolicies("reviewer"), false);
    assert.equal(canUseExperimentalPolicies("analyst"), true);
    assert.equal(canUseExperimentalPolicies("viewer"), false);
  });
});

// ------------------------------- D-2: the reviewer is never the submitter

describe("Phase 3.6-S: reviewer is never the submitter (owner D-2, AD11-D9, AD10-D19)", () => {
  it("refuses intake from the reviewer role, so self-review is structurally impossible", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      const res = await call(base + INTAKE, { token: reviewerToken });
      assert.equal(res.status, 403);
      assert.equal(errorCode(res.body), "FORBIDDEN");
      assert.deepEqual(store.quarantined, [], "a reviewer must never be recorded as a submitter");
    });
  });

  it("accepts intake from a non-reviewer and records that submitter", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      const res = await call(base + INTAKE, { token: submitterToken });
      assert.equal(res.status, 201);
      assert.equal(store.quarantined.length, 1);
      assert.equal(store.quarantined[0]!.submittedBy, SUBMITTER);
      assert.notEqual(store.quarantined[0]!.submittedBy, REVIEWER);
    });
  });

  it("carries no waiver path anywhere in the module's source", () => {
    // AD10-D19: no automatic self-review and NO WAIVER PATH IN CODE. The claim
    // is checked against the source, not only against the behaviour, because a
    // waiver added later would pass every behavioural test above.
    for (const file of reviewFiles()) {
      const code = reviewCode(file);
      for (const word of ["waiver", "waive", "selfReview", "allowSelfReview", "bypassReview", "override"]) {
        assert.ok(!code.includes(word), `src/review/${file} has ${word} in its code`);
      }
    }
  });
});

// ------------------------------------------------- A-1 to A-3, A-9: intake

describe("Phase 3.6-S intake validation (AD-4 §4, §6)", () => {
  const rejects = (over: Record<string, unknown>, expected: RegExp) => {
    const result = validateIntake(envelope(over));
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.errors.some((e) => expected.test(e)), `expected ${expected} in ${JSON.stringify(result.errors)}`);
  };

  it("accepts a well-formed synthetic announcement and a bank_holiday", () => {
    const announcement = validateIntake(envelope());
    assert.equal(announcement.ok, true);
    if (announcement.ok) {
      assert.equal(announcement.item.eventType, "announcement");
      assert.equal(announcement.item.reason, "REVIEW_REQUIRED");
      assert.equal(announcement.item.subject, "announcement.PHL");
    }
    const holiday = validateIntake(
      envelope({
        event_type: "bank_holiday",
        payload: { country: "PHL", date: "2099-03-17", name: "SYNTHETIC Example Settlement Holiday" },
      }),
    );
    assert.equal(holiday.ok, true);
    if (holiday.ok) assert.equal(holiday.item.subject, "bank_holiday.PHL");
  });

  it("A-3: refuses fx_rate, so no displayable value enters the review path", () => {
    // AD-12 §6.2 keeps the release of a quarantined FX observation OPEN;
    // admitting one here would decide that open question by accident.
    rejects(
      { event_type: "fx_rate", payload: { base_currency: "EUR", quote_currency: "USD", rate: "2.2", rate_type: "mid" } },
      /event_type/,
    );
    rejects({ event_type: "economic_indicator" }, /event_type/);
    assert.deepEqual([...REVIEWABLE_EVENT_TYPES], ["announcement", "bank_holiday"]);
  });

  it("A-2: refuses a validated announcement, which would bypass review", () => {
    rejects({ validation: { status: "validated", reasons: [] } }, /validation\.status/);
  });

  it("refuses a quarantine reason other than REVIEW_REQUIRED", () => {
    rejects({ validation: { status: "quarantined", reasons: ["VALUE_JUMP"] } }, /REVIEW_REQUIRED/);
    rejects({ validation: { status: "quarantined", reasons: ["NOT_A_REASON"] } }, /validation\.reasons/);
    rejects({ validation: { status: "quarantined", reasons: [] } }, /validation\.reasons/);
  });

  it("refuses anything not synthetic on all four AD-4 §3.2 markers", () => {
    rejects({ provenance_class: "real" }, /provenance_class/);
    rejects({ provenance_class: "assumed" }, /provenance_class/);
    rejects(
      { source: { source_id: "real.ecb", transport: "synthetic", source_url: null, gate3_decision_ref: null } },
      /source_id/,
    );
    rejects(
      { source: { source_id: "synthetic.x", transport: "poll", source_url: null, gate3_decision_ref: null } },
      /transport/,
    );
    rejects(
      {
        source: {
          source_id: "synthetic.x",
          transport: "synthetic",
          source_url: "https://example.test/a",
          gate3_decision_ref: null,
        },
      },
      /source_url/,
    );
    rejects(
      { source: { source_id: "synthetic.x", transport: "synthetic", source_url: null, gate3_decision_ref: "g3-1" } },
      /gate3_decision_ref/,
    );
    rejects({ synthetic: null }, /synthetic/);
  });

  it("refuses a submitter-asserted review or supersedes", () => {
    rejects({ review: { reviewer_ref: "someone", reviewed_at: "2026-12-04T09:00:00.000Z" } }, /review/);
    rejects({ supersedes: EVENT }, /supersedes/);
  });

  it("A-9: refuses non-ASCII and control characters, and keeps HTML as data", () => {
    // AD-4 §4: announcement text is untrusted plain text. The ASCII
    // restriction also matches the P-9 canonicalizer's subset, so a payload
    // that could not be hashed identically in both languages cannot be stored.
    const payload = (over: Record<string, unknown>) => ({
      payload: { issuer: "SYNTHETIC X", title: "t", summary: "s", country: "PHL", ...over },
    });
    rejects(payload({ title: "café — notice" }), /payload\.title/);
    rejects(payload({ summary: "line\u0000break" }), /payload\.summary/);
    rejects(payload({ title: "" }), /payload\.title/);
    // A script tag is PRINTABLE ASCII and is therefore accepted as DATA. That
    // is deliberate: the guarantee is that it is never rendered as HTML and
    // never used as an instruction to a model, not that it cannot be written
    // down. Nothing in this module renders or interprets it.
    const script = validateIntake(envelope(payload({ summary: "<script>alert(1)</script>" })));
    assert.equal(script.ok, true, "printable ASCII is accepted as data");
  });

  it("refuses a payload whose fields are not exactly AD-4 §4's", () => {
    rejects({ payload: { issuer: "a", title: "b", summary: "c" } }, /payload:/);
    rejects({ payload: { issuer: "a", title: "b", summary: "c", country: "PH" } }, /country/);
    rejects({ event_type: "bank_holiday", payload: { country: "PHL", date: "2099-02-30", name: "x" } }, /payload\.date/);
    rejects({ event_type: "bank_holiday", payload: { country: "PHL", date: "2099-3-7", name: "x" } }, /payload\.date/);
  });

  it("refuses an unknown or missing envelope field, so the schema stays closed", () => {
    const extra = validateIntake({ ...envelope(), surprise: 1 });
    assert.equal(extra.ok, false);
    if (!extra.ok) assert.ok(extra.errors.some((e) => e.includes('unknown field "surprise"')));
    const { payload: _omitted, ...missing } = envelope();
    const result = validateIntake(missing);
    assert.equal(result.ok, false);
    if (!result.ok) assert.ok(result.errors.some((e) => e.includes('missing field "payload"')));
  });

  it("refuses timestamps that are malformed or out of order (AD-4 §5)", () => {
    rejects(
      { timestamps: { ...(envelope().timestamps as object), retrieved_at: "2026-12-04T09:00:00Z" } },
      /retrieved_at/,
    );
    rejects(
      {
        timestamps: {
          source_timestamp: "2026-12-04T09:00:00.000Z",
          source_timestamp_basis: "observed",
          retrieved_at: "2026-12-04T09:00:02.000Z",
          emitted_at: "2026-12-04T09:00:01.000Z",
        },
      },
      /retrieved_at must not follow emitted_at/,
    );
    rejects({ timestamps: { ...(envelope().timestamps as object), source_timestamp: null } }, /source_timestamp_basis/);
  });

  it("returns a 422 with the errors over HTTP, and stores nothing", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      const res = await call(base + INTAKE, { token: submitterToken, body: envelope({ provenance_class: "real" }) });
      assert.equal(res.status, 422);
      assert.equal(errorCode(res.body), "VALIDATION_ERROR");
      assert.deepEqual(store.quarantined, []);
    });
  });

  it("reports a redelivery of the same event as 409, not as an error", async () => {
    await withStack(fakeStore(), async (base) => {
      assert.equal((await call(base + INTAKE, { token: submitterToken })).status, 201);
      const again = await call(base + INTAKE, { token: submitterToken });
      assert.equal(again.status, 409);
      assert.equal(errorCode(again.body), "ITEM_EXISTS");
    });
  });

  it("turns a storage fault into a 500 and never a silent success", async () => {
    await withStack(fakeStore({ throws: true }), async (base) => {
      const res = await call(base + INTAKE, { token: submitterToken });
      assert.equal(res.status, 500);
    });
  });
});

// ------------------------------------------------- A-4, A-5, A-6, A-13: decisions

describe("Phase 3.6-S decisions (AD-4 §6, AD11-D4, AD11-D12)", () => {
  it("A-4: an approval records a NEW superseding event id and writes nothing else", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      assert.equal((await call(base + INTAKE, { token: submitterToken })).status, 201);
      const res = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "approved", reason: "SYNTHETIC fixture, reviewed for the 3.6-S flow" },
      });
      assert.equal(res.status, 201);
      assert.equal(res.body!.outcome, "approved");
      assert.match(String(res.body!.superseding_event_id), /^[0-9a-f-]{36}$/);
      assert.notEqual(res.body!.superseding_event_id, EVENT, "a new event, not the reviewed one");
      // The response states what an approval is, so no caller can mistake it.
      // The writer is OFF by default, so a synthetic approval writes no fact.
      assert.match(String(res.body!.effect), /display_only/);
      assert.match(String(res.body!.effect), /no knowledge-layer write/);
      // The original quarantined item is untouched: nothing is edited.
      assert.equal(store.quarantined.length, 1);
      assert.equal(store.quarantined[0]!.eventId, EVENT);
      assert.equal(store.decisions.length, 1);
    });
  });

  it("A-5: a refusal is a NEW record and supersedes nothing", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      await call(base + INTAKE, { token: submitterToken });
      const res = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "refused", reason: "SYNTHETIC fixture, refused on purpose" },
      });
      assert.equal(res.status, 201);
      assert.equal(store.decisions.length, 1);
      assert.equal(store.decisions[0]!.outcome, "refused");
      assert.equal(store.decisions[0]!.supersedingEventId, null);
      assert.equal(res.body!.superseding_event_id, null);
    });
  });

  it("A-6: the stored reviewer reference is opaque -- no name, email or IdP subject", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      await call(base + INTAKE, { token: submitterToken });
      const res = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "refused", reason: "x" },
      });
      assert.equal(res.status, 201);
      const ref = store.decisions[0]!.reviewerRef;
      assert.match(ref, /^[0-9a-f-]{36}$/);
      for (const leak of [REVIEWER, "reviewer@example.test", "reviewer", "@"]) {
        assert.ok(!ref.includes(leak), `the reference leaks ${leak}`);
      }
      const serialized = JSON.stringify(res.body);
      assert.ok(!serialized.includes("reviewer@example.test"), "no email in the response");
      assert.ok(!serialized.includes(reviewerToken), "no token in the response");
    });
  });

  it("A-13: the evidence digest is a non-payload digest, so a decision outlives its evidence", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      await call(base + INTAKE, { token: submitterToken });
      const res = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "refused", reason: "x" },
      });
      const digest = String(res.body!.evidence_digest);
      assert.match(digest, /^[0-9a-f]{64}$/);
      // AD11-D12 option (b): derived from already-digested material only, so
      // no announcement text is hashed into it and P-5 holds no payload.
      assert.equal(digest, evidenceDigest(EVENT, "a".repeat(64), "REVIEW_REQUIRED"));
      assert.notEqual(digest, evidenceDigest(EVENT, "b".repeat(64), "REVIEW_REQUIRED"));
      assert.equal(store.decisions[0]!.evidenceDigest, digest);
    });
  });

  it("reports a second decision on the same item as 409, and keeps the first", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      await call(base + INTAKE, { token: submitterToken });
      const first = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "refused", reason: "the first decision" },
      });
      assert.equal(first.status, 201);
      const second = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "approved", reason: "a second attempt" },
      });
      assert.equal(second.status, 409);
      assert.equal(errorCode(second.body), "DECISION_EXISTS");
      // Append-only: the second attempt changed nothing.
      assert.equal(store.decisions.length, 1);
      assert.equal(store.decisions[0]!.reason, "the first decision");
    });
  });

  it("returns 404 for an unknown or malformed item id, before any write", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      for (const id of [EVENT, "not-a-uuid"]) {
        const res = await call(base + decisionPath(id), {
          token: reviewerToken,
          body: { outcome: "refused", reason: "x" },
        });
        assert.equal(res.status, 404, id);
      }
      assert.deepEqual(store.decisions, []);
    });
  });

  it("requires a cited reason for BOTH outcomes", () => {
    // AD-12 §6: a named reviewer and a cited source for anything that moves. A
    // refusal is a record of a decision, not an absence of one (AD11-D4).
    for (const outcome of ["approved", "refused"]) {
      const missing = validateDecision({ outcome });
      assert.equal(missing.ok, false);
      if (!missing.ok) assert.ok(missing.errors.some((e) => e.startsWith("reason:")));
      assert.equal(validateDecision({ outcome, reason: "" }).ok, false);
      assert.equal(validateDecision({ outcome, reason: "a cited synthetic fixture" }).ok, true);
    }
  });

  it("refuses an unknown outcome or an unknown field in the decision body", () => {
    assert.equal(validateDecision({ outcome: "maybe", reason: "x" }).ok, false);
    const extra = validateDecision({ outcome: "refused", reason: "x", force: true });
    assert.equal(extra.ok, false);
    if (!extra.ok) assert.ok(extra.errors.some((e) => e.includes('unknown field "force"')));
    assert.equal(validateDecision({ outcome: "refused", reason: "café" }).ok, false);
  });
});

// ------------------------------------------------- A-3: the queue

describe("Phase 3.6-S queue (AD-4 §6: a quarantined item is never served as a value)", () => {
  it("lists the undecided items with the reviewer's own opaque reference", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      assert.equal((await call(base + INTAKE, { token: submitterToken })).status, 201);
      const res = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.equal(res.status, 200);
      const items = res.body!.items as Array<Record<string, unknown>>;
      assert.equal(items.length, 1);
      assert.equal(items[0]!.event_id, EVENT);
      assert.equal(items[0]!.reason, "REVIEW_REQUIRED");
      assert.equal(items[0]!.event_type, "announcement");
      // The envelope is returned verbatim, as data, still marked display_only
      // and still quarantined: the queue is the only read path to one, and it
      // never presents it as a value.
      const env = items[0]!.envelope as Record<string, unknown>;
      assert.equal(env.usage, "display_only");
      assert.equal(env.provenance_class, "synthetic");
      assert.equal((env.validation as Record<string, unknown>).status, "quarantined");
      assert.match(String(res.body!.reviewer_ref), /^[0-9a-f-]{36}$/);
    });
  });

  it("drops a decided item from the queue while keeping both records", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      await call(base + INTAKE, { token: submitterToken });
      await call(base + decisionPath(EVENT), { token: reviewerToken, body: { outcome: "refused", reason: "x" } });
      const res = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.deepEqual(res.body!.items, []);
      // Nothing was deleted: the queue is a view over two append-only tables.
      assert.equal(store.quarantined.length, 1);
      assert.equal(store.decisions.length, 1);
    });
  });

  it("validates the limit", async () => {
    await withStack(fakeStore(), async (base) => {
      for (const limit of ["0", String(MAX_QUEUE_LIMIT + 1), "-1", "abc", "1.5"]) {
        const res = await call(`${base + QUEUE}?limit=${limit}`, { method: "GET", token: reviewerToken });
        assert.equal(res.status, 422, limit);
      }
      const ok = await call(`${base + QUEUE}?limit=${MAX_QUEUE_LIMIT}`, { method: "GET", token: reviewerToken });
      assert.equal(ok.status, 200);
    });
  });

  it("enrols the reviewer once, on the principal rather than an IdP subject", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      const first = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      const second = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.equal(first.body!.reviewer_ref, second.body!.reviewer_ref);
      assert.deepEqual(store.enrolments, [`cbdc.user|${REVIEWER}`]);
      // Under D-27 R8 the IdP subject is already mapped to a seeded User.id
      // before any authorization, so P-10 holds the principal and the IdP
      // subject is deliberately not copied into it.
      assert.ok(!store.enrolments[0]!.includes("@"));
    });
  });

  it("runs the whole flow end to end on one synthetic item", async () => {
    // 3.6-S's exit wording: the review flow works end to end on synthetic
    // items, with no automatic write.
    const store = fakeStore();
    await withStack(store, async (base) => {
      assert.equal((await call(base + INTAKE, { token: submitterToken })).status, 201);
      const queued = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.equal((queued.body!.items as unknown[]).length, 1);
      const decided = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "approved", reason: "SYNTHETIC end-to-end fixture" },
      });
      assert.equal(decided.status, 201);
      const empty = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.deepEqual(empty.body!.items, []);
      // One submitter, one reviewer, and they are different principals.
      assert.equal(store.quarantined[0]!.submittedBy, SUBMITTER);
      assert.deepEqual(store.enrolments, [`cbdc.user|${REVIEWER}`]);
    });
  });
});

// ------------------------------------------------- A-8: knowledge-write isolation

describe("A-8/W-4: the review module writes only the Phase-3 ledger, never the feasibility knowledge layer", () => {
  const SRC = fileURLToPath(new URL("../../src/", import.meta.url));

  function importsOf(source: string): string[] {
    const specs: string[] = [];
    const re =
      /(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;
    for (let m = re.exec(source); m !== null; m = re.exec(source)) specs.push((m[1] ?? m[2] ?? m[3])!);
    return specs;
  }

  function sourceFiles(): string[] {
    return readdirSync(SRC, { recursive: true })
      .map(String)
      .filter((f) => f.endsWith(".ts"))
      .map((f) => f.split(path.sep).join("/"));
  }

  function resolveSpec(fromFile: string, spec: string): string | undefined {
    if (!spec.startsWith(".")) return undefined;
    const abs = path.resolve(path.dirname(path.join(SRC, fromFile)), spec);
    return path.relative(SRC, abs).split(path.sep).join("/").replace(/\.js$/, ".ts");
  }

  // The review module is a THIRD side, exactly like context claims (AD-7
  // §8.1's "Permitted dependencies"). It reaches the database through its own
  // store and nothing else.
  const FORBIDDEN = ["inferenceClient", "mappers", "routes", "validation", "observations", "memory", "db"];

  it("imports no routing, mapper, inference-client, observation, database or memory module", () => {
    const found: string[] = [];
    for (const file of sourceFiles().filter((f) => f.startsWith("review/"))) {
      for (const spec of importsOf(readFileSync(path.join(SRC, file), "utf8"))) {
        const target = resolveSpec(file, spec);
        if (target !== undefined && FORBIDDEN.some((dir) => target.startsWith(`${dir}/`))) {
          found.push(`${file} -> ${target}`);
        }
      }
    }
    assert.deepEqual(found, []);
  });

  it("is imported back only by the composers, so no routing code can reach a review record", () => {
    const COMPOSERS = ["app.ts", "server.ts"];
    const found: string[] = [];
    for (const file of sourceFiles()) {
      if (file.startsWith("review/") || COMPOSERS.includes(file)) continue;
      for (const spec of importsOf(readFileSync(path.join(SRC, file), "utf8"))) {
        const target = resolveSpec(file, spec);
        if (target?.startsWith("review/") === true) found.push(`${file} -> ${target}`);
      }
    }
    assert.deepEqual(found, []);
  });

  it("the scan covers every review module, so a new file cannot slip past it", () => {
    assert.deepEqual(sourceFiles().filter((f) => f.startsWith("review/")).sort(), [
      "review/port.ts",
      "review/routes.ts",
      "review/store.ts",
      "review/validate.ts",
    ]);
  });

  it("names no knowledge path, memory module or Stage 1E writer anywhere in its source", () => {
    // The strongest form of the A-8 claim: there is no function in this
    // feature that could write a fact, because nothing it contains even names
    // the knowledge layer's files or the Stage 1E cap.
    for (const file of reviewFiles()) {
      const code = reviewCode(file);
      for (const forbidden of [
        "data/knowledge",
        "regulatory_facts",
        "StaticMemoryProvider",
        "CogneeMemoryLayer",
        "cognee",
        "load_knowledge",
        "max_single_transfer_usd",
        "500000",
      ]) {
        assert.ok(!code.includes(forbidden), `src/review/${file} names ${forbidden} in its code`);
      }
    }
  });

  it("writes no file, spawns no process and makes no outbound request", () => {
    for (const file of reviewFiles()) {
      const code = reviewCode(file);
      for (const forbidden of ["writeFile", "appendFile", "node:fs", "child_process", "node:http", "fetch("]) {
        assert.ok(!code.includes(forbidden), `src/review/${file} uses ${forbidden}`);
      }
      // Append-only in code as well as by privilege. Matched on the Prisma
      // call shape, not on a bare ".update(": `createHash(...).update(...)` is
      // the evidence digest and is not a database write.
      const writes = [...code.matchAll(/(?:prisma|tx)\.\w+\.(\w+)\(/g)].map((m) => m[1]);
      for (const call of writes) {
        assert.ok(
          ["createMany", "findMany", "findFirst", "findUnique", "findFirstOrThrow"].includes(call!),
          `src/review/${file} calls prisma.*.${call}()`,
        );
      }
      // `$transaction` is REQUIRED here, not forbidden: owner decision D-6
      // option (i) makes a review mutation atomic with its security event, and
      // one transaction is the mechanism. Append-only is unaffected, and is
      // still enforced by privilege (no UPDATE, no DELETE on any of the three
      // tables), which npm run db:roles:verify asserts against a live database.
      for (const forbidden of ["updateMany", "deleteMany", "upsert", "executeRaw"]) {
        assert.ok(!code.includes(forbidden), `src/review/${file} uses ${forbidden}`);
      }
      // Phase 3.6-L-partial S2 (M-8): `$queryRawUnsafe` is now REQUIRED in
      // store.ts, because after the S2 migration cbdc_app holds no SELECT on
      // "QuarantinedEvent" and a Prisma model method emits the base table
      // name. The ban is therefore narrowed rather than dropped, and the
      // intent -- nothing in this feature writes outside the append-only pair
      // -- is asserted MORE strongly than before: every raw statement must be
      // a SELECT, and it must name a provenance VIEW, never the base table.
      // Every occurrence is either a CALL whose statement this test reads, or
      // the `Pick<PrismaClient, ...>` type that declares the capability. A
      // third kind would mean a raw statement nobody here checked.
      //
      // One raw read is DELIBERATELY aimed at the base table:
      // `assertObservedIsolation`'s probe, which exists to prove the read is
      // REFUSED (critical finding 3). It is a bare `SELECT 1 ... LIMIT 1`,
      // reads no column and returns no row, and it is asserted by name below.
      const occurrences = code.split("$queryRawUnsafe").length - 1;
      const typePositions = [...code.matchAll(/Pick<PrismaClient, "\$queryRawUnsafe">/g)].length;
      const raw = [...code.matchAll(/\$queryRawUnsafe<[\s\S]*?>\(\s*`([\s\S]*?)`/g)].map((m) => m[1]!);
      assert.equal(raw.length + typePositions, occurrences,
        `src/review/${file} names $queryRawUnsafe somewhere this test cannot read as a call or a type`);
      // The ONE exception, stated here rather than matched loosely: the
      // isolation probe, which must reach the base table because it exists to
      // prove the read is refused. It reads no column and returns no row, and
      // the test below asserts its exact text.
      const PROBE = 'SELECT 1 FROM "${relation}" LIMIT 1';
      assert.equal(raw.filter((s) => s === PROBE).length, file === "store.ts" ? 1 : 0,
        `src/review/${file}: the isolation probe must appear exactly once, in store.ts`);
      for (const statement of raw.filter((s) => s !== PROBE)) {
        assert.match(statement.trimStart(), /^SELECT /,
          `src/review/${file} runs a raw statement that is not a SELECT: ${statement}`);
        assert.ok(!/"QuarantinedEvent"/.test(statement),
          `src/review/${file} names the base table in raw SQL instead of a view: ${statement}`);
        assert.match(statement, /FROM "\$\{view\}"/,
          `src/review/${file} reads a raw statement from something other than the family's view: ${statement}`);
      }
    }
  });
});

// ---------------------------------------- no AuditLog row (AD-10 §6 case (a))

// ------------------------------- D-6 option (i): atomic, and fail CLOSED

describe("AD-10 §6 case (a): a review mutation is atomic with its security event (owner D-6)", () => {
  it("an approval writes review_approved, a refusal writes review_refused", async () => {
    for (const [outcome, action] of [
      ["approved", "review_approved"],
      ["refused", "review_refused"],
    ] as const) {
      const store = fakeStore();
      await withStack(store, async (base) => {
        await call(base + INTAKE, { token: submitterToken });
        const res = await call(base + decisionPath(EVENT), {
          token: reviewerToken,
          body: { outcome, reason: "SYNTHETIC case (a) fixture" },
        });
        assert.equal(res.status, 201);
        const decision = store.events.find((e) => e.action === action);
        assert.ok(decision !== undefined, `no ${action} event`);
        assert.equal(decision.userId, REVIEWER);
        // A fixed reason string: the outcome and the item id, never the
        // reviewer's prose, an email, a token or any payload field.
        assert.equal(decision.detail, `review: ${outcome} item ${EVENT}`);
        assert.ok(!decision.detail.includes("@"));
        assert.ok(!decision.detail.includes(reviewerToken));
        assert.ok(!decision.detail.includes("SYNTHETIC case (a) fixture"), "the reviewer's prose is not logged");
      });
    }
  });

  it("an enrolment is a case (a) mutation too, and is written once", async () => {
    // AD-10 §6 case (a) names "a reviewer-identity row in the P-10 family"
    // alongside an approval or refusal.
    const store = fakeStore();
    await withStack(store, async (base) => {
      await call(base + QUEUE, { method: "GET", token: reviewerToken });
      await call(base + QUEUE, { method: "GET", token: reviewerToken });
      const enrolments = store.events.filter((e) => e.action === "reviewer_enrolled");
      assert.equal(enrolments.length, 1, "reading an existing mapping mutates nothing");
      assert.equal(enrolments[0]!.userId, REVIEWER);
    });
  });

  it("every action it writes is one of the three the migration admits", () => {
    assert.deepEqual([...REVIEW_SECURITY_ACTIONS], ["review_approved", "review_refused", "reviewer_enrolled"]);
  });

  it("FAIL CLOSED: an unwritable log rolls the decision back and returns 503, not 201", async () => {
    // AD-10 §6 case (a): "If the durable log is unavailable the mutation is
    // refused with 503 … and nothing partial remains." The stdout fallback is
    // never sufficient evidence for case (a), which is why the decision may
    // not be allowed to stand.
    const store = fakeStore({ logUnavailable: "decide" });
    await withStack(store, async (base) => {
      assert.equal((await call(base + INTAKE, { token: submitterToken })).status, 201);
      const res = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "approved", reason: "SYNTHETIC fixture" },
      });
      assert.equal(res.status, 503);
      assert.equal(errorCode(res.body), "SERVICE_UNAVAILABLE");
      assert.deepEqual(store.decisions, [], "nothing partial remains");
      // The item is still reviewable: the rollback left it in the queue.
      const queue = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.equal((queue.body!.items as unknown[]).length, 1);
    });
  });

  it("FAIL CLOSED: an unwritable log also refuses the enrolment, so the queue is not served", async () => {
    const store = fakeStore({ logUnavailable: "enrol" });
    await withStack(store, async (base) => {
      const res = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.equal(res.status, 503);
      assert.deepEqual(store.enrolments, []);
    });
  });

  it("the 503 carries Retry-After and the refusal reaches the fallback log", async () => {
    const events: Array<Record<string, unknown>> = [];
    const store = fakeStore({ logUnavailable: "decide" });
    const app = createApp({
      logger: silentLogger,
      users,
      review: store,
      securityLog: (e) => void events.push(e as unknown as Record<string, unknown>),
    });
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      await call(base + INTAKE, { token: submitterToken });
      const res = await fetch(base + decisionPath(EVENT), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${reviewerToken}` },
        body: JSON.stringify({ outcome: "approved", reason: "SYNTHETIC fixture" }),
      });
      assert.equal(res.status, 503);
      // 503 with Retry-After, never a 500: the request was well formed and
      // authorized, and retrying it is the correct action.
      assert.equal(res.headers.get("retry-after"), "5");
      const refusal = events.find((e) => String(e.detail).includes("rolled back"));
      assert.ok(refusal !== undefined, "the refusal must reach the fallback log");
      assert.equal(refusal.outcome, "refused");
      assert.match(String(refusal.detail), /durable security log was unavailable/);
    } finally {
      await new Promise<void>((resolve) => void server.close(() => resolve()));
    }
  });

  it("a duplicate decision writes no security event, because it changes nothing", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      await call(base + INTAKE, { token: submitterToken });
      await call(base + decisionPath(EVENT), { token: reviewerToken, body: { outcome: "refused", reason: "first" } });
      const before = store.events.filter((e) => e.action === "review_refused").length;
      const again = await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "refused", reason: "again" },
      });
      assert.equal(again.status, 409);
      assert.equal(store.events.filter((e) => e.action === "review_refused").length, before);
    });
  });

  it("an authorization refusal stays FAIL OPEN and outside every transaction", async () => {
    // AD-10 §6's default: a refusal mutates nothing, so there is nothing for
    // its event to be atomic with, and a logging fault must not change the
    // verdict. This is the property the earlier neverThrows fix established.
    const events: Array<Record<string, unknown>> = [];
    const app = createApp({
      logger: silentLogger,
      users,
      review: fakeStore(),
      securityLog: (e) => {
        events.push(e as unknown as Record<string, unknown>);
        throw new Error("the security log is down");
      },
    });
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const res = await call(base + QUEUE, { method: "GET", token: viewerToken });
      assert.equal(res.status, 403, "a refusal still fails closed on authorization and open on logging");
      assert.equal(events[0]!.action, "authz_refused");
    } finally {
      await new Promise<void>((resolve) => void server.close(() => resolve()));
    }
  });
});

describe("a review decision writes NO AuditLog row (AD-10 §6 case (a), contract §6.2)", () => {
  // The 3.6-S §3 scope sentence said each action "also writes an existing-shape
  // AuditLog row". Two APPROVED documents say it must not, and they are the
  // more specific authority:
  //
  //   * contract §6.2's audit rule is a CLOSED list of three record types -- a
  //     transaction, a comparison, an explanation -- and it states that the
  //     v0.3 wording "an audit log entry for every mutating call" NO LONGER
  //     APPLIES. A review record is not on that list, so writing one would
  //     extend the contract, which this slice is not authorized to do.
  //   * AD-10 §6 case (a) names "a review approval or refusal" explicitly and
  //     says "no `AuditLog` row is involved, so Q19 is unchanged".
  //
  // AD-11 §3 makes P-5 itself the audit of decisions. These tests lock that in,
  // so a later change cannot quietly start writing Phase 2 audit rows from the
  // review path. The same property is checked against a real database, through
  // Nginx and on cbdc_app, by infra/scripts/review_stack.sh.

  it("the review module never names AuditLog or an audit action", () => {
    for (const file of reviewFiles()) {
      const code = reviewCode(file);
      for (const forbidden of ["auditLog", "AuditLog", "AUDIT_ACTIONS", "AUDIT_ENTITY_TYPES", "REVIEW_APPROVE", "REVIEW_REFUSE"]) {
        assert.ok(!code.includes(forbidden), `src/review/${file} names ${forbidden}`);
      }
    }
  });

  it("the shared audit constants gained no review action, so the contract's closed list is intact", async () => {
    const { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } = await import("../../src/audit/auditLog.js");
    assert.deepEqual(Object.values(AUDIT_ACTIONS), [
      "TRANSACTION_CREATE",
      "EXPLANATION_CREATE",
      "COMPARISON_CREATE",
    ]);
    assert.deepEqual(Object.values(AUDIT_ENTITY_TYPES), ["TransactionRequest", "Explanation", "Comparison"]);
  });

  it("a full approve and refuse cycle touches no audit writer at all", async () => {
    // Behavioural, not only structural: the store is the module's ONLY writer,
    // and these are the only three methods it writes through. If a decision
    // ever wrote an audit row it would have to go through a fourth.
    const store = fakeStore();
    const seen: string[] = [];
    const traced: ReviewStore = {
      quarantine: async (i) => (seen.push("quarantine"), store.quarantine(i)),
      queue: async (l) => (seen.push("queue"), store.queue(l)),
      findItem: async (e) => (seen.push("findItem"), store.findItem(e)),
      decide: async (d, e, k) => (seen.push("decide"), store.decide(d, e, k)),
      knowledgeUpdates: async (l) => (seen.push("knowledgeUpdates"), store.knowledgeUpdates(l)),
      reviewerIdentity: async (i, s, u, e) => (seen.push("reviewerIdentity"), store.reviewerIdentity(i, s, u, e)),
    };
    await withStack(traced, async (base) => {
      await call(base + INTAKE, { token: submitterToken });
      await call(base + decisionPath(EVENT), {
        token: reviewerToken,
        body: { outcome: "approved", reason: "SYNTHETIC audit-boundary fixture" },
      });
    });
    assert.deepEqual([...new Set(seen)].sort(), ["decide", "findItem", "quarantine", "reviewerIdentity"]);
  });
});

// ------------- Phase 3.6-L: L-G1' (D1-C) -- reviewer-only release with OGL attribution

describe("L-G1': the observed payload is released to the authenticated reviewer with OGL attribution", () => {
  it("serves the real payload and attaches the exact OGL v3.0 attribution", async () => {
    const store = fakeStore({ family: "observed" });
    await withStack(store, async (base) => {
      assert.equal((await call(base + INTAKE, { token: submitterToken })).status, 201);
      const res = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      assert.equal(res.status, 200);
      const item = (res.body!.items as Array<Record<string, unknown>>)[0]!;
      const envelope = item.envelope as Record<string, unknown>;
      const stored = store.quarantined[0]!.envelope as Record<string, unknown>;
      // Released: the authenticated reviewer sees the real content they cite.
      assert.deepEqual(envelope.payload, stored.payload);
      assert.equal(envelope.payload_withheld, undefined);
      // Carrying its binding licence block, verbatim -- a close-but-wrong
      // attribution is a breach, so this asserts the exact string.
      const licence = envelope.licence as Record<string, unknown>;
      assert.equal(licence.attribution, OGL_ATTRIBUTION);
      assert.equal(
        licence.attribution,
        "Contains public sector information licensed under the Open Government Licence v3.0.",
      );
      assert.equal(licence.licence_url, OGL_LICENCE_URL);
      assert.equal(licence.non_endorsement, OGL_NON_ENDORSEMENT);
      assert.equal(licence.reviewer_only, true);
      assert.equal(licence.display_blocked, true);
      // Every provenance marker still served.
      assert.equal(envelope.payload_sha256, stored.payload_sha256);
      for (const key of ["source", "provenance_class", "timestamps", "validation", "usage"]) {
        assert.deepEqual(envelope[key], stored[key], key);
      }
    });
  });

  it("fails closed: an observed item with no payload is withheld, never served unattributed", () => {
    const released = reviewerObservedPayload("observed", { payload: null, source: "x" }) as Record<string, unknown>;
    assert.equal(released.payload, null);
    assert.equal(released.payload_withheld, PAYLOAD_WITHHELD);
    assert.equal(released.licence, undefined, "no licence block without a value to attribute");
  });

  it("leaves the synthetic family byte for byte as it was", async () => {
    const store = fakeStore();
    await withStack(store, async (base) => {
      assert.equal((await call(base + INTAKE, { token: submitterToken })).status, 201);
      const res = await call(base + QUEUE, { method: "GET", token: reviewerToken });
      const envelope = (res.body!.items as Array<Record<string, unknown>>)[0]!.envelope;
      assert.deepEqual(envelope, store.quarantined[0]!.envelope);
      assert.equal((envelope as Record<string, unknown>).payload_withheld, undefined);
      assert.equal((envelope as Record<string, unknown>).licence, undefined);
    });
  });
});

describe("critical finding 3: the S2 isolation probe, named so no control is slipped past", () => {
  const source = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../../src/review/store.ts"), "utf8");

  it("probes the base table AND the observed view, and only as a denial check", () => {
    assert.match(source, /export async function assertObservedIsolation/);
    // Both relations, so applying only half the grants is caught too.
    assert.match(source, /for \(const relation of \["QuarantinedEvent", QUARANTINE_OBSERVED_VIEW\]\)/);
    // The one raw statement allowed to reach the base table reads no column.
    assert.match(source, /\$queryRawUnsafe<unknown\[\]>\(`SELECT 1 FROM "\$\{relation\}" LIMIT 1`\)/);
  });

  it("treats only a privilege refusal as isolation, and rethrows anything else", () => {
    assert.match(source, /code === "42501" \|\| \/permission denied\/i\.test\(message\)/);
    assert.match(source, /if \(!denied\) throw error;/);
  });

  it("is what the server refuses to start on, with the real intake on", () => {
    const server = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "../../src/server.ts"), "utf8");
    assert.match(server, /if \(config\.reviewRealIntake && prisma !== undefined\)/);
    assert.match(server, /assertObservedIsolation\(/);
    assert.match(server, /process\.exit\(1\)/);
  });
});

// ------------- Phase 3.6-L (A-1): the append-only knowledge writer

describe("A-1: the knowledge writer fires only on an approved real observed bank_holiday", () => {
  const KNOWLEDGE = "/api/rt/v1/review/knowledge";

  function bankHoliday(store: Fake): void {
    store.quarantined.push({
      eventId: EVENT,
      eventType: "bank_holiday",
      subject: "bank_holiday.GBR",
      sourceId: "govuk.bank_holidays",
      reason: "REVIEW_REQUIRED",
      payloadHash: "b".repeat(64),
      sourceTimestamp: new Date("2026-12-25T00:00:00.000Z"),
      envelope: envelope({ event_type: "bank_holiday" }),
      provenanceClass: "real",
      submittedBy: SUBMITTER,
    });
  }

  async function withWriter(
    store: Fake,
    run: (base: string) => Promise<void>,
    opts: { writer?: boolean } = {},
  ): Promise<void> {
    const app = createApp({
      logger: silentLogger,
      users,
      review: store,
      ...(opts.writer === false ? {} : { knowledgeWriter: true }),
    });
    const server = await new Promise<http.Server>((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try { await run(base); } finally { await new Promise<void>((r) => void server.close(() => r())); }
  }

  const approve = (base: string) =>
    call(base + decisionPath(EVENT), { token: reviewerToken, body: { outcome: "approved", reason: "SYNTHETIC: reviewed the GBR bank holiday" } });

  it("OFF by default: an approval writes no knowledge and says so", async () => {
    const store = fakeStore({ family: "observed" });
    bankHoliday(store);
    await withWriter(store, async (base) => {
      const res = await approve(base);
      assert.equal(res.status, 201);
      assert.match(String(res.body!.effect), /no knowledge-layer write/);
      assert.equal(store.knowledgeWrites.length, 0);
    }, { writer: false });
  });

  it("ON: an approval appends exactly one record with the citation, timestamp, confidence and validation status", async () => {
    const store = fakeStore({ family: "observed" });
    bankHoliday(store);
    await withWriter(store, async (base) => {
      const res = await approve(base);
      assert.equal(res.status, 201);
      assert.match(String(res.body!.effect), /knowledge_update appended/);
      assert.match(String(res.body!.effect), /W-4/);
      assert.equal(store.knowledgeWrites.length, 1);
      const k = store.knowledgeWrites[0]!;
      assert.equal(k.quarantineEventId, EVENT);
      assert.equal(k.factId, "govuk.bank_holidays:bank_holiday.GBR");
      assert.equal(k.payloadHash, "b".repeat(64));
      assert.equal(k.source, `govuk.bank_holidays; ${OGL_ATTRIBUTION}`);
      assert.equal(k.confidence, "reviewer_approved");
      assert.equal(k.validationStatus, "quarantined");
      assert.deepEqual(k.sourceTimestamp, new Date("2026-12-04T09:00:00.000Z"));
    });
  });

  it("date-specific factId: two holidays of one subdivision get distinct ids", async () => {
    const store = fakeStore({ family: "observed" });
    const push = (id: string, date: string) =>
      store.quarantined.push({
        eventId: id, eventType: "bank_holiday", subject: "bank_holiday.GBR.GB-EAW",
        sourceId: "govuk.bank_holidays", reason: "REVIEW_REQUIRED", payloadHash: "d".repeat(64),
        sourceTimestamp: null,
        envelope: envelope({ event_type: "bank_holiday", payload: { country: "GBR", subdivision: "GB-EAW", name: "New Year's Day", date } }),
        provenanceClass: "real", submittedBy: SUBMITTER,
      });
    const A = "11111111-1111-4111-8111-111111111111";
    const B = "22222222-2222-4222-8222-222222222222";
    push(A, "2021-01-01"); push(B, "2022-01-03");
    await withWriter(store, async (base) => {
      const ok = (id: string, n: string) =>
        call(base + decisionPath(id), { token: reviewerToken, body: { outcome: "approved", reason: `SYNTHETIC ${n}` } });
      assert.equal((await ok(A, "a")).status, 201);
      assert.equal((await ok(B, "b")).status, 201);
      assert.equal(store.knowledgeWrites.length, 2);
      const ids = store.knowledgeWrites.map((k) => k.factId);
      assert.equal(ids[0], "govuk.bank_holidays:bank_holiday.GBR.GB-EAW:2021-01-01");
      assert.equal(ids[1], "govuk.bank_holidays:bank_holiday.GBR.GB-EAW:2022-01-03");
      assert.notEqual(ids[0], ids[1]);
    });
  });

  it("does NOT fire on a refusal", async () => {
    const store = fakeStore({ family: "observed" });
    bankHoliday(store);
    await withWriter(store, async (base) => {
      const res = await call(base + decisionPath(EVENT), { token: reviewerToken, body: { outcome: "refused", reason: "SYNTHETIC: not citable" } });
      assert.equal(res.status, 201);
      assert.equal(store.knowledgeWrites.length, 0);
    });
  });

  it("does NOT fire on the synthetic family, even for a bank_holiday", async () => {
    const store = fakeStore({ family: "synthetic" });
    bankHoliday(store);
    await withWriter(store, async (base) => {
      assert.equal((await approve(base)).status, 201);
      assert.equal(store.knowledgeWrites.length, 0);
    });
  });

  it("does NOT fire on a non-bank_holiday observed item", async () => {
    const store = fakeStore({ family: "observed" });
    store.quarantined.push({
      eventId: EVENT, eventType: "announcement", subject: "announcement.GBR", sourceId: "govuk.bank_holidays",
      reason: "REVIEW_REQUIRED", payloadHash: "c".repeat(64), sourceTimestamp: null,
      envelope: envelope(), provenanceClass: "real", submittedBy: SUBMITTER,
    });
    await withWriter(store, async (base) => {
      assert.equal((await approve(base)).status, 201);
      assert.equal(store.knowledgeWrites.length, 0);
    });
  });

  it("is idempotent: a duplicate decision is a 409 and writes no second record", async () => {
    const store = fakeStore({ family: "observed" });
    bankHoliday(store);
    await withWriter(store, async (base) => {
      assert.equal((await approve(base)).status, 201);
      assert.equal((await approve(base)).status, 409);
      assert.equal(store.knowledgeWrites.length, 1);
    });
  });

  it("fails closed: if the decision's log is unwritable, the whole thing rolls back and no knowledge is written", async () => {
    const store = fakeStore({ family: "observed", logUnavailable: "decide" });
    bankHoliday(store);
    await withWriter(store, async (base) => {
      const res = await approve(base);
      assert.equal(res.status, 503);
      assert.equal(store.knowledgeWrites.length, 0);
      assert.equal(store.decisions.length, 0, "the decision rolled back too");
    });
  });

  it("the authorized read path serves the written record to the reviewer, and refuses an unauthenticated caller", async () => {
    const store = fakeStore({ family: "observed" });
    bankHoliday(store);
    await withWriter(store, async (base) => {
      await approve(base);
      const unauth = await call(base + KNOWLEDGE, { method: "GET" });
      assert.ok(unauth.status === 401 || unauth.status === 403, `unauthenticated read must be refused, got ${unauth.status}`);
      const res = await call(base + KNOWLEDGE, { method: "GET", token: reviewerToken });
      assert.equal(res.status, 200);
      const items = res.body!.items as Array<Record<string, unknown>>;
      assert.equal(items.length, 1);
      assert.equal(items[0]!.fact_id, "govuk.bank_holidays:bank_holiday.GBR");
      assert.match(String(items[0]!.source), /Open Government Licence v3\.0/);
      assert.equal(items[0]!.confidence, "reviewer_approved");
    });
  });
});
