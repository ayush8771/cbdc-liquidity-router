# syntax=docker/dockerfile:1
#
# Web image (arch §7.3): the production bundle served by nginx, which also proxies /api/
# to the backend, so the browser stays same-origin (arch §2, D9). Build context:
# services/web/ (its own .dockerignore).
#
#   docker build -t cbdc-web:local services/web                   # runtime (default)
#   docker build --build-arg VITE_OBSERVATIONS=on -t cbdc-web:obs services/web   # the D-24 observation panel (default: off)
#   docker build --target test --build-context contracts=contracts --build-context docs=docs -t cbdc-web-test:local services/web   # lint + tests (from the repo root)
#
# Run-time settings (no rebuild): BACKEND_HOST (default backend) and BACKEND_PORT (default 4000).
# Nothing secret is built in: VITE_* values are public. The data mode is the app default (live).
ARG NODE_IMAGE=node:20.20.2-bookworm-slim@sha256:2cf067cfed83d5ea958367df9f966191a942351a2df77d6f0193e162b5febfc0
ARG NGINX_IMAGE=nginx:1.28.0-bookworm@sha256:552e7481ca93ffccd046aa658dbbed22caefbc09c66fa7cd247cbb90b8a5c609

# ---- build: npm ci, then `tsc --noEmit && vite build` (tsconfig also checks test/) ----
FROM ${NODE_IMAGE} AS build
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Phase 3 D-24 (AD-1 §3.6): the observation panel is built in only when this is "on". Off by default; public, not a secret.
# An ARG, not an ENV, so it reaches `npm run build` but not the test stage below.
ARG VITE_OBSERVATIONS=off
# Phase 3.2 (contract v0.5 §1): the auth mode is chosen at build time and must match the backend's
# AUTH_MODE. Off the oidc overlay this stays `dev`, which is v0.4 behaviour. Public, not a secret.
ARG VITE_AUTH_MODE=dev
# Phase 3.5-S (AD8-Q9): the harness-only T6 render hook. Off by default, so no
# timing path is in a normal build; only e2e/p3_t6_latency.py turns it on.
ARG VITE_T6_PROBE=off
# Phase 3.5-S2 (authorization section 9.1): displayed-context capture. Off by default, so a D-24
# build sends no claim and the send path is minified away; only the capture harness turns it on.
# It must match the backend's CONTEXT_CLAIMS, which decides whether the route exists at all.
ARG VITE_CONTEXT_CLAIMS=off
RUN npm run build

# ---- test: `docker build --target test` ----
FROM build AS test
# The tests read ../../../../contracts/fixtures, ../../../../contracts/events and
# ../../docs/PHASE2_ARCHITECTURE.md, outside this build context, so only this target takes those
# folders as named contexts.
COPY --from=contracts fixtures /contracts/fixtures
COPY --from=contracts events /contracts/events
COPY --from=docs PHASE2_ARCHITECTURE.md /docs/PHASE2_ARCHITECTURE.md
# Two workers, not one per CPU: with 4 workers a CPU-heavy jsdom test passed alone in about 3 s
# but exceeded the 5 s default timeout in the full parallel run.
RUN npm run lint && npm test -- --maxWorkers=2

# ---- runtime (default target) ----
FROM ${NGINX_IMAGE} AS runtime
# The official image fills /etc/nginx/templates/*.template from the environment at start.
# The filter keeps envsubst from touching nginx's own $variables. The ENTRYPOINT flag makes the
# image set NGINX_LOCAL_RESOLVERS from /etc/resolv.conf (Docker's DNS), used by the template.
ENV BACKEND_HOST=backend \
    BACKEND_PORT=4000 \
    IDP_HOST=keycloak \
    IDP_PORT=8080 \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 \
    NGINX_ENVSUBST_FILTER="^(BACKEND_|IDP_|NGINX_LOCAL_RESOLVERS)"
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
# N-3: the HSTS policy guard. It runs before the templates are rendered and refuses to start the
# container when a non-loopback WEB_HSTS_ORIGIN is paired with the private-length HSTS policy.
# With no origin declared -- every build and every private stack today -- it exits 0 at once.
COPY --chmod=755 15-cbdc-hsts-policy.sh /docker-entrypoint.d/15-cbdc-hsts-policy.sh
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["curl", "-fsS", "http://127.0.0.1/healthz"]
