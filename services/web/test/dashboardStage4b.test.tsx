import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KpiOverview } from "../src/features/dashboard/KpiOverview";
import { OutcomeMix } from "../src/features/dashboard/OutcomeMix";
import { OutcomeBars, StackedBar, type OutcomeRow } from "../src/features/dashboard/OutcomeBars";
import { compositionOf, completedCount, corridorBreakdown, dashboardOutcomes, policyBreakdown } from "../src/features/dashboard/outcomes";
import type { DashboardSummaryView } from "../src/features/dashboard/summaryTypes";
import { queryPreviewDashboard } from "../src/preview/previewDashboard";
import { renderRoute } from "./renderRoute";

const original = window.matchMedia;
afterEach(() => {
  window.matchMedia = original;
});
function desktop() {
  window.matchMedia = vi.fn(
    (query: string) =>
      ({
        matches: query === "(min-width: 1024px)",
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

const preview = () => queryPreviewDashboard({ window: { from: null, to: null } });
const summary = (over: Partial<DashboardSummaryView["totals"]> = {}): DashboardSummaryView => ({
  window: { from: null, to: null },
  totals: { transactions: 10, routed: 9, failed: 1, rejectedByFeasibility: 2, ...over },
  byPolicy: [{ policy: "waterfall", count: 10, allowedRouted: 7, completionRate: 4 / 7, meanRewardAmountBased: null, meanFeeCostPct: null, meanLatencyTerm: null, meanRiskTerm: null }],
  byCorridor: [{ corridor: "USA->IND", routed: 9, allowedRouted: 7, completionRate: 4 / 7 }],
  note: "n",
});

describe("outcomes: only what the summary's own fields establish", () => {
  it("works out completed from the rate and the allowed count, and only when it is a whole number", () => {
    expect(completedCount(14, 13 / 14)).toBe(13);
    expect(completedCount(7, 0.571)).toBeNull(); // this rate does not establish a whole count
    expect(completedCount(0, null)).toBe(0); // nothing allowed: nothing completed
    expect(completedCount(5, null)).toBeNull(); // no rate for allowed decisions: not established
    expect(completedCount(1, 1 - Number.EPSILON)).toBeNull();
    expect(completedCount(7, 0.5)).toBeNull(); // 3.5 of 7 is not a whole count
    expect(completedCount(3, 1.4)).toBeNull(); // more than all of them
  });

  it("splits a corridor into completed, partial and not allowed, which add up to its routed count", () => {
    const b = corridorBreakdown({ corridor: "GBR->PHL", routed: 16, allowedRouted: 14, completionRate: 13 / 14 });
    expect(b).toMatchObject({ total: 16, allowed: 14, completed: 13, partial: 1, rest: 2 });
    expect(b.completed! + b.partial! + b.rest!).toBe(16);
  });

  it("splits a policy into completed, partial and a combined rest (not allowed or call failed)", () => {
    const b = policyBreakdown({ policy: "waterfall", count: 26, allowedRouted: 23, completionRate: 20 / 23, meanRewardAmountBased: null, meanFeeCostPct: null, meanLatencyTerm: null, meanRiskTerm: null });
    expect(b).toMatchObject({ total: 26, allowed: 23, completed: 20, partial: 3, rest: 3 });
  });

  it("says nothing it cannot support: no split when the rate is missing, and no negative rest", () => {
    const b = corridorBreakdown({ corridor: "ARE->MEX", routed: 5, allowedRouted: 3, completionRate: null });
    expect(b.completed).toBeNull();
    expect(b.partial).toBeNull();
    expect(b.rest).toBe(2);
    expect(corridorBreakdown({ corridor: "X", routed: 2, allowedRouted: 3, completionRate: 1 }).rest).toBeNull();
  });

  it("composes all transactions as allowed + not allowed + call failed, and splits allowed only when the policies add up", () => {
    const c = compositionOf(preview())!;
    expect(c.allowed + c.notAllowed + c.failed).toBe(c.transactions);
    expect(c.completed! + c.partial!).toBe(c.allowed);
    const noSplit = compositionOf({ ...summary(), byPolicy: [] })!; // the policy rows do not account for the allowed decisions
    expect(noSplit).toMatchObject({ transactions: 10, failed: 1, notAllowed: 2, allowed: 7, completed: null, partial: null });
  });

  it("draws nothing when the totals do not add up or there are no transactions", () => {
    expect(compositionOf(summary({ routed: 8 }))).toBeNull(); // 8 + 1 is not 10
    expect(compositionOf(summary({ transactions: 0, routed: 0, failed: 0, rejectedByFeasibility: 0 }))).toBeNull();
    expect(compositionOf(summary({ rejectedByFeasibility: 20 }))).toBeNull(); // more rejected than routed
  });
});

describe("KpiOverview", () => {
  it("keeps each figure followed by its name, and the shares are plain arithmetic on the totals", () => {
    render(<KpiOverview totals={{ transactions: 57, routed: 54, failed: 3, rejectedByFeasibility: 4 }} />);
    const expected: [string, string][] = [["Transactions", "57"], ["Routed", "54"], ["Failed", "3"], ["Rejected by feasibility", "4"]];
    for (const [label, value] of expected) {
      expect(screen.getByText(label, { selector: "p" }).previousElementSibling).toHaveTextContent(value);
    }
    const meters = screen.getAllByRole("meter");
    expect(meters).toHaveLength(3); // Transactions is the total the others are shares of
    expect(meters[0]).toHaveAttribute("aria-valuetext", "94.7%"); // 54 of 57
    expect(meters[2]).toHaveAttribute("aria-valuetext", "7.4%"); // 4 of 54
    expect(meters[2]).toHaveAccessibleName("Share of routed");
  });

  it("draws no meter when the total it would be a share of is zero, and a skeleton while loading", () => {
    const { rerender } = render(<KpiOverview totals={{ transactions: 0, routed: 0, failed: 0, rejectedByFeasibility: 0 }} />);
    expect(screen.queryAllByRole("meter")).toHaveLength(0);
    rerender(<KpiOverview totals={null} />);
    expect(screen.queryByText("Transactions")).not.toBeInTheDocument();
  });
});

describe("OutcomeBars and OutcomeMix", () => {
  const rows: OutcomeRow[] = [
    { key: "a", name: "USA → IND", breakdown: { total: 15, allowed: 15, completed: 15, partial: 0, rest: 0 }, completionRate: 1, restName: "not allowed", restKind: "notAllowed" },
    { key: "b", name: "GBR → PHL", breakdown: { total: 8, allowed: 6, completed: null, partial: null, rest: 2 }, completionRate: null, restName: "not allowed", restKind: "notAllowed" },
  ];

  it("names every row with its count and completion in words, and gives a table view", () => {
    render(<OutcomeBars caption="Routed transactions" categoryHeader="Corridor" rows={rows} />);
    const items = within(screen.getByRole("list", { name: "Routed transactions" })).getAllByRole("listitem");
    expect(items[0]).toHaveAccessibleName(/USA → IND: 15 transactions, 100\.0% completed\. 15 completed · 0 partial · 0 not allowed\./);
    // Where the split is not established, only what is known is said.
    expect(items[1]).toHaveAccessibleName(/GBR → PHL: 8 transactions, Completion rate unavailable\. 6 allowed · 2 not allowed\./);
    const table = screen.getByRole("table", { name: "Routed transactions" });
    expect(within(table).getByRole("columnheader", { name: "Not allowed" })).toBeInTheDocument();
    expect(within(table).getAllByText("—").length).toBeGreaterThanOrEqual(2); // the unestablished completed and partial
  });

  it("draws bars on one shared scale: the row with the larger count is the longer bar", () => {
    const { container } = render(<OutcomeBars caption="Routed transactions" categoryHeader="Corridor" rows={rows} />);
    const widths = [...container.querySelectorAll("li > span.block.h-3 > span")].map((e) => (e as HTMLElement).style.width);
    expect(widths[0]).toBe("100%"); // 15 of 15
    expect(widths).toHaveLength(2);
    expect(parseFloat(widths[1]!)).toBeCloseTo((8 / 15) * 100, 5);
  });

  it("shows how the window ended as a labelled image with a text legend, and notes where the split comes from", () => {
    render(<OutcomeMix composition={compositionOf(preview())!} />);
    expect(screen.getByRole("img", { name: /^57 transactions: Completed 44, Partial 6, Not allowed 4, Call failed 3\.$/ })).toBeInTheDocument();
    expect(screen.getByText(/worked out from each policy/)).toBeInTheDocument();
  });

  it("names the undivided allowed segment honestly when the split is not established", () => {
    render(<OutcomeMix composition={compositionOf({ ...summary(), byPolicy: [] })!} />);
    expect(screen.getByRole("img", { name: /Allowed \(completed or partial\) 7, Not allowed 2, Call failed 1/ })).toBeInTheDocument();
    expect(screen.queryByText(/worked out from each policy/)).not.toBeInTheDocument();
  });
});

describe("Desktop dashboard (preview)", () => {
  it("presents the outcome mix and the stacked charts from the summary's own numbers", () => {
    desktop();
    renderRoute("/", { data: "preview" });
    const mix = screen.getByRole("region", { name: "Outcome mix" });
    expect(within(mix).getByRole("img")).toHaveAccessibleName(/57 transactions/);
    const corridors = within(screen.getByRole("list", { name: "Routed transactions" })).getAllByRole("listitem");
    expect(corridors).toHaveLength(preview().byCorridor.length);
    for (const li of corridors) expect(li.getAttribute("aria-label")).toMatch(/\d+ completed · \d+ partial · \d+ not allowed/);
    const policies = within(screen.getByRole("list", { name: "Requests by policy" })).getAllByRole("listitem");
    expect(policies[2]).toHaveTextContent("Experimental"); // the experimental policy keeps its mandatory label
  });

  it("keeps the mandatory labels and the one h1, and says nothing about time series or rates of change", () => {
    desktop();
    renderRoute("/", { data: "preview" });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByText("Placeholder weights").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Preview data — illustrative, not from the API")).toBeInTheDocument();
    expect(screen.queryByText(/per day|daily|over time|trend|growth/i)).not.toBeInTheDocument();
  });

  it("draws neither the mix nor the charts while loading, empty or in error", () => {
    desktop();
    for (const state of ["loading", "empty", "error"]) {
      const { unmount } = renderRoute(`/?state=${state}`, { data: "preview" });
      expect(screen.queryByRole("region", { name: "Outcome mix" })).not.toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Routed transactions" })).not.toBeInTheDocument();
      unmount();
    }
  });
});

describe("Dashboard correction regressions", () => {
  it("withholds the headline when the policy counts seven completed and the corridor counts zero", () => {
    const data = summary();
    data.byPolicy[0]!.completionRate = 1;
    data.byCorridor[0]!.completionRate = 0;
    const composition = compositionOf(data);
    expect(composition).toMatchObject({ transactions: 10, allowed: 7, completed: null, partial: null });
    render(<OutcomeMix composition={composition!} />);
    expect(screen.queryByText("of all transactions completed")).not.toBeInTheDocument();
  });

  it.each([
    ["contradictory rates", 9, 0],
    ["incomplete corridor coverage", 8, 1],
  ])("withholds unsupported completion figures across the connected dashboard for %s", async (_scenario, corridorTotal, corridorRate) => {
    desktop();
    const data = summary();
    data.byPolicy[0] = { ...data.byPolicy[0]!, completionRate: 1, meanFeeCostPct: 1.56, meanRewardAmountBased: 0 };
    data.byCorridor[0] = { ...data.byCorridor[0]!, routed: corridorTotal, completionRate: corridorRate };
    const fetchImpl: typeof fetch = async (input) => new URL(String(input)).pathname.endsWith("/dashboard/summary")
      ? Response.json(data)
      : Response.json({ items: [], page: 1, pageSize: 20, total: 0 });
    renderRoute("/", { data: "live", fetchImpl });

    for (const [name, caption, total] of [
      ["Activity by policy", "Requests by policy", "10"],
      ["Activity by corridor", "Routed transactions", String(corridorTotal)],
    ]) {
      const chart = within(await screen.findByRole("region", { name }));
      const row = chart.getByRole("listitem");
      expect(row).toHaveAccessibleName(new RegExp(`${total} transactions, Completion rate unavailable. 7 allowed`));
      expect(row).not.toHaveTextContent(/\d+ (completed|partial)|[\d.]+%/);
      expect(row).not.toHaveAccessibleName(/\d+ (completed|partial)|[\d.]+%/);
      const fills = row.querySelectorAll(".h-3 > span > span");
      expect(fills).toHaveLength(1);
      expect(fills[0]).toHaveClass("bg-signal/45");
      await userEvent.click(chart.getByText("View as table"));
      const table = within(chart.getByRole("table", { name: caption }));
      const cells = table.getAllByRole("cell").map((cell) => cell.textContent);
      expect(cells.slice(1)).toEqual([total, "7", "—", "—", "—", "—"]);
    }

    const corridorMetrics = screen.getByRole("table", { name: "Metrics by corridor" });
    const policyMetrics = screen.getByRole("table", { name: "Metrics by policy" });
    expect(within(corridorMetrics).getAllByRole("cell").slice(1, 3).map((cell) => cell.textContent)).toEqual([String(corridorTotal), "7"]);
    expect(within(policyMetrics).getAllByRole("cell").slice(1, 3).map((cell) => cell.textContent)).toEqual(["10", "7"]);
    expect(within(corridorMetrics).getAllByRole("cell")[3]).toHaveAccessibleName("Not available");
    expect(within(policyMetrics).getAllByRole("cell")[3]).toHaveAccessibleName("Not available");
    expect(within(policyMetrics).getByRole("cell", { name: "1.56%" })).toBeInTheDocument();
    expect(within(policyMetrics).getByRole("cell", { name: "0" })).toBeInTheDocument();
    expect(screen.queryByText("of all transactions completed")).not.toBeInTheDocument();
  });

  it("keeps raw group totals and denominators while withholding splits for unsupported groups", () => {
    const data = summary();
    const policy = data.byPolicy[0]!;
    const corridor = data.byCorridor[0]!;
    for (const inconsistent of [
      { ...data, byPolicy: [{ ...policy, count: 100 }] },
      { ...data, byPolicy: [] },
      { ...data, byCorridor: [] },
      { ...data, byCorridor: [{ ...corridor, completionRate: null }] },
      { ...data, byCorridor: [{ ...corridor, completionRate: 0 }] },
    ]) {
      const { composition, policyRows, corridorRows } = dashboardOutcomes(inconsistent);
      expect(composition?.completed).toBeNull();
      expect(policyRows.map((row) => row.breakdown.total)).toEqual(inconsistent.byPolicy.map((row) => row.count));
      expect(corridorRows.map((row) => row.breakdown.total)).toEqual(inconsistent.byCorridor.map((row) => row.routed));
      for (const row of [...policyRows, ...corridorRows]) {
        expect(row.breakdown).toMatchObject({ allowed: 7, completed: null, partial: null, rest: null });
        expect(row.completionRate).toBeNull();
      }
    }

    for (const [rate, completed] of [[4 / 7, 4], [0, 0]] as const) {
      const { composition, policyRows, corridorRows } = dashboardOutcomes({
        ...data,
        byPolicy: [{ ...policy, completionRate: rate }],
        byCorridor: [{ ...corridor, completionRate: rate }],
      });
      expect(composition?.completed).toBe(completed);
      for (const row of [...policyRows, ...corridorRows]) {
        expect(row.breakdown).toMatchObject({ completed, partial: 7 - completed });
        expect(row.completionRate).toBe(rate);
      }
    }
  });

  it("withholds the split when policy requests total 100 against ten overall", () => {
    const data = summary();
    data.byPolicy[0]!.count = 100;
    expect(compositionOf(data)).toMatchObject({ completed: null, partial: null });
  });

  it("requires full coverage and a known integral completion count from both groupings", () => {
    const data = summary();
    expect(compositionOf(data)).toMatchObject({ completed: 4, partial: 3 });
    const corridor = data.byCorridor[0]!;
    for (const byCorridor of [[], [{ ...corridor, routed: 8 }], [{ ...corridor, completionRate: null }], [{ ...corridor, completionRate: 0.5 }]]) {
      expect(compositionOf({ ...data, byCorridor })).toMatchObject({ completed: null, partial: null });
    }
    data.byPolicy[0]!.completionRate = 0;
    corridor.completionRate = 0;
    expect(compositionOf(data)).toMatchObject({ completed: 0, partial: 7 });
    expect(compositionOf({
      ...data,
      totals: { transactions: 1, failed: 1, routed: 0, rejectedByFeasibility: 0 },
      byPolicy: [{ ...data.byPolicy[0]!, count: 1, allowedRouted: 0, completionRate: null }],
      byCorridor: [],
    })).toMatchObject({ completed: 0, partial: 0 });
  });

  it("offers focusable disclosure controls for both desktop breakdown tables", async () => {
    desktop();
    renderRoute("/", { data: "preview" });
    for (const [region, caption, totalHeader, rest] of [
      ["Activity by corridor", "Routed transactions", "Routed decisions", "Not allowed"],
      ["Activity by policy", "Requests by policy", "Requests", "Not allowed or call failed"],
    ]) {
      const chart = within(screen.getByRole("region", { name: region }));
      const toggle = chart.getByText("View as table");
      toggle.focus();
      expect(toggle).toHaveFocus();
      await userEvent.click(toggle);
      expect(toggle.parentElement).toHaveAttribute("open");
      const table = within(chart.getByRole("table", { name: caption }));
      for (const column of [totalHeader, "Allowed routed", "Completed", "Partial", rest, "Completion rate"]) {
        expect(table.getByRole("columnheader", { name: column })).toBeInTheDocument();
      }
    }
  });

  it("draws tiny segments on the common scale without minimum widths or gaps", () => {
    const { container } = render(<StackedBar
      total={10} max={1000}
      segments={[{ kind: "completed", value: 1 }, { kind: "partial", value: 9 }, { kind: "failed", value: 0 }]}
    />);
    const track = container.firstElementChild!;
    const bar = track.firstElementChild as HTMLElement;
    const segments = Array.from(bar.children) as HTMLElement[];
    expect(track).toHaveAttribute("aria-hidden", "true");
    expect(bar.style.width).toBe("1%");
    expect(bar.className).not.toMatch(/gap-/);
    expect(segments.map((segment) => segment.style.width)).toEqual(["10%", "90%"]);
    for (const segment of segments) expect(segment.className).not.toMatch(/min-w-/);
  });
});
