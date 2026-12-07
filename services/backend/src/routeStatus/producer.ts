import type { RequestHandler } from "express";
import type { RouteStatusKind, RouteStatusPort } from "./port.js";

// The response-observing producer (AD-7 §5.3, decision AD7-D8(a)).
//
// Mounted in app.ts on POST /api/v1/transactions and POST /api/v1/comparisons,
// AFTER the authentication middleware and BEFORE the handler, so no
// T-7-protected route file changes. It wraps `res.json` for one response only,
// captures primitive fields from the FIRST successful send, and publishes from
// `res.on("finish")` — never from inside the wrapper. It never modifies the
// body or headers, and no error of its own can alter, delay or fail the
// response.

interface Capture {
  status: number;
  id?: string;
  code?: string;
}

/** AD-7 §5.3 step 3: the only fields read out of a response body. */
function captureFrom(status: number, body: unknown): Capture | undefined {
  if (status === 201) {
    const id = (body as { id?: unknown } | null)?.id;
    return typeof id === "string" ? { status, id } : { status };
  }
  if (status >= 400) {
    const error = (body as { error?: { code?: unknown; details?: { transactionId?: unknown } } } | null)?.error;
    const id = error?.details?.transactionId;
    const code = error?.code;
    if (typeof id === "string") return { status, id, code: typeof code === "string" ? code : undefined };
  }
  return { status };
}

export function routeStatusProducer(port: RouteStatusPort, kind: RouteStatusKind): RequestHandler {
  return (req, res, next) => {
    // The authenticated user, copied into this closure now (§5.3 step 1); the
    // `finish` handler never reads `req` again.
    const userId = req.user?.userId;
    if (userId === undefined) return next();

    let capture: Capture | undefined;
    const originalJson = res.json.bind(res) as (body?: unknown) => unknown;
    res.json = function patchedJson(body?: unknown) {
      const status = res.statusCode;
      const result = originalJson(body);
      // Only the first successful send is captured; a later failing write
      // can never overwrite it.
      if (capture === undefined) {
        try {
          capture = captureFrom(status, body);
        } catch {
          capture = { status };
        }
      }
      return result;
    } as typeof res.json;

    res.on("finish", () => {
      const captured = capture;
      // A response that ends without `finish` (client abort, destroy)
      // publishes nothing; the v0.4 record stays authoritative.
      if (captured === undefined) return;
      try {
        if (captured.status === 201 && captured.id !== undefined) {
          port.publish({ userId, kind, recordId: captured.id, status: "completed" });
        } else if (captured.status >= 400 && captured.id !== undefined) {
          // Only a persisted failure has a record id; a 422, 409, 401 or 403
          // persists nothing and produces no status.
          port.publish({ userId, kind, recordId: captured.id, status: "failed", code: captured.code });
        }
      } catch {
        // Never surfaced: publication is after the response (§5.3 step 4).
      }
    });
    next();
  };
}
