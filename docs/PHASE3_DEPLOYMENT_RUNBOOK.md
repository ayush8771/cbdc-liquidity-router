# Deployment Runbook and Flag Activation Register — private environment only

**Status: `[PREPARATION. This runbook describes bringing the stack up in the
PRIVATE development environment, which needs no gate. It does NOT authorize a
deployment, any exposure beyond host loopback, or the activation of any gated or
default-off feature. Every "how to enable" entry below records the authorization
that would be required and states that it has not been granted.]` v1.0,
8 December 2026.**
Prepared under **D-F8**, against **`origin/main` = `5e243ac`**; §5 updated
8 December 2026 against **`cfc699e`** for the round-2 work recorded in
`PHASE3_OPTION_B_FINALIZATION_ROUND2.md`. **Nothing in that round authorizes a
deployment or any exposure.**
**Prepared under D-26: no independent human review exists, and D-20 is NOT
satisfied.**

> **The one rule this document exists to protect.** Decisions **D-6** and
> **D-16** place **any** exposure beyond the private development environment —
> shared staging, LAN, tunnels, public URLs, a published metrics surface —
> behind **Gate 4**, which is **CLOSED** and requires **E-8**, an external
> security review that **D-26 §1.1** says solo approval cannot substitute for.
> **Nothing in this runbook may be bound to a non-loopback interface.**

---

## 1. Environment and prerequisites

| Requirement | Value | Verified how |
|---|---|---|
| Host | Windows 11 + Docker Desktop, or Linux + Docker Engine | the recorded evidence runs used both |
| Node | from `.nvmrc` | `actions/setup-node@v4 node-version-file: .nvmrc` in CI |
| Python | **3.10.11** | Phase 1 suite and `requirements-lock.txt` (Windows-only `pywin32` pin) |
| OpenSSL | **≥ 3.5**, and **only** for `infra/scripts/gen_tls_cert.sh` | 3.7-L **L-12** |
| Database | PostgreSQL 18 | 3.4-L verification |
| Secrets | none in source control. `dev-tokens.json` is git-ignored; `OBSERVABILITY_TOKEN` is read with `readSecret` | project rule |

---

## 2. Bringing up the private stack

Three configurations, each additive. **All publish on host loopback only.**

### 2.1 Default stack — what a plain build is

```
docker compose -f infra/compose.yaml up -d
```

This is the **D-24 default** and the baseline every exit record preserves: the
synthetic generator and `GET /v1/latest` are the service default, every Phase 3
capability flag is **off**, `ppoProjected` is **disabled**, the OpenAPI files are
**DRAFT**, and there is **no TLS listener** — `services/web/tls.conf.template`
is **not in the image**.

### 2.2 With OIDC

```
docker compose -f infra/compose.yaml -f infra/compose.oidc.yaml up -d
```

The browser origin is derived from `${CBDC_PUBLIC_ORIGIN:-http://localhost:${WEB_HOST_PORT:-8080}}`
by the five places that must agree (Keycloak's front-channel URLs and
`KC_HOSTNAME`, the realm's one exact redirect URI, `OIDC_ISSUER_URL`,
`APP_ORIGIN`). **Unset, the render is byte-for-byte what `HEAD` produced** —
verified by `diff` of `docker compose config` against `git show HEAD:` both with
no port set and with `WEB_HOST_PORT=12345`. Keycloak **publishes no port**.

> **`CBDC_PUBLIC_ORIGIN` is the single most dangerous variable in this
> repository.** Setting it to anything but a loopback origin is **exposure**, and
> therefore **Gate 4**. It must stay unset or loopback until **G4-A** is
> recorded.

### 2.3 With TLS, privately

```
bash infra/scripts/gen_tls_cert.sh          # run time, outside the checkout, 1-day validity, never committed
docker compose -f infra/compose.yaml -f infra/compose.oidc.yaml -f infra/compose.tls.yaml up -d
```

HSTS is `max-age=60`, **no `includeSubDomains`, no `preload`** — deliberately
short because `127.0.0.1` is shared with every other local project (**BL-7**).
**This is wrong for an exposed origin** and is Gate 4 prerequisite **N-3**; see
`PHASE3_GATE4_DECISION_PACK.md` §4. The **plaintext listener still answers and
carries no HSTS**, by design (criterion 1 of `e2e/p3_tls.py`).

### 2.4 Verification after bring-up

| Check | Command | Expected |
|---|---|---|
| Privileges | `node services/backend/scripts/verify-db-roles.mjs` | green — **run this before trusting anything else** |
| API smoke | `python e2e/api-smoke.py` | **21 passed, 0 failed** |
| TLS and headers | `python e2e/p3_tls.py --up` | **24/24, `RESULT: OK`** |
| OIDC cookie over TLS | `bash infra/scripts/oidc_tls_stack.sh` | **10/10, `RESULT: OK`** |

---

## 3. Recovery — R-5, and the step an operator must not skip

