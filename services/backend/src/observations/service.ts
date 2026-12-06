import type { Logger } from "../logger.js";
import { createHttpFetch, createPoller, systemClock, type Clock, type FetchLatest, type Poller } from "./poller.js";
import { createObservationStore, type ObservationStore } from "./store.js";
import { NO_INSTRUMENTS, type ObservationInstruments } from "../metrics/port.js";
import { createStreamHub, type StreamHub } from "./streamHub.js";
import { createObservedLatest, type ObservedLatest } from "./observedLatest.js";
import type { RawSql } from "./replayStore.js";

// The observation module, composed (AD-1 v0.5 §1, §3.5). Created only when
// OBSERVATIONS_URL is set; otherwise nothing here exists, the route is not
// registered (404) and nothing polls. It holds no database, inference or
// routing reference, and nothing it does reaches them (AD-6).

export interface ObservationService {
  readonly store: ObservationStore;
  /** Phase 3.5-L: the observed family's current values, only with OBSERVED_DASHBOARD=on. */
  readonly observed: ObservedLatest | undefined;
  readonly poller: Poller;
  readonly hub: StreamHub;
  /** Starts polling; call after the server listens. */
  start(): void;
  /**
   * The lifecycle pre-close hook: refuse new streams, stop polling and abort
   * the request in flight, end all streams (destroying any left after 1 s).
   */
  shutdown(): Promise<void>;
}

export interface ObservationServiceOptions {
  url: string;
  logger: Logger;
  clock?: Clock;
  /** Tests only: replaces the HTTP fetch. */
  fetch?: FetchLatest;
  hubOptions?: Pick<Parameters<typeof createStreamHub>[0], "limits" | "timings">;
  /**
   * The session backstop, passed straight to the hub (AD10-D13). A plain
   * function from app.ts or server.ts: this directory gains no import.
   */
  verifySession?: (sessionIdSha256: string) => Promise<boolean>;
  /**
   * Phase 3.7-S (S1): AD-8 §7.1 instruments, supplied by server.ts only with
   * OBSERVABILITY=on. Absent, NO_INSTRUMENTS records nothing and the D-24
   * behaviour is unchanged.
   */
  instruments?: ObservationInstruments;
  /**
   * Phase 3.5-L: the read-only `cbdc_obs_reader_observed` connection, supplied
   * by server.ts only with OBSERVED_DASHBOARD=on. Absent, nothing reads the
   * observed family and the panel is the unchanged D-24 synthetic one.
   */
  observedSql?: RawSql;
  observedIntervalMs?: number;
}

export function createObservationService(options: ObservationServiceOptions): ObservationService {
  const { logger } = options;
  const clock = options.clock ?? systemClock;
  const http = options.fetch === undefined ? createHttpFetch(options.url) : undefined;
  const instruments = options.instruments ?? NO_INSTRUMENTS;
  const store = createObservationStore({ logger, now: () => clock.now(), instruments });
  // The poller and hub reference each other only through these callbacks.
  let hub: StreamHub | undefined;
  const poller = createPoller({
    fetch: options.fetch ?? (http as { fetch: FetchLatest }).fetch,
    store,
    logger,
    clock,
    onUpdate: ({ event }) => hub?.publishUpdate(event.payload.base_currency, event.payload.quote_currency),
    onStatus: () => hub?.publishHeartbeat(),
    instruments,
  });
  // Phase 3.5-L: the observed family takes precedence for its own pair. The
  // two families never share a map — this one is read from the observed view,
  // the other is the poller's in-memory store — and the choice is by pair, so
  // a pair cannot flap between a real and a simulated value as the synthetic
  // poller runs. The displayed label is the envelope's own `provenance_class`
  // either way (3.3-L S4), never a position in this expression.
  const observed =
    options.observedSql === undefined
      ? undefined
      : createObservedLatest({
          sql: options.observedSql,
          logger,
          now: () => clock.now(),
          intervalMs: options.observedIntervalMs,
          onUpdate: (base, quote) => hub?.publishUpdate(base, quote),
        });
  hub = createStreamHub({
    lookup: (base, quote) => observed?.current(base, quote) ?? store.current(base, quote),
    sourceStatus: () => poller.status(),
    logger,
    clock,
    verifySession: options.verifySession,
    instruments,
    ...options.hubOptions,
  });
  const streams = hub;

  let shutdownPromise: Promise<void> | undefined;
  return {
    store,
    observed,
    poller,
    hub: streams,
    start: () => {
      poller.start();
      observed?.start();
    },
    shutdown() {
      shutdownPromise ??= (async () => {
        // §3.5 order: refuse new streams (503); stop polling and abort the
        // request in flight; then end all streams, destroying any left after 1 s.
        streams.refuseNew();
        poller.stop();
        observed?.stop();
        http?.close();
        await streams.shutdown();
      })();
      return shutdownPromise;
    },
  };
}
