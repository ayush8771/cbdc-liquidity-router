# D-27: Narrow AD-10 authorization for Phase 3.2 (authentication, sessions, secrets, guards, CSP enforcement)

**Status:** **APPROVED by the project owner, 2 December 2026.**
**Approved under D-26: no independent human review.**

This record authorizes the remaining Phase 3.2 security foundation. It does not pass a gate, lower an
exit criterion, or authorize exposure beyond the private development environment (D-16). An external
security review remains a genuine precondition for **Gate 4**; solo self-approval cannot substitute for
it. All four capability gates stay **CLOSED**. D-18 is unchanged.

`docs/PHASE3_AD10_THREAT_MODEL.md` stays **DRAFT v0.2** as a document. This record approves the specific
decisions below and nothing else. `docs/PHASE3_AD11_PART_A.md` (P-7, P-8 only) and
`docs/PHASE2_API_CONTRACT_V05.md` are approved in the same act and are prerequisites of implementation.

## 1. Owner corrections applied to the reviewed plan

The plan reviewed on 2 December 2026
(`~/.gstack/projects/ayush8771-cbdc-liquidity-router/feature-phase3-target-b-eng-review-20261202-203424.md`)
is approved **subject to these five corrections**, which override the review's wording where they differ:

| # | Correction | Where it binds |
|---|---|---|
| C1 | SSE revocation is **session-specific**. Revoking one session must not close another session's stream, including another session of the **same user**. | §2 AD10-D13; §4 R2; test S-1, S-2 |
| C2 | The OIDC flow must validate **PKCE**, **state** and **nonce**, and the callback must be safe against injection, replay and fixation. Cookie `SameSite` must be handled correctly for a top-level redirect return. | §2 AD10-D3; §4 R3; tests O-1 to O-6 |
| C3 | The secrets mechanism must be **verified for all three processes** that read `DATABASE_URL`: `backend`, `migrate` and `seed`. | §2 AD10-D9; §4 R4; test X-1 |
| C4 | **Fail-open applies only to security-event logging.** Authentication and authorization **never** fail open. A session store that cannot be read fails **closed**: 503, never a granted request. | §2 AD10-D12; §4 R1; tests A-3, A-4 |
| C5 | One branch, `feature/phase3-target-b`, incremental commits, **no intermediate pull requests**. Under D-26 the single self-review therefore covers the whole security surface at once, and the PR body must say so. | §5 |

## 2. AD-10 decisions approved (for milestone 3.2 only)

| Decision | Approved scope |
|---|---|
| **AD10-D3** | Identity provider: **self-hosted Keycloak**, pinned image, on the internal Compose network, no published port, no egress. Authorization code flow with **PKCE (S256)**, `state` and `nonce`, all three required and all three verified (C2). Login starts as a **plain top-level navigation** to the backend, never a form submit, so CSP `form-action 'self'` stays correct and no IdP origin is added. |
| **AD10-D4** | **Server-side sessions.** Opaque 256-bit session id in an `HttpOnly`, `SameSite=Lax`, `Path=/` cookie; the store holds only its SHA-256. 30 min idle, 8 h absolute. A new id is issued on every successful login (fixation). `Secure` is set only when the request arrived over TLS, which on the loopback pilot it does not — recorded as a residual of AD10-D8. **`SameSite=Lax`, not `Strict`:** the OIDC callback is a cross-site top-level `GET` navigation from the IdP, and `Strict` would withhold the cookie on it. `Lax` withholds the cookie on every cross-site non-safe method, which with the §5.1 origin rule and the required custom header is the control AD-10 intended (C2). |
| **AD10-D5** | **§5.1 as written**, applied by **method and prefix** — any non-safe method under `/api/` — never by a route list, so an endpoint added later cannot fall through. The OIDC callback is the one exception: a top-level `GET` protected by `state`. |
| **AD10-D6** | CSP **enforced**, policy byte-identical to the S1 report-only policy including `form-action 'self'`. Flipped **last**, after the login flow exists, so the login navigation is observed under enforcement. Still no `report-uri`/`report-to` (off-host reporting is egress, D-26 §2.1). |
| **AD10-D7** | Rate limits at **both** layers, §5.3 numbers. The per-IP Nginx layer is accepted as **weak** behind Docker NAT and is not relied on. The **`/api/rt/v1` mutation row is dropped** from 3.2: no such route exists; §5.1's prefix-and-method rule covers it when 3.5 adds one. |
| **AD10-D9** | Secrets: one typed `*_FILE` read in backend configuration, **not** three entrypoint wrappers. Verified for `backend`, `migrate` and `seed` (C3). |
| **AD10-D10** | The §5.6 role split **minus** the observation roles. The backend integration suite cleans up on a separate privileged fixture connection; the code under test keeps the application role. |
| **AD10-D11** | Security events in a **separate durable table** (P-7) plus a **stdout fallback** marked `durable: false`. |
| **AD10-D12** | **Fail open for security-event logging only** (C4). A logging fault never blocks or changes a request, a sign-in or a sign-out. Authentication and authorization fail **closed**: an unreadable session store yields **503 with `Retry-After`**, never 401 and never a granted request. 3.2 has **no** database-backed privileged mutation, so AD-10 §6 case (a) is empty and **AD10-D14 / AD11-D10 stay out of scope** — this holds only while AD10-D18 and R8 below hold. |
| **AD10-D13** | **Session-specific** revocation: immediate and in-process on logout, plus a per-stream backstop at the existing heartbeat interval for a session that disappears from the store. One user's other sessions are unaffected (C1). |
| **AD10-D15** | **Accept (a)**: a user who only watches the observation panel is idle-expired while watching. No client activity signal. |
| **AD10-D16** | Contract revision **first** (`docs/PHASE2_API_CONTRACT_V05.md`), then implementation. `AUTH_MODE` selects exactly **one** mode per process; `dev` remains the default and is unchanged; `oidc` is new. No dual-accept period. |
| **AD10-D17** | IdP role-change propagation: **next login only**. The stale-role window is bounded by the idle and absolute session lifetimes and is recorded as a residual (S-8). No claim-refresh timer and no back-channel logout in 3.2. |
| **AD10-D18** | **Keep contract v0.4 record visibility** (all authenticated users read all records). **No application administrator role.** Role grants and IdP-side session revocation live in the IdP. `reviewer` is not introduced. |

