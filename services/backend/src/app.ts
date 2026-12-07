import express, { type Express, type RequestHandler } from "express";
import { createAuthenticator, requireAuth } from "./auth/devAuth.js";
import type { DevUser } from "./config/devTokens.js";
import type { ComparisonStore } from "./db/comparisons.js";
import type { DashboardRepository } from "./db/dashboard.js";
import type { ExplanationStore } from "./db/explanations.js";
import { createDatabaseProbe, type DatabaseProbe } from "./db/health.js";
import type { TransactionPersistence } from "./db/transactionPersistence.js";
import type { TransactionRepository } from "./db/transactions.js";
import { createInferenceCache, type InferenceCache } from "./inferenceClient/cache.js";
import type { InferenceClient } from "./inferenceClient/client.js";
import { createInferenceHealthProbe, type InferenceHealthProbe } from "./inferenceClient/health.js";
import { createLogger, type Logger } from "./logger.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { jsonBody } from "./middleware/jsonBody.js";
import { methodNotAllowed, methodNotAllowedError, type RouteMethods } from "./middleware/methodNotAllowed.js";
import { requestId } from "./middleware/requestId.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { originGuard, rateLimit } from "./middleware/requestGuards.js";
import type { SecurityLog } from "./auth/sessionStore.js";
import { authMe } from "./routes/auth.js";
import { createComparison, getComparison } from "./routes/comparisons.js";
import { getDashboardSummary } from "./routes/dashboard.js";
import { getTransactionExplanation } from "./routes/explanations.js";
import { healthCheck, livenessCheck } from "./routes/health.js";
import { getMeta } from "./routes/meta.js";
import { getNetwork, getScenarios } from "./routes/metadata.js";
import { replayCalendar } from "./routes/replay.js";
import { getState } from "./routes/state.js";
import { createTransaction, getTransaction, listTransactions } from "./routes/transactions.js";
import { STREAM_PATH } from "./observations/constants.js";
import { observationStream } from "./observations/route.js";
import { routeStatusProducer } from "./routeStatus/producer.js";
import { createContextClaim } from "./contextClaims/route.js";
import { CLAIM_RATE_LIMIT, CLAIM_RATE_WINDOW_MS, MAX_BODY_BYTES, type ContextClaimStore } from "./contextClaims/port.js";
import { knowledgeLedger, quarantineIntake, reviewDecision, reviewDeps, reviewQueue } from "./review/routes.js";
import {
  MAX_BODY_BYTES as REVIEW_MAX_BODY_BYTES,
  REVIEW_RATE_LIMIT,
  REVIEW_RATE_WINDOW_MS,
  type ReviewStore,
} from "./review/port.js";
import type { RouteStatusPort } from "./routeStatus/port.js";
import type { StreamHub } from "./observations/streamHub.js";

