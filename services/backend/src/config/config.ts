import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import { readDevTokensFile, type DevUser } from "./devTokens.js";

// Centralised backend configuration (API contract §8). loadConfig() validates
// every variable and reports all problems at once. Problem messages never
// include a variable's value: DATABASE_URL carries credentials, and the token
// file carries token hashes.

export type InferenceMode = "live" | "mock";

/**
 * Phase 3.2 (contract v0.5 §1). Exactly one mode per process: a process honours
 * bearer tokens or session cookies, never both.
 */
export type AuthMode = "dev" | "oidc";

/** `AUTH_MODE=dev`: unchanged from v0.4 §3.0. */
export interface DevAuthConfig {
  mode: "dev";
  devTokensFile: string;
  users: readonly DevUser[];
}

/** `AUTH_MODE=oidc`: contract v0.5 §2, §3 (AD10-D3, AD10-D4). */
export interface OidcAuthConfig {
  mode: "oidc";
  issuerUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /**
   * The id-token claim whose value must equal an existing seeded `User.id`.
   * Login never creates a user (D-27 R8), so an unmapped subject is refused.
   */
  userIdClaim: string;
  /** Required to reach an http:// issuer. The loopback pilot has no TLS (AD10-D8). */
  allowInsecureIssuer: boolean;
  /**
   * Where to FETCH the provider's metadata, when that address differs from the
   * issuer the browser sees.
   *
   * The browser reaches the identity provider through the same origin as the
   * app (`http://localhost:8080/idp`), while the backend reaches it on the
   * private Compose network (`http://keycloak:8080/idp`). The `iss` claim can
   * only be one of those, so discovery by issuer URL would always mismatch on
   * one side. Fetching the document from the internal address and taking its
   * `issuer` as authoritative is the standard answer: the issuer is still
   * verified against every id_token, it is just not required to equal the
   * address the document came from.
   *
   * Unset means ordinary OIDC discovery against `issuerUrl`.
   */
  metadataUrl: string | undefined;
}

