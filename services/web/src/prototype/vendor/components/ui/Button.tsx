import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { cx } from "../../../../lib/cx";

export type ButtonVariant = "primary" | "secondary" | "tertiary";
export type ButtonSize = "md" | "sm";

const base =
  "inline-flex items-center justify-center gap-2 rounded-pill font-sans text-ui font-medium " +
  "transition-[color,background-color,border-color,box-shadow,filter] duration-hover ease-command " +
  // The keyboard focus ring is a box-shadow: leave it out of the transition while focus-visible so it
  // appears immediately. Hover colour and glow transitions are unchanged.
  "focus-visible:[transition-property:color,background-color,border-color,filter] " +
  "disabled:cursor-not-allowed aria-disabled:cursor-not-allowed";

const variants: Record<ButtonVariant, string> = {
  // The single most important action in a viewport: signal-cyan fill, navy text.
  // The glow appears on hover only; resting buttons never glow.
  primary:
    "bg-signal text-black hover:brightness-110 hover:shadow-glow active:brightness-95 active:shadow-none " +
    "disabled:bg-graphite disabled:text-ink-disabled disabled:shadow-none disabled:brightness-100",
  // Glass outline: a signal hairline over the surface, tinted on hover.
  secondary:
    "border border-signal/50 bg-surface-panel/40 text-paper-white " +
    "hover:border-signal hover:bg-signal/10 active:bg-signal/[0.16] " +
    "disabled:border-line disabled:bg-transparent disabled:text-ink-disabled disabled:hover:bg-transparent",
  // Minimal text action.
  tertiary:
    "bg-transparent text-ink-muted hover:text-signal active:text-paper-white " +
    "disabled:text-ink-disabled disabled:hover:text-ink-disabled",
};

const sizes: Record<ButtonSize, Record<ButtonVariant, string>> = {
  md: { primary: "px-5 py-2.5", secondary: "px-5 py-2.5", tertiary: "px-2 py-2" },
  sm: { primary: "px-4 py-1.5", secondary: "px-4 py-1.5", tertiary: "px-1.5 py-1" },
};

export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cx(base, variants[variant], sizes[size][variant], className);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconStart?: ReactNode;
  iconEnd?: ReactNode;
};

export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  className,
  iconStart,
  iconEnd,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={buttonClasses(variant, size, className)} {...rest}>
      {iconStart}
      {children}
      {iconEnd}
    </button>
  );
}

type ButtonLinkProps = LinkProps & { variant?: ButtonVariant; size?: ButtonSize };

/** A router link styled as a button, for navigation actions. */
export function ButtonLink({ variant = "secondary", size = "md", className, ...rest }: ButtonLinkProps) {
  return <Link className={buttonClasses(variant, size, typeof className === "string" ? className : undefined)} {...rest} />;
}
