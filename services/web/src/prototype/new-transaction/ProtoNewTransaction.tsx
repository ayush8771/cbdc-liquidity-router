import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { FormField } from "../vendor/components/ui/FormField";
import { Icon } from "../../components/ui/Icon";
import { Input } from "../vendor/components/ui/Input";
import { Notice } from "../vendor/components/ui/Notice";
import { Select } from "../vendor/components/ui/Select";
import { ProtoRail } from "../shared/ProtoNav";
import { withoutChangedErrors } from "../../features/newTransaction/formErrors";
import type { FieldErrors, FormValues } from "../../features/newTransaction/types";
import { initialValues, parseNumber, validateForm } from "../../features/newTransaction/validate";
import { STATE_MODE_NAMES, type PolicyKey, type StateModeKey } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { formatCorridor, formatUsd } from "../vendor/lib/format";
import { NO_LIQUIDITY_CARRY_OVER } from "../../lib/labels";
import { PREVIEW_REFERENCE } from "../../preview/previewReference";
import { PolicyDeck } from "./PolicyDeck";
import { LiquidityFlow } from "./LiquidityFlow";
import { RouteStage, type Lane } from "./RouteStage";
import { Card } from "../shared/ui/card";
import { Button } from "../shared/ui/button";
import { Badge, MandatoryLabel, ProvenanceChip, PolicyCell } from "../shared/ui/badge";

/*
 * DESIGN PROTOTYPE of the desktop New transaction screen. It replaces nothing: the real page is
 * src/pages/NewTransactionPage.tsx and its form is src/features/newTransaction/TransactionForm.tsx.
 *
 * What is reused unchanged: the form's values and errors types, validateForm() (every rule the real form applies),
 * the preview reference data (three corridors, six scenarios, three policies, the $500,000 limit), PolicyCell,
 * the mandatory labels and the carry-over notice. It has no router, no auth, no API client and no submission.
 *
 * The real flow is: fill the form (a "Transaction" group and a "State" group) -> "Route transaction" -> a result.
 * This prototype adds ONE step the real screen does not have, Review, because the brief asks for it: it only
 * summarises the validated values. The Result stage is shown as "after routing" and never runs.
 */

const REF = PREVIEW_REFERENCE;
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

/** Which form fields belong to which stage, following the real form's two groups. */
const isTransactionKey = (key: string) => ["corridor", "amountUsd", "policy", "clientReference"].includes(key);
const isStateKey = (key: string) => !isTransactionKey(key);

const STAGES = [
  { label: "Transaction", hint: "Corridor, amount, policy" },
  { label: "State", hint: "Mode and date" },
  { label: "Review", hint: "Prototype step" },
  { label: "Result", hint: "After routing" },
] as const;

/** ?corridor=…&amount=…&policy=…&mode=…&date=…&scenario=…&step=1..3 pre-fills the form, for reviewing a stage directly. */
function seedFromUrl(): { values: FormValues; step: number } {
  const q = new URLSearchParams(window.location.search);
  const values = initialValues();
  const corridor = REF.corridors.find((c) => c.corridor === q.get("corridor"));
  if (corridor) {
    values.corridor = corridor.corridor;
    values.venues = corridor.venues.map((v) => ({ bridgeUid: v.bridgeUid, liquidityUsd: "", congestion: "" }));
  }
  values.amountUsd = q.get("amount") ?? "";
  const policy = q.get("policy") as PolicyKey | null;
  if (policy && REF.policies.some((p) => p.policy === policy && p.enabled)) values.policy = policy;
  const mode = q.get("mode") as StateModeKey | null;
  if (mode && mode in STATE_MODE_NAMES) values.mode = mode;
  values.date = q.get("date") ?? "";
  values.referenceDate = q.get("refdate") ?? "";
  values.scenarioId = q.get("scenario") ?? "";
  return { values, step: Math.min(2, Math.max(0, Number(q.get("step") ?? 1) - 1)) };
}

function Rail() {
  return <ProtoRail active="/transactions/new" />;
}

