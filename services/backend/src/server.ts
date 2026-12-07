import { createApp, type AuthProvider } from "./app.js";
import { createOidcAuth } from "./auth/oidc.js";
import { createSessionAuth } from "./auth/session.js";
import { ConfigError, isLoopbackHost, loadConfig, type Config } from "./config/config.js";
import { createDatabaseProbe } from "./db/health.js";
import {
  disconnectPrismaClient,
  getObservedReaderClient,
  getPrismaClient,
  getReviewReaderClient,
} from "./db/prisma.js";
import { createPrismaContextClaimStore } from "./contextClaims/store.js";
import { IsolationNotAppliedError, assertObservedIsolation, createPrismaReviewStore } from "./review/store.js";
import { createPrismaComparisonStore } from "./db/comparisons.js";
import { createPrismaDashboardRepository } from "./db/dashboard.js";
import { createPrismaExplanationStore } from "./db/explanations.js";
import { createPrismaTransactionPersistence } from "./db/transactionPersistence.js";
import { createPrismaTransactionRepository } from "./db/transactions.js";
import { createPrismaSessionStore, createSecurityLog } from "./db/sessions.js";
import { createInferenceClient } from "./inferenceClient/client.js";
import { createInferenceHealthProbe } from "./inferenceClient/health.js";
import { createShutdown } from "./lifecycle.js";
import { createLogger } from "./logger.js";
import { createAcceptor } from "./observations/acceptance.js";
import { createHandoffClient } from "./observations/handoffClient.js";
import { createHandoffRunner } from "./observations/handoffRunner.js";
import { createHandoffCursor, provenanceAwareLookup, type RawSql } from "./observations/replayStore.js";
import { createRouteStatusPort } from "./routeStatus/port.js";
import { createObservationService } from "./observations/service.js";
import { createCollector, createInstruments } from "./metrics/instruments.js";
import { createSurface } from "./metrics/surface.js";
import { PAIRS, PROFILE, SOURCE_ID, pairKey } from "./observations/constants.js";
import { evaluateValue } from "./observations/freshness.js";

const PORT = 4000;

// Validate configuration before opening the port; refuse to start on any problem.
let config: Config;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(`Failed to start backend. ${error.message}`);
  process.exit(1);
}

// Development auth must stay off public interfaces (arch §8.1). BIND_HOST
// defaults to loopback; only the container sets 0.0.0.0.
const HOST = config.bindHost;
if (!isLoopbackHost(HOST)) {
  console.warn(
    `Warning: BIND_HOST=${HOST} is not a loopback address. Development auth is not secure; ` +
      "use this only inside a container whose port is published on host loopback.",
  );
}

const logger = createLogger();
// One PrismaClient for the whole process, only when DATABASE_URL is set.
// The server starts even if the database is unreachable; health reports it.
const prisma = config.databaseUrl === undefined ? undefined : getPrismaClient(config.databaseUrl, logger);
// Phase 3.3-L S2 (M-3, M-4): the read-only observed-family connection. Absent
// by default, and absent on every D-24 and synthetic path — those carry no
// observed data, so the writer's synthetic-only lookup is correct for them and
// an observed event fails closed rather than being classified as a duplicate.
const observedReader =
  config.observedReaderUrl === undefined ? undefined : getObservedReaderClient(config.observedReaderUrl, logger);
const duplicateLookup =
  observedReader === undefined || prisma === undefined
    ? undefined
    : provenanceAwareLookup(prisma as unknown as RawSql, observedReader as unknown as RawSql);