**Explicitly still unapproved and out of 3.2:** AD10-D1, D-1a, D-2 (the `engine` network; **B-4 stays open**, D-25
unchanged), AD10-D8 (TLS and HSTS), AD10-D14, AD11-D10, AD11-D11 to AD11-D15, AD7-D7, and AD-10 and
AD-11 as whole documents. **F-5 stays provisional and exit criterion 9 is unmet.**

## 3. Preserved without change

- **Target A** (D-24, the 3.3-A synthetic adapter layer, the 3.3-S A-4 work): synthetic-only, local-only,
  no provider, credential, transport, egress or network; `usage: display_only` on every envelope; the
  D-24 generator still the service default; no registry record selecting the A-4 adapter.
- **D-26** solo development mode, including the self-review checklist and what CI does and does not enforce.
- **AD-6 B-3**: `src/observations/` must not import `db/`, `routes/`, `config/`, `mappers/` or
  `inferenceClient/`. The revocation mechanism is **injected from `app.ts`**, the only allowed composer.
- **AD-6 B-5**: the inference service holds no `DATABASE_URL`.
- Contract v0.4 behaviour for every endpoint in `AUTH_MODE=dev`, including 401-before-405 (Q14) and Q19.
- `ppoProjected` stays disabled. The OpenAPI files stay **DRAFT** and non-normative.
- All four capability gates stay **CLOSED**.

## 4. The nine remedies, as approved

| | Approved |
|---|---|
| **R1 (F1)** | The 3.2 migration creates **`Session`** (P-8) and **`SecurityEvent`** (P-7). The store holds the **SHA-256 of the session id**, never the id. A new id on every login. Store unreadable ⇒ **503**, fail closed (C4). |
| **R2 (F2)** | `closeSession(sessionId)` on the stream hub for immediate revocation, plus an injected `verifySession(sessionId)` backstop called at each heartbeat. Both arrive as **plain function values from `app.ts`**; `src/observations/` gains no import. Session-specific (C1). Authorized as a change to feature-complete D-24 code, with the D-24 regression contract re-run. |
| **R3 (F3)** | **`openid-client` ^6.9.1** (panva), one direct dependency, pinned by lockfile; it brings `oauth4webapi` and `jose`. Everything else from `node:crypto`, Express 5 and Prisma: no cookie, session or rate-limit dependency. PKCE, state and nonce are validated by the library, and the backend additionally asserts each check was present (C2). |
| **R4 (F4)** | `DATABASE_URL_FILE`, `OIDC_CLIENT_SECRET_FILE` and `SESSION_SIGNING_KEY_FILE` read in `config.ts`, verified for `backend`, `migrate` and `seed` (C3). `e2e/stack-security.py`'s secret scan is extended. |
| **R5** | AD-10 §4.5's MSW mock-mode row is **void** (no MSW exists) and is struck in the v0.5 record. |
| **R6** | The `/api/rt/v1` mutation rate-limit row is **dropped** from 3.2. |
| **R7 (F7)** | The web stream 401 guard is rebased on the **session epoch**, in the same commit as the cookie switch. |
| **R8 (F8)** | **Login never writes a `User` row.** The IdP subject (`iss`,`sub`) is mapped to an existing seeded `User.id`; an unmapped subject is **refused** and the refusal is written as a `SecurityEvent`. This is what keeps AD-10 §6 case (a) empty. |
| **R9** | The `NODE_ENV=production` refusal is narrowed to `AUTH_MODE=dev`. |

## 5. Branch and review record (C5)

