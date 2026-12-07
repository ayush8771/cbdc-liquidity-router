import type { Logger } from "../logger.js";
import { FUTURE_TOLERANCE_MS, PAIR_KEYS, pairKey } from "./constants.js";
import { timestampMs, validateEnvelope, type FxEnvelope } from "./envelope.js";
import { OBSERVED_VIEW, type RawSql } from "./replayStore.js";

// Phase 3.5-L: the observed family's current value per pair, for the dashboard.
//
// This is the piece 3.4-L's L-8 named as missing: an observed event was stored
// and replayable, but no production code read it, so no real value could reach
// a stream. It reads the **observed view only**, on `cbdc_obs_reader_observed`'s
// connection, so AD11-D5's privilege isolation is what withholds the synthetic
// family -- not a predicate here.
//
// It is a **latest-state** reader, not a consumer: it holds no durable cursor
// and writes nothing, so there is no position to advance past an unread row and
// **no cursor-related loss class exists on this path** (3.4-L L-1, L-9, L-12 do
// not apply). It re-derives the whole state each pass from `source_timestamp`
// (AD-2 R-4), which is also why missing an intermediate correction cannot leave
// a stale value on screen: the next pass reads the current one.
//
// Every row is re-validated through the existing trust boundary
// (`validateEnvelope`, `allowObserved`) before it can be displayed. A row that
// does not validate is withheld and counted; it is never relabelled and never
// repaired (AD-4 §6).
//
// AD-6 B-3: no database, routing, mapper or inference import. The connection
// arrives as an injected `RawSql`; `server.ts` composes it.

/** ECB publishes once a working day, so a minute is already far more often than needed. */
export const OBSERVED_REFRESH_INTERVAL_MS = 60_000;

export interface ObservedLatest {
  /** The observed current event for a pair, or undefined when there is none. */
  current(base: string, quote: string): FxEnvelope | undefined;
  /** One pass. Returns the pairs whose displayed event changed. */
  refresh(): Promise<readonly string[]>;
  /** Starts the timer and runs one pass. Idempotent. */
  start(): void;
  stop(): void;
  counters(): Record<string, number>;
}

interface ObservedRow {
  subject: string;
  eventId: string;
  envelope: unknown;
}

export function createObservedLatest(options: {
  sql: RawSql;
  logger: Logger;
  /** Called for each pair whose displayed event changed, after a pass. */
  onUpdate?: (base: string, quote: string) => void;
  now?: () => number;
  intervalMs?: number;
}): ObservedLatest {
  const now = options.now ?? Date.now;
  const intervalMs = options.intervalMs ?? OBSERVED_REFRESH_INTERVAL_MS;
  const currents = new Map<string, { event: FxEnvelope; sourceMs: number }>();
  const counts = new Map<string, number>();
  const count = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let lastLog = -Infinity;

  /** The displayable event of one row, or undefined with the reason counted. */
  function admit(row: ObservedRow, atMs: number): { event: FxEnvelope; sourceMs: number } | undefined {
    const validated = validateEnvelope(row.envelope, { allowObserved: true });
    if (!validated.ok) {
      count(`withheld.${validated.reason}`);
      return undefined;
    }
    const event = validated.event;
    // Stored rows were accepted by acceptance.ts, so these are backstops
    // rather than the first check -- and they are kept because a display is
    // the one place where being wrong is visible to a person.
    if (event.provenance_class !== "real") {
      count("withheld.not_observed");
      return undefined;
    }
    if (event.validation.status !== "validated") {
      count("withheld.not_validated");
      return undefined;
    }
    const pair = pairKey(event.payload.base_currency, event.payload.quote_currency);
    if (pair !== row.subject || !PAIR_KEYS.includes(pair)) {
      count("withheld.pair");
      return undefined;
    }
    const sourceMs = timestampMs(event.timestamps.source_timestamp ?? "");
    if (sourceMs === undefined) {
      count("withheld.null_source_timestamp");
      return undefined;
    }
    const limit = atMs + FUTURE_TOLERANCE_MS;
    const stamps = [sourceMs, timestampMs(event.timestamps.retrieved_at), timestampMs(event.timestamps.emitted_at)];
    if (stamps.some((ms) => ms === undefined || ms > limit)) {
      count("withheld.future");
      return undefined;
    }
    return { event, sourceMs };
  }

  async function refresh(): Promise<readonly string[]> {
    const atMs = now();
    // One row per subject, the latest by `source_timestamp` and, on a tie, the
    // later `seq`. The view is the family boundary: no predicate here selects
    // the provenance class, the connection's privilege does (3.3-L S2).
    // The allowlist is applied in SQL as well as per row below, so the result
    // set is bounded by the four displayable pairs however many subjects the
    // table holds.
    const rows = await options.sql.$queryRawUnsafe<ObservedRow>(
      `SELECT DISTINCT ON ("subject") "subject", "eventId", "envelope"
         FROM "${OBSERVED_VIEW}"
        WHERE "sourceTimestamp" IS NOT NULL AND "subject" = ANY($1)
        ORDER BY "subject", "sourceTimestamp" DESC, "seq" DESC`,
      PAIR_KEYS,
    );
    count("passes");
    const changed: string[] = [];
    for (const row of rows) {
      const admitted = admit(row, atMs);
      if (admitted === undefined) continue;
      const held = currents.get(row.subject);
      // A pass re-reads the same current value almost every time; only a
      // different event is an update, or every stream would get a message a
      // minute for an unchanged daily rate.
      if (held !== undefined && held.event.event_id === admitted.event.event_id) continue;
      if (held !== undefined && admitted.sourceMs < held.sourceMs) {
        count("late");
        continue;
      }
      currents.set(row.subject, admitted);
      count("accepted");
      changed.push(row.subject);
    }
    for (const subject of changed) {
      const [base, quote] = subject.split("/") as [string, string];
      options.onUpdate?.(base, quote);
    }
    return changed;
  }

  async function tick(): Promise<void> {
    if (running) return;
    running = true;
    try {
      await refresh();
    } catch (error) {
      // Rate-limited, and no payload or envelope in the line (AD-1 §3.4). A
      // failed pass leaves the held values alone: they stay on screen and age
      // into `stale` on their own profile, which is the honest display.
      count("errors");
      if (now() - lastLog >= 30_000) {
        lastLog = now();
        options.logger.warn("observed latest refresh failed", {
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    } finally {
      running = false;
    }
  }

  return {
    current: (base, quote) => currents.get(pairKey(base, quote))?.event,
    refresh,
    start() {
      if (timer !== undefined) return;
      timer = setInterval(() => void tick(), intervalMs);
      timer.unref?.();
      void tick();
    },
    stop() {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    },
    counters: () => Object.fromEntries(counts),
  };
}