const database = createDatabaseProbe(prisma, logger);
const transactions = prisma === undefined ? undefined : createPrismaTransactionRepository(prisma);
const transactionPersistence = prisma === undefined ? undefined : createPrismaTransactionPersistence(prisma);
const explanations = prisma === undefined ? undefined : createPrismaExplanationStore(prisma);
const dashboard = prisma === undefined ? undefined : createPrismaDashboardRepository(prisma);
const comparisons = prisma === undefined ? undefined : createPrismaComparisonStore(prisma);
// One inference client for health and the routes. Mock mode never calls the
// inference service; health reports "mock".
const inferenceClient = createInferenceClient(config.inference, { logger });
const inference = createInferenceHealthProbe(inferenceClient, logger);
// Phase 3 D-24 synthetic observations: only with OBSERVATIONS_URL (off by default).
// The session backstop is set below, once the session code exists, and is read
// through this indirection so neither side has to be built first.
let sessionBackstop: ((sessionIdSha256: string) => Promise<boolean>) | undefined;
// Phase 3.7-S (S1): the AD-8 §7.1 instruments, only with OBSERVABILITY=on.
// Without it nothing here exists, no metric is recorded and no second listener
// is opened, which is the D-24 default. This module is the composer (AD-6 B-3):
// the observation module receives a plain port, and the metrics module
// receives plain strings and numbers.
const metrics = config.observability === undefined ? undefined : createInstruments(SOURCE_ID);
const observations =
  config.observations === undefined
    ? undefined
    : createObservationService({
        url: config.observations.url,
        logger,
        instruments: metrics?.instruments,
        // Phase 3.5-L: the observed family's current values, read on the
        // observed role's own connection. Absent unless OBSERVED_DASHBOARD=on,
        // which config.ts refuses without that connection, so this is either
        // the read-only observed role or nothing.
        observedSql: config.observedDashboard ? (observedReader as unknown as RawSql) : undefined,
        verifySession: (sessionIdSha256) =>
          sessionBackstop === undefined ? Promise.resolve(true) : sessionBackstop(sessionIdSha256),
      });

// Phase 3.4-S: the durable handoff (AD-3 H-1). OFF unless OBSERVATIONS_HANDOFF=on,
// which config.ts also makes require OBSERVATIONS_URL and DATABASE_URL. It runs
// beside the D-24 poller and changes nothing about it: the poller still fills the
// in-memory store that /api/rt streams, while this path accepts the same events
// durably and replays them to server-side consumers. Routing never waits on it.
// The client is held in its own constant so the metrics surface can report its
// counters (Phase 3.7-S, S2): the handoff is the only path that carries events
// one by one, so its received/accepted/late/duplicate/conflict figures are the
// G-1 accounting identity for a load run. They are reported on the surface's
// own /ready document, NOT as §7.1 metrics: the same event also arrives on the
// poll path, and adding it to observation_events_total would double-count it.
const handoffClient =
  config.observations?.handoff !== true || prisma === undefined
    ? undefined
    : createHandoffClient({
        url: config.observations.url,
        // Phase 3.4-L S1: `allowObserved` is off unless OBSERVED_INGEST=on, and
        // config.ts refuses that flag without the observed reader, so the
        // duplicate lookup above is always present when it is on.
        acceptor: createAcceptor(prisma as unknown as RawSql, {
          duplicateLookup,
          allowObserved: config.observedIngest,
        }),
        cursor: createHandoffCursor(prisma as unknown as RawSql, "synthetic.fx"),
      });
const handoff = handoffClient === undefined ? undefined : createHandoffRunner({ logger, client: handoffClient });

// Phase 3.5-S: route statuses (AD-7 §5), OFF unless OBSERVATIONS_ROUTE_STATUS=on.
// The port is neutral; this module is the only place that joins the producer
// middleware to the observation stream hub (AD-6 B-3). The hub addresses each
// status to the submitting user's own 1.1 streams only.
// Phase 3.5-S2 (AD-7 §8): only with CONTEXT_CLAIMS=on, and only with a
// database to store the claim in. Off by default, so a D-24 default run
// registers no context-claims route at all.
const contextClaims =
  config.contextClaims !== true || prisma === undefined ? undefined : createPrismaContextClaimStore(prisma);

