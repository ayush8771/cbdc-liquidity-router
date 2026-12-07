#!/usr/bin/env bash
# Phase 3.6-S, item 3: drive the review workflow through the PRIVATE Compose stack and the real
# Nginx proxy, with the backend connected as **cbdc_app**, so the flow is exercised under the real
# AD-11 Part A privilege split rather than under the owner role.
#
#   bash infra/scripts/review_stack.sh
#
# What it proves, and what it deliberately does not:
#   * every request crosses the published Nginx port (127.0.0.1:8080), not the backend's own port,
#     which stays unpublished on the private Compose network (AD-1 §7.3, §7.4);
#   * every review write happens on cbdc_app, so a missing GRANT, a forbidden UPDATE or a
#     `create`-instead-of-`createMany` mistake fails here, as it would in the pilot;
#   * the quarantine -> queue -> decision flow completes end to end on a synthetic item, and the
#     Phase 2 routes still behave exactly as before with the feature on.
#   * It does NOT test OIDC. The base stack is AUTH_MODE=dev with bearer tokens (ALLOW_DEV_AUTH,
#     D-28), which is the preserved Phase 2 / D-24 regression stack. The OIDC pilot overlay needs a
#     browser login for a session cookie; the privilege and proxy properties under test here are
#     the same either way, and the role check is the same code path.
#
# Everything it creates lives outside the checkout, in a temporary directory removed on exit. It
# brings the stack down and deletes its volume at the end, always, so no state is left behind.
#
# Gates: unchanged and CLOSED. Nothing is published beyond host loopback, no provider, credential,
# egress or real datum is involved, and REVIEW_QUEUE is set for this run only.
set -euo pipefail

cd "$(dirname "$0")/../.."
ROOT="$(pwd)"
WORK="$(mktemp -d)"
PROJECT="cbdc-review-36s"
PORT="${WEB_HOST_PORT:-8099}"
COMPOSE=(docker compose -p "$PROJECT" -f infra/compose.yaml -f infra/compose.review-test.yaml --profile full)

# Phase 3.7-S acceptance item A-10: ONE Compose run with every 3.4-S, 3.5-S and 3.6-S feature on
# at once, which 3.4-S limitation L-7 records as never done. Opt-in, and OFF by default: with
# CBDC_ALL_FEATURES unset this script and its stack are byte-for-byte what 3.6-S verified.
ALL_FEATURES="${CBDC_ALL_FEATURES:-0}"

# Phase 3.6-L-partial S6: review the OBSERVED family instead of the synthetic one, on
# `cbdc_review_reader_observed`'s own connection, with ONE Gate 3-approved real envelope admitted
# end to end. Opt-in and OFF by default: unset, this script is byte-for-byte the 3.6-S run.
# No provider request is made - the envelope is a fixture built below.
REVIEW_OBSERVED_MODE="${CBDC_REVIEW_OBSERVED:-0}"

# Phase 3.6-L (A-1): verify the knowledge writer end to end. Opt-in and OFF by
# default; requires the observed mode, because the writer only fires on an
# approval of a real observed bank_holiday. Unset, this script is byte-for-byte
# the 3.6-S / 3.6-L-partial run. No provider request is made.
KNOWLEDGE_WRITER_MODE="${CBDC_KNOWLEDGE_WRITER:-0}"
if [ "$KNOWLEDGE_WRITER_MODE" = "1" ]; then
  if [ "$REVIEW_OBSERVED_MODE" != "1" ]; then
    echo "CBDC_KNOWLEDGE_WRITER=1 requires CBDC_REVIEW_OBSERVED=1 (the writer fires only on observed)" >&2
    exit 2
  fi
  export CBDC_KNOWLEDGE_WRITER_FLAG=on
  echo "== A-1: the KnowledgeUpdate writer ON, backend as cbdc_app"
fi

# Phase 3.6-L Option B (owner grant 7 December 2026): admit exactly ONE verified
# genuine Z-6 record, then STOP before any decision, so the owner alone approves or
# refuses it through the authenticated reviewer path. It skips every self-exercising
# approval (sections 8a-8f) so the KnowledgeUpdate ledger stays EMPTY until the owner
# acts; it keeps the stack up (CBDC_KEEP_STACK) so the DB persists until review is done.
# No provider request is made and no decision is taken by this script.
PAUSE_MODE="${CBDC_REVIEW_PAUSE:-0}"
if [ "$PAUSE_MODE" = "1" ]; then
  if [ "$KNOWLEDGE_WRITER_MODE" != "1" ] || [ -z "${GOVUK_EVIDENCE_FILE:-}" ]; then
    echo "CBDC_REVIEW_PAUSE=1 requires CBDC_KNOWLEDGE_WRITER=1 and GOVUK_EVIDENCE_FILE set" >&2
    exit 2
  fi
  export CBDC_KEEP_STACK=1
  echo "== PAUSE: admit ONE genuine Z-6 record, then STOP before any decision (owner review)"
fi
if [ "$ALL_FEATURES" = "1" ]; then
  PROJECT="cbdc-allfeatures-37s"
  COMPOSE=(docker compose -p "$PROJECT"
           -f infra/compose.yaml -f infra/compose.observations.yaml
           -f infra/compose.review-test.yaml -f infra/compose.allfeatures-test.yaml
           --profile full --profile observations)
  # The handoff's two halves and the metrics surface. Every one is a pass-through that is empty
  # unless set here (infra/compose.observations.yaml), so no approved default changes.
  # Git Bash on Windows rewrites a leading-slash value into a drive path when it
  # hands it to docker, so the container received `C:/var/lib/...` and ingestion
  # exited 1 with "Read-only file system: 'C:'". Exclude THIS VARIABLE ONLY by name:
  # turning the conversion off wholesale also stops CBDC_ENV_DIR being converted,
  # and compose then cannot find the env files. On Linux the variable is ignored,
  # so the file behaves identically in CI.
  export MSYS2_ENV_CONV_EXCL='CBDC_INGESTION_SPOOL_DIR'
  export CBDC_INGESTION_SPOOL_DIR=/var/lib/cbdc-ingestion/spool
  export OBSERVATIONS_HANDOFF=on
  export OBSERVABILITY=on
  echo "== A-10: every 3.4-S / 3.5-S / 3.6-S feature ON at once, backend as cbdc_app"
fi
if [ "$REVIEW_OBSERVED_MODE" = "1" ]; then
  PROJECT="cbdc-review-36l-observed"
  COMPOSE=(docker compose -p "$PROJECT"
           -f infra/compose.yaml -f infra/compose.review-test.yaml
           -f infra/compose.review-observed-test.yaml --profile full)
  echo "== S6: the OBSERVED review family, backend as cbdc_app, queue on cbdc_review_reader_observed"
fi

PASS=0
FAIL=0
check() { # check <name> <expected> <actual>
  if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); echo "   [PASS] $1"
  else FAIL=$((FAIL + 1)); echo "   [FAIL] $1: expected $2, got $3"; fi
}

