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
