import type { RouteStatus } from "./types";

/*
 * The routing-status store (AD-7 §5.2 "Client"): a tiny store read only by the
 * status indicator. It is NEVER the observation store, reducer or selector,
 * and its value never reaches a form field, a request body, a result field or
 * a routing selector (AD-6 B-8, T-17). A status is advisory: the v0.4 response
 * and record stay authoritative, so nothing here is ever retried or replayed.
 */

export const MAX_KEPT = 5;

export type RouteStatusStore = {
  subscribe(listener: () => void): () => void;
  /** Newest first, at most MAX_KEPT. */
  getSnapshot(): readonly RouteStatus[];
  accept(status: RouteStatus): void;
  clear(): void;
};

export function createRouteStatusStore(): RouteStatusStore {
  let items: readonly RouteStatus[] = [];
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => items,
    accept(status) {
      // Newest per record id; a terminal status is never replaced by another
      // for the same record (AD-7 §5 "Coalescing").
      if (items.some((i) => i.recordId === status.recordId && i.requestKind === status.requestKind)) return;
      items = [status, ...items].slice(0, MAX_KEPT);
      notify();
    },
    clear() {
      if (items.length === 0) return;
      items = [];
      notify();
    },
  };
}

/** One store per page, created lazily so no module-level state exists in a test. */
export const routeStatusStore = createRouteStatusStore();
