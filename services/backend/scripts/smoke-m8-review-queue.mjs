#!/usr/bin/env node
// Phase 3.6-L-partial S2: a SYNTHETIC-ONLY live smoke test of the M-8 read
// path and both database roles.
//
// It proves what the unit tests cannot: that `queue()` and `findItem()` work
// through the provenance VIEWS on a real database where `cbdc_app` holds no
// SELECT on "QuarantinedEvent" at all, and that the observed family is
// readable by `cbdc_review_reader_observed` and by nothing else.
//
// What it deliberately does NOT do: it inserts NO row with provenanceClass
// 'real'. Fabricating a real-provenance record would be a provenance lie in an
// append-only table that cannot be taken back, so the observed family is
// asserted to be READABLE AND EMPTY, which is the true state and is still a
// privilege assertion. Real rows arrive only through S3's intake, which is
// blocked.
//
//   CBDC_APP_DATABASE_URL            cbdc_app, the writer
//   CBDC_REVIEW_READER_DATABASE_URL  cbdc_review_reader_observed, the reader
//
// Both are required. Every check prints PASS or FAIL and the run exits
// non-zero on any failure, in the shape of verify-db-roles.mjs.
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { createPrismaReviewStore } from "../dist/review/store.js";

const appUrl = process.env.CBDC_APP_DATABASE_URL;
const readerUrl = process.env.CBDC_REVIEW_READER_DATABASE_URL;
if (!appUrl || !readerUrl) {
  console.error("CBDC_APP_DATABASE_URL and CBDC_REVIEW_READER_DATABASE_URL are both required");
  process.exit(2);
}

const results = [];
function record(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}
async function denied(name, run) {
  try {
    await run();
    record(name, false, "it was ALLOWED");
  } catch (error) {
    const code = /Code: `(\w+)`/.exec(String(error.message))?.[1] ?? "error";
    record(name, code === "42501", code === "42501" ? code : `denied, but with ${code}`);
  }
}

const app = new PrismaClient({ datasourceUrl: appUrl });
const reader = new PrismaClient({ datasourceUrl: readerUrl });
try {
  // The synthetic store: the writer's own connection, the synthetic view.
  const synthetic = createPrismaReviewStore(app);
  // The observed store: the SAME code, the family's view, on the reader's
  // connection. `app` is passed for ReviewRecord, which stays unsplit (D-5).
  const observed = createPrismaReviewStore(app, { family: "observed", reader });

  const eventId = randomUUID();
  const item = {
    eventId,
    eventType: "announcement",
    subject: "announcement.PHL",
    sourceId: "synthetic.announcements",
    reason: "REVIEW_REQUIRED",
    payloadHash: "0".repeat(64),
    sourceTimestamp: null,
    envelope: { note: "SYNTHETIC smoke fixture", provenance_class: "synthetic" },
    submittedBy: "m8-smoke",
  };

  record("M-8: quarantine() inserts a synthetic item on cbdc_app",
         (await synthetic.quarantine(item)) === true);
  record("M-8: a redelivery of the same event_id is a count, not an exception",
         (await synthetic.quarantine(item)) === false);

  const found = await synthetic.findItem(eventId);
  record("M-8: findItem() reads it back through the SYNTHETIC VIEW",
         found !== undefined && found.eventId === eventId,
         found === undefined ? "not found" : `eventType ${found.eventType}`);
  record("M-8: findItem() returns the envelope verbatim",
         found !== undefined && JSON.stringify(found.envelope) === JSON.stringify(item.envelope));

  const queued = await synthetic.queue(50);
  record("M-8: queue() lists the undecided item through the SYNTHETIC VIEW",
         queued.some((entry) => entry.eventId === eventId),
         `${queued.length} undecided`);
  record("M-8: queue() respects its limit", (await synthetic.queue(1)).length <= 1);

  // The observed family: readable by the reader role, and EMPTY, which is the
  // true state. No real row is fabricated.
  const observedQueue = await observed.queue(50);
  record("role: cbdc_review_reader_observed reads the OBSERVED VIEW",
         Array.isArray(observedQueue), `${observedQueue.length} rows`);
  record("the observed family is empty, as it must be before S3",
         observedQueue.length === 0);
  record("role: findItem() on the observed family finds the synthetic item NOWHERE",
         (await observed.findItem(eventId)) === undefined);

  // The boundary, from both sides.
  await denied("boundary: cbdc_app cannot read the observed family",
               () => createPrismaReviewStore(app, { family: "observed" }).queue(1));
  await denied("boundary: the reader cannot read the synthetic family",
               () => createPrismaReviewStore(app, { family: "synthetic", reader }).queue(1));
  await denied("boundary: cbdc_app cannot read the base table",
               () => app.$queryRawUnsafe('SELECT 1 FROM "QuarantinedEvent" LIMIT 1'));
  await denied("boundary: the reader cannot read the base table",
               () => reader.$queryRawUnsafe('SELECT 1 FROM "QuarantinedEvent" LIMIT 1'));
} finally {
  await app.$disconnect();
  await reader.$disconnect();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} smoke checks as specified`);
if (failed > 0) {
  console.error(`RESULT: FAIL (${failed} failing)`);
  process.exit(1);
}
console.log("RESULT: OK");