One branch, `feature/phase3-target-b`, incremental commits, no intermediate pull requests. Under D-26 the
mechanical second check is a written self-review checklist in the single pull request plus the test
suites, and that one self-review covers the entire security surface of this milestone. The pull request
body must state this explicitly. **Do not merge and do not deploy** under this record.

## 6. Required tests (regression and security)

Approved as the acceptance set; `/qa` input is
`~/.gstack/projects/ayush8771-cbdc-liquidity-router/Ayush-feature-phase3-target-b-eng-review-test-plan-20261202-203424.md`.

| ID | Test |
|---|---|
| A-1 | No cookie, unknown id, expired id ⇒ 401 `UNAUTHENTICATED` |
| A-2 | Idle and absolute expiry both enforced; a new id is issued on login |
| A-3 | Store unreadable ⇒ **503 + `Retry-After`**, never 401, never granted (C4) |
| A-4 | A security-log write failure never blocks a request, sign-in or sign-out (C4) |
| O-1 | `/auth/login` issues PKCE verifier, `state` and `nonce`, and stores them server-side |
| O-2 | Callback with a wrong or missing `state` ⇒ refused |
| O-3 | Callback with a wrong or missing `nonce` ⇒ refused |
| O-4 | Callback without the PKCE verifier ⇒ refused |
| O-5 | Callback replay (same `state` twice) ⇒ refused |
| O-6 | Unmapped IdP subject ⇒ refused, `SecurityEvent` written (R8) |
| S-1 | Revoking session X closes X's stream |
| S-2 | Revoking session X leaves the **same user's** session Y stream open (C1) |
| S-3 | A session that vanishes from the store is closed within one heartbeat |
| G-1 | Cross-origin non-safe request ⇒ 403, on `/api/v1` and by prefix |
| G-2 | Missing `X-Requested-With` on a non-safe request ⇒ 403 |
| G-3 | `Origin: null`, and absent `Origin` with `Sec-Fetch-Site: cross-site`, refused |
| G-4 | Per-user 429 with `Retry-After` while a second user still succeeds |
| X-1 | `*_FILE` secrets verified for `backend`, `migrate` and `seed` (C3) |
| D-1 | `observationIsolation.test.ts` passes: no new import out of `src/observations/` |
| D-2 | D-24 contract: `observationStream.test.ts` plus both A-4 demonstrations |
| R-1 | The Phase 2 and D-24 suites pass unchanged under `AUTH_MODE=dev` |

## 7. Implementation notes, recorded after the work (2 December 2026)

What was actually built, where it differs from §2 to §6 above. This section records facts; it
changes no decision.

| # | Note |
|---|---|
| 1 | **`SESSION_SIGNING_KEY_FILE` (§4 R4) does not exist and is not needed.** The cookie carries an opaque 256-bit random id that is looked up in the store; it is not a signed payload, so there is nothing to sign. Two secrets are read from files, not three: `DATABASE_URL_FILE` and `OIDC_CLIENT_SECRET_FILE`, plus the three role passwords used by the role applier. |
| 2 | **`cbdc_security_log` is not created.** With INSERT-only `SecurityEvent` privileges on `cbdc_app` and no privileged mutation in 3.2 to make atomic, a second role and pool would buy no property this milestone needs. Recorded in AD-11 Part A §4; reopening it belongs to AD10-D14 / AD11-D10. |
| 3 | **Secrets and the provider arrive as an overlay**, `infra/compose.oidc.yaml`, rather than as edits to `infra/compose.yaml`. The Phase 2 stack is therefore provably unchanged: `docker compose -f infra/compose.yaml --profile full config` renders byte-identically to before the work. AD10-D1a's overlay-versus-edit concern was about the `engine` network, which stays out of scope; this note records that the secrets change took the overlay form. |
| 4 | **`OIDC_METADATA_URL` is new and is not in §2.** The browser reaches the provider at `http://localhost:8080/idp/...` and the backend at `http://keycloak:8080/idp/...`, so the `iss` claim can only equal one of them and discovery-by-issuer would always fail on the other side. The document is fetched from the internal address and its own `issuer` is authoritative; every id_token is still verified against it. The provider is proxied under `/idp/` by the web service, which is what keeps every step of login same-origin and lets CSP stay `form-action 'self'`. |
| 5 | **The origin, CSRF and per-user rate-limit guards are active only under `AUTH_MODE=oidc`.** A bearer token is not sent automatically by a browser, so in dev mode they would add nothing while changing approved v0.4 behaviour, which §3 preserves. |
| 6 | **Fail-open is enforced in code, not only documented.** `neverThrows()` wraps the security log inside `createSessionAuth`, `createOidcAuth`, `originGuard` and `rateLimit`. A test found that a throwing log had turned a 403 into a 500, which is exactly the failure C4 forbids. |
| 7 | **`npm run db:roles:verify` was added**, so the privilege split in §2 AD10-D10 is a re-runnable check against a live database rather than a one-off observation. |

### 7.1 Verification obtained on 3 December 2026

The four gaps recorded on 2 December were closed by running them. Everything below is a measured
result on commit `be19ee1` plus the fixes in §7.2; nothing here is a prediction.

