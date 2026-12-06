# Phase 3.7-L exit — GRANTED. 3.7-L is REACHED

**Status: `[GRANTED. 3.7-L is REACHED]`. v1.1, 6 December 2026.** Branch
`feature/phase3-target-b`. Granted under **D-26**: **no independent human
review of this record exists, and D-20 is NOT satisfied.**

**On 6 December 2026 the owner granted X-1** (§8), **accepting the documented
limitations**: 3.7-L is **REACHED**, **strictly within §1's scope, §4's
non-claims and §5's limitations L-1 to L-15**. The grant was conditioned on CI
being green at `ee0df0b`, which it is (§3).

**What the grant does not do.** It is a **milestone exit, not a gate**:
**Gates 1, 2 and 4 stay CLOSED**, Gate 3 stays approved for one source and one
event type, **official exit criterion 5 is NOT completed** (§4 **N-1**), and the
work stays on this branch with **no PR, no `main` merge and no deployment**. It
authorizes no further milestone: **3.6-L, 3.7-L's successors and every `-L`
variant not already reached each need an authorization of their own.**

Authorization: `docs/PHASE3_37L_AUTHORIZATION.md` **v1.1 GRANTED** (owner
decisions **Q-1 to Q-8**, 6 December 2026). Implementation and every measured
figure: `docs/PHASE3_37L_PROGRESS.md` **v1.1**.

## 1. What the exit covers

**The claim that matters, and the first thing any later milestone should know: a
real network fault has now been exercised.** 3.3-L's **N-1**, 3.4-L and 3.5-L
each had to record that every fault this project had ever produced was raised in
process, and that no real connection had been made to fail. That is no longer
true.

| Slice | Delivered | Evidence |
|---|---|---|
| **S1** | TLS and HSTS on the private endpoint (**E-7**, **M-7**) | `e2e/p3_tls.py --up` **24/24, `RESULT: OK`** |
| **S2** | The live-transport fault set against local endpoints (**3.3-L N-1**) | `infra/ecb_fetch/live_fault_check.py` **32/32, `RESULT: OK`** |
| **S3** | A-9 T-5 egress confinement, asserted from the **service** container | `egress-check-service` **23/23**, `egress-check` **22/22**, both `RESULT: OK` |
| **S4** | The five **L-A2** alerts fired for real | `metricsAlertsLive.test.ts`, 5 of 5 suites |
| **S5** | R-1 to R-7 and the backup/restore re-run on the TLS configuration | `e2e/p3_drills.py --tls` **57 passed, 0 failed** |
| **S6** | Authentication on the metrics surface (**P-4**) | the S6 suite in `metricsSurface.test.ts` |

Every acceptance criterion of §2.1 of the authorization is met. **Criterion 5 is
now met in full**, which it was not when `PHASE3_37L_PROGRESS.md` v1.1 was
written — see §2.

## 2. The two evidence gaps the owner asked to close, and what closing them found

Both were closed on 6 December 2026, each with a focused check rather than a
suite re-run. **Each produced a finding**, which is why they were worth closing.

### 2.1 Privileges after R-5's restore — L-3 CLOSED, and R-5's procedure is incomplete

`infra/scripts/restore_privileges_check.py` — **8/8, `RESULT: OK`**. It starts
**postgres, migrate and db-roles only**: a question about table privileges needs
no engine, backend or web container. It applies the **existing, unchanged**
`infra/scripts/db-roles.sql` through the shipped `apply-db-roles.mjs` (the owner
authorized this for the disposable test stack only), and it runs the shipped
`verify-db-roles.mjs` as its assertion. The dump, the drop and the restore are
**R-5's own commands**, imported from `infra/scripts/db_backup.py` rather than
restated, so the measurement is of the real recovery procedure.

**The finding: R-5's restore does not restore the privilege split, and that was
measured, not assumed.**

| Step | Measured |
|---|---|
| roles applied | `cbdc_app` holds **32** table-level grants; `verify-db-roles.mjs` **`RESULT: OK`** |
| `pg_dump` | **42 081 bytes**, sha256 `ce4acf4221a8…`, the drill's own arguments |
| `drop schema public cascade` | **0** grants — the loss is real |
| `pg_restore` | the tables are back (`User` 1 row, `ObservationEvent` 1 row, the rest 0) |
| **after the restore** | **0** grants. `verify-db-roles.mjs`: **`RESULT: FAIL (28 mismatched or not run)`**, first problem `FAIL SELECT User expected allowed got denied (42P01)` |
| re-apply the unchanged `db-roles.sql` | **32** grants — identical to the baseline, not merely non-zero — and `verify-db-roles.mjs` **`RESULT: OK`** |

