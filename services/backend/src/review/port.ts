// The Phase 3.6-S review storage port (AD-12 Part B §6; AD-11 P-4, P-5, P-10;
// AD-1 §2.2 C-11, C-12).
//
// This module imports NO routing, mapper, inference-client, observation or
// knowledge module, so AD-6 B-3's import graph gains no path between them and
// `src/memory/`, `data/knowledge/` and the Stage 1E layer stay unreachable from
// here. That is what keeps the knowledge layer unwritten BY CONSTRUCTION rather than by
// intention: there is no function in this feature that can write a fact.
//
// A port rather than direct Prisma calls so the check order, the bounds, the
// reviewer-versus-submitter rule and the append-only behaviour can be tested
// without a Postgres instance. The live privilege split is asserted separately,
// against a real database, by `npm run db:roles:verify`.

/** AD-4 §6's closed reason set. Only REVIEW_REQUIRED is reachable in this slice. */
export const QUARANTINE_REASONS = [
  "FUTURE_SOURCE_TIMESTAMP",
  "VALUE_OUT_OF_RANGE",
  "VALUE_JUMP",
  "REVIEW_REQUIRED",
] as const;
export type QuarantineReason = (typeof QUARANTINE_REASONS)[number];

/**
 * The event types the review path accepts. Deliberately NOT `fx_rate`: an FX
 * value is displayable, and whether a quarantined FX observation can ever be
 * released is still `[OPEN]` in AD-12 §6.2. Admitting one here would decide
 * that open question by accident.
 */
export const REVIEWABLE_EVENT_TYPES = ["announcement", "bank_holiday"] as const;
export type ReviewableEventType = (typeof REVIEWABLE_EVENT_TYPES)[number];

export const REVIEW_OUTCOMES = ["approved", "refused"] as const;
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number];

/** A validated synthetic item, as the port stores it (AD-11 P-4). */
export interface QuarantineItem {
  readonly eventId: string;
  readonly eventType: ReviewableEventType;
  readonly subject: string;
  readonly sourceId: string;
  readonly reason: QuarantineReason;
  readonly payloadHash: string;
  readonly sourceTimestamp: Date | null;
  readonly envelope: unknown;
  /**
   * Phase 3.6-L-partial S3. AD-4 §3.2's class, decided by `validateIntake`
   * from the envelope's own markers and the caller's flag -- never taken from
   * the submitter's word alone. `real` is possible only for the one Gate
   * 3-approved source, and a real row is readable by
   * `cbdc_review_reader_observed` alone (AD11-D5, S2).
   */
  readonly provenanceClass: "synthetic" | "real";
  /** The authenticated intake submitter. Never a reviewer (D-2). */
  readonly submittedBy: string;
}

/**
 * One queue entry as the store reads it. The envelope is the stored one; what
 * the ROUTE serves differs by family -- under L-G1' the observed family's
 * payload is released to the authenticated reviewer with its OGL attribution
 * (see `reviewerObservedPayload` in routes.ts).
 */
export interface QueueEntry {
  readonly eventId: string;
  readonly eventType: ReviewableEventType;
  readonly subject: string;
  readonly sourceId: string;
  readonly reason: QuarantineReason;
  readonly payloadHash: string;
  readonly insertedAt: Date;
  readonly envelope: unknown;
}

/** A decision, as the port appends it (AD-11 P-5; AD11-D4 — always a new row). */
export interface Decision {
  readonly quarantineEventId: string;
  readonly evidenceDigest: string;
  readonly outcome: ReviewOutcome;
  readonly reviewerRef: string;
  readonly reason: string;
  /** Set on an approval only: the new superseding event (AD-4 §6). */
  readonly supersedingEventId: string | null;
}

/**
 * Phase 3.6-L (A-1): the one knowledge-update an APPROVAL may append, in the
 * SAME transaction as the decision (atomic; fail-closed — if it cannot be
 * written the whole decision rolls back). Built entirely from the reviewed
 * item and its validated envelope; carries no reviewer prose. This is the
 * Phase-3 ledger only, never the feasibility knowledge layer (W-4).
 */
export interface KnowledgeWrite {
  readonly quarantineEventId: string;
  readonly factId: string;
  readonly payloadHash: string;
  /** The citation: source id plus the binding OGL v3.0 attribution. */
  readonly source: string;
  readonly sourceTimestamp: Date | null;
  readonly confidence: string;
  readonly validationStatus: string;
}

/** One knowledge-update row, as the authorized read path serves it. */
export interface KnowledgeRecord extends KnowledgeWrite {
  readonly id: string;
  readonly createdAt: Date;
}

