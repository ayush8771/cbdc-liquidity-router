import { Link } from "react-router-dom";

/** Text-only product mark. Original to this app; no third-party branding. */
export function Wordmark({ to = "/" }: { to?: string }) {
  return (
    <Link to={to} className="inline-flex items-baseline gap-2 lg:items-center lg:gap-2.5 rounded-pill text-paper-white">
      {/* A static signal-cyan mark with a faint halo; it does not animate. */}
      <span
        aria-hidden="true"
        className="h-2 w-2 translate-y-[-1px] rounded-full bg-paper-white lg:h-2.5 lg:w-2.5 lg:translate-y-0 lg:bg-signal lg:shadow-[0_0_0_3px_rgb(var(--c-signal)/0.15),0_0_12px_rgb(var(--c-signal)/0.5)]"
      />
      <span className="text-ui font-semibold tracking-wide">CBDC Liquidity Router</span>
    </Link>
  );
}
