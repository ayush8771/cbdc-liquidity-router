/*
 * The routing-status type (AD-7 §5), declared HERE and not in the observation
 * module, so the status store never imports observation code (AD-6 B-8, and
 * the repository's no-restricted-imports rule). The stream decoder produces
 * this shape; the store and its indicator are its only readers.
 */
export type RouteStatus = {
  requestKind: "transaction" | "comparison";
  /** The persisted v0.4 record id: the §5.1(a) correlation key, never X-Request-Id. */
  recordId: string;
  status: "completed" | "failed";
  /** Server time the status was written, AD-4 timestamp format. */
  at: string;
  /** The v0.4 error code on a persisted failure, else null. */
  code: string | null;
};
