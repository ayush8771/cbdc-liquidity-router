import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../../../../lib/cx";

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "section" | "div" | "article";
  /**
   * "card" is Onyx (level 1), "panel" is Carbon (level 2). "glass" is the blurred
   * surface (see .glass in globals.css): use it on top-level cards only, never
   * nested inside another glass surface or on rows.
   */
  surface?: "card" | "panel" | "glass";
  padded?: boolean;
  /** Marks a selected or active card with the single glow level. Resting cards never glow. */
  glow?: boolean;
};

/** 10px radius, 1px hairline, 24px padding. */
export function Card({ as: Tag = "section", surface = "card", padded = true, glow = false, className, ...rest }: CardProps) {
  return (
    <Tag
      className={cx(
        "rounded-card border transition-[border-color,box-shadow] duration-panel ease-command",
        surface === "glass"
          ? "glass"
          : cx("border-line-subtle", surface === "card" ? "bg-surface-card" : "bg-surface-panel"),
        glow ? "border-signal/40 shadow-glow" : "shadow-[inset_0_1px_0_rgb(var(--c-paper-white)/0.04)]",
        padded && "p-card",
        className,
      )}
      {...rest}
    />
  );
}

type CardHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Heading level inside the page outline. */
  level?: "h2" | "h3";
};

export function CardHeader({ title, description, actions, level: H = "h2" }: CardHeaderProps) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <H className="text-body-sm font-medium text-ink-primary">{title}</H>
        {description ? <p className="text-ui text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}