/** The journey: the real workflow's stages, with a track that fills as you move through them. */
function Journey({ step, onGo }: { step: number; onGo: (to: number) => void }) {
  return (
    <nav aria-label="Transaction journey" className="relative">
      <div aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-[1.05rem] h-px bg-line" />
      <div aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-[1.05rem] h-px overflow-hidden">
        <div className="nt-track-fill h-full bg-gradient-to-r from-signal to-iris" style={{ transform: `scaleX(${step / 3})` }} />
      </div>
      <ol className="relative grid grid-cols-4">
        {STAGES.map((s, i) => {
          const state = i < step ? "done" : i === step ? "active" : "pending";
          const locked = i === 3;
          const reachable = !locked && i <= step;
          const inner = (
            <>
              <span
                key={`${i}-${state}`}
                className={cx(
                  "relative z-10 flex h-[2.1rem] w-[2.1rem] items-center justify-center rounded-full border text-ui font-semibold transition-colors duration-panel",
                  state === "done" && "border-signal bg-signal text-black",
                  state === "active" && "nt-ping border-signal bg-surface-card text-signal",
                  state === "pending" && "border-line bg-surface-card text-ink-muted",
                )}
              >
                {state === "done" ? <Icon name="check" size={16} /> : i + 1}
              </span>
              <span className={cx("mt-2 block text-ui font-medium", state === "pending" ? "text-ink-muted" : "text-ink-primary")}>{s.label}</span>
              <span className="block text-meta text-ink-muted">{s.hint}</span>
            </>
          );
          return (
            <li key={s.label} className="flex flex-col items-center text-center" aria-current={state === "active" ? "step" : undefined}>
              {reachable && state !== "active" ? (
                <button type="button" onClick={() => onGo(i)} className="flex flex-col items-center rounded-card px-2 py-1 transition-colors duration-hover hover:bg-signal/[0.05]">
                  {inner}
                  <span className="sr-only"> (completed — go back)</span>
                </button>
              ) : (
                <div className="px-2 py-1">{inner}</div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Segment({ children, error }: { children: ReactNode; error?: string }) {
  return (
    <div className="space-y-2">
      {children}
      {error ? (
        <p className="flex items-start gap-1.5 px-1 text-ui text-status-danger">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

const ctl = "nt-ctl !py-3 text-body-xs";

export function ProtoNewTransaction() {
  const seed = useMemo(() => seedFromUrl(), []);
  const [values, setValues] = useState<FormValues>(seed.values);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [step, setStep] = useState(seed.step);
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const [activeLane, setActiveLane] = useState<number | null>(null);
  const [signalKey, setSignalKey] = useState(0);
  const [paused, setPaused] = useState(false);
  const [sent, setSent] = useState(false);
  const reduced = useReducedMotion();

  const corridor = REF.corridors.find((c) => c.corridor === values.corridor) ?? null;
  const policyRef = REF.policies.find((p) => p.policy === values.policy) ?? null;
  const checked = useMemo(() => validateForm(values, REF), [values]);
  const payload = checked.payload;
  const amountNumber = parseNumber(values.amountUsd);
  const amountLabel = amountNumber !== null && amountNumber > 0 ? formatUsd(amountNumber) : null;

  // The corridor's venues, cheapest fee first, as the reference data's own model describes the ordering.
  const lanes: Lane[] = useMemo(
    () =>
      [...(corridor?.venues ?? [])]
        .sort((a, b) => a.feePct - b.feePct)
        .map((v) => ({ bridgeUid: v.bridgeUid, feePct: v.feePct, synthetic: v.dataSourceTag === "synthetic_bridge_expansion" })),
    [corridor],
  );

  const set = (patch: Partial<FormValues>) => {
    const next = { ...values, ...patch };
    setErrors((current) => withoutChangedErrors(current, values, next));
    setValues(next);
  };

  const go = (to: number) => {
    if (to > step) {
      // Moving forward applies the real form's validation to the stage being left.
      const relevant = Object.fromEntries(Object.entries(checked.errors).filter(([key]) => (step === 0 ? isTransactionKey(key) : isStateKey(key))));
      if (Object.keys(relevant).length > 0) {
        setErrors((current) => ({ ...current, ...relevant }));
        return;
      }
    }
    setDir(to > step ? "fwd" : "back");
    setStep(to);
    setSent(false);
    setSignalKey((n) => n + 1);
  };

  const chooseCorridor = (code: string) => {
    const next = REF.corridors.find((c) => c.corridor === code);
    set({ corridor: code, venues: (next?.venues ?? []).map((v) => ({ bridgeUid: v.bridgeUid, liquidityUsd: "", congestion: "" })) });
    setSignalKey((n) => n + 1);
  };

  const scenarioDescription = REF.scenarios.find((s) => s.scenarioId === values.scenarioId)?.description ?? "";
  const policyNode = <PolicyCell policy={values.policy} tier={policyRef?.status ?? null} />;
  const laneOf = (bridgeUid: string) => lanes.findIndex((l) => l.bridgeUid === bridgeUid);

  return (
    <div className="min-h-screen">
      <div className="border-b border-status-warning/30 bg-status-warning/[0.06] px-4 py-1.5 text-center text-meta font-medium text-status-warning">
        <Icon name="alert" size={12} className="mr-1.5 inline -translate-y-px" />
        Development authentication — not secure
      </div>
      <div className="border-b border-line-subtle bg-surface-panel/60 px-4 py-1.5 text-center text-meta text-ink-secondary">
        Design prototype · local preview data only · nothing is sent to any API and no transaction can be submitted
      </div>

      <div className="flex">
        <Rail />
        <main className="min-w-0 flex-1 px-8 py-8 xl:px-10">
          <div className="mx-auto max-w-[min(1680px,100%)] space-y-8">
            <header className="flex flex-wrap items-end justify-between gap-6">
              <div className="min-w-0 max-w-3xl space-y-3">
                <p className="eyebrow text-signal">Route</p>
                <h1 className="font-serif-display text-heading-sm text-ink-primary">New transaction</h1>
                <p className="text-body-sm font-light text-ink-muted">
                  Route a transaction on a historical replay date, a stress scenario or a user-supplied synthetic state, with the policy you choose.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <MandatoryLabel kind="simulated" />
                  <ProvenanceChip prefix="Source" label="Preview data" caution />
                  <Badge variant="plain" className="border-line bg-surface-panel/40 text-ink-secondary">
                    <span className="h-1.5 w-1.5 rounded-full bg-steel" aria-hidden="true" />
                    Not connected
                  </Badge>
                </div>
              </div>
            </header>

            <Journey step={step} onGo={go} />

            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(30rem,5fr)_minmax(0,7fr)]">
              {/* The stage comes first below 1280px, so the route is always the first thing under the journey. */}
              <div className="order-first xl:order-last xl:sticky xl:top-6">
                <RouteStage
                  source={corridor?.senderCountry ?? null}
                  destination={corridor?.receiverCountry ?? null}
                  amount={amountLabel}
                  policy={corridor ? policyNode : null}
                  lanes={lanes}
                  activeLane={activeLane}
                  onLane={setActiveLane}
                  armed={step === 2}
                  signalKey={signalKey}
                  paused={paused}
                  reduced={reduced}
                  onTogglePause={() => setPaused((p) => !p)}
                />
              </div>

              <Card key={step} data-dir={dir} className="nt-panel p-6">
                {step === 0 ? (
                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      go(1);
                    }}
                    className="space-y-6"
                  >
                    <div className="nt-stagger space-y-6">
                      <h2 className="text-body-sm font-medium text-ink-primary" style={{ "--k": 0 } as CSSProperties}>
                        Transaction
                      </h2>

                      <fieldset style={{ "--k": 1 } as CSSProperties}>
                        <legend className="mb-2 text-ui font-medium text-ink-body">
                          Corridor <span className="text-copper" aria-hidden="true">*</span>
                        </legend>
                        <Segment error={errors.corridor}>
                          <div role="radiogroup" aria-label="Corridor" className="grid grid-cols-3 gap-3">
                            {REF.corridors.map((c) => {
                              const on = c.corridor === values.corridor;
                              return (
                                <label
                                  key={c.corridor}
                                  data-on={on}
                                  className={cx(
                                    "nt-ticket relative cursor-pointer rounded-card border px-3 py-4 text-center focus-within:ring-2 focus-within:ring-signal focus-within:ring-offset-2 focus-within:ring-offset-obsidian",
                                    on ? "border-signal bg-surface-panel" : "border-line-control bg-surface-panel hover:border-line-strong",
                                  )}
                                >
                                  <input type="radio" name="corridor" value={c.corridor} checked={on} onChange={() => chooseCorridor(c.corridor)} className="sr-only" />
                                  {on ? <Icon name="check" size={14} className="absolute right-2 top-2 text-signal" /> : null}
                                  <span className="flex items-center justify-center gap-2 text-body-xs font-semibold text-ink-primary">
                                    <span className="text-silver">{c.senderCountry}</span>
                                    <Icon name="arrowRight" size={16} className="text-ink-secondary" />
                                    <span className="text-signal">{c.receiverCountry}</span>
                                  </span>
                                  <span className="mt-1 block text-meta text-ink-muted">{c.venues.length} venues</span>
                                </label>
                              );
                            })}
                          </div>
                        </Segment>
                      </fieldset>

                      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" style={{ "--k": 2 } as CSSProperties}>
                      <div className="nt-field" >
                        <FormField
                          label="Amount (USD)"
                          required
                          error={errors.amountUsd}
                          helper={`The single-transfer limit is ${formatUsd(REF.maxSingleTransferUsd)}. A larger amount is still routed and then rejected by the feasibility rules: that is a result, not an error.`}
                        >
                          {({ invalid, ...control }) => (
                            <Input
                              {...control}
                              invalid={invalid}
                              className={ctl}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              spellCheck={false}
                              placeholder="300000"
                              value={values.amountUsd}
                              onChange={(e) => set({ amountUsd: e.target.value })}
                            />
                          )}
                        </FormField>
                      </div>

                      <div className="nt-field" >
                        <FormField label="Client reference" error={errors.clientReference} helper="Optional. Up to 200 characters.">
                          {({ invalid, ...control }) => (
                            <Input {...control} invalid={invalid} className={ctl} autoComplete="off" value={values.clientReference} onChange={(e) => set({ clientReference: e.target.value })} />
                          )}
                        </FormField>
                      </div>
                      </div>

                      <fieldset style={{ "--k": 3 } as CSSProperties}>
                        <legend className="mb-1 text-ui font-medium text-ink-body">Policy</legend>
                        <Segment error={errors.policy}>
                          <PolicyDeck
                            policies={REF.policies}
                            value={values.policy}
                            onChange={(policy) => {
                              set({ policy });
                              setSignalKey((n) => n + 1);
                            }}
                          />
                        </Segment>
                      </fieldset>

                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-line-subtle pt-5">
                      <p className="text-ui text-ink-muted">Step 1 of 3</p>
                      <Button type="submit" size="lg">
                        Continue to State <Icon name="arrowRight" size={16} />
                      </Button>
                    </div>
                  </form>
                ) : null}

                {step === 1 ? (
                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      go(2);
                    }}
                    className="space-y-6"
                  >
                    <div className="nt-stagger space-y-6">
                      <h2 className="flex flex-wrap items-center gap-3 text-body-sm font-medium text-ink-primary" style={{ "--k": 0 } as CSSProperties}>
                        State
                        {values.mode === "explicit" ? <MandatoryLabel kind="userSuppliedState" /> : null}
                      </h2>

                      <fieldset style={{ "--k": 1 } as CSSProperties}>
                        <legend className="mb-2 text-ui font-medium text-ink-body">
                          State mode <span className="text-copper" aria-hidden="true">*</span>
                        </legend>
                        <Segment error={errors.mode}>
                          <div role="radiogroup" aria-label="State mode" className="relative grid grid-cols-3 rounded-pill border border-line-control bg-surface-panel p-1">
                            {/* A sliding pill under the chosen mode. */}
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-pill bg-signal/15 shadow-[inset_0_0_0_1px_rgb(var(--c-signal)/0.55)] transition-transform duration-panel ease-command"
                              style={{ transform: `translateX(${(Object.keys(STATE_MODE_NAMES) as StateModeKey[]).indexOf(values.mode) * 100}%)` }}
                            />
                            {(Object.keys(STATE_MODE_NAMES) as StateModeKey[]).map((m) => (
                              <label key={m} className="relative z-10 cursor-pointer rounded-pill px-3 py-2 text-center text-ui font-medium focus-within:ring-2 focus-within:ring-signal">
                                <input type="radio" name="mode" value={m} checked={values.mode === m} onChange={() => set({ mode: m })} className="sr-only" />
                                <span className={values.mode === m ? "text-ink-primary" : "text-ink-muted"}>{STATE_MODE_NAMES[m]}</span>
                              </label>
                            ))}
                          </div>
                        </Segment>
                      </fieldset>

                      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
                      {values.mode !== "explicit" ? (
                        <div className="nt-field" style={{ "--k": 2 } as CSSProperties}>
                          <FormField label="Date" required error={errors.date} helper="Historical data ends on 30 September 2025. The engine decides which dates are eligible.">
                            {({ invalid, ...control }) => (
                              <Input {...control} invalid={invalid} className={ctl} type="date" value={values.date} onChange={(e) => set({ date: e.target.value })} />
                            )}
                          </FormField>
                        </div>
                      ) : (
                        <div className="nt-field" style={{ "--k": 2 } as CSSProperties}>
                          <FormField label="Reference date" required error={errors.referenceDate} helper="The engine decides which dates are eligible.">
                            {({ invalid, ...control }) => (
                              <Input {...control} invalid={invalid} className={ctl} type="date" value={values.referenceDate} onChange={(e) => set({ referenceDate: e.target.value })} />
                            )}
                          </FormField>
                        </div>
                      )}

                      {values.mode === "scenario" ? (
                        <div className="nt-field" style={{ "--k": 3 } as CSSProperties}>
                          <FormField
                            label="Scenario"
                            required
                            error={errors.scenarioId}
                            helper={REF.scenarios.find((s) => s.scenarioId === values.scenarioId)?.description}
                          >
                            {({ invalid, ...control }) => (
                              <Select {...control} invalid={invalid} className={ctl} value={values.scenarioId} onChange={(e) => set({ scenarioId: e.target.value })}>
                                <option value="">Choose a scenario</option>
                                {REF.scenarios.map((s) => (
                                  <option key={s.scenarioId} value={s.scenarioId}>
                                    {s.scenarioId}
                                  </option>
                                ))}
                              </Select>
                            )}
                          </FormField>
                        </div>
                      ) : null}

                      </div>

                      {values.mode === "explicit" ? (
                        corridor ? (
                          <div className="space-y-3" style={{ "--k": 3 } as CSSProperties}>
                            <p className="text-ui text-ink-muted">Enter the liquidity and congestion of each venue in {formatCorridor(corridor.corridor)}. Focusing a venue lights its lane on the route.</p>
                            {values.venues.map((venue, i) => (
                              <div key={venue.bridgeUid} role="group" aria-label={venue.bridgeUid} onFocus={() => setActiveLane(laneOf(venue.bridgeUid))} onBlur={() => setActiveLane(null)} className="grid grid-cols-2 gap-3 rounded-card border border-line-subtle p-4">
                                <p className="col-span-2 font-mono text-meta text-ink-secondary">{venue.bridgeUid}</p>
                                <div className="nt-field">
                                  <FormField label={`${venue.bridgeUid} liquidity (USD)`} required error={errors[`venues.${i}.liquidityUsd`]}>
                                    {({ invalid, ...control }) => (
                                      <Input {...control} invalid={invalid} className={ctl} type="text" inputMode="decimal" autoComplete="off" spellCheck={false} value={venue.liquidityUsd} onChange={(e) => set({ venues: values.venues.map((v, j) => (j === i ? { ...v, liquidityUsd: e.target.value } : v)) })} />
                                    )}
                                  </FormField>
                                </div>
                                <div className="nt-field">
                                  <FormField label={`${venue.bridgeUid} congestion`} required error={errors[`venues.${i}.congestion`]}>
                                    {({ invalid, ...control }) => (
                                      <Input {...control} invalid={invalid} className={ctl} type="text" inputMode="decimal" autoComplete="off" spellCheck={false} value={venue.congestion} onChange={(e) => set({ venues: values.venues.map((v, j) => (j === i ? { ...v, congestion: e.target.value } : v)) })} />
                                    )}
                                  </FormField>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-ui text-ink-muted" style={{ "--k": 3 } as CSSProperties}>Choose a corridor to enter its venues.</p>
                        )
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-line-subtle pt-5">
                      <Button type="button" onClick={() => go(0)} variant="outline" size="lg">
                        ← Back to Transaction
                      </Button>
                      <Button type="submit" size="lg">
                        Review <Icon name="arrowRight" size={16} />
                      </Button>
                    </div>
                  </form>
                ) : null}

                {step === 2 ? (
                  payload ? (
                    <div className="space-y-6">
                      <div className="nt-unfold" style={{ "--k": 0 } as CSSProperties}>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="eyebrow">Review</p>
                          <ProvenanceChip label="Prototype-only preview" caution />
                        </div>
                        <p className="mt-2 text-meta text-ink-muted">The production form has no review step: it sends the transaction straight from "Route transaction". This page only summarises what the form has checked.</p>
                        <h2 className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                          <span className="font-serif-display text-heading-sm leading-none text-ink-primary">
                            <span className="text-silver">{payload.senderCountry}</span> → <span className="text-signal">{payload.receiverCountry}</span>
                          </span>
                          <span className="font-serif-display tabular-nums text-heading-sm leading-none text-copper">{formatUsd(payload.amountUsd)}</span>
                        </h2>
                      </div>

                      <dl className="divide-y divide-line-subtle border-y border-line-subtle">
                        {(
                          [
                            ["Policy", policyNode],
                            ["State mode", STATE_MODE_NAMES[values.mode]],
                            payload.state.mode === "explicit" ? ["Reference date", payload.state.referenceDate] : ["Date", payload.state.date],
                            ...(payload.state.mode === "scenario"
                              ? ([["Scenario", `${values.scenarioId} — ${scenarioDescription}`]] as [string, ReactNode][])
                              : []),
                            ["Client reference", payload.clientReference ?? "—"],
                          ] as [string, ReactNode][]
                        ).map(([term, detail], i) => (
                          <div key={term} className="nt-unfold grid grid-cols-[9rem_1fr] gap-4 py-3.5" style={{ "--k": i + 1 } as CSSProperties}>
                            <dt className="text-ui text-ink-muted">{term}</dt>
                            <dd className="text-ui text-ink-body">{detail}</dd>
                          </div>
                        ))}
                      </dl>

                      {payload.state.mode === "explicit" ? (
                        <div className="nt-unfold space-y-3" style={{ "--k": 6 } as CSSProperties}>
                          <p className="flex flex-wrap items-center gap-3 text-ui font-medium text-ink-body">
                            Venues <MandatoryLabel kind="userSuppliedState" />
                          </p>
                          <table className="w-full text-left text-ui">
                            <caption className="sr-only">Venues in the user-supplied state</caption>
                            <thead>
                              <tr className="border-b border-line text-meta text-ink-muted">
                                <th scope="col" className="py-2 font-medium">Venue</th>
                                <th scope="col" className="py-2 text-right font-medium">Liquidity</th>
                                <th scope="col" className="py-2 text-right font-medium">Congestion</th>
                              </tr>
                            </thead>
                            <tbody>
                              {payload.state.venues.map((v) => (
                                <tr key={v.bridgeUid} className="border-b border-line-subtle">
                                  <td className="py-2 font-mono text-meta text-ink-secondary">{v.bridgeUid}</td>
                                  <td className="py-2 text-right tabular-nums">{formatUsd(v.liquidityUsd)}</td>
                                  <td className="py-2 text-right tabular-nums">{v.congestion}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}

                      {payload.amountUsd > REF.maxSingleTransferUsd ? (
                        <Notice title="Above the single-transfer limit">
                          The limit is {formatUsd(REF.maxSingleTransferUsd)}. This amount is still routed and then rejected by the feasibility rules: that is a result, not an error.
                        </Notice>
                      ) : null}
                      <Notice>{NO_LIQUIDITY_CARRY_OVER}</Notice>

                      <div className="space-y-3 border-t border-line-subtle pt-5">
                        <div className="flex flex-col-reverse gap-3">
                          <Button type="button" onClick={() => go(1)} variant="outline" size="lg">
                            ← Back to State
                          </Button>
                          <Button
                            type="button"
                            disabled={sent}
                            onClick={() => {
                              setSent(true);
                              setSignalKey((n) => n + 1);
                            }}
                            size="lg" className="nt-send group relative w-full overflow-hidden"
                          >
                            <span aria-hidden="true" className="nt-send-sweep absolute inset-0" />
                            <span className="relative">{sent ? "Nothing was submitted" : "Route transaction"}</span>
                            {sent ? null : <Icon name="arrowRight" size={18} className="relative transition-transform duration-hover group-hover:translate-x-1" />}
                          </Button>
                        </div>
                        <p role="status" className="text-meta text-ink-muted">
                          {sent
                            ? "Prototype: the signal ran along the route, but no request was made and no transaction was created. In the app, this action sends the transaction and then shows its result."
                            : "Prototype: this button does not submit anything. In the app, it sends the transaction and then shows its result."}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <Notice tone="warning" title="Some values still need fixing">
                        Go back and complete the Transaction and State stages; nothing is shown here until the form passes its checks.
                      </Notice>
                      <Button type="button" onClick={() => go(0)} variant="outline">
                        Back to Transaction
                      </Button>
                    </div>
                  )
                ) : null}
              </Card>
            </div>

            {/* The wider network the route sits in, across the whole width so neither column ends above it.
                Reference fixtures only. */}
            <LiquidityFlow corridors={REF.corridors} selected={values.corridor || null} reduced={reduced} />
          </div>
        </main>
      </div>
    </div>
  );
}
