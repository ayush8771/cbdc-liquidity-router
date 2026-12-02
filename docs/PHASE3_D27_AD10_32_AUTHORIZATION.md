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

### 7.1 Required verification NOT obtained

| Test | State |
|---|---|
| O-1 to O-6 **against a live Keycloak** | **Not run.** The flow is covered at the unit level, with `openid-client`'s own grant replaced by an injectable double, so what is proven is that PKCE, `state` and `nonce` are all generated, held server-side, required at the callback, and handed to the library, and that each refusal is classified and recorded. The library's cryptographic verification — signature, issuer, audience, expiry — is **not** exercised here, and no end-to-end login has been performed. |
| The web suite, including the 18 new cookie-session tests | **Not run to a result.** Node on the development machine is 24.11.1 while `.nvmrc` pins 20.20.2, and vitest aborts whole runs with "failed to find the current suite". The committed baseline fails the same way, so this is the environment, not the change. `tsc --noEmit` and `eslint` are clean. |
| G-4 under real load | **Not run.** The limiter is covered by unit tests over its window, its per-user keying and its in-flight cap; no load test was performed, and the ENGINE_BUSY claim in AD-10 §5.3 is unmeasured. |
| The per-IP edge limit behind Docker NAT | **Not verified.** AD-10 §5.3 predicts Nginx sees the gateway for every client; nothing here measured it. The limits are shipped as the weak control AD10-D7 accepts. |

These four gaps are **the** reason this milestone is not a gate pass. Gate 4 still needs an external
security review, which no part of this work substitutes for.

## 8. Sign-off

- [x] Project owner (Ayush), 2 December 2026, under D-26: no independent human review.
- [ ] External security review — **required for Gate 4, not obtained, not substituted.**
- [ ] Live Keycloak login, the web suite, and a load test of the limits — see §7.1.
