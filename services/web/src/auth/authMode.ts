/**
 * How the browser authenticates (API contract v0.5 §1). Exactly one mode is
 * active, chosen once from `VITE_AUTH_MODE` at build or dev-server start
 * (main.tsx), and it must match the backend's `AUTH_MODE`: a backend honours
 * bearer tokens or session cookies, never both.
 *
 * - `dev` (the default): a pasted development token, held in memory and
 *   mirrored to `sessionStorage` (v0.4 §3.0). Unchanged.
 * - `oidc`: an `HttpOnly` session cookie the browser sends on its own. No
 *   credential exists in JavaScript at all; sign-in is a top-level navigation
 *   to the backend, and sign-out is a request to it.
 *
 * It is not a secret.
 */
export type AuthMode = "dev" | "oidc";

/** `oidc` only for exactly "oidc"; anything else, or nothing, is `dev`. */
export function authModeFromEnv(value: unknown): AuthMode {
  return value === "oidc" ? "oidc" : "dev";
}

/** Contract v0.5 §3: a plain top-level navigation, never a form submit. */
export const LOGIN_PATH = "/api/v1/auth/login";
export const LOGOUT_PATH = "/auth/logout";

/**
 * Contract v0.5 §4: required on every state-changing request under `/api/`.
 * A cross-site form cannot set a custom header.
 */
export const CSRF_HEADER = "X-Requested-With";
export const CSRF_HEADER_VALUE = "fetch";
