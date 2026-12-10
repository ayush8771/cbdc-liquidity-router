import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/ui/Icon";
import { Table, type TableColumn } from "../../components/ui/Table";
import { formatCorridor, formatDateTime, shortId } from "../../lib/format";
import { OutcomeBadge } from "./OutcomeBadge";
import { PolicyCell } from "./PolicyCell";
import { formatTransactionUsd, isTransactionAmount } from "./transactionAmounts";
import { POLICY_NAMES, type TransactionListRow } from "./types";

const detailPath = (id: string) => `/transactions/${id}`;

function Corridor({ corridor }: { corridor: string | null }) {
  if (corridor) return <>{formatCorridor(corridor)}</>;
  return (
    <span className="text-ink-muted">
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not confirmed</span>
    </span>
  );
}

function displayOutcome({ amountUsd, outcome }: TransactionListRow): TransactionListRow["outcome"] {
  if (outcome === "failed" || outcome === "rejected") return outcome;
  return isTransactionAmount(amountUsd) && amountUsd > 0 ? outcome : null;
}

function RowOutcome({ outcome }: { outcome: TransactionListRow["outcome"] }) {
  return outcome === null ? <span className="text-ink-muted">Outcome unavailable</span> : <OutcomeBadge outcome={outcome} />;
}

const columns: TableColumn<TransactionListRow>[] = [
  {
    key: "id",
    header: "Transaction",
    cell: (r) => (
      <span className="font-mono text-meta text-ink-secondary" title={r.id}>
        {shortId(r.id)}
      </span>
    ),
  },
  { key: "corridor", header: "Corridor", cell: (r) => <span className="lg:whitespace-nowrap"><Corridor corridor={r.corridor} /></span> },
  { key: "amount", header: "Amount", numeric: true, cell: (r) => <span className={isTransactionAmount(r.amountUsd) ? "text-accent" : "text-ink-muted"}>{formatTransactionUsd(r.amountUsd)}</span> },
  { key: "status", header: "Status", cell: (r) => <RowOutcome outcome={displayOutcome(r)} /> },
  { key: "policy", header: "Policy", cell: (r) => <PolicyCell policy={r.policy} tier={r.policyTier} /> },
  {
    key: "created",
    header: "Created",
    cell: (r) => (
      <time dateTime={r.createdAt} className="text-ink-secondary">
        {formatDateTime(r.createdAt)}
      </time>
    ),
  },
  {
    key: "view",
    header: <span className="sr-only">Details</span>,
    numeric: true,
    cell: (r) => (
      <Link
        to={detailPath(r.id)}
        aria-label={`View transaction ${shortId(r.id)}`}
        className="inline-flex items-center gap-1 rounded-pill text-ui font-medium text-ink-muted transition-colors duration-hover hover:text-signal"
      >
        {/* From 1024px to 1279px the word gives way to the arrow, so the column fits; the aria-label names the link. */}
        <span className="lg:max-xl:sr-only">View</span>
        <Icon name="arrowRight" size={14} />
      </Link>
    ),
  },
];

type TransactionListProps = {
  rows: TransactionListRow[];
  caption: string;
  empty?: ReactNode;
};

/**
 * Table from md up; stacked cards on small screens, where seven columns would
 * not fit. Every row leads to the transaction's detail page.
 */
export function TransactionList({ rows, caption, empty }: TransactionListProps) {
  if (rows.length === 0 && empty) return <>{empty}</>;

  return (
    <>
      <div className="hidden md:block">
        <Table caption={caption} columns={columns} rows={rows} getRowKey={(r) => r.id} />
      </div>

      <ul className="space-y-3 md:hidden" aria-label={caption}>
        {rows.map((r) => (
          <li key={r.id}>
            <Link
              to={detailPath(r.id)}
              aria-label={`Transaction ${shortId(r.id)}, ${r.corridor ? formatCorridor(r.corridor) : "corridor not confirmed"}, ${formatTransactionUsd(r.amountUsd)}, ${displayOutcome(r) ?? "outcome unavailable"}, ${POLICY_NAMES[r.policy]}`}
              className="block rounded-card border border-line-subtle bg-surface-card p-4 transition-colors duration-hover hover:border-line-control"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-meta text-ink-secondary">{shortId(r.id)}</span>
                <RowOutcome outcome={displayOutcome(r)} />
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-3">
                <span className="text-ui text-ink-body">
                  <Corridor corridor={r.corridor} />
                </span>
                <span className="text-ui font-medium tabular-nums text-ink-primary">{formatTransactionUsd(r.amountUsd)}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-meta text-ink-muted">
                <PolicyCell policy={r.policy} tier={r.policyTier} />
                <span>{formatDateTime(r.createdAt)}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