COMPLETED=0
cleanup() {
  # Review finding 7's class, found 7 December 2026 by running this script:
  # `set -e` aborted it at section 8e and it still exited 0, because the trap's
  # own last command (`rm -rf`) succeeded and replaced the failing status. A
  # harness that stops early and reports success is worse than no harness, so
  # the incoming status is captured FIRST and re-raised last, and a run that
  # never reached the summary is reported as a failure in its own right.
  local status=$?
  # CBDC_KEEP_STACK=1 leaves the stack up so its logs can be read after a failure.
  if [ "${CBDC_KEEP_STACK:-0}" = "1" ]; then
    echo "== CBDC_KEEP_STACK=1: leaving project $PROJECT up (remove it yourself)"
    if [ "$COMPLETED" -ne 1 ]; then
      echo "RESULT: FAIL (the run ended at status $status before reaching its summary)"
      exit "${status:-1}"
    fi
    exit "$status"
  fi
  echo "== bringing the stack down and removing its volume"
  CBDC_ENV_DIR="$WORK/env" CBDC_SECRETS_DIR="$WORK/secrets" \
    CBDC_DEV_TOKENS_FILE="$WORK/dev-tokens.json" \
    CBDC_APP_DATABASE_URL="x" CBDC_REVIEW_READER_DATABASE_URL="x" WEB_HOST_PORT="$PORT" \
    "${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$WORK" || true
  if [ "$COMPLETED" -ne 1 ]; then
    echo "RESULT: FAIL (the run ended at status $status before reaching its summary)"
    exit "${status:-1}"
  fi
  exit "$status"
}
trap cleanup EXIT

# A dev token must be EXACTLY 64 hex characters (src/auth/devAuth.ts's TOKEN regex);
# 24 bytes gives 48 and every request would be a 401 before any handler ran.
rnd() { node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"; }
sha() { node -e "console.log(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" "$1"; }

mkdir -p "$WORK/env" "$WORK/secrets"
PG_PW="$(rnd)"; APP_PW="$(rnd)"; RET_PW="$(rnd)"; SEED_PW="$(rnd)"
SUBMITTER_TOKEN="$(rnd)"; REVIEWER_TOKEN="$(rnd)"; VIEWER_TOKEN="$(rnd)"

OBS_READER_PW="$(rnd)"; REVIEW_READER_PW="$(rnd)"

printf '%s' "$APP_PW"  > "$WORK/secrets/db_app_password"
printf '%s' "$RET_PW"  > "$WORK/secrets/db_retention_password"
printf '%s' "$SEED_PW" > "$WORK/secrets/db_seed_password"
# The two read-only roles db-roles.sql creates. Their secret files are required by
# infra/compose.review-test.yaml whether or not a reader connection is used.
printf '%s' "$OBS_READER_PW"    > "$WORK/secrets/db_obs_reader_password"
printf '%s' "$REVIEW_READER_PW" > "$WORK/secrets/db_review_reader_password"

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

# backend.env carries the OWNER connection: `migrate` and `db-roles` use it. The backend service
# itself is overridden to cbdc_app by the review-test overlay.
cat > "$WORK/env/backend.env" <<EOF
INFERENCE_MODE=live
INFERENCE_URL=http://inference:8000
INFERENCE_TIMEOUT_MS=15000
AUTH_MODE=dev
ALLOW_DEV_AUTH=true
DEV_TOKENS_FILE=/app/dev-tokens.json
DATABASE_URL=postgresql://cbdc:$PG_PW@postgres:5432/cbdc
EOF

# Three dev users, one per role. The reviewer role is Phase 3.6-S owner decision D-3; the seed
# writes it to the User row, which is where the backend reads it from (D-27 R8).
cat > "$WORK/dev-tokens.json" <<EOF
{"users":[
  {"userId":"u-analyst-1","email":"analyst@example.test","role":"analyst","tokenSha256":"$(sha "$SUBMITTER_TOKEN")"},
  {"userId":"u-reviewer-1","email":"reviewer@example.test","role":"reviewer","tokenSha256":"$(sha "$REVIEWER_TOKEN")"},
  {"userId":"u-viewer-1","email":"viewer@example.test","role":"viewer","tokenSha256":"$(sha "$VIEWER_TOKEN")"}
]}
EOF

export CBDC_ENV_DIR="$WORK/env"
export CBDC_SECRETS_DIR="$WORK/secrets"
export CBDC_DEV_TOKENS_FILE="$WORK/dev-tokens.json"
export CBDC_APP_DATABASE_URL="postgresql://cbdc_app:$APP_PW@postgres:5432/cbdc"
export CBDC_REVIEW_READER_DATABASE_URL="postgresql://cbdc_review_reader_observed:$REVIEW_READER_PW@postgres:5432/cbdc"
export CBDC_GIT_COMMIT="$(git rev-parse HEAD)"
export WEB_HOST_PORT="$PORT"

echo "== building and starting the private stack (web -> backend[cbdc_app] -> postgres)"
"${COMPOSE[@]}" up -d --build --wait --wait-timeout 600

echo "== seeding the three development users, including the reviewer"
"${COMPOSE[@]}" --profile seed run --rm seed

BASE="http://127.0.0.1:$PORT"

# Every call below goes through Nginx on the published loopback port.
req() { # req <method> <path> <token> [body] -> "<status>|<body>"
  local method="$1" path="$2" token="$3" body="${4:-}"
  local args=(-s -o "$WORK/body" -w '%{http_code}' -X "$method" "$BASE$path")
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  if [ -n "$body" ]; then args+=(-H 'Content-Type: application/json' --data-binary "@$WORK/req.json"); printf '%s' "$body" > "$WORK/req.json"; fi
  local code
  code="$(curl "${args[@]}")"
  printf '%s|%s' "$code" "$(cat "$WORK/body")"
}
status() { printf '%s' "${1%%|*}"; }
payload() { printf '%s' "${1#*|}"; }
jqv() { node -e "let d;try{d=JSON.parse(require('fs').readFileSync(0,'utf8'))}catch{console.log('');process.exit(0)};let v=d;for(const k of process.argv[1].split('.')){if(v===undefined||v===null){v=undefined;break}v=v[/^[0-9]+$/.test(k)?Number(k):k]}console.log(v===undefined||v===null?'':typeof v==='object'?JSON.stringify(v):v)" "$1"; }

echo
echo "== 0. the proxy is the only published port, and Phase 2 still works"
r="$(req GET /api/v1/health/live "")"
check "GET /health/live through Nginx" 200 "$(status "$r")"
r="$(req GET /api/v1/auth/me "$REVIEWER_TOKEN")"
check "the reviewer authenticates through Nginx" 200 "$(status "$r")"
check "and its role comes from the seeded User row" reviewer "$(payload "$r" | jqv role)"
# The backend's own port must not be reachable from the host (AD-1 §7.4).
if curl -s -o /dev/null --max-time 3 "http://127.0.0.1:4000/api/v1/health/live" 2>/dev/null; then
  check "backend port 4000 is NOT published" unreachable reachable
else
  check "backend port 4000 is NOT published" unreachable unreachable
fi

# Sections 1 to 5b are the 3.6-S SYNTHETIC flow. In S6's observed mode the queue reads the
# OBSERVED view only, so a synthetic item is stored and deliberately not listed; the real flow in
# section 8 replaces them.
if [ "$REVIEW_OBSERVED_MODE" != "1" ]; then
echo
echo "== 1. the synthetic item comes from the real S1 generator"
# One deterministic announcement, produced by the ingestion module's own CLI.
ENVELOPE="$(cd services/ingestion && python -m cbdc_ingestion.announcements --seed 20261204 --count 2 --start-ms 1764800000000 | head -1)"
EVENT_ID="$(printf '%s' "$ENVELOPE" | jqv event_id)"
check "the generator produced a quarantined item" quarantined "$(printf '%s' "$ENVELOPE" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.validation.status)")"
echo "   event_id=$EVENT_ID"

