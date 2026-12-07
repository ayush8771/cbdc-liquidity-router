#!/usr/bin/env bash
# Phase 3.6-L-partial: the negative control for the S2 isolation start-up guard
# (`assertObservedIsolation`, first-round critical finding 3).
#
#   bash infra/scripts/isolation_guard_check.sh
#
# The guard refuses to start the backend with REVIEW_REAL_INTAKE=on unless the
# connection is DENIED on "QuarantinedEvent" and on "QuarantinedEventObserved".
# A guard that always fails proves nothing, so this drives THREE cases on ONE
# disposable database and requires all three:
#
#   1. migration applied, `db-roles.sql` NOT applied   -> refuse, naming the base table
#   2. both applied                                    -> START
#   3. both applied, then SELECT on the observed view
#      granted back to cbdc_app (the half-applied state) -> refuse, naming the view
#
# Case 2 is what makes 1 and 3 evidence: the same flags and the same code start
# cleanly once the privilege half is in place.
#
# It creates its own container, volume, role secrets and token file, all
# removed on exit, and NEVER touches a persistent database: the port and
# container name are its own. Nothing is published beyond host loopback
# (D-16), no provider, credential, egress or real datum is involved, and no
# privilege is changed anywhere but inside the disposable database.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$(cd "$HERE/../../services/backend" && pwd)"
NAME="cbdc-isolation-guard-$$"
PORT=55600
WORK="$(mktemp -d)"
PASS=0
FAIL=0
COMPLETED=0

cleanup() {
  local status=$?
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$WORK" || true
  if [ "$COMPLETED" -ne 1 ]; then
    echo "RESULT: FAIL (the run ended at status $status before reaching its summary)"
    exit "${status:-1}"
  fi
  exit "$status"
}
trap cleanup EXIT

check() {  # check <name> <expected> <actual>
  if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); echo "   [PASS] $1";
  else FAIL=$((FAIL + 1)); echo "   [FAIL] $1: expected '$2', got '$3'"; fi
}

URL() { echo "postgresql://$1:$2@127.0.0.1:$PORT/cbdc"; }

echo "== a disposable PostgreSQL, on its own port and name"
docker run -d --name "$NAME" -e POSTGRES_USER=cbdc \
  -e POSTGRES_PASSWORD=disposable-isolation-guard-check \
  -e POSTGRES_DB=cbdc -p "127.0.0.1:$PORT:5432" postgres:18 >/dev/null
for _ in $(seq 1 60); do
  docker exec "$NAME" pg_isready -U cbdc >/dev/null 2>&1 && break
  docker run --rm alpine sleep 1 >/dev/null 2>&1 || true
done
docker exec "$NAME" pg_isready -U cbdc >/dev/null
OWNER="$(URL cbdc disposable-isolation-guard-check)"

echo "== the migrations, and NOT the privilege half"
(cd "$BACKEND" && DATABASE_URL="$OWNER" npx prisma migrate deploy >/dev/null)
check "the CHECK now admits a real row" 1 \
  "$(docker exec "$NAME" psql -U cbdc -d cbdc -tAc "SELECT count(*) FROM pg_constraint WHERE conname = 'QuarantinedEvent_provenanceClass_check' AND pg_get_constraintdef(oid) LIKE '%real%'")"
check "and not one of the five roles exists yet" 0 \
  "$(docker exec "$NAME" psql -U cbdc -d cbdc -tAc "SELECT count(*) FROM pg_roles WHERE rolname SIMILAR TO 'cbdc_(app|retention|seed|obs_reader_observed|review_reader_observed)'")"

node -e '
const c = require("crypto"), t = c.randomBytes(32).toString("hex");
require("fs").writeFileSync(process.argv[1], JSON.stringify({ users: [{
  userId: "u-reviewer-1", email: "r@example.test", role: "reviewer",
  tokenSha256: c.createHash("sha256").update(t).digest("hex") }] }));
' "$WORK/dev-tokens.json"

# One attempt to start the backend. Prints "started" or the refusal's first line.
attempt() {  # attempt <database-url>
  local out
  out="$(cd "$BACKEND" && AUTH_MODE=dev ALLOW_DEV_AUTH=true \
      DEV_TOKENS_FILE="$WORK/dev-tokens.json" DATABASE_URL="$1" \
      REVIEW_QUEUE=on REVIEW_REAL_INTAKE=on REVIEW_OBSERVED=on \
      REVIEW_READER_DATABASE_URL="$2" PORT=4000 INFERENCE_MODE=mock \
      timeout 25 npx tsx src/server.ts 2>&1 || true)"
  if printf '%s' "$out" | grep -q "Backend listening"; then echo "started"; return; fi
  printf '%s' "$out" | grep -o 'this connection can read "[A-Za-z]*"' | head -1
}

echo
echo "== 1. migration without the grants: the guard must REFUSE, naming the base table"
check "refused, naming \"QuarantinedEvent\"" 'this connection can read "QuarantinedEvent"' \
  "$(attempt "$OWNER" "$OWNER")"

echo
echo "== the privilege half, applied as the owner"
for n in app retention seed obs_reader review_reader; do
  node -e 'require("fs").writeFileSync(process.argv[1], require("crypto").randomBytes(24).toString("hex"))' "$WORK/$n"
done
(cd "$BACKEND" && DATABASE_URL="$OWNER" \
  DB_APP_PASSWORD_FILE="$WORK/app" DB_RETENTION_PASSWORD_FILE="$WORK/retention" \
  DB_SEED_PASSWORD_FILE="$WORK/seed" DB_OBS_READER_PASSWORD_FILE="$WORK/obs_reader" \
  DB_REVIEW_READER_PASSWORD_FILE="$WORK/review_reader" \
  node scripts/apply-db-roles.mjs >/dev/null)
APP="$(URL cbdc_app "$(cat "$WORK/app")")"
READER="$(URL cbdc_review_reader_observed "$(cat "$WORK/review_reader")")"

echo
echo "== 2. the POSITIVE control: the same flags and code must now START"
check "started" started "$(attempt "$APP" "$READER")"

echo
echo "== 3. half applied: SELECT on the observed view granted back to cbdc_app"
docker exec "$NAME" psql -U cbdc -d cbdc -c \
  'GRANT SELECT ON "QuarantinedEventObserved" TO cbdc_app;' >/dev/null
check "refused, naming \"QuarantinedEventObserved\"" \
  'this connection can read "QuarantinedEventObserved"' "$(attempt "$APP" "$READER")"

echo
echo "-- $PASS passed, $FAIL failed"
COMPLETED=1
[ "$FAIL" -eq 0 ] || exit 1
echo "RESULT: OK"
