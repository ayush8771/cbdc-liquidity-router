// Phase 3.6-S3: the human review queue (AD-12 Part B §6; AD-1 §2.2 C-12).
//
// Three routes, all under /api/rt/v1/review, all mounted only when the store is
// provided — so with the feature off the paths do not exist and fall through to
// the existing 404 handler, which is the D-24 default.
//
//   POST /review/quarantine              intake of a synthetic item   (NOT a reviewer)
//   GET  /review/queue                   the undecided items          (reviewer only)
//   POST /review/items/:eventId/decision approve or refuse            (reviewer only)
//
// REVIEWER IS NEVER THE SUBMITTER (owner decision D-2; AD11-D9; AD-10 S-11).
// The rule is enforced by REFUSING THE REVIEWER ROLE AT INTAKE, not by
// comparing a submitter to a reviewer after the fact. That is deliberate: it
// makes self-review structurally impossible rather than checked, so there is no
// self-review path and NO WAIVER PATH IN CODE (AD10-D19), and no owner waiver
// is created or needed. In the intended flow the submitter is the synthetic
// generator's harness account; a human reviewer cannot submit at all.
//
// Check order, as AD-10 §5.3 and AD-7 §8.1 lay it out. Steps 1 to 4 are
// middleware composed in app.ts and run BEFORE these handlers, so Origin and
// CSRF are decided before any body is read:
//
//   1 authentication  -> 401
//   2 Origin          -> 403   (originGuard, by method and prefix)
//   3 CSRF header     -> 403   (originGuard)
//   4 rate limit      -> 429   (30/min per user)
//   5 role            -> 403   below, and a refusal is logged as authz_refused
//   6 body            -> 422   below
//   7 item            -> 404   below
//   8 one per item    -> 409   below, enforced by the P-5 unique index
//
// A-1 (Gate 2 APPROVED; owner-authorized under D-26): with the knowledge writer
// ON, an APPROVAL of a real observed bank_holiday appends ONE KnowledgeUpdate
// row, atomically with the decision. That ledger is NOT the feasibility
// knowledge layer: this module imports no knowledge, memory, routing, mapper,
// inference-client or observation module, and names none of the Python
// feasibility files or the Stage 1E cap, so a row it writes can never reach a
// PPO or routing-feasibility decision (W-4). With the writer OFF (the default)
// an approval produces a P-5 row and a superseding event id and stops.

import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { ApiError } from "../middleware/errors.js";
import { neverThrows, type SecurityLog } from "../auth/sessionStore.js";
import {
  DEFAULT_QUEUE_LIMIT,
  MAX_QUEUE_LIMIT,
  SecurityLogUnavailableError,
  type KnowledgeWrite,
  type QueueEntry,
  type ReviewStore,
} from "./port.js";
import { evidenceDigest, validateDecision, validateIntake } from "./validate.js";

/**
 * The P-10 mapping's issuer. AD11-D3 maps an authenticated `(iss, sub)` to an
 * opaque reference; under D-27 R8 the IdP subject is ALREADY mapped to a seeded
 * `User.id` before any authorization, and the role is read from that row and
 * never from an IdP claim. So the principal this maps is `User.id`, and the IdP
 * subject is deliberately NOT copied into P-10 — one fewer place holding it,
 * and the reference stays stable if the IdP subject ever changes.
 */
const PRINCIPAL_ISSUER = "cbdc.user";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * AD-10 §6 case (a)'s fail-closed outcome: the durable security log could not
 * be written, so the mutation was rolled back and NOTHING PARTIAL REMAINS.
 *
 * The refusal itself goes to the stdout fallback, which is explicitly NOT
 * durable evidence for case (a) — which is exactly why the mutation may not be
 * allowed to stand. 503 with Retry-After, never a 500: the request was
 * well-formed and authorized, and retrying it is the correct action.
 */
function securityLogUnavailable(deps: Deps, req: Parameters<RequestHandler>[0], what: string): ApiError {
  deps.securityLog({
    action: "authz_refused",
    outcome: "refused",
    userId: req.user?.userId,
    requestId: req.requestId,
    detail: `review: ${what} rolled back, the durable security log was unavailable`,
  });
  return new ApiError(
    503,
    "SERVICE_UNAVAILABLE",
    "The durable security log is unavailable; the action was not recorded and has been rolled back.",
    {},
    { "Retry-After": "5" },
  );
}