The cause is in the open: `db_backup.py`'s `DUMP_ARGS` and `RESTORE_ARGS` both
carry **`--no-privileges`**, so `pg_restore` recreates every table with no
access control list. The tables come back; the GRANTs do not. **The application
could not read its own database after a restore** until `db-roles.sql` is
re-applied.

**So recovery is completable with nothing new authorized** — the file is
unchanged and idempotent, and re-applying it reproduced the baseline exactly —
**but R-5 as documented was incomplete.** The owner narrowly authorized the
correction on the same day, so **AD-8 §8.3.1** now records R-5's three steps —
restore, re-apply the unchanged `db-roles.sql`, then verify **before** restarting
the services, with R-5 passing only when that verification is green. **L-14 is
CLOSED**; what deliberately stays open is only `db_backup.py`'s
`--no-privileges`, a code change to the recovery path that is not authorized.

### 2.2 A real session cookie over private TLS — L-10 CLOSED

`infra/scripts/oidc_tls_stack.sh` → `run_tls_cookie_checks.py` — **10/10,
`RESULT: OK`**, on one disposable stack of `compose.yaml` +
`compose.oidc.yaml` + `compose.tls.yaml`, with a real Keycloak login driven end
to end through the **TLS** listener.

**Measured: the session cookie is `path=/; Secure; HttpOnly; SameSite=Lax`**,
`/api/v1/auth/me` returns the mapped user on the `oidc` path (HTTP 200,
`u-analyst-1`, `authMode: oidc`), and Keycloak published no port at all.

**The paired control is what makes it evidence.** `Secure` over TLS proves
little alone — a constant would satisfy it. So the same step runs twice against
the **same running stack**: the flow cookie from `GET /api/v1/auth/login` is
`path=/api/v1/auth; HttpOnly; SameSite=Lax` over the plaintext listener and
`path=/api/v1/auth; Secure; HttpOnly; SameSite=Lax` over the TLS one. One
stack, one code path (`isSecureRequest` at `src/auth/oidc.ts` lines 200, 222 and
341), two answers. A constant fails this, and so does a regression of the
`nginx.conf.template` map that S1 added.

**The one change outside the test harness** is in `infra/compose.oidc.yaml`:
the five places that must agree on the browser's origin — Keycloak's
front-channel URLs, its `KC_HOSTNAME`, the realm's single exact redirect URI,
`OIDC_ISSUER_URL` and `APP_ORIGIN` — now derive from
`${CBDC_PUBLIC_ORIGIN:-http://localhost:${WEB_HOST_PORT:-8080}}`. They cannot be
moved one at a time, so a login over another origin needs them parameterised.
**Unset, the render is byte-for-byte what `HEAD` produced**, verified by
`diff` of `docker compose config` against `git show HEAD:infra/compose.oidc.yaml`
both with no port set and with `WEB_HOST_PORT=12345`. **No default changed.**

## 3. CI

**Commit `259b2c1`: 21 check runs, 20 success, 1 skipped (`inference image`), 0
failures — green on attempt 1, no rerun**, including `tests`, `phase2-docker`,
`phase3-observations` (all twelve jobs) and `phase3-oidc-smoke`.

**Commit `ee0df0b`, the gap-closing work: 21 check runs, 18 success, 3 skipped
(the three image jobs), 0 failures — green on attempt 1, no rerun.** All four
workflows report `attempt=1 success`: `tests`, `phase2-docker`,
`phase3-observations` and `phase3-oidc-smoke`. That last one is the job that
matters here, because it runs on `infra/compose.oidc.yaml` and so exercised the
parameterised browser origin **at its default** — the one change this work made
outside a test harness. **This is the CI state X-1 was granted on.**

## 4. What this milestone does NOT claim

* **N-1 — official exit criterion 5 is NOT completed.** Its exposed-pilot half
  is **Gate 4** and needs **E-8**, an external security review that **D-26
  §1.1** says solo approval cannot substitute for (**BL-6**). Nothing here
  changes that, and 3.7-L must not be written up as completing criterion 5.
* **N-2 — nothing is exposed.** Host loopback and the private Compose network
  only; the metrics surface is **not published**; Keycloak publishes no port
  (D-16, Gate 4).
