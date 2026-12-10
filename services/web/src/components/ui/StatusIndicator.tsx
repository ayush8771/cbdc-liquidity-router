import { cx } from "../../lib/cx";

export type StatusTone = "success" | "warning" | "danger" | "neutral";

// A static halo on each toned dot (no animation); neutral has none.
const dot: Record<StatusTone, string> = {
  success: "bg-status-success shadow-[0_0_6px_rgb(var(--c-success)/0.6)]",
  warning: "bg-status-warning shadow-[0_0_6px_rgb(var(--c-warning)/0.6)]",
  danger: "bg-status-danger shadow-[0_0_6px_rgb(var(--c-danger)/0.6)]",
  neutral: "bg-steel",
};

type StatusIndicatorProps = {
  tone: StatusTone;
  label: string;
  className?: string;
};

/** A coloured dot plus a text label. Colour is never the only signal. */
export function StatusIndicator({ tone, label, className }: StatusIndicatorProps) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-2 rounded-pill border border-line bg-surface-panel/40 px-2.5 py-1 text-meta font-medium text-ink-secondary",
        className,
      )}
    >
      <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", dot[tone])} aria-hidden="true" />
      {label}
    </span>
  );
}