interface Options {
  readonly store: ReviewStore;
  readonly securityLog?: SecurityLog;
  /**
   * Phase 3.6-L-partial S3. Absent or false is synthetic-only, which is the
   * D-24 state and the behaviour before S3.
   */
  readonly allowRealSource?: boolean;
  /**
   * Phase 3.6-L (A-1). Absent or false means an approval writes no knowledge,
   * exactly as before. Only an explicit `true` enables the writer.
   */
  readonly knowledgeWriter?: boolean;
}

interface Deps {
  readonly store: ReviewStore;
  /** Always wrapped: a logging fault must not turn a 403 into a 500 (D-27 C4). */
  readonly securityLog: SecurityLog;
  /** S3: fail closed -- only an explicit `true` admits the one real source. */
  readonly allowRealSource: boolean;
  /**
   * Phase 3.6-L (A-1): the knowledge writer. OFF unless an explicit `true`.
   * When off, an approval writes a P-5 row and NOTHING to the knowledge ledger,
   * exactly as before. When on, an approval of a real observed bank_holiday
   * also appends one KnowledgeUpdate row, atomically with the decision.
   */
  readonly knowledgeWriter: boolean;
}

/**
 * Wraps the security log once, here, so no handler below can forget it.
 * `neverThrows` is the guarantee sessionStore.ts requires of every factory
 * that takes a SecurityLog: logging is THE one fail-open path, and
 * authorization must still fail CLOSED on top of it.
 */
export function reviewDeps(options: Options): Deps {
  return {
    store: options.store,
    securityLog: neverThrows(options.securityLog),
    allowRealSource: options.allowRealSource === true,
    knowledgeWriter: options.knowledgeWriter === true,
  };
}

/** Step 5 for the two reviewer routes, with the refusal logged (AD-10 S-11). */
function requireReviewer(deps: Deps, req: Parameters<RequestHandler>[0], action: string): string {
  const user = req.user;
  if (user === undefined) throw new ApiError(401, "UNAUTHORIZED", "Authentication is required.");
  if (user.role !== "reviewer") {
    // Fail-open logging only (D-27 C4): authorization itself fails CLOSED.
    deps.securityLog({
      action: "authz_refused",
      outcome: "refused",
      userId: user.userId,
      requestId: req.requestId,
      detail: `review: ${action} needs the reviewer role`,
    });
    throw new ApiError(403, "FORBIDDEN", "Only a reviewer may act on the review queue.");
  }
  return user.userId;
}

/**
 * POST /api/rt/v1/review/quarantine — intake (Phase 3.6-S2).
 *
 * Refuses the reviewer role outright, which is how D-2 is enforced. Everything
 * it accepts is synthetic by all four AD-4 §3.2 markers; real observed data
 * cannot be admitted, because the table has no privilege-level provenance
 * separation (AD11-D5 unimplemented; 3.4-S exit L-5).
 */
export function quarantineIntake(deps: Deps): RequestHandler {
  return (req, res, next) => {
    const user = req.user;
    if (user === undefined) {
      next(new ApiError(401, "UNAUTHORIZED", "Authentication is required."));
      return;
    }
    // D-2, enforced structurally: a reviewer may never submit, so no reviewer
    // can ever decide an item they caused to be submitted.
    if (user.role === "reviewer") {
      deps.securityLog({
        action: "authz_refused",
        outcome: "refused",
        userId: user.userId,
        requestId: req.requestId,
        detail: "review: a reviewer may not submit an item for review",
      });
      next(new ApiError(403, "FORBIDDEN", "A reviewer may not submit an item for review."));
      return;
    }

    // Phase 3.6-L-partial S3: the flag is read ONCE, at start-up, and passed
    // in. The validator never consults the environment, so a test cannot be
    // green against a different configuration than the one that ships, and the
    // default -- `deps.allowRealSource` absent -- is synthetic-only.
    const parsed = validateIntake(req.body, { allowRealSource: deps.allowRealSource === true });
    if (!parsed.ok) {
      next(new ApiError(422, "VALIDATION_ERROR", "Request failed validation.", { errors: parsed.errors }));
      return;
    }

    void (async () => {
      try {
        const stored = await deps.store.quarantine({ ...parsed.item, submittedBy: user.userId });
        if (!stored) {
          // A redelivery of the same event_id keeps its identity (AD-4 §2), so
          // this is a normal outcome and not an error in the pipeline.
          next(new ApiError(409, "ITEM_EXISTS", "This event is already quarantined."));
          return;
        }
        res.status(201).json({ eventId: parsed.item.eventId, status: "quarantined", reason: parsed.item.reason });
      } catch (error) {
        next(error);
      }
    })();
  };
}