* **N-3 — no provider request was made**, and none is possible on S2's or S3's
  paths: every endpoint is a loopback listener the check starts, and the real
  host is never named (Q-4). The 3.3-L capture remains the project's **one**
  provider contact.
* **N-4 — the certificates are locally generated**, valid one day, and **no
  certificate or key is in source control**.
* **N-5 — no privilege, role, trigger, schema or migration change**, and no new
  database grant. §2.1 applies the **existing, unchanged** `db-roles.sql` in a
  disposable stack, under the owner's authorization of 6 December 2026, and
  nothing else.
* **N-6 — the D-24 defaults are unchanged.** `OBSERVABILITY`,
  `OBSERVABILITY_TOKEN`, `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`,
  `OBSERVATIONS_ROUTE_STATUS`, `REVIEW_QUEUE`, `OBSERVED_INGEST`,
  `ECB_FX_ADAPTER`, `OBSERVED_DASHBOARD`, `CBDC_INGESTION_LOAD_MODE` and
  `CBDC_PUBLIC_ORIGIN` are all off or at their prior defaults;
  `VITE_T6_PROBE` is harness-only; `ppoProjected` stays **disabled**; the
  OpenAPI files stay **DRAFT**.
* **N-7 — no knowledge write. Gate 2 stays CLOSED. No PPO activation. Gate 1
  stays CLOSED** with **D-19** and **D-20** outstanding.
* **N-8 — 3.6-L stays deferred**, pending **Gate 2** and a **second Gate 3
  source approval**.
* **N-9 — no capacity or latency evidence** for anything added here. TLS
  termination was never load-tested, and official exit criterion 9's figures
  remain 3.7-S's, measured **without** TLS.
* **N-10 — the OIDC stack was not load-tested or soaked over TLS.** §2.2 is one
  login and one control, not a performance statement.

## 5. Limitations — part of any grant of X-1

Carried from `PHASE3_37L_PROGRESS.md` §4, with **L-3 and L-10 now CLOSED** and
two added. **The owner accepted all of them in granting X-1**, so each is part of
the grant and none is resolved by it.

* **L-1 — BL-5 stands: three alert windows cannot be covered by any test**
  (Q-1's 15 minutes, F-1's 24 hours, L-1/L-2's 5 minutes). S4 fires the
  **conditions**; the **window semantics** still rest on `metricsAlerts.test.ts`.
  This does not go away.
* **L-2 — the drills drive the plaintext loopback port** of the TLS
  configuration, which criterion 1 requires to keep working. S5 is recovery
  evidenced **on** the deployable configuration, not every drill step re-driven
  over TLS; `e2e/p3_tls.py` is the TLS endpoint's own evidence.
* **~~L-3~~ — CLOSED** by §2.1, and replaced by **L-14**.
* **L-4 — the TLS hop collapses the per-IP rate-limit zones.** Every request
  reaches the inner server as `127.0.0.1`, so AD10-D7's `limit_req` zones become
  one bucket on the TLS path. They were already a shared bucket behind Docker's
  published ports and are documented as a **WEAK** control; the backend's
  per-user limit is the real one. Recorded as a `shortcut:` in the template.
* **L-5 — S4's `boundary` class is the backend's, not AD-5 §7.1's**, and
  `auth_failure` appears in no path. **AD-10's catalogue gap stays open.**
* **L-6 — `/ready` is unauthenticated** by deliberate choice, so the metrics
  surface is no longer wholly unauthenticated and not wholly authenticated
  either. It stays container-loopback only.
* **L-7 — `SSL_CERT_FILE` is how S2's positive control trusts its local CA.**
  Verification is never disabled and no flag can disable it (T-7), but the
  control depends on a process-level variable, set and restored around the cases
  that need it.
* **L-8 — 10 of the web suite's 1 842 tests failed in the full parallel run**
  and each passes when its file runs alone. They are 5 s timeouts on a machine
  that had just built and torn down several Docker stacks, and **no file under
  `services/web/src` or `services/web/test` was changed**. CI is green on the
  same tree.
* **L-9 — the HSTS `max-age` is 60 s because this is a developer's machine.** A
  deployed value is a different decision and this is not evidence for one.
* **~~L-10~~ — CLOSED** by §2.2.
* **L-11 — the TLS 1.1 refusal needed the local security level lowered** for a
  pre-1.2 ClientHello to leave the process. The alert is the server's
  (`TLSV1_ALERT_PROTOCOL_VERSION`), but the check depends on a client-side
  setting.
* **L-12 — `gen_tls_cert.sh` needs OpenSSL ≥ 3.5** for the `expired` kind. This
  machine has 3.5.5; on 3.0–3.4 the generator fails and the stack does not
  start — loud, but not handled.
* **L-13 — none of the new checks runs in CI.** No workflow dispatches `--tls`,
  `live_fault_check.py`, `egress-check-service`, `restore_privileges_check.py`
  or `oidc_tls_stack.sh`, so every figure here is **developer-machine
  evidence**. Adding a job is not in this milestone's authorized scope and
  should be its own slice.
* **L-14 — CLOSED on 6 December 2026.** The owner narrowly authorized the
  correction, and **AD-8 §8.3.1** now states R-5's three steps: restore,
  **re-apply the existing unchanged `db-roles.sql`**, then **verify with
  `verify-db-roles.mjs` before restarting the services**. R-5 passes only when
  that verification reports `RESULT: OK`. **What remains open is narrower and
  deliberate:** `db_backup.py` still carries `--no-privileges` on both the dump
  and the restore. Removing it would make the dump carry grants and the restore
  replay them — a **code** change to the recovery path, a different decision,
  neither proposed nor authorized. The documented procedure is the fix that is
  proven to work with nothing new granted.
* **L-15 (new) — §2.2 observes the cookie, not the whole cookie surface.** One
  login, one session cookie and one flow cookie were read. The cleared cookies
  on logout, the `__Host-` prefix question, and cookie behaviour under a real
  browser were not examined, and no browser was involved.

## 6. What is still outstanding after 3.7-L

* **Official exit criterion 5** — Gate 4 and **E-8**.
* **Gate 4's own closure**, and everything behind it: shared staging, LAN,
  tunnels, public URLs, publishing the metrics surface.
* **Gate 1** — `ppoProjected` disabled, **D-19** and **D-20** outstanding.
* **Gate 2** — three of four evidence items unmet, so **3.6-L** stays last.
* **A second Gate 3 source approval**, which 3.6-L needs structurally.
* **L-13's CI job.** (**L-14's document change was made** — AD-8 §8.3.1 — so
  what remains there is only the optional `db_backup.py` argument change, which
  is not authorized.)