echo
echo "== 2. intake on cbdc_app (D-2: a reviewer may not submit)"
r="$(req POST /api/rt/v1/review/quarantine "$REVIEWER_TOKEN" "$ENVELOPE")"
check "a reviewer's intake is refused" 403 "$(status "$r")"
r="$(req POST /api/rt/v1/review/quarantine "$SUBMITTER_TOKEN" "$ENVELOPE")"
check "the analyst's intake is accepted (a real INSERT as cbdc_app)" 201 "$(status "$r")"
r="$(req POST /api/rt/v1/review/quarantine "$SUBMITTER_TOKEN" "$ENVELOPE")"
check "a redelivery is 409, not an error" 409 "$(status "$r")"

echo
echo "== 3. the queue is reviewer-only and reads back the stored envelope"
r="$(req GET /api/rt/v1/review/queue "$VIEWER_TOKEN")"
check "a viewer is refused" 403 "$(status "$r")"
r="$(req GET /api/rt/v1/review/queue "$SUBMITTER_TOKEN")"
check "the submitter is refused" 403 "$(status "$r")"
r="$(req GET /api/rt/v1/review/queue "$REVIEWER_TOKEN")"
check "the reviewer gets the queue (a real SELECT as cbdc_app)" 200 "$(status "$r")"
body="$(payload "$r")"
check "the queued item is the generated one" "$EVENT_ID" "$(printf '%s' "$body" | jqv items.0.event_id)"
check "it is still marked REVIEW_REQUIRED" REVIEW_REQUIRED "$(printf '%s' "$body" | jqv items.0.reason)"
check "the envelope is returned display_only" display_only "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.items[0].envelope.usage)")"
REF="$(printf '%s' "$body" | jqv reviewer_ref)"
check "the reviewer reference is an opaque UUID" ok "$(node -e "console.log(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(process.argv[1])?'ok':'no')" "$REF")"
check "and it leaks no user id" ok "$(node -e "console.log(process.argv[1].includes('reviewer')?'no':'ok')" "$REF")"

echo
echo "== 4. the decision (a real INSERT into P-5 as cbdc_app)"
r="$(req POST "/api/rt/v1/review/items/$EVENT_ID/decision" "$SUBMITTER_TOKEN" '{"outcome":"approved","reason":"not a reviewer"}')"
check "a non-reviewer decision is refused" 403 "$(status "$r")"
r="$(req POST "/api/rt/v1/review/items/$EVENT_ID/decision" "$REVIEWER_TOKEN" '{"outcome":"approved"}')"
check "a decision with no cited reason is 422" 422 "$(status "$r")"
r="$(req POST "/api/rt/v1/review/items/$EVENT_ID/decision" "$REVIEWER_TOKEN" '{"outcome":"approved","reason":"SYNTHETIC Compose end-to-end fixture"}')"
check "the approval is recorded" 201 "$(status "$r")"
body="$(payload "$r")"
check "the stored reviewer reference is the same opaque id" "$REF" "$(printf '%s' "$body" | jqv reviewer_ref)"
check "it names a NEW superseding event" ok "$(node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.superseding_event_id && d.superseding_event_id!==process.argv[1]?'ok':'no')" "$EVENT_ID" <<<"$body")"
check "and says display_only, no knowledge write" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/display_only/.test(d.effect)&&/no knowledge-layer write/.test(d.effect)?'ok':'no')")"
r="$(req POST "/api/rt/v1/review/items/$EVENT_ID/decision" "$REVIEWER_TOKEN" '{"outcome":"refused","reason":"a second attempt"}')"
check "a second decision is 409 (the unique index, on cbdc_app)" 409 "$(status "$r")"
r="$(req GET /api/rt/v1/review/queue "$REVIEWER_TOKEN")"
check "the decided item has left the queue" "[]" "$(payload "$r" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(JSON.stringify(d.items))")"

echo
echo "== 5. append-only and no-audit-row, read from the database itself"
# Read as the OWNER, so the assertions see the true table contents.
sql() { "${COMPOSE[@]}" exec -T postgres psql -U cbdc -d cbdc -At -c "$1"; }
check "P-4 holds exactly one row" 1 "$(sql 'SELECT count(*) FROM "QuarantinedEvent"')"
check "it is synthetic" synthetic "$(sql 'SELECT DISTINCT "provenanceClass" FROM "QuarantinedEvent"')"
check "the submitter is the analyst, never the reviewer" u-analyst-1 "$(sql 'SELECT DISTINCT "submittedBy" FROM "QuarantinedEvent"')"
check "P-5 holds exactly one decision" 1 "$(sql 'SELECT count(*) FROM "ReviewRecord"')"
check "it is the approval" approved "$(sql 'SELECT outcome FROM "ReviewRecord"')"
check "P-10 holds exactly one enrolment" 1 "$(sql $'SELECT count(*) FROM "ReviewerIdentity" WHERE kind = \'enrolment\'')"
check "P-5 stores no email" 0 "$(sql $'SELECT count(*) FROM "ReviewRecord" WHERE reason LIKE \'%@%\' OR "reviewerRef"::text LIKE \'%reviewer%\'')"
# AD-10 §6 case (a) and contract §6.2's closed list: a review decision writes NO AuditLog row.
check "the review flow wrote NO AuditLog row" 0 "$(sql $'SELECT count(*) FROM "AuditLog" WHERE action LIKE \'REVIEW%\'')"
check "and no AuditLog row at all in this run" 0 "$(sql 'SELECT count(*) FROM "AuditLog"')"
# The privilege split, from the application's own role, inside the running stack.
appsql() { "${COMPOSE[@]}" exec -T -e PGPASSWORD="$APP_PW" postgres psql -h 127.0.0.1 -U cbdc_app -d cbdc -At -c "$1" 2>&1 || true; }
out="$(appsql 'UPDATE "ReviewRecord" SET reason = reason WHERE false')"
check "cbdc_app cannot UPDATE a review record" ok "$(node -e "console.log(/permission denied/.test(process.argv[1])?'ok':'no: '+process.argv[1])" "$out")"
out="$(appsql 'DELETE FROM "QuarantinedEvent" WHERE false')"
check "cbdc_app cannot DELETE a quarantined item" ok "$(node -e "console.log(/permission denied/.test(process.argv[1])?'ok':'no: '+process.argv[1])" "$out")"

echo
echo "== 5b. AD-10 §6 case (a): the security events, written by cbdc_app inside the mutation"
# Owner decision D-6 option (i). cbdc_app is INSERT-only on SecurityEvent, so
# these rows are read as the OWNER -- which is itself the point: the application
# wrote rows it can neither read back, alter nor delete.
check "the approval wrote one review_approved event" 1 "$(sql $'SELECT count(*) FROM "SecurityEvent" WHERE action = \'review_approved\'')"
check "recorded as a success" success "$(sql $'SELECT DISTINCT outcome FROM "SecurityEvent" WHERE action = \'review_approved\'')"
check "by the reviewer" u-reviewer-1 "$(sql $'SELECT DISTINCT "userId" FROM "SecurityEvent" WHERE action = \'review_approved\'')"
check "naming the item, not the reviewer's prose" 1 "$(sql "SELECT count(*) FROM \"SecurityEvent\" WHERE detail = 'review: approved item $EVENT_ID'")"
check "the 409 second attempt wrote NO event (it changed nothing)" 0 "$(sql $'SELECT count(*) FROM "SecurityEvent" WHERE action = \'review_refused\'')"
check "the P-10 enrolment wrote one reviewer_enrolled event" 1 "$(sql $'SELECT count(*) FROM "SecurityEvent" WHERE action = \'reviewer_enrolled\'')"
# As close to atomicity as a post-hoc read gets: exactly one decision, and
# exactly one event that names it.
check "one decision, one decision event naming it" 1 "$(sql $'SELECT count(*) FROM "ReviewRecord" r JOIN "SecurityEvent" s ON s.detail = \'review: \' || r.outcome || \' item \' || r."quarantineEventId"')"
check "no event detail holds an email or runs long" 0 "$(sql $'SELECT count(*) FROM "SecurityEvent" WHERE detail LIKE \'%@%\' OR length(detail) > 200')"
# The fail-OPEN refusals from §2 to §4 are still logged, outside any transaction.
check "the authorization refusals were logged too" ok "$([ "$(sql $'SELECT count(*) FROM "SecurityEvent" WHERE action = \'authz_refused\'')" -ge 4 ] && echo ok || echo no)"
out="$(appsql 'UPDATE "SecurityEvent" SET outcome = outcome WHERE false')"
check "cbdc_app cannot UPDATE a security event" ok "$(node -e "console.log(/permission denied/.test(process.argv[1])?'ok':'no: '+process.argv[1])" "$out")"
out="$(appsql 'SELECT 1 FROM "SecurityEvent" LIMIT 1')"
check "cbdc_app cannot even SELECT one" ok "$(node -e "console.log(/permission denied/.test(process.argv[1])?'ok':'no: '+process.argv[1])" "$out")"

