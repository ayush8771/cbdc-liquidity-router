import { NAVIGATION, type NavEntry } from "../../app/navigation";
import { Icon } from "../../components/ui/Icon";
import { cx } from "../../lib/cx";

// Each production route maps to the prototype page that stands in for it. Transaction details are reached from History only.
const PAGE: Record<string, string> = {
  "/": "/prototype-dashboard.html",
  "/transactions/new": "/prototype-new-transaction.html",
  "/transactions": "/prototype-history.html",
  "/compare": "/prototype-compare.html",
  "/network": "/prototype-network.html",
  "/bridges": "/prototype-bridge-monitor.html",
};

/*
 * Prototype-only grouping of the app's own NAVIGATION entries. The entries themselves (labels, icons, routes, order
 * within a group) come unchanged from src/app/navigation.ts; this only decides which heading each sits under. Any entry
 * not listed here still renders, under the last group, so nothing can silently drop out of the sidebar.
 */
const GROUPS: { label: string; routes: string[] }[] = [
  { label: "Operate", routes: ["/", "/transactions/new", "/transactions"] },
  { label: "Analyse", routes: ["/compare"] },
  { label: "Reference", routes: ["/network", "/bridges"] },
];

function grouped(): { label: string; items: NavEntry[] }[] {
  const placed = new Set(GROUPS.flatMap((g) => g.routes));
  const groups = GROUPS.map((g) => ({ label: g.label, items: NAVIGATION.filter((n) => g.routes.includes(n.to)) }));
  const rest = NAVIGATION.filter((n) => !placed.has(n.to));
  if (rest.length > 0) groups[groups.length - 1]!.items.push(...rest);
  return groups.filter((g) => g.items.length > 0);
}

function NavLink({ entry, on }: { entry: NavEntry; on: boolean }) {
  return (
    <a
      href={PAGE[entry.to]}
      aria-current={on ? "page" : undefined}
      className={cx(
        "group relative flex h-9 items-center gap-3 rounded-[8px] px-3 text-ui transition-colors duration-150 ease-command",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian",
        on ? "bg-surface-card font-medium text-ink-primary" : "text-ink-muted hover:bg-surface-card hover:text-ink-primary",
      )}
    >
      {/* The active marker: a short teal bar on the leading edge, inset so it reads as an indicator, not a border. */}
      {on ? <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-signal" /> : null}
      <Icon name={entry.icon} size={18} className={cx("shrink-0 transition-colors duration-150", on ? "text-signal" : "text-ink-subtle group-hover:text-ink-secondary")} />
      <span className="truncate">{entry.label}</span>
    </a>
  );
}

/** The prototype sidebar's navigation: the same entries as the app's, grouped, linking between the prototype pages. */
export function ProtoNavItems({ active }: { active: string }) {
  return (
    <div className="space-y-6">
      {grouped().map((g) => (
        <div key={g.label}>
          <p className="mb-2 px-3 text-meta font-medium text-ink-subtle">{g.label}</p>
          <ul className="space-y-0.5">
            {g.items.map((n) => (
              <li key={n.to}>
                <NavLink entry={n} on={n.to === active} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The whole prototype sidebar, shared by all seven prototype pages so they cannot drift apart. */
export function ProtoRail({ active }: { active: string }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-sidebar shrink-0 flex-col border-r border-line-subtle bg-[rgb(13_13_15)] px-3 py-5 lg:flex">
      <a
        href={PAGE["/"]}
        className="flex items-center gap-3 rounded-[8px] px-3 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal"
      >
        {/* A flat mark: two nodes joined by a route, the product's own idea, in one solid colour. */}
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-signal/30 bg-signal/10">
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="rgb(var(--c-signal))" strokeWidth="1.5" strokeLinecap="round">
            <circle cx="3.5" cy="11" r="1.75" />
            <circle cx="12.5" cy="5" r="1.75" />
            <path d="M5 10 C 8 10, 8 6, 11 6" />
          </svg>
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-ui font-semibold text-ink-primary">CBDC Liquidity Router</span>
          <span className="block text-meta text-ink-subtle">Design prototype</span>
        </span>
      </a>

      <nav aria-label="Primary (static in this prototype)" className="mt-8">
        <ProtoNavItems active={active} />
      </nav>

      {/* Under the nav, not pinned with mt-auto: the rail is a full screen tall but starts below the prototype banners,
          so a pinned footer sat below the fold on first load. */}
      <div className="mt-8 flex items-center gap-3 border-t border-line-subtle px-3 pt-4">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-steel" />
        <div className="min-w-0">
          <p className="text-ui font-medium text-ink-secondary">Preview session</p>
          <p className="text-meta text-ink-subtle">Local demo data</p>
        </div>
      </div>
    </aside>
  );
}
