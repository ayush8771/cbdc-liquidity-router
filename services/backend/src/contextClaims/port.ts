// The context-claims storage port (AD-7 §8.1 "Owning module").
//
// This module imports NO routing, mapper, inference-client or observation
// module, so AD-6 B-3's import graph gains no path between them and T-16's
// graph is unchanged. The two operations below are the ONLY database access
// this feature is permitted: a read-only ownership lookup on the P-1 record,
// and the P-6 insert.
//
// A port rather than a direct Prisma call so the check order, the bounds and
// the T-9 independence property can be tested without a Postgres instance.

export type RequestKind = "transaction" | "comparison";

/** AD-7 §8's closed item schema. Nothing else is ever stored. */
export interface ClaimItem {
  /** The observation event, or null when the value shown had none. */
  readonly event_id: string | null;
  readonly subject: string;
  readonly label: string;
  readonly freshness: "fresh" | "stale" | "unavailable";
  /** The age the browser displayed, in milliseconds. */
  readonly age_ms: number;
}

/** The validated claim, as the port stores it. */
export interface ContextClaim {
  readonly requestKind: RequestKind;
  /** The persisted v0.4 record id. Never X-Request-Id (AD-7 §8.1). */
  readonly recordId: string;
  /** The client's clock: informational only, never used for authorization. */
  readonly capturedAt: Date;
  readonly userId: string;
  readonly items: readonly ClaimItem[];
}

/** Exactly the three columns AD-7 §8.1 permits the ownership lookup to read. */
export interface OwnedRecord {
  readonly id: string;
  readonly createdById: string;
  readonly createdAt: Date;
}

export interface ContextClaimStore {
  /** Undefined when no such record exists, which the caller turns into a 404. */
  findRecord(kind: RequestKind, recordId: string): Promise<OwnedRecord | undefined>;
  /**
   * False when the (requestKind, recordId) unique constraint already holds a
   * claim, which the caller turns into a 409. The constraint — not this return
   * value — is what makes the one-claim-per-record rule safe against two
   * concurrent requests (AD-11 P-6, AD-7 §8 non-blocking 4).
   */
  insert(claim: ContextClaim): Promise<boolean>;
}

/** AD-7 §8's bounds. */
export const MAX_ITEMS = 50;
export const MAX_BODY_BYTES = 8 * 1024;
/** A claim is accepted only this long after the record's createdAt. */
export const CLAIM_WINDOW_MS = 5 * 60 * 1000;
/** AD-10 v0.2 §5.3's per-user limit for /api/rt/v1 state-changing requests. */
export const CLAIM_RATE_LIMIT = 30;
export const CLAIM_RATE_WINDOW_MS = 60_000;
