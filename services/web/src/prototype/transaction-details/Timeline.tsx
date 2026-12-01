import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "../../components/ui/Icon";
import { Dash, orDash } from "../../features/transactions/detail/dash";
import { buildJourney } from "../vendor/features/transactions/detail/JourneyTimeline";
import { REGIME_NAMES, type AllocationView, type TransactionDetailView } from "../../features/transactions/detailTypes";
import type { Outcome } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { formatCorridor, formatCount, formatDateTime, formatFeeFraction, formatPercent, formatUsd } from "../vendor/lib/format";
import { LaneMark } from "./lanes";
import { Card } from "../shared/ui/card";
import { Button } from "../shared/ui/button";
import { MandatoryLabel, OutcomeBadge } from "../shared/ui/badge";

/*
 * The lifecycle timeline. The five stages and their statuses come straight from the app's own buildJourney() (imported,
 * not copied), so the wording and the logic are exactly the production ones: Requested, Feasibility check, Allocation,
 * Execution, Outcome. Nothing is added to them. Each stage opens to show more fields of the same stored record.
 * The record has no per-step times, so none are shown: the only time anywhere is when the transaction was created.
 *
 * The line down the left is tied to the scroll position: it grows as the reading line (a point about two thirds down the
 * window) moves down the page, and a stage appears and draws its mark when the line reaches it.
 */

export type Step = ReturnType<typeof buildJourney>[number];
type Tone = "success" | "warning" | "danger" | "neutral" | "muted";

const GLYPH = {
  check: "M5 12.5 L10 17.5 L19 7",
  cross: "M7 7 L17 17 M17 7 L7 17",
  alert: "M12 6.5 V13.2 M12 17.2 V17.3",
  info: "M12 11 V17 M12 7.2 V7.3",
} as const;

const TONE_TEXT: Record<Tone, string> = {
  success: "text-status-success",
  warning: "text-status-warning",
  danger: "text-status-danger",
  neutral: "text-ink-secondary",
  muted: "text-ink-muted",
};

/** The same marker the production timeline uses for each state: a check, an alert, a cross, an info mark, or nothing. */
export function visualOf(step: Step): { glyph: keyof typeof GLYPH | null; tone: Tone; dashed: boolean } {
  switch (step.state) {
    case "done":
      return { glyph: "check", tone: "success", dashed: false };
    case "warning":
      return { glyph: "alert", tone: "warning", dashed: false };
    case "stopped":
      return step.tone === "neutral" ? { glyph: "cross", tone: "neutral", dashed: false } : { glyph: "alert", tone: "danger", dashed: false };
    case "unknown":
      return { glyph: "info", tone: "muted", dashed: true };
    default:
      return { glyph: null, tone: "muted", dashed: true };
  }
}

/** A status mark that draws itself, ring then glyph, once its stage is reached. Dashed marks (not reached, not established) just show. */
export function StatusMark({ step, size = 40, ripple = true }: { step: Step; size?: number; ripple?: boolean }) {
  const { glyph, tone, dashed } = visualOf(step);
  const rippling = ripple && (step.state === "stopped" || step.state === "warning");
  return (
    <span className="relative inline-flex">
      {rippling ? <span aria-hidden="true" className={cx("td-ripple absolute inset-0 rounded-full border-2", tone === "danger" ? "border-status-danger" : tone === "warning" ? "border-status-warning" : "border-line-control")} /> : null}
      <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" className={TONE_TEXT[tone]}>
        <circle cx="20" cy="20" r="17" fill="rgb(var(--c-onyx))" />
        <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" pathLength={1} strokeDasharray={dashed ? "3 4" : undefined} className={dashed ? undefined : "td-ring"} transform="rotate(-90 20 20)" opacity={dashed ? 0.75 : 1} />
        {glyph ? (
          <g transform="translate(8 8)">
            <path d={GLYPH[glyph]} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="td-glyph" />
          </g>
        ) : null}
      </svg>
    </span>
  );
}

