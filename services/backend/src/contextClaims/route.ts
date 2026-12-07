// POST /api/rt/v1/context-claims (AD-7 §8, §8.1), Phase 3.5-S2.
//
// Check order, exactly as AD-7 §8.1 lays it out. Steps 1 to 4 are middleware
// composed in app.ts and run BEFORE this handler, so Origin and CSRF are
// decided before the body is read:
//
//   1 authentication  -> 401   (authenticated)
//   2 Origin          -> 403   (originGuard, by method and prefix)
//   3 CSRF header     -> 403   (originGuard)
//   4 rate limit      -> 429   (rateLimit, 30/min per user)
//   5 body            -> 422   below
//   6 ownership       -> 404 / 403 / 422 below
//   7 one per record  -> 409   below, enforced by the P-6 unique constraint
//
// AD-6 §6.1: a failed or missing claim never blocks, delays or rolls back a
// routing record or its audit row. Nothing here is reachable from a routing,
// mapper or inference-client module, and the claim is never read back — there
// is no GET, no list and no UI display of it.

import type { RequestHandler } from "express";
import { ApiError } from "../middleware/errors.js";
import { CLAIM_WINDOW_MS, type ContextClaimStore } from "./port.js";
import { validateClaim } from "./validate.js";

export function createContextClaim(store: ContextClaimStore, now: () => number = Date.now): RequestHandler {
  return (req, res, next) => {
    // Step 1 is the `authenticated` middleware; this is a safety net, so a
    // mounting mistake cannot store a claim with no user.
    const userId = req.user?.userId;
    if (userId === undefined) {
      next(new ApiError(401, "UNAUTHORIZED", "Authentication is required."));
      return;
    }

    // Step 5. The 8 KiB bound is applied by the body parser mounted in app.ts.
    const parsed = validateClaim(req.body);
    if (!parsed.ok) {
      next(new ApiError(422, "VALIDATION_ERROR", "Request failed validation.", { errors: parsed.errors }));
      return;
    }
    const claim = parsed.claim;

    // Steps 6 and 7 are asynchronous, so errors go through next() rather than
    // being thrown: an async throw would not reach the error handler.
    void (async () => {
      try {
        // Step 6. Ownership is decided ONLY from the persisted record id and
        // its createdById (AD-7 §8.1's identifier rule): never from
        // X-Request-Id or v0.4's requestId, which are client-supplied
        // correlation strings.
        const record = await store.findRecord(claim.requestKind, claim.recordId);
        if (record === undefined) {
          next(new ApiError(404, "NOT_FOUND", "Unknown resource."));
          return;
        }
        // Stricter than v0.4 §3.1's read visibility: only the submitting user
        // may attach a claim, because a claim asserts what THAT user saw.
        if (record.createdById !== userId) {
          next(new ApiError(403, "FORBIDDEN", "Only the submitting user may attach a context claim."));
          return;
        }
        if (now() - record.createdAt.getTime() > CLAIM_WINDOW_MS) {
          next(
            new ApiError(422, "VALIDATION_ERROR", "Request failed validation.", {
              errors: ["record_id: the record is older than the five-minute claim window"],
            }),
          );
          return;
        }

        // Step 7. The store reports the unique-constraint violation; the
        // constraint, not a prior read, is what makes this safe when two
        // claims arrive at once.
        const stored = await store.insert({
          requestKind: claim.requestKind,
          recordId: claim.recordId,
          capturedAt: claim.capturedAt,
          userId,
          items: claim.items,
        });
        if (!stored) {
          next(new ApiError(409, "CLAIM_EXISTS", "A context claim is already recorded for this record."));
          return;
        }
        // 204: the claim is write-only, so there is nothing to return, and the
        // UI shows nothing about it either way (AD-7 §8 "Failure").
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    })();
  };
}
