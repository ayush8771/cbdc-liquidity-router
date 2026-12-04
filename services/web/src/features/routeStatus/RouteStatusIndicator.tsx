import { useSyncExternalStore } from "react";
import { routeStatusStore } from "./store";

/*
 * The only reader of the routing-status store (AD-7 §5.2). It shows that a
 * request THIS user submitted — possibly in another tab — has finished, so the
 * dashboard need not be refreshed by hand. It says nothing about observations
 * and must never be described as "live data" or "live routing" (D-15); it is
 * not authoritative either: the v0.4 record is.
 */
export function RouteStatusIndicator() {
  const items = useSyncExternalStore(routeStatusStore.subscribe, routeStatusStore.getSnapshot);
  if (items.length === 0) return null;
  return (
    <div className="mb-4" role="status" data-testid="route-status">
      <ul className="text-meta text-ink-muted">
        {items.map((item) => (
          <li key={`${item.requestKind}:${item.recordId}`}>
            {item.requestKind === "transaction" ? "Transaction" : "Comparison"} {item.recordId}:{" "}
            {item.status === "completed" ? "completed" : `failed${item.code ? ` (${item.code})` : ""}`}. Open it to see
            the result.
          </li>
        ))}
      </ul>
    </div>
  );
}
