import { useEffect, useRef } from "react";
import { useObservationSession } from "../../auth/observationSession";
import { routeStatusStore } from "../routeStatus/store";
import { currentAgeMs, valueFreshness } from "./freshness";
import { presentationFor } from "./types";
import type { ObservationState, ObservationValue } from "./types";

/*
 * Displayed-context capture (Phase 3.5-S2; AD-7 §8, AD-11 P-6, AD6-Q3 / T-9).
 *
 * WHY IT HANGS OFF THE ROUTE-STATUS STORE. A claim names a persisted v0.4
 * record, and the only signal carrying that id WITHOUT touching the routing
 * path is the `route_status` frame (AD-7 §5.2). So capture triggers on a
 * completed status, never from a submit, a form, a response or a mapper: no
 * routing code is read, called or changed, and routing cannot observe whether
 * a claim was made (AD-6 §6.1, T-9). That independence is the point.
 *
 * KNOWN SEMANTIC LIMIT, and the reason `trust_level` is `browser_claim`: the
 * status arrives on the stream AFTER the request finished, so the rows claimed
 * are the ones on screen at COMPLETION, not at submission. With a 2 s
 * generator interval the two usually agree, and `captured_at` is informational
 * only (AD-7 §8), but a claim is a claim and never proof of what was displayed.
 *
 * shortcut: at most one claim per record per mount, tracked in a ref; the
 * server's P-6 unique constraint is the real guard and answers 409. Revisit if
 * a claim ever needs to be retried or amended.
 */

/**
 * Off by default, and read the way the T6 probe reads its flag: Vite replaces
 * `import.meta.env` with a literal, so a default build minifies the send away
 * entirely. It must match the backend's `CONTEXT_CLAIMS=on`, which decides
 * whether the route is mounted at all; with the route absent a send would only
 * ever 404, which this module already ignores.
 */
export const CONTEXT_CLAIMS_ENABLED = import.meta.env.VITE_CONTEXT_CLAIMS === "on";

/** AD-7 §8's bound. The panel shows four rows, so this is headroom, not a limit in practice. */
const MAX_ITEMS = 50;

/**
 * The label text the panel renders, so the claim records what was actually on
 * screen — read from the value's own `provenance_class`, **never a constant**.
 *
 * Phase 3.5-L: this was `"SIMULATED"` written in, which was true only while no
 * real value could be displayed. From 3.5-L the panel can render `REAL`, so the
 * constant would have stored the **inverse** of what a person saw, in an
 * append-only `ContextClaim` row no role can delete — the W-1 defect
 * (AD-4 §8.1) in the claim path. It uses `presentationFor`, the same function
 * the panel's badge uses, and the same `· stale` suffix, so the two cannot
 * drift apart again.
 *
 * An unknown provenance is `Unavailable`, exactly as the panel shows it: a
 * claim never guesses a label.
 */
function labelFor(value: ObservationValue, freshness: "fresh" | "stale" | "unavailable"): string {
  const presentation = presentationFor(value);
  if (freshness === "unavailable" || presentation === null) return "Unavailable";
  return freshness === "stale" ? `${presentation.label} · stale` : presentation.label;
}

/**
 * The closed `items[]` of AD-7 §8, built from the panel's own displayed state.
 * `event_id` is null because the client keeps no event id for a shown value;
 * the schema permits it. Nothing but pair, label, freshness and age is sent:
 * no rate, source, token, amount, corridor or user text (§5 "Never accepted").
 */
export function claimItems(state: ObservationState, nowMs: number) {
  if (!state.values || !state.profile) return [];
  return state.values.slice(0, MAX_ITEMS).map((value) => {
    const freshness = valueFreshness(value, state.profile!, nowMs);
    const age = currentAgeMs(value, nowMs);
    return {
      event_id: null,
      subject: `${value.base}/${value.quote}`,
      label: labelFor(value, freshness),
      freshness,
      age_ms: Math.max(0, Math.round(age ?? 0)),
    };
  });
}

/**
 * Sends one claim per completed routing record. A no-op when the panel has no
 * accepted snapshot: a claim with no displayed row would say nothing.
 */
export function useContextCapture(state: ObservationState, nowMs: number): void {
  const { postContextClaim } = useObservationSession();
  const claimed = useRef(new Set<string>());
  // The newest state is read when a status arrives, not when it was subscribed.
  // Synced in an effect, never during render (react-hooks/refs), so a claim can
  // lag the screen by at most one render — within the semantic limit above.
  const latest = useRef({ state, nowMs });
  useEffect(() => {
    latest.current = { state, nowMs };
  }, [state, nowMs]);

  useEffect(() => {
    if (!CONTEXT_CLAIMS_ENABLED) return;
    const send = () => {
      for (const status of routeStatusStore.getSnapshot()) {
        // A failure may have persisted no record, so only a completed one is claimed.
        if (status.status !== "completed") continue;
        const key = `${status.requestKind}:${status.recordId}`;
        if (claimed.current.has(key)) continue;
        const items = claimItems(latest.current.state, latest.current.nowMs);
        if (items.length === 0) continue;
        claimed.current.add(key);
        void postContextClaim({
          request_kind: status.requestKind,
          record_id: status.recordId,
          captured_at: new Date().toISOString(),
          items,
        });
      }
    };
    send(); // a status already in the store when this mounted
    return routeStatusStore.subscribe(send);
  }, [postContextClaim]);
}
