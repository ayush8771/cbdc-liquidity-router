import { act, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataModeContext } from "../../src/api/dataMode";
import { createApiClient } from "../../src/api/client";
import { AuthContext, type AuthContextValue } from "../../src/auth/AuthContext";
import { ObservationPanel } from "../../src/features/observations/ObservationPanel";
import { ObservationsFlagContext } from "../../src/features/observations/flags";
import type { Freshness } from "../../src/features/observations/types";
import { TEST_USER } from "../renderRoute";
import { makeValue, snapshot, sse, streamResponse } from "./fixtures";

/*
 * O-10's label clause, for DISPLAYED OBSERVATION VALUES (AD-9 §4.3; 3.5-S
 * authorization §6 criterion 4). AD-9 §4.3 recorded the clause as PROPOSED and
 * unverified because no test asserted it. This file asserts the half that is
 * existing behaviour and needs no new requirement:
 *
 *   every value the panel displays carries a provenance label, in EVERY
 *   freshness state the closed `Freshness` type admits.
 *
 * panel.test.tsx already covers the three states one at a time. What was
 * missing, and is added here, is the EXHAUSTIVE form: the three states shown
 * together in one render, plus a compile-time check that they are the whole
 * domain, so a new `Freshness` member cannot ship without a label rule.
 *
 * NOT asserted here, and still open: AD-9 §4.3's other reading, that a
 * ROUTING value without a label must be refused. AD-9 records that no code or
 * test enforces it and that adopting it would be a new requirement needing an
 * approved change. This file adds no such refusal.
 */

// Exhaustiveness: if `Freshness` gains a member, this object stops compiling,
// so the table below can never silently cover less than the whole domain.
const ALL_FRESHNESS: Record<Freshness, true> = { fresh: true, stale: true, unavailable: true };

/** Ages chosen against fixtures.PROFILE: stale after 6 s, unavailable after 30 s. */
const AGE_FOR: Record<Freshness, number | null> = { fresh: 1000, stale: 10_000, unavailable: null };

type Call = { signal: AbortSignal; respond: (r: Response) => void; reject: (e: unknown) => void };
let calls: Call[] = [];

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
    postContextClaim: async () => {},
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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  calls = [];
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => "visible");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("O-10 label clause — displayed observation values (AD-9 §4.3)", () => {
  it("labels every displayed value, with all three freshness states on screen at once", async () => {
    // AED/MXN fresh, EUR/USD stale, GBP/PHP unavailable, USD/INR fresh. The
    // fourth pair is present because a snapshot must carry all four.
    const states: Array<[string, string, Freshness]> = [
      ["AED", "MXN", "fresh"],
      ["EUR", "USD", "stale"],
      ["GBP", "PHP", "unavailable"],
      ["USD", "INR", "fresh"],
    ];
    expect(new Set(states.map(([, , f]) => f))).toEqual(new Set(Object.keys(ALL_FRESHNESS)));

    render(wrap(<ObservationPanel />));
    await flush();
    const stream = streamResponse();
    calls[0]?.respond(stream.response);
    stream.push(sse(snapshot(1, states.map(([b, q, f], i) => makeValue(b, q, AGE_FOR[f], f, `${i + 1}.2345`)))));
    await flush();

    const body = screen.getByTestId("observation-panel").querySelector("tbody");
    expect(body).not.toBeNull();
    const rows = Array.from(body!.querySelectorAll("tr"));
    expect(rows).toHaveLength(states.length);

    for (const [i, [base, quote, freshness]] of states.entries()) {
      const row = within(rows[i]!);
      expect(row.getByText(`${base}/${quote}`)).toBeInTheDocument();
      // The label cell is the third column, and it is never blank.
      const label = rows[i]!.querySelectorAll("td")[2];
      expect(label?.textContent?.trim()).not.toBe("");
      if (freshness === "unavailable") {
        expect(label).toHaveTextContent(/^Unavailable$/);
      } else if (freshness === "stale") {
        expect(label).toHaveTextContent("SIMULATED · stale");
      } else {
        expect(label).toHaveTextContent(/^SIMULATED$/);
      }
    }
  });

  it("shows a rate only where the label is not Unavailable, so no number is ever unlabelled", async () => {
    render(wrap(<ObservationPanel />));
    await flush();
    const stream = streamResponse();
    calls[0]?.respond(stream.response);
    stream.push(
      sse(
        snapshot(1, [
          makeValue("AED", "MXN", null, "unavailable"),
          makeValue("EUR", "USD", 1000, "fresh", "2.2345"),
          makeValue("GBP", "PHP", 10_000, "stale", "3.2345"),
          makeValue("USD", "INR", null, "unavailable"),
        ]),
      ),
    );
    await flush();

    const rows = Array.from(screen.getByTestId("observation-panel").querySelectorAll("tbody tr"));
    for (const row of rows) {
      const cells = Array.from(row.querySelectorAll("td")).map((c) => c.textContent?.trim() ?? "");
      const [, rate, label] = cells;
      expect(label).not.toBe("");
      // A displayed number and the "Unavailable" label are mutually exclusive.
      if (label === "Unavailable") expect(rate).toBe("Unavailable");
      else expect(rate).toMatch(/^\d/);
    }
  });
});
