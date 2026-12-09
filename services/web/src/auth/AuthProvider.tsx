import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { API_BASE_PATH, ApiError, createApiClient, INVALID_RESPONSE, type ApiClient } from "../api/client";
import { isMeResponse, type MeResponse } from "../api/types";
import { AuthContext, type AuthContextValue, type AuthStatus, type SessionNotice, type SignInResult } from "./AuthContext";
import { authModeFromEnv, CSRF_HEADER, CSRF_HEADER_VALUE, LOGIN_PATH, type AuthMode } from "./authMode";
import { tokenStore, type TokenStore } from "./tokenStore";

const LOGOUT_KEY = "cbdc.oidcLogoutPending";

function logoutPending(): boolean | null {
  try {
    const storage = window.sessionStorage;
    const pending = storage.getItem(LOGOUT_KEY) === "1";
    // Reserve the same space for either state before restoring a cookie session.
    storage.setItem(LOGOUT_KEY, pending ? "1" : "0");
    return pending;
  } catch {
    // Restoration requires access to this tab's pending sign-out state.
    return null;
  }
}

// Only a fresh server callback can supply both halves of this short-lived receipt.
function returnCookieName(): string {
  return window.location.protocol === "https:" ? "__Host-cbdc_oidc_return" : "cbdc_oidc_return";
}

