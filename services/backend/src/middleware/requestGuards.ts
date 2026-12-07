import type { RequestHandler } from "express";
import { neverThrows, type SecurityLog } from "../auth/sessionStore.js";
import { ApiError } from "./errors.js";

// Origin, CSRF and per-user rate limiting (contract v0.5 §4, §6; AD10-D5 and
// AD10-D7, approved under D-27).
//
// Applied by METHOD AND PREFIX — any non-safe method under /api/ — never by a
// list of routes, so an endpoint added later cannot fall through. The one
// exception is the OIDC callback, a top-level cross-site GET navigation
// protected by state, PKCE and nonce instead.
//
// Hand-rolled rather than a dependency (D-27 R3): the whole policy is the two
// tables of contract v0.5 §4 and one fixed-window counter.

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface OriginGuardOptions {
  /** This deployment's own origin, e.g. "http://localhost:8080". */
  appOrigin: string | undefined;
  /** Paths exempt from the non-safe rules; the OIDC callback is a safe GET anyway. */
  exemptPaths?: readonly string[];
  securityLog?: SecurityLog;
  /** Header required on every non-safe /api/ request. */
  requiredHeader?: string;
}

export const REQUIRED_CSRF_HEADER = "X-Requested-With";

/**
 * Contract v0.5 §4. Without a configured appOrigin the origin comparison
 * cannot be made, so only the Fetch Metadata and custom-header rules apply —
 * which is the AUTH_MODE=dev case, where there is no cookie to abuse.
 */
export function originGuard(options: OriginGuardOptions): RequestHandler {
  const exempt = new Set(options.exemptPaths ?? []);
  const securityLog = neverThrows(options.securityLog);
  const header = options.requiredHeader ?? REQUIRED_CSRF_HEADER;

  return (req, _res, next) => {
    if (!req.path.startsWith("/api/") || exempt.has(req.path)) {
      next();
      return;
    }
    const origin = req.get("Origin");
    const safe = SAFE_METHODS.has(req.method);

    // "null" is sent by sandboxed frames, file: pages and some redirects. It is
    // never treated as same-origin.
    if (origin === "null") {
      securityLog({
        action: "origin_refused",
        outcome: "refused",
        requestId: req.requestId,
        detail: "Origin: null",
      });
      next(new ApiError(403, "ORIGIN_REFUSED", "Request refused: untrusted origin."));
      return;
    }
    if (origin !== undefined && options.appOrigin !== undefined && origin !== options.appOrigin) {
      securityLog({
        action: "origin_refused",
        outcome: "refused",
        requestId: req.requestId,
        detail: "foreign Origin",
      });
      next(new ApiError(403, "ORIGIN_REFUSED", "Request refused: untrusted origin."));
      return;
    }

    if (safe) {
      // Browsers commonly omit Origin on a same-origin GET, which is how the
      // fetch-based stream is opened. Fetch Metadata decides those; an absent
      // Sec-Fetch-Site (old browsers, non-browser clients) is allowed on safe
      // methods only, because a SameSite cookie is not sent cross-site anyway.
      const site = req.get("Sec-Fetch-Site");
      if (site !== undefined && site !== "same-origin" && site !== "none") {
        securityLog({
          action: "origin_refused",
          outcome: "refused",
          requestId: req.requestId,
          detail: `Sec-Fetch-Site: ${site === "same-site" || site === "cross-site" ? site : "unrecognised"}`,
        });
        next(new ApiError(403, "ORIGIN_REFUSED", "Request refused: untrusted origin."));
        return;
      }
      next();
      return;
    }

    // Non-safe: Origin must be present and must match.
    if (origin === undefined) {
      securityLog({
        action: "origin_refused",
        outcome: "refused",
        requestId: req.requestId,
        detail: "missing Origin on a state-changing request",
      });
      next(new ApiError(403, "ORIGIN_REFUSED", "Request refused: untrusted origin."));
      return;
    }
    // A cross-site form cannot set a custom header.
    if (req.get(header) === undefined) {
      securityLog({
        action: "csrf_refused",
        outcome: "refused",
        requestId: req.requestId,
        detail: `missing ${header}`,
      });
      next(new ApiError(403, "CSRF_REFUSED", `Request refused: the ${header} header is required.`));
      return;
    }
    next();
  };
}

export interface RateLimitOptions {
  /** Requests allowed per window, per user. */
  limit: number;
  windowMs: number;
  /** Concurrent requests allowed per user, 0 for no concurrency limit. */
  inFlight?: number;
  now?: () => number;
  securityLog?: SecurityLog;
}

interface Bucket {
  windowStart: number;
  count: number;
  inFlight: number;
}

/**
 * Per-user limits (contract v0.5 §6). Keyed by the authenticated user id, so
 * the key space is bounded by the seeded user count — unlike an IP key, which
 * behind Docker's published ports is the gateway for every client and would be
 * both unbounded and useless (AD10-D7 accepts the Nginx per-IP layer as weak).
 *
 * Mount AFTER authentication: it needs req.user.
 */
export function rateLimit(options: RateLimitOptions): RequestHandler {
  const now = options.now ?? (() => Date.now());
  const securityLog = neverThrows(options.securityLog);
  const inFlightLimit = options.inFlight ?? 0;
  const buckets = new Map<string, Bucket>();

  function refuse(req: Parameters<RequestHandler>[0], retryAfterMs: number): ApiError {
    securityLog({
      action: "rate_limited",
      outcome: "refused",
      userId: req.user?.userId,
      requestId: req.requestId,
      detail: `${req.method} ${req.path}`,
    });
    return new ApiError(429, "RATE_LIMITED", "Too many requests. Try again shortly.", {}, {
      "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))),
    });
  }

  return (req, res, next) => {
    const key = req.user?.userId;
    if (key === undefined) {
      next();
      return;
    }
    const at = now();
    let bucket = buckets.get(key);
    if (bucket === undefined || at - bucket.windowStart >= options.windowMs) {
      bucket = { windowStart: at, count: 0, inFlight: bucket?.inFlight ?? 0 };
      buckets.set(key, bucket);
    }
    if (bucket.count >= options.limit) {
      next(refuse(req, bucket.windowStart + options.windowMs - at));
      return;
    }
    if (inFlightLimit > 0 && bucket.inFlight >= inFlightLimit) {
      next(refuse(req, 1000));
      return;
    }
    bucket.count += 1;
    bucket.inFlight += 1;
    let settled = false;
    const release = () => {
      if (settled) return;
      settled = true;
      const current = buckets.get(key);
      if (current !== undefined && current.inFlight > 0) current.inFlight -= 1;
    };
    // "finish" covers a normal response, "close" an aborted one.
    res.once("finish", release);
    res.once("close", release);
    next();
  };
}