| Test | State |
|---|---|
| The web suite | **Passes. 54 files, 1785 tests, 0 failures**, in the exact target CI uses: `docker build --target test --build-context contracts=contracts --build-context docs=docs services/web` (Node 20.20.2, `--maxWorkers=2`). The 2 December abort was the host's Node 24.11.1, not the change. The new cookie-session tests are the **10** in `test/authOidc.test.tsx`, plus 1 in `test/nginxSecurityHeaders.test.ts`; the commit message for `3820af8` says 18, which is wrong — the file has 10 `it(` blocks. |
| The backend suite | **Passes. 2119 tests, 0 failures**, `docker build --target test --build-context contracts=contracts services/backend`. |
| O-1 | **Verified live.** `GET /auth/login` issued `code_challenge_method=S256`, `state` and `nonce`, and set `cbdc_login` HttpOnly, SameSite=Lax, `Path=/api/v1/auth`, `Max-Age=600`. |
| O-2 | **Verified live.** A tampered `state` on an otherwise valid callback ⇒ 403, `login_refused_state` recorded. |
| O-5 | **Verified live.** Replaying the same valid callback URL ⇒ 403. The first callback clears the flow cookie, so the replay is classified `login_refused_state` ("no login flow cookie") rather than `login_refused_replay`; the refusal itself is what O-5 requires. |
| O-6 | **Verified live.** An IdP user with no `User` row (`u-unmapped-1`) ⇒ 403, no session, and a durable `login_refused_unmapped_subject` row with detail "no seeded user for the preferred_username claim". R8 holds. |
| O-3, O-4 | **Still unit-level only.** The nonce and the PKCE verifier are held server-side and are never in a request, so neither can be withheld or altered by a client; they cannot be driven from outside the process. What changed is that `openid-client` now performs the real verification in the exercised path, rather than an injected double. |
| A **real end-to-end login** | **Performed.** `u-analyst-1` signed in through Keycloak 26.4.7 and received `cbdc_session` (HttpOnly, SameSite=Lax, `Path=/`, `Max-Age=28800`); `GET /auth/me` returned the mapped user and role. Logout required `X-Requested-With` (403 without it, 204 with it) and ended the session (401 after). This had never been done before. |
| S-1, S-2 | **Verified live.** With two sessions of the **same** user streaming, revoking X closed X's stream within 8 s while Y stayed open and authenticated; Y ended only at the client's own 45 s cap. |
| S-3 | **Verified live.** Deleting the `Session` row out of band closed the stream 8 s later, inside one 15 s `HEARTBEAT_INTERVAL_MS`; the last frame received was a heartbeat. |
| G-1, G-2, G-3 | **Verified live.** Cross-origin POST, missing `X-Requested-With`, `Origin: null`, and absent `Origin` with `Sec-Fetch-Site: cross-site` all ⇒ 403, each with its own `SecurityEvent`. A foreign `Origin` on a **safe** GET is also refused, which is stricter than G-1's wording and is what `requestGuards.ts` intends. |
| G-4 | **Verified live.** Thirteen POSTs to `/api/v1/transactions` as one user gave ten 422s then **429 with `Retry-After: 60`**, while a second user's POST in the same window still reached the handler (422). This is the functional limit, exercised request by request; it is **not** a load test, and the ENGINE_BUSY claim in AD-10 §5.3 remains unmeasured. |
| X-1 | **Verified live, after a fix.** None of the six secret values appears in `docker inspect` for `backend`, `keycloak`, `web` or `migrate`. Before the fix in §7.2 item 6, `database_url` **did** appear, via `backend.env`'s own `DATABASE_URL`. |
| The per-IP edge limit behind Docker NAT | **Measured, and the prediction holds.** Nginx logged `client: 172.19.0.1` — the Docker gateway — for every host-originated request, which is the network's gateway address. Clients arriving through the published port therefore share one bucket and cannot be told apart. AD-10 §5.3 was right and AD10-D7's weak control is confirmed weak, now with evidence. The `cbdc_auth` zone (10 r/m, burst 10) was tripped by ordinary repeated logins from one host, since a single login spends about four requests in that zone. |
| A load test of the limits | **Still not run.** Unchanged from 2 December. |

### 7.2 Defects found by running it, and fixed

Every one of these was invisible to the unit tests and blocked the stack or broke a stated property.

