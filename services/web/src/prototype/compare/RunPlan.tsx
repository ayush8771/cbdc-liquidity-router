import { POLICY_NAMES, type PolicyKey } from "../../features/transactions/types";
import { formatCorridor, formatFeeFraction } from "../vendor/lib/format";
import { PREVIEW_REFERENCE } from "../../preview/previewReference";
import { Card } from "../shared/ui/card";
import { Badge } from "../shared/ui/badge";

/*
 * Beside the comparison form: what this run will consist of, and the corridor's venues as the reference fixtures
 * hold them. It computes nothing about the outcome — no cost, no split, no ranking — because the engine decides
 * those and this prototype never runs a comparison.
 *
 * Venues are named by their position in fee order, never by their raw bridge id, and the data-source tag is
 * turned into words. The lowest-fee venue is marked only when the fixture fees actually single one out.
 */

const SOURCE_WORDS: Record<string, string> = {
  real_static_bridge: "Anchored to real corridor data",
  synthetic_bridge_expansion: "Modelled venue",
  synthetic_no_real_anchor: "Modelled, no real anchor",
};

export function RunPlan({ corridor, amountUsd, policies }: { corridor: string; amountUsd: string; policies: PolicyKey[] }) {
  const ref = PREVIEW_REFERENCE.corridors.find((c) => c.corridor === corridor) ?? null;
  const venues = ref ? [...ref.venues].sort((a, b) => a.feePct - b.feePct) : [];
  const fees = venues.map((v) => v.feePct);
  const min = fees.length > 0 ? Math.min(...fees) : null;
  // A tie is not a single lowest-fee venue, so nothing is marked.
  const lowest = min !== null && fees.filter((f) => f === min).length === 1 ? min : null;

  const amount = Number(amountUsd);
  const amountOk = amountUsd.trim() !== "" && Number.isFinite(amount) && amount > 0;

  return (
    <Card aria-label="What this run will do" as="aside" className="p-6">
      <div className="space-y-1">
        <h2 className="text-body-sm font-medium text-ink-primary">This run</h2>
        <p className="text-ui text-ink-muted">One transaction, one state, and every policy you choose run against them.</p>
      </div>

      {/* The three things a comparison is made of, counted from the form as it stands. */}
      <dl className="mt-5 grid grid-cols-3 gap-4 border-y border-line-subtle py-5">
        {[
          { term: "Policies", value: policies.length === 0 ? "None yet" : String(policies.length) },
          { term: "Corridor", value: ref ? formatCorridor(ref.corridor) : "Not chosen" },
          { term: "Venues", value: ref ? String(ref.venues.length) : "—" },
        ].map((d) => (
          <div key={d.term}>
            <dt className="text-meta text-ink-muted">{d.term}</dt>
            <dd className="mt-1 text-ui font-medium tabular-nums text-ink-body">{d.value}</dd>
          </div>
        ))}
      </dl>

      {policies.length > 0 ? (
        <ul className="mt-5 space-y-2">
          {policies.map((p, i) => (
            <li key={p} className="flex items-baseline gap-3 text-ui">
              <span className="w-5 shrink-0 text-right text-meta tabular-nums text-ink-muted">{i + 1}</span>
              <span className="text-ink-body">{POLICY_NAMES[p]}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-ui text-ink-muted">At least two policies are needed before a comparison can run.</p>
      )}

      <div className="mt-6 border-t border-line-subtle pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-ui font-medium text-ink-primary">Venues in this corridor</h3>
          <Badge variant="plain" className="border-iris/50 bg-iris/[0.08] text-iris">Illustrative</Badge>
        </div>
        {ref ? (
          <ul className="mt-4 space-y-3">
            {venues.map((v, i) => {
              const isLowest = lowest !== null && v.feePct === lowest;
              return (
                <li key={v.bridgeUid} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-ui text-ink-body">
                      Venue {i + 1}
                      {isLowest ? <span className="ml-2 text-meta font-medium text-copper">lowest fee</span> : null}
                    </span>
                    <span className="text-ui font-medium tabular-nums text-copper">{formatFeeFraction(v.feePct)}</span>
                  </div>
                  {/* Fee against the highest fee in the corridor: a shape for the spread, not a cost estimate. */}
                  <div className="h-1 overflow-hidden rounded-pill bg-surface-panel">
                    <div className="h-full rounded-pill bg-signal/55" style={{ width: `${((v.feePct / Math.max(...fees)) * 100).toFixed(1)}%` }} />
                  </div>
                  <p className="text-meta text-ink-muted">{SOURCE_WORDS[v.dataSourceTag] ?? "Modelled venue"}</p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 text-ui text-ink-muted">Choose a corridor to see its venues.</p>
        )}
        <p className="mt-5 text-meta text-ink-muted">
          Fees and the data source of each venue come from the reference fixtures. {amountOk ? "Which venue each policy uses, and how the amount is split, is decided by the engine." : "Enter an amount and the engine decides the split when the comparison runs."}{" "}
          Nothing on this panel is calculated or ranked here.
        </p>
      </div>
    </Card>
  );
}
