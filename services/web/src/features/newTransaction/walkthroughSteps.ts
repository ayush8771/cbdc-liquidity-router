/*
 * The illustrative route walkthrough: five teaching steps along the corridor's geography.
 *
 * Every step here is a TEACHING DEVICE, not a backend stage. The engine has no vaults, no
 * custodians, no accounts, no hops and no settlement: routing is one decision that splits an
 * amount across a corridor's bridge venues. Nothing in this file is derived from a routing
 * result, and nothing in it may ever be — the backend-derived account of what happened is the
 * Routing journey panel, and the amounts are in Allocations. Keeping the two apart is the
 * point of this file being pure data with no result argument.
 */

export type WalkthroughStep = {
  id: "source" | "sourceVault" | "bridge" | "destinationVault" | "destination";
  title: string;
  detail: string;
};

/** The five steps, for a corridor's origin and destination place names. */
export function walkthroughSteps(origin: string, destination: string): WalkthroughStep[] {
  return [
    {
      id: "source",
      title: `Source country — ${origin}`,
      detail: "Where the corridor starts on the map. Nothing has moved yet.",
    },
    {
      id: "sourceVault",
      title: "Conceptual source vault",
      detail: "A placeholder for where value would be held on the sending side. No vault, custodian or account is modelled.",
    },
    {
      id: "bridge",
      title: "Cross-border bridge",
      detail: "The corridor's bridge venues. Which ones the decision used, and for how much, is in Allocations below.",
    },
    {
      id: "destinationVault",
      title: "Conceptual destination vault",
      detail: "The matching placeholder on the receiving side. Also a teaching device, not a modelled account.",
    },
    {
      id: "destination",
      title: `Destination country — ${destination}`,
      detail: "Where the corridor ends. No settlement, confirmation or receipt is implied.",
    },
  ];
}

export const WALKTHROUGH_STEP_COUNT = 5;

/**
 * Which step a replay at this progress (0 to 1) is on. The five steps divide the replay evenly;
 * progress at or past the end stays on the last step, so the caller decides when it is over.
 */
export function stepIndexAt(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  const index = Math.floor(progress * WALKTHROUGH_STEP_COUNT);
  return Math.min(WALKTHROUGH_STEP_COUNT - 1, Math.max(0, index));
}