**`pg_restore` does NOT restore the privilege split.** Measured, not assumed:
`infra/scripts/restore_privileges_check.py` (**8/8, `RESULT: OK`**) found **32**
`cbdc_app` table grants before a restore and **0** after, with
`verify-db-roles.mjs` reporting `RESULT: FAIL (28 mismatched or not run)`. The
cause is in the open: `infra/scripts/db_backup.py:47-48` carries
`--no-privileges` in **both** `DUMP_ARGS` and `RESTORE_ARGS`, so `pg_restore`
recreates every table with no ACL. Removing it is a change to the recovery path
and is **not authorized** (`PHASE3_AD8_BUDGETS.md:690`).

**R-5 is therefore three steps** (`PHASE3_AD8_BUDGETS.md` §8.3.1, v0.9):

```
# 1. restore
python infra/scripts/db_backup.py restore --file <dump>

# 2. re-apply the EXISTING, UNCHANGED db-roles.sql, as the owner role
node services/backend/scripts/apply-db-roles.mjs

# 3. VERIFY BEFORE RESTARTING THE SERVICES
node services/backend/scripts/verify-db-roles.mjs
```

**Step 3 comes before restarting the services on purpose.** A backend started
against a grant-less database fails with `permission denied` at its first query,
which reads as an application fault rather than an incomplete recovery.
**R-5 passes only when step 3 is green.**

Re-applying the unchanged `db-roles.sql` restores **exactly 32** grants and the
verifier passes again, so recovery is completable with **no new grant, no new
role and no schema change**.

### 3.1 The other drills

`python e2e/p3_drills.py --tls` runs **R-1 to R-7** plus a PostgreSQL-consistent
backup and restore on the TLS configuration: **57 passed, 0 failed**. Recorded
limitation, unchanged: the drills drive the **plaintext loopback port** of that
TLS configuration, so this is recovery evidenced *on* the deployable
configuration, not every step re-driven over TLS.

---

## 4. Flag Activation Register

**Every row is OFF in a default build.** The "Authorization required" column is
the point of this table: it records what would have to exist before the flag may
be turned on, and **none of it has been granted**.

### 4.1 Gated capabilities — a gate decision is required

| Flag / artefact | What it would enable | Gate | Authorization required | State |
|---|---|---|---|---|
| `ppoProjected` + `approved_checkpoints.json` + a mounted checkpoint | The experimental PPO-with-projection policy | **Gate 1** | **G1-A** (gate), **G1-B** (wording) **and G1-C** (a separate activation authorization — passing the gate does not activate). **D-19 and D-20 unsatisfied** | **CLOSED.** `{"approved": []}`; analyst gets **409 `POLICY_DISABLED`** |
| Any non-loopback binding, `CBDC_PUBLIC_ORIGIN`, a tunnel, a LAN address, a published `/metrics` | Exposure | **Gate 4** | **G4-A**, which needs **E-8**. D-26 §1.1: solo approval cannot substitute | **CLOSED** |
| A third provider source | Ingesting another provider's data, recorded samples included (**D-17**) | **Gate 3**, per provider | Its own Gate 3 decision: provider evaluation, licence, egress review, allowlist change | **Two** approved: `ecb.fx.reference` / `fx_rate`, `govuk.bank_holidays` / `bank_holiday` |
| An **automatic** knowledge write | Writing to the knowledge layer without a human review decision | **Gate 2** | **None exists, and none may be built.** Gate 2 is approved for the capability class; **O-2** confirms it authorizes no implementation | **Forbidden** |

### 4.2 Default-off features — each needs a milestone authorization, not a gate

| Flag | Default | What it turns on | Evidence it works |
|---|---|---|---|
| `ECB_FX_ADAPTER` | **off** | The scheduled ECB adapter, with `CBDC_INGESTION_SOURCES`; `selected_records(allow_real=False)` fails closed | 3.3-L |
| `OBSERVED_INGEST` | **off** | Storing a real observed envelope | 3.4-L |
| `OBSERVED_DASHBOARD` | **off** | Displaying a real value, labelled from its own envelope | 3.5-L, **31 passed, 0 failed** |
| `OBSERVATIONS_HANDOFF` | **off** | The durable spool handoff; the spool exists only with `CBDC_INGESTION_SPOOL_DIR` | 3.4-S, 3.7-S |
| `CONTEXT_CLAIMS` | **off** | Displayed-context claim capture (a claim is a claim, never proof — AD-7 §8) | 3.5-S |
| `OBSERVATIONS_ROUTE_STATUS` | **off** | The route-status surface | 3.5-S |
| `REVIEW_QUEUE` | **off** | The three `/api/rt/v1/review/*` routes. A default build mounts **none** of them | 3.6-S, 49 live checks |
| `CBDC_REVIEW_OBSERVED` | **off** | Releasing a real observed payload to an **authenticated reviewer** with OGL attribution, fail-closed (**L-G1′**) | 3.6-L |
| `CBDC_KNOWLEDGE_WRITER` | **off** | The reviewer-triggered `KnowledgeUpdate` write — **never automatic, never a routing input** | 3.6-L |
| `OBSERVABILITY` | **off** | Metrics and the thirteen alert rules; `/metrics` behind `OBSERVABILITY_TOKEN` (32-char floor, constant-time compare), container-loopback only | 3.7-S, 3.7-L |
| `OBSERVABILITY_TOKEN` | **unset** | Required on `/metrics` when set. **`/ready` stays open deliberately**, so a token can never block a restart | 3.7-L S6 |
| `CBDC_INGESTION_LOAD_MODE` | **off** | The synthetic 20/s and 100/s load modes (`peak_b` is **not** authorized) | 3.7-S, criterion 9 |
| `VITE_T6_PROBE` | **harness-only** | T6 render timing. **No timing path exists in a default build** | 3.5-S |
| `AUTH_MODE=dev` | — | Bearer tokens from a git-ignored `dev-tokens.json`. **Retained only for isolated Phase 2 and D-24 regression tests** (**P-3**); it is **not** on the OIDC pilot deployment path | Phase 2 |

