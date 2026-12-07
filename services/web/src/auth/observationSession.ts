import { useAuth, type AuthContextValue } from "./AuthContext";

/**
 * The only part of the session observation code may read (AD-6 B-8): no `api`, no `signIn`. Observation files
 * may import this module but not `AuthContext` (lint), so the normal API client is out of reach by type and by lint.
 *
 * Phase 3.5-S2 adds `postContextClaim`, the SECOND narrow capability, for the
 * displayed-context claim of AD-7 §8. It is deliberately a single function and
 * not the API client: observation code can send one claim shape to one path and
 * nothing else, so B-8's property — that observation code cannot reach routing
 * requests or their state — is unchanged.
 */
export type ObservationSession = Pick<AuthContextValue, "status" | "openObservationStream" | "postContextClaim">;

export function useObservationSession(): ObservationSession {
  const { status, openObservationStream, postContextClaim } = useAuth();
  return { status, openObservationStream, postContextClaim };
}
