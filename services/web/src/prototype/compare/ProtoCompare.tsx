import { useEffect, useRef, useState } from "react";
import type { ApiComparison, Role } from "../../api/types";
import { Icon } from "../../components/ui/Icon";
import { Notice } from "../vendor/components/ui/Notice";
import { ProtoRail } from "../shared/ProtoNav";
import { mapComparison } from "../../features/compare/compareApi";
import { validateCompare } from "../../features/compare/compareValidate";
import type { ComparisonView } from "../../features/compare/types";
import { withoutChangedErrors } from "../../features/newTransaction/formErrors";
import { TransactionForm } from "../vendor/features/newTransaction/TransactionForm";
import type { FieldErrors, FormValues } from "../../features/newTransaction/types";
import { initialValues } from "../../features/newTransaction/validate";
import { modeName } from "../../features/bridges/types";
import { POLICY_NAMES, type PolicyKey } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { formatCorridor, formatDate, formatDateTime, formatUsd } from "../vendor/lib/format";
import { NO_LIQUIDITY_CARRY_OVER } from "../../lib/labels";
import { PREVIEW_REFERENCE } from "../../preview/previewReference";
import { ComparisonBoard, KindChip } from "./Board";
import { ComparePreview } from "./ComparePreview";
import { FIXTURE_COMPARISON } from "./fixtures";
import { PolicyPicker } from "./PolicyPicker";
import { RunPlan } from "./RunPlan";
import { Card } from "../shared/ui/card";
import { Button } from "../shared/ui/button";
import { Badge, MandatoryLabel, ProvenanceChip } from "../shared/ui/badge";

/*
 * DESIGN PROTOTYPE of the desktop Compare screen. It replaces nothing: the real page is src/pages/ComparePage.tsx.
 *
 * Unchanged and imported from the app: the transaction form (TransactionForm, with its own fields and checks), the comparison
 * rules (validateCompare: at least two policies, each once, experimental for analysts only), the policy labels (PolicyCell),
 * the response mapping (mapComparison) and the preview reference data. The only comparison the project has is the shared fixture:
 * GBR->PHL, $300,000, the cheapest_venue_outage scenario on 2024-06-14. Any other transaction has no comparison fixture, and the
 * prototype says so rather than computing one. Nothing is ranked, scored or recommended, and nothing is sent anywhere.
 */

const BASE = mapComparison(FIXTURE_COMPARISON as unknown as ApiComparison);
const T = BASE.transaction;

type Result = { kind: "shown"; comparison: ComparisonView } | { kind: "nofixture" };
const ALL: PolicyKey[] = ["waterfall", "cheapestFeasible", "ppoProjected"];