export interface AppOptions {
  logger?: Logger;
  /** Development users from the token file. With none, every protected route returns 401. */
  users?: readonly DevUser[];
  /** Database reachability. Without one, health reports the database as unavailable. */
  database?: DatabaseProbe;
  /** Inference status. Without one, health reports inference as unavailable. */
  inference?: InferenceHealthProbe;
  /** Calls to the inference service. Without one, routes that need it return 503 INFERENCE_UNAVAILABLE. */
  inferenceClient?: InferenceClient;
  /**
   * The shared inference GET cache (§5). Defaults to a new cache over
   * inferenceClient, one per app; injectable for tests (e.g. a fake clock).
   */
  inferenceCache?: InferenceCache;
  /** Transaction history and details. Without one (no DATABASE_URL), both return 500 INTERNAL_ERROR. */
  transactions?: TransactionRepository;
  /** Saving new transactions. Without one (no DATABASE_URL), POST /transactions returns 500 INTERNAL_ERROR. */
  transactionPersistence?: TransactionPersistence;
  /** Stored explanations. Without one (no DATABASE_URL), GET /transactions/:id/explanation returns 500 INTERNAL_ERROR. */
  explanations?: ExplanationStore;
  /** Dashboard aggregates. Without one (no DATABASE_URL), GET /dashboard/summary returns 500 INTERNAL_ERROR. */
  dashboard?: DashboardRepository;
  /** Stored comparisons. Without one (no DATABASE_URL), both comparison routes return 500 INTERNAL_ERROR. */
  comparisons?: ComparisonStore;
  /**
   * Phase 3 D-24 observation streams (AD-1 v0.5 §3.2). Without one (no
   * OBSERVATIONS_URL), the stream route is not registered, so it is 404.
   */
  observationStreams?: StreamHub;
  /**
   * Phase 3.5-S: the neutral route-status port (AD-7 §5.2). Without one the
   * producer is not mounted at all and the D-24 behaviour is unchanged. This
   * module is the only composer of both halves (AD-6 B-3).
   */
  routeStatusPort?: RouteStatusPort;
  /**
   * Phase 3.5-S2 (AD-7 §8). Undefined leaves the context-claims route
   * unmounted, which is the D-24 default: the path then falls through to the
   * existing 404 handler, as any unknown path does.
   */
  contextClaims?: ContextClaimStore;
  /**
   * Phase 3.6-S (AD-12 Part B §6; AD-11 P-4/P-5/P-10). Undefined leaves all
   * three review routes unmounted, which is the D-24 default: the paths then
   * fall through to the existing 404 handler, as any unknown path does. The
   * server provides a store only when REVIEW_QUEUE=on, so the feature is off
   * by default and the D-24 behaviour is unchanged.
   */
  review?: ReviewStore;
  /**
   * Phase 3.6-L-partial S3: admit the ONE Gate 3-approved real source on the
   * review intake. Absent or false is synthetic-only, which is the D-24
   * default; the server passes `true` only for REVIEW_REAL_INTAKE=on.
   */
  reviewRealIntake?: boolean;
  /**
   * Phase 3.6-L (A-1): the knowledge writer. Off by default; the server passes
   * `true` only for KNOWLEDGE_WRITER=on. When on, an approval of a real
   * observed bank_holiday appends one KnowledgeUpdate row, atomically.
   */
  knowledgeWriter?: boolean;
  /**
   * Phase 3.2 cookie sessions (contract v0.5). Without it the app keeps the
   * v0.4 development bearer check, unchanged, on every protected route.
   */
  auth?: AuthProvider;
  /** Writes P-7 security events. Fail-open: see src/db/sessions.ts. */
  securityLog?: SecurityLog;
  /**
   * This deployment's own origin, for the contract v0.5 §4 origin check.
   * Without it the origin comparison is skipped and only the Fetch Metadata
   * and custom-header rules apply.
   */
  appOrigin?: string;
}

/**
 * An authentication mode (contract v0.5 §1). Exactly one is active per
 * process: a process honours bearer tokens or session cookies, never both.
 */
export interface AuthProvider {
  mode: "dev" | "oidc";
  /** Replaces the development bearer check on every protected route. */
  authenticate: RequestHandler;
  /** Registered only when present, under /api/v1/auth (contract v0.5 §3). */
  login?: RequestHandler;
  callback?: RequestHandler;
  logout?: RequestHandler;
}

/** The contract v0.5 §3 endpoints, registered only under AUTH_MODE=oidc. */
export const AUTH_ROUTES: RouteMethods = Object.freeze({
  "/api/v1/auth/login": ["GET"],
  "/api/v1/auth/callback": ["GET"],
  "/api/v1/auth/logout": ["POST"],
});

/** Public under AUTH_MODE=oidc: login starts and ends without a session. */
export const AUTH_PUBLIC_PATHS: readonly string[] = Object.freeze([
  "/api/v1/auth/login",
  "/api/v1/auth/callback",
]);

/**
 * Exempt from the contract v0.5 §4 non-safe rules. The callback is a top-level
 * cross-site GET navigation from the IdP, protected by state, PKCE and nonce.
 */
