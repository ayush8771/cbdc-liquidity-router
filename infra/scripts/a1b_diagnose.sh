#!/usr/bin/env bash
# Phase 3.6-S, item 4: reproduce and diagnose the intermittent failure of
#
#   test/integration/observationReplay.test.ts
#   "A1b: delivers a row whose seq is lower but whose commitXid is higher"
#
# It is the job `phase34-handoff-e2e` in .github/workflows/phase3-observations.yml that fails on it,
# and it has now failed on attempt 1 and passed on attempt 2 at two different commits (ae8dd95 and
# a7ea17d). This script runs the replay suite N times against a disposable PostgreSQL and reports
# the failure rate, so the flake is measured rather than asserted.
#
#   bash infra/scripts/a1b_diagnose.sh [runs]            # default 15
#   A1B_AUTOVACUUM=off bash infra/scripts/a1b_diagnose.sh   # with autovacuum disabled
#   A1B_HOLD_XID=on bash infra/scripts/a1b_diagnose.sh 3    # with ONE unrelated XID held open
#
# A1B_HOLD_XID is the decisive experiment. The reader delivers a row only when its `commitXid` is
# below `pg_snapshot_xmin(pg_current_snapshot())` (src/observations/replayStore.ts), and xmin is the
# oldest XID still running ANYWHERE in the cluster -- not only in this test. So one unrelated
# backend sitting in an open write transaction pins xmin below the row's commit XID and the row is
# withheld, which is exactly the "empty" the CI assertion reports.
#
# It changes NO test and NO production code: the suite runs exactly as committed. The second form
# changes a PostgreSQL setting on the throwaway container only, to test one hypothesis about the
# cause. Nothing is left behind: the container and its volume go on exit.
set -euo pipefail

cd "$(dirname "$0")/../.."
RUNS="${1:-15}"
NAME="cbdc-a1b-diag-$$"
LOGS="$(mktemp -d)"
PORT="${A1B_PORT:-55666}"
AUTOVACUUM="${A1B_AUTOVACUUM:-on}"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$LOGS"; }
trap cleanup EXIT

PW="$(node -e "console.log(require('crypto').randomBytes(16).toString('hex'))")"
echo "== disposable PostgreSQL on 127.0.0.1:$PORT (autovacuum=$AUTOVACUUM)"
docker run -d --rm --name "$NAME" \
  -e POSTGRES_USER=cbdc -e POSTGRES_PASSWORD="$PW" -e POSTGRES_DB=cbdc \
  -p "127.0.0.1:$PORT:5432" postgres:18 \
  -c autovacuum="$AUTOVACUUM" >/dev/null

for _ in $(seq 1 60); do
  docker exec "$NAME" pg_isready -U cbdc -d cbdc >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$NAME" pg_isready -U cbdc -d cbdc >/dev/null

URL="postgresql://cbdc:$PW@127.0.0.1:$PORT/cbdc"
cd services/backend
DATABASE_URL="$URL" npx prisma migrate deploy >/dev/null

# One unrelated backend in an open write transaction, holding a real XID older than anything the
# test does. It writes to its own scratch table, so it touches no table the suite uses: the point
# is that xmin is cluster-wide, not that the two contend for a row.
HOLDER=""
if [ "${A1B_HOLD_XID:-off}" = "on" ]; then
  docker exec "$NAME" psql -U cbdc -d cbdc -q -c 'CREATE TABLE IF NOT EXISTS a1b_scratch(x int)' >/dev/null
  docker exec -d "$NAME" psql -U cbdc -d cbdc -c     'BEGIN; INSERT INTO a1b_scratch VALUES (1); SELECT pg_sleep(600);' >/dev/null
  sleep 3
  HOLDER="$(docker exec "$NAME" psql -U cbdc -d cbdc -At -c     "SELECT coalesce(max(backend_xid::text), 'none') FROM pg_stat_activity WHERE backend_xid IS NOT NULL")"
  echo "== holding one unrelated XID open: $HOLDER"
  echo "== cluster xmin is now: $(docker exec "$NAME" psql -U cbdc -d cbdc -At -c 'SELECT pg_snapshot_xmin(pg_current_snapshot())::text')"
fi

pass=0
fail=0
for i in $(seq 1 "$RUNS"); do
  if DATABASE_URL="$URL" npx tsx --test test/integration/observationReplay.test.ts >"$LOGS/a1b-$i.log" 2>&1; then
    pass=$((pass + 1)); printf '.'
  else
    fail=$((fail + 1)); printf 'F'
    if grep -q "A1b" "$LOGS/a1b-$i.log"; then printf '(A1b)'; fi
  fi
done
echo
echo "== $pass passed, $fail failed out of $RUNS"
for i in $(seq 1 "$RUNS"); do
  if grep -qE "^ *✖ A1b" "$LOGS/a1b-$i.log" 2>/dev/null; then
    echo "-- run $i, the A1b assertion that failed:"
    grep -A4 "AssertionError" "$LOGS/a1b-$i.log" | head -8
  fi
done
[ "$fail" -eq 0 ] && echo "RESULT: no failure reproduced in $RUNS runs" || echo "RESULT: reproduced $fail/$RUNS"