/**
 * Phase 3.6-L: L-G1' (owner decision D1-C, 7 December 2026). D-1 is RESOLVED on
 * the owner's OGL v3.0 evidence (`docs/PHASE3_36L_D1_LICENSING_EVIDENCE.md`),
 * and L-G1 is lifted to L-G1': the real observed payload is released to the
 * AUTHENTICATED REVIEWER, so a human reads the content they cite -- carrying the
 * exact OGL v3.0 attribution, the licence link and the non-endorsement note.
 * This is the only read path to a quarantined item and it is reviewer-only
 * (`requireReviewer`); the dashboard never uses this path and stays BLOCKED.
 *
 * Fail closed: the observed payload is never returned without its `licence`
 * block, and an item that has no payload keeps the withheld marker instead.
 * (Supersedes 3.6-L-partial's criterion C-9 for the reviewer path only.)
 */
export const OGL_ATTRIBUTION =
  "Contains public sector information licensed under the Open Government Licence v3.0.";
export const OGL_LICENCE_URL =
  "http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/";
export const OGL_NON_ENDORSEMENT =
  "This information is reproduced under the OGL v3.0 and does not imply official status or endorsement by GOV.UK or any government department.";
export const PAYLOAD_WITHHELD = "WITHHELD: no payload to attribute (L-G1' fail-closed)";

export function reviewerObservedPayload(
  family: "synthetic" | "observed",
  envelope: unknown,
): unknown {
  if (family !== "observed" || envelope === null || typeof envelope !== "object") return envelope;
  const env = envelope as Record<string, unknown>;
  // Fail closed: never emit an observed value with no attribution to attach.
  if (env.payload === null || env.payload === undefined) {
    return { ...env, payload: null, payload_withheld: PAYLOAD_WITHHELD };
  }
  // L-G1': release the payload WITH its binding attribution, so the reviewer's
  // UI can never render the value without the OGL statement and licence link.
  return {
    ...env,
    licence: {
      name: "Open Government Licence v3.0",
      attribution: OGL_ATTRIBUTION,
      licence_url: OGL_LICENCE_URL,
      non_endorsement: OGL_NON_ENDORSEMENT,
      reviewer_only: true,
      display_blocked: true,
    },
  };
}

/**
 * GET /api/rt/v1/review/queue — the undecided items, oldest first.
 *
 * A quarantined item is NEVER served as a value (AD-4 §6): this is the only
 * read path to one, it is reviewer-only, and the response is plainly a review
 * queue — the envelope is returned as DATA, with its text escaped by
 * JSON encoding and never rendered as HTML (AD-4 §4).
 */
export function reviewQueue(deps: Deps): RequestHandler {
  return (req, res, next) => {
    let reviewer: string;
    try {
      reviewer = requireReviewer(deps, req, "GET /review/queue");
    } catch (error) {
      next(error);
      return;
    }

    const raw = req.query.limit;
    let limit = DEFAULT_QUEUE_LIMIT;
    if (raw !== undefined) {
      const n = typeof raw === "string" ? Number(raw) : NaN;
      if (!Number.isSafeInteger(n) || n < 1 || n > MAX_QUEUE_LIMIT) {
        next(
          new ApiError(422, "VALIDATION_ERROR", "Request failed validation.", {
            errors: [`limit: an integer from 1 to ${MAX_QUEUE_LIMIT}`],
          }),
        );
        return;
      }
      limit = n;
    }

    void (async () => {
      try {
        const identity = await deps.store.reviewerIdentity(PRINCIPAL_ISSUER, reviewer, reviewer, {
          userId: reviewer,
          requestId: req.requestId,
          detail: "review: reviewer enrolled in P-10 on first use",
        });
        if (!identity.active) {
          next(new ApiError(403, "FORBIDDEN", "This reviewer reference has been deactivated."));
          return;
        }
        const items = await deps.store.queue(limit);
        res.status(200).json({
          items: items.map((entry) => ({
            event_id: entry.eventId,
            event_type: entry.eventType,
            subject: entry.subject,
            source_id: entry.sourceId,
            reason: entry.reason,
            payload_sha256: entry.payloadHash,
            quarantined_at: entry.insertedAt.toISOString(),
            // Verbatim, as data, for the SYNTHETIC family. It is not a value
            // and must not be displayed as one; `usage: display_only` on the
            // envelope is AD-4's own marker, and approval permits DISPLAY
            // only, never knowledge (AD-4 §6).
            //
            // For the OBSERVED family L-G1' releases the real payload to this
            // authenticated reviewer, carrying its binding OGL v3.0 attribution,
            // licence link and non-endorsement note (`licence` block). It is
            // served ONLY here, reviewer-only; the dashboard never uses this
            // path and stays blocked. The synthetic family is byte for byte as
            // it was.
            envelope: reviewerObservedPayload(deps.store.family, entry.envelope),
          })),
          // The reviewer's own opaque reference, so the UI can show whose
          // decisions are whose without ever holding a name or an email.
          reviewer_ref: identity.reviewerRef,
        });
      } catch (error) {
        // An enrolment is a case (a) mutation, so a logging failure rolls it
        // back and the read is refused rather than served without its record.
        next(error instanceof SecurityLogUnavailableError ? securityLogUnavailable(deps, req, "the reviewer enrolment") : error);
      }
    })();
  };
}

