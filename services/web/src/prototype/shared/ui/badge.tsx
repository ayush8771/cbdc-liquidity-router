import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { Badge as ShadcnBadge } from "./shadcn/badge";
import { MANDATORY_LABELS, type MandatoryLabelKey } from "../../../lib/labels";
import { POLICY_NAMES, type Outcome, type PolicyKey, type PolicyTier } from "../../../features/transactions/types";

/*
 * The official shadcn/ui Badge (./shadcn/badge), outline variant, with the prototype's status tones layered on
 * through className: square 4px corners (informational, never mistaken for a pressable chip). Below it, the
 * prototype copies of MandatoryLabel, OutcomeBadge, PolicyCell and ProvenanceChip: same words (lib/labels,
 * POLICY_NAMES) and the same tone mapping.
 */
export type BadgeVariant = "outline" | "category" | "success" | "warning" | "danger" | "signal" | "iris" | "muted" | "plain";

const tones: Record<BadgeVariant, string> = {
  plain: "", // shape only: the call site keeps its own border and text colours unchanged

  outline: "border-line-control text-ink-primary",
  muted: "border-line text-ink-secondary",
  category: "border-copper/60 text-copper",
  success: "border-status-success/50 bg-status-success/[0.08] text-status-success",
  warning: "border-status-warning/50 bg-status-warning/[0.08] text-status-warning",
  danger: "border-status-danger/50 bg-status-danger/[0.08] text-status-danger",
  signal: "border-signal/50 bg-signal/[0.08] text-signal",
  iris: "border-iris/50 bg-iris/[0.08] text-iris",
};

/** Prototype tone classes, merged over the official badge classes by the Badge below. */
export function badgeVariants({ variant = "outline" }: { variant?: BadgeVariant } = {}, className?: string) {
  return cn("gap-1.5 whitespace-nowrap rounded-[4px] px-2 text-meta font-medium leading-4", tones[variant], className);
}

type BadgeProps = HTMLAttributes<HTMLDivElement> & { variant?: BadgeVariant };

export function Badge({ variant, className, ...rest }: BadgeProps) {
  return <ShadcnBadge variant="outline" className={badgeVariants({ variant }, className)} {...rest} />;
}

const MANDATORY_VARIANT: Record<Exclude<MandatoryLabelKey, "devAuthBanner">, BadgeVariant> = {
  simulated: "outline",
  userSuppliedState: "outline",
  experimental: "warning",
  placeholderWeights: "outline",
  defaultWaterfall: "category",
  syntheticVenue: "outline",
};

/** A required provenance or policy label (arch §5.3). Text is never reworded. */
export function MandatoryLabel({ kind, className }: { kind: Exclude<MandatoryLabelKey, "devAuthBanner">; className?: string }) {
  return (
    <Badge variant={MANDATORY_VARIANT[kind]} className={className}>
      {MANDATORY_LABELS[kind]}
    </Badge>
  );
}

const OUTCOME: Record<Outcome, { label: string; variant: BadgeVariant }> = {
  completed: { label: "Completed", variant: "success" },
  partial: { label: "Partial", variant: "warning" },
  rejected: { label: "Rejected", variant: "outline" },
  failed: { label: "Failed", variant: "danger" },
};

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const { label, variant } = OUTCOME[outcome];
  return <Badge variant={variant}>{label}</Badge>;
}

export function PolicyCell({ policy, tier }: { policy: PolicyKey; tier: PolicyTier | null }) {
  if (policy === "waterfall" && tier === "default") return <MandatoryLabel kind="defaultWaterfall" />;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-iris">{POLICY_NAMES[policy] ?? policy}</span>
      {tier === "experimental" ? <MandatoryLabel kind="experimental" /> : null}
    </span>
  );
}

/** Where a value comes from: dashed, so source metadata never reads as a status. */
export function ProvenanceChip({ label, prefix, caution = false, className }: { label: string; prefix?: string; caution?: boolean; className?: string }) {
  return (
    <Badge variant={caution ? "category" : "iris"} className={cn("border-dashed", caution && "bg-copper/[0.06]", className)}>
      {prefix ? <span className="font-normal text-ink-muted">{prefix}</span> : null}
      <span>{label}</span>
    </Badge>
  );
}
