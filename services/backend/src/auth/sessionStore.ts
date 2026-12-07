import type { AuthUser } from "./devAuth.js";

// The storage contract the cookie-session code needs (contract v0.5 §2,
// AD-11 Part A §2). The Prisma implementation is src/db/sessions.ts; this file
// has no database import, so the session logic is testable with a fake store.
//
// Every method either succeeds or throws. A thrown error means "the store
// could not be read or written", which authentication turns into 503 and never
// into a granted request (D-27 C4: authentication never fails open).

export interface NewSession {
  /** SHA-256 hex of the session id. The id itself is never stored. */
  idSha256: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  idpIssuer: string;
  idpSubject: string;
}

export interface StoredSession {
  idSha256: string;
  userId: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
}

export interface SessionStore {
  create(session: NewSession): Promise<void>;
  /** The row, or undefined when there is none. */
  load(idSha256: string): Promise<StoredSession | undefined>;
  /** Moves the idle window. */
  touch(idSha256: string, at: Date): Promise<void>;
  /** True when a row was actually removed. */
  remove(idSha256: string): Promise<boolean>;
  /**
   * The seeded user, or undefined when the id is unknown. Login never creates a
   * user (D-27 R8), so this is the only mapping from an IdP subject to a
   * principal, and `role` comes from here — never from an IdP claim.
   */
  findUser(userId: string): Promise<AuthUser | undefined>;
}

/** A security event (P-7). `action` and `outcome` are CHECK-constrained. */
export interface SecurityEventInput {
  action:
    | "login"
    | "logout"
    | "session_expired"
    | "session_revoked"
    | "login_refused_unmapped_subject"
    | "login_refused_state"
    | "login_refused_nonce"
    | "login_refused_pkce"
    | "login_refused_replay"
    | "authz_refused"
    | "origin_refused"
    | "csrf_refused"
    | "rate_limited";
  outcome: "success" | "refused";
  userId?: string;
  idpIssuer?: string;
  idpSubject?: string;
  sessionIdSha256?: string;
  requestId?: string;
  /** A fixed reason string. Never a token, cookie, header, claim set or payload. */
  detail?: string;
}

/**
 * Writes a security event, and never throws (AD-11 Part A §3, D-27 C4).
 *
 * This is the **only** fail-open path in Phase 3.2: a logging fault must not
 * block or alter a request, a sign-in or a sign-out. A failed durable write
 * falls back to stdout, marked `durable: false`. Authentication and
 * authorization do not use this escape.
 */
export type SecurityLog = (event: SecurityEventInput) => void;

/**
 * Wraps a security log so a throwing one cannot reach its caller.
 *
 * The contract above says a SecurityLog never throws, but the guarantee has to
 * be enforced where it is called, not merely documented: a fault in the one
 * fail-open component must not turn a 403 into a 500, or a sign-out into an
 * error. Every factory that takes a SecurityLog wraps it with this, so no call
 * site can forget.
 */
export function neverThrows(log: SecurityLog | undefined): SecurityLog {
  return (event) => {
    try {
      log?.(event);
    } catch {
      // Nothing to do and nowhere safe to report it: the caller is mid-request
      // and the logger itself is what failed.
    }
  };
}