const reducedQuery = "(prefers-reduced-motion: reduce)";

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia(reducedQuery).matches);
  useEffect(() => {
    const q = window.matchMedia(reducedQuery);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

function fixtureValues(): FormValues {
  const corridor = PREVIEW_REFERENCE.corridors.find((c) => c.corridor === T.corridor);
  return {
    ...initialValues(),
    corridor: T.corridor ?? "",
    venues: (corridor?.venues ?? []).map((v) => ({ bridgeUid: v.bridgeUid, liquidityUsd: "", congestion: "" })),
    amountUsd: String(T.amountUsd),
    mode: "scenario",
    date: T.simulationDate,
    scenarioId: "cheapest_venue_outage",
  };
}

function Rail() {
  return <ProtoRail active="/compare" />;
}

function Legend() {
  const item = (chip: React.ReactNode, text: string) => (
    <li className="space-y-1.5 border-t border-line pr-3 pt-3.5">
      <div className="flex min-h-[1.5rem] items-center">{chip}</div>
      <p className="text-meta text-ink-muted">{text}</p>
    </li>
  );
  return (
    <section aria-label="What the values are">
      <h2 className="sr-only">What the values are</h2>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {item(<KindChip kind="engine" />, "A number the engine returned, shown as it gave it.")}
        {item(<MandatoryLabel kind="simulated" />, "The venue's values in the compared state: fee and liquidity. Never live.")}
        {item(<MandatoryLabel kind="placeholderWeights" />, "Latency, risk and reward under reward weights that are placeholders. No unit is stated.")}
        {item(<KindChip kind="calculated" />, "Worked out by this page from the engine's numbers: bar lengths, share of a venue's liquidity used, and which rows differ.")}
        {item(<KindChip kind="none" />, "A skipped policy has no result. There is no winner, ranking, score, recommendation or saving anywhere.")}
      </ul>
    </section>
  );
}

export function ProtoCompare() {
  const q = useMemo0();
  const reduced = useReducedMotion();
  const [values, setValues] = useState<FormValues>(() => (q.get("fixture") === "1" ? fixtureValues() : initialValues()));
  const [role, setRole] = useState<Role>(q.get("role") === "viewer" ? "viewer" : "analyst");
  const [policies, setPolicies] = useState<PolicyKey[]>(() => (q.get("policies") ?? "").split(",").filter((p): p is PolicyKey => (ALL as string[]).includes(p)));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<"idle" | "submitting" | "done">("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [runKey, setRunKey] = useState(0);
  const [focusSignal, setFocusSignal] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleChange = (next: FormValues) => {
    setErrors((cur) => withoutChangedErrors(cur, values, next));
    setValues(next);
  };
  const handlePolicies = (next: PolicyKey[]) => {
    setErrors((cur) => {
      const kept = { ...cur };
      delete kept.policies;
      return kept;
    });
    setPolicies(next);
  };
  const changeRole = (next: Role) => {
    setRole(next);
    if (next !== "analyst") handlePolicies(policies.filter((p) => p !== "ppoProjected"));
  };

  const run = () => {
    if (status === "submitting") return;
    const checked = validateCompare(values, PREVIEW_REFERENCE, policies, role);
    if (!checked.payload) {
      setErrors(checked.errors);
      setFocusSignal((n) => n + 1);
      return;
    }
    const p = checked.payload;
    const matches = p.senderCountry === T.senderCountry && p.receiverCountry === T.receiverCountry && p.amountUsd === T.amountUsd && p.state.mode === "scenario" && p.state.date === T.simulationDate && p.state.scenarioId === "cheapest_venue_outage";
    setErrors({});
    setResult(null);
    setStatus("submitting");
    // A short pause stands in for the request, so the loading state is seen. Nothing is sent.
    timer.current = window.setTimeout(() => {
      const columns = p.policies.flatMap((pol) => BASE.columns.filter((c) => c.policy === pol));
      setResult(matches ? { kind: "shown", comparison: { ...BASE, columns } } : { kind: "nofixture" });
      setRunKey((n) => n + 1);
      setStatus("done");
    }, 650);
  };

  // ?run=1 runs once on load, for reviewing the result directly.
  const ran = useRef(false);
  useEffect(() => {
    if (q.get("run") !== "1") return;
    // The flag is set when the run happens, not when it is scheduled, so React's double effect in development still runs it once.
    const id = window.setTimeout(() => {
      if (ran.current) return;
      ran.current = true;
      run();
    }, 50);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen">
      <div className="border-b border-status-warning/30 bg-status-warning/[0.06] px-4 py-1.5 text-center text-meta font-medium text-status-warning">
        <Icon name="alert" size={12} className="mr-1.5 inline -translate-y-px" />
        Development authentication — not secure
      </div>
      <div className="border-b border-line-subtle bg-surface-panel/60 px-4 py-1.5 text-center text-meta text-ink-secondary">Design prototype · the project&apos;s shared comparison fixture only · nothing is sent, ranked or recommended</div>

      <div className="flex">
        <Rail />
        <main className="min-w-0 flex-1 px-8 py-8 xl:px-10">
          <div className="mx-auto max-w-[min(1680px,100%)] space-y-7">
            {/* Prototype tools. */}
            <div className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-line px-4 py-2.5">
              <span className="mr-1 text-meta font-medium text-ink-muted">Prototype</span>
              <span className="text-ui text-ink-muted">Signed in as</span>
              {(["analyst", "viewer"] as Role[]).map((r) => (
                <button key={r} type="button" aria-pressed={role === r} onClick={() => changeRole(r)} className={cx("cp-chip rounded-pill border px-3 py-1 text-ui font-medium capitalize", role === r ? "border-signal bg-signal/10 text-ink-primary" : "border-line-control text-ink-secondary hover:border-signal/60 hover:text-signal")}>
                  {r}
                </button>
              ))}
              <Button type="button" onClick={() => setValues(fixtureValues())} variant="outline" size="sm" className="cp-chip ml-auto">
                Fill the fixture transaction
              </Button>
            </div>

            <header className="space-y-3">
              <p className="eyebrow text-signal">Evaluate</p>
              <h1 className="font-serif-display text-heading-sm text-ink-primary">Compare policies</h1>
              <p className="max-w-3xl text-body-sm font-light text-ink-muted">Run several policies on one transaction against the same state, side by side.</p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <MandatoryLabel kind="placeholderWeights" />
                <MandatoryLabel kind="simulated" />
                <ProvenanceChip prefix="Source" label="Fixture data" caution />
                <Badge variant="plain" className="border-line bg-surface-panel/40 text-ink-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-steel" aria-hidden="true" />
                  Not connected
                </Badge>
              </div>
            </header>

            <Notice>{NO_LIQUIDITY_CARRY_OVER}</Notice>

            {/* The form stops at a readable measure and the run plan takes the rest of the width, so neither
                the fields nor the page are stretched across the whole desktop. */}
            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,22rem)]">
            <TransactionForm
              values={values}
              errors={errors}
              reference={PREVIEW_REFERENCE}
              submitting={status === "submitting"}
              formError={null}
              focusSignal={focusSignal}
              onChange={handleChange}
              onSubmit={run}
              onReset={() => {
                setValues(initialValues());
                setPolicies([]);
                setErrors({});
                setResult(null);
                setStatus("idle");
              }}
              cardLabel="Comparison form"
              submitLabel="Compare policies"
              submittingLabel="Comparing…"
              policyField={
                <div className="sm:col-span-2">
                  <PolicyPicker policies={PREVIEW_REFERENCE.policies} role={role} selected={policies} error={errors.policies} onChange={handlePolicies} />
                </div>
              }
            />

              <RunPlan corridor={values.corridor} amountUsd={values.amountUsd} policies={policies} />
            </div>

            <div aria-live="polite" className="space-y-6">
              {status === "submitting" ? (
                <Card role="status" aria-label="Comparing the policies" className="p-6">
                  <span className="sr-only">Comparing the policies</span>
                  <div aria-hidden="true" className="space-y-3">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="cp-hatch h-9 rounded-card border border-dashed border-line" style={{ opacity: 1 - i * 0.2 }} />
                    ))}
                  </div>
                </Card>
              ) : result === null ? (
                <ComparePreview
                  all={PREVIEW_REFERENCE.policies}
                  selected={policies}
                  corridor={values.corridor ? formatCorridor(values.corridor) : null}
                  amount={values.amountUsd ? formatUsd(Number(values.amountUsd)) : null}
                  reduced={reduced}
                />
              ) : result.kind === "nofixture" ? (
                <div role="status" className="cp-hatch rounded-card border border-dashed border-line p-4">
                  <div className="space-y-2 rounded-[6px] bg-surface-card/95 p-4">
                    <p className="text-body-xs font-medium text-ink-primary">No comparison fixture for this transaction</p>
                    <p className="text-ui text-ink-secondary">
                      The fixtures hold one comparison: {formatCorridor(T.corridor ?? "")}, {formatUsd(T.amountUsd)}, the cheapest_venue_outage scenario on {formatDate(T.simulationDate)}. The app would send this to POST /api/v1/comparisons and the engine would run each policy. Nothing is calculated or estimated here.
                    </p>
                    <Button type="button" onClick={() => setValues(fixtureValues())} variant="outline" className="cp-chip">
                      Fill the fixture transaction
                    </Button>
                  </div>
                </div>
              ) : (
                <div key={runKey} className="space-y-6">
                  <Notice title="A comparison, not a ranking">
                    <p>{result.comparison.note}</p>
                    <p className="mt-2 text-meta text-ink-muted">The policies are shown in the order you chose. Nothing is ranked, scored or recommended; a marker only shows where the values differ.</p>
                  </Notice>
                  <Legend />
                  <Card aria-label="Compared transaction" as="section" className="p-6">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <h2 className="text-body-sm font-medium text-ink-primary">Transaction</h2>
                      <MandatoryLabel kind="simulated" />
                    </div>
                    <dl className="grid grid-cols-2 gap-x-8 gap-y-4 text-ui xl:grid-cols-4">
                      {[
                        ["Corridor", result.comparison.transaction.corridor ? formatCorridor(result.comparison.transaction.corridor) : "—"],
                        ["From and to", `${result.comparison.transaction.senderCountry} to ${result.comparison.transaction.receiverCountry}`],
                        ["Amount", formatUsd(result.comparison.transaction.amountUsd)],
                        ["State", `${modeName(result.comparison.stateMode)}, ${formatDate(result.comparison.transaction.simulationDate)}`],
                        ["Client reference", result.comparison.transaction.clientReference ?? "—"],
                        ["Saved", formatDateTime(result.comparison.createdAt)],
                        ["Comparison ID", result.comparison.id],
                      ].map(([term, detail]) => (
                        <div key={term} className={term === "Comparison ID" ? "col-span-2" : undefined}>
                          <dt className="text-meta text-ink-muted">{term}</dt>
                          <dd className={cx("mt-0.5 text-ink-body", term === "Amount" && "text-copper", term === "Comparison ID" && "break-all font-mono text-meta")}>{detail}</dd>
                        </div>
                      ))}
                    </dl>
                  </Card>
                  <ComparisonBoard comparison={result.comparison} />
                </div>
              )}
            </div>
            <p className="sr-only">{policies.map((p) => POLICY_NAMES[p]).join(", ")}</p>
          </div>
        </main>
      </div>
    </div>
  );
}

function useMemo0(): URLSearchParams {
  const [p] = useState(() => new URLSearchParams(window.location.search));
  return p;
}
