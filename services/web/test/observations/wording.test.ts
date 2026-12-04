import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// AD-6 §6 and D-15, the wording half of Phase 3.5-S slice S-4: the interface
// must never claim that routing runs on live data, because it does not —
// routing is simulation-based and every observed value is display or context
// only. The 3.5-S authorization §6 criterion 4 asks for exactly this check as
// a test; until now there was none.
//
// It scans the shipped source rather than one rendered component, so a
// forbidden phrase cannot slip in through a screen this suite happens not to
// render.

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src");

/** AD-6 §6: these and their equivalents are not used. */
const FORBIDDEN = [
  "live routing",
  "routing on live data",
  "real-time optimal route",
  "real-time optimal routing",
  "realtime optimal route",
  "live data routing",
  "routed on live",
  "live route",
];

/**
 * Source with comments removed. A comment that documents the prohibition —
 * "this says nothing about live routing (D-15)" — is not a violation of it,
 * and counting it would push authors towards deleting the explanation. Only
 * text that can reach a user is scanned.
 */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe("AD-6 §6 / D-15: the interface never claims routing runs on live data", () => {
  const files = sourceFiles(SRC);

  it("finds source files to scan, so the check cannot pass by scanning nothing", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it.each(FORBIDDEN)('never uses the phrase "%s"', (phrase) => {
    const offenders = files
      .filter((file) => withoutComments(readFileSync(file, "utf8")).toLowerCase().includes(phrase))
      .map((file) => path.relative(SRC, file));
    expect(offenders).toEqual([]);
  });

  it('states that observations are context only, in the words AD-6 §6 requires', () => {
    const panel = readFileSync(path.join(SRC, "features/observations/ObservationPanel.tsx"), "utf8");
    // AD-6 §6: "Observations are shown for context. They do not affect routing."
    expect(panel).toContain("They do not affect routing");
  });
});