| # | Defect | Fix |
|---|---|---|
| 1 | `VITE_AUTH_MODE` is read by the web app but was passed by nothing, so the oidc overlay served a bundle still in `dev` mode: it would send a bearer token and no login could ever succeed. | `ARG VITE_AUTH_MODE=dev` in `services/web/Dockerfile`, set to `oidc` by the overlay, under its own image tag `cbdc-web:oidc`. |
| 2 | Keycloak 26.4 has no `KC_BOOTSTRAP_ADMIN_PASSWORD_FILE`. The container exited with "bootstrap-admin-username available only when bootstrap admin password is set", so **the stack could not start at all**. | The entrypoint exports `KC_BOOTSTRAP_ADMIN_PASSWORD` from the secret file, as it already did for the client secret, keeping the value out of `docker inspect`. |
| 3 | The backend's `build` stage never copied `scripts/` — only `test` did — so the overlay's role applier failed with `Cannot find module '/app/scripts/apply-db-roles.mjs'` and `migrate` exited 1. | `COPY scripts ./scripts` moved from the `test` stage into `build`. Net zero lines. |
| 4 | `realm-cbdc.json` carried a top-level `_comment`, which the importer rejects: "Unrecognized field \"_comment\"". **The realm had never been imported.** | The text moved to `infra/keycloak/README.md`; JSON has no comment syntax. |
| 5 | The healthcheck probed `/health/ready`, but `KC_HTTP_RELATIVE_PATH` applies to the management interface too, so the real path is `/idp/health/ready`. Keycloak stayed `unhealthy` and every dependent service was skipped. | Path corrected in the healthcheck. |
| 6 | **The code exchange could never work.** Metadata was fetched internally but Keycloak served *browser-facing* URLs for every endpoint, so `token_endpoint` and `jwks_uri` pointed at `http://localhost:8080/...`, which inside the backend container is the backend itself. The callback failed with a `TypeError` ("fetch failed") and was misclassified as `login_refused_pkce`. | `KC_HOSTNAME_BACKCHANNEL_DYNAMIC: "true"`. Front-channel URLs and the `iss` claim stay at `KC_HOSTNAME`; back-channel URLs are served per request host, so the backend gets `http://keycloak:8080/...` while `iss` stays the address the browser used. |
| 7 | `backend.env`'s `DATABASE_URL` is superseded by `DATABASE_URL_FILE` but `env_file` still placed it in the container environment, where `docker inspect` reads it — defeating AD10-D9 for anyone who followed `backend.env.example`'s instruction to replace the placeholder locally. | The overlay sets `DATABASE_URL: ""` on `backend`, `migrate` and `seed`, so the property holds whatever the operator left in `backend.env`. |

The base Phase 2 stack is still provably unchanged: `docker compose -f infra/compose.yaml --profile full config` renders byte-identically with and without these edits (sha256 `87ceb11e…`, compared under an identical environment).

### 7.3 Open findings from 3 December, and what was done about them

| # | Finding | State |
|---|---|---|
| 1 | CI covered no `AUTH_MODE=oidc` stack | **Closed.** `.github/workflows/phase3-oidc-smoke.yml` starts the overlay on a disposable loopback-only stack and runs the real login. |
| 2 | The privilege split was applied but not in effect | **Closed.** The backend now connects as `cbdc_app`; see AD-11 Part A §4.1 and §5.1. |
| 3 | Switching to `cbdc_app` broke writes and silenced security events | **Closed, with the narrowest grant that works.** A column-scoped `UPDATE ("engineResponse")` on three tables, and `createMany` instead of `create` for `SecurityEvent`. Recorded in AD-11 Part A §4.1. |
| 4 | `start-dev` loses hand-created realm users on recreate | **Documented**, `infra/keycloak/README.md` and `infra/README.md`. The CI job creates its users through the admin API each run, so it does not depend on them surviving. |
| 5 | `VERIFY_PROFILE` refuses a user with no first or last name | **Documented** in the same two places, and the smoke test sets both. |

### 7.4 Verification obtained on 3 December 2026 (second pass)

