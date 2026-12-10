import { Icon, type IconName } from "../../components/ui/Icon";
import { MeterBar } from "../../components/ui/MeterBar";
import { Skeleton } from "../../components/ui/LoadingState";
import { cx } from "../../lib/cx";
import { formatCount, formatPercent } from "../../lib/format";
import type { DashboardSummaryView } from "./summaryTypes";

type Totals = DashboardSummaryView["totals"];

type Tile = {
  key: keyof Totals;
  label: string;
  description: string;
  icon: IconName;
  /** The identity of the card: its icon well. Colour is never the only signal: the label says what it is. */
  tone: { well: string };
  /** What the small meter compares this count with, when it is a share of another total. */
  share: null | { of: keyof Totals; label: string };
};

// The definitions are the contract's (§3.8); Rejected is a valid routing result, so it is not drawn as an error.
const TILES: Tile[] = [
  {
    key: "transactions",
    label: "Transactions",
    description: "All stored transactions.",
    icon: "route",
    tone: { well: "border-signal/40 bg-signal/10 text-signal" },
    share: null,
  },
  {
    key: "routed",
    label: "Routed",
    description: "A routing decision was returned, including rejections.",
    icon: "check",
    tone: { well: "border-signal/40 bg-signal/10 text-signal" },
    share: { of: "transactions", label: "Share of total" },
  },
  {
    key: "failed",
    label: "Failed",
    description: "The routing call failed after validation.",
    icon: "alert",
    tone: { well: "border-status-danger/40 bg-status-danger/10 text-status-danger" },
    share: { of: "transactions", label: "Share of total" },
  },
  {
    key: "rejectedByFeasibility",
    label: "Rejected by feasibility",
    description: "Routed, but not allowed by the rules.",
    icon: "info",
    tone: { well: "border-iris/40 bg-iris/10 text-iris" },
    share: { of: "routed", label: "Share of routed" },
  },
];

/**
 * The four totals as the dashboard's opening row (desktop). Each card keeps the existing order of its text: the
 * figure, then its name, then its definition. The small bar is the count as a share of the total it is part of,
 * which is plain arithmetic on the summary's own totals; there is no comparison with any earlier period.
 * `totals` is null while the summary loads.
 */
export function KpiOverview({ totals, embedded = false }: { totals: Totals | null; embedded?: boolean }) {
  return (
    // One band of four tiles divided by hairlines (the grid's 1px gaps show the line colour), not four separate cards.
    // `embedded` leaves the outer frame to the caller, who groups the band with the outcome mix.
    <div
      className={cx(
        "grid grid-cols-1 gap-px bg-line-subtle sm:grid-cols-2 xl:grid-cols-4",
        !embedded && "overflow-hidden rounded-card border border-line-subtle",
      )}
    >
      {TILES.map((tile) => {
        const value = totals?.[tile.key];
        const max = tile.share ? totals?.[tile.share.of] : undefined;
        const validShare = typeof value === "number" && Number.isSafeInteger(value) && value >= 0
          && typeof max === "number" && Number.isSafeInteger(max) && max > 0 && value <= max;
        return (
        <div key={tile.key} className="bg-surface-card p-5">
          {totals ? (
            <div className="flex h-full flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                {/* The figure, then its name, as before. The figure is a step down from a page title (28px, the serif floor). */}
                <div className="space-y-1">
                  <p className="font-serif-display text-title text-ink-primary">{formatCount(totals[tile.key])}</p>
                  <p className="text-ui font-medium text-ink-body">{tile.label}</p>
                </div>
                <span
                  aria-hidden="true"
                  className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-pill border", tile.tone.well)}
                >
                  <Icon name={tile.icon} size={16} />
                </span>
              </div>
              <p className="text-meta text-ink-muted">{tile.description}</p>
              {tile.share && validShare ? (
                <MeterBar
                  label={tile.share.label}
                  value={value}
                  max={max}
                  valueText={formatPercent(value / max)}
                  tone={tile.key === "rejectedByFeasibility" ? "iris" : "signal"}
                  className="mt-auto"
                />
              ) : null}
            </div>
          ) : (
            <div className="space-y-4" aria-hidden="true">
              <div className="space-y-2">
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-4 w-28" />
              </div>
              <Skeleton className="h-3 w-40" />
              {tile.share ? <Skeleton className="h-4 w-full" /> : null}
            </div>
          )}
        </div>
        );
      })}
    </div>
  );
}
