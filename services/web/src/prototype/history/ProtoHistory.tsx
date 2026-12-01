import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { FormField } from "../vendor/components/ui/FormField";
import { Icon } from "../../components/ui/Icon";
import { Input } from "../vendor/components/ui/Input";
import { Notice } from "../vendor/components/ui/Notice";
import { Select } from "../vendor/components/ui/Select";
import { ProtoRail } from "../shared/ProtoNav";
import { CORRIDORS, isTransactionId } from "../../features/transactions/filters";
import {
  PAGE_SIZES,
  clearHistoryFilters,
  hasHistoryFilters,
  isIsoDate,
  lastPageOf,
  listProblems,
  readHistoryQuery,
  toHistoryWindow,
  updateHistoryParams,
  type HistoryProblems,
  type HistoryQuery,
  type ManagedKey,
} from "../../features/transactions/historyQuery";
import { POLICY_NAMES, STATE_MODE_NAMES, type PolicyKey, type StateModeKey } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { formatCorridor, formatDate, shortId } from "../vendor/lib/format";
import { PREVIEW_TRANSACTIONS } from "../../preview/previewData";
import { queryPreviewHistory } from "../../preview/previewHistory";
import { EmptySheet, ErrorSheet, LoadingSheet, PageBar, Register } from "./Register";
import { ResultMix } from "./ResultMix";
import { Card } from "../shared/ui/card";
import { Button } from "../shared/ui/button";
import { Badge, ProvenanceChip } from "../shared/ui/badge";

/*
 * DESIGN PROTOTYPE of the desktop History page. It replaces nothing: the real page is src/pages/HistoryDesktop.tsx.
 *
 * What is the app's own, imported unchanged: the query rules (readHistoryQuery: every problem reported together, nothing
 * corrected; `to` exclusive; page size 20, 50 or 100), the URL updates (updateHistoryParams, clearHistoryFilters), the
 * preview data and its filtering (queryPreviewHistory), the status rule (outcomeOf) and the labels (PolicyCell, OutcomeBadge).
 * Filters, page and page size live in the address, as in the real screen, and so does the preview state (?state=loading|empty|error).
 *
 * What the real screen does not have, and so this prototype does not have: sorting (the only order is newest first) and free-text
 * search (the only lookup is "open by transaction ID", which needs a full ID). No request is made.
 */

type Patch = Partial<Record<ManagedKey, string | undefined>>;
type PreviewState = "ready" | "loading" | "empty" | "error";
const PREVIEW_STATES: PreviewState[] = ["ready", "loading", "empty", "error"];

/** The address bar as state: filters, page and page size are read from it and written back to it. */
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
  return <ProtoRail active="/transactions" />;
}

/** One choice out of a few, as chips. A radio group underneath, so the arrow keys move the choice. */
function ChipGroup({ legend, name, value, options, onChange, error, helper }: { legend: string; name: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; error?: string; helper?: string }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-ui font-semibold text-ink-body">{legend}</legend>
      <div role="radiogroup" aria-label={legend} className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <label key={o.value || "all"} className={cx("hs-chip cursor-pointer rounded-pill border px-3 py-1.5 text-ui font-medium focus-within:ring-2 focus-within:ring-signal focus-within:ring-offset-2 focus-within:ring-offset-obsidian", on ? "border-signal bg-signal/10 text-ink-primary" : "border-line-control text-ink-secondary hover:border-line-strong hover:text-ink-primary")}>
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
      {helper ? <p className="px-1 text-meta text-ink-muted">{helper}</p> : null}
    </fieldset>
  );
}

type IdResult = null | { kind: "invalid" } | { kind: "missing"; id: string } | { kind: "found"; id: string };