function clearReturnReceipt(): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${returnCookieName()}=; Path=/; SameSite=Strict; Max-Age=0${secure}`;
}

function explicitLoginReturned(): boolean {
  const match = /^#oidc-return=([A-Za-z0-9_-]{43})$/.exec(window.location.hash);
  return match !== null && document.cookie.split("; ").includes(`${returnCookieName()}=${match[1]}`);
}

function rememberLogout(pending: boolean): void {
  try {
    window.sessionStorage.setItem(LOGOUT_KEY, pending ? "1" : "0");
  } catch {
    // Local sign-out and the server request still run.
  }
}

type AuthProviderProps = {
  children: ReactNode;
  /** For tests. Defaults to the app's store (memory plus sessionStorage). */
  store?: TokenStore;
  /** For tests. Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  /** Contract v0.5 §1. Defaults to the build's VITE_AUTH_MODE, i.e. `dev`. */
  authMode?: AuthMode;
  /** For tests. Defaults to a top-level navigation to the backend's login endpoint. */
  navigate?: (url: string) => void;
};

/** Numbers the session changes, so an answer that arrives after a newer change can be ignored. */
class AttemptCounter {
  private latest = 0;
  /** Starts a new attempt and returns its number. */
  next(): number {
    this.latest += 1;
    return this.latest;
  }
  /** Makes every attempt so far stale (a sign-out or an expiry). */
  supersede(): void {
    this.latest += 1;
  }
  isLatest(attempt: number): boolean {
    return attempt === this.latest;
  }
}

/**
 * The observation stream requests in flight (Phase 3 D-24). The epoch changes only when a session ends or a
 * new one begins (expiry, sign-out, successful sign-in), not on every sign-in attempt, so a late answer for an
 * earlier session can be told apart and dropped. Ending a session aborts every request still in flight.
 */
class ObservationAttempts {
  private epoch = 0;
  private live = new Set<AbortController>();
  current(): number {
    return this.epoch;
  }
  begin(): AbortController {
    const attempt = new AbortController();
    this.live.add(attempt);
    attempt.signal.addEventListener("abort", () => this.live.delete(attempt), { once: true });
    return attempt;
  }
  endSession(): void {
    this.epoch += 1;
    for (const attempt of [...this.live]) attempt.abort();
  }
}

/** The observation stream's path: the only place it appears (AD-1 v0.5 §3.3.4). */
const OBSERVATION_STREAM_PATH = "/api/rt/v1/observations/stream";

/** The context-claim path (Phase 3.5-S2; AD-7 §8). The only place it appears. */
const CONTEXT_CLAIM_PATH = "/api/rt/v1/context-claims";

function ownOriginUrl(path: string): string {
  // As in the API client: resolve against the page's own origin where `fetch` can't take a relative URL.
  return typeof globalThis.location !== "undefined" && globalThis.location.origin !== "null"
    ? new URL(path, globalThis.location.origin).href
    : path;
}

const observationStreamUrl = () => ownOriginUrl(OBSERVATION_STREAM_PATH);
const contextClaimUrl = () => ownOriginUrl(CONTEXT_CLAIM_PATH);

type Session = { status: AuthStatus; user: MeResponse | null; notice: SessionNotice | null };

/** Asks the API who this token belongs to. Throws ApiError, or INVALID_RESPONSE for a body that isn't a session. */
async function fetchMe(client: ApiClient): Promise<MeResponse> {
  const me = await client.get<unknown>("/auth/me");
  if (!isMeResponse(me)) {
    throw new ApiError({ status: 200, code: INVALID_RESPONSE, message: "The server's response could not be read." });
  }
  return me;
}

/**
 * Holds the session (arch §8.3). The token is validated with GET /auth/me before
 * it is kept, held in memory and mirrored to sessionStorage, and cleared on
 * sign-out and on any 401 from the API client.
 */
export function AuthProvider({ children, store = tokenStore, fetchImpl, authMode, navigate }: AuthProviderProps) {
  const mode = authMode ?? authModeFromEnv(import.meta.env.VITE_AUTH_MODE);
  const cookieSession = mode === "oidc";
  const [session, setSession] = useState<Session>(() => {
    const storagePending = cookieSession ? logoutPending() : false;
    const pending = storagePending === true || (storagePending === null && !explicitLoginReturned());
    return {
      status: !pending && (cookieSession || store.get()) ? "restoring" : "signedOut",
      user: null,
      notice: pending ? "logoutUnconfirmed" : null,
    };
  });
  // A newer sign-in attempt, sign-out or expiry makes an older answer irrelevant.
  const [attempts] = useState(() => new AttemptCounter());

  const [streams] = useState(() => new ObservationAttempts());
  const endSessionEpoch = useCallback(() => streams.endSession(), [streams]);

  const expire = useCallback(() => {
    endSessionEpoch();
    attempts.supersede();
    store.clear();
    // Only a live (or being-restored) session can expire; a late 401 after sign-out changes nothing.
    setSession((current) => (current.status === "signedOut" ? current : { status: "signedOut", user: null, notice: "expired" }));
  }, [store, attempts, endSessionEpoch]);

  const api = useMemo(
    () => createApiClient({ getToken: () => store.get(), authMode: mode, onUnauthorized: expire, fetchImpl }),
    [store, expire, fetchImpl, mode],
  );

  // A token saved by an earlier page load, or the cookie the browser may still
  // hold: check once, then decide.
  useEffect(() => {
    if (session.status !== "restoring") return;
    if (explicitLoginReturned()) {
      clearReturnReceipt();
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
    const attempt = attempts.next();
    void fetchMe(api).then(
      (user) => {
        if (!attempts.isLatest(attempt)) return;
        setSession({ status: "signedIn", user, notice: null });
      },
      () => {
        // A 401 already ended the session through `expire`, which also superseded this attempt.
        if (!attempts.isLatest(attempt)) return;
        // The token couldn't be checked. Keep it for the next reload, but don't act signed in.
        setSession({ status: "signedOut", user: null, notice: "unavailable" });
      },
    );
    // Runs once, for the token found at start-up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signIn = useCallback(
    async (rawToken: string): Promise<SignInResult> => {
      const token = rawToken.trim();
      const attempt = attempts.next();
      // A separate client that tries this one token and ends no session on a 401.
      const probe = createApiClient({ getToken: () => token, fetchImpl });
      try {
        const user = await fetchMe(probe);
        if (!attempts.isLatest(attempt)) return { ok: false, reason: "unavailable" };
        endSessionEpoch();
        store.set(token);
        setSession({ status: "signedIn", user, notice: null });
        return { ok: true, user };
      } catch (error) {
        return { ok: false, reason: error instanceof ApiError && error.status === 401 ? "invalid" : "unavailable" };
      }
    },
    [store, fetchImpl, attempts, endSessionEpoch],
  );

  const logoutInFlight = useRef(false);
  const signOut = useCallback(() => {
    if (logoutInFlight.current) return;
    endSessionEpoch();
    const attempt = attempts.next();
    store.clear();
    if (cookieSession) {
      rememberLogout(true);
      clearReturnReceipt();
    }
    setSession({ status: "signedOut", user: null, notice: cookieSession ? "logoutUnconfirmed" : null });
    // The server-side session must end too (contract v0.5 §3). The local state
    // is cleared first and whatever the request does: a failed sign-out must
    // still sign the user out of this tab, and the session expires on its own.
    if (cookieSession) {
      logoutInFlight.current = true;
      // A direct fetch, not the API client: logout answers 204 with no body,
      // which the client would reject as an invalid response.
      void (fetchImpl ?? ((input, init) => globalThis.fetch(input, init)))(`${API_BASE_PATH}/auth/logout`, {
        method: "POST",
        headers: { [CSRF_HEADER]: CSRF_HEADER_VALUE },
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }).then((response) => {
        if ((response.status === 204 || response.status === 401) && attempts.isLatest(attempt)) {
          rememberLogout(false);
          setSession({ status: "signedOut", user: null, notice: null });
        }
      }).catch(() => {
        // The HttpOnly session cookie may still be valid. Keep the unconfirmed notice.
      }).finally(() => {
        logoutInFlight.current = false;
      });
    }
  }, [store, attempts, endSessionEpoch, cookieSession, fetchImpl]);

  // Contract v0.5 §3: a plain top-level navigation, never a form submit, so
  // CSP form-action 'self' needs no identity-provider origin.
  const startSignIn = useCallback(() => {
    if (!cookieSession || session.notice === "logoutUnconfirmed") return;
    const pending = logoutPending();
    if (pending === true) return;
    const path = pending === null ? `${LOGIN_PATH}?storage=fallback` : LOGIN_PATH;
    if (navigate) navigate(path);
    else globalThis.location.assign(path);
  }, [cookieSession, navigate, session.notice]);

  const openObservationStream = useCallback(
    async (signal: AbortSignal): Promise<Response> => {
      const epoch = streams.current();
      const token = store.get();
      const attempt = streams.begin();
      const forward = () => attempt.abort();
      if (signal.aborted) attempt.abort();
      else signal.addEventListener("abort", forward, { once: true });
      attempt.signal.addEventListener("abort", () => signal.removeEventListener("abort", forward), { once: true });

      // AD7-D7(a) explicit negotiation: this client reads 1.0 and 1.1. A
      // server that sends 1.1 types without this header would be a fault.
      const headers: Record<string, string> = {
        Accept: "text/event-stream",
        "X-Observations-Protocol-Accept": "1.0, 1.1",
      };
      if (token && !cookieSession) headers.Authorization = `Bearer ${token}`;
      // No redirects (a credential must not follow one), no cache, and never a Last-Event-ID: no replay.
      // In dev mode no cookie is sent at all; in oidc mode the session cookie is the credential and goes
      // same-origin only (contract v0.5 §7).
      const response = await (fetchImpl ?? ((input, init) => globalThis.fetch(input, init)))(observationStreamUrl(), {
        method: "GET",
        headers,
        credentials: cookieSession ? "same-origin" : "omit",
        redirect: "error",
        cache: "no-store",
        signal: attempt.signal,
      });
      if (epoch !== streams.current()) {
        // The session this attempt was issued for has ended: drop the answer unread, 401 included.
        void response.body?.cancel().catch(() => {});
        throw new DOMException("The session ended.", "AbortError");
      }
      // R7: the epoch check above already proved this answer belongs to the
      // CURRENT session, so a 401 here always means that session has ended.
      // Keying this on token presence would have been dead code under a cookie
      // session, where no token exists, and the session would never expire.
      if (response.status === 401) expire();
      return response;
    },
    [store, fetchImpl, expire, streams, cookieSession],
  );

  const postContextClaim = useCallback(
    async (body: unknown): Promise<void> => {
      const token = store.get();
      // AD-10 v0.2 §5.1: own origin only, plus the required CSRF header. The
      // guards run server-side before the body is read (AD-7 §8.1).
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      };
      if (token && !cookieSession) headers.Authorization = `Bearer ${token}`;
      try {
        const response = await (fetchImpl ?? ((input, init) => globalThis.fetch(input, init)))(contextClaimUrl(), {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          credentials: cookieSession ? "same-origin" : "omit",
          redirect: "error",
          cache: "no-store",
        });
        // A 401 ends the session exactly as any other request's does; every
        // other status, 409 included, is simply dropped.
        if (response.status === 401) expire();
        void response.body?.cancel().catch(() => {});
      } catch {
        // A claim is advisory (AD-7 §8): a transport failure is a gap in the
        // record, never an error anything else can see.
      }
    },
    [store, fetchImpl, expire, cookieSession],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status: session.status,
      user: session.user,
      sessionNotice: session.notice,
      authMode: mode,
      signIn,
      startSignIn,
      signOut,
      api,
      openObservationStream,
      postContextClaim,
    }),
    [session, mode, signIn, startSignIn, signOut, api, openObservationStream, postContextClaim],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