export interface Config {
  // The interface the server listens on. Loopback by default, because development
  // auth must stay off public interfaces (arch §8.1). Only the container sets
  // 0.0.0.0, and Compose publishes the port on host loopback only.
  bindHost: string;
  // Optional until PostgreSQL connectivity is implemented; validated whenever it
  // is set. Prisma's command-line tools read DATABASE_URL on their own.
  databaseUrl: string | undefined;
  /** Phase 3.3-L S2: the read-only `cbdc_obs_reader_observed` connection. Absent by default. */
  observedReaderUrl: string | undefined;
  /**
   * Phase 3.6-L-partial S6: the read-only `cbdc_review_reader_observed`
   * connection. A THIRD connection on a THIRD role, because the observed
   * QUARANTINE view is granted to that role alone and not to
   * `cbdc_obs_reader_observed` (infra/scripts/db-roles.sql). Absent by default.
   */
  reviewReaderUrl: string | undefined;
  inference: {
    url: string;
    mode: InferenceMode;
    timeoutMs: number;
  };
  auth: DevAuthConfig | OidcAuthConfig;
  /**
   * This deployment's own origin, e.g. http://localhost:8080. The origin and
   * CSRF guard compares `Origin` against it (contract v0.5 §4), and login
   * redirects back to it. Defaults to the redirect URI's origin under `oidc`.
   */
  appOrigin: string | undefined;
  // Phase 3 D-24 synthetic observation feed (AD-1 v0.5 §3.1, §3.6). Off unless
  // OBSERVATIONS_URL is set: without it nothing polls and the stream route is
  // not registered.
  observations: { url: string; handoff: boolean; routeStatus: boolean } | undefined;
  /**
   * Phase 3.5-S2: the AD-7 §8 context-claims endpoint. Off by default, so a
   * D-24 default build registers no such route. Independent of
   * OBSERVATIONS_URL: a claim is stored, not delivered on a stream, so it
   * needs no open stream and no feed.
   */
  contextClaims: boolean;
  /**
   * Phase 3.6-S: the AD-12 Part B review queue, OFF unless REVIEW_QUEUE=on, so
   * the D-24 default build registers none of its three routes. It needs a
   * database for P-4, P-5 and P-10 and nothing else: no provider, no transport,
   * no egress and no stream. Synthetic items only.
   */
  reviewQueue: boolean;
  /**
   * Phase 3.6-L-partial S3: admit the ONE Gate 3-approved real source on the
   * review intake. **OFF unless REVIEW_REAL_INTAKE=on**, which is the
   * D-24 state, and it requires REVIEW_QUEUE=on, since an intake with no
   * queue mounts no route. With it off, `validateIntake` is byte-for-byte the
   * synthetic-only validator and a real envelope is refused 422.
   *
   * It does NOT fetch, display or release anything: it decides only whether a
   * real envelope that matches every REAL_SOURCE literal may be QUARANTINED.
   */
  reviewRealIntake: boolean;
  /**
   * Phase 3.6-L (A-1): the knowledge writer. Off by default. On, an APPROVAL of
   * a real observed bank_holiday appends one KnowledgeUpdate row, atomically
   * with the decision. Requires REVIEW_REAL_INTAKE=on (hence REVIEW_QUEUE and
   * REVIEW_OBSERVED), because without real observed items there is nothing to
   * approve into knowledge.
   */
  knowledgeWriter: boolean;
  /**
   * Phase 3.6-L-partial S6: review the OBSERVED quarantine family instead of
   * the synthetic one. OFF by default, so 3.6-S's synthetic behaviour is
   * byte-for-byte unchanged in a default build.
   *
   * One family per deployment, deliberately: the two views are read on two
   * DIFFERENT roles, a store instance reads one view, and merging them would
   * mean one route answering from two connections with no transaction spanning
   * them. Reviewing the observed family is therefore a deployment choice, not a
   * per-request one.
   */
  reviewObserved: boolean;
  /**
   * Phase 3.4-L S1: admit the one Gate 3-approved real source on the durable
   * acceptance path. OFF unless OBSERVED_INGEST=on, which is the D-24 state.
   * It never reaches the in-memory display store, so no real value can be
   * displayed by turning it on (authorization §3 exclusion 4).
   */
  observedIngest: boolean;
  /**
   * Phase 3.5-L: display the stored observed family on the private dashboard.
   * OFF unless OBSERVED_DASHBOARD=on, which is the D-24 state. On, it needs
   * OBSERVATIONS_URL (the stream it feeds) and OBSERVED_READER_DATABASE_URL
   * (the only role allowed to read that family, AD11-D5). It reads; it stores
   * nothing, admits nothing and makes no provider request.
   */
  observedDashboard: boolean;
  /**
   * Phase 3.7-S (S1): the AD-8 §7.1 metrics surface. OFF unless
   * OBSERVABILITY=on, so a D-24 default build creates no instrument and opens
   * no second listener. Owner decision Q-7: in-process and LOOPBACK-ONLY, so
   * the host is not configurable and the port is only checked here; exposing
   * it beyond this host would be Gate 4, which is CLOSED.
   */
  observability: { port: number; token: string | undefined } | undefined;
}

export const DEFAULTS = {
  bindHost: "127.0.0.1",
  inferenceUrl: "http://inference:8000",
  inferenceMode: "live",
  inferenceTimeoutMs: 15000,
  devTokensFile: "./dev-tokens.json",
  oidcUserIdClaim: "preferred_username",
} as const;

