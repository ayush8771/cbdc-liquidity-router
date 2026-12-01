import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { FormField } from "../vendor/components/ui/FormField";
import { Icon } from "../../components/ui/Icon";
import { Input } from "../vendor/components/ui/Input";
import { Select } from "../vendor/components/ui/Select";
import { ProtoRail } from "../shared/ProtoNav";
import { readMonitorParams, updateMonitorParams, type MonitorProblems } from "../../features/bridges/monitorQuery";
import { dateProblem, latestEligibleDate } from "../../features/bridges/stateApi";
import { MODE_NAMES, type MonitorMode } from "../../features/bridges/types";
import { CORRIDORS } from "../../features/transactions/filters";
import { cx } from "../../lib/cx";
import { formatCorridor, formatDate } from "../vendor/lib/format";
import { CorridorPanel, Kind } from "./CorridorPanel";
import { StateAvailability } from "./StateAvailability";
import { CALENDAR, FIXTURE_CORRIDOR, FIXTURE_DATE, FIXTURE_SCENARIO_ID, NETWORK, SCENARIOS, SCENARIOS_NOTE, scenarioName, stateFor } from "./data";
import { Card, cardElevated } from "../shared/ui/card";
import { Badge, MandatoryLabel, ProvenanceChip } from "../shared/ui/badge";

/*
 * DESIGN PROTOTYPE of the desktop Bridge monitor. It replaces nothing: the real page is src/pages/BridgeMonitorPage.tsx.
 *
 * The app's own, imported unchanged: the selection rules (readMonitorParams / updateMonitorParams: corridor, mode, date and
 * scenario live in the address; an unusable value is reported, never replaced), the calendar rules (dateProblem,
 * latestEligibleDate), the state mapping (mapState) and the labels. The data is the project's shared contract fixtures.
 *
 * What the data model does NOT have, and so the prototype does not show: availability, health, status, alerts, live
 * balances. They appear as "Not provided". State exists in the fixtures for one corridor on one date; everything else says so.
 */

type Patch = Partial<Record<"corridor" | "mode" | "date" | "scenarioId", string | undefined>>;

