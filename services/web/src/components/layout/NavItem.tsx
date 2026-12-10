import { NavLink } from "react-router-dom";
import { cx } from "../../lib/cx";
import { Icon, type IconName } from "../ui/Icon";

type NavItemProps = {
  to: string;
  label: string;
  icon: IconName;
  onNavigate?: () => void;
};

/**
 * Navigation link: 14px Inter in Fog when inactive and Paper White when active
 * or hovered. The active link is marked three ways that don't depend on colour
 * alone: a left bar (a shape), a tinted background, and heavier text; the router
 * also sets aria-current="page". The bar and icon take the signal cyan.
 */
export function NavItem({ to, label, icon, onNavigate }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end
      onClick={onNavigate}
      className={({ isActive }) =>
        cx(
          "relative flex items-center gap-3 rounded-pill px-4 lg:rounded-card py-2.5 text-ui transition-colors duration-hover ease-command",
          isActive
            ? "font-medium text-paper-white lg:bg-signal/10 lg:font-semibold"
            : "font-medium text-ink-muted lg:hover:bg-paper-white/[0.05] hover:text-paper-white",
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            aria-hidden="true"
            className={cx(
              "absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-indicator bg-paper-white lg:h-5 lg:w-[3px] lg:bg-signal transition-opacity duration-hover",
              isActive ? "opacity-100" : "opacity-0",
            )}
          />
          <Icon name={icon} size={18} className={isActive ? "lg:text-signal" : undefined} />
          <span>{label}</span>
        </>
      )}
    </NavLink>
  );
}
