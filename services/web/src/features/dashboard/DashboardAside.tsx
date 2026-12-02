import type { ReactNode } from "react";
import { MandatoryLabel } from "../../components/labels/MandatoryLabel";
import { formatCount } from "../../lib/format";
import { describeWindow } from "./dashboardQuery";
import type { DashboardSummaryView } from "./summaryTypes";

/*
 * The reference column: what this window holds, what the five words on the
 * page mean, and where the values came from. It is reference, not analysis —
 * nothing here is computed except the sum of the contract's own per-policy
 * `allowedRouted` (see WindowComposition).
 *
 * From 1280px it stands beside the page. Below that it becomes a band under
 * it, because at 1024px a 260px column leaves the tables too narrow.
 */

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 border-t border-line-subtle pt-5 first:border-t-0 first:pt-0 xl:first:border-t xl:first:pt-5">
      <h2 className="eyebrow">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line-subtle py-2 last:border-b-0">
      <dt className="text-ui text-ink-muted">{label}</dt>
      <dd className={`font-mono text-ui tabular-nums ${tone ?? "text-ink-primary"}`}>{value}</dd>
    </div>
  );
}

const DEFINITIONS: { term: string; text: string }[] = [
  { term: "Routed", text: "A decision was returned, feasibility rejections included." },
  { term: "Rejected by feasibility", text: "Routed, but not allowed by the rules. A subset of routed." },
  {
    term: "Allowed routed",
    text: "Routed decisions the rules allowed. The denominator of every completion rate and mean.",
  },
  { term: "Failed", text: "The routing call failed after validation. No corridor is assigned." },
  {
    term: "Completed",
    text: "An allowed routed decision that routed the full amount. Reported as a rate, per policy and per corridor.",
  },
];

type Props = {
  summary: DashboardSummaryView;
  allowedRouted: number;
  /** True when every figure above is a real zero the API returned for this window. */
  empty: boolean;
};

export function DashboardAside({ summary, allowedRouted, empty }: Props) {
  const { totals } = summary;

  return (
    <aside
      aria-label="Reference"
      className="grid grid-cols-1 gap-8 border-t border-line-subtle pt-8 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-1 xl:gap-7 xl:border-t-0 xl:pt-0"
    >
      <Block title="This window">
        <dl>
          <Row label="Window" value={describeWindow(summary.window)} />
          <Row label="Transactions" value={formatCount(totals.transactions)} />
          <Row label="Routed" value={formatCount(totals.routed)} />
          <Row label="— allowed routed" value={formatCount(allowedRouted)} />
          <Row
            label="— rejected by feasibility"
            value={formatCount(totals.rejectedByFeasibility)}
            tone={totals.rejectedByFeasibility > 0 ? "text-status-warning" : undefined}
          />
          <Row label="Failed" value={formatCount(totals.failed)} tone={totals.failed > 0 ? "text-status-danger" : undefined} />
          <Row label="Corridors" value={formatCount(summary.byCorridor.length)} />
          <Row label="Policies" value={formatCount(summary.byPolicy.length)} />
        </dl>
        {empty ? (
          <p className="text-meta text-ink-muted">
            Every figure above is a real zero returned for this window. A dash elsewhere on the page means a value
            isn&apos;t available, which is not the same thing.
          </p>
        ) : null}
      </Block>

      <Block title="Definitions">
        <dl className="space-y-3">
          {DEFINITIONS.map((d) => (
            <div key={d.term}>
              <dt className="text-ui text-ink-primary">{d.term}</dt>
              <dd className="mt-0.5 text-meta text-ink-muted">{d.text}</dd>
            </div>
          ))}
        </dl>
      </Block>

      <Block title="Provenance">
        <div className="flex flex-wrap gap-2">
          <MandatoryLabel kind="simulated" />
          <MandatoryLabel kind="placeholderWeights" />
        </div>
        <p className="text-meta leading-relaxed text-ink-muted">
          Liquidity, congestion and risk values are <strong className="font-medium text-ink-secondary">Simulated</strong>
          . Reward, latency and risk terms use{" "}
          <strong className="font-medium text-ink-secondary">Placeholder weights</strong>, so no figure on this page
          ranks one policy against another.
        </p>
        <p className="text-meta leading-relaxed text-ink-muted">
          <strong className="font-medium text-ink-secondary">PPO (projected)</strong> is an{" "}
          <strong className="font-medium text-ink-secondary">Experimental</strong> policy and is labelled wherever it
          appears.
        </p>
      </Block>

      <Block title="Note from the summary">
        {/* The API's own note, whatever it says, never a sentence written here. */}
        <p className="text-meta leading-relaxed text-ink-muted">{summary.note}</p>
      </Block>
    </aside>
  );
}
