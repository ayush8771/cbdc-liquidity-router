import { MandatoryLabel } from "../../../components/labels/MandatoryLabel";
import { Card, CardHeader } from "../../../components/ui/Card";
import { EmptyState } from "../../../components/ui/EmptyState";
import { Table, type TableColumn } from "../../../components/ui/Table";
import { formatFeeFraction, formatPercent } from "../../../lib/format";
import type { AllocationView, DecisionView } from "../detailTypes";
import { SHARE_TOLERANCE, formatTransactionUsd, isTransactionAmount } from "../transactionAmounts";

type AllocationRow = AllocationView & { displayShare: number | null };

const columns: TableColumn<AllocationRow>[] = [
  {
    key: "venue",
    header: "Venue",
    cell: (a) => (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="font-mono text-meta text-ink-secondary">{a.bridgeUid}</span>
        {a.dataSourceTag === "synthetic_bridge_expansion" ? <MandatoryLabel kind="syntheticVenue" /> : null}
      </span>
    ),
  },
  { key: "fee", header: "Fee", numeric: true, cell: (a) => formatFeeFraction(a.feePct) },
  { key: "liquidity", header: "Liquidity", numeric: true, cell: (a) => formatTransactionUsd(a.liquidityUsd) },
  {
    key: "share",
    header: "Share requested",
    numeric: true,
    // The percentage is the value; the thin bar beside it is only a picture of it, on one 0 to 100% scale.
    cell: (a) => a.displayShare === null ? "Not available" : (
      <span className="block">
        <span className="block">{formatPercent(a.displayShare)}</span>
        <span aria-hidden="true" className="mt-1 ml-auto block h-1 w-16 overflow-hidden rounded-pill bg-surface-floating">
          <span className="block h-full rounded-pill bg-iris" style={{ width: `${a.displayShare * 100}%` }} />
        </span>
      </span>
    ),
  },
  { key: "requested", header: "Requested", numeric: true, cell: (a) => formatTransactionUsd(a.amountRequestedUsd) },
  // The executed amount is the headline money figure of a row, so it is the champagne one.
  { key: "executed", header: "Executed", numeric: true, cell: (a) => <span className={isTransactionAmount(a.amountExecutedUsd) ? "text-accent" : undefined}>{formatTransactionUsd(a.amountExecutedUsd)}</span> },
  { key: "clipped", header: "Clipped", numeric: true, cell: (a) => formatTransactionUsd(a.amountClippedUsd) },
];

/** How the amount was split across venues. Empty for a rejection, absent for a failure. */
export function AllocationTable({ decision, amountUsd }: { decision: DecisionView | null; amountUsd: number }) {
  const rows: AllocationRow[] = (decision?.allocations ?? []).map((a) => {
    const { amountRequestedUsd, shareRequested } = a;
    // The recorded share uses the original transaction amount as its denominator.
    const valid = isTransactionAmount(amountUsd) && amountUsd > 0 && isTransactionAmount(amountRequestedUsd) &&
      isTransactionAmount(shareRequested) && shareRequested <= 1 &&
      Math.abs(amountRequestedUsd / amountUsd - shareRequested) <= SHARE_TOLERANCE;
    return { ...a, displayShare: valid ? (shareRequested === 0 ? 0 : shareRequested) : null };
  });
  return (
    <Card aria-label="Allocations">
      <CardHeader title="Allocations" description="How the amount was split across bridge venues." />
      {!decision ? (
        <EmptyState icon="info" title="No allocations">
          There is no decision for this transaction, so nothing was allocated.
        </EmptyState>
      ) : decision.allocations.length === 0 ? (
        <EmptyState icon="info" title="No allocations">
          {decision.feasibility.allowed
            ? "The decision contains no allocations."
            : "The transaction wasn't allowed, so nothing was allocated."}
        </EmptyState>
      ) : (
        <Table caption="Allocations by venue" columns={columns} rows={rows} getRowKey={(a) => a.bridgeUid} />
      )}
    </Card>
  );
}
