#!/usr/bin/env bash
# Phase 3.5-L: verify the observed dashboard path against a real PostgreSQL and a real browser,
# through the real Nginx proxy, with the backend connected as **cbdc_app** and the observed family
# read on **cbdc_obs_reader_observed**, so AD11-D5's privilege split is what withholds it.
#
#   bash infra/scripts/observed_dashboard_stack.sh
#
# What it proves:
#   * the captured ECB observation (EUR/USD 1.0801, published 2026-12-04) is displayed as REAL,
#     with the freshness its OWN source profile gives it, on a stream that crosses Nginx;
#   * the other three pairs stay synthetic, and carry no per-value profile;
#   * the privilege split holds live: cbdc_app cannot read the observed family, the observed
#     reader cannot read the synthetic family and cannot write anything;
#   * the real browser renders the row as REAL with the rate, and the others as SIMULATED.
#
# What it deliberately does NOT do: make any provider request. The only datum is the fixture that
# 3.4-L verified against the recorded body SHA-256 of the single authorized 3.3-L fetch, inserted
# here with SQL. ECB_FX_ADAPTER is never set and the fetcher is not in this stack.
#
# Everything it creates lives outside the checkout and is removed on exit; the stack is brought
# down and its volume deleted. Gates: unchanged and CLOSED.
set -euo pipefail

cd "$(dirname "$0")/../.."
REPO="$(pwd)"
WORK="$(mktemp -d)"
PROJECT="cbdc-observed-35l"
PORT="${WEB_HOST_PORT:-8098}"
COMPOSE=(docker compose -p "$PROJECT"
         -f infra/compose.yaml -f infra/compose.observations.yaml
         -f infra/compose.review-test.yaml -f infra/compose.observed-test.yaml
         --profile full --profile observations)

PASS=0
FAIL=0
check() { # check <name> <expected> <actual>
  if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); echo "   [PASS] $1"
  else FAIL=$((FAIL + 1)); echo "   [FAIL] $1: expected $2, got $3"; fi
}