export class ConfigError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`Invalid backend configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ConfigError";
    this.problems = problems;
  }
}

/**
 * The absolute path of the development token file: DEV_TOKENS_FILE (blank
 * counts as unset) or the default, resolved against cwd. Shared with the seed.
 */
export function resolveDevTokensFile(env: NodeJS.ProcessEnv, cwd: string = process.cwd()): string {
  const value = env.DEV_TOKENS_FILE?.trim();
  return path.resolve(cwd, value ? value : DEFAULTS.devTokensFile);
}

/**
 * A secret read from a file, as Compose `secrets:` mount them (AD10-D9,
 * approved under D-27 R4). `NAME_FILE` wins over `NAME`; one trailing newline
 * is an artefact of writing the file, not part of the secret.
 *
 * Returns the value, or a problem string naming the variable. A problem never
 * includes the path or the value: a mounted path can be deployment-revealing
 * and the value is a credential.
 */
export function readSecret(
  env: NodeJS.ProcessEnv,
  name: string,
): { value: string | undefined; problem?: string } {
  const file = env[`${name}_FILE`]?.trim();
  if (!file) {
    const inline = env[name]?.trim();
    return { value: inline ? inline : undefined };
  }
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "unknown error";
    return { value: undefined, problem: `${name}_FILE could not be read (${code})` };
  }
  const value = text.replace(/[\r\n]+$/, "");
  if (value === "") return { value: undefined, problem: `${name}_FILE names an empty file` };
  return { value };
}

export function loadConfig(env: NodeJS.ProcessEnv, options: { cwd?: string } = {}): Config {
  const cwd = options.cwd ?? process.cwd();
  const problems: string[] = [];
  // Empty or blank values count as unset.
  const read = (name: string): string | undefined => {
    const value = env[name]?.trim();
    return value ? value : undefined;
  };

  const authMode = read("AUTH_MODE");
  if (authMode === undefined) {
    problems.push('AUTH_MODE is required and must be "dev" or "oidc"');
  } else if (authMode !== "dev" && authMode !== "oidc") {
    problems.push('AUTH_MODE must be "dev" or "oidc" (contract v0.5 §1)');
  }
  // Development-only authentication must never run outside development
  // (arch §8.1). Narrowed to AUTH_MODE=dev by D-27 R9: under `oidc` the reason
  // no longer holds, and the pilot build may run with NODE_ENV=production.
  if (authMode !== "oidc" && read("NODE_ENV")?.toLowerCase() === "production") {
    problems.push(
      "NODE_ENV=production is not allowed with AUTH_MODE=dev: development authentication is not secure (arch §8.1)",
    );
  }
  // D-28: the Phase 3 pilot is OIDC-only. `dev` is no longer a mode a process
  // may fall into; it runs only where the operator has opted in explicitly,
  // for the isolated Phase 2 and D-24 regression stacks. Anything else fails
  // closed at startup.
  if (authMode === "dev" && read("ALLOW_DEV_AUTH")?.toLowerCase() !== "true") {
    problems.push(
      "AUTH_MODE=dev needs ALLOW_DEV_AUTH=true: development authentication is refused unless the " +
        "operator opts in, and the Phase 3 pilot is oidc-only (D-28)",
    );
  }

  const bindHost = read("BIND_HOST") ?? DEFAULTS.bindHost;
  if (bindHost !== "localhost" && isIP(bindHost) === 0) {
    problems.push('BIND_HOST must be an IPv4 or IPv6 address or "localhost"');
  }

  const databaseSecret = readSecret(env, "DATABASE_URL");
  if (databaseSecret.problem !== undefined) problems.push(databaseSecret.problem);
  const databaseUrl = databaseSecret.value;
  if (databaseUrl !== undefined && !isPostgresUrl(databaseUrl)) {
    problems.push("DATABASE_URL must be a postgresql:// or postgres:// URL with a host");
  }

  // Phase 3.3-L S2 (M-4): the observed-family reader's connection. Absent by
  // default, which is the D-24 state — without it an observed event cannot be
  // classified and the writer fails closed (replayStore.syntheticOnlyLookup),
  // so nothing falls back to cbdc_app's privileges. A secret, so the _FILE form
  // is accepted and the value is never logged.
  const observedReaderSecret = readSecret(env, "OBSERVED_READER_DATABASE_URL");
  if (observedReaderSecret.problem !== undefined) problems.push(observedReaderSecret.problem);
  const observedReaderUrl = observedReaderSecret.value;
  if (observedReaderUrl !== undefined && !isPostgresUrl(observedReaderUrl)) {
    problems.push("OBSERVED_READER_DATABASE_URL must be a postgresql:// or postgres:// URL with a host");
  }
  if (observedReaderUrl !== undefined && databaseUrl === undefined) {
    problems.push("OBSERVED_READER_DATABASE_URL requires DATABASE_URL: it is a second, read-only connection, not a replacement");
  }

  // Phase 3.6-L-partial S6: the review queue's observed-family reader. Absent
  // by default. A secret, so the _FILE form is accepted and it is never logged.
  const reviewReaderSecret = readSecret(env, "REVIEW_READER_DATABASE_URL");
  if (reviewReaderSecret.problem !== undefined) problems.push(reviewReaderSecret.problem);
  const reviewReaderUrl = reviewReaderSecret.value;
  if (reviewReaderUrl !== undefined && !isPostgresUrl(reviewReaderUrl)) {
    problems.push("REVIEW_READER_DATABASE_URL must be a postgresql:// or postgres:// URL with a host");
  }
  if (reviewReaderUrl !== undefined && databaseUrl === undefined) {
    problems.push("REVIEW_READER_DATABASE_URL requires DATABASE_URL: it is a second, read-only connection, not a replacement");
  }

  const inferenceUrl = read("INFERENCE_URL") ?? DEFAULTS.inferenceUrl;
  const inferenceUrlProblem = checkInferenceUrl(inferenceUrl);
  if (inferenceUrlProblem) problems.push(inferenceUrlProblem);

  const inferenceMode = read("INFERENCE_MODE") ?? DEFAULTS.inferenceMode;
  if (inferenceMode !== "live" && inferenceMode !== "mock") {
    problems.push('INFERENCE_MODE must be "live" or "mock"');
  }

  const timeoutRaw = read("INFERENCE_TIMEOUT_MS");
  const timeoutMs = timeoutRaw === undefined ? DEFAULTS.inferenceTimeoutMs : Number(timeoutRaw);
  if (timeoutRaw !== undefined && !(/^\d+$/.test(timeoutRaw) && Number.isSafeInteger(timeoutMs) && timeoutMs > 0)) {
    problems.push("INFERENCE_TIMEOUT_MS must be a positive whole number of milliseconds");
  }

  const observationsUrl = read("OBSERVATIONS_URL");
  if (observationsUrl !== undefined) {
    const observationsUrlProblem = checkObservationsUrl(observationsUrl);
    if (observationsUrlProblem) problems.push(observationsUrlProblem);
  }

  // Phase 3.4-S (S-4): the durable handoff, OFF unless this is exactly "on".
  // It needs the ingestion origin and a database, because a page is
  // acknowledged only once its events are committed (AD-3 H-5).
  const handoffRaw = read("OBSERVATIONS_HANDOFF");
  if (handoffRaw !== undefined && !["on", "off"].includes(handoffRaw)) {
    problems.push('OBSERVATIONS_HANDOFF must be "on" or "off"');
  }
  const handoff = handoffRaw === "on";
  if (handoff && observationsUrl === undefined) {
    problems.push("OBSERVATIONS_HANDOFF=on requires OBSERVATIONS_URL");
  }
  // `databaseUrl`, not read("DATABASE_URL"): DATABASE_URL_FILE is the form the OIDC pilot stack
  // uses, where the inline variable is deliberately blanked so no credential reaches
  // `docker inspect` (AD10-D9). Checking the raw variable refused to start with the handoff,
  // context claims or the review queue on exactly the stack that holds the secret properly.
  if (handoff && databaseUrl === undefined) {
    problems.push("OBSERVATIONS_HANDOFF=on requires DATABASE_URL: a page is acknowledged only once it is committed");
  }

  // Phase 3.5-S: the route-status producer (AD-7 §5.2 "a separate server-side
  // switch, off by default"). It needs an open observation stream to deliver on.
  const routeStatusRaw = read("OBSERVATIONS_ROUTE_STATUS");
  if (routeStatusRaw !== undefined && !["on", "off"].includes(routeStatusRaw)) {
    problems.push('OBSERVATIONS_ROUTE_STATUS must be "on" or "off"');
  }
  const routeStatus = routeStatusRaw === "on";
  if (routeStatus && observationsUrl === undefined) {
    problems.push("OBSERVATIONS_ROUTE_STATUS=on requires OBSERVATIONS_URL: a status is delivered on an open stream");
  }

  // Phase 3.5-S2: the AD-7 §8 context-claims endpoint, off by default. It
  // needs a database to store the claim, and nothing else.
  const contextClaimsRaw = read("CONTEXT_CLAIMS");
  if (contextClaimsRaw !== undefined && !["on", "off"].includes(contextClaimsRaw)) {
    problems.push('CONTEXT_CLAIMS must be "on" or "off"');
  }
  const contextClaims = contextClaimsRaw === "on";
  if (contextClaims && databaseUrl === undefined) {
    problems.push("CONTEXT_CLAIMS=on requires DATABASE_URL: a claim is stored, so there is nowhere to put it");
  }

  // Phase 3.6-S: the review queue, off by default. It needs a database for the
  // three append-only tables, and nothing else.
  // Phase 3.4-L S1 (authorization §5). Off by default, and on it needs both a
  // database and the observed reader: without the reader an observed event
  // cannot be classified and the writer fails closed, so turning this on alone
  // would store nothing and report a conflict instead.
  const observedIngestRaw = read("OBSERVED_INGEST");
  if (observedIngestRaw !== undefined && !["on", "off"].includes(observedIngestRaw)) {
    problems.push('OBSERVED_INGEST must be "on" or "off"');
  }
  const observedIngest = observedIngestRaw === "on";
  if (observedIngest && databaseUrl === undefined) {
    problems.push("OBSERVED_INGEST=on requires DATABASE_URL: an observed event is stored, never held in memory");
  }
  if (observedIngest && observedReaderUrl === undefined) {
    problems.push(
      "OBSERVED_INGEST=on requires OBSERVED_READER_DATABASE_URL: the observed family is classified on its own role (AD11-D5)",
    );
  }

  // Phase 3.5-L. Off by default. On, it needs the observed reader — a display
  // may not read that family on `cbdc_app`'s connection — and the observation
  // service, because there is no stream to put a value on without it.
  const observedDashboardRaw = read("OBSERVED_DASHBOARD");
  if (observedDashboardRaw !== undefined && !["on", "off"].includes(observedDashboardRaw)) {
    problems.push('OBSERVED_DASHBOARD must be "on" or "off"');
  }
  const observedDashboard = observedDashboardRaw === "on";
  if (observedDashboard && observedReaderUrl === undefined) {
    problems.push(
      "OBSERVED_DASHBOARD=on requires OBSERVED_READER_DATABASE_URL: the observed family is read on its own role (AD11-D5)",
    );
  }
  if (observedDashboard && observationsUrl === undefined) {
    problems.push("OBSERVED_DASHBOARD=on requires OBSERVATIONS_URL: there is no observation stream to display on without it");
  }

  const reviewQueueRaw = read("REVIEW_QUEUE");
  if (reviewQueueRaw !== undefined && !["on", "off"].includes(reviewQueueRaw)) {
    problems.push('REVIEW_QUEUE must be "on" or "off"');
  }
  const reviewQueue = reviewQueueRaw === "on";
  if (reviewQueue && databaseUrl === undefined) {
    problems.push("REVIEW_QUEUE=on requires DATABASE_URL: a quarantined item and its review are stored");
  }

  // Phase 3.6-L-partial S3. Off by default; an unrecognized value is a
  // start-up failure rather than a silent off, so a typo cannot look like a
  // deliberate choice either way.
  const reviewRealIntakeRaw = read("REVIEW_REAL_INTAKE");
  if (reviewRealIntakeRaw !== undefined && !["on", "off"].includes(reviewRealIntakeRaw)) {
    problems.push('REVIEW_REAL_INTAKE must be "on" or "off"');
  }
  const reviewRealIntake = reviewRealIntakeRaw === "on";
  if (reviewRealIntake && !reviewQueue) {
    problems.push("REVIEW_REAL_INTAKE=on requires REVIEW_QUEUE=on: the intake route is not mounted without it");
  }

  // Phase 3.6-L-partial S6. Off by default; an unrecognized value is a
  // start-up failure rather than a silent off.
  const reviewObservedRaw = read("REVIEW_OBSERVED");
  if (reviewObservedRaw !== undefined && !["on", "off"].includes(reviewObservedRaw)) {
    problems.push('REVIEW_OBSERVED must be "on" or "off"');
  }
  const reviewObserved = reviewObservedRaw === "on";
  if (reviewObserved && !reviewQueue) {
    problems.push("REVIEW_OBSERVED=on requires REVIEW_QUEUE=on: there are no review routes without it");
  }
  if (reviewObserved && reviewReaderUrl === undefined) {
    problems.push(
      "REVIEW_OBSERVED=on requires REVIEW_READER_DATABASE_URL: the observed quarantine family is readable only by cbdc_review_reader_observed (AD11-D5)",
    );
  }
  // Review finding 2, 7 December 2026. A real envelope is quarantined with
  // `provenanceClass: 'real'`, so the row lands in the OBSERVED family, which
  // only `cbdc_review_reader_observed` can read. With REVIEW_REAL_INTAKE=on
  // and REVIEW_OBSERVED=off the intake would accept real items into a family
  // the configured store can never read: accepted, invisible, and unreviewable
  // for as long as the process runs. Refused at start-up rather than
  // discovered when the queue comes back empty.
  if (reviewRealIntake && !reviewObserved) {
    problems.push(
      "REVIEW_REAL_INTAKE=on requires REVIEW_OBSERVED=on: a real item is quarantined into the observed family, which the synthetic store cannot read",
    );
  }

  // Phase 3.6-L (A-1): the knowledge writer, off by default. On requires
  // REVIEW_REAL_INTAKE=on (and therefore REVIEW_QUEUE and REVIEW_OBSERVED):
  // the writer only fires on an approval of a real observed item, so without
  // the real-intake path there is nothing it could ever write.
  const knowledgeWriterRaw = read("KNOWLEDGE_WRITER");
  if (knowledgeWriterRaw !== undefined && !["on", "off"].includes(knowledgeWriterRaw)) {
    problems.push('KNOWLEDGE_WRITER must be "on" or "off"');
  }
  const knowledgeWriter = knowledgeWriterRaw === "on";
  if (knowledgeWriter && !reviewRealIntake) {
    problems.push(
      "KNOWLEDGE_WRITER=on requires REVIEW_REAL_INTAKE=on: the writer fires only on an approval of a real observed item",
    );
  }

  // Phase 3.7-S: the metrics surface, off by default. It needs nothing else:
  // no database, no feed and no stream, because it only reads counters that
  // already exist. With OBSERVATIONS_URL unset its gauges have no source and
  // the exposition carries the declared metrics with no samples.
  const observabilityRaw = read("OBSERVABILITY");
  if (observabilityRaw !== undefined && !["on", "off"].includes(observabilityRaw)) {
    problems.push('OBSERVABILITY must be "on" or "off"');
  }
  const observabilityPortRaw = read("OBSERVABILITY_PORT");
  const observabilityPort = observabilityPortRaw === undefined ? 9464 : Number(observabilityPortRaw);
  if (
    observabilityPortRaw !== undefined &&
    !(/^\d+$/.test(observabilityPortRaw) && Number.isSafeInteger(observabilityPort) && observabilityPort > 0 && observabilityPort < 65536)
  ) {
    problems.push("OBSERVABILITY_PORT must be a port number between 1 and 65535");
  }
  // Phase 3.7-L S6 (P-4): a bearer token for the metrics surface. Absent, the
  // surface behaves exactly as 3.7-S approved it — loopback-only and
  // unauthenticated — so this is off by default. Set, it is REQUIRED on
  // /metrics, which is the configuration S5 evidences recovery on. 32
  // characters is a floor, not advice: a short shared secret on a surface that
  // answers in milliseconds is not a control.
  // readSecret, not read: a plain env var lands in `docker inspect`, `docker compose config`
  // and /proc/<pid>/environ. The _FILE form is how every other credential here is passed
  // (AD10-D9), and this is a credential.
  const observabilityTokenRead = readSecret(env, "OBSERVABILITY_TOKEN");
  if (observabilityTokenRead.problem !== undefined) problems.push(observabilityTokenRead.problem);
  const observabilityToken = observabilityTokenRead.value;
  if (observabilityToken !== undefined && observabilityToken.length < 32) {
    problems.push("OBSERVABILITY_TOKEN, when set, must be at least 32 characters");
  }

  // Exactly one mode's settings are read and validated: `dev` never needs an
  // issuer, and `oidc` never reads the token file (contract v0.5 §1).
  let auth: DevAuthConfig | OidcAuthConfig;
  let appOrigin = read("APP_ORIGIN");
  if (appOrigin !== undefined && originProblem(appOrigin, "APP_ORIGIN") !== undefined) {
    problems.push(originProblem(appOrigin, "APP_ORIGIN")!);
    appOrigin = undefined;
  }

  if (authMode === "oidc") {
    const issuerUrl = read("OIDC_ISSUER_URL");
    const clientId = read("OIDC_CLIENT_ID");
    const redirectUri = read("OIDC_REDIRECT_URI");
    const secret = readSecret(env, "OIDC_CLIENT_SECRET");
    if (secret.problem !== undefined) problems.push(secret.problem);
    const allowInsecureIssuer = read("OIDC_ALLOW_INSECURE_ISSUER") === "true";
    const metadataUrl = read("OIDC_METADATA_URL");
    if (metadataUrl !== undefined) {
      const problem = httpUrlProblem(metadataUrl, "OIDC_METADATA_URL");
      if (problem !== undefined) problems.push(problem);
    }

    if (issuerUrl === undefined) problems.push("OIDC_ISSUER_URL is required with AUTH_MODE=oidc");
    else {
      const problem = httpUrlProblem(issuerUrl, "OIDC_ISSUER_URL");
      if (problem !== undefined) problems.push(problem);
      else if (new URL(issuerUrl).protocol === "http:" && !allowInsecureIssuer) {
        problems.push(
          "OIDC_ISSUER_URL is http://; set OIDC_ALLOW_INSECURE_ISSUER=true to accept it (there is no TLS on the loopback pilot, AD10-D8)",
        );
      }
    }
    if (clientId === undefined) problems.push("OIDC_CLIENT_ID is required with AUTH_MODE=oidc");
    if (secret.value === undefined && secret.problem === undefined) {
      problems.push("OIDC_CLIENT_SECRET_FILE (or OIDC_CLIENT_SECRET) is required with AUTH_MODE=oidc");
    }
    if (redirectUri === undefined) problems.push("OIDC_REDIRECT_URI is required with AUTH_MODE=oidc");
    else {
      const problem = httpUrlProblem(redirectUri, "OIDC_REDIRECT_URI");
      if (problem !== undefined) problems.push(problem);
      else if (appOrigin === undefined) appOrigin = new URL(redirectUri).origin;
    }

    if (problems.length > 0) throw new ConfigError(problems);
    auth = {
      mode: "oidc",
      issuerUrl: issuerUrl!.replace(/\/+$/, ""),
      clientId: clientId!,
      clientSecret: secret.value!,
      redirectUri: redirectUri!,
      userIdClaim: read("OIDC_USER_ID_CLAIM") ?? DEFAULTS.oidcUserIdClaim,
      allowInsecureIssuer,
      metadataUrl,
    };
  } else {
    const devTokensFile = resolveDevTokensFile(env, cwd);
    const tokens = readDevTokensFile(devTokensFile);
    problems.push(...tokens.problems.map((p) => `DEV_TOKENS_FILE: ${p}`));
    if (problems.length > 0) throw new ConfigError(problems);
    auth = { mode: "dev", devTokensFile, users: tokens.users };
  }

  return deepFreeze({
    bindHost,
    databaseUrl,
    observedReaderUrl,
    reviewReaderUrl,
    observedIngest,
    observedDashboard,
    inference: {
      url: inferenceUrl.replace(/\/+$/, ""),
      mode: inferenceMode as InferenceMode,
      timeoutMs,
    },
    auth,
    appOrigin,
    observations:
      observationsUrl === undefined ? undefined : { url: new URL(observationsUrl).origin, handoff, routeStatus },
    contextClaims,
    reviewQueue,
    reviewRealIntake,
    knowledgeWriter,
    reviewObserved,
    observability: observabilityRaw === "on" ? { port: observabilityPort, token: observabilityToken } : undefined,
  });
}

/** A problem with an http(s) URL setting, or undefined. */
function httpUrlProblem(value: string, name: string): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return `${name} must be a valid http:// or https:// URL`;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return `${name} must be http:// or https://`;
  if (url.username || url.password) return `${name} must not contain credentials`;
  return undefined;
}

