import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "../../lib/cx";

export type TooltipTriggerProps = {
  "aria-describedby": string;
};

type TooltipProps = {
  /**
   * Supplementary text only. Anything a user needs must also be visible without
   * hovering: the tooltip repeats or elaborates, it never holds the only copy.
   */
  content: ReactNode;
  /** Preferred side. It flips to the other side when there is no room. */
  placement?: "top" | "bottom";
  /** Renders the focusable trigger with the id that links it to the tooltip (like FormField). */
  children: (trigger: TooltipTriggerProps) => ReactNode;
};

const GAP = 8;
const MARGIN = 8;
const CLOSE_DELAY_MS = 120;

type Position = { top: number; left: number };

/**
 * A hover and keyboard-focus tooltip. It opens when the trigger is hovered or
 * focused, stays open while the pointer is over it (WCAG 1.4.13), and closes on
 * Escape, blur or pointer leave. It is portalled to <body> and positioned with
 * `fixed`, so it is never clipped by a scrolling table or a blurred card, and it
 * is clamped to the viewport so it works near the edges.
 */
export function Tooltip({ content, placement = "top", children }: TooltipProps) {
  const id = useId();
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const focused = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);

  const show = useCallback(() => {
    clearTimeout(closeTimer.current);
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      if (!focused.current) setOpen(false);
    }, CLOSE_DELAY_MS);
  }, []);
  const hideNow = useCallback(() => {
    clearTimeout(closeTimer.current);
    setOpen(false);
  }, []);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const place = useCallback(() => {
    const trigger = wrapperRef.current?.getBoundingClientRect();
    const tip = tipRef.current?.getBoundingClientRect();
    if (!trigger || !tip) return;
    const roomAbove = trigger.top - GAP - MARGIN;
    const roomBelow = window.innerHeight - trigger.bottom - GAP - MARGIN;
    const onTop = placement === "top" ? roomAbove >= tip.height || roomAbove >= roomBelow : roomBelow < tip.height && roomAbove > roomBelow;
    const top = onTop ? trigger.top - GAP - tip.height : trigger.bottom + GAP;
    const centred = trigger.left + trigger.width / 2 - tip.width / 2;
    const left = Math.max(MARGIN, Math.min(centred, window.innerWidth - tip.width - MARGIN));
    setPosition({ top: Math.max(MARGIN, Math.min(top, window.innerHeight - tip.height - MARGIN)), left });
  }, [placement]);

  // Measure after the tooltip is in the DOM, and keep it in place while open.
  useLayoutEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") hideNow();
    };
    place();
    document.addEventListener("keydown", dismiss);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("keydown", dismiss);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place, content, hideNow]);

  return (
    <>
      <span
        ref={wrapperRef}
        className="inline-flex"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={() => {
          focused.current = true;
          show();
        }}
        onBlur={() => {
          focused.current = false;
          if (!wrapperRef.current?.matches(":hover") && !tipRef.current?.matches(":hover")) hideNow();
        }}
      >
        {children({ "aria-describedby": id })}
      </span>
      {/* Always in the DOM so aria-describedby resolves; only visible while open. */}
      {createPortal(
        <span
          ref={tipRef}
          id={id}
          role="tooltip"
          onMouseEnter={show}
          onMouseLeave={hide}
          style={{ top: position?.top ?? 0, left: position?.left ?? 0 }}
          className={cx(
            "fixed z-50 max-w-[min(20rem,calc(100vw-16px))] break-words rounded-card border border-line bg-surface-floating px-3 py-2 text-meta text-ink-body shadow-glow",
            "transition-opacity duration-hover ease-command",
            open && position ? "opacity-100" : "pointer-events-none invisible opacity-0",
          )}
        >
          {content}
        </span>,
        document.body,
      )}
    </>
  );
}