fi  # end of the synthetic flow

if [ "$REVIEW_OBSERVED_MODE" = "1" ]; then
echo
echo "== 8. S6: the OBSERVED family, end to end, with ONE Gate 3-approved real envelope"
sql() { "${COMPOSE[@]}" exec -T postgres psql -U cbdc -d cbdc -At -c "$1"; }
appsql() { "${COMPOSE[@]}" exec -T -e PGPASSWORD="$APP_PW" postgres psql -h 127.0.0.1 -U cbdc_app -d cbdc -At -c "$1" 2>&1 || true; }
rdrsql() { "${COMPOSE[@]}" exec -T -e PGPASSWORD="$REVIEW_READER_PW" postgres psql -h 127.0.0.1 -U cbdc_review_reader_observed -d cbdc -At -c "$1" 2>&1 || true; }
denied() { node -e "console.log(/permission denied/.test(process.argv[1])?'ok':'no: '+process.argv[1])" "$1"; }

# Pause mode skips every self-exercising section (8a-8f), including the fixture approval
# that would otherwise write a KnowledgeUpdate row, so the owner's approval is the first.
if [ "$PAUSE_MODE" != "1" ]; then

# A FIXTURE, not a provider response: no request is made to www.gov.uk here, and none is
# authorized (Z-6 and G-TS1 are both spent). The timestamps are Z-6's recorded fetch instant,
# and the basis is `retrieved` -- the provider publishes none (F-2A-1 option (i)).
REAL_ID="$(node -e "console.log(require('crypto').randomUUID())")"
REAL_ENVELOPE="$(node -e '
const id = process.argv[1];
const at = "2026-12-06T14:51:43.000Z";
console.log(JSON.stringify({
  schema_version: "1.0", event_id: id, event_type: "bank_holiday", usage: "display_only",
  source: { source_id: "govuk.bank_holidays", transport: "scheduled",
            source_url: "https://www.gov.uk/bank-holidays.json",
            gate3_decision_ref: "docs/PHASE3_GATE3_GOVUK_DECISION_PACK.md" },
  provenance_class: "real", derived_from: [], derivation: null,
  timestamps: { source_timestamp: at, source_timestamp_basis: "retrieved", retrieved_at: at, emitted_at: at },
  source_sequence: null,
  payload: { country: "GBR", date: "2027-01-01", name: "New Years Day" },
  payload_sha256: require("crypto").createHash("sha256").update("s6-fixture").digest("hex"),
  raw_sha256: null, validation: { status: "quarantined", reasons: ["REVIEW_REQUIRED"] },
  extraction: null, review: null, supersedes: null, synthetic: null,
}));' "$REAL_ID")"
echo "   event_id=$REAL_ID"

r="$(req POST /api/rt/v1/review/quarantine "$REVIEWER_TOKEN" "$REAL_ENVELOPE")"
check "D-2 holds on the real path too: a reviewer may not submit" 403 "$(status "$r")"
r="$(req POST /api/rt/v1/review/quarantine "$SUBMITTER_TOKEN" "$REAL_ENVELOPE")"
check "the real envelope is admitted (REVIEW_REAL_INTAKE=on, as cbdc_app)" 201 "$(status "$r")"
r="$(req POST /api/rt/v1/review/quarantine "$SUBMITTER_TOKEN" "$REAL_ENVELOPE")"
check "a redelivery is 409, not an error" 409 "$(status "$r")"
check "the row is stored as real, not synthetic" real "$(sql "SELECT \"provenanceClass\" FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$REAL_ID'")"
check "its stored basis is retrieved" retrieved "$(sql "SELECT envelope->'timestamps'->>'source_timestamp_basis' FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$REAL_ID'")"

echo
echo "== 8a. the queue reads the OBSERVED view on cbdc_review_reader_observed's connection"
r="$(req GET /api/rt/v1/review/queue "$VIEWER_TOKEN")"
check "a viewer is still refused" 403 "$(status "$r")"
r="$(req GET /api/rt/v1/review/queue "$REVIEWER_TOKEN")"
check "the reviewer gets the queue" 200 "$(status "$r")"
body="$(payload "$r")"
check "and the REAL item is listed -- which only the observed reader can see" "$REAL_ID" "$(printf '%s' "$body" | jqv items.0.event_id)"
check "it is returned display_only" display_only "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.items[0].envelope.usage)")"
check "with the retrieved basis intact" retrieved "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.items[0].envelope.timestamps.source_timestamp_basis)")"
# L-G1' (owner decision D1-C, 7 December 2026): D-1 is RESOLVED on the OGL v3.0
# evidence (docs/PHASE3_36L_D1_LICENSING_EVIDENCE.md) and L-G1 is lifted to
# L-G1'. The observed family's payload is now RELEASED to the AUTHENTICATED
# REVIEWER -- this queue is reviewer-only -- carrying its binding OGL v3.0
# attribution, so a reviewer can read the content they cite. The DASHBOARD never
# uses this path and stays blocked.
check "the real payload is RELEASED to the authenticated reviewer" "New Years Day" "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log((d.items[0].envelope.payload||{}).name||'MISSING')")"
check "it carries the exact OGL v3.0 attribution" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log((d.items[0].envelope.licence||{}).attribution==='Contains public sector information licensed under the Open Government Licence v3.0.'?'ok':'no')")"
check "with a link to the licence" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/open-government-licence\/version\/3/.test((d.items[0].envelope.licence||{}).licence_url||'')?'ok':'no')")"
check "and the non-endorsement note" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/does not imply official status or endorsement/.test((d.items[0].envelope.licence||{}).non_endorsement||'')?'ok':'no')")"
check "marked reviewer-only and display-blocked" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));const l=d.items[0].envelope.licence||{};console.log(l.reviewer_only===true&&l.display_blocked===true?'ok':'no')")"
check "the content is still identified by its hash" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/^[0-9a-f]{64}$/.test(d.items[0].payload_sha256)?'ok':'no')")"

REF="$(printf '%s' "$body" | jqv reviewer_ref)"
check "the reviewer reference is an opaque UUID" ok "$(node -e "console.log(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(process.argv[1])?'ok':'no')" "$REF")"

