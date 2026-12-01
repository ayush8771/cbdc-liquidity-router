import { describe, expect, it } from "vitest";
import { executedSplit, journeyStages } from "../src/features/newTransaction/journeyStages";
import type { DecisionView, TransactionDetailView } from "../src/features/transactions/detailTypes";
import type { AllocationView } from "../src/features/transactions/detailTypes";
import type { LiveSubmitResult, ServerError } from "../src/features/newTransaction/types";

function allocation(over: Partial<AllocationView> & { bridgeUid: string }): AllocationView {
  return {
    dataSourceTag: "real_static_bridge",
    feePct: 0.01,
    liquidityUsd: 1_000_000,
    shareRequested: 1,
    amountRequestedUsd: 0,
    amountExecutedUsd: 0,
    amountClippedUsd: 0,
    ...over,
  };
}

function decision(over: Partial<DecisionView> = {}): DecisionView {
  return {
    decisionId: `sha256:${"a".repeat(64)}`,
    feasibility: { allowed: true, reason: null, decisiveFactIds: [], knowledgeVersion: "kb-1" },
    allocations: [],
    totals: {
      requestedUsd: 100_000,
      executedUsd: 100_000,
      unroutedAmountBasedUsd: 0,
      completionRatio: 1,
      completed: true,
      bridgesUsed: 1,
    },
    regime: "below_cheapest",
    warnings: [],
    ...over,
  };
}

function routed(over: Partial<TransactionDetailView> = {}): LiveSubmitResult {
  return {
    kind: "routed",
    transaction: {
      id: "txn_1",
      createdAt: "2025-09-30T00:00:00Z",
      status: "routed",
      outcome: "completed",
      corridor: "USA->IND",
      senderCountry: "USA",
      receiverCountry: "IND",
      amountUsd: 100_000,
      simulationDate: "2025-09-30",
      stateMode: "historicalReplay",
      policy: "cheapestFeasible",
      policyTier: "baseline",
      clientReference: null,
      failure: null,
      decision: decision(),
      ...over,
    },
  };
}

const serverError = (details: ServerError["details"] = {}): LiveSubmitResult => ({
  kind: "error",
  error: { status: 500, code: "X", message: "m", details, requestId: "r" },
});

/** The five stage ids, in order, with their states. */
const shape = (r: Parameters<typeof journeyStages>[1], s: Parameters<typeof journeyStages>[0] = "done") =>
  journeyStages(s, r).map((x) => [x.id, x.state]);

