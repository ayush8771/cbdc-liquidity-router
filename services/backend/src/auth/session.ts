import { createHash, randomBytes } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import { ApiError } from "../middleware/errors.js";
import type { AuthUser } from "./devAuth.js";
import { neverThrows, type SecurityLog, type SessionStore, type StoredSession } from "./sessionStore.js";

// Cookie sessions for AUTH_MODE=oidc (contract v0.5 §2; AD10-D4, approved
// under D-27).
//
// - The cookie holds an opaque 256-bit id. The store holds only its SHA-256,
//   so a database read yields no usable cookie.
// - The table is the single owner of session state. There is no in-process
//   cache, so a DELETE is visible to the next reader with no invalidation
//   step, which is what session-specific revocation needs.
// - A store that cannot be read yields 503, never 401 and never a granted
//   request (D-27 C4: authentication never fails open).
// - Nothing here logs a cookie, a session id or a header.

export const SESSION_COOKIE = "cbdc_session";
/** Contract v0.5 §2: 30 minutes idle. */
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
/** Contract v0.5 §2: 8 hours absolute, never extended. */
export const ABSOLUTE_TIMEOUT_MS = 8 * 60 * 60 * 1000;
/**
 * shortcut: the idle window is only written back when it has moved by more
 * than this, so a busy session costs one UPDATE a minute rather than one per
 * request. Idle expiry is therefore accurate to within this much. Upgrade to a
 * write per request if the idle bound ever has to be exact.
 */
const TOUCH_INTERVAL_MS = 60 * 1000;

/** The authenticated principal and the session it came from. */
export interface SessionPrincipal {
  user: AuthUser;
  /** SHA-256 of the session id: the session's identity everywhere server-side. */
  sessionIdSha256: string;
}

declare module "express-serve-static-core" {
  interface Request {
    /** Present on a protected route under AUTH_MODE=oidc. */
    session?: SessionPrincipal;
  }
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** A new session id: 32 random bytes, base64url. Never logged, never stored. */
export function newSessionId(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * One cookie's value from a Cookie header, or undefined.
 *
 * Hand-rolled rather than a dependency (D-27 R3). Cookie values are not
 * percent-decoded: everything this backend sets is already base64url or hex,
 * and decoding would invent characters the sender never sent.
 */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (header === undefined) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    return value === "" ? undefined : value;
  }
  return undefined;
}

export interface CookieOptions {
  maxAgeMs?: number;
  path?: string;
  /** Only with TLS. The loopback pilot has none (AD10-D8), so it stays off there. */
  secure: boolean;
}

/**
 * A Set-Cookie value. `SameSite=Lax`, not `Strict`: the OIDC callback is a
 * cross-site top-level GET navigation from the IdP and `Strict` would withhold
 * the cookie on it (contract v0.5 §2). `Lax` still withholds it on every
 * cross-site non-safe method, and the origin rule and required custom header
 * of contract v0.5 §4 are the controls there.
 */
export function cookieHeader(name: string, value: string, options: CookieOptions): string {
  const parts = [`${name}=${value}`, `Path=${options.path ?? "/"}`, "HttpOnly", "SameSite=Lax"];
  if (options.secure) parts.push("Secure");
  if (options.maxAgeMs !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAgeMs / 1000)}`);
  return parts.join("; ");
}

export function clearedCookieHeader(name: string, options: CookieOptions): string {
  return `${cookieHeader(name, "", { ...options, maxAgeMs: 0 })}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

/** True when the request reached us over TLS (directly or through the proxy). */
export function isSecureRequest(req: Request): boolean {
  return req.protocol === "https" || req.get("X-Forwarded-Proto")?.split(",")[0]?.trim() === "https";
}

/** The store could not be read or written. Always 503, never a granted request. */
export function storeUnavailable(): ApiError {
  return new ApiError(
    503,
    "SESSION_STORE_UNAVAILABLE",
    "The session store is unavailable. Try again shortly.",
    {},
    { "Retry-After": "2" },
  );
}

export interface SessionAuthOptions {
  store: SessionStore;
  securityLog: SecurityLog;
  /** Called when a session ends, so that session's open streams close (AD10-D13). */
  onSessionEnded?: (sessionIdSha256: string) => void;
  now?: () => Date;
  idleTimeoutMs?: number;
  absoluteTimeoutMs?: number;
}

export interface SessionAuth {
  /** Express middleware: sets req.user and req.session, or throws 401 / 503. */
  middleware: RequestHandler;
  /** Issues a session and returns the Set-Cookie value. */
  issue(input: { userId: string; idpIssuer: string; idpSubject: string; secure: boolean }): Promise<string>;
  /** Ends a session: removes the row, closes its streams, logs the event. */
  revoke(sessionIdSha256: string, reason: "logout" | "session_revoked", requestId?: string): Promise<void>;
  /**
   * The seeded user for an id, or undefined when unmapped. Login never creates
   * one (D-27 R8). A store fault is 503, never "unmapped".
   */
  findUser(userId: string): Promise<AuthUser | undefined>;
  /**
   * True when the session is CONFIRMED still usable. The stream backstop calls
   * this; it returns false rather than throwing, and a store fault is also
   * false, because AD-10 §4.3 item 9 requires a check that cannot confirm the
   * session to close the stream, within one backstop interval.
   *
   * The reconnect is what distinguishes the two causes, not this call: the
   * session middleware answers 503 while the store is unreadable and 401 only
   * for a session that is genuinely gone, so a database outage never signs
   * anyone out — the D-24 client retries a 503 with backoff.
   */
  isLive(sessionIdSha256: string): Promise<boolean>;
}