function useAddress(): [URLSearchParams, (next: URLSearchParams) => void] {
  const [search, setSearch] = useState(() => window.location.search);
  useEffect(() => {
    const on = () => setSearch(window.location.search);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const set = (next: URLSearchParams) => {
    const qs = next.toString();
    window.history.pushState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    setSearch(qs ? `?${qs}` : "");
  };
  return [params, set];
}

function Rail() {
  return <ProtoRail active="/bridges" />;
}

function ChipGroup({ legend, name, value, options, onChange, error }: { legend: string; name: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; error?: string }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-ui font-semibold text-ink-body">{legend}</legend>
      <div role="radiogroup" aria-label={legend} className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <label key={o.value || "all"} className={cx("bm-chip cursor-pointer rounded-pill border px-3.5 py-1.5 text-ui font-medium focus-within:ring-2 focus-within:ring-signal focus-within:ring-offset-2 focus-within:ring-offset-obsidian", on ? "border-signal bg-signal/10 text-ink-primary" : "border-line-control text-ink-secondary hover:border-line-strong hover:text-ink-primary")}>
              <input type="radio" name={name} value={o.value} checked={on} onChange={() => onChange(o.value)} className="sr-only" />
              {o.label}
            </label>
          );
        })}
      </div>
      {error ? (
        <p className="flex items-start gap-1.5 px-1 text-ui text-status-danger">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
}

const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/** The data calendar: the range, the three splits and the excluded ranges, with the selected date on it. */
function CalendarStrip({ date }: { date: string }) {
  const start = day(CALENDAR.start);
  const total = day(CALENDAR.end) - start;
  const pos = (d: string) => `${((day(d) - start) / total) * 100}%`;
  const wide = (a: string, b: string) => `${((day(b) - day(a) + 1) / total) * 100}%`;
  const inRange = date >= CALENDAR.start && date <= CALENDAR.end;
  const splits = (Object.keys(CALENDAR.splits) as (keyof typeof CALENDAR.splits)[]).map((k) => ({ key: k, ...CALENDAR.splits[k] }));
  return (
    <Card aria-label="Data calendar" as="section" className="p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-body-xs font-medium text-ink-primary">Data calendar</h2>
        <p className="text-meta text-ink-muted">{formatDate(CALENDAR.start)} to {formatDate(CALENDAR.end)}</p>
      </div>
      {/* overflow-x-clip, not hidden: the marker track is full width and translated, so its right edge
          runs past the calendar. `clip` contains it without making a scroll container or cutting the
          pill, which sits in the top padding. */}
      <div className="relative overflow-x-clip pt-7">
        {inRange ? (
          /* Full-width track translated by a percentage of itself, so the marker moves on transform
             instead of `left`, which would relay out the calendar on every frame. */
          <span className="bm-marker pointer-events-none absolute inset-x-0 top-0 z-10" style={{ "--pos": pos(date) } as CSSProperties}>
            <span className="absolute left-0 top-0 -translate-x-1/2 text-center">
              <span className="block whitespace-nowrap rounded-pill border border-signal/60 bg-surface-panel px-2 py-0.5 text-meta font-medium text-signal">{formatDate(date)}</span>
              <span className="mx-auto block h-3 w-px bg-signal" />
            </span>
          </span>
        ) : null}
        <div className="relative flex h-5 overflow-hidden rounded-[6px] border border-line-control" role="img" aria-label={`Selected date ${formatDate(date)} on a calendar from ${CALENDAR.start} to ${CALENDAR.end}. Splits: ${splits.map((s) => `${s.key} ${s.start} to ${s.end}`).join("; ")}.`}>
          {splits.map((s, i) => (
            <span key={s.key} className={cx("block h-full", i === 0 ? "bg-slate/60" : i === 1 ? "bg-smoke/60" : "bg-iris/45")} style={{ width: wide(s.start, s.end) }} />
          ))}
          {CALENDAR.excludedRanges.map((r) => (
            <span key={r.start} aria-hidden="true" className="bm-hatch absolute inset-y-0 bg-surface-void/50" style={{ left: pos(r.start), width: wide(r.start, r.end), minWidth: 3 }} />
          ))}
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-meta text-ink-muted">
        {splits.map((s) => (
          <li key={s.key}>
            <span className="font-medium capitalize text-ink-secondary">{s.key}</span> {formatDate(s.start)} – {formatDate(s.end)}
          </li>
        ))}
        <li className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="bm-hatch inline-block h-3 w-6 rounded-[3px] border border-line" />
          Excluded ({CALENDAR.excludedRanges.length} ranges, {CALENDAR.gapBufferDays}-day buffers at the splits and ends)
        </li>
      </ul>
      <p className="mt-2 text-meta text-ink-muted">{CALENDAR.note}</p>
    </Card>
  );
}

function Legend() {
  const item = (title: ReactNode, text: string) => (
    <li className="space-y-1.5 border-t border-line pr-3 pt-3.5">
      <div className="flex min-h-[1.5rem] items-center">{title}</div>
      <p className="text-meta text-ink-muted">{text}</p>
    </li>
  );
  return (
    <section aria-label="What the numbers are">
      <h2 className="sr-only">What the numbers are</h2>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {item(<Kind kind="reference" />, "Static project data: fees, baseline capacity, data-source tags. Not live liquidity.")}
        {item(<MandatoryLabel kind="simulated" />, "The state of a date or scenario: liquidity, congestion, baseline cost. Never live.")}
        {item(<MandatoryLabel kind="syntheticVenue" />, "Venues tagged as synthetic expansions carry this label wherever they appear.")}
        {item(<Kind kind="placeholder" />, "A fixed stand-in where the engine had no value: corridor risk 0.0, when its warning says so.")}
        {item(<Kind kind="unavailable" />, "Availability, health and status. The API has none, so none is shown and none is worked out.")}
      </ul>
    </section>
  );
}

export function ProtoBridgeMonitor() {
  const [params, setParams] = useAddress();
  const { selection, problems } = readMonitorParams(params);
  const mode: MonitorMode = selection.mode;
  const date = selection.date ?? FIXTURE_DATE;
  const dateIsDefault = !selection.date;
  const scenarioId = selection.scenarioId;

  const errors: MonitorProblems = { ...problems };
  if (!errors.date) {
    const p = dateProblem(CALENDAR, date);
    if (p) errors.date = p;
  }
  if (!errors.scenarioId && scenarioId && !SCENARIOS.some((s) => s.scenarioId === scenarioId)) errors.scenarioId = "Choose one of the listed scenarios.";

  const apply = (patch: Patch) => setParams(updateMonitorParams(params, patch));
  const latest = latestEligibleDate(CALENDAR);
  const corridors = selection.corridor ? NETWORK.corridors.filter((c) => c.corridor === selection.corridor) : NETWORK.corridors;
  const animKey = `${mode}|${date}|${scenarioId ?? ""}`;
  const scenario = SCENARIOS.find((s) => s.scenarioId === scenarioId);

  const missingFor = (corridor: string): { state: ReturnType<typeof stateFor>; missing: string | null; missingDetail?: string } => {
    if (errors.date) return { state: null, missing: "Not shown: the date can't be used. See the message at the date control." };
    if (mode === "scenario" && !scenarioId) return { state: null, missing: "Choose a scenario to show its state." };
    if (errors.scenarioId) return { state: null, missing: "Not shown: the scenario can't be used. See the message at the scenario control." };
    const state = stateFor(corridor, mode, date, scenarioId);
    return state ? { state, missing: null } : {
      state: null,
      missing: `No state fixture for this selection. The fixtures hold ${formatCorridor(FIXTURE_CORRIDOR)} on ${formatDate(FIXTURE_DATE)}, as a historical replay and as the ${scenarioName(FIXTURE_SCENARIO_ID).toLowerCase()} scenario.`,
      missingDetail: `Scenario ID ${FIXTURE_SCENARIO_ID} · the app would request GET /api/v1/state`,
    };
  };

  return (
    <div className="min-h-screen">
      <div className="border-b border-status-warning/30 bg-status-warning/[0.06] px-4 py-1.5 text-center text-meta font-medium text-status-warning">
        <Icon name="alert" size={12} className="mr-1.5 inline -translate-y-px" />
        Development authentication — not secure
      </div>
      <div className="border-b border-line-subtle bg-surface-panel/60 px-4 py-1.5 text-center text-meta text-ink-secondary">Design prototype · the project&apos;s shared contract fixtures only · no API request</div>

      <div className="flex">
        <Rail />
        <main className="min-w-0 flex-1 px-8 py-8 xl:px-10">
          <div className="mx-auto max-w-[min(1680px,100%)] space-y-7">
            <header className="space-y-3">
              <p className="eyebrow text-signal">Monitor</p>
              <h1 className="font-serif-display text-heading-sm text-ink-primary">Bridge monitor</h1>
              <p className="max-w-3xl text-body-sm font-light text-ink-muted">Liquidity and congestion for each venue of a corridor, on a replay or scenario date.</p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <MandatoryLabel kind="simulated" />
                <ProvenanceChip prefix="Source" label="Fixture data" caution />
                <Badge variant="plain" className="border-line bg-surface-panel/40 text-ink-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-steel" aria-hidden="true" />
                  Not connected
                </Badge>
              </div>
              <p className="text-ui text-ink-secondary">Illustrative — not live bridge availability. Nothing on this page is a live connection, balance or status.</p>
            </header>

            <Legend />

            <section aria-label="Monitor controls" className={cardElevated("p-5")}>
              <div className="space-y-5">
                <div className="flex flex-wrap gap-x-12 gap-y-5">
                  <ChipGroup legend="Corridor" name="corridor" value={selection.corridor ?? ""} error={errors.corridor} onChange={(v) => apply({ corridor: v || undefined })} options={[{ value: "", label: "All corridors" }, ...CORRIDORS.map((c) => ({ value: c, label: formatCorridor(c) }))]} />
                  <ChipGroup legend="Mode" name="mode" value={mode} error={errors.mode} onChange={(v) => apply({ mode: v, scenarioId: undefined })} options={(Object.keys(MODE_NAMES) as MonitorMode[]).map((m) => ({ value: m, label: MODE_NAMES[m] }))} />
                </div>
                <div className="grid items-start gap-x-8 gap-y-5 border-t border-line-subtle pt-5 md:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)_22rem]">
                  <div>
                    <FormField label="Date" error={errors.date} helper={`Data runs from ${CALENDAR.start} to ${CALENDAR.end}.${dateIsDefault ? " Showing the fixture date." : ""}`}>
                      {({ invalid, ...control }) => <Input {...control} invalid={invalid} type="date" min={CALENDAR.start} max={CALENDAR.end} value={date} onChange={(e) => apply({ date: e.target.value || undefined })} />}
                    </FormField>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => apply({ date: FIXTURE_DATE })} className="bm-chip rounded-pill border border-line-control px-3 py-1 text-meta font-medium text-ink-secondary hover:border-signal/60 hover:text-signal">
                        Fixture date
                      </button>
                      {latest ? (
                        <button type="button" onClick={() => apply({ date: latest })} className="bm-chip rounded-pill border border-line-control px-3 py-1 text-meta font-medium text-ink-secondary hover:border-signal/60 hover:text-signal">
                          Latest eligible ({formatDate(latest)})
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {mode === "scenario" ? (
                    <FormField label="Scenario" error={errors.scenarioId} helper={scenario ? `${scenario.description} · ID ${scenario.scenarioId}` : undefined}>
                      {({ invalid, ...control }) => (
                        <Select {...control} invalid={invalid} value={scenarioId ?? ""} onChange={(e) => apply({ scenarioId: e.target.value || undefined })}>
                          <option value="">Choose a scenario</option>
                          {SCENARIOS.map((s) => (
                            <option key={s.scenarioId} value={s.scenarioId}>
                              {scenarioName(s.scenarioId)}
                            </option>
                          ))}
                        </Select>
                      )}
                    </FormField>
                  ) : (
                    <p className="text-meta text-ink-muted md:pt-8">A scenario can only be used with the Scenario mode.</p>
                  )}
                  <StateAvailability corridor={selection.corridor} mode={mode} date={date} scenarioId={scenarioId} />
                </div>
              </div>
              {mode === "scenario" ? <p className="mt-4 border-t border-line-subtle pt-3 text-meta text-ink-muted">{SCENARIOS_NOTE}</p> : null}
            </section>

            <CalendarStrip date={date} />

            <p className="sr-only" role="status" aria-live="polite">
              Showing {selection.corridor ? formatCorridor(selection.corridor) : "all corridors"}, {MODE_NAMES[mode]}, {formatDate(date)}.
            </p>
            <div className="grid gap-6 2xl:grid-cols-2 2xl:items-start">
              {corridors.map((c, i) => {
                const { state, missing, missingDetail } = missingFor(c.corridor);
                return <CorridorPanel key={c.corridor} corridor={c} state={state} missing={missing} missingDetail={missingDetail} mode={mode} scenarioId={scenarioId} index={i} animKey={animKey} />;
              })}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
