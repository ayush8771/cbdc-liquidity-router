import type { HTMLAttributes } from "react";
import { cx } from "../../../../lib/cx";

export type BadgeTone = "tag" | "category" | "success" | "warning" | "danger" | "signal" | "iris";

// Pill tag: 1px control border, white text, 6px 10px. Status badges: a faint
// toned tint, 1px toned border, toned 12px/500 text, 2px vertical padding.
// Champagne (category) is for category labels; signal is for an active or
// selected tag; iris is for secondary or informational tags.
const tones: Record<BadgeTone, string> = {
  tag: "border-line-control text-paper-white py-1.5",
  category: "border-copper/60 text-accent py-1.5",
  success: "border-status-success/60 bg-status-success/[0.08] text-status-success py-0.5",
  warning: "border-status-warning/60 bg-status-warning/[0.08] text-status-warning py-0.5",
  danger: "border-status-danger/60 bg-status-danger/[0.08] text-status-danger py-0.5",
  signal: "border-signal/60 bg-signal/[0.08] text-signal py-1.5",
  iris: "border-iris/60 bg-iris/[0.08] text-iris py-1.5",
};

type BadgeProps = HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone };

/** Pill tag for categories, provenance and policy labels, and status badges. */
export function Badge({ tone = "tag", className, ...rest }: BadgeProps) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill border px-2.5 text-meta font-medium leading-none",
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}
