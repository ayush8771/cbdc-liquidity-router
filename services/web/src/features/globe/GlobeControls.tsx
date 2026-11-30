import type { SVGProps } from "react";
import { Button } from "../../components/ui/Button";
import { cx } from "../../lib/cx";

// Local icons: the shared Icon component is deliberately not modified.
function MotionIcon({ paused, ...rest }: SVGProps<SVGSVGElement> & { paused: boolean }) {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {paused ? <path d="M8 5.5v13l10.5-6.5z" /> : <path d="M8.5 5.5v13M15.5 5.5v13" />}
    </svg>
  );
}

type GlobeControlsProps = {
  paused: boolean;
  onToggle: () => void;
  /** Cross-axis alignment, for a panel that aligns its text differently. Defaults to centred. */
  className?: string;
  /** Replaces the drag hint, for a panel where the rotation is held on a selection. */
  hint?: string;
};

/**
 * One control for all the globe's motion — rotation, arcs, signals and marker pulses — which is
 * why it says "motion" and not "rotation": the automatic rotation is also held while a corridor
 * is framed, and a button offering to pause something that is already still would be a lie.
 * A polite status message announces the change to assistive technology.
 */
export function GlobeControls({ paused, onToggle, className = "items-center", hint }: GlobeControlsProps) {
  return (
    // The alignment is not in the base classes: `cx` only joins, so a second `items-*` here
    // would be decided by the order Tailwind emits the two rules in, not by this call.
    <div className={cx("flex flex-col gap-2", className)}>
      <Button variant="secondary" size="sm" onClick={onToggle} iconStart={<MotionIcon paused={paused} />}>
        {paused ? "Resume motion" : "Pause motion"}
      </Button>
      <p className="text-ui text-ink-muted">{hint ?? "Drag the globe to rotate it."}</p>
      <span role="status" className="sr-only">
        {paused ? "Globe motion paused" : "Globe motion running"}
      </span>
    </div>
  );
}
