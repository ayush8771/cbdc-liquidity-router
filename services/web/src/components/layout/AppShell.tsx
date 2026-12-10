import { useLayoutEffect, useRef } from "react";
import { Outlet } from "react-router-dom";
import { DevAuthBanner } from "./DevAuthBanner";
import { MobileHeader } from "./MobileHeader";
import { Sidebar } from "./Sidebar";

/**
 * Layout for every signed-in screen: banner, navigation, and the page in a column up to 1360px wide.
 *
 * The banner's real height is published as the CSS variable --banner-h on the shell, and follows it if the
 * banner wraps or grows, so the sidebar can size itself to the space actually left under the banner.
 */
export function AppShell() {
  const shellRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const banner = bannerRef.current;
    if (!shell || !banner) return;
    const publish = () => shell.style.setProperty("--banner-h", `${banner.getBoundingClientRect().height}px`);
    publish();
    // Without ResizeObserver (old browsers, jsdom) the height is measured once; the sidebar still works.
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(publish);
    observer.observe(banner);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={shellRef} className="flex min-h-screen flex-col">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div ref={bannerRef}>
        <DevAuthBanner />
      </div>
      <div className="flex flex-1 flex-col lg:flex-row">
        <Sidebar />
        <MobileHeader />
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
          <div className="mx-auto w-full max-w-content px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
