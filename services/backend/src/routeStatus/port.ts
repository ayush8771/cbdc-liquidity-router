// The neutral route-status port (AD-7 §5.2, decision AD7-D8(a)).
//
// It imports NO routing, mapper, inference-client or observation module, so
// AD-6 B-3's import graph gains no path between them: app.ts composes the
// producer (middleware) on one side and the observation stream hub on the
// other, and this module is the only thing between them.
//
// Bounded, lossy and never in the request path: publication is asynchronous
// (AD-7 §5.3 step 4), a full queue drops the NEW entry and counts it, and a
// subscriber's exception is counted and discarded.

export type RouteStatusKind = "transaction" | "comparison";

/** Exactly the fields AD-7 §5.3 step 3 permits. Nothing else is ever carried. */
export interface RouteStatusEntry {
  readonly userId: string;
  readonly kind: RouteStatusKind;
  /** The persisted v0.4 record id: the §5.1(a) correlation key. Never X-Request-Id. */
  readonly recordId: string;
  readonly status: "completed" | "failed";
  /** The v0.4 error code, on a persisted failure only. */
  readonly code?: string;
}

export interface RouteStatusPort {
  publish(entry: RouteStatusEntry): void;
  subscribe(listener: (entry: RouteStatusEntry) => void): void;
  stats(): { published: number; droppedQueueFull: number; subscriberErrors: number };
}

/** AD-7 §5.3 step 4: at most 1,000 queued entries. */
export const MAX_QUEUE = 1000;

export function createRouteStatusPort(options?: { maxQueue?: number; schedule?: (fn: () => void) => void }): RouteStatusPort {
  const max = options?.maxQueue ?? MAX_QUEUE;
  const schedule = options?.schedule ?? queueMicrotask;
  const queue: RouteStatusEntry[] = [];
  const listeners: Array<(entry: RouteStatusEntry) => void> = [];
  let draining = false;
  let published = 0;
  let droppedQueueFull = 0;
  let subscriberErrors = 0;

  function drain(): void {
    draining = false;
    for (let entry = queue.shift(); entry !== undefined; entry = queue.shift()) {
      for (const listener of listeners) {
        try {
          listener(entry);
        } catch {
          // A subscriber must never reach the response path (AD-7 §5.3 step 4).
          subscriberErrors += 1;
        }
      }
      published += 1;
    }
  }

  return {
    publish(entry) {
      if (queue.length >= max) {
        droppedQueueFull += 1;
        return;
      }
      queue.push(entry);
      if (!draining) {
        draining = true;
        schedule(drain);
      }
    },
    subscribe(listener) {
      listeners.push(listener);
    },
    stats() {
      return { published, droppedQueueFull, subscriberErrors };
    },
  };
}
