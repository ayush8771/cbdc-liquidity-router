import { DashboardDesktop } from "./DashboardDesktop";

/**
 * Dashboard. One implementation at every width: the approved layout adapts
 * from a three-zone page at 1280px to a single column on a phone, so the
 * second, narrow-only dashboard that used to render below 1024px is gone and
 * no figure or disclosure now depends on the viewport.
 */
export function DashboardPage() {
  return <DashboardDesktop />;
}