echo
echo "== 8b. the decision, on cbdc_app's EXISTING privileges (no new grant)"
r="$(req POST "/api/rt/v1/review/items/$REAL_ID/decision" "$SUBMITTER_TOKEN" '{"outcome":"approved","reason":"not a reviewer"}')"
check "a non-reviewer decision is refused" 403 "$(status "$r")"
r="$(req POST "/api/rt/v1/review/items/$REAL_ID/decision" "$REVIEWER_TOKEN" '{"outcome":"approved","reason":"S6 end-to-end verification of the observed family"}')"
check "the approval is recorded" 201 "$(status "$r")"
body="$(payload "$r")"
if [ "$KNOWLEDGE_WRITER_MODE" = "1" ]; then
  check "the effect says a knowledge_update was appended (A-1)" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/knowledge_update appended/.test(d.effect)&&/W-4/.test(d.effect)?'ok':'no: '+d.effect)")"
else
  check "it says display_only, no knowledge write" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/display_only/.test(d.effect)&&/no knowledge-layer write/.test(d.effect)?'ok':'no')")"
fi
r="$(req POST "/api/rt/v1/review/items/$REAL_ID/decision" "$REVIEWER_TOKEN" '{"outcome":"refused","reason":"a second attempt"}')"
check "a second decision is 409 (the unique index)" 409 "$(status "$r")"
r="$(req GET /api/rt/v1/review/queue "$REVIEWER_TOKEN")"
check "the decided item has left the queue" "[]" "$(payload "$r" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(JSON.stringify(d.items))")"

echo
echo "== 8c. the audit record, and NO downstream release"
check "P-5 holds exactly one decision" 1 "$(sql 'SELECT count(*) FROM "ReviewRecord"')"
check "it is the approval" approved "$(sql 'SELECT outcome FROM "ReviewRecord"')"
check "the approval wrote one review_approved security event" 1 "$(sql $'SELECT count(*) FROM "SecurityEvent" WHERE action = \'review_approved\'')"
check "by the reviewer" u-reviewer-1 "$(sql $'SELECT DISTINCT "userId" FROM "SecurityEvent" WHERE action = \'review_approved\'')"
check "the P-10 enrolment wrote one reviewer_enrolled event" 1 "$(sql $'SELECT count(*) FROM "ReviewerIdentity" WHERE kind = \'enrolment\'')"
check "the review flow wrote NO AuditLog row" 0 "$(sql 'SELECT count(*) FROM "AuditLog"')"
# AD-12 §6.2: release stays [OPEN]. The approved item is still quarantined, and nothing
# downstream received it: no observation row, no knowledge write, no display path.
check "the approved item is STILL in P-4 (nothing is released)" 1 "$(sql "SELECT count(*) FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$REAL_ID'")"
check "and no observation event exists at all" 0 "$(sql 'SELECT count(*) FROM "ObservationEvent"')"

# ------------------------------------------------------------------------------
# Phase 3.6-L (A-1): the KnowledgeUpdate write, live, on cbdc_app's grants.
if [ "$KNOWLEDGE_WRITER_MODE" = "1" ]; then
echo
echo "== 8c-k. A-1: the approval appended ONE KnowledgeUpdate row (atomic with the decision)"
check "KnowledgeUpdate holds exactly one row" 1 "$(sql 'SELECT count(*) FROM "KnowledgeUpdate"')"
check "it names this item" "$REAL_ID" "$(sql "SELECT \"quarantineEventId\" FROM \"KnowledgeUpdate\" WHERE \"quarantineEventId\" = '$REAL_ID'")"
check "its factId is scoped to the GOV.UK source" ok "$(node -e "console.log(/^govuk\.bank_holidays:/.test(process.argv[1])?'ok':'no: '+process.argv[1])" "$(sql 'SELECT "factId" FROM "KnowledgeUpdate"')")"
check "the citation carries the OGL v3.0 attribution" ok "$(node -e "console.log(/Open Government Licence v3\.0/.test(process.argv[1])?'ok':'no: '+process.argv[1])" "$(sql 'SELECT source FROM "KnowledgeUpdate"')")"
check "confidence is reviewer_approved" reviewer_approved "$(sql 'SELECT confidence FROM "KnowledgeUpdate"')"
check "validation status is carried through, not recomputed" quarantined "$(sql 'SELECT "validationStatus" FROM "KnowledgeUpdate"')"
check "the payload hash matches the reviewed item" "$(sql "SELECT \"payloadHash\" FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$REAL_ID'")" "$(sql 'SELECT "payloadHash" FROM "KnowledgeUpdate"')"
# Idempotency: the 409 second decision above wrote no second row.
check "idempotent: still exactly one row after the 409 retry" 1 "$(sql 'SELECT count(*) FROM "KnowledgeUpdate"')"

echo "== 8c-k2. append-only by PRIVILEGE, from cbdc_app's own role"
check "cbdc_app can SELECT the ledger" 1 "$(appsql 'SELECT count(*) FROM "KnowledgeUpdate"')"
out="$(appsql 'UPDATE "KnowledgeUpdate" SET confidence = confidence WHERE false')"
check "cbdc_app cannot UPDATE a knowledge record" ok "$(denied "$out")"
out="$(appsql 'DELETE FROM "KnowledgeUpdate" WHERE false')"
check "cbdc_app cannot DELETE a knowledge record" ok "$(denied "$out")"

echo "== 8c-k3. the authorized knowledge-layer read path"
r="$(req GET /api/rt/v1/review/knowledge "$VIEWER_TOKEN")"
check "a viewer is refused the knowledge read path" 403 "$(status "$r")"
r="$(req GET /api/rt/v1/review/knowledge "$REVIEWER_TOKEN")"
check "the reviewer reads the ledger" 200 "$(status "$r")"
body="$(payload "$r")"
check "it returns the one written record" 1 "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.items.length)")"
check "with the OGL citation on the record" ok "$(printf '%s' "$body" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/Open Government Licence v3\.0/.test(d.items[0].source)?'ok':'no')")"
fi


echo
echo "== 8d. AD11-D5 isolation, asserted live from both roles"
out="$(appsql 'SELECT 1 FROM "QuarantinedEventObserved" LIMIT 1')"
check "cbdc_app cannot read the OBSERVED quarantine view" ok "$(denied "$out")"
out="$(appsql 'SELECT 1 FROM "QuarantinedEvent" LIMIT 1')"
check "cbdc_app cannot read the quarantine BASE table" ok "$(denied "$out")"
check "but it can still read the synthetic view" 0 "$(appsql 'SELECT count(*) FROM "QuarantinedEventSynthetic"')"
check "the review reader can read the observed view" 1 "$(rdrsql 'SELECT count(*) FROM "QuarantinedEventObserved"')"
out="$(rdrsql 'SELECT 1 FROM "QuarantinedEventSynthetic" LIMIT 1')"
check "and cannot read the synthetic view" ok "$(denied "$out")"
out="$(rdrsql 'SELECT 1 FROM "QuarantinedEvent" LIMIT 1')"
check "nor the base table" ok "$(denied "$out")"
out="$(rdrsql 'SELECT 1 FROM "ReviewRecord" LIMIT 1')"
check "nor any review record" ok "$(denied "$out")"
out="$(rdrsql 'DELETE FROM "QuarantinedEvent" WHERE false')"
check "and it can delete nothing" ok "$(denied "$out")"
out="$(appsql 'UPDATE "ReviewRecord" SET reason = reason WHERE false')"
check "cbdc_app still cannot UPDATE a review record" ok "$(denied "$out")"
out="$(appsql 'DELETE FROM "QuarantinedEvent" WHERE false')"
check "nor DELETE a quarantined item" ok "$(denied "$out")"