/** "Open by transaction ID": the contract has no free-text search, but it can fetch one transaction by a full ID. */
function OpenById() {
  const [value, setValue] = useState("");
  const [result, setResult] = useState<IdResult>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const id = value.trim();
    if (!isTransactionId(id)) return setResult({ kind: "invalid" });
    const lower = id.toLowerCase();
    setResult(PREVIEW_TRANSACTIONS.some((r) => r.id === lower) ? { kind: "found", id: lower } : { kind: "missing", id: lower });
  };
  return (
    <form noValidate onSubmit={submit} className="space-y-2">
      <FormField label="Open by transaction ID" error={result?.kind === "invalid" ? "Enter a full transaction ID, for example 1b12ba0b-f730-4cfe-9443-024e91ca3331." : null}>
        {({ invalid, ...control }) => (
          <div className="flex gap-2 xl:flex-col">
            <Input {...control} invalid={invalid} value={value} spellCheck={false} autoComplete="off" placeholder="Full transaction ID" onChange={(e) => { setValue(e.target.value); if (result) setResult(null); }} />
            <Button type="submit" variant="secondary" className="shrink-0">
              Open
              <Icon name="arrowRight" size={14} />
            </Button>
          </div>
        )}
      </FormField>
      {result?.kind === "found" ? (
        <p className="hs-pop text-ui text-ink-secondary" role="status">
          Found <span className="font-mono text-meta">{shortId(result.id)}</span>.{" "}
          <a className="font-medium text-signal underline-offset-2 hover:underline" href={`/prototype-transaction-details.html?id=${result.id}`}>
            Open its details
          </a>
        </p>
      ) : null}
      {result?.kind === "missing" ? (
        <p className="hs-pop text-ui text-ink-secondary" role="status">
          Transaction not found. No transaction with this ID exists.
        </p>
      ) : null}
    </form>
  );
}

const FILTER_LABEL: Record<string, (v: string) => string> = {
  corridor: (v) => `Corridor: ${formatCorridor(v)}`,
  policy: (v) => `Policy: ${POLICY_NAMES[v as PolicyKey] ?? v}`,
  stateMode: (v) => `State mode: ${STATE_MODE_NAMES[v as StateModeKey] ?? v}`,
  completed: (v) => `Completion: ${v === "true" ? "Completed" : v === "false" ? "Not completed" : v}`,
  // An address can carry a date that looks right but isn't one (2026-13-40): it is shown as written, never formatted.
  from: (v) => `From: ${isIsoDate(v) ? formatDate(v) : v}`,
  to: (v) => `To: ${isIsoDate(v) ? formatDate(v) : v}`,
};