/**
 * POST /api/rt/v1/review/items/:eventId/decision — approve or refuse.
 *
 * Both outcomes are a NEW P-5 row (AD11-D4); nothing is updated or deleted.
 * An approval records the id of a new superseding event (AD-4 §6) and WRITES
 * NOTHING ELSE: it emits no envelope onto any stream in this slice, and above
 * all it writes no fact: Gate 2 is APPROVED and authorizes NO knowledge write.
 */
export function reviewDecision(deps: Deps): RequestHandler {
  return (req, res, next) => {
    let reviewer: string;
    try {
      reviewer = requireReviewer(deps, req, "POST /review/items/:eventId/decision");
    } catch (error) {
      next(error);
      return;
    }

    const eventId = req.params.eventId;
    if (typeof eventId !== "string" || !UUID.test(eventId)) {
      next(new ApiError(404, "NOT_FOUND", "Unknown resource."));
      return;
    }
    const parsed = validateDecision(req.body);
    if (!parsed.ok) {
      next(new ApiError(422, "VALIDATION_ERROR", "Request failed validation.", { errors: parsed.errors }));
      return;
    }

    void (async () => {
      try {
        const identity = await deps.store.reviewerIdentity(PRINCIPAL_ISSUER, reviewer, reviewer, {
          userId: reviewer,
          requestId: req.requestId,
          detail: "review: reviewer enrolled in P-10 on first use",
        });
        if (!identity.active) {
          next(new ApiError(403, "FORBIDDEN", "This reviewer reference has been deactivated."));
          return;
        }
        const item = await deps.store.findItem(eventId);
        if (item === undefined) {
          next(new ApiError(404, "NOT_FOUND", "Unknown resource."));
          return;
        }
        // AD11-D12 option (b): a non-payload digest, so the decision stays
        // verifiable if the evidence is ever removed, without copying the
        // payload into P-5.
        const digest = evidenceDigest(item.eventId, item.payloadHash, item.reason);
        // AD-4 §6: an approval is a NEW event that supersedes the reviewed one.
        // Its id is minted here and recorded; the event itself is not published
        // in this slice, and nothing displays it.
        const supersedingEventId = parsed.outcome === "approved" ? randomUUID() : null;

        // Phase 3.6-L (A-1): an APPROVAL of a real observed bank_holiday writes
        // one knowledge record, but ONLY with the writer enabled. Built from the
        // item and its validated envelope -- citation (source id + OGL
        // attribution), the value's timestamp, a fixed confidence and the
        // carried validation status -- never the reviewer's prose. It is NOT the
        // feasibility knowledge layer (W-4).
        const knowledge =
          deps.knowledgeWriter &&
          parsed.outcome === "approved" &&
          deps.store.family === "observed" &&
          item.eventType === "bank_holiday"
            ? knowledgeFromItem(item)
            : undefined;

        // D-6 option (i): the P-5 row and this event are one transaction, so
        // a decision can never exist without its durable security record. The
        // knowledge record, when present, joins that same transaction.
        const stored = await deps.store.decide(
          {
            quarantineEventId: item.eventId,
            evidenceDigest: digest,
            outcome: parsed.outcome,
            reviewerRef: identity.reviewerRef,
            reason: parsed.reason,
            supersedingEventId,
          },
          {
            action: parsed.outcome === "approved" ? "review_approved" : "review_refused",
            userId: reviewer,
            requestId: req.requestId,
            // A fixed shape: the item's id and the outcome, never the
            // reviewer's prose, an email or any payload field.
            detail: `review: ${parsed.outcome} item ${item.eventId}`,
          },
          knowledge,
        );
        if (!stored) {
          next(new ApiError(409, "DECISION_EXISTS", "This item has already been decided."));
          return;
        }
        res.status(201).json({
          event_id: item.eventId,
          outcome: parsed.outcome,
          reviewer_ref: identity.reviewerRef,
          evidence_digest: digest,
          superseding_event_id: supersedingEventId,
          // Said in the response so no caller can mistake what an approval is.
          effect:
            knowledge !== undefined
              ? "knowledge_update appended (A-1); never affects routing feasibility (W-4)"
              : "display_only; no knowledge-layer write",
        });
      } catch (error) {
        // Fail CLOSED (AD-10 §6 case (a)): the decision was rolled back, so it
        // is refused with 503 rather than reported as done.
        next(error instanceof SecurityLogUnavailableError ? securityLogUnavailable(deps, req, "the review decision") : error);
      }
    })();
  };
}

