#!/usr/bin/env node
// Verifies the Phase 3.2 privilege split against a live database
// (AD-11 Part A §5; D-27 §6 test X-1 and the role assertions).
//
// Needs a database with the migrations and db-roles.sql applied, and the
// cbdc_app connection URL in CBDC_APP_DATABASE_URL (or APP_DATABASE_URL). It
// is NOT part of `npm test`, because the unit suite needs no database.
//
//   node scripts/verify-db-roles.mjs
//
// Exits non-zero on the first mismatch. Prints no URL and no password.
//
// It writes one SecurityEvent row and one Session row, and removes the Session
// row again. The SecurityEvent row stays, because the table is append-only by
// design and cbdc_app cannot delete from it — that is the property under test.

import { PrismaClient } from "@prisma/client";

const url = process.env.CBDC_APP_DATABASE_URL ?? process.env.APP_DATABASE_URL;
if (!url) {
  console.error("CBDC_APP_DATABASE_URL is required: the cbdc_app connection string.");
  process.exit(2);
}
const userId = process.env.CBDC_VERIFY_USER_ID ?? "u-analyst-1";
// Phase 3.3-L S2 (owner approval M-1 to M-4): the observed-family reader's
// connection. When it is absent the checks that need that role are reported as
// NOT RUN -- never as passes -- and the half of the boundary that IS checkable
// from cbdc_app alone still runs.
const observedUrl = process.env.CBDC_OBS_READER_DATABASE_URL;
// Phase 3.6-L-partial S2 (owner approvals Z-3, Z-4, Z-7): the REVIEW queue's
// observed-family reader. Same discipline -- absent, its checks are NOT RUN,
// never passes.
const reviewReaderUrl = process.env.CBDC_REVIEW_READER_DATABASE_URL;

const prisma = new PrismaClient({ datasourceUrl: url });
const observed = observedUrl === undefined ? undefined : new PrismaClient({ datasourceUrl: observedUrl });
const reviewReader = reviewReaderUrl === undefined
  ? undefined
  : new PrismaClient({ datasourceUrl: reviewReaderUrl });
const SESSION_ID = "f".repeat(64);
// Phase 3.6-S fixtures. Fixed UUIDs, and the four inserts that must be ALLOWED
// carry ON CONFLICT DO NOTHING, so a re-run behaves identically: these tables
// are append-only, so nothing can be cleaned up between runs, and what is under
// test is the privilege and the CHECK constraints -- a CHECK violation still
// raises, while a repeat of the same row does not.
const QUARANTINE_ID = "3a6c0001-0000-4000-8000-00000000d601";
const REVIEWER_REF = "3a6c0002-0000-4000-8000-00000000d602";
/** A column it is safe to name in an UPDATE that must be refused. */
const UPDATABLE = {
  QuarantinedEvent: "reason",
  ReviewRecord: "reason",
  ReviewerIdentity: "kind",
  KnowledgeUpdate: "factId",
};
const results = [];

/** Runs one statement and records whether it was allowed. */
async function attempt(name, expected, sql) {
  let allowed;
  let code = "";
  try {
    await prisma.$executeRawUnsafe(sql);
    allowed = true;
  } catch (error) {
    allowed = false;
    code = /Code: `(\w+)`/.exec(String(error.message))?.[1] ?? "unknown";
  }
  const actual = allowed ? "allowed" : "denied";
  results.push({ name, expected, actual, code, ok: actual === expected });
}

/** The same, on the REVIEW queue's observed-family reader's connection. */
async function attemptReviewReader(name, expected, sql) {
  if (reviewReader === undefined) {
    results.push({ name, expected, actual: "not run", code: "no CBDC_REVIEW_READER_DATABASE_URL", ok: false, notRun: true });
    return;
  }
  let allowed;
  let code = "";
  try {
    await reviewReader.$executeRawUnsafe(sql);
    allowed = true;
  } catch (error) {
    allowed = false;
    code = /Code: `(\w+)`/.exec(String(error.message))?.[1] ?? "unknown";
  }
  results.push({ name, expected, actual: allowed ? "allowed" : "denied", code,
                 ok: (allowed ? "allowed" : "denied") === expected });
}