export function createSessionAuth(options: SessionAuthOptions): SessionAuth {
  const { store } = options;
  // The one fail-open component cannot be allowed to break what it records.
  const securityLog = neverThrows(options.securityLog);
  const now = options.now ?? (() => new Date());
  const idleMs = options.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
  const absoluteMs = options.absoluteTimeoutMs ?? ABSOLUTE_TIMEOUT_MS;

  function expired(row: StoredSession, at: Date): boolean {
    return at.getTime() >= row.expiresAt.getTime() || at.getTime() - row.lastSeenAt.getTime() >= idleMs;
  }

  async function load(sessionId: string, requestId?: string): Promise<SessionPrincipal | undefined> {
    const idSha256 = sha256Hex(sessionId);
    let row: StoredSession | undefined;
    try {
      row = await store.load(idSha256);
    } catch {
      throw storeUnavailable();
    }
    if (row === undefined) return undefined;

    const at = now();
    if (expired(row, at)) {
      // Best effort: an expired row that cannot be removed still cannot
      // authenticate, because the check above runs on every request.
      try {
        await store.remove(idSha256);
      } catch {
        /* the row stays; it is already unusable */
      }
      securityLog({
        action: "session_expired",
        outcome: "success",
        userId: row.userId,
        sessionIdSha256: idSha256,
        requestId,
      });
      options.onSessionEnded?.(idSha256);
      return undefined;
    }

    let user: AuthUser | undefined;
    try {
      user = await store.findUser(row.userId);
    } catch {
      throw storeUnavailable();
    }
    // The user disappeared from the seed: the session cannot authorize anything.
    if (user === undefined) return undefined;

    if (at.getTime() - row.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      try {
        await store.touch(idSha256, at);
      } catch {
        throw storeUnavailable();
      }
    }
    return { user, sessionIdSha256: idSha256 };
  }

  return {
    middleware: (req, _res, next) => {
      const sessionId = readCookie(req.get("Cookie"), SESSION_COOKIE);
      if (sessionId === undefined) {
        next(new ApiError(401, "UNAUTHENTICATED", "Missing or invalid session."));
        return;
      }
      load(sessionId, req.requestId).then(
        (principal) => {
          if (principal === undefined) {
            // One message for missing, expired, revoked and unknown alike.
            next(new ApiError(401, "UNAUTHENTICATED", "Missing or invalid session."));
            return;
          }
          req.user = principal.user;
          req.session = principal;
          next();
        },
        (error) => next(error),
      );
    },

    async issue({ userId, idpIssuer, idpSubject, secure }) {
      // A new id on every login: a fixated or guessed pre-login id is useless.
      const sessionId = newSessionId();
      const createdAt = now();
      try {
        await store.create({
          idSha256: sha256Hex(sessionId),
          userId,
          createdAt,
          expiresAt: new Date(createdAt.getTime() + absoluteMs),
          idpIssuer,
          idpSubject,
        });
      } catch {
        throw storeUnavailable();
      }
      return cookieHeader(SESSION_COOKIE, sessionId, { secure, maxAgeMs: absoluteMs });
    },

    async revoke(sessionIdSha256, reason, requestId) {
      let removed = false;
      try {
        removed = await store.remove(sessionIdSha256);
      } catch {
        throw storeUnavailable();
      }
      if (removed) {
        securityLog({ action: reason, outcome: "success", sessionIdSha256, requestId });
        options.onSessionEnded?.(sessionIdSha256);
      }
    },

    async findUser(userId) {
      try {
        return await store.findUser(userId);
      } catch {
        throw storeUnavailable();
      }
    },

    async isLive(sessionIdSha256) {
      let row: StoredSession | undefined;
      try {
        row = await store.load(sessionIdSha256);
      } catch {
        // Cannot confirm, so not live (AD-10 §4.3 item 9). An open stream is
        // closed within one backstop interval rather than kept open for the
        // length of an outage. Confidentiality over availability here: the
        // client reconnects at once and gets 503, never 401, so it retries
        // with backoff and the session survives the outage.
        return false;
      }
      return row !== undefined && !expired(row, now());
    },
  };
}

/** Sets a Set-Cookie header without dropping one already queued. */
export function appendSetCookie(res: Response, value: string): void {
  const existing = res.getHeader("Set-Cookie");
  if (existing === undefined) res.setHeader("Set-Cookie", value);
  else res.setHeader("Set-Cookie", [...(Array.isArray(existing) ? existing : [String(existing)]), value]);
}
