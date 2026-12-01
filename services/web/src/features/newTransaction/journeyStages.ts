/*
 * The journey tracker's stages, derived from real state only.
 *
 * Every stage here is backed by something the Application API actually
 * returned, or by the submission's own status. Nothing is invented: there is
 * no settlement progress, no per-hop timing and no in-flight state in the
 * engine, because routing is a single decision. The illustrative globe is a
 * separate panel and never feeds this file.
 *
 * Stage states: "pending" (not reached), "active" (in progress), "done",
 * "blocked" (a real negative result, such as a regulatory rejection or a
 * shortfall) and "unknown" (the request's outcome could not be determined).
 */
import { formatPercent, formatUsd } from "../../lib/format";
import type { DecisionView, TransactionDetailView } from "../transactions/detailTypes";
import type { LiveSubmitResult } from "./types";

export type StageState = "pending" | "active" | "done" | "blocked" | "unknown";

export type JourneyStageId = "request" | "feasibility" | "allocation" | "execution" | "outcome";

export type JourneyStage = {
  id: JourneyStageId;
  label: string;
  state: StageState;
  /** One line of real detail, or null when the stage has not been reached. */
  detail: string | null;
};

const LABELS: Record<JourneyStageId, string> = {
  request: "Request",
  feasibility: "Feasibility check",
  allocation: "Venue allocation",
  execution: "Execution",
  outcome: "Outcome",
};

const ORDER: JourneyStageId[] = ["request", "feasibility", "allocation", "execution", "outcome"];

function stage(id: JourneyStageId, state: StageState, detail: string | null = null): JourneyStage {
  return { id, label: LABELS[id], state, detail };
}

/** Every stage pending, with the first one active. Used while a request is running. */
function allPending(firstState: StageState, firstDetail: string | null): JourneyStage[] {
  return ORDER.map((id, i) => (i === 0 ? stage(id, firstState, firstDetail) : stage(id, "pending")));
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The three decision-backed stages, for a transaction that reached the engine. */
function decisionStages(decision: DecisionView, outcome: TransactionDetailView["outcome"]): JourneyStage[] {
  const { feasibility, allocations, totals } = decision;

  if (!feasibility.allowed) {
    // A regulatory rejection is a real result: feasibility blocks, and nothing after it ran.
    return [
      stage("feasibility", "blocked", feasibility.reason ?? "Not allowed by the feasibility rules"),
      stage("allocation", "pending", "Not reached: nothing was allocated"),
      stage("execution", "pending", "Not reached: nothing was executed"),
      stage("outcome", "blocked", "Nothing allocated"),
    ];
  }

  const used = allocations.filter((a) => a.amountRequestedUsd > 0).length;
  // Only count clipping the Allocations table also shows: it formats USD with no
  // fraction digits, so a residue under $0.50 displays as "$0". Raw values are untouched.
  const clipped = allocations.filter((a) => a.amountClippedUsd >= 0.5).length;

  return [
    stage("feasibility", "done", `Allowed · knowledge ${feasibility.knowledgeVersion}`),
    stage("allocation", "done", `Split across ${plural(used, "venue", "venues")}`),
    stage(
      "execution",
      clipped > 0 ? "blocked" : "done",
      clipped > 0
        ? `${plural(clipped, "venue", "venues")} clipped by available liquidity`
        : "Executed in full at every venue",
    ),
    // Wording differs from the result panel's notices on purpose, so the two
    // read as a summary and a detail rather than the same sentence twice.
    stage(
      "outcome",
      outcome === "completed" ? "done" : "blocked",
      outcome === "completed"
        ? `${formatPercent(totals.completionRatio)} of the amount executed`
        : outcome === "partial"
          ? `${formatPercent(totals.completionRatio)} executed · ${formatUsd(totals.unroutedAmountBasedUsd)} unrouted`
          : "Nothing allocated",
    ),
  ];
}

/**
 * The stages for the current submission. `status` is the form's own state, so
 * the tracker shows the request stage before any result exists.
 */
export function journeyStages(status: "idle" | "submitting" | "done", result: LiveSubmitResult | null): JourneyStage[] {
  if (status === "submitting") return allPending("active", "Sending the request");
  if (!result) return allPending("pending", null);

  if (result.kind === "uncertain") {
    // The request may have been saved. Never reported as "nothing happened".
    return [
      stage("request", "unknown", "Sent, but the outcome could not be read"),
      ...ORDER.slice(1).map((id) => stage(id, "unknown", "Unknown: the result never arrived")),
    ];
  }

  if (result.kind === "error") {
    const saved = result.error.details.transactionId !== undefined;
    return [
      stage("request", saved ? "done" : "blocked", saved ? "Accepted and saved as failed" : "Not accepted"),
      ...ORDER.slice(1).map((id) =>
        stage(id, "pending", saved ? "Not reached: the transaction has no decision" : "Not reached"),
      ),
    ];
  }

  const { transaction } = result;
  const request = stage("request", "done", `Accepted · ${transaction.id}`);
  if (!transaction.decision) {
    return [request, ...ORDER.slice(1).map((id) => stage(id, "pending", "Not reached: the transaction has no decision"))];
  }
  return [request, ...decisionStages(transaction.decision, transaction.outcome)];
}

/**
 * The allocation split, largest share first, for the split bar. `share` is the
 * executed amount over the total executed, so the bar shows what actually
 * moved rather than what was asked for. Returns [] when nothing was executed.
 */
export function executedSplit(decision: DecisionView): { bridgeUid: string; share: number; executedUsd: number }[] {
  const total = decision.totals.executedUsd;
  if (total <= 0) return [];
  return decision.allocations
    .filter((a) => a.amountExecutedUsd > 0)
    .map((a) => ({ bridgeUid: a.bridgeUid, share: a.amountExecutedUsd / total, executedUsd: a.amountExecutedUsd }))
    .sort((a, b) => b.share - a.share);
}
