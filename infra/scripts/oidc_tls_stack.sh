#!/usr/bin/env bash
# Phase 3.7-L: ONE disposable, loopback-only OIDC stack with the private TLS listener, and a real
# login through it, to observe that the session cookie carries `Secure`.
#
#   bash infra/scripts/oidc_tls_stack.sh [--keep]
#
# This closes 3.7-L's limitation **L-10**. S1 fixed a real defect — the inner server overwrote the
# TLS front's `X-Forwarded-Proto` with its own `$scheme`, so a session cookie minted over TLS
# carried no `Secure` — but the fix could only be asserted in the rendered configuration, because
# `e2e/p3_tls.py` drives a dev-auth stack that mints no cookie. Here a real Keycloak login runs
# over the TLS listener and the cookie itself is read.
#
# What it starts: infra/compose.yaml + compose.oidc.yaml + compose.tls.yaml, nothing else. No file
# is edited; `CBDC_PUBLIC_ORIGIN` is the only new input, and unset it renders exactly what this
# overlay has always rendered (see the note beside it in compose.oidc.yaml).
#
# Everything secret — the Postgres and role passwords, the Keycloak admin password, the OIDC
# client secret and the TLS key — is generated per run OUTSIDE the checkout and removed on exit.
# Nothing is published beyond 127.0.0.1, and the identity provider publishes no port at all.
#
# No provider request of any kind is made: the only network peer is this host's own containers.
set -euo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
KEEP=0
[ "${1:-}" = "--keep" ] && KEEP=1

WORK="$(mktemp -d -t cbdc-37l-oidctls-XXXXXX)"
PROJECT="cbdc-37l-oidctls-$(openssl rand -hex 4)"
PORT="$(python -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')"
TLS_PORT="$(python -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')"
COMPOSE=(docker compose -p "$PROJECT"
         -f infra/compose.yaml -f infra/compose.oidc.yaml -f infra/compose.tls.yaml
         --profile full)

cleanup() {
  if [ "$KEEP" = "1" ]; then
    echo "INFO kept: project $PROJECT, files under $WORK (TLS key included — delete it)"
    return
  fi
  "${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

gen() { openssl rand 32 | base64 | tr '+/' '-_' | tr -d '=\n'; }
sha() { printf '%s' "$1" | sha256sum | cut -d' ' -f1; }

mkdir -p "$WORK/env" "$WORK/secrets"
PG_PW="$(gen)"; APP_PW="$(gen)"; RET_PW="$(gen)"; SEED_PW="$(gen)"; OBS_PW="$(gen)"
# Phase 3.6-L-partial S2 (Z-7): the review queue's observed-family reader.
REVIEW_PW="$(gen)"
OIDC_SECRET="$(gen)"; KC_PW="$(gen)"; ANALYST_TOKEN="$(gen)"

for n in postgres backend inference web; do
  [ -f "infra/env/$n.env.example" ] || continue
  sed "s/CHANGE_ME_LOCAL_ONLY/$PG_PW/g" "infra/env/$n.env.example" > "$WORK/env/$n.env"
  chmod 600 "$WORK/env/$n.env"
done

# Secret FILES, as AD10-D9 requires: no value reaches an image, a build argument or
# `docker inspect`. 644 because they are read inside containers running as another uid, the same
# reason the CI workflow gives.
printf '%s' "postgresql://cbdc:$PG_PW@postgres:5432/cbdc"                      > "$WORK/secrets/database_url"
printf '%s' "postgresql://cbdc_app:$APP_PW@postgres:5432/cbdc"                 > "$WORK/secrets/database_url_app"
printf '%s' "postgresql://cbdc_obs_reader_observed:$OBS_PW@postgres:5432/cbdc" > "$WORK/secrets/database_url_obs_reader"
printf '%s' "postgresql://cbdc_review_reader_observed:$REVIEW_PW@postgres:5432/cbdc" > "$WORK/secrets/database_url_review_reader"
printf '%s' "$OIDC_SECRET" > "$WORK/secrets/oidc_client_secret"
printf '%s' "$KC_PW"       > "$WORK/secrets/keycloak_admin_password"
printf '%s' "$APP_PW"      > "$WORK/secrets/db_app_password"
printf '%s' "$RET_PW"      > "$WORK/secrets/db_retention_password"
printf '%s' "$SEED_PW"     > "$WORK/secrets/db_seed_password"
printf '%s' "$OBS_PW"      > "$WORK/secrets/db_obs_reader_password"
printf '%s' "$REVIEW_PW"   > "$WORK/secrets/db_review_reader_password"
chmod 644 "$WORK"/secrets/*

# The User row a login needs: AUTH_MODE=oidc ignores the token entirely, but the row must exist
# or the callback refuses the login as an unmapped subject (D-27 R8).
printf '{"users":[{"userId":"u-analyst-1","email":"analyst@example.test","role":"analyst","tokenSha256":"%s"}]}\n' \
  "$(sha "$ANALYST_TOKEN")" > "$WORK/dev-tokens.json"
chmod 644 "$WORK/dev-tokens.json"

# The TLS material: generated here, outside the checkout, valid one day, never committed.
bash infra/scripts/gen_tls_cert.sh "$WORK/tls" good localhost >/dev/null

export CBDC_ENV_DIR="$WORK/env"
export CBDC_SECRETS_DIR="$WORK/secrets"
export CBDC_DEV_TOKENS_FILE="$WORK/dev-tokens.json"
export CBDC_TLS_DIR="$WORK/tls"
export WEB_HOST_PORT="$PORT"
export WEB_TLS_HOST_PORT="$TLS_PORT"
export WEB_HSTS_MAX_AGE=60
export CBDC_GIT_COMMIT="$(git rev-parse HEAD)"
# The one new input. It moves the five places that must agree together: Keycloak's front-channel
# URLs, the realm's single exact redirect URI, the issuer the backend checks `iss` against, and
# APP_ORIGIN. They cannot be moved one at a time.
export CBDC_PUBLIC_ORIGIN="https://localhost:$TLS_PORT"
# This process must trust the run's own CA. Nothing disables verification.
export SSL_CERT_FILE="$WORK/tls/ca.crt"

echo "== project $PROJECT: plaintext 127.0.0.1:$PORT, TLS 127.0.0.1:$TLS_PORT"
echo "== building and starting (web -> backend[AUTH_MODE=oidc, cbdc_app] -> postgres, + keycloak)"
"${COMPOSE[@]}" up -d --build --wait --wait-timeout 900
"${COMPOSE[@]}" --profile seed run --rm seed >/dev/null

echo
echo "== the identity provider must publish no port at all"
if "${COMPOSE[@]}" ps --format '{{.Service}} {{.Ports}}' | grep -E '^keycloak .*0\.0\.0\.0|^keycloak .*:::'; then
  echo "FAIL keycloak published a port"; exit 1
fi
echo "PASS keycloak publishes nothing"
"${COMPOSE[@]}" ps --format '{{.Service}} {{.Ports}}'

echo
echo "== a real login over the private TLS listener, with the plaintext listener as the control"
python infra/testing/oidc_smoke/run_tls_cookie_checks.py \
  --origin "https://localhost:$TLS_PORT" \
  --plain-origin "http://localhost:$PORT" \
  --admin-password-file "$WORK/secrets/keycloak_admin_password"