* **3.6-L itself.** **It is NOT reached, NOT authorized and NOT started** — v1.0
  of this record said it was reached, which was false and contradicted this
  record's own **N-8** four lines above. The milestones reached on the live
  path are **3.3-L, 3.4-L and 3.5-L**; `docs/PHASE3_36L_PREPARATION.md` records
  3.6-L's three structural blockers, the first of which cannot be worked around
  at all: **Gate 3 approves `fx_rate` only** while the review intake accepts
  **`announcement` and `bank_holiday` only**, so **no approved provider can
  supply an item that queue would admit**. **No further milestone is
  authorized.**

## 7. Verification commands, as run on 6 December 2026

```powershell
python e2e\p3_tls.py --up                                  # 24/24 RESULT: OK
python infra\ecb_fetch\live_fault_check.py                 # 32/32 RESULT: OK
python e2e\p3_drills.py --tls                              # 57 passed, 0 failed
python infra\scripts\restore_privileges_check.py           # 8/8  RESULT: OK
bash infra/scripts/oidc_tls_stack.sh                       # 10/10 RESULT: OK
docker compose -f infra\compose.ecb-egress.yaml run --rm egress-check-service   # 23/23
cd services\backend ; node scripts\run-tests.mjs           # 2 405 pass, 0 fail
cd services\ingestion ; python -m pytest -q                # 1 695 passed
python -m pytest tests\                                    # 193 passed, 9 warnings
python -m pytest infra\scripts\tests -q                    # 683 passed
python infra\scripts\check_import_boundaries.py            # rules hold
```

## 8. The owner's decision

| Ref | Decision | Status |
|---|---|---|
| **X-1** | Is the bounded **Phase 3.7-L synthetic-and-private exit** granted, strictly within §1's scope, §4's non-claims and §5's limitations **L-1 to L-15**, with **official exit criterion 5 NOT completed** and **all four gates unchanged**? | **GRANTED, 6 December 2026**, on green CI at `ee0df0b`, **accepting the documented limitations** |

**3.7-L is REACHED.** A later milestone may rely on it only for what §1 claims,
and must carry §4's non-claims and §5's limitations with it — in particular that
**official exit criterion 5 is not completed**, that there is **no capacity or
latency evidence over TLS**, and that **L-13 makes every figure here
developer-machine evidence**, since no CI job runs these checks.