| Test | State |
|---|---|
| The login rate limit throttling ordinary use | **Fixed and measured.** The `cbdc_auth` zone was 10 r/m while one browser login spends two requests in it plus the provider's authenticate POST, and the shared NAT bucket made that the budget for every client together; a second login in a minute was refused. The zone is now 60 r/m with burst 20, and it no longer covers the two paths that never carry a credential: `GET /api/v1/auth/me` (asked on every page load) and `/idp/resources/` (the login page's CSS, JS and fonts, a dozen requests per login) are on the ordinary zone. **The intended control is unchanged**: per-account brute force is Keycloak's (`bruteForceProtected`, `failureFactor` 10, `maxFailureWaitSeconds` 900), and the per-user engine limit is the real per-client control. Measured: **five consecutive logins, 40 `/auth/me` and 30 `GET /transactions` all pass with zero 429s**, where the first alone used to fail. |
| The limits still exist | **Measured.** A *concurrent* flood of 240 `/auth/login` requests over 24 connections, offered at 11 req/s, was **refused 200 of 240 times**. A sequential flood is useless as a check: at roughly one request per second it stays inside a 60 r/m zone, which is why `run_rate_checks.py` uses threads. |
| G-4, the per-user engine limit | **Measured again after the change.** Ten requests pass, then 429 with `Retry-After`, while a second user's request in the same window still reaches the handler. |
| O-1, O-2, O-5, O-6, G-2, end-to-end login and logout | **Automated.** `infra/testing/oidc_smoke/run_smoke.py` drives the real flow through the published port and asserts 35 checks; **35/35 pass**. It runs in CI on every push that touches the stack. |
| X-1, and only-web-is-published | **Automated in CI.** The job fails if any secret value appears in `docker inspect`, or if any service other than `web` publishes a port. |
| The contract checker was failing on this branch | **Fixed.** `check_contracts.py` reported `no success fixture for GET /api/v1/auth/login`, `GET /api/v1/auth/callback` and `POST /api/v1/auth/logout`, so `phase2-integration` was red at `2ffc2c0`. Two of those could never have been satisfied: the checker counted only a 2xx as success, and those endpoints declare **302** as their only non-error response. The rule now accepts a documented 3xx, bodyless responses are handled (a 204 and a 302 carry no body), a session cookie satisfies a secured operation where a bearer token would, and three fixtures were added from the live run. `python infra/scripts/check_contracts.py` → **89 fixtures, 2 OpenAPI documents: OK**; `python -m pytest infra/scripts/tests` → **612 passed** (it was 6 failed, 606 passed). |
| A load or soak test | **Still not run.** What exists is a focused functional check at about 11 req/s from one host. Behaviour under real concurrency, the ENGINE_BUSY claim in AD-10 §5.3, and latency under load are all **unmeasured**. |
| The per-IP edge limit behind Docker NAT | **Still the weak control AD10-D7 accepts**, now with the measurement in §7.1. Raising the zone to 60 r/m does not change that every host-originated client shares one bucket; it only moves the threshold above ordinary use. |
| Plain http off loopback | **A newly recorded limit.** Keycloak marks `AUTH_SESSION_ID`, `KC_AUTH_SESSION_HASH` and `KC_RESTART` `Secure` whatever the realm's `sslRequired`, because it pairs them with `SameSite=None`. Browsers accept those over `http://localhost` because loopback is a trustworthy origin, which is why the pilot works; on **any non-loopback host over plain http a browser would reject them and login would not work at all**. TLS (AD10-D8) is therefore a prerequisite for any non-loopback use, not a hardening step. |

These remain the reason this milestone is **not** a gate pass. Gate 4 still needs an external
security review, which no part of this work substitutes for.

### 7.5 Bounded exceptions approved by the owner, 3 December 2026

Two exceptions were granted after the verification in §7.4 showed the milestone as designed could not
run. Both are **bounded to Phase 3.2** and neither opens a gate. The architecture records carry the
detail; this section is the authorization.

### E-1 — AD-11: column-scoped `UPDATE` of `engineResponse`

**Approved.** `cbdc_app` may `UPDATE` the `engineResponse` column — and only that column — of
`RoutingDecision`, `Comparison` and `Explanation`, **only** for the existing verbatim-preservation
transaction in `src/db/exactEngineResponse.ts`.

- **Why:** Prisma rounds every double in a `Json` field to 16 significant digits, so the engine's
  response is rewritten from text inside the same transaction as the insert to keep it verbatim
  (contract §3.4, §6.1). Without it `POST /transactions` returns 500 with
  `permission denied for table RoutingDecision`.
- **Bound:** no other column, table, statement or caller. Any further UPDATE on a business record is
  unapproved.
- **Recorded, as the approval requires:** **database privileges alone do not guarantee write-once
  immutability.** The grant is per column, not per row or per transaction, so PostgreSQL would allow
  this column to be rewritten on any row at any later time. What makes the record write-once is the
  application code — one statement, in the insert's own transaction, before any reader sees the row —
  which is a code-and-review property, not an enforced one. `AuditLog` keeps no UPDATE privilege, so
  the audit trail stays privilege-enforced append-only. Full statement, including what real
  enforcement would need, in **AD-11 Part A §4.1**.
- **Evidence:** `db:roles:verify` **25/25**, asserting both that `SET "engineResponse"` is allowed and
  that `SET "policy"` and `SET "id"` are refused (42501), so the grant did not widen into a table
  UPDATE. AD-11 Part A §5.1.

A second, related finding needed **no** privilege change and is recorded in AD-11 Part A §4.1 item 2
and AD-10 §5.6: Prisma's `create` compiles to `INSERT … RETURNING` every column and so needs SELECT,
which INSERT-only denies. The fix is `createMany` in the code; the INSERT-only role stands exactly as
approved.

### E-2 — AD-10: revised authentication throttle, 60 r/m burst 20

**Approved.** The `cbdc_auth` edge zone is **60 r/m, burst 20**, replacing 10 r/m, and no longer
covers `GET /api/v1/auth/me` or `/idp/resources/`, neither of which carries a credential.

- **Why:** 10 r/m throttled *ordinary* logins. One browser login spends two requests in the zone plus
  the provider's `login-actions` POST, the login page pulls about a dozen theme files through the same
  prefix, and the bucket is shared behind NAT — so a second login within a minute was refused.
- **Retained, and relied upon:** Keycloak's brute-force protection (`bruteForceProtected: true`,
  `failureFactor: 10`, `maxFailureWaitSeconds: 900`). The edge zone is flood protection and never was
  the brute-force control; per-account lockout after 10 failures is unchanged, as are the per-user
  engine limit, the server-side flow cost per attempt and the 60 s code lifespan.