function FilterPanel({ query, problems, onChange }: { query: HistoryQuery; problems: HistoryProblems; onChange: (p: Patch) => void }) {
  const sizes = (PAGE_SIZES as readonly number[]).includes(query.pageSize) ? [...PAGE_SIZES] : [...PAGE_SIZES, query.pageSize].sort((a, b) => a - b);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 xl:grid-cols-1">
      <ChipGroup legend="Corridor" name="corridor" value={query.corridor ?? ""} error={problems.corridor} onChange={(v) => onChange({ corridor: v || undefined })} options={[{ value: "", label: "All" }, ...CORRIDORS.map((c) => ({ value: c, label: formatCorridor(c) }))]} />
      <ChipGroup legend="Policy" name="policy" value={query.policy ?? ""} error={problems.policy} onChange={(v) => onChange({ policy: v || undefined })} options={[{ value: "", label: "All" }, ...(Object.keys(POLICY_NAMES) as PolicyKey[]).map((p) => ({ value: p, label: POLICY_NAMES[p] }))]} />
      <ChipGroup legend="State mode" name="stateMode" value={query.stateMode ?? ""} error={problems.stateMode} onChange={(v) => onChange({ stateMode: v || undefined })} options={[{ value: "", label: "All" }, ...(Object.keys(STATE_MODE_NAMES) as StateModeKey[]).map((m) => ({ value: m, label: STATE_MODE_NAMES[m] }))]} />
      <ChipGroup legend="Completion" name="completed" value={query.completed === undefined ? "" : String(query.completed)} error={problems.completed} helper="Failed transactions match neither option." onChange={(v) => onChange({ completed: v || undefined })} options={[{ value: "", label: "Any" }, { value: "true", label: "Completed" }, { value: "false", label: "Not completed" }]} />
      <div className="grid grid-cols-2 gap-3 lg:col-span-2 xl:col-span-1 xl:grid-cols-1">
        <FormField label="Created from (included)" error={problems.from}>
          {({ invalid, ...control }) => <Input {...control} invalid={invalid} type="date" value={query.from ?? ""} onChange={(e) => onChange({ from: e.target.value || undefined })} />}
        </FormField>
        <FormField label="Created to (not included)" error={problems.to}>
          {({ invalid, ...control }) => <Input {...control} invalid={invalid} type="date" value={query.to ?? ""} onChange={(e) => onChange({ to: e.target.value || undefined })} />}
        </FormField>
      </div>
      <div className="lg:col-span-1">
        <FormField label="Rows per page" error={problems.pageSize}>
          {({ invalid, ...control }) => (
            <Select {...control} invalid={invalid} value={String(query.pageSize)} onChange={(e) => onChange({ pageSize: e.target.value })}>
              {sizes.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      </div>
    </div>
  );
}

export function ProtoHistory() {
  const [params, setParams] = useAddress();
  const { query, problems } = readHistoryQuery(params);
  const problemList = listProblems(problems);
  const invalid = problemList.length > 0;
  const rawState = params.get("state");
  const state: PreviewState = (PREVIEW_STATES as string[]).includes(rawState ?? "") ? (rawState as PreviewState) : "ready";
  const filtersActive = hasHistoryFilters(params);
  // Below 1280px the filters sit above the register, so they start folded and the rows stay in view; the active ones show as chips.
  const [filtersOpen, setFiltersOpen] = useState(() => window.matchMedia("(min-width: 1280px)").matches);
  const [turn, setTurn] = useState<{ dir: "next" | "prev" | "none"; n: number }>({ dir: "none", n: 0 });
  const resultsRef = useRef<HTMLHeadingElement>(null);

  const go = (next: URLSearchParams, dir: "next" | "prev" | "none" = "none") => {
    setTurn((t) => ({ dir, n: t.n + 1 }));
    setParams(next);
  };
  const apply = (patch: Patch) => go(updateHistoryParams(params, patch), "page" in patch ? (Number(patch.page) > query.page ? "next" : "prev") : "none");
  const clear = () => go(clearHistoryFilters(params));
  const setPreviewState = (s: PreviewState) => {
    const next = new URLSearchParams(params);
    if (s === "ready") next.delete("state");
    else next.set("state", s);
    go(next);
  };

  // The same path the real screen takes: ask for the page; if it is past the last one, show the last page with a notice.
  const window_ = toHistoryWindow(query);
  const result = invalid ? null : queryPreviewHistory({ ...query, window: window_ });
  const lastPage = result ? lastPageOf(result.total, result.pageSize) : 1;
  const pastLast = result !== null && result.total > 0 && query.page > lastPage;
  const shown = result && pastLast ? queryPreviewHistory({ ...query, window: window_, page: lastPage }) : result;
  const shownPage = pastLast ? lastPage : query.page;
  const isEmpty = state === "empty" || (result !== null && result.total === 0);

  const activeChips = (["corridor", "policy", "stateMode", "completed", "from", "to"] as const).flatMap((key) => {
    const v = params.getAll(key).find((x) => x !== "");
    return v === undefined ? [] : [{ key, text: FILTER_LABEL[key]?.(v) ?? `${key}: ${v}` }];
  });

  return (
    <div className="min-h-screen">
      <div className="border-b border-status-warning/30 bg-status-warning/[0.06] px-4 py-1.5 text-center text-meta font-medium text-status-warning">
        <Icon name="alert" size={12} className="mr-1.5 inline -translate-y-px" />
        Development authentication — not secure
      </div>
      <div className="border-b border-line-subtle bg-surface-panel/60 px-4 py-1.5 text-center text-meta text-ink-secondary">Design prototype · the app&apos;s local preview records only · no API request</div>

      <div className="flex">
        <Rail />
        <main className="min-w-0 flex-1 px-8 py-8 xl:px-10">
          <div className="mx-auto max-w-[min(1680px,100%)] space-y-7">
            {/* Prototype tool: the four states of the real screen (its ?state= review states). */}
            <div className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-line px-4 py-2.5">
              <span className="mr-1 text-meta font-medium text-ink-muted">Preview state</span>
              {PREVIEW_STATES.map((s) => (
                <button key={s} type="button" aria-pressed={s === state} onClick={() => setPreviewState(s)} className={cx("hs-chip rounded-pill border px-3 py-1 text-ui font-medium capitalize", s === state ? "border-signal bg-signal/10 text-ink-primary" : "border-line-control text-ink-secondary hover:border-signal/60 hover:text-signal")}>
                  {s}
                </button>
              ))}
              <span className="ml-auto text-meta text-ink-muted">Filters, page and page size are in the address, as in the real screen.</span>
            </div>

            <header className="flex flex-wrap items-end justify-between gap-6">
              <div className="min-w-0 max-w-3xl space-y-3">
                <p className="eyebrow text-signal">Records</p>
                <h1 className="font-serif-display text-heading-sm text-ink-primary">History</h1>
                <p className="text-body-sm font-light text-ink-muted">Every stored transaction, newest first. Open one to see its allocation and decision.</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <ProvenanceChip prefix="Source" label="Preview data" caution />
                  <Badge variant="plain" className="border-line bg-surface-panel/40 text-ink-secondary">
                    <span className="h-1.5 w-1.5 rounded-full bg-steel" aria-hidden="true" />
                    Not connected
                  </Badge>
                </div>
              </div>
            </header>

            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[18rem_minmax(0,1fr)]">
              {/* Filters, then a read-out of the rows the register is showing, so the column is not half empty. */}
              <div className="min-w-0 xl:sticky xl:top-6">
              <Card aria-label="Filters" as="section" className="p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2.5 text-body-sm font-medium text-ink-primary">
                    Filters
                    {activeChips.length > 0 ? <Badge variant="plain" className="border-signal/50 bg-signal/10 text-signal">{activeChips.length} active</Badge> : null}
                  </h2>
                  <button type="button" aria-expanded={filtersOpen} aria-controls="hs-filters" onClick={() => setFiltersOpen((o) => !o)} className="hs-chip inline-flex items-center gap-1.5 rounded-pill border border-line-control px-3 py-1 text-ui font-medium text-ink-secondary hover:border-signal/60 hover:text-signal xl:hidden">
                    {filtersOpen ? "Hide" : "Show"}
                    <Icon name="chevronDown" size={14} className={cx("transition-transform duration-panel", filtersOpen && "rotate-180")} />
                  </button>
                </div>
                <div id="hs-filters" className={cx("mt-5 space-y-5", filtersOpen ? "block" : "hidden xl:block")}>
                  <OpenById />
                  <div className="border-t border-line-subtle pt-5">
                    <FilterPanel query={query} problems={problems} onChange={apply} />
                  </div>
                  <p className="text-meta text-ink-muted">Dates are UTC midnight. The end date is not included.</p>
                  {filtersActive ? (
                    <Button type="button" onClick={clear} variant="ghost" size="sm" className="hs-chip">
                      Clear filters
                    </Button>
                  ) : null}
                </div>
              </Card>
              {shown && !isEmpty ? <ResultMix rows={shown.items} total={shown.total} page={shownPage} /> : null}
              </div>

              <div className="min-w-0 space-y-4">
                {/* The filters in force, each one removable. */}
                {activeChips.length > 0 ? (
                  <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
                    {activeChips.map((c) => (
                      <li key={`${c.key}-${c.text}`} className="hs-pop">
                        <button type="button" onClick={() => apply({ [c.key]: undefined })} aria-label={`Remove filter ${c.text}`} className="hs-chip inline-flex items-center gap-1.5 rounded-pill border border-signal/50 bg-signal/[0.08] py-1 pl-3 pr-2 text-ui font-medium text-ink-primary hover:border-signal">
                          {c.text}
                          <Icon name="close" size={14} className="text-ink-muted" />
                        </button>
                      </li>
                    ))}
                    <li>
                      <Button type="button" onClick={clear} variant="ghost" size="sm" className="hs-chip">
                        Clear filters
                      </Button>
                    </li>
                  </ul>
                ) : null}

                {invalid ? (
                  <Notice tone="warning" title="Some parameters can't be used">
                    <ul className="list-disc space-y-1 pl-5">
                      {problemList.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                    <p className="mt-2">No transactions are shown until these are fixed. Nothing has been changed for you.</p>
                  </Notice>
                ) : (
                  <Card aria-labelledby="results-heading" as="section" className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-5 py-4">
                      <h2 id="results-heading" ref={resultsRef} className="text-body-sm font-medium text-ink-primary">
                        Transactions
                      </h2>
                      <Badge variant="plain" className="border-line text-ink-secondary" title="The only order the API has">
                        <Icon name="chevronDown" size={13} className="text-signal" />
                        Newest first
                      </Badge>
                    </div>

                    {state === "loading" ? (
                      <LoadingSheet />
                    ) : state === "error" ? (
                      <ErrorSheet onRetry={() => setPreviewState("ready")} />
                    ) : isEmpty ? (
                      <EmptySheet filtered={filtersActive && state !== "empty"} onClear={clear} />
                    ) : shown ? (
                      <>
                        {pastLast ? (
                          <div className="px-5 pt-5">
                            <Notice tone="warning" title={`Page ${query.page} doesn't exist`}>
                              <p>
                                These filters give {shown.total} {shown.total === 1 ? "transaction" : "transactions"} on {lastPage} {lastPage === 1 ? "page" : "pages"}. The last page is shown below.
                              </p>
                              <div className="mt-3">
                                <Button type="button" onClick={() => apply({ page: String(lastPage) })} variant="outline">
                                  Go to page {lastPage}
                                </Button>
                              </div>
                            </Notice>
                          </div>
                        ) : null}
                        <Register rows={shown.items} animKey={`${turn.n}:${shownPage}`} dir={turn.dir} />
                        <PageBar page={shownPage} pageSize={shown.pageSize} total={shown.total} lastPage={lastPage} onPage={(p) => apply({ page: String(p) })} />
                      </>
                    ) : null}
                  </Card>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