echo
echo "== 8e. B-1/B-2: the COMPLETE pipeline, S4 -> S3 -> S6, from the shipped code"
# The envelopes come from the SHIPPED pipeline: the S4 adapter's parser and normalizer, then
# `cbdc_ingestion.govuk_intake`'s mapping, over a SYNTHETIC document. No request is made to
# www.gov.uk and none is authorized (Z-6 and G-TS1 are both spent). The retrieval instant is
# Z-6's recorded one and the basis is `retrieved`: the provider publishes none (F-2A-1 (i)).
# Z-6's recorded instant, 2026-12-06T14:51:43Z. It used to read
# 1765032703000, which is the same clock time in 2025 -- a year out, and the
# pipeline evidence was taken with it, because nothing bounded the value.
# Finding 10's bound on `--retrieved-at-ms` refuses it now, which is how the
# error surfaced.
RETRIEVED_MS=1796568703000
PIPE_DOC="$WORK/bank-holidays.json"
(cd services/ingestion && python -c "
import json, sys
sys.path.insert(0, 'tests')
from datetime import datetime, timezone
from govuk_fixture import document
year = datetime.fromtimestamp(int(sys.argv[1]) / 1000, tz=timezone.utc).year
print(json.dumps(document(years=(year, year + 1))))
" "$RETRIEVED_MS") > "$PIPE_DOC"
PIPE_ENVELOPES="$WORK/envelopes.jsonl"
(cd services/ingestion && python -m cbdc_ingestion.govuk_intake "$PIPE_DOC"     --retrieved-at-ms "$RETRIEVED_MS" --confirm-real-intake --limit 2)     > "$PIPE_ENVELOPES" 2>"$WORK/pipe.err"
check "the S4 -> S3 mapper produced two envelopes from the adapter's own output" 2 "$(grep -c . "$PIPE_ENVELOPES")"
check "and refused nothing in the synthetic document" ok "$(grep -q '0 refused' "$WORK/pipe.err" && echo ok || echo "no: $(cat "$WORK/pipe.err")")"
check "the mapper refuses to run without --confirm-real-intake" 2 "$( (cd services/ingestion && python -m cbdc_ingestion.govuk_intake "$PIPE_DOC" --retrieved-at-ms "$RETRIEVED_MS" >/dev/null 2>&1); echo $? )"
PIPELINE_ENVELOPE="$(head -1 "$PIPE_ENVELOPES")"
PIPELINE_ID="$(printf '%s' "$PIPELINE_ENVELOPE" | jqv event_id)"
check "its payload carries the four B1-A keys" '["country","date","name","subdivision"]' "$(printf '%s' "$PIPELINE_ENVELOPE" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(JSON.stringify(Object.keys(d.payload).sort()))")"
check "the subdivision is ISO 3166-2" ok "$(printf '%s' "$PIPELINE_ENVELOPE" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/^GB-(EAW|SCT|NIR)$/.test(d.payload.subdivision)?'ok':'no')")"
check "the country is GBR" GBR "$(printf '%s' "$PIPELINE_ENVELOPE" | jqv payload.country)"
check "the basis is retrieved" retrieved "$(printf '%s' "$PIPELINE_ENVELOPE" | jqv timestamps.source_timestamp_basis)"

r="$(req POST /api/rt/v1/review/quarantine "$SUBMITTER_TOKEN" "$PIPELINE_ENVELOPE")"
check "the pipeline's own envelope is admitted, unmodified" 201 "$(status "$r")"
r="$(req POST /api/rt/v1/review/quarantine "$SUBMITTER_TOKEN" "$PIPELINE_ENVELOPE")"
check "a redelivery of it is 409: the identity is deterministic" 409 "$(status "$r")"
r="$(req POST /api/rt/v1/review/quarantine "$SUBMITTER_TOKEN" "$(sed -n 2p "$PIPE_ENVELOPES")")"
check "a second holiday is a second item" 201 "$(status "$r")"
r="$(req GET /api/rt/v1/review/queue "$REVIEWER_TOKEN")"
check "both pipeline items are in the OBSERVED queue" 2 "$(payload "$r" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.items.length)")"
r="$(req POST "/api/rt/v1/review/items/$PIPELINE_ID/decision" "$REVIEWER_TOKEN" '{"outcome":"refused","reason":"S6 pipeline verification: refused on purpose"}')"
check "a refusal is recorded for a pipeline item" 201 "$(status "$r")"
check "P-5 now holds two decisions" 2 "$(sql 'SELECT count(*) FROM "ReviewRecord"')"
check "one of them is the refusal" 1 "$(sql "SELECT count(*) FROM \"ReviewRecord\" WHERE outcome = 'refused'")"
check "the refusal wrote one review_refused security event" 1 "$(sql "SELECT count(*) FROM \"SecurityEvent\" WHERE action = 'review_refused'")"
check "still NO AuditLog row" 0 "$(sql 'SELECT count(*) FROM "AuditLog"')"
check "the refused item is STILL in P-4: nothing released, nothing deleted" 1 "$(sql "SELECT count(*) FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$PIPELINE_ID'")"
check "and no observation event exists after the whole pipeline" 0 "$(sql 'SELECT count(*) FROM "ObservationEvent"')"
check "every stored item is real: none of this wrote a synthetic row" 3 "$(sql "SELECT count(*) FROM \"QuarantinedEvent\" WHERE \"provenanceClass\" = 'real'")"