- **NAT limitation documented, as the approval requires:** measured, not assumed. On Docker Engine
  29.9.3 nginx logged `client: 172.19.0.1` — the Compose gateway — for every host-originated request.
  Every client arriving through the published port therefore shares **one** bucket and one client can
  exhaust it for all. Raising the rate moves the threshold above ordinary use; it does not make the
  limit per-client. The per-IP row stays the weak control AD10-D7 accepts, and the **per-user** limits
  remain the real per-client control. A front proxy supplying a trusted client address is out of 3.2
  scope. Full statement in **AD-10 §5.3.1**.
- **Evidence:** `run_rate_checks.py` **8/8** — five consecutive logins, 40 `/auth/me` and 30
  `GET /transactions` with zero 429s; a concurrent flood of 240 `/auth/login` at ~11 req/s refused
  199–200 times; G-4 still 429 with `Retry-After` while a second user succeeds.
- **Not covered:** a load or soak test, the ENGINE_BUSY claim in AD-10 §5.3, and latency under
  concurrency. AD-8 still owns the final numbers; this sets 3.2's.


### 7.6 CI status on this branch, 3 December 2026

**`phase3-oidc-smoke` passes.** Run **47053481221** on commit `5ad49f5`, every step green:

| Step | Result |
|---|---|
| The base stack is unchanged by the overlay | renders |
| Start the stack under `AUTH_MODE=oidc` | up and healthy |
| Only the web port is published, on loopback | no other service publishes a port |
| No secret reaches `docker inspect` (X-1) | `no secret value appears in docker inspect` |
| Seed the two `User` rows | `Seeded 2 development users` |
| The backend connects as `cbdc_app`, not the owner | `connected roles: cbdc cbdc_app` |
| Privilege split against the live database | **25/25 privilege checks as specified, RESULT: OK** |
| Real OIDC login and logout | **35/35 OIDC smoke checks passed, RESULT: OK** |
| Ordinary use is not rate limited, and a flood still is | **8/8 rate-limit checks passed, RESULT: OK** |

Four earlier runs failed, every one of them in the test harness rather than the product, and each is
worth recording because the same traps will catch the next person:

| Run | Failure | Cause |
|---|---|---|
| 47045117774 | `cat: /run/secrets/keycloak_admin_password: Permission denied`, keycloak exited 2 | A Compose secret backed by a host file is a bind mount keeping the host's owner and mode. The files were 600, owned by the runner; the containers read them as uid 1000. Windows bind mounts ignore Unix modes, so it passed locally. Now 644, as `phase2-stack.yml` already does for its token file. |
| 47047159593 | `could not obtain a Keycloak admin token: HTTP 429` | The smoke step immediately before spends the edge budget, and that bucket is **shared** behind NAT (§7.5 E-2). Waited out with `--settle-seconds`, not worked around. |
| 47048558975, 47049457812 | `Invalid username or password` | **`u-viewer-1` was never created in Keycloak.** `run_smoke.py` created only its `--user-id` and `--unmapped-user-id`. The failure was fatal, so it discarded seven passing results and looked like the *first* login failing. The user is now created, and that check records a failure instead of aborting. |
| 47051994191 | 3 of 8 rate checks failed | **Host speed.** The runner offered 226 req/s on loopback where the development host manages about 11, so unpaced loops emptied the ordinary `/api/` burst of 40 and NGINX refused the rest — the checks were measuring the edge zone, and the engine-limit check never reached the backend (an NGINX 429 carries no `Retry-After`). The ordinary-use loops now run at 10 req/s, half the zone's rate. |

**The other six workflows have never run on this branch, and still have not.** `tests`,
`phase2-docker`, `phase2-integration`, `phase2-stack`, `phase3-observations` and
`phase3-acceptance-gate` all restrict their `push` trigger to `main`,
`feature/phase2-platform` and `feature/phase3-platform`; `phase3-acceptance-gate` is scoped to
`feature/phase3-platform` alone. Their other trigger is `pull_request`, and **no pull request exists
for this branch** and none is to be opened. So:

- the contract-checker repair recorded in §7.4 was verified **locally** (`check_contracts.py` →
  89 fixtures OK; `infra/scripts/tests` → 612 passed). `phase2-integration` was never literally red
  on a runner, because it never ran here. The earlier wording "so `phase2-integration` was red at
  `2ffc2c0`" overstated that: the **checker** failed, the **workflow** did not run.
- the backend and web suites (2119/2119 and 1785/1785) are likewise local runs of the exact
  `--target test` images CI builds, not runner results.

Adding this branch to those six allowlists would give real CI evidence, but it changes the trigger
surface of six workflows including a **gate** workflow, so it is **left to the owner** and is not
done here.


### 7.7 Review findings fixed, 3 December 2026

A read-only review of the 3.2 diff against D-27, AD-10, AD-11 and contract v0.5 raised four items.
All four are addressed; none needed a contract change, a migration or a new error code.

