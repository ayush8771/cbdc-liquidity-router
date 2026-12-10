import { Link } from "react-router-dom";
import { Icon } from "../../components/ui/Icon";
import { Table, type TableColumn } from "../../components/ui/Table";
import { formatCorridor, formatDate, formatDateTime, shortId } from "../../lib/format";
import { historyDisplayOutcome, type TransactionSummaryView } from "./historyTypes";
import { OutcomeBadge } from "./OutcomeBadge";
import { PolicyCell } from "./PolicyCell";
import { formatTransactionUsd, isTransactionAmount, transactionCompletionText } from "./transactionAmounts";
import { STATE_MODE_NAMES } from "./types";

/** "—" for a value that isn't available, with a text alternative for screen readers. */
function Unavailable({ label = "Not available" }: { label?: string }) {
  return (
    <span className="text-ink-muted">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

const columns: TableColumn<TransactionSummaryView>[] = [
  {
    key: "id",
    header: "Transaction",
    cell: (r) => (
      <span className="font-mono text-meta text-ink-secondary" title={r.id}>
        {shortId(r.id)}
      </span>
    ),
  },
  {
    key: "corridor",
    header: "Corridor",
    // A failed transaction has no confirmed corridor, and it is never worked out from anything else.
    cell: (r) => (r.corridor ? <span className="whitespace-nowrap">{formatCorridor(r.corridor)}</span> : <Unavailable label="Not confirmed" />),
  },
  // Money is champagne.
  { key: "amount", header: "Amount", numeric: true, cell: (r) => isTransactionAmount(r.amountUsd) ? <span className="text-accent">{formatTransactionUsd(r.amountUsd)}</span> : <Unavailable /> },
  {
    key: "status",
    header: "Status",
    cell: (r) => {
      const outcome = historyDisplayOutcome(r);
      return outcome === null ? <Unavailable label="Outcome unavailable" /> : <OutcomeBadge outcome={outcome} />;
    },
  },
  { key: "policy", header: "Policy", cell: (r) => <PolicyCell policy={r.policy} tier={r.policyStatus} /> },
  {
    key: "state",
    header: "State",
    cell: (r) => (
      <span className="block">
        <span className="block">{STATE_MODE_NAMES[r.stateMode] ?? r.stateMode}</span>
        <span className="block text-meta text-ink-muted">{formatDate(r.simulationDate)}</span>
      </span>
    ),
  },
  {
    key: "executed",
    header: "Executed",
    numeric: true,
    // A rejection executes zero. An invalid or missing amount is unavailable.
    cell: (r) =>
      !isTransactionAmount(r.executedUsd) ? (
        <Unavailable />
      ) : (
        <span className="block">
          <span className="block text-accent">{formatTransactionUsd(r.executedUsd)}</span>{" "}
          <span className="block text-meta text-ink-muted">
            {transactionCompletionText(r.amountUsd, r.executedUsd, r.completionRatio) ?? <Unavailable />}
          </span>
        </span>
      ),
  },
  {
    key: "created",
    header: "Created",
    cell: (r) => <span className="text-ink-secondary">{formatDateTime(r.createdAt)}</span>,
  },
  {
    key: "view",
    header: <span className="sr-only">Details</span>,
    numeric: true,
    cell: (r) => (
      <Link
        to={`/transactions/${r.id}`}
        aria-label={`View transaction ${shortId(r.id)}`}
        className="inline-flex items-center gap-1 rounded-pill text-ui font-medium text-ink-muted transition-colors duration-hover hover:text-signal"
      >
        View
        <Icon name="arrowRight" size={14} />
      </Link>
    ),
  },
];

/**
 * The desktop History table: the narrow list's columns, plus the state mode and
 * simulation date, and the executed amount with its share of the amount.
 * Failed, rejected, partial and completed transactions keep distinct badges.
 * There is no reward or created-by column.
 */
export function HistoryTableDesktop({ rows }: { rows: TransactionSummaryView[] }) {
  return <Table caption="Transactions" columns={columns} rows={rows} getRowKey={(r) => r.id} />;
}
