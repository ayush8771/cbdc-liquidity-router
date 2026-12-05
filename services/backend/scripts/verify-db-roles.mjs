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

const prisma = new PrismaClient({ datasourceUrl: url });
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
  for (const table of ["ObservationEvent", "ObservationConsumerPosition", "ObservationHandoffCursor"]) {
    await attempt(`SELECT ${table}`, "allowed", `SELECT 1 FROM "${table}" LIMIT 1`);
    await attempt(`DELETE ${table}`, "denied", `DELETE FROM "${table}" WHERE false`);
  }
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
  for (const table of ["QuarantinedEvent", "ReviewRecord", "ReviewerIdentity"]) {
    await attempt(`SELECT ${table}`, "allowed", `SELECT 1 FROM "${table}" LIMIT 1`);
    // WHERE false touches no row: the privilege is what is under test, not the
    // data, so these run safely against a populated database.
    await attempt(`UPDATE ${table}`, "denied", `UPDATE "${table}" SET "${UPDATABLE[table]}" = "${UPDATABLE[table]}" WHERE false`);
    await attempt(`DELETE ${table}`, "denied", `DELETE FROM "${table}" WHERE false`);
  }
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
  await attempt(
    "QuarantinedEvent refuses real provenance",
    "denied",
    `INSERT INTO "QuarantinedEvent"("eventId", "eventType", subject, "sourceId", reason, "payloadHash", envelope, "submittedBy", "provenanceClass")
     VALUES (gen_random_uuid(), ${q("announcement")}, ${q("announcement.PHL")}, ${q("real.x")}, ${q("REVIEW_REQUIRED")},
             ${q("0".repeat(64))}, ${q("{}")}::jsonb, ${q(userId)}, ${q("real")})`,
  );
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

  // No schema changes, and no access to Prisma's migration bookkeeping.
  await attempt("CREATE TABLE", "denied", "CREATE TABLE cbdc_verify_should_fail (x int)");
  await attempt("SELECT _prisma_migrations", "denied", 'SELECT 1 FROM "_prisma_migrations" LIMIT 1');
} finally {
  await prisma.$disconnect();
}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  const mark = r.ok ? "ok  " : "FAIL";
  console.log(`${mark} ${r.name.padEnd(28)} expected ${r.expected.padEnd(7)} got ${r.actual}${r.code ? ` (${r.code})` : ""}`);
}
console.log(`\n${results.length - failed}/${results.length} privilege checks as specified`);
if (failed > 0) {
  console.error(`RESULT: FAIL (${failed} mismatched)`);
  process.exit(1);
}
console.log("RESULT: OK");