| # | Finding | Resolution |
|---|---|---|
| 1 | **An open SSE stream survived a session-store outage indefinitely**, contradicting AD-10 §4.3 item 9, which requires a check that *cannot confirm* the session to close the stream within one backstop interval. `isLive` returned `true` on a store fault and the hub's rejection handler kept the stream open. | **Fixed in the code, not the record.** `src/auth/session.ts` `isLive` now returns **false** when the store cannot be read, and `src/observations/streamHub.ts` closes the stream when the hook rejects. An unconfirmable stream now closes within one 15 s heartbeat. The two causes are still distinguished where it matters — on the **reconnect**: the session middleware answers **503 + `Retry-After`** while the store is unreadable and **401** only for a session that is genuinely gone, so a database outage closes streams but signs nobody out; the D-24 client already treats 503 as recoverable (`observationController.ts:241`) and 401 as permanent. Confidentiality over availability, which is what AD-10 chose. |
| 2 | **The X-1 secret scan never searched for `database_url_app`** — the credential the backend now actually connects with — and degraded to **zero needles while still reporting success** when the secrets directory was absent or a file was missing. | **Fixed.** `e2e/stack-security.py` adds `database_url_app` (password extracted from the URL, as for `database_url`), raises `ValueError` naming any missing file instead of skipping it silently, refuses to run with an empty needle list, and prints the needle count as its own check row so a run that searched for too few values is visible. Verified directly: no directory → `[]` (the legitimate Phase 2 case), full directory → **7** needles, one file removed → `ValueError: secret files missing or unreadable: db_seed_password`. |
| 3 | **A login flood evicted other users' in-flight logins.** At `MAX_FLOWS = 500` the cap dropped the **oldest** attempt — a live one, belonging to someone still at the provider's form, whose callback was then refused as `login_refused_state`. ~600 attempts fit inside `FLOW_TTL_MS` at the approved 60 r/m, and the NAT-shared bucket let one client do it to everyone. | **Fixed, fail closed.** Nothing is evicted: at the cap the **new** attempt is refused, so a flood denies only itself. The cap is also raised to 5000, which the approved edge throttle cannot reach within one TTL, so the refusal path is a backstop rather than a working limit. The refusal is **503 + `Retry-After: 5`** — the only non-302 the contract documents for `/auth/login` — and is recorded as a `rate_limited` security event, an action the existing CHECK constraint already allows, so there is no migration and no new error code. The reused `IDP_UNAVAILABLE` code is imprecise about the cause; the true cause is in the security event and the server log, and a dedicated code would need the §4.5 contract revision. |
| 4 | **Sign-out does not end the provider's session**, so the next sign-in is silent. | **Documented as an accepted limitation**, AD-10 §4.3 item 13 — no redesign. The code matches contract v0.5 §3, which defines logout as local-only; the gap was that nothing said so. What sign-out does guarantee is unchanged: the row is gone, so every request and every open stream of that session stops at once. Closing it needs a stored `id_token`, a redirect through `end_session_endpoint` and a contract revision, so it stays out of 3.2 and is named for Gate 4's external review. |

**Tests, focused on the changed code** (Node 20.20.2 in Docker; no suite was rerun in full):
`npx tsc -p tsconfig.json --noEmit` clean, and `node --import tsx --test` over
`session.test.ts`, `streamRevocation.test.ts`, `oidc.test.ts`, `appOidc.test.ts` and
`requestGuards.test.ts` → **101 tests, 101 pass, 0 fail**. Two existing assertions were inverted to
match AD-10 §4.3 item 9 (they previously asserted the stream stayed open) and one test was added for
the in-flight cap, which also asserts that the **first** attempt still completes — the one the old
eviction would have dropped.

**Not changed:** the `e2e/stack-security.py` secret scan is still not exercised in CI, because
`phase2-stack.yml` passes no `--secrets-dir`; the equivalent X-1 assertion runs in
`phase3-oidc-smoke.yml` over every file in the directory. Wiring the Phase 3.2 overlay into
`phase2-stack` is a separate change and is not made here.


## 8. Sign-off

- [x] Project owner (Ayush), 2 December 2026, under D-26: no independent human review.
- [x] Project owner (Ayush), **3 December 2026**: the two bounded exceptions **E-1** (AD-11 column-scoped
      `engineResponse` UPDATE) and **E-2** (AD-10 60 r/m burst 20 authentication throttle), under D-26:
      no independent human review. See §7.5. **All four capability gates stay CLOSED.**
- [ ] External security review — **required for Gate 4, not obtained, not substituted.**
- [x] Live Keycloak login and the web suite — obtained 3 December 2026; see §7.1.
- [x] CI coverage of `AUTH_MODE=oidc`, and the `cbdc_app` connection — obtained 3 December 2026; see §7.3 and §7.4.
- [ ] A load or soak test of the limits — see §7.4. A focused functional check exists; load does not.
- [ ] TLS before any non-loopback use (AD10-D8) — see §7.4, last row. Not a hardening step.
