import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataModeContext } from "../../src/api/dataMode";
import { createApiClient } from "../../src/api/client";
import { AuthContext, type AuthContextValue } from "../../src/auth/AuthContext";
import { ObservationPanel } from "../../src/features/observations/ObservationPanel";
import { claimItems, CONTEXT_CLAIMS_ENABLED } from "../../src/features/observations/contextCapture";
import { ObservationsFlagContext } from "../../src/features/observations/flags";
import { routeStatusStore } from "../../src/features/routeStatus/store";
import type { ObservationState } from "../../src/features/observations/types";
import { TEST_USER } from "../renderRoute";
import { freshValues, snapshot, sse, streamResponse } from "./fixtures";

/*
 * Phase 3.5-S2 displayed-context capture (AD-7 §8, AD-11 P-6, AD6-Q3 / T-9),
 * browser half. The capability is the narrow `postContextClaim` of
 * auth/observationSession, NOT the API client (AD-6 B-8).
 *
 * The build flag is off in this suite, so the send path is asserted through
 * the exported pure builder and the store wiring, and the default-off
 * behaviour is asserted directly. The server-side checks have their own tests
 * in services/backend/test/unit/contextClaims.test.ts.
 *
 * The import rule is NOT re-asserted here: isolation.test.ts already lints the
 * whole observations directory, so `../../api/client` is rejected from this
 * module by the same rule that covers its siblings.
 */

type Call = { signal: AbortSignal; respond: (r: Response) => void; reject: (e: unknown) => void };
let calls: Call[] = [];
let claims: unknown[] = [];

function session(): AuthContextValue {
  return {
    status: "signedIn",
    user: TEST_USER,
    sessionNotice: null,
    authMode: "dev",
    startSignIn: () => {},
    signIn: async () => ({ ok: false, reason: "unavailable" }),
    signOut: () => {},
    api: createApiClient({ getToken: () => null, fetchImpl: () => Promise.reject(new Error("the API client must not be used")) }),
    openObservationStream: (signal) => new Promise<Response>((resolve, reject) => calls.push({ signal, respond: resolve, reject })),
    postContextClaim: async (body) => { claims.push(body); },
  };
}

const wrap = (children: ReactNode) => (
  <DataModeContext.Provider value="live">
    <ObservationsFlagContext.Provider value={true}>
      <AuthContext.Provider value={session()}>{children}</AuthContext.Provider>
    </ObservationsFlagContext.Provider>
  </DataModeContext.Provider>
);

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

const PROFILE: ObservationState["profile"] = {
  expectedIntervalMs: 2000,
  liveMaxAgeMs: null,
  staleAfterMs: 6000,
  unavailableAfterMs: 30000,
  clockToleranceMs: 1000,
};

const value = (base: string, quote: string, ageAtReceiptMs: number | null, rate: string | null = "1.2345") => ({
  base,
  quote,
  rate,
  sourceId: "synthetic.fx",
  provenanceClass: "synthetic" as const,
  transport: "synthetic",
  ageAtReceiptMs,
  receivedAtMs: 0,
  unavailable: ageAtReceiptMs === null,
});

const stateWith = (values: ObservationState["values"]): ObservationState => ({
  phase: "streaming",
  stopReason: null,
  tooManyStreams: false,
  source: { sourceId: "synthetic.fx", status: "ok" },
  profile: PROFILE,
  values,
  withheld: 0,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  calls = [];
  claims = [];
  routeStatusStore.clear();
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => "visible");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  routeStatusStore.clear();
});

