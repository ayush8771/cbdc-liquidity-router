#!/usr/bin/env bash
# Phase 3.6-S: run the REAL PostgreSQL privilege checks against a throwaway
# database, so owner decision D-4's "minimum required INSERT/SELECT privileges"
# is evidence rather than an assertion in a comment.
#
# It starts a disposable PostgreSQL container on a free port, applies every
# committed migration with `prisma migrate deploy`, applies
# infra/scripts/db-roles.sql as the owner, then runs `npm run db:roles:verify`
# as cbdc_app. The container and its volume are removed on exit, always.
#
# Nothing here touches the developer's own database: the container is new, named
# per run, and bound to a port of its own. Passwords are generated per run and
# never committed.
#
#   bash scripts/verify-36s-privileges.sh
#
# Exits non-zero on the first failure, and on any privilege mismatch.
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
NAME="cbdc-36s-verify-$$"
PORT="${PGPORT_OVERRIDE:-55432}"
WORK="$(mktemp -d)"

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

# Per-run passwords. They exist only inside $WORK and the container's env.
OWNER_PW="$(openssl rand -hex 16 2>/dev/null || node -e "console.log(require('crypto').randomBytes(16).toString('hex'))")"
APP_PW="$(node -e "console.log(require('crypto').randomBytes(16).toString('hex'))")"
RET_PW="$(node -e "console.log(require('crypto').randomBytes(16).toString('hex'))")"
SEED_PW="$(node -e "console.log(require('crypto').randomBytes(16).toString('hex'))")"
printf '%s' "$APP_PW"  > "$WORK/app"
printf '%s' "$RET_PW"  > "$WORK/retention"
printf '%s' "$SEED_PW" > "$WORK/seed"
# apply-db-roles.mjs needs a file per role password. These two were missing:
# the observed-family reader since Phase 3.3-L S2, and the review queue's own
# reader from Phase 3.6-L-partial S2 (Z-7).
OBS_PW="$(openssl rand -hex 16)"
REVIEW_PW="$(openssl rand -hex 16)"
printf '%s' "$OBS_PW"    > "$WORK/obs"
printf '%s' "$REVIEW_PW" > "$WORK/review"

echo "== starting a disposable PostgreSQL on port $PORT"
docker run -d --rm --name "$NAME" \
  -e POSTGRES_USER=cbdc -e POSTGRES_PASSWORD="$OWNER_PW" -e POSTGRES_DB=cbdc \
  -p "127.0.0.1:$PORT:5432" postgres:18 >/dev/null

for _ in $(seq 1 60); do
  if docker exec "$NAME" pg_isready -U cbdc -d cbdc >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$NAME" pg_isready -U cbdc -d cbdc >/dev/null

OWNER_URL="postgresql://cbdc:$OWNER_PW@127.0.0.1:$PORT/cbdc"
APP_URL="postgresql://cbdc_app:$APP_PW@127.0.0.1:$PORT/cbdc"

cd "$ROOT/services/backend"

echo "== applying every committed migration"
DATABASE_URL="$OWNER_URL" npx prisma migrate deploy

echo "== applying infra/scripts/db-roles.sql as the owner"
DATABASE_URL="$OWNER_URL" \
  DB_APP_PASSWORD_FILE="$WORK/app" \
  DB_RETENTION_PASSWORD_FILE="$WORK/retention" \
  DB_SEED_PASSWORD_FILE="$WORK/seed" \
  DB_OBS_READER_PASSWORD_FILE="$WORK/obs" \
  DB_REVIEW_READER_PASSWORD_FILE="$WORK/review" \
  node scripts/apply-db-roles.mjs

# verify-db-roles.mjs inserts a Session row, which has a foreign key to User.
echo "== seeding the one User row the Session check needs"
DATABASE_URL="$OWNER_URL" node -e '
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
prisma.$executeRawUnsafe(
  `INSERT INTO "User"(id, email, role) VALUES ($$u-analyst-1$$, $$analyst@example.test$$, $$analyst$$)
   ON CONFLICT (id) DO NOTHING`,
).then(() => prisma.$disconnect());
'

echo "== running the privilege verifier as cbdc_app"
CBDC_APP_DATABASE_URL="$APP_URL" node scripts/verify-db-roles.mjs

echo "== running it a second time, to prove it is idempotent"
CBDC_APP_DATABASE_URL="$APP_URL" node scripts/verify-db-roles.mjs >/dev/null
echo "RESULT: OK (verifier is re-runnable)"
