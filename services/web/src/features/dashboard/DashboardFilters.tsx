import type { ReactNode } from "react";
import { Button } from "../../components/ui/Button";
import { FormField } from "../../components/ui/FormField";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { formatCorridor } from "../../lib/format";
import { CORRIDORS } from "../transactions/filters";
import { POLICY_NAMES, type PolicyKey } from "../transactions/types";
import { hasDashboardFilters, type DashboardFilters as Filters, type FilterProblems } from "./dashboardQuery";

type DashboardFiltersProps = {
  filters: Filters;
  /** Values the URL carried that can't be applied. Shown on their fields, never corrected. */
  problems: FilterProblems;
  onChange: (next: Filters) => void;
  /** The window these filters resolved to, shown at the end of the row as their answer. */
  trailing?: ReactNode;
};

/**
 * The four filters GET /api/v1/dashboard/summary supports, all optional, and
 * no others.
 *
 * A control row, not a panel: the dashboard is read far more often than it is
 * filtered, so these sit on one line above the figures with no card, title or
 * description around them, and the window they resolved to closes the row.
 * They wrap to two lines below 1280px and stack on a phone.
 */
export function DashboardFilters({ filters, problems, onChange, trailing }: DashboardFiltersProps) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });

  return (
    <section aria-label="Filters" className="flex flex-wrap items-end gap-x-4 gap-y-4">
      <FormField label="Corridor" error={problems.corridor} className="w-full sm:w-[calc(50%-0.5rem)] xl:w-48">
        {({ invalid, ...control }) => (
          <Select
            {...control}
            invalid={invalid}
            value={filters.corridor ?? ""}
            onChange={(e) => set({ corridor: e.target.value || undefined })}
          >
            <option value="">All corridors</option>
            {CORRIDORS.map((c) => (
              <option key={c} value={c}>
                {formatCorridor(c)}
              </option>
            ))}
          </Select>
        )}
      </FormField>

      <FormField label="Policy" error={problems.policy} className="w-full sm:w-[calc(50%-0.5rem)] xl:w-48">
        {({ invalid, ...control }) => (
          <Select
            {...control}
            invalid={invalid}
            value={filters.policy ?? ""}
            onChange={(e) => set({ policy: (e.target.value || undefined) as PolicyKey | undefined })}
          >
            <option value="">All policies</option>
            {(Object.keys(POLICY_NAMES) as PolicyKey[]).map((p) => (
              <option key={p} value={p}>
                {POLICY_NAMES[p]}
              </option>
            ))}
          </Select>
        )}
      </FormField>

      <FormField label="From (included)" error={problems.from} className="w-full sm:w-[calc(50%-0.5rem)] xl:w-40">
        {({ invalid, ...control }) => (
          <Input
            {...control}
            invalid={invalid}
            type="date"
            value={filters.from ?? ""}
            onChange={(e) => set({ from: e.target.value || undefined })}
          />
        )}
      </FormField>

      <FormField label="To (not included)" error={problems.to} className="w-full sm:w-[calc(50%-0.5rem)] xl:w-40">
        {({ invalid, ...control }) => (
          <Input
            {...control}
            invalid={invalid}
            type="date"
            value={filters.to ?? ""}
            onChange={(e) => set({ to: e.target.value || undefined })}
          />
        )}
      </FormField>

      {hasDashboardFilters(filters) ? (
        <Button variant="tertiary" size="sm" className="mb-1" onClick={() => onChange({})}>
          Clear filters
        </Button>
      ) : null}

      {/* The window the filters resolved to: their answer, so it ends the row
          rather than floating over the figures below. */}
      {trailing ? <div className="ml-auto self-end pb-1">{trailing}</div> : null}
    </section>
  );
}