/**
 * The security events a review mutation writes, IN ITS OWN TRANSACTION
 * (AD-10 §6 case (a); owner decision D-6, option (i), 4 December 2026).
 *
 * Case (a) names exactly these mutations: "a review approval or refusal, a
 * reviewer-identity row in the P-10 family". For each, the security event and
 * the mutation are written in ONE database transaction, so both exist or
 * neither does, and a logging failure ROLLS THE MUTATION BACK and yields 503.
 *
 * This is the one FAIL-CLOSED path in the review module. Every other security
 * event here -- an authorization refusal, which mutates nothing -- stays
 * fail-open and outside every transaction, which is AD-10 §6's default.
 */
export const REVIEW_SECURITY_ACTIONS = ["review_approved", "review_refused", "reviewer_enrolled"] as const;
export type ReviewSecurityAction = (typeof REVIEW_SECURITY_ACTIONS)[number];

export interface ReviewSecurityEvent {
  readonly action: ReviewSecurityAction;
  /** The authenticated actor. Never a name, an email or a token. */
  readonly userId: string;
  readonly requestId?: string;
  /** A fixed reason string. Never a token, cookie, header, claim set or payload. */
  readonly detail: string;
}

/**
 * The durable security log could not be written, so the mutation was rolled
 * back and nothing partial remains (AD-10 §6 case (a)). The caller turns this
 * into a 503; the stdout fallback is NEVER sufficient evidence for case (a),
 * so the mutation must not be allowed to stand.
 */
export class SecurityLogUnavailableError extends Error {
  constructor(readonly cause: unknown) {
    super("the durable security log could not be written; the review mutation was rolled back");
    this.name = "SecurityLogUnavailableError";
  }
}

/** An authenticated reviewer's stable, opaque P-10 reference (AD11-D3). */
export interface ReviewerIdentity {
  /** The enrolment row's id. Never a name, email, issuer or IdP subject. */
  readonly reviewerRef: string;
  readonly active: boolean;
}

export interface ReviewStore {
  /**
   * Which provenance family this store reads: `"synthetic"` by default,
   * `"observed"` when it was given the observed reader's connection.
   *
   * The queue route needs it because the OBSERVED family holds **real provider
   * content**, which L-G1 blocks from being displayed while D-1 is unresolved
   * (Phase 3.6-L-partial authorization §1 bound 1, acceptance criterion C-9).
   */
  readonly family: "synthetic" | "observed";
  /**
   * False when the primary key already holds this event, which the caller
   * turns into a 409. The constraint, not a prior read, is what makes a
   * redelivery safe when two intakes arrive at once.
   */
  quarantine(item: QuarantineItem): Promise<boolean>;
  /** Oldest first, bounded by `limit`. Only undecided items appear. */
  queue(limit: number): Promise<readonly QueueEntry[]>;
  /** Undefined when no such item exists, which the caller turns into a 404. */
  findItem(eventId: string): Promise<QueueEntry | undefined>;
  /**
   * False when the one-decision-per-item unique index already holds a
   * decision, which the caller turns into a 409.
   *
   * The P-5 row and `event` are written in ONE transaction (D-6 option (i)).
   * Throws SecurityLogUnavailableError if the event cannot be written, having
   * rolled the decision back.
   *
   * Phase 3.6-L (A-1): when `knowledge` is given (an APPROVAL of a real observed
   * item, with the writer enabled), one KnowledgeUpdate row is appended in the
   * SAME transaction. If that insert fails, the decision rolls back too
   * (atomic, fail-closed). It is written only when the decision is genuinely
   * new (count === 1), so it is idempotent on the one-decision-per-item index.
   */
  decide(decision: Decision, event: ReviewSecurityEvent, knowledge?: KnowledgeWrite): Promise<boolean>;
  /**
   * Phase 3.6-L: the authorized knowledge-layer read path. Newest first,
   * bounded by `limit`. Reviewer-authenticated at the route. SELECT only.
   */
  knowledgeUpdates(limit: number): Promise<readonly KnowledgeRecord[]>;
  /**
   * The caller's P-10 identity, enrolling it on first use. `active` is false
   * once a deactivation row names the enrolment, and such a caller is refused.
   *
   * An enrolment is itself a case (a) mutation, so when one is written it is
   * written in one transaction with its security event, on the same terms.
   */
  reviewerIdentity(
    issuer: string,
    subject: string,
    userId: string,
    event: Omit<ReviewSecurityEvent, "action">,
  ): Promise<ReviewerIdentity>;
}

/** AD-12 §6's bounds. Announcement text is short, synthetic and ASCII. */
export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_QUEUE_LIMIT = 100;
export const DEFAULT_QUEUE_LIMIT = 20;
export const MAX_REASON_CHARS = 500;
/** AD-10 v0.2 §5.3's per-user limit for /api/rt/v1 state-changing requests. */
export const REVIEW_RATE_LIMIT = 30;
export const REVIEW_RATE_WINDOW_MS = 60_000;
