import { cx } from "../../lib/cx";

/*
 * How a venue is told apart from its neighbours, using only what the record already has: its position in the decision's
 * allocation list and its own ID. Every venue lane shares the venue colour (teal-grey); each position is told apart by
 * its line pattern and its marker shape, and the same mark appears in the route picture, the venue key and the stage tables.
 */

export type LaneStyle = { color: string; dash: string | undefined; shape: "circle" | "square" | "diamond" };

export const LANE_STYLES: readonly LaneStyle[] = [
  { color: "rgb(var(--c-iris))", dash: undefined, shape: "circle" },
  { color: "rgb(var(--c-iris))", dash: "10 6", shape: "square" },
  { color: "rgb(var(--c-iris))", dash: "2 6", shape: "diamond" },
];

export const laneStyle = (index: number): LaneStyle => LANE_STYLES[index % LANE_STYLES.length] ?? LANE_STYLES[0]!;

/** A small shape in the lane's colour. Decorative: the venue's ID is always written beside it. */
export function LaneMark({ index, size = 12, className }: { index: number; size?: number; className?: string }) {
  const { color, shape } = laneStyle(index);
  return (
    <svg viewBox="0 0 12 12" width={size} height={size} aria-hidden="true" className={cx("shrink-0", className)}>
      {shape === "circle" ? <circle cx="6" cy="6" r="4.5" fill={color} /> : null}
      {shape === "square" ? <rect x="1.5" y="1.5" width="9" height="9" rx="1.5" fill={color} /> : null}
      {shape === "diamond" ? <path d="M6 0.8 L11.2 6 L6 11.2 L0.8 6 Z" fill={color} /> : null}
    </svg>
  );
}