/** The same, on the observed-family reader's connection. */
async function attemptObserved(name, expected, sql) {
  if (observed === undefined) {
    results.push({ name, expected, actual: "not run", code: "no CBDC_OBS_READER_DATABASE_URL", ok: false, notRun: true });
    return;
  }
  let allowed;
  let code = "";
  try {
    await observed.$executeRawUnsafe(sql);
    allowed = true;
  } catch (error) {
    allowed = false;
    code = /Code: `(\w+)`/.exec(String(error.message))?.[1] ?? "unknown";
  }
  const actual = allowed ? "allowed" : "denied";
  results.push({ name, expected, actual, code, ok: actual === expected });
}

const q = (s) => `$x$${s}$x$`;

try {
  // Read and append on the Phase 2 business and audit tables.
  await attempt("SELECT User", "allowed", 'SELECT 1 FROM "User" LIMIT 1');
  // contract §6.1 append-only, enforced by privilege, not by convention.
  await attempt("UPDATE AuditLog", "denied", 'UPDATE "AuditLog" SET action = action WHERE false');
  await attempt("DELETE AuditLog", "denied", 'DELETE FROM "AuditLog" WHERE false');
  await attempt("UPDATE TransactionRequest", "denied", 'UPDATE "TransactionRequest" SET "id" = "id" WHERE false');
  await attempt("DELETE Comparison", "denied", 'DELETE FROM "Comparison" WHERE false');
  // P-7 SecurityEvent: INSERT only. The application can never read, alter or
  // remove a security event.
  await attempt(
    "INSERT SecurityEvent",
    "allowed",
    `INSERT INTO "SecurityEvent"(id, action, outcome, detail) VALUES (gen_random_uuid(), ${q("login")}, ${q("success")}, ${q("verify-db-roles")})`,
  );
  await attempt("SELECT SecurityEvent", "denied", 'SELECT 1 FROM "SecurityEvent" LIMIT 1');
  await attempt("UPDATE SecurityEvent", "denied", 'UPDATE "SecurityEvent" SET outcome = outcome WHERE false');
  await attempt("DELETE SecurityEvent", "denied", 'DELETE FROM "SecurityEvent" WHERE false');
  await attempt(
    "SecurityEvent action CHECK",
    "denied",
    `INSERT INTO "SecurityEvent"(id, action, outcome) VALUES (gen_random_uuid(), ${q("not-an-action")}, ${q("success")})`,
  );
  await attempt(
    "SecurityEvent outcome CHECK",
    "denied",
    `INSERT INTO "SecurityEvent"(id, action, outcome) VALUES (gen_random_uuid(), ${q("login")}, ${q("maybe")})`,
  );
  // P-8 Session: the one mutable table (AD-10 §5.6 carves it out).
  await attempt(
    "INSERT Session",
    "allowed",
    `INSERT INTO "Session"("idSha256", "userId", "expiresAt", "idpIssuer", "idpSubject") VALUES (${q(SESSION_ID)}, ${q(userId)}, now() + interval ${q("8 hours")}, ${q("verify")}, ${q("verify")})`,
  );
  await attempt("UPDATE Session", "allowed", `UPDATE "Session" SET "lastSeenAt" = now() WHERE "idSha256" = ${q(SESSION_ID)}`);
  await attempt(
    "Session expiry CHECK",
    "denied",
    `INSERT INTO "Session"("idSha256", "userId", "createdAt", "expiresAt", "idpIssuer", "idpSubject") VALUES (${q("e".repeat(64))}, ${q(userId)}, now(), now() - interval ${q("1 hour")}, ${q("v")}, ${q("v")})`,
  );
  await attempt("DELETE Session", "allowed", `DELETE FROM "Session" WHERE "idSha256" = ${q(SESSION_ID)}`);
  // The one column the application may rewrite after inserting it
  // (src/db/exactEngineResponse.ts), granted COLUMN-scoped so that every other
  // column of these three tables stays immutable. WHERE false touches no row:
  // what is under test is the privilege, not the data.
  for (const table of ["RoutingDecision", "Comparison", "Explanation"]) {
    await attempt(
      `UPDATE ${table}.engineResponse`,
      "allowed",
      `UPDATE "${table}" SET "engineResponse" = "engineResponse" WHERE false`,
    );
    await attempt(`DELETE ${table}`, "denied", `DELETE FROM "${table}" WHERE false`);
  }
  // The column grant must not have widened into a whole-table UPDATE.
  await attempt(
    "UPDATE RoutingDecision.policy",
    "denied",
    'UPDATE "RoutingDecision" SET "policy" = "policy" WHERE false',
  );
  await attempt(
    "UPDATE Explanation.id",
    "denied",
    'UPDATE "Explanation" SET "id" = "id" WHERE false',
  );
  // ---- Phase 3.7-S: the durable handoff's three tables ----
  // Owner authorization of 5 December 2026 (docs/PHASE3_37S_HANDOFF_GRANT.md):
  // the MINIMUM the handoff performs, and nothing else. Before it, the backend
  // exited 1 at start-up on this role with "permission denied for table
  // ObservationHandoffCursor", so these checks are the live evidence that the
  // grant is both sufficient and still narrow.
  for (const table of ["ObservationConsumerPosition", "ObservationHandoffCursor"]) {
    await attempt(`SELECT ${table}`, "allowed", `SELECT 1 FROM "${table}" LIMIT 1`);
    await attempt(`DELETE ${table}`, "denied", `DELETE FROM "${table}" WHERE false`);
  }
  await attempt("DELETE ObservationEvent", "denied", 'DELETE FROM "ObservationEvent" WHERE false');
  // ObservationEvent stays append-only by privilege: no UPDATE at all.
  await attempt(
    "UPDATE ObservationEvent",
    "denied",
    'UPDATE "ObservationEvent" SET "subject" = "subject" WHERE false',
  );
  // The two cursors have a COLUMN-scoped UPDATE. The columns the compare-and-set
  // depends on are the identities, and they must stay unwritable.
  await attempt(
    "UPDATE ObservationConsumerPosition.positionXid",
    "allowed",
    'UPDATE "ObservationConsumerPosition" SET "positionXid" = "positionXid" WHERE false',
  );
  await attempt(
    "UPDATE ObservationConsumerPosition.consumerId",
    "denied",
    'UPDATE "ObservationConsumerPosition" SET "consumerId" = "consumerId" WHERE false',
  );
  await attempt(
    "UPDATE ObservationHandoffCursor.position",
    "allowed",
    'UPDATE "ObservationHandoffCursor" SET "position" = "position" WHERE false',
  );
  await attempt(
    "UPDATE ObservationHandoffCursor.sourceId",
    "denied",
    'UPDATE "ObservationHandoffCursor" SET "sourceId" = "sourceId" WHERE false',
  );
  // The sequence behind ObservationEvent.seq: without USAGE the INSERT fails,
  // which is why it is granted by name rather than by a blanket grant.
  await attempt(
    "USAGE ObservationEvent_seq_seq",
    "allowed",
    `SELECT nextval('"ObservationEvent_seq_seq"')`,
  );

  // ---- Phase 3.6-S: P-4, P-5 and P-10 (AD-11; owner decisions D-4, D-5) ----
  // SELECT and INSERT, and NOTHING else, so all three are append-only by
  // PRIVILEGE. These checks are the live evidence for acceptance test A-5 and
  // for the claim that a decision can never be edited or erased.
  // Phase 3.6-L-partial S2 changed ONE of these three: cbdc_app no longer holds
  // SELECT on "QuarantinedEvent" at all, because the isolation moved from the
  // CHECK to privilege. It reads the SYNTHETIC VIEW instead, asserted below.
  // The intent of this loop is unchanged and stronger: every one of the three
  // is append-only by privilege, and cbdc_app can read only what it may.
  // Phase 3.6-L (A-1/A-2): KnowledgeUpdate joins the same append-only-by-
  // privilege discipline -- SELECT and INSERT only, UPDATE and DELETE denied.
  for (const table of ["ReviewRecord", "ReviewerIdentity", "KnowledgeUpdate"]) {
    await attempt(`SELECT ${table}`, "allowed", `SELECT 1 FROM "${table}" LIMIT 1`);
    // WHERE false touches no row: the privilege is what is under test, not the
    // data, so these run safely against a populated database.
    await attempt(`UPDATE ${table}`, "denied", `UPDATE "${table}" SET "${UPDATABLE[table]}" = "${UPDATABLE[table]}" WHERE false`);
    await attempt(`DELETE ${table}`, "denied", `DELETE FROM "${table}" WHERE false`);
  }
  await attempt("UPDATE QuarantinedEvent", "denied",
    'UPDATE "QuarantinedEvent" SET reason = reason WHERE false');
  await attempt("DELETE QuarantinedEvent", "denied", 'DELETE FROM "QuarantinedEvent" WHERE false');

  // ---- Phase 3.6-L-partial S2: AD11-D5 isolation for "QuarantinedEvent" ----
  // R-Q1 to R-Q6 on cbdc_app. The base table is now WRITE-ONLY for it.
  await attempt("R-Q1 app base SELECT *", "denied", 'SELECT * FROM "QuarantinedEvent" LIMIT 1');
  await attempt("R-Q2 app base SELECT col", "denied", 'SELECT "eventId" FROM "QuarantinedEvent" LIMIT 1');
  await attempt("R-Q3 app observed view", "denied", 'SELECT 1 FROM "QuarantinedEventObserved" LIMIT 1');
  await attempt("R-Q4 app synthetic view", "allowed", 'SELECT 1 FROM "QuarantinedEventSynthetic" LIMIT 1');
  await attempt("R-Q5 app TRUNCATE base", "denied", 'TRUNCATE "QuarantinedEvent"');
  // The CHECK is now a DOMAIN constraint, not the isolation. Its bounds are
  // asserted WITHOUT writing a row labelled 'real': a provenance lie in an
  // append-only table cannot be taken back, and labelling a synthetic fixture
  // 'real' is exactly what "real observed data must not be admitted" forbids.
  await attempt("R-Q6 CHECK refuses unknown class", "denied",
    `INSERT INTO "QuarantinedEvent"("eventId", "eventType", subject, "sourceId", reason, "payloadHash", envelope, "submittedBy", "provenanceClass")
     VALUES (gen_random_uuid(), ${q("announcement")}, ${q("announcement.PHL")}, ${q("synthetic.announcements")}, ${q("REVIEW_REQUIRED")},
             ${q("0".repeat(64))}, ${q("{}")}::jsonb, ${q(userId)}, ${q("derived")})`);

  // R-Q7 to R-Q12 on the review queue's observed reader: ONE view, nothing else.
  await attemptReviewReader("R-Q7 rev observed view", "allowed",
    'SELECT * FROM "QuarantinedEventObserved" LIMIT 1');
  await attemptReviewReader("R-Q8 rev synthetic view", "denied",
    'SELECT * FROM "QuarantinedEventSynthetic" LIMIT 1');
  await attemptReviewReader("R-Q9 rev base SELECT", "denied", 'SELECT * FROM "QuarantinedEvent" LIMIT 1');
  await attemptReviewReader("R-Q10 rev INSERT", "denied",
    `INSERT INTO "QuarantinedEvent"("eventId", "eventType", subject, "sourceId", reason, "payloadHash", envelope, "submittedBy")
     VALUES (gen_random_uuid(), ${q("announcement")}, ${q("x")}, ${q("synthetic.announcements")}, ${q("REVIEW_REQUIRED")},
             ${q("0".repeat(64))}, ${q("{}")}::jsonb, ${q(userId)})`);
  await attemptReviewReader("R-Q11 rev UPDATE view", "denied",
    'UPDATE "QuarantinedEventObserved" SET reason = reason WHERE false');
  await attemptReviewReader("R-Q12 rev DELETE view", "denied",
    'DELETE FROM "QuarantinedEventObserved" WHERE false');
  await attemptReviewReader("R-Q13 rev TRUNCATE base", "denied", 'TRUNCATE "QuarantinedEvent"');
  // It must hold nothing on the decision tables either, nor on the observation
  // family: one view is the whole grant.
  for (const table of ["ReviewRecord", "ReviewerIdentity", "ObservationEvent",
                       "ObservationEventObserved", "SecurityEvent", "User"]) {
    await attemptReviewReader(`R-Q14 rev ${table}`, "denied", `SELECT 1 FROM "${table}" LIMIT 1`);
  }
  await attemptReviewReader("R-Q15 rev CREATE TABLE", "denied",
    "CREATE TABLE cbdc_review_should_fail (x int)");
  // The intake and the decision must actually work on this role, or the
  // feature is dead on the OIDC path while passing on the owner-role dev path
  // -- the gap the 3.5-S2 ContextClaim grant closed.
  await attempt(
    "INSERT QuarantinedEvent",
    "allowed",
    `INSERT INTO "QuarantinedEvent"("eventId", "eventType", subject, "sourceId", reason, "payloadHash", envelope, "submittedBy")
     VALUES (${q(QUARANTINE_ID)}::uuid, ${q("announcement")}, ${q("announcement.PHL")}, ${q("synthetic.announcements")},
             ${q("REVIEW_REQUIRED")}, ${q("0".repeat(64))}, ${q("{}")}::jsonb, ${q(userId)})
     ON CONFLICT DO NOTHING`,
  );
  await attempt(
    "INSERT ReviewerIdentity enrolment",
    "allowed",
    `INSERT INTO "ReviewerIdentity"(id, kind, issuer, subject, "userId")
     VALUES (${q(REVIEWER_REF)}::uuid, ${q("enrolment")}, ${q("cbdc.user")}, ${q(`verify-${REVIEWER_REF}`)}, ${q(userId)})
     ON CONFLICT DO NOTHING`,
  );
  await attempt(
    "INSERT ReviewRecord",
    "allowed",
    `INSERT INTO "ReviewRecord"(id, "quarantineEventId", "evidenceDigest", outcome, "reviewerRef", reason)
     VALUES (gen_random_uuid(), ${q(QUARANTINE_ID)}::uuid, ${q("1".repeat(64))}, ${q("refused")}, ${q(REVIEWER_REF)}::uuid, ${q("verify-db-roles")})
     ON CONFLICT DO NOTHING`,
  );
  // One decision per item: the unique index, not a prior read, is what makes
  // two concurrent decisions safe.
  await attempt(
    "ReviewRecord one decision per item",
    "denied",
    `INSERT INTO "ReviewRecord"(id, "quarantineEventId", "evidenceDigest", outcome, "reviewerRef", reason)
     VALUES (gen_random_uuid(), ${q(QUARANTINE_ID)}::uuid, ${q("1".repeat(64))}, ${q("refused")}, ${q(REVIEWER_REF)}::uuid, ${q("again")})`,
  );
  // A refusal supersedes nothing, and an approval must name its superseding
  // event (AD-4 §6). Both halves of the CHECK are asserted.
  await attempt(
    "ReviewRecord approval needs supersedes",
    "denied",
    `INSERT INTO "ReviewRecord"(id, "quarantineEventId", "evidenceDigest", outcome, "reviewerRef", reason)
     VALUES (gen_random_uuid(), gen_random_uuid(), ${q("2".repeat(64))}, ${q("approved")}, ${q(REVIEWER_REF)}::uuid, ${q("no supersedes")})`,
  );
  // P-4 is synthetic-only and holds no displayable value type.
  await attempt(
    "QuarantinedEvent refuses fx_rate",
    "denied",
    `INSERT INTO "QuarantinedEvent"("eventId", "eventType", subject, "sourceId", reason, "payloadHash", envelope, "submittedBy")
     VALUES (gen_random_uuid(), ${q("fx_rate")}, ${q("EUR/USD")}, ${q("synthetic.fx")}, ${q("REVIEW_REQUIRED")},
             ${q("0".repeat(64))}, ${q("{}")}::jsonb, ${q(userId)})`,
  );
  // Phase 3.6-L-partial S2: the check that USED to live here asserted that the
  // database refused a row with provenanceClass 'real'. That CHECK is now a
  // domain constraint admitting 'synthetic' and 'real' (migration
  // 20261206120000), because the isolation moved to PRIVILEGE. The intent --
  // real data must not reach this path -- is asserted in three places instead,
  // and NOT by writing a row labelled 'real' into an append-only table:
  //   * R-Q1 to R-Q3: cbdc_app cannot READ a real row by any query;
  //   * R-Q6: an unknown provenance class is still refused by the CHECK;
  //   * src/review/validate.ts, which requires all four AD-4 §3.2 synthetic
  //     markers, asserted by the review unit tests.
  // P-10's partial unique index: one enrolment per subject, ever, while a
  // deactivation row can always be inserted (schema.prisma explains why).
  await attempt(
    "ReviewerIdentity one enrolment per subject",
    "denied",
    `INSERT INTO "ReviewerIdentity"(id, kind, issuer, subject, "userId")
     VALUES (gen_random_uuid(), ${q("enrolment")}, ${q("cbdc.user")}, ${q(`verify-${REVIEWER_REF}`)}, ${q(userId)})`,
  );
  await attempt(
    "ReviewerIdentity deactivation is a new row",
    "allowed",
    `INSERT INTO "ReviewerIdentity"(id, kind, issuer, subject, "userId", "supersedesRef")
     VALUES (gen_random_uuid(), ${q("deactivation")}, ${q("cbdc.user")}, ${q(`verify-${REVIEWER_REF}`)}, ${q(userId)}, ${q(REVIEWER_REF)}::uuid)
     ON CONFLICT DO NOTHING`,
  );
  // D-5: retention enforcement is deferred, so NO role may delete these rows.
  // cbdc_retention is granted nothing on them -- structurally, by the file's
  // opening REVOKE ALL and the absence of any later GRANT -- so there is no
  // separate connection to check here. The DELETE checks above already prove
  // that the application role cannot remove a quarantined item or a decision.

  // ---- Phase 3.3-L S2: AD11-D5 provenance isolation (V-1 to V-16) ----
  // The boundary falls BETWEEN the provenance families, so it is asserted from
  // BOTH sides. Every negative is asserted on its own; a single "cannot read
  // the other family" check would pass with half the grant missing.
  const DATA_COLUMNS = ["eventId", "subject", "sourceId", "payloadHash", "sourceTimestamp",
                        "insertedAt", "envelope", "provenanceClass", "commitXid"];
  // V-1: no whole-table read.
  await attempt("V-1 app SELECT * base", "denied", 'SELECT * FROM "ObservationEvent" LIMIT 1');
  // V-2: and no single data column either, each on its own.
  for (const column of DATA_COLUMNS) {
    await attempt(`V-2 app ${column}`, "denied", `SELECT "${column}" FROM "ObservationEvent" LIMIT 1`);
  }
  // V-3: "seq" is the one base-table column, and it serves RETURNING only --
  // a filtered read is denied because the predicate names a column it may not
  // read. That is the narrow metadata exception, asserted in both directions.
  await attempt("V-3 app seq unfiltered", "allowed", 'SELECT "seq" FROM "ObservationEvent" LIMIT 1');
  await attempt("V-3 app seq filtered", "denied",
    'SELECT "seq" FROM "ObservationEvent" WHERE "eventId" IS NOT NULL LIMIT 1');
  // V-4, V-5: the app reads its own family's view and NOT the other.
  await attempt("V-4 app observed view", "denied", 'SELECT * FROM "ObservationEventObserved" LIMIT 1');
  await attempt("V-5 app synthetic view", "allowed", 'SELECT * FROM "ObservationEventSynthetic" LIMIT 1');
  // V-6: P-6 -- cbdc_app is still the writer. INSERT ... RETURNING "seq" is
  // exactly what the column grant exists for, so it is asserted in that form.
  await attempt("V-6 app INSERT RETURNING seq", "allowed",
    `INSERT INTO "ObservationEvent"("eventId", subject, "sourceId", "payloadHash", envelope, "provenanceClass")
     VALUES (gen_random_uuid(), ${q("EUR/USD")}, ${q("synthetic.fx")}, ${q("1".repeat(64))}, ${q("{}")}::jsonb, ${q("synthetic")})
     ON CONFLICT DO NOTHING RETURNING "seq"`);
  // V-7: append-only by privilege, each mutation on its own.
  await attempt("V-7 app UPDATE base", "denied",
    'UPDATE "ObservationEvent" SET "subject" = "subject" WHERE false');
  await attempt("V-7 app TRUNCATE base", "denied", 'TRUNCATE "ObservationEvent"');
  await attempt("V-7 app UPDATE synth view", "denied",
    'UPDATE "ObservationEventSynthetic" SET "subject" = "subject" WHERE false');
  // V-8 to V-11: the observed reader, from its own connection.
  await attemptObserved("V-8 obs observed view", "allowed", 'SELECT * FROM "ObservationEventObserved" LIMIT 1');
  await attemptObserved("V-9 obs synthetic view", "denied", 'SELECT * FROM "ObservationEventSynthetic" LIMIT 1');
  await attemptObserved("V-10 obs base SELECT *", "denied", 'SELECT * FROM "ObservationEvent" LIMIT 1');
  await attemptObserved("V-10 obs base seq", "denied", 'SELECT "seq" FROM "ObservationEvent" LIMIT 1');
  for (const column of DATA_COLUMNS) {
    await attemptObserved(`V-10 obs base ${column}`, "denied",
      `SELECT "${column}" FROM "ObservationEvent" LIMIT 1`);
  }
  await attemptObserved("V-11 obs INSERT", "denied",
    `INSERT INTO "ObservationEvent"("eventId", subject, "sourceId", "payloadHash", envelope)
     VALUES (gen_random_uuid(), ${q("x")}, ${q("x")}, ${q("0".repeat(64))}, ${q("{}")}::jsonb)`);
  await attemptObserved("V-11 obs UPDATE view", "denied",
    'UPDATE "ObservationEventObserved" SET "subject" = "subject" WHERE false');
  await attemptObserved("V-11 obs DELETE view", "denied", 'DELETE FROM "ObservationEventObserved" WHERE false');
  await attemptObserved("V-11 obs TRUNCATE base", "denied", 'TRUNCATE "ObservationEvent"');
  // V-12: and nothing else in the schema, table by table.
  // "ObservationConsumerPosition" left this list with the Phase 3.4-L grant and
  // is asserted as V-17 below, with its limits, instead of as a flat denial.
  for (const table of ["ObservationHandoffCursor", "ContextClaim",
                       "QuarantinedEvent", "ReviewRecord", "ReviewerIdentity", "Session",
                       "SecurityEvent", "User", "RoutingDecision"]) {
    await attemptObserved(`V-12 obs ${table}`, "denied", `SELECT 1 FROM "${table}" LIMIT 1`);
  }
  await attemptObserved("V-12 obs CREATE TABLE", "denied", "CREATE TABLE cbdc_obs_should_fail (x int)");
  // V-17: the Phase 3.4-L replay-position grants, and their limits. The
  // observed reader may record where it has replayed to, and nothing more:
  // no DELETE, no TRUNCATE, no UPDATE of "consumerId" (which would let it take
  // over another consumer's position), and still no privilege on the base
  // table -- asserted by V-10 and V-11 above, which are unchanged.
  await attemptObserved("V-17 obs position SELECT", "allowed",
    'SELECT "consumerId", "positionXid", "updatedAt" FROM "ObservationConsumerPosition" LIMIT 1');
  await attemptObserved("V-17 obs position INSERT", "allowed",
    `INSERT INTO "ObservationConsumerPosition"("consumerId", "positionXid")
     VALUES (${q("verify-obs-position")}, pg_snapshot_xmin(pg_current_snapshot()))
     ON CONFLICT ("consumerId") DO NOTHING`);
  await attemptObserved("V-17 obs position UPDATE", "allowed",
    `UPDATE "ObservationConsumerPosition" SET "positionXid" = "positionXid",
            "updatedAt" = "updatedAt" WHERE "consumerId" = ${q("verify-obs-position")}`);
  // FOR UPDATE NOWAIT is what read() actually issues, so it is asserted in
  // that form rather than inferred from the UPDATE grant.
  await attemptObserved("V-17 obs position FOR UPDATE", "allowed",
    `SELECT "positionXid" FROM "ObservationConsumerPosition"
      WHERE "consumerId" = ${q("verify-obs-position")} FOR UPDATE NOWAIT`);
  await attemptObserved("V-17 obs position consumerId UPDATE", "denied",
    'UPDATE "ObservationConsumerPosition" SET "consumerId" = "consumerId" WHERE false');
  await attemptObserved("V-17 obs position DELETE", "denied",
    'DELETE FROM "ObservationConsumerPosition" WHERE false');
  await attemptObserved("V-17 obs position TRUNCATE", "denied",
    'TRUNCATE "ObservationConsumerPosition"');
  // The guard that makes the writer's target-less `ON CONFLICT DO NOTHING`
  // equivalent to naming "eventId" (replayStore.ts): the base table must have
  // EXACTLY two unique indexes, the primary key on "seq" and the one on
  // "eventId". A third would silently widen what that statement swallows, and
  // the inference clause cannot be restored without SELECT ("eventId").
  const uniques = await prisma.$queryRawUnsafe(
    `SELECT indexname FROM pg_indexes
      WHERE tablename = 'ObservationEvent' AND indexdef LIKE 'CREATE UNIQUE%'
      ORDER BY indexname`);
  const uniqueNames = uniques.map((r) => r.indexname).join(",");
  results.push({
    name: "V-6a unique indexes",
    expected: "ObservationEvent_eventId_key,ObservationEvent_pkey",
    actual: uniqueNames,
    code: "",
    ok: uniqueNames === "ObservationEvent_eventId_key,ObservationEvent_pkey",
  });

  // V-13: cbdc_retention is granted nothing on these objects -- structurally,
  // by db-roles.sql's opening REVOKE ALL and the absence of any later GRANT.
  // V-16: the 3.7-S handoff grants above are unchanged and already asserted.

  // No schema changes, and no access to Prisma's migration bookkeeping.
  await attempt("CREATE TABLE", "denied", "CREATE TABLE cbdc_verify_should_fail (x int)");
  await attempt("SELECT _prisma_migrations", "denied", 'SELECT 1 FROM "_prisma_migrations" LIMIT 1');
} finally {
  await prisma.$disconnect();
  if (observed !== undefined) await observed.$disconnect();
  if (reviewReader !== undefined) await reviewReader.$disconnect();
}

let failed = 0;
let notRun = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  if (r.notRun === true) notRun += 1;
  const mark = r.ok ? "ok  " : "FAIL";
  console.log(`${mark} ${r.name.padEnd(28)} expected ${r.expected.padEnd(7)} got ${r.actual}${r.code ? ` (${r.code})` : ""}`);
}
console.log(`\n${results.length - failed}/${results.length} privilege checks as specified`);
if (notRun > 0) {
  console.error(`${notRun} check(s) NOT RUN: set CBDC_OBS_READER_DATABASE_URL (3.3-L S2) and `
    + "CBDC_REVIEW_READER_DATABASE_URL (3.6-L-partial S2) to assert the reader roles' own halves");
}
if (failed > 0) {
  console.error(`RESULT: FAIL (${failed} mismatched or not run)`);
  process.exit(1);
}
console.log("RESULT: OK");
