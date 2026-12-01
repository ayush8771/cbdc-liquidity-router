import NumberFlow, { type Format } from "@number-flow/react";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Icon } from "../../components/ui/Icon";
import { Notice } from "../vendor/components/ui/Notice";
import { ProtoRail } from "../shared/ProtoNav";
import { SEGMENT_NAME, StackedBar, Swatch, type BarSegments, type SegmentKind } from "../vendor/features/dashboard/OutcomeBars";
import { compositionOf, corridorBreakdown, policyBreakdown, type Breakdown, type Composition } from "../vendor/features/dashboard/outcomes";
import { describeWindow, toWindow } from "../vendor/features/dashboard/dashboardQuery";
import { formatMean, formatMeanFeeCostPct, POLICY_TIER } from "../vendor/features/dashboard/PolicyMetricsTable";
import type { PolicySummary } from "../../features/dashboard/summaryTypes";
import { CORRIDORS } from "../../features/transactions/filters";
import { POLICY_NAMES, type Outcome, type PolicyKey } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { formatCorridor, formatCount, formatDateTime, formatPercent, formatUsd, shortId } from "../vendor/lib/format";
import { NO_LIQUIDITY_CARRY_OVER } from "../../lib/labels";
import { PREVIEW_TRANSACTIONS } from "../../preview/previewData";
import { queryPreviewDashboard } from "../../preview/previewDashboard";
import { Card, cardElevated } from "../shared/ui/card";
import { Button } from "../shared/ui/button";
import { Badge, MandatoryLabel, ProvenanceChip, OutcomeBadge, PolicyCell } from "../shared/ui/badge";

/*
 * DESIGN PROTOTYPE of the desktop dashboard, with motion. It replaces nothing: the real page is
 * src/pages/DashboardDesktop.tsx. Every number comes from queryPreviewDashboard() / compositionOf() (the app's own
 * preview data and derivations); the only arithmetic added is a share of a total the page already shows.
 * No router, no auth, no API client: it cannot make a request.
 *
 * Motion is CSS (see the <style> block in prototype-dashboard.html). The only script is small: one IntersectionObserver
 * per section so things animate once when they first come into view, a count-up, and the tilt/flip handlers.
 * prefers-reduced-motion shows the finished state at once, with no movement.
 */

// The Intl options behind formatCount / formatPercent in src/lib/format.ts, which NumberFlow takes directly.
const COUNT_FORMAT: Format = { maximumFractionDigits: 0 };
const PERCENT_FORMAT: Format = { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 };

const reducedQuery = "(prefers-reduced-motion: reduce)";
const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia(reducedQuery).matches;

/** True once the nearest <Reveal> has scrolled into view. Bars, rings and counts start from this, once. */
const InViewContext = createContext(false);

