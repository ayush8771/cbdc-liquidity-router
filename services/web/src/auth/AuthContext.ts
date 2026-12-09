import { createContext, useContext } from "react";
import type { ApiClient } from "../api/client";
import type { MeResponse } from "../api/types";
import type { AuthMode } from "./authMode";

/**
 * - `restoring`: a token was found in sessionStorage and is being checked.
 * - `signedOut`: no valid session.
 * - `signedIn`: `GET /auth/me` accepted the token; `user` is set.
 */
export type AuthStatus = "restoring" | "signedOut" | "signedIn";

/**
 * Why a signed-out visitor is told something on the sign-in page:
 * - `expired`: a token that was accepted (or saved) is no longer accepted (401);
 * - `unavailable`: a saved session couldn't be checked (the API didn't answer properly).
 */
export type SessionNotice = "expired" | "unavailable" | "logoutUnconfirmed";

export type SignInResult =
  | { ok: true; user: MeResponse }
  /** `invalid`: the API answered 401. `unavailable`: any other failure, so nothing is known about the token. */
  | { ok: false; reason: "invalid" | "unavailable" };

export type AuthContextValue = {
  status: AuthStatus;
  user: MeResponse | null;
  sessionNotice: SessionNotice | null;
  /** Which credential this build uses (contract v0.5 §1). */
  authMode: AuthMode;
  /**
   * `dev` only: validates the pasted token with GET /auth/me and keeps it only
   * if it is accepted. In `oidc` mode no token exists; use startSignIn().
   */
  signIn(token: string): Promise<SignInResult>;
  /**
   * `oidc` only: leaves the app for the identity provider, as a plain
   * top-level navigation (contract v0.5 §3), so CSP form-action 'self' holds.
   * It does not return: the callback brings the browser back signed in.
   */
  startSignIn(): void;
  /**
   * `dev`: clears the token; there is no server-side session to end.
   * `oidc`: POSTs /auth/logout, which deletes the session row and closes that
   * session's streams, then clears the local state either way, so a failed
   * request still signs the user out of this tab.
   */
  signOut(): void;
  /** The API client every screen uses: it adds this session's token, and ends the session on a 401. */
  api: ApiClient;
  /**
   * Opens the observation stream (Phase 3 D-24, AD-1 §3.3.4) with this session's bearer token. The token
   * stays inside the auth module. A 401 ends the session like any other request's, unless the attempt
   * belongs to a session that has since ended; then the response is discarded unread. The caller aborts it.
   * It is not part of `api`: that client buffers whole responses and reaches only /api/v1.
   */
  openObservationStream(signal: AbortSignal): Promise<Response>;
  /**
   * Sends one displayed-context claim (Phase 3.5-S2, AD-7 §8; AD-11 P-6). Like
   * `openObservationStream` this is NOT part of `api`: it is a single narrow
   * capability, so observation code can send a claim without reaching the API
   * client (AD-6 B-8). It resolves whatever the server answers and never
   * throws: a claim is advisory, so a failure must stay invisible to the
   * caller and can never reach a routing path (AD-6 §6.1, T-9).
   */
  postContextClaim(body: unknown): Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside an AuthProvider.");
  return value;
}