/** A problem with an origin setting (scheme, host, optional port, nothing else). */
function originProblem(value: string, name: string): string | undefined {
  const problem = httpUrlProblem(value, name);
  if (problem !== undefined) return problem;
  const url = new URL(value);
  if (url.pathname !== "/" || url.search || url.hash || value.endsWith("/")) {
    return `${name} must be an origin only, e.g. http://localhost:8080`;
  }
  return undefined;
}

/** True for addresses reachable only from this machine (or this container). */
export function isLoopbackHost(host: string): boolean {
  return host === "localhost" || host === "::1" || (isIP(host) === 4 && host.startsWith("127."));
}

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "postgresql:" || url.protocol === "postgres:") && url.hostname !== "";
  } catch {
    return false;
  }
}

function checkInferenceUrl(value: string): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "INFERENCE_URL must be a valid http:// or https:// URL";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "INFERENCE_URL must be a valid http:// or https:// URL";
  }
  if (url.username || url.password) {
    return "INFERENCE_URL must not contain credentials; the inference service has no auth";
  }
  if (url.search || url.hash) {
    return "INFERENCE_URL must be a base URL without a query string or fragment";
  }
  return undefined;
}

// AD-1 v0.5 §3.1: the ingestion URL is fixed by configuration: http, with no
// credentials, query or fragment. The owner's D-24 decisions narrow it further
// to exactly one approved destination, the ingestion service on the internal
// Compose network: http://ingestion:8300. There is no allow-list, no
// environment override and no loopback or test exception: any other value is a
// startup failure. Tests reach loopback servers by passing a URL directly to
// createHttpFetch / createObservationService, never through this check.
//
// The raw value must match the approved origin literally (one trailing "/"
// tolerated; scheme and hostname compared case-insensitively, as DNS does).
// Matching the raw text, not just the parsed URL, rules out what WHATWG
// parsing would otherwise normalize away: percent-encoded or IDNA hostnames,
// trailing-dot hostnames, a default or zero-padded port, an empty "@", "?" or
// "#", and backslashes. The parsed origin is then checked as well.
export const APPROVED_OBSERVATIONS_ORIGIN = "http://ingestion:8300";
const APPROVED_OBSERVATIONS_RAW = /^http:\/\/ingestion:8300\/?$/i;

function checkObservationsUrl(value: string): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "OBSERVATIONS_URL must be a valid http:// origin";
  }
  if (url.protocol !== "http:" || url.hostname === "") return "OBSERVATIONS_URL must be a valid http:// origin";
  if (url.username || url.password || value.includes("@")) return "OBSERVATIONS_URL must not contain credentials";
  if (url.search || url.hash || value.includes("?") || value.includes("#")) {
    return "OBSERVATIONS_URL must be an origin without a query string or fragment";
  }
  if (!APPROVED_OBSERVATIONS_RAW.test(value) || url.origin !== APPROVED_OBSERVATIONS_ORIGIN || url.pathname !== "/") {
    return `OBSERVATIONS_URL must be exactly ${APPROVED_OBSERVATIONS_ORIGIN}, the approved internal ingestion origin`;
  }
  return undefined;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
