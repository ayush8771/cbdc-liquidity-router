import { useId } from "react";
import type { Role } from "../../api/types";
import { Icon } from "../../components/ui/Icon";
import { VIEWER_POLICY_REASON } from "../../features/newTransaction/referenceApi";
import type { PolicyRef } from "../../features/newTransaction/types";
import { POLICY_NAMES, type PolicyKey } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { PolicyCell } from "../shared/ui/badge";

/**
 * Which policies to compare: the production checklist's rules in card form. Each policy can be chosen once, and the order
 * they are chosen in is the order of the results. Only analysts can choose the experimental policy. An analyst can choose it even
 * when the engine has it switched off: the engine then skips it, and the comparison shows it as skipped (a result, not an error).
 */
export function PolicyPicker({ policies, role, selected, error, onChange }: { policies: PolicyRef[]; role: Role; selected: PolicyKey[]; error?: string | null; onChange: (next: PolicyKey[]) => void }) {
  const id = useId();
  const errorId = error ? `${id}-error` : undefined;
  const toggle = (p: PolicyKey) => onChange(selected.includes(p) ? selected.filter((x) => x !== p) : [...selected, p]);
  const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const ordinal = (n: number) => (n === 0 ? "Shown first" : n === 1 ? "Shown second" : n === 2 ? "Shown third" : `Shown #${n + 1}`);

  return (
    <fieldset className="space-y-3" aria-describedby={errorId}>
      <legend className="mb-2 text-ui font-medium text-ink-body">
        Policies <span className="font-normal text-ink-muted">(choose at least two)</span>
      </legend>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {policies.map((p) => {
          const experimental = p.policy === "ppoProjected";
          const viewerBlocked = experimental && role !== "analyst";
          const disabled = viewerBlocked || (!p.enabled && !experimental);
          const hint = viewerBlocked
            ? sentence(VIEWER_POLICY_REASON)
            : experimental && !p.enabled
              ? `The engine has it switched off${p.disabledReason ? ` (${p.disabledReason})` : ""}, so it will be skipped.`
              : !p.enabled
                ? `Unavailable${p.disabledReason ? `: ${p.disabledReason}` : ""}.`
                : null;
          const inputId = `${id}-${p.policy}`;
          const position = selected.indexOf(p.policy);
          const on = position >= 0;
          return (
            <li key={p.policy}>
              <label
                htmlFor={inputId}
                className={cx(
                  "cp-chip relative flex h-full cursor-pointer flex-col gap-2 rounded-card border p-4 focus-within:ring-2 focus-within:ring-signal focus-within:ring-offset-2 focus-within:ring-offset-obsidian",
                  on ? "border-signal bg-signal/[0.07]" : "border-line-control bg-surface-panel hover:border-line-strong",
                  disabled && "cursor-not-allowed opacity-60 hover:border-line-control",
                )}
              >
                <input id={inputId} type="checkbox" className="sr-only" checked={on} disabled={disabled} aria-describedby={[hint ? `${inputId}-hint` : null, errorId].filter(Boolean).join(" ") || undefined} onChange={() => toggle(p.policy)} />
                <span className="flex items-start justify-between gap-2">
                  <span className="text-ui font-semibold text-ink-primary">{POLICY_NAMES[p.policy] ?? p.policy}</span>
                  <span aria-hidden="true" className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border", on ? "border-signal bg-signal text-black" : "border-line-control")}>
                    {on ? <Icon name="check" size={13} /> : null}
                  </span>
                </span>
                <span className="text-ui">
                  <PolicyCell policy={p.policy} tier={p.status} />
                </span>
                {on ? <span className="text-meta font-medium text-signal">{ordinal(position)}</span> : null}
                {hint ? (
                  <span id={`${inputId}-hint`} className="text-meta text-ink-muted">
                    {hint}
                  </span>
                ) : null}
              </label>
            </li>
          );
        })}
      </ul>
      {selected.length > 0 ? <p className="text-meta text-ink-muted">Results are shown in this order: {selected.map((p) => POLICY_NAMES[p] ?? p).join(", ")}.</p> : null}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 px-1 text-ui text-status-danger">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
}