### 4.3 The rule to apply when in doubt

**Turning a flag on inside the private environment, for a test, is what the
flag is for.** Turning one on in anything an exposed deployment would serve is
an **activation decision**, and each needs the authorization named above. The
two are different acts and must be recorded differently.

---

## 5. Pre-deployment checklist — none of it is a deployment

| # | Item | State |
|---|---|---|
| 1 | A release commit on `main` with **its own green CI** | **`tests` and `phase2-integration` are now dispatchable (D-F1)**; dispatch both on the release commit and record the run ids |
| 2 | `verify-db-roles.mjs` green on the target database | procedure in §2.4 |
| 3 | R-5 rehearsed as **three** steps, step 3 green | §3. **Since 8 December 2026 (D-F2) the restore itself FAILS CLOSED**: `infra/scripts/db_backup.py restore` refuses completion for restricted, malformed, or partial role/grant states and directs the operator to steps 2 and 3. Only the explicitly role-free disposable restore path can complete without full grant verification. It still does not *perform* step 2 — re-applying `db-roles.sql` is the operator's act |
| 4 | Flag register reviewed; every gated flag **off** | §4 |
| 5 | **N-3** — a real HSTS max-age for the exposed origin | **ENFORCED, 8 December 2026.** Set `WEB_HSTS_ORIGIN` to the exposed origin, `WEB_HSTS_MAX_AGE=31536000` and `WEB_HSTS_EXTRA="; includeSubDomains"`. The shipped guard `services/web/15-cbdc-hsts-policy.sh` **refuses to start the web container** on any weaker combination, so this item cannot be skipped silently. The *value* is still the deployer's and the external reviewer's to confirm; `preload` is deliberately not required |
| 6 | **N-4** — B-4 / **T-13** positively tested, AD-10 §3.6 stages 1 to 4 | **Design and private overlay evidence recorded.** The 23/23 private T-13 run predates the stronger probe. Stage 3 still requires the full overlay-scoped evidence on the merged commit. **Stage 4 — the owner recording B-4 closed and retiring D-25 — is OPEN, so `E-2` stays OPEN.** For a deployment the overlay must be named explicitly as a further `-f`: it is **off by default** |
| 6a | **Retention** — Gate 4 prerequisite **N-8** | **R-1 DECIDED 8 December 2026**: every family carries a period (`PHASE3_RETENTION_POLICY.md` v2.0 §3), and the maintenance path is implemented and evidenced **29/29 in the prior disposable run**. **N-8 is still MANDATORY and UNMET**: **R-3**'s privilege is prepared and **UNAPPLIED**, **R-5** (the pre-existing `cbdc_retention` grants on `Session` and `SecurityEvent`) is **DECIDED**, option A keeps the existing private grants. **C-1** needs a `User` deactivation timestamp (a schema change), and nothing is enforced outside a disposable stack. `cbdc_app` receives no additional deletion privilege |
| 6b | `/metrics` and `/ready` **not served on the exposed origin** | **ENFORCED, 8 December 2026** (**D-F5**): both exact paths answer 404 at the origin, verified live and mutation-checked. The surface stays a backend-container-loopback listener behind `OBSERVABILITY_TOKEN`. **G4-D**'s restrictive answer is implemented |
| 7 | Release notes carrying the accepted limitations, the OpenAPI normative-candidate status and the **D-20 unsatisfied** disclosure | **OPEN** — drafting only |
| 8 | **E-8** external security review | **BLOCKED** — needs a person who is not the owner |
| 9 | **G4-A** recorded | **BLOCKED** on 8 |
| 10 | Deployment | **NOT AUTHORIZED.** Items 5 to 9 first |

---

## 6. What this runbook does not do

- It **deploys nothing** and exposes nothing. Every command in §2 publishes on host loopback.
- It **activates no flag**. §4 is a register, not an instruction.
- It **passes no gate**, reaches no milestone and changes no exit criterion.
- It **grants no privilege**. §3 re-applies the **existing, unchanged** `db-roles.sql` and nothing else.
- It is **not an independent review**: prepared under **D-26**, **D-20 unsatisfied**.