describe("journeyStages", () => {
  it("is all pending before anything is submitted", () => {
    expect(shape(null, "idle")).toEqual([
      ["request", "pending"],
      ["feasibility", "pending"],
      ["allocation", "pending"],
      ["execution", "pending"],
      ["outcome", "pending"],
    ]);
  });

  it("marks only the request stage active while submitting", () => {
    const stages = journeyStages("submitting", null);
    expect(stages[0]).toMatchObject({ id: "request", state: "active", detail: "Sending the request" });
    expect(stages.slice(1).every((s) => s.state === "pending")).toBe(true);
  });

  it("blocks feasibility and reaches nothing after it for a regulatory rejection", () => {
    const result = routed({
      outcome: "rejected",
      decision: decision({
        feasibility: { allowed: false, reason: "Above the cap", decisiveFactIds: ["f1"], knowledgeVersion: "kb-1" },
        allocations: [],
      }),
    });
    expect(shape(result)).toEqual([
      ["request", "done"],
      ["feasibility", "blocked"],
      ["allocation", "pending"],
      ["execution", "pending"],
      ["outcome", "blocked"],
    ]);
    expect(journeyStages("done", result)[1]!.detail).toBe("Above the cap");
  });

  it("completes every stage for a fully executed transaction", () => {
    const result = routed({
      decision: decision({
        allocations: [allocation({ bridgeUid: "b1", amountRequestedUsd: 100_000, amountExecutedUsd: 100_000 })],
      }),
    });
    expect(shape(result)).toEqual([
      ["request", "done"],
      ["feasibility", "done"],
      ["allocation", "done"],
      ["execution", "done"],
      ["outcome", "done"],
    ]);
    expect(journeyStages("done", result)[2]!.detail).toBe("Split across 1 venue");
  });

  it("flags execution and the outcome when a venue was clipped", () => {
    const result = routed({
      outcome: "partial",
      decision: decision({
        allocations: [
          allocation({ bridgeUid: "b1", amountRequestedUsd: 70_000, amountExecutedUsd: 30_000, amountClippedUsd: 40_000 }),
          allocation({ bridgeUid: "b2", amountRequestedUsd: 30_000, amountExecutedUsd: 30_000 }),
        ],
        totals: {
          requestedUsd: 100_000,
          executedUsd: 60_000,
          unroutedAmountBasedUsd: 40_000,
          completionRatio: 0.6,
          completed: false,
          bridgesUsed: 2,
        },
      }),
    });
    const stages = journeyStages("done", result);
    expect(stages[2]).toMatchObject({ state: "done", detail: "Split across 2 venues" });
    expect(stages[3]).toMatchObject({ state: "blocked", detail: "1 venue clipped by available liquidity" });
    // Deliberately worded differently from the result panel's "Partially completed" notice.
    expect(stages[4]!.state).toBe("blocked");
    expect(stages[4]!.detail).toContain("unrouted");
  });

  it("ignores sub-cent clipping residues the Allocations table shows as $0", () => {
    const result = routed({
      decision: decision({
        allocations: [
          allocation({ bridgeUid: "b1", amountRequestedUsd: 70_000, amountExecutedUsd: 70_000, amountClippedUsd: 0.000001 }),
          allocation({ bridgeUid: "b2", amountRequestedUsd: 30_000, amountExecutedUsd: 30_000, amountClippedUsd: 0.49 }),
        ],
      }),
    });
    const stages = journeyStages("done", result);
    expect(stages[3]).toMatchObject({ state: "done", detail: "Executed in full at every venue" });
  });

  it("reports clipping from $0.50, the point the table stops showing $0", () => {
    const stages = journeyStages(
      "done",
      routed({
        decision: decision({
          allocations: [allocation({ bridgeUid: "b1", amountRequestedUsd: 100_000, amountExecutedUsd: 99_999.5, amountClippedUsd: 0.5 })],
        }),
      }),
    );
    expect(stages[3]).toMatchObject({ state: "blocked", detail: "1 venue clipped by available liquidity" });
  });

  it("still reports a genuine partial outcome when the residue is sub-cent", () => {
    const stages = journeyStages(
      "done",
      routed({
        outcome: "partial",
        decision: decision({
          allocations: [allocation({ bridgeUid: "b1", amountRequestedUsd: 100_000, amountExecutedUsd: 60_000, amountClippedUsd: 0.004 })],
          totals: {
            requestedUsd: 100_000,
            executedUsd: 60_000,
            unroutedAmountBasedUsd: 40_000,
            completionRatio: 0.6,
            completed: false,
            bridgesUsed: 1,
          },
        }),
      }),
    );
    expect(stages[3]!.state).toBe("done");
    expect(stages[4]!.state).toBe("blocked");
    expect(stages[4]!.detail).toContain("unrouted");
  });

  it("reports every stage unknown when the outcome could not be read", () => {
    const stages = journeyStages("done", { kind: "uncertain", reason: "timeout" });
    expect(stages.every((s) => s.state === "unknown")).toBe(true);
    expect(stages[0]!.detail).toBe("Sent, but the outcome could not be read");
  });

  it("separates a saved failure from a rejected request", () => {
    expect(shape(serverError({ transactionId: "txn_9" }))[0]).toEqual(["request", "done"]);
    expect(shape(serverError())[0]).toEqual(["request", "blocked"]);
  });

  it("reaches no stage past the request when a routed transaction has no decision", () => {
    const stages = journeyStages("done", routed({ decision: null }));
    expect(stages[0]!.state).toBe("done");
    expect(stages.slice(1).every((s) => s.state === "pending")).toBe(true);
  });
});

describe("executedSplit", () => {
  it("is empty when nothing was executed", () => {
    expect(executedSplit(decision({ totals: { ...decision().totals, executedUsd: 0 } }))).toEqual([]);
  });

  it("orders venues by executed share, largest first, and skips unexecuted ones", () => {
    const rows = executedSplit(
      decision({
        allocations: [
          allocation({ bridgeUid: "small", amountExecutedUsd: 25_000 }),
          allocation({ bridgeUid: "none", amountExecutedUsd: 0 }),
          allocation({ bridgeUid: "big", amountExecutedUsd: 75_000 }),
        ],
      }),
    );
    expect(rows.map((r) => r.bridgeUid)).toEqual(["big", "small"]);
    expect(rows[0]!.share).toBeCloseTo(0.75);
    expect(rows[1]!.share).toBeCloseTo(0.25);
  });
});
