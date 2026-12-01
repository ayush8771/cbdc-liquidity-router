import type { CSSProperties } from "react";
import { Icon } from "../../components/ui/Icon";
import type { PolicyRef } from "../../features/newTransaction/types";
import type { PolicyKey } from "../../features/transactions/types";
import { cx } from "../../lib/cx";
import { Badge, PolicyCell } from "../shared/ui/badge";

type PolicyDeckProps = {
  policies: PolicyRef[];
  value: PolicyKey;
  onChange: (policy: PolicyKey) => void;
};

const STRIP = 62; // the part of a card that shows when it is behind another
const CARD = 116;

/**
 * The policy choices as layered cards in perspective, like cards in a wallet. The chosen card sits in front, larger and
 * lit; the others fall back above it, smaller, darker and tilted, each showing its header strip. Choosing another
 * brings it forward. Underneath it is a plain radio group (arrow keys move the choice), so keyboard and screen-reader
 * behaviour is the browser's. A policy that is switched off stays visible with the reason the reference data gives and
 * can't be chosen. Only facts the form already has are on the cards: the policy, its label and, if off, why.
 */
export function PolicyDeck({ policies, value, onChange }: PolicyDeckProps) {
  const selected = Math.max(0, policies.findIndex((p) => p.policy === value));
  // Depth 0 is the chosen card; the others keep their order behind it.
  const others = policies.map((_, i) => i).filter((i) => i !== selected);
  const depthOf = (i: number) => (i === selected ? 0 : others.indexOf(i) + 1);
  const total = policies.length - 1;

  return (
    <div role="radiogroup" aria-label="Policy" className="nt-deck relative [overflow-x:clip]" style={{ height: CARD + total * STRIP + 14 }}>
      {policies.map((p, i) => {
        const depth = depthOf(i);
        const on = depth === 0;
        return (
          <label
            key={p.policy}
            className={cx(
              "nt-card absolute inset-x-0 cursor-pointer overflow-hidden rounded-card border p-4 focus-within:ring-2 focus-within:ring-signal focus-within:ring-offset-2 focus-within:ring-offset-obsidian",
              on
                ? "border-signal/70 bg-surface-panel shadow-[0_26px_44px_-18px_rgb(0_0_0/0.85)]"
                : cx("bg-surface-panel", p.enabled ? "border-line" : "border-dashed border-line"),
              !p.enabled && "cursor-not-allowed",
            )}
            style={
              {
                height: CARD,
                // Behind cards rise by one strip each; the chosen card is lowest.
                "--top": (total - depth) * STRIP,
                "--abs": depth,
                zIndex: 10 - depth,
                filter: on || !p.enabled ? "none" : `brightness(${1 - depth * 0.1})`,
              } as CSSProperties
            }
          >
            <input type="radio" name="policy" value={p.policy} checked={on} disabled={!p.enabled} onChange={() => onChange(p.policy)} className="sr-only" />
            {on ? <span aria-hidden="true" className="absolute inset-y-3 left-0 w-[3px] rounded-r bg-signal" /> : null}
            <span className="flex items-start justify-between gap-2">
              <span className={on ? "text-[1.0625rem]" : "text-ui"}>
                <PolicyCell policy={p.policy} tier={p.status} />
              </span>
              {on ? (
                <Badge variant="plain" className="shrink-0 border-signal/50 bg-signal/10 text-signal">
                  <Icon name="check" size={12} /> Selected
                </Badge>
              ) : null}
            </span>
            <span className={cx("mt-3 block", on ? "text-ui text-ink-secondary" : "text-meta text-ink-muted")}>
              {on ? "Used for this transaction." : p.enabled ? "" : `Unavailable${p.disabledReason ? `: ${p.disabledReason}` : ""}.`}
            </span>
          </label>
        );
      })}
    </div>
  );
}
