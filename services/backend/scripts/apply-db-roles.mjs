#!/usr/bin/env node
// Applies infra/scripts/db-roles.sql as the schema owner (AD-10 §5.6, AD-11
// Part A §4, approved under D-27). Run after `prisma migrate deploy`, from the
// same image, so no psql client is needed.
//
// DATABASE_URL (or DATABASE_URL_FILE) must name the OWNER connection: this
// grants privileges, which cbdc_app itself may not do.
//
// The four role passwords come from files, never from the environment and
// never from the command line:
//   DB_APP_PASSWORD_FILE, DB_RETENTION_PASSWORD_FILE, DB_SEED_PASSWORD_FILE
// and, from Phase 3.3-L S2, DB_OBS_READER_PASSWORD_FILE for the observed-family
// reader, and from Phase 3.6-L-partial S2, DB_REVIEW_READER_PASSWORD_FILE for the
// review queue's own observed-family reader. FIVE passwords now.
// Nothing here prints a password, a DATABASE_URL or a statement containing one.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SQL_PATH = process.env.DB_ROLES_SQL ?? path.resolve(HERE, "../../../infra/scripts/db-roles.sql");

/** A required value from a file. Blank counts as missing. */
function secretFromFile(variable) {
  const file = process.env[variable]?.trim();
  if (!file) throw new Error(`${variable} is required and must name a readable file`);
  let value;
  try {
    // Trailing newlines are an artefact of writing the file, not the secret.
    value = readFileSync(file, "utf8").replace(/\r?\n+$/, "");
  } catch (error) {
    // The path may be a mounted secret; the message names the variable, not the path.
    throw new Error(`${variable} could not be read (${error.code ?? "unknown error"})`);
  }
  if (value === "") throw new Error(`${variable} names an empty file`);
  return value;
}

/** A PostgreSQL string literal. standard_conforming_strings is on by default. */
function sqlLiteral(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * The file's statements, splitting on ";" only where it really ends one: not
 * inside a dollar-quoted block (so DO $$ ... $$ stays whole), a single-quoted
 * literal, or a "--" line comment. A semicolon in prose inside a comment split
 * the file mid-sentence before this handled comments.
 */
export function splitStatements(sql) {
  const out = [];
  let start = 0;
  for (let i = 0; i < sql.length; i += 1) {
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end;
      continue;
    }
    if (sql[i] === "'") {
      // A doubled '' inside a literal just reopens it, so scanning to the next
      // quote and continuing is equivalent.
      const end = sql.indexOf("'", i + 1);
      i = end === -1 ? sql.length : end;
      continue;
    }
    const open = /^\$[A-Za-z_]*\$/.exec(sql.slice(i));
    if (open !== null) {
      const tag = open[0];
      const end = sql.indexOf(tag, i + tag.length);
      i = end === -1 ? sql.length : end + tag.length - 1;
      continue;
    }
    if (sql[i] === ";") {
      const statement = sql.slice(start, i).trim();
      if (statement !== "") out.push(statement);
      start = i + 1;
    }
  }
  const last = sql.slice(start).trim();
  if (last !== "") out.push(last);
  return out;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL_FILE ? secretFromFile("DATABASE_URL_FILE") : process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL or DATABASE_URL_FILE is required (the owner connection)");

  const passwords = {
    app_password: secretFromFile("DB_APP_PASSWORD_FILE"),
    retention_password: secretFromFile("DB_RETENTION_PASSWORD_FILE"),
    seed_password: secretFromFile("DB_SEED_PASSWORD_FILE"),
    obs_reader_password: secretFromFile("DB_OBS_READER_PASSWORD_FILE"),
    // Phase 3.6-L-partial S2 (Z-7): the review queue's observed-family reader.
    review_reader_password: secretFromFile("DB_REVIEW_READER_PASSWORD_FILE"),
  };

  let sql = readFileSync(SQL_PATH, "utf8");
  for (const [name, value] of Object.entries(passwords)) {
    sql = sql.replaceAll(`:${name}`, sqlLiteral(value));
  }
  const remaining = /:(?:[a-z_]+)_password/.exec(sql);
  if (remaining !== null) throw new Error(`db-roles.sql has an unbound placeholder: ${remaining[0]}`);

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    const statements = splitStatements(sql);
    // One transaction: either every role and grant is in place or none is.
    await prisma.$transaction(statements.map((statement) => prisma.$executeRawUnsafe(statement)));
    console.log(`Applied ${statements.length} role statements from db-roles.sql`);
  } finally {
    await prisma.$disconnect();
  }
}

// Importable for the unit test of splitStatements without running anything.
if (path.basename(process.argv[1] ?? "") === "apply-db-roles.mjs") {
  main().catch((error) => {
    // Never print the cause chain: it can carry a connection string.
    console.error(`Failed to apply database roles: ${error.message}`);
    process.exit(1);
  });
}
