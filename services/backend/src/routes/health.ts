import type { RequestHandler } from "express";
import type { DatabaseProbe, DatabaseStatus } from "../db/health.js";
import type { InferenceHealthProbe, InferenceStatus } from "../inferenceClient/health.js";

// GET /api/v1/health, the readiness check (API contract §3.9, owner decision):
// - database unavailable                          -> HTTP 503, status "unavailable"
// - database ok, inference ok or mock             -> HTTP 200, status "ok"
//   (mock mode is a deliberate configuration, not a fault)
// - database ok, inference degraded or unavailable -> HTTP 200, status "degraded"
// The 503 body is the same Health object, not the §4 error envelope, so the
// component fields still say what failed.

export type HealthStatus = "ok" | "degraded" | "unavailable";

export function readiness(
  database: DatabaseStatus,
  inference: InferenceStatus,
): { httpStatus: 200 | 503; status: HealthStatus } {
  if (database !== "ok") return { httpStatus: 503, status: "unavailable" };
  if (inference === "ok" || inference === "mock") return { httpStatus: 200, status: "ok" };
  return { httpStatus: 200, status: "degraded" };
}

export function healthCheck(
  database: DatabaseProbe,
  inference: InferenceHealthProbe,
  // The active mode (contract v0.5 §9, D-28). "dev" under every Phase 2 and
  // D-24 stack, where v0.4's literal is what it was.
  authMode: "dev" | "oidc",
): RequestHandler {
  // Public (§3.0). Both checks run in parallel and never reject; the request
  // ID is forwarded to inference.
  return async (req, res) => {
    const [databaseStatus, inferenceStatus] = await Promise.all([database.check(), inference.check(req.requestId)]);
    const { httpStatus, status } = readiness(databaseStatus, inferenceStatus);
    res.status(httpStatus).json({
      status,
      database: databaseStatus,
      inference: inferenceStatus,
      authMode,
      time: new Date().toISOString(),
    });
  };
}

// GET /api/v1/health/live, the liveness check (API contract §3.1, §3.9; path
// and body final). Public, HTTP 200 with exactly {"status": "ok"} while the
// process can serve HTTP. It checks no dependency, neither the database nor
// inference, so a database or inference outage never makes it fail.
export const livenessCheck: RequestHandler = (_req, res) => {
  res.status(200).json({ status: "ok" });
};