echo
echo "== 8f. B1-B (ii): U+2019 is CARRIED verbatim; an unhashable title is refused"
DOC_BAD="$WORK/bad.json"
(cd services/ingestion && python -c "
import json, sys
sys.path.insert(0, 'tests')
from datetime import datetime, timezone
from govuk_fixture import document, event
year = datetime.fromtimestamp(int(sys.argv[1]) / 1000, tz=timezone.utc).year
doc = document(years=(year, year + 1))
doc['scotland']['events'][0] = event(f'{year}-01-01', 'New Year' + chr(0x2019) + 's Day')
doc['scotland']['events'][1] = event(f'{year}-01-02', 'Bad' + chr(1) + 'Title')
print(json.dumps(doc))
" "$RETRIEVED_MS") > "$DOC_BAD"
(cd services/ingestion && python -m cbdc_ingestion.govuk_intake "$DOC_BAD"     --retrieved-at-ms "$RETRIEVED_MS" --confirm-real-intake) > "$WORK/bad.jsonl" 2>"$WORK/bad.err"
check "exactly one item is refused: the control character, not the apostrophe" ok "$(grep -q '11 admissible, 1 refused' "$WORK/bad.err" && echo ok || echo "no: $(cat "$WORK/bad.err")")"
check "the refusal names the control character" ok "$(grep -q 'control character' "$WORK/bad.err" && echo ok || echo no)"
check "and the U+2019 title IS carried, verbatim" ok "$(node -e "
const fs = require('fs');
const lines = fs.readFileSync(process.argv[1], 'utf8').trim().split(String.fromCharCode(10));
const apos = String.fromCharCode(0x2019);
const carried = lines.filter(l => l).map(l => JSON.parse(l)).filter(e => e.payload.name.includes(apos));
console.log(carried.length === 1 ? 'ok' : 'no: ' + carried.length);
" "$WORK/bad.jsonl")"

fi  # end of the 8a-8f self-exercising region (skipped in pause mode)

# C-11: ONE GENUINE record from the Z-6 evidence, into this DISPOSABLE database only.
# Owner authorization of 7 December 2026. Opt-in: without GOVUK_EVIDENCE_FILE naming the
# evidence file in local secure storage OUTSIDE the repository, this block does not run.
# NO provider request is made -- the file is the already-recorded response -- and NO raw
# provider text is printed: the checks name the event_id, the subdivision and lengths only.
if [ -n "${GOVUK_EVIDENCE_FILE:-}" ]; then
echo
echo "== 8g. C-11: one GENUINE Z-6 record, in the disposable database only"
GENUINE="$WORK/genuine.jsonl"
(cd services/ingestion && python -c "
import json, sys
from datetime import datetime
from pathlib import Path
from cbdc_ingestion.adapters.govuk_bank_holidays import GovUkBankHolidaysAdapter, parse_payload
from cbdc_ingestion.govuk_intake import envelopes_for
evidence = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
at = datetime.fromisoformat(evidence['run_at'])
observations = GovUkBankHolidaysAdapter().normalize(
    parse_payload(evidence['response_body'].encode('utf-8'), today=at.date()), at)
envelopes, refusals = envelopes_for(observations)
# ONE item, and the one that matters: a title the old ASCII rule refused.
chosen = next((e for e in envelopes if chr(0x2019) in e['payload']['name']), envelopes[0])
print(json.dumps(chosen, separators=(',', ':'), sort_keys=True))
print(f'INFO {len(observations)} observations, {len(envelopes)} admissible, {len(refusals)} refused',
      file=sys.stderr)
" "$GOVUK_EVIDENCE_FILE") > "$GENUINE" 2>"$WORK/genuine.err"
check "the evidence mapped with nothing refused" ok "$(grep -q '0 refused' "$WORK/genuine.err" && echo ok || echo "no: $(cat "$WORK/genuine.err")")"
check "253 observations came out of the real response" ok "$(grep -q '253 observations, 253 admissible' "$WORK/genuine.err" && echo ok || echo "no: $(cat "$WORK/genuine.err")")"
GENUINE_ENVELOPE="$(cat "$GENUINE")"
GENUINE_ID="$(printf '%s' "$GENUINE_ENVELOPE" | jqv event_id)"
echo "   event_id=$GENUINE_ID (the title itself is NOT printed)"
check "it is a real, quarantined bank_holiday" real "$(printf '%s' "$GENUINE_ENVELOPE" | jqv provenance_class)"
check "on the retrieved basis" retrieved "$(printf '%s' "$GENUINE_ENVELOPE" | jqv timestamps.source_timestamp_basis)"
check "carrying an ISO 3166-2 subdivision" ok "$(printf '%s' "$GENUINE_ENVELOPE" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(/^GB-(EAW|SCT|NIR)$/.test(d.payload.subdivision)?'ok':'no')")"
check "and a name carrying the provider's own U+2019" ok "$(printf '%s' "$GENUINE_ENVELOPE" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.payload.name.includes(String.fromCharCode(0x2019))?'ok':'no')")"

r="$(req POST /api/rt/v1/review/quarantine "$SUBMITTER_TOKEN" "$GENUINE_ENVELOPE")"
check "the GENUINE record is admitted end to end" 201 "$(status "$r")"
r="$(req GET /api/rt/v1/review/queue "$REVIEWER_TOKEN")"
check "it appears in the observed queue" ok "$(payload "$r" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.items.some(i=>i.event_id===process.argv[1])?'ok':'no')" "$GENUINE_ID")"
check "its subject carries the subdivision" ok "$(sql "SELECT subject FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$GENUINE_ID'" | grep -qE '^bank_holiday\.GBR\.GB-(EAW|SCT|NIR)$' && echo ok || echo no)"
# The name itself is never printed: the two SHA-256s are compared instead, so a
# byte-identical store is proved without logging raw provider text.
NAME_SHA="$(printf '%s' "$GENUINE_ENVELOPE" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(require('crypto').createHash('sha256').update(d.payload.name,'utf8').digest('hex'))")"
check "the stored name hashes to the provider's own bytes" "$NAME_SHA" "$(sql "SELECT encode(sha256(convert_to(envelope->'payload'->>'name', 'UTF8')), 'hex') FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$GENUINE_ID'")"
check "and it is stored as real" real "$(sql "SELECT \"provenanceClass\" FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$GENUINE_ID'")"

if [ "$PAUSE_MODE" = "1" ]; then
  check "the KnowledgeUpdate ledger is still EMPTY: no write has happened" 0 "$(sql 'SELECT count(*) FROM "KnowledgeUpdate"')"
  check "exactly ONE genuine record is queued, nothing else" 1 "$(sql 'SELECT count(*) FROM "QuarantinedEvent"')"
  COMPLETED=1
  cat <<PAUSED

======================================================================
 PAUSED FOR OWNER REVIEW. One genuine GOV.UK bank_holiday record is
 queued and UNDECIDED. The KnowledgeUpdate writer is ON: YOUR approval
 appends exactly ONE real, append-only knowledge row. No decision has
 been made, and this script makes none. The stack stays up (the DB
 persists) until you tear it down.
----------------------------------------------------------------------
 Base URL      : $BASE
 Reviewer token: $REVIEWER_TOKEN
 event_id      : $GENUINE_ID
 Source        : govuk.bank_holidays  https://www.gov.uk/bank-holidays.json
 Licence       : Open Government Licence v3.0
                 http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/
----------------------------------------------------------------------
 INSPECT (returns the payload WITH its OGL v3.0 licence block):
   curl -s -H "Authorization: Bearer $REVIEWER_TOKEN" "$BASE/api/rt/v1/review/queue"

 APPROVE (writes ONE real, append-only KnowledgeUpdate row, atomic):
   curl -s -X POST -H "Authorization: Bearer $REVIEWER_TOKEN" \\
     -H 'Content-Type: application/json' \\
     -d '{"outcome":"approved","reason":"<your reason>"}' \\
     "$BASE/api/rt/v1/review/items/$GENUINE_ID/decision"

 REJECT (no knowledge write; the item stays quarantined):
   curl -s -X POST -H "Authorization: Bearer $REVIEWER_TOKEN" \\
     -H 'Content-Type: application/json' \\
     -d '{"outcome":"refused","reason":"<your reason>"}' \\
     "$BASE/api/rt/v1/review/items/$GENUINE_ID/decision"

 TEAR DOWN when your review is complete (removes the DB and its volume):
   CBDC_ENV_DIR="$WORK/env" CBDC_SECRETS_DIR="$WORK/secrets" \\
   CBDC_DEV_TOKENS_FILE="$WORK/dev-tokens.json" \\
   CBDC_APP_DATABASE_URL=x CBDC_REVIEW_READER_DATABASE_URL=x WEB_HOST_PORT=$PORT \\
   docker compose -p $PROJECT -f infra/compose.yaml -f infra/compose.review-test.yaml \\
     -f infra/compose.review-observed-test.yaml --profile full down -v --remove-orphans
======================================================================
PAUSED
  echo "RESULT: PAUSED ($PASS checks passed, $FAIL failed; awaiting owner decision)"
  exit 0
fi

r="$(req POST "/api/rt/v1/review/items/$GENUINE_ID/decision" "$REVIEWER_TOKEN" '{"outcome":"approved","reason":"C-11: genuine record, disposable database only"}')"
check "a decision on the genuine record is recorded" 201 "$(status "$r")"
check "P-5 now holds three decisions" 3 "$(sql 'SELECT count(*) FROM "ReviewRecord"')"
check "the genuine item is STILL quarantined: nothing released" 1 "$(sql "SELECT count(*) FROM \"QuarantinedEvent\" WHERE \"eventId\" = '$GENUINE_ID'")"
check "no observation event exists after the genuine record" 0 "$(sql 'SELECT count(*) FROM "ObservationEvent"')"
check "still NO AuditLog row" 0 "$(sql 'SELECT count(*) FROM "AuditLog"')"
check "exactly ONE genuine record was admitted" 4 "$(sql 'SELECT count(*) FROM "QuarantinedEvent"')"
fi
fi