cleanup() {
  if [ "${CBDC_KEEP_STACK:-0}" = "1" ]; then
    echo "== CBDC_KEEP_STACK=1: leaving project $PROJECT up (remove it yourself)"
    return 0
  fi
  echo "== bringing the stack down and removing its volume"
  CBDC_ENV_DIR="$WORK/env" CBDC_SECRETS_DIR="$WORK/secrets" \
    CBDC_DEV_TOKENS_FILE="$WORK/dev-tokens.json" \
    CBDC_APP_DATABASE_URL="x" CBDC_OBS_READER_DATABASE_URL="x" WEB_HOST_PORT="$PORT" \
    "${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

rnd() { node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"; }
sha() { node -e "console.log(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" "$1"; }

mkdir -p "$WORK/env" "$WORK/secrets"
PG_PW="$(rnd)"; APP_PW="$(rnd)"; RET_PW="$(rnd)"; SEED_PW="$(rnd)"; OBS_PW="$(rnd)"
# Phase 3.6-L-partial S2 (Z-7): the review queue's observed-family reader.
REVIEW_PW="$(rnd)"
ANALYST_TOKEN="$(rnd)"

printf '%s' "$APP_PW"  > "$WORK/secrets/db_app_password"
printf '%s' "$RET_PW"  > "$WORK/secrets/db_retention_password"
printf '%s' "$SEED_PW" > "$WORK/secrets/db_seed_password"
printf '%s' "$OBS_PW"  > "$WORK/secrets/db_obs_reader_password"
printf '%s' "$REVIEW_PW" > "$WORK/secrets/db_review_reader_password"

cat > "$WORK/env/postgres.env" <<EOF
POSTGRES_USER=cbdc
POSTGRES_PASSWORD=$PG_PW
POSTGRES_DB=cbdc
EOF

cat > "$WORK/env/inference.env" <<'EOF'
CBDC_REPO_ROOT=.
CBDC_PPO_CHECKPOINT_ID=
CBDC_DEVICE=cpu
CBDC_ENGINE_WORKERS=1
CBDC_ENGINE_TASK_TIMEOUT_S=10
CBDC_ENGINE_REQUEST_DEADLINE_S=12
CBDC_ENGINE_MIN_START_BUDGET_S=1
CBDC_ENGINE_STARTUP_TIMEOUT_S=300
EOF

# The OWNER connection: `migrate` and `db-roles` use it. The backend service itself is overridden
# to cbdc_app by the review overlay. ECB_FX_ADAPTER is absent, here and everywhere.
cat > "$WORK/env/backend.env" <<EOF
INFERENCE_MODE=live
INFERENCE_URL=http://inference:8000
INFERENCE_TIMEOUT_MS=15000
AUTH_MODE=dev
ALLOW_DEV_AUTH=true
DEV_TOKENS_FILE=/app/dev-tokens.json
DATABASE_URL=postgresql://cbdc:$PG_PW@postgres:5432/cbdc
EOF

cat > "$WORK/dev-tokens.json" <<EOF
{"users":[
  {"userId":"u-analyst-1","email":"analyst@example.test","role":"analyst","tokenSha256":"$(sha "$ANALYST_TOKEN")"}
]}
EOF
printf '{"analyst":{"userId":"u-analyst-1","token":"%s"}}' "$ANALYST_TOKEN" > "$WORK/smoke-tokens.json"

export CBDC_ENV_DIR="$WORK/env"
export CBDC_SECRETS_DIR="$WORK/secrets"
export CBDC_DEV_TOKENS_FILE="$WORK/dev-tokens.json"
export CBDC_APP_DATABASE_URL="postgresql://cbdc_app:$APP_PW@postgres:5432/cbdc"
export CBDC_OBS_READER_DATABASE_URL="postgresql://cbdc_obs_reader_observed:$OBS_PW@postgres:5432/cbdc"
export CBDC_GIT_COMMIT="$(git rev-parse HEAD)"
export WEB_HOST_PORT="$PORT"

# A previous run's volume would still hold its own POSTGRES_PASSWORD, and `migrate` would fail
# to authenticate with this run's. Removing the project first makes the script re-runnable.
CBDC_ENV_DIR="$WORK/env" CBDC_SECRETS_DIR="$WORK/secrets" CBDC_DEV_TOKENS_FILE="$WORK/dev-tokens.json"   CBDC_APP_DATABASE_URL="x" CBDC_OBS_READER_DATABASE_URL="x" WEB_HOST_PORT="$PORT"   "${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1 || true

echo "== building and starting the private stack (web[VITE_OBSERVATIONS=on] -> backend[cbdc_app] -> postgres)"
"${COMPOSE[@]}" up -d --build --wait --wait-timeout 900
"${COMPOSE[@]}" --profile seed run --rm seed >/dev/null

BASE="http://127.0.0.1:$PORT"
sql() { "${COMPOSE[@]}" exec -T postgres psql -U cbdc -d cbdc -At -c "$1"; }
rolesql() { # rolesql <role> <password> <statement>
  "${COMPOSE[@]}" exec -T -e PGPASSWORD="$2" postgres psql -h 127.0.0.1 -U "$1" -d cbdc -At -c "$3" 2>&1 || true
}
denied() { node -e "console.log(/permission denied|does not exist/.test(process.argv[1])?'ok':'no: '+process.argv[1].slice(0,120))" "$1"; }

echo
echo "== 1. the captured observation is inserted as the fixture, with NO provider request"
# The envelope comes from the test fixture 3.4-L verified against the recorded body SHA-256
# 19ee5c1a...3021 of the single authorized 3.3-L fetch. Nothing here opens a connection.
( cd services/backend && node --import tsx -e "
  import('./test/helpers/ecbFixture.ts').then((m) => {
    const e = m.makeObservedEvent();
    process.stdout.write(JSON.stringify({ eventId: e.event_id, hash: e.payload_sha256,
      ts: e.timestamps.source_timestamp, rate: e.payload.rate, envelope: e }));
  });
" ) > "$WORK/fixture.json"
FIX_RATE="$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).rate)" "$WORK/fixture.json")"
check "the fixture carries the captured rate" 1.0801 "$FIX_RATE"
node -e "
  const f = JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8'));
  const esc = (s) => s.replace(/'/g, \"''\");
  require('fs').writeFileSync(process.argv[2],
    \`INSERT INTO \\\"ObservationEvent\\\" (\\\"eventId\\\",\\\"subject\\\",\\\"sourceId\\\",\\\"payloadHash\\\",\\\"sourceTimestamp\\\",\\\"envelope\\\",\\\"provenanceClass\\\") VALUES ('\${f.eventId}','EUR/USD','ecb.fx.reference','\${f.hash}','\${f.ts}','\${esc(JSON.stringify(f.envelope))}','real');\`);
" "$WORK/fixture.json" "$WORK/insert.sql"
"${COMPOSE[@]}" exec -T postgres psql -U cbdc -d cbdc -q < "$WORK/insert.sql"
check "one observed row exists" 1 "$(sql $'SELECT count(*) FROM "ObservationEvent" WHERE "provenanceClass" = \'real\'')"
check "and its subject is EUR/USD" EUR/USD "$(sql $'SELECT "subject" FROM "ObservationEvent" WHERE "provenanceClass" = \'real\'')"
# A positive control first, so the two "not set" checks below cannot pass merely because
# `exec` or `printenv` failed and returned nothing.
check "the flag under test IS on in the backend" on "$("${COMPOSE[@]}" exec -T backend printenv OBSERVED_DASHBOARD 2>/dev/null || true)"
check "ECB_FX_ADAPTER is not set on the backend" "" "$("${COMPOSE[@]}" exec -T backend printenv ECB_FX_ADAPTER 2>/dev/null || true)"
check "OBSERVED_INGEST is not set either: this run admits nothing" "" "$("${COMPOSE[@]}" exec -T backend printenv OBSERVED_INGEST 2>/dev/null || true)"

echo
echo "== 2. AD11-D5 live: each family on its own role"
out="$(rolesql cbdc_app "$APP_PW" 'SELECT count(*) FROM "ObservationEventObserved"')"
check "cbdc_app cannot read the observed view" ok "$(denied "$out")"
out="$(rolesql cbdc_obs_reader_observed "$OBS_PW" 'SELECT count(*) FROM "ObservationEventSynthetic"')"
check "the observed reader cannot read the synthetic view" ok "$(denied "$out")"
out="$(rolesql cbdc_obs_reader_observed "$OBS_PW" 'SELECT count(*) FROM "ObservationEventObserved"')"
check "the observed reader CAN read its own family" 1 "$out"
out="$(rolesql cbdc_obs_reader_observed "$OBS_PW" $'DELETE FROM "ObservationEvent" WHERE false')"
check "the observed reader cannot delete an event" ok "$(denied "$out")"
out="$(rolesql cbdc_obs_reader_observed "$OBS_PW" $'UPDATE "ObservationEvent" SET "subject" = "subject" WHERE false')"
check "the observed reader cannot update an event" ok "$(denied "$out")"

echo
echo "== 3. the stream through Nginx carries the real value, labelled and judged on its own profile"
# The reader polls once a minute and once at start-up; it started before the row was inserted,
# so the first pass found nothing. Wait for a stream whose EUR/USD value is the real one.
SNAP="$WORK/snapshot.json"
got="no"
for _ in $(seq 1 24); do
  curl -sN --max-time 4 -H "Authorization: Bearer $ANALYST_TOKEN" -H 'Accept: text/event-stream' \
       "$BASE/api/rt/v1/observations/stream" > "$WORK/stream.txt" 2>/dev/null || true
  node -e "
    const fs = require('fs');
    const text = fs.readFileSync(process.argv[1], 'utf8');
    const frame = text.split('\n\n').find((f) => f.startsWith('event: snapshot'));
    if (!frame) process.exit(1);
    const line = frame.split('\n').find((l) => l.startsWith('data: '));
    fs.writeFileSync(process.argv[2], line.slice(6));
  " "$WORK/stream.txt" "$SNAP" 2>/dev/null || { sleep 5; continue; }
  if node -e "
      const v = JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).values
        .find((x) => x.base_currency === 'EUR');
      process.exit(v && v.event && v.event.provenance_class === 'real' ? 0 : 1);
    " "$SNAP" 2>/dev/null; then got="yes"; break; fi
  sleep 5
done
check "a snapshot carrying the real EUR/USD value arrived" yes "$got"
val() { node -e "
  const s = JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));
  const v = s.values.find((x) => x.base_currency === process.argv[3]);
  let out = v; for (const k of process.argv[2].split('.')) out = out?.[k];
  console.log(out === undefined || out === null ? '' : typeof out === 'object' ? JSON.stringify(out) : out);
" "$SNAP" "$1" "${2:-EUR}"; }
check "the displayed rate is the captured one" 1.0801 "$(val event.payload.rate)"
check "labelled from the envelope as real" real "$(val event.provenance_class)"
check "from the Gate 3-approved source" ecb.fx.reference "$(val event.source.source_id)"
check "on the scheduled transport" scheduled "$(val event.source.transport)"
check "with a published basis" published "$(val event.timestamps.source_timestamp_basis)"
check "display_only, as every envelope is" display_only "$(val event.usage)"
# The expectation is DERIVED from the age against the ECB thresholds, not written in: the
# captured rate ages in real time, so a fixed answer here would be wrong from one day to the
# next. The point being checked is that the value is judged on ITS OWN profile -- on the
# synthetic one this age (> 30 s) would have been withdrawn with no number at all.
AGE="$(val age_ms)"
EXPECTED="$(node -e "
  const age = Number(process.argv[1]);
  console.log(age <= 129600000 ? 'fresh' : age <= 604800000 ? 'stale' : 'unavailable');
" "${AGE:-0}")"
check "freshness follows the ECB profile at this age" "$EXPECTED" "$(val freshness)"
# Printed, not only asserted, so the exit record can cite a figure this log carries.
echo "   [MEASURED] age_ms=$AGE freshness=$(val freshness) rate=$(val event.payload.rate) published=$(val event.timestamps.source_timestamp)"
check "it carries its OWN profile" 129600000 "$(val profile.stale_after_ms)"
check "whose withdrawal threshold is seven days" 604800000 "$(val profile.unavailable_after_ms)"
check "and whose live threshold is null: never Live (D-4)" "" "$(val profile.live_max_age_ms)"
check "the age is more than the synthetic 30 s withdrawal" ok "$([ "${AGE:-0}" -gt 30000 ] && echo ok || echo "no: $AGE")"
check "the stream still advertises the synthetic profile" 6000 "$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).profile.stale_after_ms)" "$SNAP")"
for pair in AED GBP USD; do
  check "$pair stays synthetic" synthetic "$(val event.provenance_class "$pair")"
  check "and carries no per-value profile" "" "$(val profile "$pair")"
done

echo
echo "== 4. the real browser, through the same Nginx"
if [ -d e2e/node_modules/@playwright ]; then
  ( cd e2e && E2E_BASE_URL="$BASE" E2E_TOKENS_FILE="$WORK/smoke-tokens.json" \
      E2E_OUTPUT_DIR="$WORK/browser" \
      npx playwright test -c playwright.p3.config.ts observedDashboard.spec.ts --grep "@observed" )
  check "the browser acceptance passed" 0 "$?"
else
  echo "   [SKIP] e2e/node_modules is absent: run npm ci in e2e/ for the browser half"
fi

echo
echo "-- $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] || exit 1
echo "RESULT: OK"
