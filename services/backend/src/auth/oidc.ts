import { randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import * as client from "openid-client";
import type { OidcAuthConfig } from "../config/config.js";
import type { Logger } from "../logger.js";
import { ApiError } from "../middleware/errors.js";
import {
  appendSetCookie,
  clearedCookieHeader,
  cookieHeader,
  isSecureRequest,
  readCookie,
  SESSION_COOKIE,
  type SessionAuth,
} from "./session.js";
import { neverThrows, type SecurityLog } from "./sessionStore.js";

// OpenID Connect authorization code flow with PKCE (contract v0.5 §3;
// AD10-D3, approved under D-27 with correction C2).
//
// Every one of PKCE, `state` and `nonce` is generated per login, held
// SERVER-SIDE, and required at the callback. `openid-client` (panva) performs
// the signature, issuer, audience, expiry, `nonce` and PKCE verification; this
// module additionally refuses before the token request if any check is
// missing, and re-compares the `nonce` afterwards, so a future change to the
// library's defaults cannot silently drop a check.
//
// Replay: the flow record is consumed (deleted) the first time a callback
// presents it, so the same `state` cannot be used twice.
//
// Login never creates a `User` row (D-27 R8). The configured claim must equal
// an existing seeded `User.id`; an unmapped subject is refused and recorded.
//
// Nothing here logs a code, a token, a claim set, a cookie or a session id.

/** The browser-side handle on a login attempt. Holds only an opaque flow id. */
export const FLOW_COOKIE = "cbdc_login";
/** A login attempt must be completed within this long. */
export const FLOW_TTL_MS = 10 * 60 * 1000;
/** shortcut: in-process flow store, so a restart invalidates in-flight logins (the user simply signs in again). Upgrade to a table if the backend is ever run as more than one process. */
//
// Sized so the approved edge throttle cannot reach it: 60 r/m (AD-10 §5.3.1) over the 10-minute
// FLOW_TTL_MS is at most ~600 live attempts, and a flow is a few hundred bytes. At 500 a flood
// could reach the cap, and the cap used to evict the OLDEST attempt — which is a live one
// belonging to someone still at the provider's login form, whose callback was then refused.
// Nothing is evicted any more: at the cap a NEW attempt is refused instead (fail closed), so one
// client can never displace another's login.
const MAX_FLOWS = 5000;

interface Flow {
  state: string;
  nonce: string;
  pkceCodeVerifier: string;
  createdAt: number;
  storageFallback: boolean;
}

export interface OidcAuthOptions {
  config: OidcAuthConfig;
  sessions: SessionAuth;
  securityLog: SecurityLog;
  logger: Logger;
  /** Where a successful login lands. Defaults to "/". */
  appOrigin?: string;
  /** Injectable for tests; otherwise OIDC discovery against the issuer. */
  discover?: () => Promise<client.Configuration>;
  /**
   * Injectable for tests; otherwise `openid-client`'s authorization code
   * grant, which performs the signature, issuer, audience, expiry, nonce and
   * PKCE verification. A test can assert exactly which checks were handed to
   * it (D-27 C2); the cryptographic verification itself stays the library's.
   */
  exchange?: (
    configuration: client.Configuration,
    currentUrl: URL,
    checks: client.AuthorizationCodeGrantChecks,
  ) => Promise<{ claims(): client.IDToken | undefined }>;
  now?: () => number;
  /** Injectable for tests only; production uses MAX_FLOWS. */
  maxFlows?: number;
}

export interface OidcAuth {
  login: RequestHandler;
  callback: RequestHandler;
  logout: RequestHandler;
}

/** A refusal the user may see. It never says which check failed. */
function refused(): ApiError {
  return new ApiError(403, "LOGIN_REFUSED", "Sign-in could not be completed. Start again.");
}

export function createOidcAuth(options: OidcAuthOptions): OidcAuth {
  const { config, sessions, logger } = options;
  const securityLog = neverThrows(options.securityLog);
  const now = options.now ?? (() => Date.now());
  const flows = new Map<string, Flow>();
  const maxFlows = options.maxFlows ?? MAX_FLOWS;

  // Discovery is lazy and cached, so the backend starts even when the IdP is
  // down, exactly as it starts with the database down. A failed discovery is
  // not cached, so the next attempt retries.
  let discovered: Promise<client.Configuration> | undefined;
  const discover =
    options.discover ??
    (async () => {
      if (config.metadataUrl === undefined) {
        return await client.discovery(new URL(config.issuerUrl), config.clientId, config.clientSecret);
      }
      // The browser and this process reach the provider at different
      // addresses, so the document is fetched from the internal one and its
      // own `issuer` is taken as authoritative (see OidcAuthConfig.metadataUrl).
      // Every id_token is still verified against that issuer.
      const response = await fetch(config.metadataUrl, {
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`provider metadata returned ${response.status}`);
      const metadata = (await response.json()) as client.ServerMetadata;
      if (typeof metadata.issuer !== "string" || metadata.issuer === "") {
        throw new Error("provider metadata has no issuer");
      }
      return new client.Configuration(metadata, config.clientId, config.clientSecret);
    });

  async function configuration(): Promise<client.Configuration> {
    if (discovered === undefined) {
      discovered = discover()
        .then((configured) => {
          // The loopback pilot has no TLS (AD10-D8) and the issuer is an
          // internal Compose address. Applied here, not inside discover(), so
          // an injected discover() in a test behaves exactly as production.
          if (config.allowInsecureIssuer) client.allowInsecureRequests(configured);
          return configured;
        })
        .catch((error: unknown) => {
          discovered = undefined;
          throw error;
        });
    }
    return discovered;
  }

  function dropExpiredFlows(): void {
    const cutoff = now() - FLOW_TTL_MS;
    for (const [id, flow] of flows) if (flow.createdAt < cutoff) flows.delete(id);
  }

  const flowCookieOptions = (secure: boolean) => ({
    secure,
    path: "/api/v1/auth",
    maxAgeMs: FLOW_TTL_MS,
  });

  const login: RequestHandler = (req, res, next) => {
    void (async () => {
      try {
        const configured = await configuration();
        const pkceCodeVerifier = client.randomPKCECodeVerifier();
        const codeChallenge = await client.calculatePKCECodeChallenge(pkceCodeVerifier);
        const state = client.randomState();
        const nonce = client.randomNonce();
        const flowId = randomBytes(32).toString("base64url");

        dropExpiredFlows();
        // A flood of login starts must not grow without bound, and must not
        // cost anyone else their login: this refuses the NEW attempt rather
        // than evicting an existing one, so a flood denies only itself.
        if (flows.size >= maxFlows) {
          securityLog({
            action: "rate_limited",
            outcome: "refused",
            requestId: req.requestId,
            detail: "too many login attempts in flight",
          });
          logger.warn("login refused: the in-flight attempt limit is reached", {
            requestId: req.requestId,
            inFlight: flows.size,
          });
          // 503 with Retry-After: the one non-302 the contract documents for
          // this endpoint, and the condition is temporary and server-side.
          next(
            new ApiError(503, "IDP_UNAVAILABLE", "The identity provider is unavailable. Try again shortly.", {}, {
              "Retry-After": "5",
            }),
          );
          return;
        }
        flows.set(flowId, {
          state, nonce, pkceCodeVerifier, createdAt: now(),
          storageFallback: req.query?.storage === "fallback",
        });

        const url = client.buildAuthorizationUrl(configured, {
          redirect_uri: config.redirectUri,
          scope: "openid profile email",
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
          state,
          nonce,
        });
        appendSetCookie(res, cookieHeader(FLOW_COOKIE, flowId, flowCookieOptions(isSecureRequest(req))));
        // 302 to the IdP. Reached by a plain top-level navigation, never a form
        // submit, so CSP form-action 'self' stays correct (contract v0.5 §3).
        res.redirect(302, url.href);
      } catch (error) {
        logger.error("login could not be started", {
          requestId: req.requestId,
          // The message can name the issuer host, so only the class is logged.
          error: error instanceof Error ? error.name : "unknown",
        });
        next(
          new ApiError(503, "IDP_UNAVAILABLE", "The identity provider is unavailable. Try again shortly.", {}, {
            "Retry-After": "5",
          }),
        );
      }
    })();
  };

  const callback: RequestHandler = (req, res, next) => {
    void (async () => {
      const requestId = req.requestId;
      const secure = isSecureRequest(req);
      // Whatever happens, this attempt is over: clear the flow cookie.
      appendSetCookie(res, clearedCookieHeader(FLOW_COOKIE, flowCookieOptions(secure)));

      const flowId = readCookie(req.get("Cookie"), FLOW_COOKIE);
      const flow = flowId === undefined ? undefined : flows.get(flowId);
      if (flowId !== undefined) flows.delete(flowId); // consumed: no replay (O-5)
      if (flow === undefined) {
        // No flow: no cookie, an expired attempt, a restart, or a replay of a
        // callback whose flow was already consumed.
        securityLog({
          action: flowId === undefined ? "login_refused_state" : "login_refused_replay",
          outcome: "refused",
          requestId,
          detail: flowId === undefined ? "no login flow cookie" : "login flow already used or expired",
        });
        next(refused());
        return;
      }
      if (now() - flow.createdAt > FLOW_TTL_MS) {
        securityLog({ action: "login_refused_replay", outcome: "refused", requestId, detail: "login flow expired" });
        next(refused());
        return;
      }

      // C2: refuse before the token request if any check is absent, so a
      // library default can never silently drop one.
      if (!flow.state || !flow.nonce || !flow.pkceCodeVerifier) {
        securityLog({ action: "login_refused_pkce", outcome: "refused", requestId, detail: "incomplete login flow" });
        next(refused());
        return;
      }

      const currentUrl = new URL(config.redirectUri);
      currentUrl.search = new URL(req.originalUrl, currentUrl).search;

      let claims: client.IDToken | undefined;
      try {
        const configured = await configuration();
        const exchange = options.exchange ?? client.authorizationCodeGrant;
        const tokens = await exchange(configured, currentUrl, {
          expectedState: flow.state,
          expectedNonce: flow.nonce,
          pkceCodeVerifier: flow.pkceCodeVerifier,
        });
        claims = tokens.claims();
      } catch (error) {
        const name = error instanceof Error ? error.message : "";
        const action = /state/i.test(name)
          ? "login_refused_state"
          : /nonce/i.test(name)
            ? "login_refused_nonce"
            : "login_refused_pkce";
        securityLog({ action, outcome: "refused", requestId, detail: "authorization code grant refused" });
        logger.warn("login refused at the token endpoint", {
          requestId,
          error: error instanceof Error ? error.name : "unknown",
        });
        next(refused());
        return;
      }

      if (claims === undefined) {
        securityLog({ action: "login_refused_nonce", outcome: "refused", requestId, detail: "no id_token returned" });
        next(refused());
        return;
      }
      // Belt and braces over the library's own check (C2).
      if (claims.nonce !== flow.nonce) {
        securityLog({ action: "login_refused_nonce", outcome: "refused", requestId, detail: "nonce mismatch" });
        next(refused());
        return;
      }

      const claimValue = claims[config.userIdClaim];
      const userId = typeof claimValue === "string" ? claimValue.trim() : "";
      const user = userId === "" ? undefined : await sessions.findUser(userId);
      if (user === undefined) {
        // D-27 R8: login never creates a User row. An unmapped subject is
        // refused, and the refusal is durable evidence.
        securityLog({
          action: "login_refused_unmapped_subject",
          outcome: "refused",
          idpIssuer: claims.iss,
          idpSubject: claims.sub,
          requestId,
          detail: `no seeded user for the ${config.userIdClaim} claim`,
        });
        next(refused());
        return;
      }

      const setCookie = await sessions.issue({
        userId: user.userId,
        idpIssuer: claims.iss,
        idpSubject: claims.sub,
        secure,
      });
      appendSetCookie(res, setCookie);
      securityLog({
        action: "login",
        outcome: "success",
        userId: user.userId,
        idpIssuer: claims.iss,
        idpSubject: claims.sub,
        requestId,
      });
      // A fixed local path: never a redirect target taken from the request.
      const landing = options.appOrigin === undefined ? "/" : `${options.appOrigin}/`;
      if (flow.storageFallback) {
        // UI resume receipt only. The HttpOnly session remains the sole credential.
        const receipt = randomBytes(32).toString("base64url");
        const name = secure ? "__Host-cbdc_oidc_return" : "cbdc_oidc_return";
        appendSetCookie(res, `${name}=${receipt}; Path=/; SameSite=Strict; Max-Age=60${secure ? "; Secure" : ""}`);
        res.redirect(302, `${landing}#oidc-return=${receipt}`);
        return;
      }
      res.redirect(302, landing);
    })();
  };

  const logout: RequestHandler = (req, res, next) => {
    void (async () => {
      try {
        const sessionIdSha256 = req.session?.sessionIdSha256;
        if (sessionIdSha256 !== undefined) {
          await sessions.revoke(sessionIdSha256, "logout", req.requestId);
        }
        appendSetCookie(res, clearedCookieHeader(SESSION_COOKIE, { secure: isSecureRequest(req) }));
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    })();
  };

  return { login, callback, logout };
}