echo
echo "== 6. Phase 2 is unaffected with the feature on"
r="$(req GET /api/v1/transactions "$SUBMITTER_TOKEN")"
check "GET /transactions still 200" 200 "$(status "$r")"
r="$(req GET /api/v1/dashboard/summary "$SUBMITTER_TOKEN")"
check "GET /dashboard/summary still 200" 200 "$(status "$r")"
# No review path is reachable without the role, and none appears in the v0.4 surface.
r="$(req GET /api/rt/v1/review/queue "")"
check "the queue needs authentication" 401 "$(status "$r")"

if [ "$ALL_FEATURES" = "1" ]; then
echo
echo "== 7. A-10: the observation path, the handoff, the metrics surface, claims and route status, all on this same stack"
# 7a. Observations reach the browser path through the same Nginx the review flow just used.
STREAM="$WORK/stream.txt"
curl -sN --max-time 8 -H "Authorization: Bearer $SUBMITTER_TOKEN" \
     -H 'Accept: text/event-stream' "$BASE/api/rt/v1/observations/stream" > "$STREAM" 2>/dev/null || true
check "an SSE stream through Nginx delivers a snapshot" ok "$(grep -q '^event: snapshot' "$STREAM" && echo ok || echo no)"
check "and it carries the four synthetic pairs" ok "$(grep -q 'EUR/USD\|EUR' "$STREAM" && echo ok || echo no)"
check "every value is display_only, synthetic" ok "$(grep -q 'display_only' "$STREAM" && echo ok || echo no)"
check "the stream delivered updates as well as the snapshot" ok "$(grep -q '^event: update' "$STREAM" && echo ok || echo no)"

# 7b. OBSERVABILITY: the loopback-only surface inside the container, never published.
m="$("${COMPOSE[@]}" exec -T backend node -e "const h=require('node:http');h.get({host:'127.0.0.1',port:9464,path:'/metrics'},r=>{let b='';r.on('data',c=>b+=c);r.on('end',()=>process.stdout.write(b))}).on('error',e=>{console.error(e.code);process.exit(3)})" 2>/dev/null || true)"
check "the metrics surface answers on the container's loopback" ok "$(printf '%s' "$m" | grep -q 'observation_events_total' && echo ok || echo no)"
check "and it is NOT published to the host" unreachable "$(curl -s -o /dev/null --max-time 3 "http://127.0.0.1:9464/metrics" 2>/dev/null && echo reachable || echo unreachable)"
check "stream metrics moved on this stack" ok "$(printf '%s' "$m" | grep -q 'stream_connections' && echo ok || echo no)"
check "the G-1 defect counter is zero" ok "$(printf '%s' "$m" | node -e "const t=require('fs').readFileSync(0,'utf8');const m=/^observation_unaccounted_total\S*\s+(\S+)$/m.exec(t);console.log(!m||Number(m[1])===0?'ok':'no: '+m[1])")"

# 7c. The durable handoff, with the spool and the backend half both on: rows reach P-2.
rows=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
  rows="$(sql 'SELECT count(*) FROM "ObservationEvent"')"
  [ "${rows:-0}" -gt 0 ] && break
  sleep 2
done
check "the durable handoff committed observation events (3.4-S, on cbdc_app)" ok "$([ "${rows:-0}" -gt 0 ] && echo ok || echo "no: $rows rows")"
check "and every one of them is synthetic" 0 "$(sql $'SELECT count(*) FROM "ObservationEvent" WHERE "provenanceClass" <> \'synthetic\'')"
check "the handoff cursor advanced" ok "$([ "$(sql 'SELECT count(*) FROM "ObservationHandoffCursor"')" -gt 0 ] && echo ok || echo no)"

# 7d. CONTEXT_CLAIMS on the same stack: a real claim against a real routing record, as cbdc_app.
#     The routing endpoint is POST /api/v1/transactions (contract §3.2), and the record id is the
#     response's own `id` -- which is what AD-7 §8.1 requires a claim to name.
TXN='{"senderCountry":"GBR","receiverCountry":"PHL","amountUsd":300000.0,"state":{"mode":"historicalReplay","date":"2024-06-14"},"policy":"waterfall"}'
r="$(req POST /api/v1/transactions "$SUBMITTER_TOKEN" "$TXN")"
check "a routing request still succeeds with every feature on" 201 "$(status "$r")"
RECORD_ID="$(payload "$r" | jqv id)"
CLAIM="{\"request_kind\":\"transaction\",\"record_id\":\"$RECORD_ID\",\"captured_at\":\"$(date -u +%Y-%m-%dT%H:%M:%S.000Z)\",\"items\":[{\"event_id\":null,\"subject\":\"EUR/USD\",\"freshness\":\"stale\",\"age_ms\":1234,\"label\":\"Simulated\"}]}"
if [ -n "$RECORD_ID" ]; then
  r="$(req POST /api/rt/v1/context-claims "$SUBMITTER_TOKEN" "$CLAIM")"
  # 204, not 201: the claim is write-only, so there is nothing to return
  # (src/contextClaims/route.ts; 3.5-S2 excludes any read-back).
  check "the claim is stored (a real INSERT on cbdc_app, 3.5-S2's GRANT)" 204 "$(status "$r")"
  r="$(req POST /api/rt/v1/context-claims "$SUBMITTER_TOKEN" "$CLAIM")"
  check "a second claim for the same record is 409, by the P-6 unique index" 409 "$(status "$r")"
  check "exactly one claim row exists" 1 "$(sql 'SELECT count(*) FROM "ContextClaim"')"
  check "and it is a browser_claim, never an input" browser_claim "$(sql 'SELECT DISTINCT "trustLevel" FROM "ContextClaim"')"
else
  check "a routing record id was returned for the claim" ok "no"
fi
r="$(req POST /api/rt/v1/context-claims "" "$CLAIM")"
check "the claim route needs authentication" 401 "$(status "$r")"

# 7e. OBSERVATIONS_ROUTE_STATUS on: a 1.1 stream gets a route_status for its own request.
RS="$WORK/routestatus.txt"
( curl -sN --max-time 20 -H "Authorization: Bearer $SUBMITTER_TOKEN" \
       -H 'Accept: text/event-stream' -H 'X-Observations-Protocol-Accept: 1.1' \
       "$BASE/api/rt/v1/observations/stream" > "$RS" 2>/dev/null || true ) &
RS_PID=$!
sleep 3
req POST /api/v1/transactions "$SUBMITTER_TOKEN" "$TXN" >/dev/null
sleep 6
kill "$RS_PID" 2>/dev/null || true
wait "$RS_PID" 2>/dev/null || true
check "the 1.1 stream received a route_status frame for its own request" ok "$(grep -q 'route_status' "$RS" && echo ok || echo "no (AD-7 §5: 1.1 negotiation; see the limitation in the record)")"

# 7f. Nothing regressed: the Phase 2 surface with all six features on.
r="$(req GET /api/v1/dashboard/summary "$SUBMITTER_TOKEN")"
check "GET /dashboard/summary still 200 with every feature on" 200 "$(status "$r")"
r="$(req GET /api/rt/v1/review/queue "$REVIEWER_TOKEN")"
check "the review queue still answers the reviewer" 200 "$(status "$r")"
check "no AuditLog row was written by any of this" 0 "$(sql $'SELECT count(*) FROM "AuditLog" WHERE action LIKE \'REVIEW%\'')"
fi

echo
echo "-- $PASS passed, $FAIL failed"
COMPLETED=1
[ "$FAIL" -eq 0 ] || exit 1
echo "RESULT: OK"
