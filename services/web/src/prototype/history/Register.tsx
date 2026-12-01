import type { CSSProperties, ReactNode } from "react";
import { Icon } from "../../components/ui/Icon";
import { outcomeOf, type TransactionSummaryView } from "../../features/transactions/historyTypes";
import { STATE_MODE_NAMES, type Outcome } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { formatDate, formatDateTime, formatPercent, formatUsd, shortId } from "../vendor/lib/format";
import { OutcomeBadge, PolicyCell } from "../shared/ui/badge";
import { buttonVariants } from "../shared/ui/button";

/*
 * The register: one row per stored transaction, newest first (the only order the API has). Every field of the real table
 * is here, in the same order of the record, paired so five columns fit at 1024px and still read at 1440px:
 *   Transaction / Created   Corridor / State   Status / Policy   Amount / Executed   View
 * Status is derived exactly as the real table derives it (outcomeOf). A value the record doesn't have is "—" with a
 * screen-reader text; zero executed is a real value and is shown as $0.
 */

const RAIL: Record<Outcome, string> = {
  completed: "bg-status-success",
  partial: "bg-status-warning",
  rejected: "bg-iris",
  failed: "bg-status-danger",
};

/** "—" for a value that isn't available, with a text alternative for screen readers. */
function Unavailable({ label = "Not available" }: { label?: string }) {
  return (
    <span className="text-ink-muted">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** The detail page of the other prototype, so the two can be walked together. */
const detailHref = (id: string) => `/prototype-transaction-details.html?id=${id}`;

function Corridor({ corridor }: { corridor: string | null }) {
  // A failed transaction has no confirmed corridor, and it is never worked out from anything else.
  if (!corridor) return <Unavailable label="Not confirmed" />;
  const [from = "", to = ""] = corridor.split("->");
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-ink-primary">
      <span className="text-silver">{from}</span>
      <Icon name="arrowRight" size={13} className="text-ink-muted" />
      <span className="text-signal">{to}</span>
    </span>
  );
}

const HEAD = ["Transaction · Created", "Corridor · State", "Status · Policy", "Amount · Executed"];

function Head() {
  return (
    <div role="row" className="hs-grid border-b border-line px-5 py-3 text-meta font-medium text-ink-muted">
      {HEAD.map((h, i) => (
        <span key={h} role="columnheader" className={i === 3 ? "text-right" : undefined}>
          {h}
        </span>
      ))}
      <span role="columnheader" className="sr-only">
        Details
      </span>
    </div>
  );
}

function Row({ row, index }: { row: TransactionSummaryView; index: number }) {
  const outcome = outcomeOf(row);
  return (
    <div role="row" className="hs-row hs-grid relative items-start border-b border-line-subtle px-5 py-4" style={{ "--i": index } as CSSProperties}>
      <span aria-hidden="true" className={cx("absolute inset-y-0 left-0 w-[3px]", RAIL[outcome])} />
      <div role="cell" className="min-w-0 space-y-1.5">
        <span className="inline-block rounded-[4px] bg-surface-panel px-2 py-1 font-mono text-[12.5px] text-ink-primary" title={row.id}>
          {shortId(row.id)}
        </span>
        <span className="block text-meta text-ink-muted tabular-nums">{formatDateTime(row.createdAt)}</span>
      </div>
      <div role="cell" className="min-w-0 space-y-1.5 text-ui">
        <Corridor corridor={row.corridor} />
        <span className="block text-meta text-ink-muted">
          {STATE_MODE_NAMES[row.stateMode] ?? row.stateMode} · {formatDate(row.simulationDate)}
        </span>
      </div>
      <div role="cell" className="min-w-0 space-y-1.5 text-ui">
        <OutcomeBadge outcome={outcome} />
        <span className="block">
          <PolicyCell policy={row.policy} tier={row.policyStatus} />
        </span>
      </div>
      <div role="cell" className="min-w-0 space-y-1.5 text-right">
        <span className="block text-body-xs font-semibold tabular-nums text-copper">{formatUsd(row.amountUsd)}</span>
        {/* Zero is a real value (a rejection executes nothing); only a missing value is a dash. */}
        {row.executedUsd === null ? (
          <span className="block text-meta">
            <Unavailable />
          </span>
        ) : (
          <>
            <span className="block text-meta text-ink-muted">
              Executed <span className="tabular-nums text-ink-secondary">{formatUsd(row.executedUsd)}</span>
            </span>
            <span className="block text-meta text-ink-muted">
              {row.completionRatio === null ? <Unavailable /> : <span className="tabular-nums">{formatPercent(row.completionRatio)}</span>}
            </span>
          </>
        )}
      </div>
      <div role="cell" className="text-right">
        <a
          href={detailHref(row.id)}
          aria-label={`View transaction ${shortId(row.id)}`}
          className="inline-flex items-center gap-1 rounded-pill px-2 py-1 text-ui font-medium text-ink-muted"
        >
          View
          <Icon name="arrowRight" size={14} className="hs-go" />
        </a>
      </div>
    </div>
  );
}

/** A page of rows. `animKey` replays the print and the scan line; `dir` pushes the rows a little the way the page turned. */
export function Register({ rows, animKey, dir }: { rows: TransactionSummaryView[]; animKey: string; dir: "next" | "prev" | "none" }) {
  return (
    <div key={animKey} data-dir={dir} className="hs-sheet" role="table" aria-label="Transactions">
      <span aria-hidden="true" className="hs-scan" />
      <div role="rowgroup">
        <Head />
      </div>
      <div role="rowgroup" className="hs-list">
        {rows.map((row, i) => (
          <Row key={row.id} row={row} index={i} />
        ))}
      </div>
    </div>
  );
}

/** Loading: skeleton rows in the register's own grid. Announced once, as a status. */
export function LoadingSheet({ count = 8 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading transactions" className="hs-sheet">
      <span className="sr-only">Loading transactions</span>
      <div aria-hidden="true">
        <Head />
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="hs-grid relative items-start border-b border-line-subtle px-5 py-4" style={{ opacity: 1 - i * 0.07 }}>
            <div className="space-y-2.5">
              <div className="hs-skel h-6 w-24 rounded-[4px]" />
              <div className="hs-skel h-3 w-36 rounded-pill" />
            </div>
            <div className="space-y-2.5">
              <div className="hs-skel h-4 w-24 rounded-pill" />
              <div className="hs-skel h-3 w-32 rounded-pill" />
            </div>
            <div className="space-y-2.5">
              <div className="hs-skel h-5 w-20 rounded-pill" />
              <div className="hs-skel h-3 w-28 rounded-pill" />
            </div>
            <div className="ml-auto w-full space-y-2.5">
              <div className="hs-skel ml-auto h-4 w-20 rounded-pill" />
              <div className="hs-skel ml-auto h-3 w-28 rounded-pill" />
            </div>
            <div className="hs-skel ml-auto h-4 w-10 rounded-pill" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Behind every message sits the outline of the empty register, so the page keeps its shape. */
function Outline({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      <div aria-hidden="true" className="space-y-0 opacity-50">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="mx-5 flex items-center gap-4 border-b border-dashed border-line py-5" style={{ opacity: 1 - i * 0.22 }}>
            <span className="h-6 w-20 rounded-[4px] border border-dashed border-line" />
            <span className="h-3 flex-1 rounded-pill border border-dashed border-line" />
            <span className="h-3 w-24 rounded-pill border border-dashed border-line" />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-transparent via-surface-card/80 to-surface-card/95 px-6 text-center">{children}</div>
    </div>
  );
}

function Message({ icon, title, children, actions }: { icon: "history" | "alert"; title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="max-w-md space-y-3">
      <span className={cx("mx-auto flex h-11 w-11 items-center justify-center rounded-full border", icon === "alert" ? "border-status-danger/50 bg-status-danger/10 text-status-danger" : "border-line-control bg-surface-panel text-ink-secondary")}>
        <Icon name={icon === "alert" ? "alert" : "route"} size={20} />
      </span>
      <p className="text-body-sm font-medium text-ink-primary">{title}</p>
      <div className="text-ui text-ink-muted">{children}</div>
      {actions ? <div className="flex flex-wrap items-center justify-center gap-2 pt-1">{actions}</div> : null}
    </div>
  );
}

const primary = buttonVariants();
const secondary = buttonVariants({ variant: "outline" });

export function EmptySheet({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <Outline>
      {filtered ? (
        <Message
          icon="history"
          title="No transactions match these filters"
          actions={
            <button type="button" onClick={onClear} className={secondary}>
              Clear filters
            </button>
          }
        >
          Try a wider date range or fewer filters.
        </Message>
      ) : (
        <Message
          icon="history"
          title="No transactions yet"
          actions={
            <a href="/prototype-new-transaction.html" className={primary}>
              New transaction
            </a>
          }
        >
          Transactions you route will be listed here.
        </Message>
      )}
    </Outline>
  );
}

export function ErrorSheet({ onRetry }: { onRetry: () => void }) {
  return (
    <Outline>
      <div role="alert">
        <Message
          icon="alert"
          title="Couldn't load transactions"
          actions={
            <button type="button" onClick={onRetry} className={secondary}>
              Try again
            </button>
          }
        >
          <p>This is the preview of an error. With the live API, the server&apos;s message appears here.</p>
          <p className="mt-2 text-meta">
            Reference: <code className="select-all text-ink-secondary">preview</code>
          </p>
        </Message>
      </div>
    </Outline>
  );
}

/** Previous and next, with where you are. */
export function PageBar({ page, pageSize, total, lastPage, onPage }: { page: number; pageSize: number; total: number; lastPage: number; onPage: (page: number) => void }) {
  if (total <= 0) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const nav = buttonVariants({ variant: "outline", size: "sm" });
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle px-5 py-4">
      <p className="text-ui text-ink-muted" aria-live="polite">
        Showing <span className="tabular-nums text-ink-body">{first}</span>–<span className="tabular-nums text-ink-body">{last}</span> of <span className="tabular-nums text-ink-body">{total}</span> transactions
        <span className="ml-3 text-meta">
          Page <span className="tabular-nums text-ink-secondary">{page}</span> of <span className="tabular-nums text-ink-secondary">{lastPage}</span>
        </span>
      </p>
      <div className="flex items-center gap-2">
        <button type="button" className={nav} disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <Icon name="arrowRight" size={14} className="rotate-180" />
          Previous
        </button>
        <button type="button" className={nav} disabled={page >= lastPage} onClick={() => onPage(page + 1)}>
          Next
          <Icon name="arrowRight" size={14} />
        </button>
      </div>
    </nav>
  );
}
