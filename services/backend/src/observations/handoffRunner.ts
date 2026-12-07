import type { Logger } from "../logger.js";
import type { HandoffClient } from "./handoffClient.js";

// Phase 3.4-S (S-4): the runner that drives the durable handoff inside the
// backend process. OFF unless `OBSERVATIONS_HANDOFF=on`, which also requires
// `OBSERVATIONS_URL` and a database, so the D-24 default path — the poller, the
// in-memory store and the SSE stream — is untouched and unaware of this.
//
// It owns a timer and nothing else: one pass per interval, never two at once,
// and every failure is counted and logged rate-limited rather than thrown, so a
// stalled producer or an unavailable database cannot take the server down.
// Routing never waits on it (AD6-Q2, AD-3 H-7).
//
// AD-6 B-3: no import from routing, mappers, the inference client, the database
// layer or config. The client comes in by injection; `server.ts` composes it.

export const DEFAULT_HANDOFF_INTERVAL_MS = 1000;
/** At most one log line per outcome per this interval (AD-1 §3.4). */
export const LOG_INTERVAL_MS = 30000;

export interface HandoffRunner {
  /** Loads the durable position, then starts the timer. Idempotent. */
  start(): Promise<void>;
  /** One pass. Exposed so a test drives it without a timer. */
  tick(): Promise<void>;
  stop(): void;
  passes(): number;
}

export function createHandoffRunner(options: {
  client: HandoffClient;
  logger: Logger;
  intervalMs?: number;
  now?: () => number;
}): HandoffRunner {
  const intervalMs = options.intervalMs ?? DEFAULT_HANDOFF_INTERVAL_MS;
  const now = options.now ?? Date.now;
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let passes = 0;
  const lastLog = new Map<string, number>();

  const log = (key: string, message: string, fields: Record<string, unknown>) => {
    const at = now();
    if (at - (lastLog.get(key) ?? -LOG_INTERVAL_MS) < LOG_INTERVAL_MS) return;
    lastLog.set(key, at);
    options.logger.warn(message, fields);
  };

  async function tick(): Promise<void> {
    // One pass at a time: the cursor's compare-and-set would refuse the second
    // anyway, and overlapping passes would only add load.
    if (running) return;
    running = true;
    try {
      const outcome = await options.client.runOnce();
      passes += 1;
      if (outcome.kind === "refused") {
        log(`refused:${outcome.reason}`, "observation handoff page refused", { reason: outcome.reason });
      } else if (outcome.kind === "unavailable") {
        log("unavailable", "observation handoff producer unavailable", { status: outcome.status });
      } else if (outcome.kind === "delivered" && !outcome.acknowledged) {
        log("unacknowledged", "observation handoff page not acknowledged; it will be redelivered", {
          received: outcome.received,
        });
      }
    } catch (error) {
      // No payload and no envelope in the log (AD-1 §3.4): the message only.
      log("error", "observation handoff pass failed", {
        error: error instanceof Error ? error.message : "unknown",
      });
    } finally {
      running = false;
    }
  }

  return {
    async start(): Promise<void> {
      if (timer !== undefined) return;
      await options.client.start();
      timer = setInterval(() => void tick(), intervalMs);
      timer.unref?.();
    },
    tick,
    stop(): void {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    },
    passes: () => passes,
  };
}