describe("claimItems — AD-7 §8's closed schema", () => {
  it("records pair, label, freshness and a non-negative integer age, and nothing else", () => {
    const items = claimItems(stateWith([value("AED", "MXN", 1000), value("EUR", "USD", 10_000)]), 0);
    expect(items).toEqual([
      { event_id: null, subject: "AED/MXN", label: "SIMULATED", freshness: "fresh", age_ms: 1000 },
      { event_id: null, subject: "EUR/USD", label: "SIMULATED · stale", freshness: "stale", age_ms: 10_000 },
    ]);
    // §5 "Never accepted": no rate, source, token, amount, corridor or user text.
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(["age_ms", "event_id", "freshness", "label", "subject"]);
    }
  });

  it("labels an unavailable value and never sends a negative age", () => {
    const items = claimItems(stateWith([value("GBP", "PHP", null, null)]), 5000);
    expect(items[0]).toMatchObject({ subject: "GBP/PHP", label: "Unavailable", freshness: "unavailable" });
    expect(items[0]!.age_ms).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(items[0]!.age_ms)).toBe(true);
  });

  it("is empty with no accepted snapshot, so a claim with no displayed row is never built", () => {
    expect(claimItems({ ...stateWith(null), profile: null }, 0)).toEqual([]);
    expect(claimItems({ ...stateWith(null) }, 0)).toEqual([]);
  });

  // Phase 3.5-L. `labelFor` used to write "SIMULATED" in, which was true only
  // while no real value could be displayed. With OBSERVED_DASHBOARD on, a claim
  // would have recorded the INVERSE of what the person saw, in an append-only
  // row no role can delete.
  it("records REAL for a real value, not the constant it used to write in", () => {
    const real = {
      ...value("EUR", "USD", 1000),
      sourceId: "ecb.fx.reference",
      provenanceClass: "real" as const,
      transport: "scheduled",
      sourceTimestamp: "2026-12-04T15:00:00.000Z",
      // The ECB profile, as the server sends it beside such a value.
      profile: { ...PROFILE, staleAfterMs: 129_600_000, unavailableAfterMs: 604_800_000, clockToleranceMs: 60_000 },
    };
    const items = claimItems(stateWith([value("AED", "MXN", 1000), real]), 0);
    expect(items[1]).toEqual({ event_id: null, subject: "EUR/USD", label: "REAL", freshness: "fresh", age_ms: 1000 });
    // The simulated row beside it is unchanged, so the label is per value.
    expect(items[0]!.label).toBe("SIMULATED");
    // And the schema is still the closed one: no timestamp, source or rate leaks in.
    expect(Object.keys(items[1]!).sort()).toEqual(["age_ms", "event_id", "freshness", "label", "subject"]);
  });

  it("records REAL · stale on its own profile, the same suffix the badge shows", () => {
    const real = {
      ...value("EUR", "USD", 130_000_000),
      sourceId: "ecb.fx.reference",
      provenanceClass: "real" as const,
      transport: "scheduled",
      sourceTimestamp: "2026-12-04T15:00:00.000Z",
      profile: { ...PROFILE, staleAfterMs: 129_600_000, unavailableAfterMs: 604_800_000, clockToleranceMs: 60_000 },
    };
    const items = claimItems(stateWith([real]), 0);
    expect(items[0]).toMatchObject({ label: "REAL · stale", freshness: "stale" });
    // On the synthetic profile the same age would have been withdrawn, which is
    // why the claim must follow the value's own profile too.
    expect(items[0]!.age_ms).toBe(130_000_000);
  });

  it("a provenance the panel does not know is Unavailable in the claim, never guessed", () => {
    const unknown = { ...value("USD", "INR", 1000), provenanceClass: null as unknown as "synthetic" };
    expect(claimItems(stateWith([unknown]), 0)[0]).toMatchObject({ label: "Unavailable" });
  });

  it("never exceeds AD-7 §8's 50-item bound", () => {
    const many = Array.from({ length: 60 }, (_, i) => value(`A${i}`, "USD", 1000));
    expect(claimItems(stateWith(many), 0)).toHaveLength(50);
  });
});

describe("routing independence (AD-6 §6.1, T-9)", () => {
  it("is off by default, so a default build sends no claim at all", async () => {
    expect(CONTEXT_CLAIMS_ENABLED).toBe(false);
    render(wrap(<ObservationPanel />));
    await flush();
    const stream = streamResponse();
    calls[0]?.respond(stream.response);
    stream.push(sse(snapshot(1, freshValues())));
    await flush();
    expect(screen.getByTestId("observation-panel")).toBeInTheDocument();

    routeStatusStore.accept({
      requestKind: "transaction",
      recordId: "c0a8012e-7d3b-4f5e-9a51-2b1f3c4d5e6f",
      status: "completed",
      at: "2026-12-04T09:00:00.000Z",
      code: null,
    });
    await flush();
    expect(claims).toEqual([]);
  });

  // The AD-7 §5.2 status indicator legitimately appears when a status arrives;
  // what must not change is the OBSERVATION display, so the table is compared.
  it("renders the observation table identically whether a routing record completed or not", async () => {
    const draw = async (withStatus: boolean) => {
      const { unmount } = render(wrap(<ObservationPanel />));
      await flush();
      const stream = streamResponse();
      calls.at(-1)?.respond(stream.response);
      stream.push(sse(snapshot(1, freshValues())));
      await flush();
      if (withStatus) {
        routeStatusStore.accept({
          requestKind: "comparison",
          recordId: "c0a8012e-7d3b-4f5e-9a51-2b1f3c4d5e6f",
          status: "completed",
          at: "2026-12-04T09:00:00.000Z",
          code: null,
        });
        await flush();
      }
      const html = screen.getByTestId("observation-panel").querySelector("table")!.innerHTML;
      unmount();
      routeStatusStore.clear();
      return html;
    };
    expect(await draw(false)).toBe(await draw(true));
  });
});
