import type { ReactNode } from "react";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/LoadingState";
import { Stat } from "../../components/ui/Stat";
import { cx } from "../../lib/cx";
import { formatCount } from "../../lib/format";
import type { DashboardView } from "./types";

/*
 * The contract's four dashboard totals (§3.8) as one summary band rather than
 * four equal tiles.
 *
 * `transactions` is the whole that the other three describe, so it leads at
 * 44px and the three outcome counts follow at 28px behind a rule. Nothing is
 * divided, summed or ranked here: each tile shows the count the API returned
 * (arch §5.3 — components don't recompute metrics), and the three are not
 * claimed to add up to the lead.
 */

type Total = keyof DashboardView["totals"];

const LEAD: { key: Total; label: string; description: string } = {
  key: "transactions",
  label: "Transactions",
  description: "All stored transactions in this window.",
};

const OUTCOMES: { key: Total; label: string; description: string }[] = [
  { key: "routed", label: "Routed", description: "A decision was returned, rejections included." },
  { key: "failed", label: "Failed", description: "The routing call failed after validation." },
  { key: "rejectedByFeasibility", label: "Rejected by feasibility", description: "Routed, but not allowed by the rules." },
];

function Description({ children }: { children: ReactNode }) {
  return <p className="text-meta text-ink-muted">{children}</p>;
}

export function KpiGrid({ totals }: { totals: DashboardView["totals"] | null }) {
  return (
    <Card>
      {/* One flat grid, so the tiles never nest into a half column. Below
          1280px the lead spans the row above a rule and the three outcomes
          share the row under it, which is what makes the 44px figure read as
          the whole rather than as the largest of four. From 1280px all four
          fit one row and the rule moves to the left of the outcomes. */}
      <div className="grid grid-cols-1 gap-x-8 gap-y-7 sm:grid-cols-3 xl:grid-cols-[minmax(10rem,1fr)_repeat(3,minmax(0,1fr))]">
        <div className="border-b border-line-subtle pb-7 sm:col-span-3 xl:col-span-1 xl:border-b-0 xl:pb-0">
          {totals ? (
            <Stat
              value={formatCount(totals[LEAD.key])}
              label={LEAD.label}
              meta={<Description>{LEAD.description}</Description>}
            />
          ) : (
            <TileSkeleton lead />
          )}
        </div>

        {OUTCOMES.map((tile, i) => {
          // The rule belongs to the first outcome, so it reads as "the whole,
          // then how it ended" without an extra wrapper element.
          // Below 1280px the lead's own bottom rule already separates the two
          // rows, so the left rule is added only once the four share a row.
          const divider = i === 0 ? "xl:border-l xl:border-line-subtle xl:pl-8" : undefined;
          return totals ? (
            <div key={tile.key} className={divider}>
              <Stat
                size="sm"
                value={formatCount(totals[tile.key])}
                label={tile.label}
                meta={<Description>{tile.description}</Description>}
              />
            </div>
          ) : (
            <TileSkeleton key={tile.key} className={divider} />
          );
        })}
      </div>
    </Card>
  );
}

function TileSkeleton({ lead = false, className }: { lead?: boolean; className?: string }) {
  return (
    <div className={cx("space-y-3", className)} aria-hidden="true">
      <Skeleton className={lead ? "h-11 w-20" : "h-7 w-14"} />
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-3 w-36" />
    </div>
  );
}