// Phase 3.6-S (AD-12 Part B §6): only with REVIEW_QUEUE=on, and only with a
// database for the P-4, P-5 and P-10 tables. Off by default, so a D-24 default
// run registers no review route at all.
// Phase 3.6-L-partial S6: with REVIEW_OBSERVED=on the queue reads the OBSERVED
// quarantine view on `cbdc_review_reader_observed`'s own connection, while the
// decision, its security event and the P-10 enrolment keep being written on
// `cbdc_app`'s EXISTING privileges — no new grant, role or schema change. Off by
// default, so a default build is 3.6-S's synthetic store unchanged.
const reviewReader =
  config.reviewObserved !== true || config.reviewReaderUrl === undefined
    ? undefined
    : getReviewReaderClient(config.reviewReaderUrl, logger);
const review =
  config.reviewQueue !== true || prisma === undefined
    ? undefined
    : createPrismaReviewStore(
        prisma,
        reviewReader === undefined ? {} : { family: "observed", reader: reviewReader },
      );

// Phase 3.6-L-partial, critical finding 3. The S2 isolation is a migration AND
// a set of grants, and only the migration is applied by `prisma migrate
// deploy`. With the real intake on, refuse to start unless this connection is
// actually denied on the base table and the observed view -- otherwise a real
// row would land in a table `cbdc_app` can still read in full.
if (config.reviewRealIntake && prisma !== undefined) {
  try {
    await assertObservedIsolation(prisma as unknown as Parameters<typeof assertObservedIsolation>[0]);
  } catch (error) {
    console.error(
      "Failed to start backend. " +
        (error instanceof IsolationNotAppliedError ? error.message : String(error)),
    );
    process.exit(1);
  }
}

const routeStatusPort =
  config.observations?.routeStatus !== true || observations === undefined ? undefined : createRouteStatusPort();
routeStatusPort?.subscribe((entry) => {
  observations?.hub.publishRouteStatus(entry);
});

// Phase 3.2 cookie sessions (contract v0.5). AUTH_MODE selects exactly one
// mode per process; `dev` keeps the v0.4 bearer path untouched.
const securityLog = createSecurityLog(prisma, logger);
let auth: AuthProvider | undefined;
if (config.auth.mode === "oidc") {
  if (prisma === undefined) {
    console.error("Failed to start backend. AUTH_MODE=oidc needs DATABASE_URL: sessions are stored in the database.");
    process.exit(1);
  }
  const sessions = createSessionAuth({
    store: createPrismaSessionStore(prisma),
    securityLog,
    // Session-specific stream revocation (D-27 C1). The hub gets a plain
    // function from here, the only module allowed to compose both sides
    // (AD-6 B-3), so src/observations/ gains no import.
    onSessionEnded: (sessionIdSha256) => observations?.hub.closeSession(sessionIdSha256),
  });
  const oidc = createOidcAuth({
    config: config.auth,
    sessions,
    securityLog,
    logger,
    appOrigin: config.appOrigin,
  });
  auth = { mode: "oidc", authenticate: sessions.middleware, ...oidc };
  // The heartbeat backstop, for a session that ended without passing through
  // this process (expiry, retention, a direct DELETE).
  sessionBackstop = (sessionIdSha256) => sessions.isLive(sessionIdSha256);
}

// No listen() callback: Express 5 would also route startup errors into it.
let metricsSurface: { listen: () => Promise<unknown>; close: () => Promise<void> } | undefined;

const server = createApp({
  logger,
  users: config.auth.mode === "dev" ? config.auth.users : undefined,
  auth,
  appOrigin: config.appOrigin,
  securityLog,
  database,
  inference,
  inferenceClient,
  transactions,
  transactionPersistence,
  explanations,
  dashboard,
  comparisons,
  observationStreams: observations?.hub,
  routeStatusPort,
  contextClaims,
  review,
  // S3: synthetic-only unless REVIEW_REAL_INTAKE=on (config refuses it
  // without REVIEW_QUEUE=on, so this cannot be true with no route mounted).
  reviewRealIntake: config.reviewRealIntake,
  // A-1: off unless KNOWLEDGE_WRITER=on (config refuses it without
  // REVIEW_REAL_INTAKE=on, so it cannot be true with no real item to approve).
  knowledgeWriter: config.knowledgeWriter,
}).listen(PORT, HOST);