/**
 * Phase 3.6-L (A-1): build the knowledge record from an approved item and its
 * validated envelope. No reviewer prose, no payload text -- only provenance
 * markers and the binding OGL v3.0 attribution. The confidence of a
 * human-reviewed fact is the fixed token `reviewer_approved` (a CHECK-bounded
 * value), so the decision contract is unchanged.
 */
function knowledgeFromItem(item: QueueEntry): KnowledgeWrite {
  const env = (item.envelope ?? {}) as Record<string, unknown>;
  const timestamps = (env.timestamps ?? {}) as Record<string, unknown>;
  const validation = (env.validation ?? {}) as Record<string, unknown>;
  const payload = (env.payload ?? {}) as Record<string, unknown>;
  const ts = timestamps.source_timestamp;
  const sourceTimestamp = typeof ts === "string" && !Number.isNaN(Date.parse(ts)) ? new Date(ts) : null;
  const status = typeof validation.status === "string" ? validation.status : "unknown";
  // A bank_holiday is a single dated event; the subject is only its subdivision
  // (e.g. bank_holiday.GBR.GB-EAW), so without the date every holiday of a
  // subdivision would collapse to one factId. Append the date when present so
  // each holiday is a distinct fact; keep subject-only if a record has no date.
  const date = typeof payload.date === "string" ? payload.date : undefined;
  return {
    quarantineEventId: item.eventId,
    factId: date !== undefined ? `${item.sourceId}:${item.subject}:${date}` : `${item.sourceId}:${item.subject}`,
    payloadHash: item.payloadHash,
    source: `${item.sourceId}; ${OGL_ATTRIBUTION}`,
    sourceTimestamp,
    confidence: "reviewer_approved",
    validationStatus: status,
  };
}

/**
 * GET /api/rt/v1/review/knowledge — the authorized knowledge-layer read path
 * (A-1). Reviewer-authenticated, newest first, SELECT only. This serves the
 * Phase-3 knowledge ledger; it is NOT the feasibility knowledge base and no
 * routing or PPO code reads it (W-4).
 */
export function knowledgeLedger(deps: Deps): RequestHandler {
  return (req, res, next) => {
    try {
      requireReviewer(deps, req, "GET /review/knowledge");
    } catch (error) {
      next(error);
      return;
    }
    const raw = req.query.limit;
    let limit = DEFAULT_QUEUE_LIMIT;
    if (raw !== undefined) {
      const n = typeof raw === "string" ? Number(raw) : NaN;
      if (!Number.isSafeInteger(n) || n < 1 || n > MAX_QUEUE_LIMIT) {
        next(new ApiError(422, "VALIDATION_ERROR", "Request failed validation.", {
          errors: [`limit: an integer from 1 to ${MAX_QUEUE_LIMIT}`],
        }));
        return;
      }
      limit = n;
    }
    void (async () => {
      try {
        const items = await deps.store.knowledgeUpdates(limit);
        res.status(200).json({
          items: items.map((k) => ({
            id: k.id,
            fact_id: k.factId,
            payload_sha256: k.payloadHash,
            source: k.source,
            source_timestamp: k.sourceTimestamp?.toISOString() ?? null,
            confidence: k.confidence,
            validation_status: k.validationStatus,
            created_at: k.createdAt.toISOString(),
          })),
        });
      } catch (error) {
        next(error);
      }
    })();
  };
}