/** Fades and lifts its content in the first time it is visible. `i` staggers siblings by 70ms steps. */
function Reveal({ i = 0, className, children }: { i?: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return (
    <InViewContext.Provider value={seen}>
      <div ref={ref} data-reveal data-in={seen} className={className} style={{ "--i": i } as CSSProperties}>
        {children}
      </div>
    </InViewContext.Provider>
  );
}

/**
 * A figure that counts up to `value` once its section is in view, and glides from the shown value on a later
 * change (a filter). NumberFlow animates digit by digit and honours prefers-reduced-motion itself. `format`
 * takes Intl.NumberFormat options, so these are the same formatters as src/lib/format.ts.
 *
 * The counting copy is hidden from assistive technology, which reads the finished value instead: it is correct
 * from first paint, before the section has scrolled into view, and never reads a part-way number.
 */
function CountFigure({ value, format, className }: { value: number; format?: Format; className?: string }) {
  const active = useContext(InViewContext);
  return (
    <>
      <span className="sr-only">{new Intl.NumberFormat("en-US", format).format(value)}</span>
      <NumberFlow aria-hidden="true" value={active ? value : 0} locales="en-US" format={format} className={className} />
    </>
  );
}

/** The left rail, drawn statically so the prototype shows the dashboard in its real frame. */
function Rail() {
  return <ProtoRail active="/" />;
}

/** A ring showing a share in [0, 1]. It draws round from empty once in view; the figure is also printed as text. */
function Ring({ share, stroke }: { share: number; stroke: string }) {
  const active = useContext(InViewContext);
  const r = 26;
  const c = 2 * Math.PI * r;
  const s = active ? Math.min(1, Math.max(0, share)) : 0;
  return (
    <svg viewBox="0 0 64 64" className="h-[4.5rem] w-[4.5rem] -rotate-90" aria-hidden="true">
      <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-graphite" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={`${c * s} ${c}`}
        className={stroke}
        style={{ transition: "stroke-dasharray 900ms cubic-bezier(0.2, 0.8, 0.2, 1) 150ms" }}
      />
    </svg>
  );
}

function ShareRing({ share, caption, stroke }: { share: number; caption: string; stroke: string }) {
  return (
    // Below 1280px the four KPI cards are ~150px wide, too narrow for ring and caption side by side.
    <div className="flex flex-col items-start gap-2 xl:flex-row xl:items-center xl:gap-4">
      <div className="relative shrink-0">
        <Ring share={share} stroke={stroke} />
        <CountFigure
          value={share}
          format={PERCENT_FORMAT}
          className="absolute inset-0 flex items-center justify-center text-meta font-semibold tabular-nums text-ink-primary"
        />
      </div>
      <p className="min-w-0 text-ui text-ink-secondary">{caption}</p>
    </div>
  );
}

/** Label, then value: a small definition list for the back of a KPI card. Everything in it is already on the page. */
function BackRows({ rows }: { rows: { term: string; detail: ReactNode }[] }) {
  return (
    <dl className="space-y-3">
      {rows.map((r) => (
        <div key={r.term}>
          <dt className="text-meta font-medium text-ink-muted">{r.term}</dt>
          <dd className="mt-0.5 text-ui text-ink-body">{r.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

type KpiProps = {
  label: string;
  value: number;
  /** Shown on the front, under the figure: the contract's own definition. */
  definition: string;
  accent: string;
  icon: "route" | "check" | "alert" | "info";
  /** A ring and its caption, or the composition bar for the first card. */
  visual: ReactNode;
  back: ReactNode;
  startFlipped: boolean;
};

/**
 * A KPI card with two faces. Pointer: a gentle tilt that follows the mouse (mouse only, off for reduced motion).
 * Flip: the "Details" button (keyboard and screen readers), a click on the card, or Escape to return. The face that is
 * not showing is `inert`, so focus and assistive technology only ever see one face.
 */
function Kpi({ label, value, definition, accent, icon, visual, back, startFlipped }: KpiProps) {
  const [flipped, setFlipped] = useState(startFlipped);
  const host = useRef<HTMLDivElement>(null);
  const tilt = useRef<HTMLDivElement>(null);
  const frontBtn = useRef<HTMLButtonElement>(null);
  const backBtn = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"front" | "back" | null>(null);

  const flip = (to: boolean) => {
    focusNext.current = to ? "back" : "front";
    setFlipped(to);
  };

  // After a flip, keep keyboard focus on the matching control of the face now showing.
  useEffect(() => {
    const where = focusNext.current;
    focusNext.current = null;
    if (where === "back") backBtn.current?.focus();
    else if (where === "front") frontBtn.current?.focus();
  }, [flipped]);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = tilt.current;
    const box = host.current;
    if (!el || !box || e.pointerType !== "mouse" || prefersReducedMotion()) return;
    const r = box.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--ry", `${((x - 0.5) * 7).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${((0.5 - y) * 5).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    el.dataset.active = "true";
  };
  const onLeave = () => {
    const el = tilt.current;
    if (!el) return;
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--rx", "0deg");
    delete el.dataset.active;
  };

  // No box per figure: the accent hairline above each column separates them, so the row reads as one
  // ledger strip rather than four cards. The back face keeps its border, since it floats over the page.
  const face = "relative overflow-hidden rounded-card p-6";
  const toggle =
    "absolute right-4 top-4 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full border border-line text-ink-muted transition-colors duration-hover hover:border-signal/60 hover:text-signal";

  return (
    <div
      ref={host}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onKeyDown={(e) => {
        if (e.key === "Escape" && flipped) flip(false);
      }}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest("button")) flip(!flipped);
      }}
      className="h-full cursor-pointer"
    >
      <div ref={tilt} className="pd-tilt h-full">
        <div className="pd-flip h-full" data-flipped={flipped}>
          {/* Front */}
          <div className={cx(face, "pd-face pd-face-front flex flex-col")} inert={flipped}>
            <span aria-hidden="true" className={cx("absolute inset-x-0 top-0 h-px bg-gradient-to-r to-transparent", accent)} />
            <span aria-hidden="true" className="pd-spec pointer-events-none absolute inset-0" />
            <button ref={frontBtn} type="button" aria-expanded={flipped} title="Show the definition" className={toggle} onClick={() => flip(true)}>
              <Icon name="info" size={14} />
              <span className="sr-only">Details for {label}</span>
            </button>
            <div className="flex items-center gap-2 pr-10 text-eyebrow font-semibold text-ink-muted">
              <Icon name={icon} size={16} />
              {label}
            </div>
            <p className="font-serif-display mt-4 text-heading-sm leading-none text-ink-primary">
              <CountFigure value={value} format={COUNT_FORMAT} />
            </p>
            <p className="mt-3 min-h-[2.5rem] text-meta text-ink-muted">{definition}</p>
            <div className="mt-5 border-t border-line-subtle pt-4">{visual}</div>
          </div>

          {/* Back: the definition and what the figure is counted against. Nothing here is new data. */}
          <div className={cx(face, "pd-face pd-face-back border border-line-subtle bg-surface-panel")} inert={!flipped}>
            <span aria-hidden="true" className={cx("absolute inset-x-0 top-0 h-px bg-gradient-to-r to-transparent", accent)} />
            <button ref={backBtn} type="button" title="Back to the figure" className={toggle} onClick={() => flip(false)}>
              <Icon name="arrowRight" size={14} className="rotate-180" />
              <span className="sr-only">Back to {label}</span>
            </button>
            <div className="flex items-center gap-2 pr-10 text-eyebrow font-semibold text-ink-muted">
              <Icon name={icon} size={16} />
              {label}
            </div>
            <div className="mt-5">{back}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

type Seg = { kind: SegmentKind; label: string; value: number; /** The step this part carries on into. */ to?: number };

/** One step of the flow: a bar whose length is its share of all transactions, and each part named beneath it. */
function Tier({ step, title, total, scale, parentName, segs, last }: { step: number; title: string; total: number; scale: number; parentName: string; segs: Seg[]; last: boolean }) {
  const segments: BarSegments = segs.map((s) => ({ kind: s.kind, value: s.value }));
  return (
    <li className="relative grid grid-cols-[2rem_1fr] gap-4" style={{ "--d": step - 1 } as CSSProperties}>
      <div className="relative flex flex-col items-center">
        <span className="z-10 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-panel text-meta font-semibold tabular-nums text-ink-primary">
          {step}
        </span>
        {last ? null : <span aria-hidden="true" className="pd-draw mt-1 w-px flex-1 bg-gradient-to-b from-signal/60 to-line" />}
      </div>
      <div className={cx("space-y-3", last ? "pb-0" : "pb-7")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-ui font-semibold text-ink-primary">{title}</h3>
          <p className="text-ui text-ink-muted">
            <CountFigure value={total} format={COUNT_FORMAT} className="font-serif-display text-title text-ink-primary tabular-nums" />{" "}
            {total === 1 ? "transaction" : "transactions"}
          </p>
        </div>
        <div className="pd-wipe pd-sheen" role="img" aria-label={`${title}: ${segs.map((s) => `${s.label} ${formatCount(s.value)}`).join(", ")}.`}>
          <StackedBar total={total} max={scale} segments={segments} />
        </div>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-2">
          {segs.map((s) => (
            <li key={s.kind} className="flex flex-wrap items-baseline gap-x-2 text-ui">
              <span className="translate-y-px">
                <Swatch kind={s.kind} />
              </span>
              <span className="text-ink-secondary">{s.label}</span>
              <span className="font-medium tabular-nums text-ink-primary">{formatCount(s.value)}</span>
              <span className="text-meta text-ink-muted">
                {total > 0 ? formatPercent(s.value / total) : "—"} of {parentName}
              </span>
              {/* Direction in words, not only colour: this part is what the next step is made of. */}
              {s.to ? <span className="text-meta font-medium text-signal">→ step {s.to}</span> : null}
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

function OutcomeFlow({ c, routed }: { c: Composition; routed: number }) {
  const third: Seg[] =
    c.completed !== null && c.partial !== null
      ? [
          { kind: "completed", label: SEGMENT_NAME.completed, value: c.completed },
          { kind: "partial", label: SEGMENT_NAME.partial, value: c.partial },
        ]
      : [{ kind: "allowed", label: SEGMENT_NAME.allowed, value: c.allowed }];
  return (
    <ol className="space-y-0">
      <Tier
        step={1}
        title="Every transaction in the window"
        total={c.transactions}
        scale={c.transactions}
        parentName="all"
        segs={[
          { kind: "allowed", label: "Routed", value: routed, to: 2 },
          { kind: "failed", label: SEGMENT_NAME.failed, value: c.failed },
        ]}
        last={false}
      />
      <Tier
        step={2}
        title="Routed: a decision was returned"
        total={routed}
        scale={c.transactions}
        parentName="routed"
        segs={[
          { kind: "allowed", label: "Allowed by the rules", value: c.allowed, to: 3 },
          { kind: "notAllowed", label: SEGMENT_NAME.notAllowed, value: c.notAllowed },
        ]}
        last={false}
      />
      <Tier step={3} title="Allowed: how they ended" total={c.allowed} scale={c.transactions} parentName="allowed" segs={third} last />
    </ol>
  );
}

const segmentsOf = (b: Breakdown, restKind: SegmentKind): BarSegments => {
  if (b.completed !== null && b.partial !== null && b.rest !== null) {
    return [
      { kind: "completed", value: b.completed },
      { kind: "partial", value: b.partial },
      { kind: restKind, value: b.rest },
    ];
  }
  if (b.rest !== null) {
    return [
      { kind: "allowed", value: b.allowed },
      { kind: restKind, value: b.rest },
    ];
  }
  return [{ kind: "allowed", value: b.total }];
};

const splitText = (b: Breakdown, restName: string) => {
  const parts = b.completed !== null && b.partial !== null ? [`${formatCount(b.completed)} completed`, `${formatCount(b.partial)} partial`] : [`${formatCount(b.allowed)} allowed`];
  if (b.rest !== null) parts.push(`${formatCount(b.rest)} ${restName}`);
  return parts.join(" · ");
};

/** Completion rate = completed ÷ allowed routed. One shared 0–100% axis, so rows compare directly. */
function RateRow({ name, rate, allowed, d }: { name: ReactNode; rate: number | null; allowed: number; d: number }) {
  return (
    <div className="space-y-1.5" style={{ "--d": d } as CSSProperties}>
      <div className="flex items-baseline justify-between gap-3 text-ui">
        <span className="min-w-0 text-ink-body">{name}</span>
        <span className="shrink-0 font-semibold tabular-nums text-ink-primary">{rate === null ? "No eligible decisions" : formatPercent(rate)}</span>
      </div>
      <div
        role="meter"
        aria-label="Completion rate"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={rate ?? 0}
        aria-valuetext={rate === null ? "No eligible decisions" : formatPercent(rate)}
        className="relative h-1.5 w-full overflow-hidden rounded-pill bg-surface-floating"
      >
        <div className="pd-fill h-full w-full rounded-pill bg-signal" style={{ width: `${(rate ?? 0) * 100}%` }} />
      </div>
      <p className="text-meta text-ink-muted">of {formatCount(allowed)} allowed routed</p>
    </div>
  );
}

type LedgerRow = {
  key: string;
  name: ReactNode;
  breakdown: Breakdown;
  completionRate: number | null;
  restName: string;
  restKind: SegmentKind;
  sub?: ReactNode;
};

// From 1280px the split bar has its own wide column; below that it drops under its row at full width, so it is never squeezed.
const LEDGER_GRID =
  "grid grid-cols-[minmax(8rem,1fr)_4.5rem_6.5rem_6.5rem] items-center gap-x-5 xl:grid-cols-[minmax(9rem,1.1fr)_minmax(14rem,2.6fr)_4.5rem_6.5rem_6.5rem]";

function Ledger({ columns, rows, caption }: { columns: [string, string]; rows: LedgerRow[]; caption: string }) {
  const max = Math.max(1, ...rows.map((r) => r.breakdown.total));
  return (
    <div role="table" aria-label={caption}>
      <div role="row" className={cx(LEDGER_GRID, "-mx-3 border-b border-line px-3 pb-3 text-meta font-medium text-ink-muted")}>
        <span role="columnheader">{caption.split(" ")[0]}</span>
        <span role="columnheader" className="hidden xl:block order-none">Outcome split</span>
        <span role="columnheader" className="text-right">{columns[0]}</span>
        <span role="columnheader" className="text-right">{columns[1]}</span>
        <span role="columnheader" className="text-right">Completion rate</span>
      </div>
      {rows.map((r, idx) => (
        <div key={r.key} className="pd-row -mx-3 border-b border-line-subtle px-3 py-4" style={{ "--d": idx } as CSSProperties}>
          <div role="row" className={LEDGER_GRID}>
            <span role="cell" className="min-w-0 text-ui font-medium text-ink-body">{r.name}</span>
            <span role="cell" className="order-last col-span-full space-y-1.5 pt-3 xl:order-none xl:col-span-1 xl:pt-0">
              <span className="pd-wipe pd-sheen block">
                <StackedBar total={r.breakdown.total} max={max} segments={segmentsOf(r.breakdown, r.restKind)} />
              </span>
              <span className="block text-meta text-ink-muted">{splitText(r.breakdown, r.restName)}</span>
            </span>
            <span role="cell" className="text-right font-serif-display text-title tabular-nums text-ink-primary">{formatCount(r.breakdown.total)}</span>
            <span role="cell" className="text-right text-ui tabular-nums text-ink-body">{formatCount(r.breakdown.allowed)}</span>
            <span role="cell" className="text-right text-ui font-semibold tabular-nums text-ink-primary">
              {r.completionRate === null ? <span className="text-ink-muted">—<span className="sr-only">Not available</span></span> : formatPercent(r.completionRate)}
            </span>
          </div>
          {r.sub ? <div className="mt-3">{r.sub}</div> : null}
        </div>
      ))}
    </div>
  );
}

/** The four policy means. The preview data has none, so each reads "—"; nothing is estimated. */
function Means({ p }: { p: PolicySummary }) {
  const cell = (label: string, value: string | null) => (
    <span className="inline-flex items-baseline gap-1.5 rounded-[4px] border border-line-subtle bg-surface-panel/50 px-2 py-1 text-meta text-ink-muted">
      {label}
      <span className="tabular-nums text-ink-secondary">
        {value ?? (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">Not available</span>
          </>
        )}
      </span>
    </span>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {cell("Mean fee cost", formatMeanFeeCostPct(p.meanFeeCostPct))}
      {cell("Mean reward", formatMean(p.meanRewardAmountBased))}
      {cell("Mean latency", formatMean(p.meanLatencyTerm))}
      {cell("Mean risk", formatMean(p.meanRiskTerm))}
    </div>
  );
}

function SectionCard({ title, description, actions, children, className }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card as="section" aria-label={title} className={cx("p-6", className)}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-body-sm font-medium text-ink-primary">{title}</h2>
          {description ? <p className="text-ui text-ink-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </Card>
  );
}

const field =
  "w-full rounded-pill border border-line-control bg-surface-panel px-4 py-2 text-ui text-ink-body transition-colors duration-hover hover:border-line-strong focus-visible:border-signal focus-within:border-signal focus-within:ring-2 focus-within:ring-signal focus-within:ring-offset-2 focus-within:ring-offset-obsidian";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="text-meta font-medium text-ink-muted">{label}</span>
      {children}
    </label>
  );
}

/** The outcome rail on the left edge of each recent-transactions row. */
const RAIL: Record<Outcome, string> = {
  completed: "bg-status-success",
  partial: "bg-status-warning",
  rejected: "bg-iris",
  failed: "bg-status-danger",
};

export function ProtoDashboard() {
  const [corridor, setCorridor] = useState("");
  const [policy, setPolicy] = useState<PolicyKey | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // ?flip=all opens every KPI card on its back (used to review that face without clicking).
  const startFlipped = useMemo(() => new URLSearchParams(window.location.search).get("flip") === "all", []);

  const window_ = useMemo(() => toWindow({ from: from || undefined, to: to || undefined }), [from, to]);
  const summary = useMemo(
    () => queryPreviewDashboard({ corridor: corridor || undefined, policy: policy || undefined, window: window_ }),
    [corridor, policy, window_],
  );
  const comp = compositionOf(summary);
  const t = summary.totals;
  const filtered = Boolean(corridor || policy || from || to);
  const completedShare = comp && comp.completed !== null ? comp.completed / comp.transactions : null;
  const recent = PREVIEW_TRANSACTIONS.slice(0, 5);

  return (
    <div className="min-h-screen">
      <div className="border-b border-status-warning/30 bg-status-warning/[0.06] px-4 py-1.5 text-center text-meta font-medium text-status-warning">
        <Icon name="alert" size={12} className="mr-1.5 inline -translate-y-px" />
        Development authentication — not secure
      </div>
      <div className="border-b border-line-subtle bg-surface-panel/60 px-4 py-1.5 text-center text-meta text-ink-secondary">
        Design prototype · local preview data only · not connected to the app or to any API
      </div>

      <div className="flex">
        <Rail />
        <main className="min-w-0 flex-1 px-8 py-8 xl:px-10">
          <div className="mx-auto max-w-[min(1680px,100%)] space-y-8">
            {/* 1 — Header: identity on the left, the one headline figure on the right (from 1024px), labels beneath. */}
            <Reveal>
              <Card as="header" className="relative overflow-hidden">
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-line-subtle" />
                <div className="relative grid gap-6 px-8 py-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
                  <div className="min-w-0 space-y-4">
                    <p className="eyebrow text-signal">Overview</p>
                    <h1 className="font-serif-display text-heading-sm text-ink-primary">Dashboard</h1>
                    <p className="max-w-xl text-body-sm font-light text-ink-muted">Aggregates over stored routing decisions, by policy and corridor.</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <MandatoryLabel kind="placeholderWeights" />
                      <ProvenanceChip prefix="Source" label="Preview data" caution />
                      <Badge variant="plain" className="border-line bg-surface-panel/40 text-ink-secondary">
                        <span className="h-1.5 w-1.5 rounded-full bg-steel" aria-hidden="true" />
                        Not connected
                      </Badge>
                    </div>
                  </div>
                  {completedShare !== null && comp ? (
                    /* The one headline figure on the page: unboxed, at display size, in champagne. */
                    <div className="flex items-center gap-5 lg:max-w-[24rem]">
                      <div className="relative shrink-0">
                        <Ring share={completedShare} stroke="stroke-signal" />
                        <Icon name="check" size={20} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-signal" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-serif-display text-heading leading-none text-copper">
                          <CountFigure value={completedShare} format={PERCENT_FORMAT} />
                        </p>
                        <p className="mt-3 text-ui text-ink-secondary">Completed, of all transactions</p>
                        <p className="text-meta text-ink-muted">
                          {formatCount(comp.completed ?? 0)} of {formatCount(comp.transactions)} · not the completion rate
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>
              </Card>
            </Reveal>

            {/* 2 — Filters: one slim bar, with the effective window at its end. */}
            <Reveal i={1}>
              <section aria-label="Filters" className={cardElevated("px-5 py-4")}>
                <div className="grid grid-cols-2 items-end gap-4 xl:grid-cols-[1fr_1fr_1fr_1fr_auto]">
                  <Field label="Corridor">
                    <select className={field} value={corridor} onChange={(e) => setCorridor(e.target.value)}>
                      <option value="">All corridors</option>
                      {CORRIDORS.map((c) => (
                        <option key={c} value={c}>
                          {formatCorridor(c)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Policy">
                    <select className={field} value={policy} onChange={(e) => setPolicy(e.target.value as PolicyKey | "")}>
                      <option value="">All policies</option>
                      {(Object.keys(POLICY_NAMES) as PolicyKey[]).map((p) => (
                        <option key={p} value={p}>
                          {POLICY_NAMES[p]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="From (included)">
                    <input type="date" className={field} value={from} onChange={(e) => setFrom(e.target.value)} />
                  </Field>
                  <Field label="To (not included)">
                    <input type="date" className={field} value={to} onChange={(e) => setTo(e.target.value)} />
                  </Field>
                  <div className="col-span-2 flex items-center gap-3 xl:col-span-1 xl:justify-end">
                    {filtered ? (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setCorridor("");
                          setPolicy("");
                          setFrom("");
                          setTo("");
                        }}
                      >
                        Clear filters
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-3 text-meta text-ink-muted">
                  <p>Dates are UTC midnight. Leave both empty for all time.</p>
                  <p className="inline-flex items-center gap-1.5 rounded-pill border border-line-subtle bg-surface-void/40 px-3 py-1 text-ui text-ink-secondary">
                    <span className="text-ink-muted">Window:</span>
                    {describeWindow(summary.window)}
                  </p>
                </div>
              </section>
            </Reveal>

            {t.transactions === 0 || comp === null ? (
              <Card className="p-10 text-center">
                <p className="text-body-sm font-medium text-ink-primary">No transactions in this window</p>
                <p className="mt-1 text-ui text-ink-muted">Try a wider date range or fewer filters.</p>
              </Card>
            ) : (
              <>
                {/* 3 — KPI cards: staggered entrance, counting figures and rings, tilt, and a flip to the definition. */}
                <section aria-label="Totals" className="grid grid-cols-2 gap-5 lg:grid-cols-4 xl:grid-cols-5">
                  <Reveal i={2} className="h-full xl:col-span-2">
                    <Kpi
                      label="Transactions"
                      value={t.transactions}
                      definition="All stored transactions."
                      accent="from-signal/80"
                      icon="route"
                      startFlipped={startFlipped}
                      visual={
                        <div className="space-y-2">
                          <div className="pd-wipe pd-sheen" role="img" aria-label={`How they ended: completed ${comp.completed ?? "n/a"}, not allowed ${comp.notAllowed}, call failed ${comp.failed}`}>
                            <StackedBar
                              total={comp.transactions}
                              max={comp.transactions}
                              segments={[
                                ...(comp.completed !== null && comp.partial !== null
                                  ? ([
                                      { kind: "completed", value: comp.completed },
                                      { kind: "partial", value: comp.partial },
                                    ] as BarSegments)
                                  : ([{ kind: "allowed", value: comp.allowed }] as BarSegments)),
                                { kind: "notAllowed", value: comp.notAllowed },
                                { kind: "failed", value: comp.failed },
                              ]}
                            />
                          </div>
                          <p className="text-meta text-ink-muted">How they ended, detailed below</p>
                        </div>
                      }
                      back={
                        <BackRows
                          rows={[
                            { term: "Definition", detail: "All stored transactions." },
                            { term: "Window", detail: describeWindow(summary.window) },
                            {
                              term: "How they ended",
                              detail:
                                comp.completed !== null && comp.partial !== null
                                  ? `${formatCount(comp.completed)} completed · ${formatCount(comp.partial)} partial · ${formatCount(comp.notAllowed)} not allowed · ${formatCount(comp.failed)} call failed`
                                  : `${formatCount(comp.allowed)} allowed · ${formatCount(comp.notAllowed)} not allowed · ${formatCount(comp.failed)} call failed`,
                            },
                          ]}
                        />
                      }
                    />
                  </Reveal>
                  <Reveal i={3} className="h-full">
                    <Kpi
                      label="Routed"
                      value={t.routed}
                      definition="A routing decision was returned, including rejections."
                      accent="from-signal/80"
                      icon="check"
                      startFlipped={startFlipped}
                      visual={<ShareRing share={t.routed / t.transactions} caption="of transactions" stroke="stroke-signal" />}
                      back={
                        <BackRows
                          rows={[
                            { term: "Definition", detail: "A routing decision was returned, including rejections." },
                            { term: "Counted against", detail: `${formatCount(t.routed)} of ${formatCount(t.transactions)} transactions` },
                            { term: "Made up of", detail: `${formatCount(comp.allowed)} allowed + ${formatCount(comp.notAllowed)} not allowed` },
                          ]}
                        />
                      }
                    />
                  </Reveal>
                  <Reveal i={4} className="h-full">
                    <Kpi
                      label="Failed"
                      value={t.failed}
                      definition="The routing call failed after validation."
                      accent="from-status-danger/80"
                      icon="alert"
                      startFlipped={startFlipped}
                      visual={<ShareRing share={t.failed / t.transactions} caption="of transactions" stroke="stroke-status-danger" />}
                      back={
                        <BackRows
                          rows={[
                            { term: "Definition", detail: "The routing call failed after validation." },
                            { term: "Counted against", detail: `${formatCount(t.failed)} of ${formatCount(t.transactions)} transactions` },
                            { term: "Note", detail: "A failed transaction has no corridor, so it is in no corridor row." },
                          ]}
                        />
                      }
                    />
                  </Reveal>
                  <Reveal i={5} className="h-full">
                    <Kpi
                      label="Rejected"
                      value={t.rejectedByFeasibility}
                      definition="Routed, but not allowed by the rules."
                      accent="from-iris/80"
                      icon="info"
                      startFlipped={startFlipped}
                      visual={
                        t.routed > 0 ? <ShareRing share={t.rejectedByFeasibility / t.routed} caption="of routed" stroke="stroke-iris" /> : <p className="text-ui text-ink-muted">No routed transactions</p>
                      }
                      back={
                        <BackRows
                          rows={[
                            { term: "Definition", detail: "Routed, but not allowed by the rules." },
                            { term: "Counted against", detail: `${formatCount(t.rejectedByFeasibility)} of ${formatCount(t.routed)} routed` },
                            { term: "Note", detail: "A rejection is a valid routing result, not an error." },
                          ]}
                        />
                      }
                    />
                  </Reveal>
                </section>

                {/* 4 — How transactions ended, as a flow, next to the completion rates on one shared axis. */}
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                  <Reveal className="xl:col-span-7">
                    <SectionCard
                      title="Outcome flow"
                      description="How the transactions in this window ended, step by step. Each bar is drawn on the same scale as step 1."
                      className="h-full"
                    >
                      <OutcomeFlow c={comp} routed={t.routed} />
                      {comp.completed !== null ? (
                        <p className="mt-6 border-t border-line-subtle pt-4 text-meta text-ink-muted">
                          Completed and partial are worked out from each policy&apos;s completion rate and its allowed decisions.
                        </p>
                      ) : null}
                    </SectionCard>
                  </Reveal>

                  <Reveal i={1} className="xl:col-span-5">
                    <SectionCard title="Completion rate" description="Completed ÷ allowed routed. One 0–100% axis for every row." className="h-full">
                      <div className="space-y-6">
                        <div className="space-y-4">
                          <p className="eyebrow">By corridor</p>
                          {summary.byCorridor.map((c, idx) => (
                            <RateRow key={c.corridor} d={idx} name={formatCorridor(c.corridor)} rate={c.completionRate} allowed={c.allowedRouted} />
                          ))}
                        </div>
                        <div className="space-y-4 border-t border-line-subtle pt-5">
                          <p className="eyebrow">By policy</p>
                          {summary.byPolicy.map((p, idx) => (
                            <RateRow
                              key={p.policy}
                              d={idx + summary.byCorridor.length}
                              name={<PolicyCell policy={p.policy} tier={POLICY_TIER[p.policy] ?? null} />}
                              rate={p.completionRate}
                              allowed={p.allowedRouted}
                            />
                          ))}
                        </div>
                      </div>
                    </SectionCard>
                  </Reveal>
                </div>

                {/* 5 — Analytics ledgers: one row per corridor or policy, split bar and the contract's denominators. */}
                <Reveal>
                  <SectionCard title="Activity by corridor" description="Routed transactions per corridor. Failed transactions have no corridor.">
                    <Ledger
                      caption="Corridor ledger"
                      columns={["Routed", "Allowed routed"]}
                      rows={summary.byCorridor.map((c) => ({
                        key: c.corridor,
                        name: formatCorridor(c.corridor),
                        breakdown: corridorBreakdown(c),
                        completionRate: c.completionRate,
                        restName: "not allowed",
                        restKind: "notAllowed",
                      }))}
                    />
                  </SectionCard>
                </Reveal>

                <Reveal>
                  <SectionCard
                    title="Activity by policy"
                    description="Requests per policy, failed and rejected ones included."
                    actions={<MandatoryLabel kind="placeholderWeights" />}
                  >
                    <Ledger
                      caption="Policy ledger"
                      columns={["Requests", "Allowed routed"]}
                      rows={summary.byPolicy.map((p) => ({
                        key: p.policy,
                        name: <PolicyCell policy={p.policy} tier={POLICY_TIER[p.policy] ?? null} />,
                        breakdown: policyBreakdown(p),
                        completionRate: p.completionRate,
                        restName: "not allowed or call failed",
                        restKind: "notAllowed",
                        sub: <Means p={p} />,
                      }))}
                    />
                    <div className="mt-5 space-y-2 border-t border-line-subtle pt-4 text-meta text-ink-muted">
                      <p>
                        <strong className="font-medium text-ink-secondary">Requests</strong> counts every transaction that asked for the policy, failed and rejected ones included.{" "}
                        <strong className="font-medium text-ink-secondary">Allowed routed</strong> counts routed decisions the feasibility rules allowed: it is the denominator of the completion rate and of every mean.
                      </p>
                      <p>
                        A dash means the value isn&apos;t available. The preview data has no fee cost, reward, latency or risk values, so those stay empty here. Reward, latency and risk use placeholder weights: the table is not a ranking.
                      </p>
                    </div>
                  </SectionCard>
                </Reveal>
              </>
            )}

            {/* 6 — Recent transactions: an outcome rail that grows into place, a monospace ID, the amount in champagne. */}
            <Reveal>
              <SectionCard
                title="Recent transactions"
                description="The newest transactions overall, from the transaction history. The filters above apply to the summary only."
                actions={
                  <a href="/prototype-history.html" className="inline-flex items-center gap-1.5 rounded-pill border border-signal/50 px-4 py-1.5 text-ui font-medium text-ink-primary hover:bg-signal/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal">
                    View all <Icon name="arrowRight" size={14} />
                  </a>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <caption className="sr-only">Recent transactions</caption>
                    <thead>
                      <tr className="border-b border-line text-meta font-medium text-ink-muted">
                        <th scope="col" className="py-3 pl-4 pr-2">Transaction</th>
                        <th scope="col" className="px-2 py-3">Corridor</th>
                        <th scope="col" className="px-2 py-3 text-right">Amount</th>
                        <th scope="col" className="px-2 py-3">Status</th>
                        <th scope="col" className="px-2 py-3">Policy</th>
                        <th scope="col" className="px-2 py-3">Created</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((r, idx) => (
                        <tr key={r.id} className="pd-tr border-b border-line-subtle transition-colors duration-hover hover:bg-signal/[0.04]" style={{ "--d": idx } as CSSProperties}>
                          <td className="relative py-4 pl-4 pr-2">
                            <span aria-hidden="true" className={cx("pd-rail", RAIL[r.outcome])} />
                            <a href={`/prototype-transaction-details.html?id=${r.id}`} className="rounded-[4px] bg-surface-panel px-2 py-1 font-mono text-meta text-ink-secondary hover:text-signal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal" title={r.id}>
                              {shortId(r.id)}
                              <span className="sr-only"> — open transaction details</span>
                            </a>
                          </td>
                          <td className="whitespace-nowrap px-2 py-4 text-ui text-ink-body">
                            {r.corridor ? formatCorridor(r.corridor) : (
                              <span className="text-ink-muted">
                                <span aria-hidden="true">—</span>
                                <span className="sr-only">Not confirmed</span>
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-4 text-right text-ui font-medium tabular-nums text-copper">{formatUsd(r.amountUsd)}</td>
                          <td className="px-2 py-4"><OutcomeBadge outcome={r.outcome} /></td>
                          <td className="px-2 py-4 text-ui"><PolicyCell policy={r.policy} tier={r.policyTier} /></td>
                          <td className="whitespace-nowrap px-2 py-4 text-ui text-ink-secondary tabular-nums">{formatDateTime(r.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SectionCard>
            </Reveal>

            <Reveal>
              <Notice>{NO_LIQUIDITY_CARRY_OVER}</Notice>
            </Reveal>
            <p className="text-meta text-ink-muted">
              <span className="font-medium text-ink-secondary">Note: </span>
              {summary.note}
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
