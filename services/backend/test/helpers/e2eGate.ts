/**
 * Turns an integration suite's skip reason into a hard failure when the
 * environment says these suites are mandatory.
 *
 * Locally a missing `DATABASE_URL` or a missing Python ingestion component
 * skips, as every other integration suite does. In CI the
 * `phase34-handoff-e2e` job sets `CBDC_REQUIRE_E2E=1`, and then a missing
 * prerequisite **throws at module load**, failing the file. A describe-level
 * skip reports zero tests, which the no-skip JUnit check cannot see, so the
 * throw is what makes "mandatory" real.
 */
export function e2eGate(reason: string | false): string | false {
  if (reason === false) return false;
  if (process.env.CBDC_REQUIRE_E2E === "1") {
    throw new Error(
      `CBDC_REQUIRE_E2E=1, so this suite may not skip, but ${reason}. ` +
        "Provide the prerequisite or unset CBDC_REQUIRE_E2E.",
    );
  }
  return reason;
}