server.once("listening", () => {
  console.log(`Backend listening on http://${HOST}:${PORT}`);
  console.log(
    `Auth mode: ${config.auth.mode}` +
      (config.auth.mode === "dev" ? ` (${config.auth.users.length} development users)` : " (cookie sessions)") +
      "; " +
      `inference mode: ${config.inference.mode}`,
  );
  // Report the initial database and inference status in the log; the results
  // aren't needed here.
  void database.check();
  void inference.check();
  // The metrics surface, on host loopback only (Q-7), after the API listens
  // so a scrape can never precede readiness. A failure to open it is logged
  // and nothing more: monitoring must not be able to stop the service.
  if (metrics !== undefined && config.observability !== undefined) {
    const collect = createCollector(metrics.registry, {
      sourceId: SOURCE_ID,
      status: () => observations?.poller.status() ?? "starting",
      // 3.7-L S4: the only reader of this. It makes the INTERNAL gauge `down`
      // rather than `outage`; `status()` above, and so the wire, is unchanged.
      permanentFault: () => observations?.poller.permanentFault() ?? false,
      connections: () => observations?.hub.stats().total ?? 0,
      values: () =>
        observations === undefined
          ? []
          : PAIRS.map(([base, quote]) => {
              const value = evaluateValue(base, quote, observations.store.current(base, quote), Date.now(), PROFILE);
              return { subject: pairKey(base, quote), ageMs: value.age_ms, freshness: value.freshness };
            }),
    });
    metricsSurface = createSurface({
      registry: metrics.registry,
      logger,
      port: config.observability.port,
      token: config.observability.token,
      collect,
      // Readiness of the OBSERVATION path only: the API's own readiness stays
      // `GET /api/v1/health`, unchanged, and never depends on this (AD-1 §3.5).
      ready: () => {
        const status = observations?.poller.status() ?? "starting";
        return {
          ready: observations === undefined || status === "ok",
          detail: {
            source: SOURCE_ID,
            status,
            streams: observations?.hub.stats().total ?? 0,
            // Absent unless OBSERVATIONS_HANDOFF=on, so a default run's document
            // is exactly what it was.
            ...(handoffClient === undefined ? {} : { handoff: handoffClient.counters() }),
          },
        };
      },
    });
    void metricsSurface.listen().catch((error: Error) => {
      logger.error("metrics surface failed to listen", { reason: error.name });
    });
  }
  // Polling starts after the server listens; readiness never depends on it.
  if (observations !== undefined) {
    console.log("Observations: synthetic feed enabled (display only; does not affect routing)");
    observations.start();
  }
  if (handoff !== undefined) {
    console.log("Observations: durable handoff enabled (synthetic only; display only; does not affect routing)");
    void handoff.start();
  }
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `Failed to start backend: ${HOST}:${PORT} is already in use. ` +
        "Stop the other process using this port and try again.",
    );
  } else {
    console.error(`Failed to start backend: ${error.message}`);
  }
  process.exit(1);
});

const shutdown = createShutdown({
  server,
  disconnect: disconnectPrismaClient,
  logger,
  exit: (code) => process.exit(code),
  beforeClose:
    // `metrics` (not metricsSurface) decides, because the surface itself is
    // created later, when the API starts listening, while this hook is built now.
    observations === undefined && handoff === undefined && metrics === undefined
      ? undefined
      : async () => {
          handoff?.stop();
          await observations?.shutdown();
        },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void shutdown(signal));
}
