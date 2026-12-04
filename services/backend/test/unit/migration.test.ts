import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, it } from "node:test";

// Checks the committed migrations against the schema without a database.
// `prisma migrate diff` prints the SQL Prisma would generate between two
// datamodels; each committed migration must equal it apart from its
// documented manual edits.
//
// 1. init: from empty to the schema before the second migration. That schema
//    is rebuilt from schema.prisma by removing exactly what the second
//    migration added (asserted present, so a stale rule fails loudly).
// 2. failure_code_fee_cost_usd: from that schema to the one after it, then two
//    manual edits appended (a CHECK constraint and a backfill).
// 3. phase32_session_security_event: from that schema to the one after it, then
//    three manual CHECK constraints appended (AD-11 Part A).
// 4. phase34s1_observation_replay: from that schema to schema.prisma, with a
//    comment header prepended and no SQL edit (Phase 3.4-S1, bounded under E-12).

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(backendDir, "prisma", "migrations");
const lf = (text: string) => text.replace(/\r\n/g, "\n");

const INIT_MANUAL_EDIT = [
  '    -- Manual edit: NOT NULL added. Prisma emits list columns without it, but',
  "    -- policies is a required field in schema.prisma (Step 5C decision).",
  '    "policies" "Policy"[] NOT NULL,',
].join("\n");
const INIT_GENERATED_LINE = '    "policies" "Policy"[],';

// What the second migration added to schema.prisma.
const SECOND_ADDITIONS = [
  /\n\/\/ The codes a failed POST[^\n]*\n\/\/[^\n]*\nenum FailureCode \{[^}]*\}\n/,
  /\n  failureCode {5}FailureCode\?\n/,
  /\n  feeCostUsd {13}Float\?\n/,
];
const SECOND_MANUAL_EDITS_START = "-- Manual edit 1:";

// What the third migration added to schema.prisma (AD-11 Part A, D-27).
const THIRD_ADDITIONS = [
  /\n\/\/ ---- Phase 3\.2 \(AD-11 Part A, approved under D-27\) ----\n[\s\S]*$/,
  /\n  sessions {12}Session\[\]\n/,
];
const THIRD_MANUAL_EDITS_START = "-- AD-11 Part A §3:";

// What the fourth migration added to schema.prisma (Phase 3.4-S1). THIRD_ADDITIONS
// runs to the end of the file, so it already strips this block as well.
const FIFTH_ADDITIONS = [
  /\n  \/\/ Phase 3\.4-S4 Part B[\s\S]*?provenanceClass String               @default\("synthetic"\)/,
  /\n  @@index\(\[provenanceClass, commitXid, seq\], map: "ObservationEvent_provenance_replay_idx"\)/,
  /\n\n\/\/ Phase 3\.4-S4 Part A[\s\S]*?\nmodel ObservationHandoffCursor \{[\s\S]*?\n\}/,
];
const FIFTH_MANUAL_EDITS_START = "-- Manual edit (AD-4 §3.2)";

const FOURTH_ADDITIONS = [/\n\/\/ ---- Phase 3\.4-S1: durable observation events[\s\S]*$/];

// What the sixth migration added to schema.prisma (Phase 3.5-S2, AD-11 P-6).
// It sits at the end of the file, so unlike THIRD_ADDITIONS and
// FOURTH_ADDITIONS -- which both run to the end and strip it along the way --
// the fourth and fifth snapshots have to remove it explicitly.
const SIXTH_ADDITIONS = [/\n\n\/\/\/ AD-11 P-6 [\s\S]*?\nmodel ContextClaim \{[\s\S]*?\n\}/];
const SIXTH_MANUAL_EDITS_START = "-- Manual edits: Prisma has no CHECK constraint.";

const migrationDirs = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const migrationSql = (name: string) => lf(readFileSync(path.join(migrationsDir, name, "migration.sql"), "utf8"));

