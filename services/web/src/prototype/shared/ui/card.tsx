import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { Card as ShadcnCard } from "./shadcn/card";

export { CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "./shadcn/card";

// Prototype look, applied on top of the official classes: one 10px radius, hairline border, no shadow.
const PROTO = "rounded-card shadow-none text-ink-body";

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "div" | "section" | "aside" | "header" | "figure" | "article";
  /** Selected/active card: a restrained teal hairline in place of the neutral one. */
  active?: boolean;
};

/*
 * The official shadcn/ui Card (./shadcn/card). The official Card is always a <div> and has no asChild, so for
 * a landmark element (section, aside, figure...) the same official class list is applied to that element.
 */
export function Card({ as: Tag = "div", active = false, className, ...rest }: CardProps) {
  const classes = cn(PROTO, active ? "border-signal/30" : "border-line-subtle", className);
  if (Tag === "div") return <ShadcnCard className={classes} {...rest} />;
  // Same classes as the official Card (shadcn new-york card.tsx), kept verbatim.
  return <Tag className={cn("rounded-xl border bg-card text-card-foreground shadow", classes)} {...rest} />;
}

/** Elevated panel surface (#232326), for control panels that sit one level above the cards. */
export function cardElevated(className?: string) {
  return cn("rounded-card border border-line-subtle bg-surface-panel", className);
}
