import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

export type TableColumn<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Right-aligns the column and uses tabular figures (DESIGN.md: right-aligned numerics). */
  numeric?: boolean;
  className?: string;
  /**
   * Puts this column under a spanning header shared with the adjacent columns
   * that carry the same text, e.g. "Means over allowed routed". Consecutive
   * columns only; a column without one keeps its own header across both rows.
   */
  group?: string;
};

type TableProps<T> = {
  /** Describes the table for screen readers; shown visually only when `showCaption` is set. */
  caption: string;
  showCaption?: boolean;
  columns: TableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  /** Rendered in place of the body when `rows` is empty. */
  empty?: ReactNode;
};

/**
 * DESIGN.md "Data Table Row": transparent fill, 1px Graphite bottom border on
 * each row, Fog 14px/500 headers, Bone cell values. A wide table scrolls
 * inside its own container, so the page itself never scrolls sideways.
 */
const HEAD_CELL = "whitespace-nowrap px-2.5 pb-3 text-ui font-medium text-ink-muted first:pl-0 last:pr-0";

function headerCell<T>(col: TableColumn<T>, rowSpan?: number) {
  return (
    <th
      key={col.key}
      scope="col"
      rowSpan={rowSpan}
      className={cx(HEAD_CELL, col.numeric && "text-right", rowSpan ? "align-bottom" : undefined, col.className)}
    >
      {col.header}
    </th>
  );
}

/**
 * Two header rows: the spanning group labels on top, the grouped columns'
 * own names underneath. Ungrouped columns keep one cell spanning both rows,
 * so each column still has exactly one `th` and the accessible name of a cell
 * in a grouped column is "<group> <column>".
 */
function groupedHead<T>(columns: TableColumn<T>[]) {
  const top: ReactNode[] = [];
  const bottom: ReactNode[] = [];
  for (let i = 0; i < columns.length; i += 1) {
    const col = columns[i]!;
    if (!col.group) {
      top.push(headerCell(col, 2));
      continue;
    }
    let span = 1;
    while (columns[i + span]?.group === col.group) span += 1;
    top.push(
      // The group label is the widest cell in the header, so it wraps rather
      // than setting a minimum width that pushes the last column out of view.
      <th
        key={`g:${col.group}`}
        scope="colgroup"
        colSpan={span}
        className={cx(HEAD_CELL, "whitespace-normal pb-2 text-center text-meta font-normal text-accent")}
      >
        {col.group}
      </th>,
    );
    for (let j = i; j < i + span; j += 1) bottom.push(headerCell(columns[j]!));
    i += span - 1;
  }
  return (
    <>
      <tr>{top}</tr>
      <tr className="border-b border-line-subtle">{bottom}</tr>
    </>
  );
}

export function Table<T>({ caption, showCaption = false, columns, rows, getRowKey, empty }: TableProps<T>) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  const grouped = columns.some((c) => c.group);

  return (
    // `relative` makes this the containing block for absolutely positioned
    // descendants (sr-only text), so they are clipped here instead of
    // widening the page.
    <div className="relative w-full overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <caption className={showCaption ? "pb-3 text-left text-ui text-ink-muted" : "sr-only"}>{caption}</caption>
        <thead>{grouped ? groupedHead(columns) : <tr className="border-b border-line-subtle">{columns.map(headerCell)}</tr>}</thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)} className="border-b border-line-subtle">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cx(
                    "px-2.5 py-3 align-top text-ui text-ink-body first:pl-0 last:pr-0",
                    col.numeric && "whitespace-nowrap text-right tabular-nums",
                    col.className,
                  )}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
