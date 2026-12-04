// The Phase 3.6-S review storage port (AD-12 Part B §6; AD-11 P-4, P-5, P-10;
// AD-1 §2.2 C-11, C-12).
//
// This module imports NO routing, mapper, inference-client, observation or
// knowledge module, so AD-6 B-3's import graph gains no path between them and
// `src/memory/`, `data/knowledge/` and the Stage 1E layer stay unreachable from
// here. That is what keeps Gate 2 closed BY CONSTRUCTION rather than by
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
  /** The authenticated intake submitter. Never a reviewer (D-2). */
  readonly submittedBy: string;
}

/** One queue entry as the reviewer sees it. The envelope is returned verbatim. */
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

/** An authenticated reviewer's stable, opaque P-10 reference (AD11-D3). */
export interface ReviewerIdentity {
  /** The enrolment row's id. Never a name, email, issuer or IdP subject. */
  readonly reviewerRef: string;
  readonly active: boolean;
}

export interface ReviewStore {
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
   */
  decide(decision: Decision): Promise<boolean>;
  /**
   * The caller's P-10 identity, enrolling it on first use. `active` is false
   * once a deactivation row names the enrolment, and such a caller is refused.
   */
  reviewerIdentity(issuer: string, subject: string, userId: string): Promise<ReviewerIdentity>;
}

/** AD-12 §6's bounds. Announcement text is short, synthetic and ASCII. */
export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_QUEUE_LIMIT = 100;
export const DEFAULT_QUEUE_LIMIT = 20;
export const MAX_REASON_CHARS = 500;
/** AD-10 v0.2 §5.3's per-user limit for /api/rt/v1 state-changing requests. */
export const REVIEW_RATE_LIMIT = 30;
export const REVIEW_RATE_WINDOW_MS = 60_000;
