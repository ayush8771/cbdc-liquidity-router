import type { ReactNode } from "react";
import { StatusIndicator } from "../../components/ui/StatusIndicator";

type DashboardHeaderProps = {
  /** Mandatory labels that apply to the whole screen (for example "Placeholder weights"). */
  labels: ReactNode;
  live: boolean;
};

/**
 * The desktop dashboard's opening row: the page title and what it shows on the left, the screen's mandatory
 * labels and the one data-status indicator on the right. The one h1 of the page.
 */
export function DashboardHeader({ labels, live }: DashboardHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line-subtle pb-5">
      <div className="min-w-0 space-y-1.5">
        <h1 id="dashboard-title" tabIndex={-1} className="font-serif-display text-title text-ink-primary">
          Dashboard
        </h1>
        <p className="text-ui text-ink-muted">Aggregates over stored routing decisions, by policy and corridor.</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {labels}
        <div className="space-y-1">
          <StatusIndicator tone="neutral" label={live ? "Live data" : "Not connected"} />
          {live ? <p className="text-meta text-ink-muted">Application API</p> : null}
        </div>
      </div>
    </header>
  );
}
