import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransactionList } from "../src/features/transactions/TransactionList";
import { AllocationTable } from "../src/features/transactions/detail/AllocationTable";
import { DetailOverview } from "../src/features/transactions/detail/DetailOverview";
import { formatTransactionUsd } from "../src/features/transactions/transactionAmounts";
import { JourneyTimeline, buildJourney } from "../src/features/transactions/detail/JourneyTimeline";
import { PREVIEW_TRANSACTION_DETAILS } from "../src/preview/previewDetail";
import { PREVIEW_TRANSACTIONS } from "../src/preview/previewData";
import { renderRoute } from "./renderRoute";

const original = window.matchMedia;
afterEach(() => {
  window.matchMedia = original;
});
function mockWidth(width: number) {
  window.matchMedia = vi.fn(
    (query: string) =>
      ({
        matches: query === "(min-width: 1024px)" ? width >= 1024 : false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  ) as unknown as typeof window.matchMedia;
}

const byOutcome = (outcome: "completed" | "partial" | "rejected" | "failed") => {
  const found = PREVIEW_TRANSACTION_DETAILS.find((d) => d.outcome === outcome);
  if (!found) throw new Error(`The preview data has no ${outcome} transaction.`);
  return found;
};
const journey = () => screen.getByRole("region", { name: "Journey" });
const stepNames = () => within(journey()).getAllByRole("listitem").map((li) => li.querySelector(".eyebrow")?.textContent);

describe("Journey timeline: only what the record says", () => {
  it("has the same five steps for every outcome, in order", () => {
    for (const outcome of ["completed", "partial", "rejected", "failed"] as const) {
      expect(buildJourney(byOutcome(outcome)).map((s) => s.title)).toEqual(["Requested", "Feasibility check", "Allocation", "Simulated execution", "Outcome"]);
    }
  });

  it("shows a completed transaction as allowed, allocated and executed in full", () => {
    const d = byOutcome("completed");
    render(<JourneyTimeline detail={d} />);
    expect(stepNames()).toEqual(["Requested", "Feasibility check", "Allocation", "Simulated execution", "Outcome"]);
    expect(journey()).toHaveTextContent("Allowed");
    expect(journey()).toHaveTextContent("Executed in full");
    expect(journey()).toHaveTextContent("Completed");
    for (const a of d.decision!.allocations) expect(journey()).toHaveTextContent(a.bridgeUid);
  });

  it("shows a partial transaction as executed in part, never in full", () => {
    render(<JourneyTimeline detail={byOutcome("partial")} />);
    expect(journey()).toHaveTextContent("Executed in part");
    expect(journey()).not.toHaveTextContent("Executed in full");
    expect(journey()).toHaveTextContent("Partial");
  });

  it("stops a rejected transaction at feasibility, with nothing allocated or executed, and not as a failure", () => {
    const d = byOutcome("rejected");
    render(<JourneyTimeline detail={d} />);
    expect(journey()).toHaveTextContent("Not allowed");
    expect(journey()).toHaveTextContent("Nothing was allocated.");
    expect(journey()).toHaveTextContent("Nothing was executed.");
    expect(journey()).toHaveTextContent("Rejected");
    expect(journey()).not.toHaveTextContent(/Executed in (full|part)/);
    expect(journey()).not.toHaveTextContent("Failed");
    expect(journey()).not.toHaveTextContent("Completed");
  });

  it("does not claim anything about a failed call's feasibility, allocation or execution: no decision means not established", () => {
    const d = byOutcome("failed");
    expect(d.decision).toBeNull();
    render(<JourneyTimeline detail={d} />);
    expect(within(journey()).getAllByText("Not established")).toHaveLength(3);
    expect(journey()).toHaveTextContent("No decision was recorded, so this is not established.");
    expect(journey()).toHaveTextContent("The routing call failed.");
    expect(journey()).toHaveTextContent("Failed");
    // Nothing that would say a step ran or what it decided.
    expect(journey()).not.toHaveTextContent(/Allowed|Not allowed|Executed|Completed|venues?\b|Not reached|Call failed/);
  });

  it("gives the same not-established steps even if a decision were attached to a failed record", () => {
    const failed = byOutcome("failed");
    const detail = { ...failed, decision: byOutcome("completed").decision };
    const steps = buildJourney(detail);
    expect(steps.map((s) => s.state)).toEqual(["done", "unknown", "unknown", "unknown", "stopped"]);
    render(<JourneyTimeline detail={detail} />);
    expect(journey()).not.toHaveTextContent(/Allowed|Executed|venues?\b/);
  });

  it("does not infer an allowed check from a routed record that has no decision", () => {
    const detail = { ...byOutcome("completed"), decision: null };
    expect(buildJourney(detail).map((s) => s.state)).toEqual(["done", "unknown", "unknown", "unknown", "unknown"]);
    render(<JourneyTimeline detail={detail} />);
    expect(journey()).not.toHaveTextContent(/Allowed|Executed in/);
    expect(journey()).toHaveTextContent("Completion outcome unavailable");
  });

  it("keeps the four outcomes' step states distinct", () => {
    const states = (o: "completed" | "partial" | "rejected" | "failed") => buildJourney(byOutcome(o)).map((s) => s.state);
    expect(states("completed")).toEqual(["done", "done", "done", "done", "done"]);
    expect(states("partial")).toEqual(["done", "done", "done", "warning", "warning"]);
    expect(states("rejected")).toEqual(["done", "stopped", "notReached", "notReached", "stopped"]);
    expect(states("failed")).toEqual(["done", "unknown", "unknown", "unknown", "stopped"]);
  });

  it("never shows a step time or a duration: the only time is the record's own creation time, once", () => {
    for (const outcome of ["completed", "partial", "rejected", "failed"] as const) {
      const { unmount } = render(<JourneyTimeline detail={byOutcome(outcome)} />);
      const text = journey().textContent ?? "";
      expect(text.match(/\d{1,2}:\d{2}/g) ?? []).toHaveLength(1); // the createdAt clock time
      expect(text.match(/Created/g) ?? []).toHaveLength(1);
      expect(text).not.toMatch(/\b\d+(\.\d+)?\s?(ms|s|sec|seconds|minutes)\b/i);
      unmount();
    }
  });

  it("says plainly that the record has no per-step times", () => {
    render(<JourneyTimeline detail={byOutcome("completed")} />);
    expect(journey()).toHaveTextContent("The record has no per-step times, so none are shown.");
  });

  it("marks every step with words, not colour alone", () => {
    render(<JourneyTimeline detail={byOutcome("rejected")} />);
    for (const li of within(journey()).getAllByRole("listitem")) expect((li.textContent ?? "").trim().length).toBeGreaterThan(8);
  });
});

describe("Allocation table with missing or empty data", () => {
  it("handles no decision", () => {
    render(<AllocationTable decision={null} amountUsd={125} />);
    expect(screen.getByText("There is no decision for this transaction, so nothing was allocated.")).toBeInTheDocument();
  });

  it("handles a decision with no allocations", () => {
    render(<AllocationTable decision={byOutcome("rejected").decision} amountUsd={byOutcome("rejected").amountUsd} />);
    expect(screen.getByText("The transaction wasn't allowed, so nothing was allocated.")).toBeInTheDocument();
  });

  it("shows the share requested as text first, with a decorative bar beside it", () => {
    const d = byOutcome("completed");
    render(<AllocationTable decision={d.decision} amountUsd={d.amountUsd} />);
    const table = screen.getByRole("table", { name: "Allocations by venue" });
    const header = within(table).getByRole("columnheader", { name: "Share requested" });
    expect(header).toBeInTheDocument();
    const bars = table.querySelectorAll('span[aria-hidden="true"] > span.bg-iris');
    expect(bars.length).toBe(d.decision!.allocations.length);
  });
});

describe("Transaction detail page", () => {
  it("shows the amounts in champagne and a labelled executed-share meter for a decided transaction", () => {
    mockWidth(1280);
    const d = byOutcome("partial");
    renderRoute(`/transactions/${d.id}`, { data: "preview" });
    const amounts = within(screen.getByRole("region", { name: "Amounts" }));
    for (const label of ["Requested", "Executed", "Unrouted"]) {
      expect(amounts.getByText(label).previousElementSibling).toHaveClass("text-accent");
    }
    expect(amounts.getByRole("meter", { name: "Executed share of the requested amount" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Journey" })).toBeInTheDocument();
  });

  it("measures the executed share against the requested amount, not against what the venues were asked for", () => {
    mockWidth(1280);
    const d = byOutcome("partial");
    // The preview partial transaction asked its venues for less than the requested amount.
    expect(d.decision!.totals.requestedUsd).toBeLessThan(d.amountUsd);
    renderRoute(`/transactions/${d.id}`, { data: "preview" });
    const meter = within(screen.getByRole("region", { name: "Amounts" })).getByRole("meter");
    expect(meter).toHaveAttribute("aria-valuemax", String(d.amountUsd));
    expect(meter).toHaveAttribute("aria-valuenow", String(d.decision!.totals.executedUsd));
    const bar = meter.firstElementChild as HTMLElement;
    expect(parseFloat(bar.style.width)).toBeCloseTo(d.decision!.totals.completionRatio * 100, 5);
    // The journey's execution step names the same denominator.
    expect(within(screen.getByRole("region", { name: "Journey" })).getByText(/ of \$25,000 simulated/)).toBeInTheDocument();
  });

  it("has no executed-share meter and no invented figures for a failed transaction", () => {
    mockWidth(1280);
    const d = byOutcome("failed");
    renderRoute(`/transactions/${d.id}`, { data: "preview" });
    const amounts = within(screen.getByRole("region", { name: "Amounts" }));
    expect(amounts.queryByRole("meter")).not.toBeInTheDocument();
    expect(amounts.getAllByText("—")).toHaveLength(2);
    expect(within(screen.getByRole("region", { name: "Allocations" })).getByText("No allocations")).toBeInTheDocument();
    // A dash is not a money figure, so it is not champagne.
    for (const dash of amounts.getAllByText("—")) expect(dash).not.toHaveClass("text-accent");
  });
});

describe("History", () => {
  const detailsLink = /^View transaction [0-9a-f]{8}$/;

  it("keeps the details link on every row and presents no globe action, because the Bridge monitor does not read ?tx yet", () => {
    mockWidth(1280);
    renderRoute("/transactions?pageSize=100", { data: "preview" });
    const table = screen.getByRole("table", { name: "Transactions" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(PREVIEW_TRANSACTIONS.length);
    rows.forEach((row, i) => {
      const t = PREVIEW_TRANSACTIONS[i]!;
      const links = within(row).getAllByRole("link");
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAccessibleName(detailsLink);
      expect(links[0]).toHaveAttribute("href", `/transactions/${t.id}`);
    });
    expect(within(table).queryByRole("link", { name: /globe/i })).not.toBeInTheDocument();
    expect(table.querySelector('a[href^="/bridges"]')).toBeNull();
  });

  it("shows money in champagne and policy names in violet, but leaves counts alone", () => {
    mockWidth(1280);
    renderRoute("/transactions", { data: "preview" });
    const table = screen.getByRole("table", { name: "Transactions" });
    expect(table.querySelector(".text-accent")).not.toBeNull();
    // The default policy carries its own mandatory label; every other policy name is violet.
    expect(table.querySelector(".text-iris")).not.toBeNull();
    expect(screen.getByText(/^Showing /).querySelector(".text-accent")).toBeNull();
  });

  it("keeps the narrow list unchanged: one details link per row and no globe link", () => {
    mockWidth(800);
    renderRoute("/transactions", { data: "preview" });
    expect(screen.queryByRole("link", { name: /globe/i })).not.toBeInTheDocument();
    const cards = screen.getByRole("list", { name: "Transactions" });
    const links = within(cards).getAllByRole("link");
    expect(links).toHaveLength(within(cards).getAllByRole("listitem").length); // one link per card
    links.forEach((l) => expect(l.getAttribute("href")).toMatch(/^\/transactions\//));
  });
});

describe("Recorded simulation amounts", () => {
  it("distinguishes feasible candidates from positive requests and simulated execution", () => {
    const detail = byOutcome("completed");
    const decision = detail.decision!;
    const positive = decision.allocations.find((venue) => venue.amountRequestedUsd > 0)!;
    const zero = { ...positive, bridgeUid: "candidate-with-no-request", amountRequestedUsd: 0, amountExecutedUsd: 0, shareRequested: 0 };
    render(<JourneyTimeline detail={{ ...detail, decision: { ...decision, allocations: [positive, zero] } }} />);
    const allocation = within(journey()).getAllByRole("listitem")[2]!;
    expect(allocation).toHaveTextContent("2 feasible candidates");
    expect(allocation).toHaveTextContent("1 with a positive request");
    expect(within(allocation).getByText(zero.bridgeUid).parentElement).toHaveTextContent(/No allocation requested.*Simulated execution \$0/);
    expect(within(allocation).getByText(positive.bridgeUid).parentElement).toHaveTextContent(/Requested \$.*Simulated execution \$/);
  });

  it("shows no successful allocation or execution when every candidate amount is zero", () => {
    const detail = byOutcome("partial");
    const decision = detail.decision!;
    const record = {
      ...detail,
      decision: {
        ...decision,
        allocations: decision.allocations.map((venue) => ({ ...venue, shareRequested: 0, amountRequestedUsd: 0, amountExecutedUsd: 0 })),
        totals: { ...decision.totals, requestedUsd: 0, executedUsd: 0, unroutedAmountBasedUsd: detail.amountUsd, completionRatio: 0 },
      },
    };
    expect(buildJourney(record).slice(2, 4).map((step) => step.state)).toEqual(["warning", "warning"]);
    render(<JourneyTimeline detail={record} />);
    expect(journey()).toHaveTextContent("0 with a positive request");
    expect(journey()).toHaveTextContent("No positive allocations requested");
    expect(journey()).toHaveTextContent("No simulated execution recorded");
    expect(journey()).not.toHaveTextContent("Executed in part");
  });

  it("preserves Completed when the tolerance leaves $20 of $300,000 unrouted", () => {
    const detail = byOutcome("completed");
    const decision = detail.decision!;
    render(<JourneyTimeline detail={{
      ...detail,
      amountUsd: 300_000,
      decision: {
        ...decision,
        totals: { ...decision.totals, completed: true, executedUsd: 299_980, unroutedAmountBasedUsd: 20, completionRatio: 299_980 / 300_000 },
      },
    }} />);
    const execution = within(journey()).getAllByRole("listitem")[3]!;
    expect(execution).toHaveTextContent("Executed in part in simulation");
    expect(execution).toHaveTextContent("$299,980 of $300,000 simulated");
    expect(execution).toHaveTextContent("$20 unrouted");
    expect(execution).not.toHaveTextContent("Executed in full");
    expect(within(journey()).getAllByRole("listitem")[4]).toHaveTextContent("Completed");
  });
});

it("renders a visible UTC year in the desktop Created cell, including across a year boundary", () => {
  const row = { ...PREVIEW_TRANSACTIONS[0]!, createdAt: "2025-01-01T00:10:00+01:00" };
  render(<MemoryRouter><TransactionList rows={[row]} caption="Recent transactions" /></MemoryRouter>);
  const cell = within(screen.getByRole("table", { name: "Recent transactions" }))
    .getByRole("cell", { name: "31 Dec 2024, 23:10 UTC" });
  expect(cell.querySelector("time")).toHaveAttribute("datetime", row.createdAt);
  expect(cell.querySelector("[title]")).toBeNull();
});


it.each([
  [0.25, "$0.25"],
  [0, "$0"],
  [-0, "$0"],
  [125, "$125"],
  [0.001, "<$0.01"],
])("uses the same money format across transaction detail at %s USD", (amount, formatted) => {
  const detail = byOutcome("partial");
  const decision = detail.decision!;
  const venue = {
    ...decision.allocations[0]!,
    feePct: 0.015,
    shareRequested: amount === 0 ? 0 : 0.5,
    liquidityUsd: amount,
    amountRequestedUsd: amount,
    amountExecutedUsd: amount,
    amountClippedUsd: 0,
  };
  const recordedDecision = {
    ...decision,
    allocations: [venue],
    totals: { ...decision.totals, requestedUsd: amount, executedUsd: amount, unroutedAmountBasedUsd: amount, completionRatio: amount === 0 ? 0 : 0.5 },
  };
  render(
    <>
      <DetailOverview detail={{ ...detail, amountUsd: 2 * amount, decision: recordedDecision }} />
      <AllocationTable decision={recordedDecision} amountUsd={2 * amount} />
    </>,
  );

  const amounts = within(screen.getByRole("region", { name: "Amounts" }));
  if (amount === 0.25) expect(amounts.getByText("Requested").previousElementSibling?.textContent).toBe("$0.50");
  expect(amounts.getByText("Executed").previousElementSibling?.textContent).toBe(formatted);
  expect(amounts.getByText("Unrouted").previousElementSibling?.textContent).toBe(formatted);
  if (amount > 0) expect(screen.getByText(/ is unrouted\./)).toHaveTextContent(formatted + " is unrouted.");
  const cells = within(screen.getByRole("table", { name: "Allocations by venue" })).getAllByRole("cell");
  expect(cells[1]?.textContent).toBe("1.50%");
  expect(cells[2]?.textContent).toBe(formatted);
  expect(cells[3]?.textContent).toBe(amount === 0 ? "Not available" : "50.0%");
  expect(cells.slice(4).map((cell) => cell.textContent)).toEqual([formatted, formatted, "$0"]);
  const steps = within(journey()).getAllByRole("listitem");
  expect(within(steps[2]!).getByText(amount > 0 ? "Requested " + formatted : "No allocation requested")).toBeInTheDocument();
  expect(within(steps[2]!).getByText("Simulated execution " + formatted)).toBeInTheDocument();
  expect(steps[3]).toHaveTextContent(formatted + " of ");
  expect(steps[3]).toHaveTextContent(formatted + " unrouted");
});


it.each([
  [0, "$0"], [-0, "$0"], [-0.25, "Not available"], [-1, "Not available"],
  [-0.0001, "Not available"], [0.0001, "<$0.01"], [0.009, "<$0.01"], [0.01, "$0.01"],
  [0.25, "$0.25"], [0.994, "$0.99"], [0.995, "$1.00"], [0.999, "$1.00"],
  [1, "$1"], [125, "$125"], [1_000_000_000_000, "$1,000,000,000,000"],
  [null, "Not available"], [undefined, "Not available"], [NaN, "Not available"],
  [Infinity, "Not available"], [-Infinity, "Not available"],
])("formats transaction detail money %s as %s", (amount, expected) => {
  expect(formatTransactionUsd(amount)).toBe(expected);
});

it.each([0, 0.0000001])("does not round a short execution into 100%% with a recorded unrouted balance of %s", (unroutedAmountBasedUsd) => {
  const detail = byOutcome("partial");
  const decision = detail.decision!;
  render(<DetailOverview detail={{
    ...detail,
    amountUsd: 1,
    decision: {
      ...decision,
      totals: { ...decision.totals, requestedUsd: 1, executedUsd: 0.9999999, unroutedAmountBasedUsd, completionRatio: 0.9999999 },
    },
  }} />);
  expect(screen.getByText(/of the amount was executed/)).toHaveTextContent("<100% of the amount was executed");
  expect(screen.getByRole("meter")).toHaveAttribute("aria-valuetext", "<100%");
  expect(journey()).toHaveTextContent("Executed in part in simulation");
  expect(journey()).toHaveTextContent(unroutedAmountBasedUsd > 0 ? "<$0.01 unrouted" : "$0 unrouted");
});
