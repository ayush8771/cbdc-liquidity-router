import { describe, expect, it } from "vitest";
import {
  stepIndexAt,
  WALKTHROUGH_STEP_COUNT,
  walkthroughSteps,
} from "../src/features/newTransaction/walkthroughSteps";

describe("walkthroughSteps", () => {
  const steps = walkthroughSteps("United Kingdom", "Philippines");

  it("is the five geographic steps, in order, around the two places", () => {
    expect(steps.map((s) => s.id)).toEqual([
      "source",
      "sourceVault",
      "bridge",
      "destinationVault",
      "destination",
    ]);
    expect(steps).toHaveLength(WALKTHROUGH_STEP_COUNT);
    expect(steps[0]!.title).toBe("Source country — United Kingdom");
    expect(steps[4]!.title).toBe("Destination country — Philippines");
  });

  it("calls the two vaults conceptual, because the engine models neither", () => {
    expect(steps[1]!.title).toContain("Conceptual");
    expect(steps[3]!.title).toContain("Conceptual");
    expect(steps[1]!.detail).toContain("No vault, custodian or account is modelled");
  });

  it("sends the reader to Allocations for what actually happened", () => {
    expect(steps[2]!.detail).toContain("Allocations");
  });

  it("claims no settlement, confirmation or receipt", () => {
    expect(steps[4]!.detail).toContain("No settlement, confirmation or receipt is implied");
  });
});

describe("stepIndexAt", () => {
  it("divides the replay evenly between the five steps", () => {
    expect(stepIndexAt(0)).toBe(0);
    expect(stepIndexAt(0.19)).toBe(0);
    expect(stepIndexAt(0.2)).toBe(1);
    expect(stepIndexAt(0.5)).toBe(2);
    expect(stepIndexAt(0.79)).toBe(3);
    expect(stepIndexAt(0.999)).toBe(4);
  });

  it("stays inside the five steps for progress outside 0 to 1, or for nonsense", () => {
    expect(stepIndexAt(1)).toBe(4);
    expect(stepIndexAt(5)).toBe(4);
    expect(stepIndexAt(-1)).toBe(0);
    expect(stepIndexAt(Number.NaN)).toBe(0);
  });
});