// Copied from DetailOverview (production keeps these private): the plain-language outcome sentences.
const OUTCOME_TEXT: Record<Outcome, string> = {
  completed: "Routed and fully executed.",
  partial: "Routed, but only part of the amount was executed.",
  rejected: "Not allowed by the feasibility rules. This is a valid routing result, not an error.",
  failed: "The routing call failed, so there is no decision.",
};
export { OUTCOME_TEXT };

function Rows({ items }: { items: { term: string; detail: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-line-subtle">
      {items.map((r) => (
        <div key={r.term} className="grid grid-cols-[9rem_1fr] gap-4 py-2.5 text-ui">
          <dt className="text-ink-muted">{r.term}</dt>
          <dd className="min-w-0 text-ink-body">{r.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

function Stat({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <div className="min-w-0 space-y-1 border-l border-line-subtle pl-3.5">
      {/* Reserve two label lines so a wrapping label never drops its figure out of line with its neighbours. */}
      <p className="min-h-8 text-meta font-medium text-ink-muted">{label}</p>
      <p className="text-body-sm font-semibold tabular-nums text-ink-primary">{children}</p>
      {note ? <p className="text-meta text-ink-muted">{note}</p> : null}
    </div>
  );
}

function VenueHead({ a, index }: { a: AllocationView; index: number }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <LaneMark index={index} />
      <span className="text-ui font-medium text-ink-primary">Venue {index + 1}</span>
      {a.dataSourceTag === "synthetic_bridge_expansion" ? <MandatoryLabel kind="syntheticVenue" /> : null}
    </span>
  );
}

function Mini({ label, children, tone }: { label: string; children: ReactNode; tone?: "money" | "warn" }) {
  return (
    <div className="min-w-0">
      <dt className="text-meta text-ink-muted">{label}</dt>
      <dd className={cx("text-ui font-medium tabular-nums", tone === "money" ? "text-copper" : tone === "warn" ? "text-status-warning" : "text-ink-body")}>{children}</dd>
    </div>
  );
}

/** Allocation: one card per venue, with the share of the requested amount as a bar and the figures in a fixed grid. */
function AllocationList({ allocations }: { allocations: AllocationView[] }) {
  return (
    <ul>
      {allocations.map((a, i) => (
        <li key={a.bridgeUid} className="space-y-3 border-t border-line-subtle py-4 first:border-t-0 first:pt-0">
          <VenueHead a={a} index={i} />
          <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-pill bg-surface-floating">
            <div className="h-full rounded-pill bg-iris" style={{ width: `${Math.min(1, Math.max(0, a.shareRequested)) * 100}%` }} />
          </div>
          <dl className="grid grid-cols-4 gap-3">
            <Mini label="Fee">{formatFeeFraction(a.feePct)}</Mini>
            <Mini label="Liquidity">{formatUsd(a.liquidityUsd)}</Mini>
            <Mini label="Share requested">{formatPercent(a.shareRequested)}</Mini>
            <Mini label="Requested">{formatUsd(a.amountRequestedUsd)}</Mini>
          </dl>
        </li>
      ))}
    </ul>
  );
}

/** Execution: per venue, what was asked and what ran, drawn on one scale so the venues compare at a glance. */
function ExecutionList({ allocations, totals }: { allocations: AllocationView[]; totals: { requestedUsd: number; executedUsd: number; bridgesUsed: number } }) {
  const max = Math.max(1, ...allocations.map((a) => a.amountRequestedUsd));
  return (
    <div className="space-y-3">
      <ul>
        {allocations.map((a, i) => {
          const asked = a.amountRequestedUsd;
          const ran = asked > 0 ? Math.min(1, a.amountExecutedUsd / asked) : 0;
          return (
            <li key={a.bridgeUid} className="space-y-3 border-t border-line-subtle py-4 first:border-t-0 first:pt-0">
              <VenueHead a={a} index={i} />
              {asked > 0 ? (
                <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-[4px] bg-surface-floating/60" style={{ width: `${(asked / max) * 100}%`, minWidth: "4rem" }}>
                  <div className="flex h-full">
                    <span className="block h-full bg-copper" style={{ width: `${ran * 100}%` }} />
                    <span className="block h-full flex-1" style={{ backgroundImage: "repeating-linear-gradient(135deg, rgb(var(--c-warning) / 0.75) 0 2px, transparent 2px 6px)" }} />
                  </div>
                </div>
              ) : (
                <p className="text-meta text-ink-muted">Not requested: nothing was asked of this venue.</p>
              )}
              <dl className="grid grid-cols-3 gap-3">
                <Mini label="Requested">{formatUsd(asked)}</Mini>
                <Mini label="Executed" tone="money">{formatUsd(a.amountExecutedUsd)}</Mini>
                <Mini label="Clipped" tone={a.amountClippedUsd > 0 ? "warn" : undefined}>{formatUsd(a.amountClippedUsd)}</Mini>
              </dl>
            </li>
          );
        })}
      </ul>
      <p className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-line pt-3 text-ui">
        <span className="text-ink-muted">All venues ({formatCount(totals.bridgesUsed)} used)</span>
        <span className="tabular-nums">
          <span className="text-ink-muted">Requested from venues </span>
          {formatUsd(totals.requestedUsd)}
          <span className="text-ink-muted"> · Executed </span>
          <span className="text-copper tabular-nums">{formatUsd(totals.executedUsd)}</span>
        </span>
      </p>
      <p className="text-meta text-ink-muted">Bars share one scale. Champagne ran; the amber hatch was requested but clipped.</p>
    </div>
  );
}

/** More of the same stored record for one stage. Where the record can't say, the stage's own words are shown, and "—". */
function StageBody({ step, detail }: { step: Step; detail: TransactionDetailView }) {
  const decision = detail.outcome === "failed" ? null : detail.decision;
  switch (step.key) {
    case "requested":
      return (
        <Rows
          items={[
            { term: "Amount requested", detail: <span className="text-copper tabular-nums">{formatUsd(detail.amountUsd)}</span> },
            { term: "Source", detail: orDash(detail.senderCountry) },
            { term: "Destination", detail: orDash(detail.receiverCountry) },
            { term: "Corridor", detail: detail.corridor ? formatCorridor(detail.corridor) : <Dash /> },
            { term: "Created", detail: formatDateTime(detail.createdAt) },
            { term: "Client reference", detail: orDash(detail.clientReference) },
          ]}
        />
      );
    case "feasibility":
      if (!decision) return <p className="text-ui text-ink-secondary">{step.detail}</p>;
      return (
        <Rows
          items={[
            { term: "Feasibility", detail: decision.feasibility.allowed ? "Allowed" : "Not allowed" },
            { term: "Reason", detail: orDash(decision.feasibility.reason) },
            {
              term: "Decisive facts",
              detail: decision.feasibility.decisiveFactIds.length ? <span className="font-mono text-meta">{decision.feasibility.decisiveFactIds.join(", ")}</span> : <Dash />,
            },
            { term: "Knowledge version", detail: orDash(decision.feasibility.knowledgeVersion) },
          ]}
        />
      );
    case "allocation":
      if (!decision) return <p className="text-ui text-ink-secondary">{step.detail}</p>;
      if (!decision.feasibility.allowed) return <p className="text-ui text-ink-secondary">The transaction wasn&apos;t allowed, so nothing was allocated.</p>;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Regime">{orDash(REGIME_NAMES[decision.regime] ?? decision.regime)}</Stat>
            <Stat label="Bridges used">{formatCount(decision.totals.bridgesUsed)}</Stat>
          </div>
          {decision.allocations.length > 0 ? <AllocationList allocations={decision.allocations} /> : <p className="text-ui text-ink-muted">The decision contains no allocations.</p>}
        </div>
      );
    case "execution":
      if (!decision) return <p className="text-ui text-ink-secondary">{step.detail}</p>;
      if (!decision.feasibility.allowed) return <p className="text-ui text-ink-secondary">Nothing was executed.</p>;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Executed"><span className="text-copper tabular-nums">{formatUsd(decision.totals.executedUsd)}</span></Stat>
            <Stat label="Requested amount">{formatUsd(detail.amountUsd)}</Stat>
            <Stat label="Unrouted"><span className="text-copper tabular-nums">{formatUsd(decision.totals.unroutedAmountBasedUsd)}</span></Stat>
            <Stat label="Completion">{formatPercent(decision.totals.completionRatio)}</Stat>
          </div>
          {decision.allocations.length > 0 ? <ExecutionList allocations={decision.allocations} totals={decision.totals} /> : null}
        </div>
      );
    default:
      return (
        <div className="space-y-4">
          <p className="text-ui text-ink-secondary">{OUTCOME_TEXT[detail.outcome]}</p>
          {detail.outcome === "failed" ? (
            <Rows
              items={[
                { term: "Code", detail: detail.failure?.code ? <code className="text-ink-body">{detail.failure.code}</code> : <Dash /> },
                { term: "Message", detail: orDash(detail.failure?.message) },
              ]}
            />
          ) : null}
          {detail.outcome === "rejected" ? <p className="text-ui text-ink-secondary">{decision?.feasibility.reason ?? <Dash />}</p> : null}
          {detail.outcome === "partial" && decision ? (
            <p className="text-ui text-ink-secondary">
              {formatPercent(decision.totals.completionRatio)} of the amount was executed; {formatUsd(decision.totals.unroutedAmountBasedUsd)} is unrouted. This is a routing result, not an error.
            </p>
          ) : null}
          <div>
            <p className="mb-2 text-meta font-medium text-ink-muted">Warnings</p>
            {!decision ? (
              <Dash />
            ) : decision.warnings.length === 0 ? (
              <p className="text-ui text-ink-muted">No warnings.</p>
            ) : (
              <ul className="space-y-2.5">
                {decision.warnings.map((w) => (
                  <li key={`${w.code}:${w.message}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-ui">
                    <code className="rounded-pill border border-line px-2.5 py-1 text-meta text-ink-secondary">{w.code}</code>
                    <span className="text-ink-body">{w.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      );
  }
}

function StageCard({ step, detail, reached, open, last, onToggle }: { step: Step; detail: TransactionDetailView; reached: boolean; open: boolean; last: boolean; onToggle: () => void }) {
  const uid = useId();
  const panelId = `${uid}-panel`;
  const btnId = `${uid}-btn`;
  return (
    <li className="td-stage relative pb-4 pl-[4.25rem]" data-reached={reached}>
      <span className="absolute left-0 top-3 z-10">
        <StatusMark step={step} />
      </span>
      <div className={cx("transition-colors duration-hover", last ? "" : "border-b", open ? "border-line" : "border-line-subtle")}>
        <h3>
          <button type="button" id={btnId} aria-expanded={open} aria-controls={panelId} onClick={onToggle} className="flex w-full items-center gap-4 rounded-card px-3 py-4 text-left transition-colors duration-hover hover:bg-surface-card">
            <span className="min-w-0 flex-1 space-y-1">
              <span className="eyebrow block">{step.title}</span>
              <span className={cx("block text-body-xs font-medium", step.state === "notReached" || step.state === "unknown" ? "text-ink-muted" : "text-ink-primary")}>
                {step.status || <OutcomeBadge outcome={detail.outcome} />}
              </span>
            </span>
            <Icon name="chevronDown" size={18} className="td-chevron shrink-0 text-ink-muted" />
          </button>
        </h3>
        <div id={panelId} role="region" aria-labelledby={btnId} className="td-acc" data-open={open} inert={!open}>
          <div>
            <div className="td-acc-inner border-t border-line-subtle px-3 pb-5 pt-4">
              <StageBody step={step} detail={detail} />
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

const reducedQuery = "(prefers-reduced-motion: reduce)";

/** The vertical lifecycle. Its line and its stages follow the scroll position; with reduced motion everything is shown at once. */
export function LifecycleTimeline({ detail }: { detail: TransactionDetailView }) {
  const steps = buildJourney(detail);
  // The stage that stopped or qualified the journey opens first, and so does the outcome.
  const initial = new Set(steps.filter((s) => s.key === "outcome" || s.state === "stopped" || s.state === "warning").map((s) => s.key));
  const [open, setOpen] = useState<Set<string>>(initial);
  const [reached, setReached] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const fill = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const ol = list.current;
    if (!ol) return;
    const reduced = window.matchMedia(reducedQuery).matches;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const items = Array.from(ol.children).filter((c): c is HTMLElement => c instanceof HTMLElement && c.tagName === "LI");
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const MARK = 32; // from a stage's top to the centre of its mark
      const total = last.offsetTop - first.offsetTop;
      ol.style.setProperty("--spine-top", `${first.offsetTop + MARK}px`);
      ol.style.setProperty("--spine-h", `${total}px`);
      const top = ol.getBoundingClientRect().top;
      // The reading line: about two thirds of the way down the window, sliding to the bottom edge as the page ends,
      // so the last stage can always be reached.
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      // A page that barely scrolls (or doesn't) has nothing further to scroll toward, so its line sits at the bottom at once.
      const frac = maxScroll < 160 ? 1 : Math.min(1, Math.max(0, window.scrollY / maxScroll));
      const line = reduced ? Number.POSITIVE_INFINITY : window.innerHeight * (0.62 + 0.38 * frac);
      const grown = Math.min(total, Math.max(0, line - (top + first.offsetTop + MARK)));
      if (fill.current) fill.current.style.height = `${reduced ? total : grown}px`;
      const count = items.filter((li) => line >= top + li.offsetTop + MARK - 6).length;
      setReached((prev) => (prev === count ? prev : count));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const ro = new ResizeObserver(schedule);
    ro.observe(ol);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ro.disconnect();
    };
  }, []);

  const allOpen = open.size === steps.length;
  const toggle = (key: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <Card aria-label="Lifecycle" as="section" className="p-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-body-sm font-medium text-ink-primary">Lifecycle</h2>
          <p className="text-ui text-ink-muted">Built from this transaction&apos;s stored record. The record has no per-step times, so none are shown.</p>
        </div>
        <Button
          type="button"
          onClick={() => setOpen(allOpen ? new Set() : new Set(steps.map((s) => s.key)))}
          variant="outline" size="sm" className="shrink-0"
        >
          {allOpen ? "Collapse all" : "Expand all"}
        </Button>
      </div>
      <ol ref={list} className="relative" style={{ "--spine-top": "2rem", "--spine-h": "0px" } as CSSProperties}>
        {/* The line: a faint track for the whole journey, and a lit part that grows with the scroll. */}
        <span aria-hidden="true" className="absolute left-[19.5px] w-px bg-line" style={{ top: "var(--spine-top)", height: "var(--spine-h)" }} />
        <span ref={fill} aria-hidden="true" className="absolute left-[19px] w-[2px] rounded-full bg-gradient-to-b from-signal to-iris" style={{ top: "var(--spine-top)", height: 0 }} />
        {steps.map((step, i) => (
          <StageCard key={step.key} step={step} detail={detail} reached={i < reached} open={open.has(step.key)} last={i === steps.length - 1} onToggle={() => toggle(step.key)} />
        ))}
      </ol>
    </Card>
  );
}