const scratch = mkdtempSync(path.join(tmpdir(), "cbdc-migration-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** schema.prisma with the listed additions removed, written to a scratch file. */
function schemaWithout(name: string, ...groups: RegExp[][]): string {
  let schema = lf(readFileSync(path.join(backendDir, "prisma", "schema.prisma"), "utf8"));
  for (const group of groups) {
    for (const addition of group) {
      assert.match(schema, addition, `schema.prisma no longer contains ${addition}`);
      schema = schema.replace(addition, "\n");
    }
  }
  const file = path.join(scratch, name);
  writeFileSync(file, schema);
  return file;
}

/** The schema as it was before the second migration. */
function previousSchemaFile(): string {
  return schemaWithout("schema.previous.prisma", THIRD_ADDITIONS, SECOND_ADDITIONS);
}

/** The schema as it was after the second migration and before the third. */
function secondSchemaFile(): string {
  return schemaWithout("schema.second.prisma", THIRD_ADDITIONS);
}

/** The schema as it was after the third migration and before the fourth. */
function thirdSchemaFile(): string {
  return schemaWithout("schema.third.prisma", FOURTH_ADDITIONS);
}

/** The schema as it was after the fourth migration and before the fifth. */
function fourthSchemaFile(): string {
  return schemaWithout("schema.fourth.prisma", SIXTH_ADDITIONS, FIFTH_ADDITIONS);
}

/** The schema as it was after the fifth migration and before the sixth. */
function fifthSchemaFile(): string {
  return schemaWithout("schema.fifth.prisma", SIXTH_ADDITIONS);
}

function migrateDiff(from: string[], to: string[]): string {
  const result = spawnSync(
    process.execPath,
    [path.join(backendDir, "node_modules", "prisma", "build", "index.js"), "migrate", "diff", ...from, ...to, "--script"],
    {
      cwd: backendDir,
      // No database is contacted; the URL only satisfies env("DATABASE_URL").
      env: { ...process.env, CHECKPOINT_DISABLE: "1", DATABASE_URL: "postgresql://placeholder@localhost:5432/placeholder" },
      encoding: "utf8",
      timeout: 60000,
    },
  );
  assert.equal(result.status, 0, result.stderr);
  return lf(result.stdout);
}

describe("prisma migrations", () => {
  it("has init, failureCode/feeCostUsd, the Phase 3.2 tables, Phase 3.4-S1, Phase 3.4-S4, then Phase 3.5-S2, in order", () => {
    assert.equal(migrationDirs.length, 6);
    assert.match(migrationDirs[0]!, /^\d{14}_init$/);
    assert.match(migrationDirs[1]!, /^\d{14}_failure_code_fee_cost_usd$/);
    assert.match(migrationDirs[2]!, /^\d{14}_phase32_session_security_event$/);
    assert.match(migrationDirs[3]!, /^\d{14}_phase34s1_observation_replay$/);
    assert.match(migrationDirs[4]!, /^\d{14}_phase34s4_handoff_cursor_provenance$/);
    assert.match(migrationDirs[5]!, /^\d{14}_phase35s2_context_claims$/);
  });

  it("locks the provider to postgresql", () => {
    const lock = lf(readFileSync(path.join(migrationsDir, "migration_lock.toml"), "utf8"));
    assert.match(lock, /^provider = "postgresql"$/m);
  });

  it("makes Comparison.policies NOT NULL", () => {
    assert.ok(migrationSql(migrationDirs[0]!).includes(INIT_MANUAL_EDIT));
  });

  it("init matches the SQL Prisma generates for the schema before the second migration", () => {
    const generated = migrateDiff(["--from-empty"], ["--to-schema-datamodel", previousSchemaFile()]);
    assert.ok(generated.includes(INIT_GENERATED_LINE), "Prisma's output changed; re-check the manual edit");
    assert.equal(
      migrationSql(migrationDirs[0]!).trimEnd(),
      generated.replace(INIT_GENERATED_LINE, INIT_MANUAL_EDIT).trimEnd(),
    );
  });

  it("the second migration matches Prisma's generated SQL, followed by its manual edits", () => {
    const committed = migrationSql(migrationDirs[1]!);
    const start = committed.indexOf(SECOND_MANUAL_EDITS_START);
    assert.ok(start > 0, "the manual edits are missing");
    const generated = migrateDiff(
      ["--from-schema-datamodel", previousSchemaFile()],
      ["--to-schema-datamodel", secondSchemaFile()],
    );
    assert.equal(committed.slice(0, start).trimEnd(), generated.trimEnd());
  });

  it("the third migration matches Prisma's generated SQL, followed by its CHECK constraints", () => {
    const committed = migrationSql(migrationDirs[2]!);
    const start = committed.indexOf(THIRD_MANUAL_EDITS_START);
    assert.ok(start > 0, "the AD-11 Part A CHECK constraints are missing");
    const generated = migrateDiff(
      ["--from-schema-datamodel", secondSchemaFile()],
      ["--to-schema-datamodel", thirdSchemaFile()],
    );
    assert.equal(committed.slice(0, start).trimEnd(), generated.trimEnd());
  });

  it("the fourth migration is Prisma's generated SQL behind a comment header, unedited", () => {
    const committed = migrationSql(migrationDirs[3]!);
    assert.ok(committed.startsWith("-- Phase 3.4-S1, the bounded P-2 migration"), "the authorization header is missing");
    const generated = migrateDiff(
      ["--from-schema-datamodel", thirdSchemaFile()],
      ["--to-schema-datamodel", fourthSchemaFile()],
    );
    assert.equal(committed.trimEnd().endsWith(generated.trimEnd()), true, "the SQL differs from Prisma's output");
  });

  it("the fifth migration matches Prisma's generated SQL, followed by its one CHECK constraint", () => {
    const committed = migrationSql(migrationDirs[4]!);
    assert.ok(committed.startsWith("-- Phase 3.4-S4 Parts A and B"), "the proposal header is missing");
    const start = committed.indexOf(FIFTH_MANUAL_EDITS_START);
    assert.ok(start > 0, "the provenance CHECK constraint is missing");
    const generated = migrateDiff(
      ["--from-schema-datamodel", fourthSchemaFile()],
      ["--to-schema-datamodel", fifthSchemaFile()],
    );
    const header = committed.indexOf("-- AlterTable");
    assert.equal(committed.slice(header, start).trimEnd(), generated.trimEnd());
  });

  it("the fifth migration only adds, and touches no Phase 2, Phase 3.2 or role object", () => {
    const sql = migrationSql(migrationDirs[4]!)
      .split("\n")
      .filter((line) => !line.startsWith("--"))
      .join("\n");
    // Word boundaries, because "updatedAt" contains "update".
    assert.doesNotMatch(sql, /(DROP|DELETE|TRUNCATE|RENAME)/i);
    assert.doesNotMatch(sql, /UPDATE\s+"/i, "no row is rewritten");
    // Exactly one new table, and the only ALTERs are on the observation table:
    // Part C of the proposal (views, a role, REVOKE/GRANT) is NOT applied, so
    // AD-11 Part A's privileges are untouched.
    assert.deepEqual(
      [...sql.matchAll(/CREATE TABLE "(\w+)"/g)].map((m) => m[1]),
      ["ObservationHandoffCursor"],
    );
    assert.deepEqual(
      [...new Set([...sql.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1]))],
      ["ObservationEvent"],
    );
    assert.doesNotMatch(sql, /CREATE (ROLE|VIEW|FUNCTION|TRIGGER|SCHEMA)|GRANT|REVOKE/i);
    // The new column is additive with a default, so no row is rewritten.
    assert.match(sql, /ADD COLUMN\s+"provenanceClass" TEXT NOT NULL DEFAULT 'synthetic'/);
  });

  it("the sixth migration matches Prisma's generated SQL, followed by its two CHECK constraints", () => {
    const committed = migrationSql(migrationDirs[5]!);
    assert.ok(committed.startsWith("-- Phase 3.5-S2, authorized in"), "the authorization header is missing");
    const start = committed.indexOf(SIXTH_MANUAL_EDITS_START);
    assert.ok(start > 0, "the requestKind and trustLevel CHECK constraints are missing");
    const generated = migrateDiff(
      ["--from-schema-datamodel", fifthSchemaFile()],
      ["--to-schema-datamodel", "prisma/schema.prisma"],
    );
    const header = committed.indexOf("-- CreateTable");
    assert.equal(committed.slice(header, start).trimEnd(), generated.trimEnd());
  });

  // Authorization condition 2 (docs/PHASE3_35S2_AUTHORIZATION.md §3): the P-6
  // migration must not change a privilege, role, trigger, view or schema, so
  // AD-11 Part A stays the only database enforcement in effect.
  it("the sixth migration only adds, and changes no privilege, role, trigger, view or existing table", () => {
    const sql = migrationSql(migrationDirs[5]!)
      .split("\n")
      .filter((line) => !line.startsWith("--"))
      .join("\n");
    assert.doesNotMatch(sql, /(DROP|DELETE|TRUNCATE|RENAME)/i);
    assert.doesNotMatch(sql, /UPDATE\s+"/i, "no row is rewritten");
    assert.doesNotMatch(sql, /ADD COLUMN|ALTER COLUMN/i, "no existing table gains or changes a column");
    assert.doesNotMatch(sql, /CREATE (ROLE|VIEW|FUNCTION|TRIGGER|SCHEMA)|GRANT|REVOKE|ALTER ROLE/i);
    // Exactly one new table, and the only ALTERs are its own two CHECKs.
    assert.deepEqual(
      [...sql.matchAll(/CREATE TABLE "(\w+)"/g)].map((m) => m[1]),
      ["ContextClaim"],
    );
    assert.deepEqual(
      [...new Set([...sql.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1]))],
      ["ContextClaim"],
    );
    // No Phase 2, Phase 3.2 or Phase 3.4 table is named at all.
    for (const table of [
      "TransactionRequest",
      "Comparison",
      "RoutingDecision",
      "Allocation",
      "Explanation",
      "AuditLog",
      "User",
      "Session",
      "SecurityEvent",
      "ObservationEvent",
    ]) {
      assert.doesNotMatch(sql, new RegExp(`"${table}"`), `${table} must not be touched`);
    }
    // AD-11 P-6's one-claim-per-record rule is a database constraint, not an
    // application check: this line is the enforcement.
    assert.match(sql, /CREATE UNIQUE INDEX "ContextClaim_requestKind_recordId_key" ON "ContextClaim"\("requestKind", "recordId"\)/);
    // No foreign key to a P-1 record (AD-6 §6.1): a claim can never block or
    // cascade a routing write.
    assert.doesNotMatch(sql, /FOREIGN KEY|REFERENCES/i);
  });

  it("the fourth migration only adds, and touches no Phase 2 or Phase 3.2 table", () => {
    // The comment header mentions these words; the statements must not use them.
    const sql = migrationSql(migrationDirs[3]!)
      .split("\n")
      .filter((line) => !line.startsWith("--"))
      .join("\n");
    assert.doesNotMatch(sql, /DROP|DELETE|TRUNCATE|RENAME|ALTER/i);
    // Exactly the two authorized tables, and nothing else (E-12 stays in force
    // for the rest of AD-11's schema: no role, grant, trigger or function).
    assert.deepEqual(
      [...sql.matchAll(/CREATE TABLE "(\w+)"/g)].map((m) => m[1]),
      ["ObservationEvent", "ObservationConsumerPosition"],
    );
    assert.doesNotMatch(sql, /CREATE (ROLE|FUNCTION|TRIGGER|SCHEMA)|GRANT|REVOKE/i);
  });

  it("the third migration only adds, and leaves every Phase 2 table alone", () => {
    const sql = migrationSql(migrationDirs[2]!);
    assert.doesNotMatch(sql, /DROP|DELETE|TRUNCATE|RENAME/i);
    // The only ALTERs are on the two new tables (their CHECK constraints) and
    // Session's foreign key. No Phase 2 table is touched, so contract §6 and
    // Q19 are unchanged.
    for (const [, table] of sql.matchAll(/ALTER TABLE "(\w+)"/g)) {
      assert.ok(table === "Session" || table === "SecurityEvent", `the third migration alters ${table}`);
    }
    assert.match(sql, /CREATE TABLE "Session"/);
    assert.match(sql, /CREATE TABLE "SecurityEvent"/);
    // AD-11 Part A §2: the id is never stored, only its SHA-256.
    assert.match(sql, /"idSha256" CHAR\(64\) NOT NULL/);
    assert.doesNotMatch(sql, /"sessionId" TEXT/);
  });

  it("only adds: no DROP, no NOT NULL column, no default, no data rewrite beyond the feeCostUsd backfill", () => {
    const sql = migrationSql(migrationDirs[1]!);
    assert.doesNotMatch(sql, /\bDROP\b|\bDELETE\b|\bTRUNCATE\b|\bRENAME\b/i);
    assert.doesNotMatch(sql, /ADD COLUMN[^;]*NOT NULL/i);
    assert.doesNotMatch(sql, /\bDEFAULT\b/i);
    const updates = sql.match(/\bUPDATE\s+"(\w+)"/gi) ?? [];
    assert.deepEqual(updates, ['UPDATE "RoutingDecision"']);
    assert.match(sql, /SET "feeCostUsd" = /);
  });

  it("allows a failure code only on failed rows, one-directionally", () => {
    assert.ok(
      migrationSql(migrationDirs[1]!).includes(`CHECK ("failureCode" IS NULL OR "status" = 'failed')`),
    );
  });
});