export const ORIGIN_EXEMPT_PATHS: readonly string[] = Object.freeze(["/api/v1/auth/callback"]);

/**
 * Every registered path and its methods, for 405 responses. Keep in step with
 * the routes below; a test checks that each listed method is routed.
 */
export const API_ROUTES: RouteMethods = Object.freeze({
  "/api/v1/health": ["GET"],
  "/api/v1/health/live": ["GET"],
  "/api/v1/auth/me": ["GET"],
  "/api/v1/meta": ["GET"],
  "/api/v1/network": ["GET"],
  "/api/v1/scenarios": ["GET"],
  "/api/v1/state": ["GET"],
  "/api/v1/replay/calendar": ["GET"],
  "/api/v1/transactions": ["GET", "POST"],
  "/api/v1/transactions/:id": ["GET"],
  "/api/v1/transactions/:id/explanation": ["GET"],
  "/api/v1/comparisons": ["POST"],
  "/api/v1/comparisons/:id": ["GET"],
  "/api/v1/dashboard/summary": ["GET"],
});

/** Registered paths that need no token (§3.0, §3.9), including for their 405s. */
export const PUBLIC_PATHS: readonly string[] = Object.freeze(["/api/v1/health", "/api/v1/health/live"]);

/**
 * GET paths where HEAD is 405 instead of an implicit GET. The explanation GET
 * may call inference and store an Explanation, so HEAD must never run it.
 */
export const GET_WITHOUT_HEAD: readonly string[] = Object.freeze(["/api/v1/transactions/:id/explanation"]);

