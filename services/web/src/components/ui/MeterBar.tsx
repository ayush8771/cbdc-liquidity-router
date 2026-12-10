import { cx } from "../../lib/cx";

type MeterBarProps = {
  /** Names what is measured, e.g. "Executed amount". Always visible and used as the accessible name. */
  label: string;
  value: number;
  /** The top of the scale. Callers pass the same `max` to bars that must be comparable. */
  max: number;
  min?: number;
  /** The value as the caller formats it ("$12,000", "42%"). Always visible, so nothing is hover-only. */
  valueText: string;
  /** Colour only: signal for the primary series, iris for a second, champagne for a financial figure. */
  tone?: "signal" | "iris" | "champagne";
  className?: string;
};

const fill: Record<NonNullable<MeterBarProps["tone"]>, string> = {
  signal: "bg-signal",
  iris: "bg-iris",
  champagne: "bg-accent",
};

/**
 * A plain proportional bar: where `value` sits between `min` and `max`. It has
 * no thresholds, colour changes or categories, so it implies no ranking or
 * level; what the length means is up to the label the caller gives it.
 */
export function MeterBar({ label, value, max, min = 0, valueText, tone = "signal", className }: MeterBarProps) {
  const span = max - min;
  const valid = Number.isFinite(value) && Number.isFinite(span) && span > 0;
  const clamped = valid ? Math.min(max, Math.max(min, value)) : min;
  const fraction = valid ? (clamped - min) / span : 0;

  return (
    <div className={cx("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3 text-ui">
        <span className="text-ink-muted">{label}</span>
        <span className="tabular-nums text-ink-body">{valueText}</span>
      </div>
      {valid ? (
        <div
          role="meter"
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={clamped}
          aria-valuetext={valueText}
          className="h-1.5 w-full overflow-hidden rounded-pill bg-surface-floating"
        >
          <div
            className={cx("h-full rounded-pill transition-[width] duration-panel ease-command", fill[tone])}
            style={{ width: `${fraction * 100}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
