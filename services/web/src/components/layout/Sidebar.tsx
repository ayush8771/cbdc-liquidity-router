import { NAVIGATION } from "../../app/navigation";
import { useDataMode } from "../../api/dataMode";
import { useAuth } from "../../auth/AuthContext";
import { Button, ButtonLink } from "../ui/Button";
import { StatusIndicator } from "../ui/StatusIndicator";
import { NavItem } from "./NavItem";
import { Wordmark } from "./Wordmark";

type SidebarNavProps = { onNavigate?: () => void };

/** The navigation list, shared by the desktop sidebar and the mobile menu. */
export function SidebarNav({ onNavigate }: SidebarNavProps) {
  return (
    <ul className="space-y-1">
      {NAVIGATION.map((item) => (
        <li key={item.to}>
          <NavItem {...item} onNavigate={onNavigate} />
        </li>
      ))}
    </ul>
  );
}

/** Session area. It names the user only after GET /api/v1/auth/me has accepted the token. */
export function SessionPanel() {
  const { status, user, signOut } = useAuth();

  if (status === "signedIn" && user) {
    return (
      <div className="space-y-3 rounded-card border border-line-subtle bg-surface-card p-4">
        <div className="space-y-1">
          <p className="text-meta text-ink-muted">Signed in as</p>
          <p className="break-all text-ui text-ink-body">{user.email}</p>
          <p className="text-meta text-ink-muted">
            Role: <span className="text-ink-body">{user.role}</span>
          </p>
        </div>
        <Button variant="secondary" size="sm" className="w-full" onClick={signOut}>
          Sign out
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-card border border-line-subtle bg-surface-card p-4">
      <p className="text-meta text-ink-muted">
        {status === "restoring" ? "Checking your session…" : "Not signed in."}
      </p>
      <ButtonLink to="/sign-in" variant="secondary" size="sm" className="w-full">
        Sign in
      </ButtonLink>
    </div>
  );
}

/**
 * Left sidebar, shown from the lg breakpoint. It is the app's one glass surface in
 * the shell (a single blur, nothing nested), and it stays in view while the page scrolls.
 */
export function Sidebar() {
  const live = useDataMode() === "live";
  return (
    <aside className="glass hidden w-sidebar shrink-0 border-0 border-r border-line-subtle lg:block">
      {/* The glass spans the full page height; its content sticks to the top while the page scrolls.
          Its height is the viewport minus the banner's measured height (--banner-h, set by AppShell), so the
          session area stays on screen whatever size the banner is. */}
      <div className="lg:sticky lg:top-0 lg:flex lg:h-[calc(100dvh-var(--banner-h,0px))] lg:flex-col">
        <div className="space-y-5 px-6 pb-5 pt-7">
          <Wordmark />
          <StatusIndicator tone={live ? "success" : "neutral"} label={live ? "API mode" : "Preview data"} />
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3">
          <SidebarNav />
        </nav>
        <div className="p-4">
          <SessionPanel />
        </div>
      </div>
    </aside>
  );
}