export function createApp(options: AppOptions = {}): Express {
  const logger = options.logger ?? createLogger();
  const database = options.database ?? createDatabaseProbe(undefined, logger);
  const inference = options.inference ?? createInferenceHealthProbe(undefined, logger);
  const authenticated = options.auth?.authenticate ?? requireAuth(createAuthenticator(options.users ?? []));
  const authMode = options.auth?.mode ?? "dev";
  const oidc = authMode === "oidc";
  // Registered paths and their methods, for 405s. The v0.4 table is unchanged;
  // the three v0.5 auth paths are added only when they are actually routed.
  const routeTable: RouteMethods = oidc ? { ...API_ROUTES, ...AUTH_ROUTES } : API_ROUTES;
  const publicPaths = oidc ? [...PUBLIC_PATHS, ...AUTH_PUBLIC_PATHS] : PUBLIC_PATHS;
  const client = options.inferenceClient;
  const cache = options.inferenceCache ?? (client === undefined ? undefined : createInferenceCache(client, { logger }));
  const app = express();
  app.disable("x-powered-by");

  app.use(requestId);
  app.use(requestLogger(logger));
  // Contract v0.5 §4, by method and prefix, before every route: a route added
  // later cannot fall through.
  //
  // Only under AUTH_MODE=oidc. These controls exist because a cookie is sent
  // automatically by the browser; a bearer token is not, so in dev mode they
  // would add nothing and would change approved v0.4 behaviour, which D-27 §3
  // preserves. The same goes for the per-user limits below, whose key is the
  // session's user.
  if (oidc) {
    app.use(
      originGuard({
        appOrigin: options.appOrigin,
        exemptPaths: ORIGIN_EXEMPT_PATHS,
        securityLog: options.securityLog,
      }),
    );
  }

  // Public (API contract §3.0, §3.9): readiness, 503 when the database is down.
  app.get("/api/v1/health", healthCheck(database, inference, authMode));
  // Public (§3.9): liveness, 200 {"status": "ok"}; checks no dependency.
  app.get("/api/v1/health/live", livenessCheck);

  // Contract v0.5 §3. Public: login starts and returns without a session.
  if (options.auth?.login !== undefined) app.get("/api/v1/auth/login", options.auth.login);
  if (options.auth?.callback !== undefined) app.get("/api/v1/auth/callback", options.auth.callback);
  if (options.auth?.logout !== undefined) {
    app.post("/api/v1/auth/logout", authenticated, options.auth.logout);
  }

  // Protected: auth runs per route, so unknown paths still return 404.
  app.get("/api/v1/auth/me", authenticated, authMe(authMode));
  app.get("/api/v1/meta", authenticated, getMeta(cache, client?.mode, logger));
  app.get("/api/v1/network", authenticated, getNetwork(cache, logger));
  app.get("/api/v1/replay/calendar", authenticated, replayCalendar(cache, logger));
  app.get("/api/v1/scenarios", authenticated, getScenarios(cache, logger));
  // Not cached (§3.1). HEAD is answered by this GET route, as for the other
  // read-only GETs: it calls inference but stores nothing.
  app.get("/api/v1/state", authenticated, getState(client, logger));
  app.get("/api/v1/transactions", authenticated, listTransactions(options.transactions));
  // Per-user limits (contract v0.5 §6), after authentication because the key
  // is the user id. A no-op in dev mode, as above.
  const engineLimit: RequestHandler = oidc
    ? rateLimit({ limit: 10, windowMs: 60_000, inFlight: 2, securityLog: options.securityLog })
    : (_req, _res, next) => next();
  // The route-status producer sits after authentication and before the
  // handler (AD-7 §5.3 step 1). It changes no T-7-protected route file and
  // can never alter, delay or fail the response.
  const statusProducers = (kind: "transaction" | "comparison"): RequestHandler[] =>
    options.routeStatusPort === undefined ? [] : [routeStatusProducer(options.routeStatusPort, kind)];
  app.post(
    "/api/v1/transactions",
    authenticated,
    ...statusProducers("transaction"),
    engineLimit,
    jsonBody(),
    createTransaction(options.transactionPersistence, options.inferenceClient, logger),
  );
  app.get("/api/v1/transactions/:id", authenticated, getTransaction(options.transactions, logger));
  // Before the GET route, so Express never answers this HEAD with the GET
  // handler. Authenticated first, like every protected 405 (§10 Q14): no
  // token is 401, a valid token is 405.
  app.head("/api/v1/transactions/:id/explanation", authenticated, () => {
    throw methodNotAllowedError("HEAD", "/api/v1/transactions/:id/explanation", "GET");
  });
  app.get(
    "/api/v1/transactions/:id/explanation",
    authenticated,
    getTransactionExplanation(options.explanations, client, cache, logger),
  );
  // §3.6. POST only: GET and HEAD on the collection are 405 with Allow: POST.
  app.post(
    "/api/v1/comparisons",
    authenticated,
    ...statusProducers("comparison"),
    engineLimit,
    jsonBody(),
    createComparison(options.comparisons, client, logger),
  );
  // A database read only, so HEAD is answered by this GET route.
  app.get("/api/v1/comparisons/:id", authenticated, getComparison(options.comparisons, logger));
  // Database reads only (§3.8), any role. HEAD is answered by this GET route,
  // as for the other read-only GETs.
  app.get("/api/v1/dashboard/summary", authenticated, getDashboardSummary(options.dashboard));

  // Phase 3 D-24 (AD-1 v0.5 §3.2), outside API contract v0.4 and API_ROUTES.
  // app.all with authentication first: 401 before 405, HEAD included; the
  // handler answers every other method with 405 itself.
  if (options.observationStreams !== undefined) {
    app.all(STREAM_PATH, authenticated, observationStream(options.observationStreams));
  }

  // Phase 3.5-S2 (AD-7 §8, §8.1), outside API contract v0.4 and API_ROUTES.
  // The check order is the mounting order: `authenticated` is 401 first; the
  // app-wide originGuard has already decided Origin and CSRF by method and
  // prefix, BEFORE any body is read; then the per-user limit; then the body,
  // bounded at 8 KiB; then the handler's ownership and duplicate checks.
  //
  // This endpoint writes a claim and nothing more: there is no GET, no list
  // and no read-back, so no routing, mapper or inference-client module can
  // reach it (AD-6 B-3), and a failure here cannot affect a routing record.
  if (options.contextClaims !== undefined) {
    const claimLimit: RequestHandler = oidc
      ? rateLimit({ limit: CLAIM_RATE_LIMIT, windowMs: CLAIM_RATE_WINDOW_MS, securityLog: options.securityLog })
      : (_req, _res, next) => next();
    app.post(
      "/api/rt/v1/context-claims",
      authenticated,
      claimLimit,
      jsonBody(`${MAX_BODY_BYTES}b`),
      createContextClaim(options.contextClaims),
    );
  }

  // Phase 3.6-S (AD-12 Part B §6), outside API contract v0.4 and API_ROUTES.
  // Same mounting order and the same reasoning as the context-claims route
  // above: `authenticated` is 401 first, the app-wide originGuard has already
  // decided Origin and CSRF by method and prefix before any body is read, then
  // the per-user limit, then the body, then the handler's role, item and
  // duplicate checks.
  //
  // This module is a THIRD side, like context claims. It reaches the database
  // and nothing else: it imports no routing, mapper, inference-client,
  // observation, memory or knowledge module, so AD-6 B-3's graph gains no path
  // to the feasibility knowledge layer. A-1 (owner-authorized under D-26) lets
  // an approval append one KnowledgeUpdate row through the review store's own
  // transaction when KNOWLEDGE_WRITER=on; that Phase-3 ledger never affects
  // routing feasibility (W-4), and the writer is OFF by default.
  if (options.review !== undefined) {
    const reviewLimit: RequestHandler = oidc
      ? rateLimit({ limit: REVIEW_RATE_LIMIT, windowMs: REVIEW_RATE_WINDOW_MS, securityLog: options.securityLog })
      : (_req, _res, next) => next();
    // reviewDeps wraps the security log, so a logging fault cannot turn one of
    // these 403s into a 500 (D-27 C4; AD-11 Part A §3).
    const deps = reviewDeps({
      store: options.review,
      securityLog: options.securityLog,
      allowRealSource: options.reviewRealIntake === true,
      knowledgeWriter: options.knowledgeWriter === true,
    });
    // Intake refuses the reviewer role, which is how D-2's reviewer-is-never-
    // the-submitter rule is enforced: structurally, with no waiver path.
    app.post(
      "/api/rt/v1/review/quarantine",
      authenticated,
      reviewLimit,
      jsonBody(`${REVIEW_MAX_BODY_BYTES}b`),
      quarantineIntake(deps),
    );
    app.get("/api/rt/v1/review/queue", authenticated, reviewQueue(deps));
    app.post(
      "/api/rt/v1/review/items/:eventId/decision",
      authenticated,
      reviewLimit,
      jsonBody(`${REVIEW_MAX_BODY_BYTES}b`),
      reviewDecision(deps),
    );
    // A-1: the authorized knowledge-layer read path, reviewer-authenticated,
    // SELECT only. Mounted whenever the queue is; it returns an empty list
    // until an approval with the writer on has appended a row.
    app.get("/api/rt/v1/review/knowledge", authenticated, knowledgeLedger(deps));
  }

  // A registered path with an unregistered method: 405 with Allow (§4).
  // OPTIONS gets 405 too. The API is same-origin through the Vite proxy (§1),
  // so browsers send no preflight. A future CORS middleware must be mounted
  // before the routes and this handler, and answer preflights itself;
  // otherwise every preflight would get this 405.
  // Protected paths authenticate first (§10 Q14): 401 without a valid token,
  // 405 with one. The health paths stay public: 405 with no token.
  app.use(
    methodNotAllowed(routeTable, {
      getWithoutHead: GET_WITHOUT_HEAD,
      authenticate: authenticated,
      publicPaths,
    }),
  );
  app.use(notFound);
  app.use(errorHandler(logger));

  return app;
}
