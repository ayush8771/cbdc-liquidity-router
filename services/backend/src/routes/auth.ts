import type { RequestHandler } from "express";
import { authenticatedUser } from "../auth/devAuth.js";
import { canUseExperimentalPolicies } from "../auth/policies.js";

// GET /api/v1/auth/me (API contract §3.0; v0.5 §3 reports the active mode).
export const authMe = (authMode: "dev" | "oidc" = "dev"): RequestHandler => (req, res) => {
  const user = authenticatedUser(req);
  res.json({
    userId: user.userId,
    email: user.email,
    role: user.role,
    authMode,
    permissions: { experimentalPolicies: canUseExperimentalPolicies(user.role) },
  });
};
