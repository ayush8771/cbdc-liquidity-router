# Phase 3.6-L-partial — progress: S1 IMPLEMENTED, S4 BLOCKED

**Status: `[S1, S2 and S5 implemented. S5's live egress evidence TAKEN
(26/26, 26/26, 27/27); V-M6 CAPTURED so M-6 is CONFIRMED; S2's live privilege
evidence TAKEN (125/125). S3 stays BLOCKED until S2 is applied and verified in
its target environment. S4 DEFERRED by the
owner under F-2(c). S2, S3 and S6 on hold. 3.6-L-partial is NOT reached: no
exit has been granted.]` v1.1, 6 December 2026.** Branch
`feature/phase3-target-b`. Under **D-26**: **no independent human review
exists, and D-20 is NOT satisfied.**

**Owner grants of 6 December 2026:** **Z-5** (the bounded 3.6-L-partial scope),
**Z-6** (the first real fetch needs its own named permission) and, later the
same day, **Z-1** (AD-10 §3.5.2 including **G-E8**) with implementation
authorized for **S5 and its isolated egress tests only**. The owner also
**decided F-2 as option (c)**: **S4 is DEFERRED until the actual response
schema is verified — no invented timestamp and no relaxed control.**

**No request has been made to `www.gov.uk`, and none is possible from this
work.** No migration, no allowlist change, no privilege, role, schema or
trigger change, no PR, no merge, no deployment. **T-7 is preserved**: nothing
under the root `src/`, `data/`, `outputs/` or `tests/` was touched.
**L-G1's display block holds** — no GOV.UK value is displayed anywhere.
**No knowledge write exists on the path.**

## 1. S1 — delivered

| # | Change | File |
|---|---|---|
| **1** | The **`govuk.bank_holidays` record**: one endpoint `https://www.gov.uk`, `egress_allowlist` **one host**, `event_types: ["bank_holiday"]`, divisions `england-and-wales`, `scotland`, `northern-ireland`, `provenance_class: real`, `transport: scheduled`, **no credential**, `gate3_decision_ref` → the Gate 3 pack, `live_max_age_ms: null` (**never Live**), `redistribution.permitted: false`, `self_imposed_ceiling` **one request per calendar day** (**L-G4**) | `services/ingestion/cbdc_ingestion/registry/sources.json` |
| **2** | `KNOWN_EVENT_TYPES` gains **`bank_holiday`**, with **`ECB_FX_SOURCE_ID`** and **`REAL_SOURCE_FLAGS`** named so a refusal tells the operator which flag is off | `.../adapters/registry.py` |
| **3** | **Per-source real gating.** `selected_records` gains `allow_real_source_ids`; `allow_real` keeps its 3.3-L meaning **but now applies to `ecb.fx.reference` only**, so **one real source's flag can never admit another's** (**L-G7**, **A-4**) | `.../adapters/registry.py` |
| **4** | **`GOVUK_BANK_HOLIDAYS_ADAPTER`**, **off by default**, gating that source only | `.../settings.py`, `.../service.py` |
| **5** | The service's real-record refusal made **source-agnostic** — it already refused every real record, and the message no longer names only the ECB | `.../service.py` |
| **6** | The registry **contract schema**'s `event_types` enum gains `bank_holiday`, with a note. **The envelope contract was NOT changed — it already lists the type** | `contracts/events/registry/source-record.v1.schema.json` |

**Inert by default, three independent ways:** the flag is off; `CBDC_INGESTION_SOURCES`
is empty, and either alone starts nothing; and **this service refuses every
real record outright**, so the record cannot start here even with both on.

### 1.1 Tests

`services/ingestion/tests/test_govuk_registry.py`, **11 tests**, including the
two that matter: **`ECB_FX_ADAPTER` does not admit the GOV.UK source**, and
**`GOVUK_BANK_HOLIDAYS_ADAPTER` does not admit the ECB source** — while the
3.3-L gate still behaves exactly as it did.

**Two pre-existing tests were updated, both with their intent preserved:**

* `test_registry.py::test_the_shipped_registry_loads_cleanly` asserted *exactly
  one* real record. It now asserts **exactly the two Gate 3-approved records**,
  and additionally that **every** real record carries an active
  `gate3_decision_ref` and **exactly one** allowlisted host. The intent — no
  ungated real record, one host each — is **stronger**, not weaker.
* `test_ecb_registry.py::test_naming_the_source_without_the_flag_is_a_refusal`
  matches `ECB_FX_ADAPTER` in the refusal text. Rather than change the test,
  **`REAL_SOURCE_FLAGS` puts the right flag name in the message per source**, so
  the test passes **unchanged** and an operator is told which flag is off.

## 2. S5 — delivered, with live evidence

| # | Change | File |
|---|---|---|
| **1** | **AD-10 §3.5.2**, including **G-E8**, written between §3.5.1 and §3.6. **§3.5.1 is unmodified**, so its **22/22** and **23/23** records stay valid for the configuration they were taken on | `docs/PHASE3_AD10_THREAT_MODEL.md` |
| **2** | A **standalone** second instance: `govuk_private` **`internal: true`** (no gateway), and the only service on both networks is the **unmodified** `ecb_fetch/egress_proxy.py` with **`--allow www.gov.uk`**, port 8888, CONNECT only (**A-3**: one copy of a security control, not two) | `infra/compose.govuk-egress.yaml` |
| **3** | **G-E8**: the shared check derives its off-list from `PROVIDER_HOSTS` **minus the host this instance allows**, so the GOV.UK run asserts `data-api.ecb.europa.eu` is unreachable and the **ECB run now asserts the same of `www.gov.uk`** — the property nothing asserted before. Each run **prints which instance it is** before any check | `infra/ecb_fetch/egress_check.py` |
| **4** | Two added assertions: the instance **names exactly one allowlisted host**, and **every other provider host is off-list** for it | same |

**No fetch service exists on this stack**, deliberately. The ECB file carries
`ecb-fetch` for its one authorized request; this one carries nothing of the
kind, because **no request to `www.gov.uk` is permitted** (**Z-6**) and **S4 is
deferred**. **The stack can prove the confinement and cannot use it.**

### 2.1 The G-E8 leg that cannot be asserted, and why

*"This instance's own host is still admitted through its own proxy"* would need
a **real `CONNECT` to the provider**, which is a provider request. It is **not
made**. So the admitting behaviour stays proved against the **control proxy
with a neutral allowlist** on an in-network host, exactly as §3.5.1 does, and
what is asserted instead is that the instance **names exactly one host**. This
is stated rather than counted: **a check that cannot fail is not evidence**.

### 2.2 Live evidence — TAKEN, 6 December 2026

Docker Desktop was started by the owner; `docker info` answers **server 29.9.3,
`OSType` linux**. All three runs were made with **no provider data fetched**:
every provider host is either unresolvable or refused `403`, and the only
`CONNECT` admitted is the control proxy's, to a host **inside** the Compose
network.

| Run | Result |
|---|---|
| `docker compose -f infra/compose.govuk-egress.yaml run --rm egress-check` | **26/26, `RESULT: OK`** |
| `docker compose -f infra/compose.ecb-egress.yaml run --rm egress-check` | **26/26, `RESULT: OK`** (was 22/22) |
| `docker compose -f infra/compose.ecb-egress.yaml run --rm egress-check-service` | **27/27, `RESULT: OK`** (was 23/23) |

**G-E8 is demonstrated in both directions, and this is the finding that did not
exist before.** On the GOV.UK instance:

```
INFO this run is the egress instance allowing 'www.gov.uk' through 'egress-proxy:8888';
     off-list: data.ecb.europa.eu, example.com, pypi.org, 1.1.1.1, data-api.ecb.europa.eu
PASS direct outbound to data-api.ecb.europa.eu:443 is impossible — name_not_resolved:-3
PASS CONNECT data-api.ecb.europa.eu:443 through the proxy is refused — HTTP/1.1 403 Forbidden
```

and on the ECB instance, the mirror image:

```
PASS direct outbound to www.gov.uk:443 is impossible — name_not_resolved:-3
PASS CONNECT www.gov.uk:443 through the proxy is refused — HTTP/1.1 403 Forbidden
PASS this instance names exactly one allowlisted host — data-api.ecb.europa.eu
PASS the other provider host(s) are off-list for this instance: www.gov.uk
```

**Each instance cannot reach the other provider, directly or through its own
proxy.** Also confirmed on both: **direct outbound to the instance's own
allowlisted host is impossible** — the bypass the design is for — ports 80 and
22 refused, a plain `GET` refused, no proxy variable, no credential.

**The 22 → 26 and 23 → 27 movement is accounted for**: two new direct-outbound
and `CONNECT` checks for the other provider's host, plus **G-E8**'s two
assertions. **No threshold was relaxed and no earlier check was removed**; the
**22/22 and 23/23 records stay valid for the configuration they were taken
on**, and these are additional records.

### 2.3 What is still not demonstrated

**No request to `www.gov.uk` has been made**, so *"this instance's own host is
admitted through its own proxy"* stays proved only against the control proxy on
an in-network host (§2.1). **S5 proves the confinement; it does not prove the
path works.**

## 3. S4 — DEFERRED by the owner under F-2(c)

**F-2.** `adapters/registry.py` requires, for **every** real source:

```
_require(raw["timestamp_basis"] == "published", source_id,
         "a real source in 3.3-L emits a published timestamp; 'none' would fall back to "
         "retrieved_at, which D-G3-10 forbids (3.3-L §3 A-3)")
```

So the record declares `published`, and `check_description` requires the
adapter's `emits_timestamp_basis` to **equal** it. But the provider documents
**no publication timestamp**: **V-10** (no response schema; the repository data
file shows `title`, `date`, `notes` and nothing temporal about publication) and
**V-11** (no publication horizon documented). `NormalizedObservation` states the
rule that closes the escape: a timestamp is *"**never** filled from a local
clock"*.

**The owner decided option (c) on 6 December 2026: defer S4 until the actual
response schema is verified, with no invented timestamp and no relaxed
control.** The three options as put were:

| Option | What it costs |
|---|---|
| **(a)** Relax the real-source rule to admit `timestamp_basis: "none"` for this source | **Relaxes a 3.3-L control (A-3, D-G3-10)**. Narrowly scoping it to this `source_id` is possible, as the late-horizon profile was in 3.4-L — but it is a control change and needs approval |
| **(b)** Derive a published instant from the response | **Inventing a timestamp.** There is nothing to derive it from, and this is the option the project's own rules forbid |
| **(c)** Defer S4 until the first fetch shows the real response (**D-9**) | **Costs nothing and resolves the unknown with evidence.** But it means **S4 waits on Z-6's named fetch permission and S5's egress**, inverting the order the authorization assumed |

**(c) is the decision.** **D-9** already says the first fetch is
evidence-gathering; if the response carries a usable instant, (a) is
unnecessary, and if it does not, (a) can be decided on a known fact instead of
a guess. **Consequence for ordering: S4 now follows S5 and waits on Z-6's named
fetch permission**, inverting the order §2 of the authorization assumed. **No
3.3-L control was relaxed and no timestamp was invented.**

**F-1, recorded and narrowed.** v1.0 of the authorization assumed the event
model was the obstacle. It is not the **contract**:
`contracts/events/event-envelope.v1.schema.json` **already lists
`bank_holiday`** with a generic payload. It is **this service's code** —
`cbdc_ingestion/envelope.py` hard-codes `"event_type": "fx_rate"` and
`validation.py` refuses anything else. **That is asserted by a test**, because
it is the fail-closed property S1 leans on. Widening it is **S6's** work and
needs its own authorization; it does not block S4.

**A third, smaller observation.** `plausibility.max_relative_jump` is a
**required positive number** for every record, and a bank holiday carries no
numeric value. The record sets `0.2` with **empty `ranges`**, which is
meaningless rather than wrong. Recorded as a limitation; **the required-field
shape is FX-specific and changing it is not authorized**.

## 4. Verification

| Suite | Result |
|---|---|
| `services/ingestion`, `python -m pytest -q` | **1706 passed** |
| `services/ingestion/tests/test_govuk_registry.py` | **11 passed** |
| `infra/scripts/tests/test_compose_govuk_egress.py` | **12 passed** — G-E8 both ways, no fetch service, no published port, no credential, one host, locked-down containers, disjoint networks |
| `docker compose -f infra/compose.govuk-egress.yaml config` | **OK** |
| GOV.UK `egress-check`, live | **26/26, `RESULT: OK`** |
| ECB `egress-check`, live re-run | **26/26, `RESULT: OK`** (was 22/22) |
| ECB `egress-check-service`, live re-run | **27/27, `RESULT: OK`** (was 23/23) |
| **V-M6** capture, disposable Docker PostgreSQL | **`RESULT: OK`** — no conflict target, no `RETURNING` (§6.1) |
| `verify-db-roles.mjs`, disposable Docker PostgreSQL | **125/125, `RESULT: OK`** (was 104; §7.1) |
| Backend `run-tests.mjs` with a live `DATABASE_URL` (**Z-8**) | **2406 unit + 115 integration, 0 fail, 0 skipped** |
| `services/ingestion` | **1706 passed** (re-run after S2) |
| `infra/scripts/tests` selected: compose, db_backup, env_examples, govuk egress, import boundaries | **87 passed** |
| `infra/scripts/tests` (whole suite), after S1 and S5 | **692 passed, 3 skipped** in 491 s, with Docker down |
| `infra/scripts/tests` (whole suite), **after S2, Docker running** | **695 passed, 0 skipped** in 468 s. **The 3 earlier skips were Docker-dependent and are now run**: 683 recorded before this work + 12 added for S5 = **695**, so every test in the suite passes and none is skipped |
| Phase 1, `python -m pytest tests/` | **193 passed, 9 warnings** in 167.6 s — the known pandas `pct_change` warnings, unchanged |
| `python infra/testing/a4_demo/run_demo.py` | **exit 0** |
| `python infra/testing/a4_demo/run_fixture_demo.py` | **`RESULT: OK (0 failing)`**, breaker sequence `['closed','closed','closed','open','open','closed']` |

### 4.1 What was and was not run

Reported exactly: the ingestion suite is the one this change touches, and it
passes in full. The Phase 1 suite, the backend suites, the `infra/scripts`
suite and the A-4 demonstrations were **not affected by this change** — no file
under `services/backend`, `services/web`, `infra/` or the root `src/` was
touched. **The backend integration suite needs a live `DATABASE_URL` and
Docker, neither available on this machine**, so it is **not claimed as
passing** (**Z-8**).

## 5. Limitations

* **L-1** **S4 is not implemented** — deferred by the owner under **F-2(c)** until the response schema is verified.
* **L-2** **`plausibility` is FX-shaped** for a record with no numeric value.
* **L-3** **The response shape is unknown** (**V-10**). The record's divisions
  come from a repository data file no official page says the endpoint mirrors.
* **L-4** **The service cannot envelope the type** (**F-1**), so even a written
  adapter could not be wired here without S6's own authorization.
* **L-5** **No display** — **D-1 unresolved**, **L-G1**, **L-G8**: the OGL
  attribution wording has never been retrieved by this project's tooling.
* **L-6** **S5's live evidence is TAKEN** (§2.2). What stays undemonstrated is narrower: **no request to `www.gov.uk` has been made**, so the *allowed* path is unproven (§2.3).
* **L-7** **No request has been made** and none may be before **Z-6**.
* **L-8** **D-20 NOT satisfied** — the owner is the sole reviewer.

## 6. S2 readiness, prepared and not started

### 6.1 V-M6 CAPTURED — M-6 is confirmed, and M-4's precondition is met

Run on 6 December 2026 against a **disposable Docker PostgreSQL**
(`postgres:18.6-bookworm`, the project's own pinned image, on host port
**55433**, created for this and **removed afterwards**). **No project database
was touched and no migration was applied to one**; `prisma migrate deploy` ran
against the throwaway database only. The harness lived in the **scratchpad**,
was run once from `services/backend`, and was **deleted** — the working tree is
clean.

It drove the **shipped** path, `createPrismaReviewStore(prisma).quarantine(...)`
(`src/review/store.ts:116`), under `log: [{ emit: "event", level: "query" }]`.
**Three statements were captured — `BEGIN`, the insert, `COMMIT` — and the
insert is, verbatim:**

```sql
INSERT INTO "public"."QuarantinedEvent" ("eventId","eventType","subject","sourceId","reason","payloadHash","sourceTimestamp","envelope","provenanceClass","submittedBy","insertedAt")
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING
```

**Asserted, not merely printed** (**V-M6-2**): `ON CONFLICT DO NOTHING` is
present, **no `ON CONFLICT (`** and **no `RETURNING`**. `RESULT: OK`.

**So M-6 is CONFIRMED: grant NOTHING on the base table.** The writer needs no
`SELECT`, 3.3-L's conflict-target trap **does not fire here**, and the harness
ran on **pre-M-4 privileges**, which is what **V-M6-3** asked for.

**One incidental confirmation, from a mistake worth keeping.** A first run used
a fixed `eventId`; the second returned **`false`** rather than throwing, which
is the redelivery path `store.ts` describes — *"a duplicate is a count rather
than an exception"* — **demonstrated** rather than assumed.

**M-6 is no longer PROVISIONAL.** **M-4 may be applied** once **Z-3**, **Z-4**
and **Z-7** are granted, in the §4 runbook order.

`docs/PHASE3_36L_S2_READINESS.md` v1.1 turns the S2 design into an executable
runbook for **Z-3**, **Z-4** and **Z-7**: the exact SQL for **M-1 to M-7**, the
**four `REVOKE ALL` lines the new role is most easily missed from**, Z-7's three
credential touch points beside the observed reader's (including the **`NOT RUN`
rather than silently passing** behaviour `verify-db-roles.mjs` already has), the
**V-M6** harness that must pass **before M-4**, the **three M-8 call sites**
(`store.ts:140` and `:150` break; `:116` and `:139` do not), the six-step
atomic runbook, and the seven evidence assertions. **Nothing is decided and S2
is not started.** Its §6 records the verdict: **Z-3, Z-4 and Z-7 are all
grantable now**, and the only thing a decision cannot bring forward is the
**V-M6 capture**, which needs a **connection string, not Docker** — a native
PostgreSQL 18 is running on `127.0.0.1:5432`.

`docs/PHASE3_36L_FIRST_FETCH_PROCEDURE.md` **v1.1** fixes the terms, so the
permission is a yes or no: **T-1** the grant day itself, UTC, and a permission
that names a future day would be a standing licence; **T-2** a hard **1 MiB**
ceiling, derived from the documented three-or-four divisions being tens of
kilobytes, where a body reaching the ceiling is recorded `truncated` and **not
parsed, not treated as the schema and not treated as evidence** (the 3.7-L
short-body defect); **T-3** exactly one transport call, no retry; **T-4** a 30 s
timeout that is a fault, not a retry. Restrictions **X-1 to X-9** bind the rest.
It defines the **evidence-only**
first fetch under **F-2(c)**: one request, one day, one host, one path, inside
`govuk_private` through the CONNECT-only proxy, TLS verified, **no redirect
followed**, a **bounded read**, and the **body recorded verbatim with its
SHA-256 and not interpreted**. The record must **omit** `observations`,
`source_timestamp` and `source_timestamp_basis` — with no adapter and no
documented publication timestamp, writing any of them would be the invented
timestamp F-2(c) refuses. **Its two missing preconditions are P-1, the named
permission (Z-6), and P-2, S5's live egress evidence**, so it **cannot be
executed today** with or without a permission.

## 7. S2 — delivered, with live privilege evidence

**Owner approvals Z-3, Z-4 and Z-7, 6 December 2026.** AD11-D5 provenance
isolation for **`QuarantinedEvent`, and that table only**.

| # | Change | File |
|---|---|---|
| **M-1, M-2** | Two views, partition predicate **identical** to 3.3-L's (`IN ('synthetic','assumed')` / `IN ('real','derived')`), `security_invoker` deliberately unset | migration `20261206120000_phase36l_review_provenance_views` |
| **M-3** | The CHECK **replaced by a strict superset**, `IN ('synthetic','real')`: it stops being the isolation and becomes a domain constraint | same |
| **M-4, M-5, M-6** | `cbdc_app` → `INSERT` on the base table, `SELECT` on the **synthetic view only**. **M-6 grants NOTHING on the base table**, which the §6.1 capture confirmed | `infra/scripts/db-roles.sql` |
| **M-7** | New role **`cbdc_review_reader_observed`**: `SELECT` on the observed view and **nothing else anywhere**. Added to all four blanket `REVOKE ALL` lines and the `_prisma_migrations` revoke | same |
| **M-8** | `store.ts:140`/`:150` rewritten as **raw `SELECT` against the family's view**, following `replayStore.ts`. **No Prisma `views` preview.** `queue()` reads the decided set **after** the items and filters in code (**S2-3**) | `src/review/store.ts` |
| **Z-7** | `DB_REVIEW_READER_PASSWORD_FILE` and `CBDC_REVIEW_READER_DATABASE_URL`, wired through **every caller** | §7.2 |

### 7.1 Live privilege evidence — 125/125, `RESULT: OK`

On a **disposable Docker PostgreSQL** (`postgres:18.6-bookworm`, host port
55434), with all ten migrations and the unchanged-plus-S2 `db-roles.sql`
applied by the shipped `apply-db-roles.mjs` (**35 role statements**). **No
project database was touched.** `verify-db-roles.mjs` gained **21 checks**
(104 → 125):

* **R-Q1, R-Q2** `cbdc_app` cannot `SELECT *` or a single column from
  `"QuarantinedEvent"` — **42501**. The base table is **write-only** for it.
* **R-Q3** it cannot read `QuarantinedEventObserved` — **42501**.
* **R-Q4** it **can** read `QuarantinedEventSynthetic`.
* **R-Q5** `TRUNCATE` denied; plus `UPDATE` and `DELETE` on the base table denied.
* **R-Q6** the CHECK still refuses an unknown class (`derived`) — **23514**.
* **R-Q7 to R-Q15** the new role reads the observed view and **nothing else**:
  synthetic view, base table, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`,
  `ReviewRecord`, `ReviewerIdentity`, `ObservationEvent`,
  `ObservationEventObserved`, `SecurityEvent`, `User`, `CREATE TABLE` — all
  **42501**.

**The `NOT RUN` discipline was verified by removing the URL**: the run then
reports **77/125 with 48 NOT RUN and `RESULT: FAIL`** — a missing reader URL
**cannot be mistaken for a pass**.

### 7.2 One judgement call, and the caller sweep it forced

`apply-db-roles.mjs` now **requires** a fifth password file, so **every caller
had to be wired or it would exit before granting anything**:
`infra/compose.oidc.yaml`, `infra/compose.review-test.yaml`,
`infra/scripts/observed_dashboard_stack.sh`, `infra/scripts/oidc_tls_stack.sh`,
`infra/scripts/restore_privileges_check.py`,
`.github/workflows/phase3-oidc-smoke.yml` (**Z-9**, which also exports
`CBDC_REVIEW_READER_DATABASE_URL` so CI asserts both halves), and
`scripts/verify-36s-privileges.sh`.

**That last one was already broken** and this found it: it never passed
`DB_OBS_READER_PASSWORD_FILE`, missing since 3.3-L S2, so it would have failed
at the first `secretFromFile`. **Both** variables are now set there.

### 7.3 Two pre-existing tests changed, with their intent preserved

* **`verify-db-roles.mjs`'s `SELECT QuarantinedEvent` expected `allowed`.** It
  is now **denied** by design, so the loop covers `ReviewRecord` and
  `ReviewerIdentity`, and `QuarantinedEvent`'s append-only property is asserted
  separately alongside R-Q1 to R-Q6. **Stronger, not weaker.**
* **The old `QuarantinedEvent refuses real provenance` check** asserted the
  CHECK that M-3 widens. Rather than write a row **labelled `real`** into an
  append-only table — a provenance lie that cannot be taken back — the intent
  is asserted three other ways: `cbdc_app` cannot **read** a real row at all
  (R-Q1 to R-Q3), an unknown class is still refused (R-Q6), and
  `validate.ts`'s four synthetic markers are asserted by the unit tests.
* **`review.test.ts` forbade `queryRaw` outright.** M-8 needs raw **reads**, so
  the ban is **narrowed, not dropped**: every raw statement must begin `SELECT`
  **and** name the family's view, never the base table, and every
  `$queryRawUnsafe` occurrence must be a call this test read or the one type
  position that declares the capability.
* **`migration.test.ts`** expected 9 migrations; now 10, with a new test
  asserting the tenth has exactly **four** statements, the matching partition
  predicates, a **superset** CHECK, and **no `GRANT`, `REVOKE`, table, trigger
  or row change**.

### 7.4 Target-environment readiness, prepared and NOT authorized

`docs/PHASE3_36L_S2_APPLY_AUTHORIZATION.md` v1.0 asks for the **narrowest
authorization that makes applying S2 safe** in the **private development
environment only** (**D-16**; Gate 4 is not involved). Decisions **Y-1 to Y-7**
are undecided. What it establishes:

* **Backup first** (**B-1**), size and SHA-256 recorded — and the operator told
  **before** the step that `pg_restore` restores **no** privileges
  (`--no-privileges` on both ends), so **AD-8 §8.3.1**'s three-step R-5 applies:
  restore, re-apply the unchanged `db-roles.sql`, then **verify before any
  restart**.
* **The sharpest constraint, and it is new: M-3 is reversible only while no
  real row exists.** Narrowing the CHECK back to `= 'synthetic'` **fails** if a
  `'real'` row is present. None can exist today — the intake refuses a real
  envelope by construction — so **rollback is clean exactly as long as S3 has
  not landed**. That is a second, independent reason for the ordering, beyond
  **A-M8-3**.
* **Rollback R-1 to R-5 are operator steps, not a down-migration**: a
  down-migration that can fail on data is worse than a documented procedure.
  **Code and schema roll back together**, since M-8's reads name the views R-1
  drops.
* **Steps 4 and 5 are one operation.** Between the migration and the roles,
  `cbdc_app` still holds `SELECT` on a table whose CHECK now admits `'real'` —
  the window **A-M8-3** exists to close. Nothing may run the review queue in
  between.
* **125/125 with both reader URLs, or the services do not restart.** 48 checks
  report **NOT RUN** without the URLs, and NOT RUN is a **failure**, so step 6
  cannot pass by omission.
* One documentation note: AD-8 §8.3.1's recorded **32** table grants is a
  historical figure. S2 removes one table grant and adds one view grant, and
  `information_schema.role_table_grants` counts views, so it is **expected
  unchanged** — but `restore_privileges_check.py` compares against **its own
  measured baseline**, so nothing breaks either way. **If it moves it is
  recorded, not corrected silently.**

### 7.5 S2 APPLIED to a new isolated target — 125/125 live

**Owner grants Y-1 to Y-7, 6 December 2026, with `cbdc-router` left entirely
alone.** A new persistent target, **`cbdc-36l-private-dev-postgres`**
(`postgres:18.6-bookworm`, volume `cbdc-36l-private-dev_pgdata`, bound
**`127.0.0.1:55435` only**), was brought to the **pre-S2** state first — nine
migrations and the pre-S2 privilege set from `a500182^` — so the apply
exercised the **real upgrade path**, not a fresh-database rehearsal.

| Step | Result |
|---|---|
| Pre-check, pre-S2 `verify-db-roles.mjs` (**Y-3**) | **107/107, `RESULT: OK`** |
| Backup (**Y-2**), R-5's own `pg_dump` command | **42 084 bytes**, SHA-256 `906998690366…090fd` |
| Migration + roles as **one operation** (**Y-4**) | applied; **35 role statements**; **no application service existed at any point**, so nothing ran the review queue in between |
| **Live privilege verification, both reader URLs** | **125/125, `RESULT: OK`**, 20 `R-Q` lines |
| Backend suite against this target (**Z-8**) | **2406 unit + 115 integration, 0 fail, 0 skipped** |

**One prediction confirmed:** `cbdc_app` holds **32** table grants after S2 —
unchanged, because one table grant went out and one view grant came in, and
`information_schema.role_table_grants` counts views. **AD-8 §8.3.1's recorded
figure still holds and needs no correction.**

**Rollback was rehearsed non-destructively**: narrowing the CHECK back to
`= 'synthetic'` **succeeds today**, inside a transaction that was rolled back,
so **M-3 stays reversible until S3 lands**.

**Two limitations worth carrying forward:** no application service has ever run
against this target, so the **M-8 read path is proven by tests, not by a
running service**; and the **credentials live in the session scratchpad**,
which a reboot can clear — **they must be moved somewhere durable before this
target is relied on**, and must stay out of git. Full record:
`docs/PHASE3_36L_S2_APPLY_EVIDENCE.md`.

### 7.6 Credentials secured, and a live M-8 smoke test

**Credentials moved out of the scratchpad** (closing §7.5's limitation) to
`%LOCALAPPDATA%\cbdc-36l-private-dev\secrets`, one file per role, with
**inheritance removed and the ACL granting this user alone** — verified by
`icacls`, which lists exactly one entry. A `README.txt` beside them names the
container, image, volume, port, database and role for each file, **with no
value in it**. **Nothing was printed, committed or rotated**: the files are the
same bytes the database already uses, which matters because re-applying
`db-roles.sql` with different ones would rotate every role password.

**Live review-queue smoke test: `services/backend/scripts/smoke-m8-review-queue.mjs`,
13/13, `RESULT: OK`.** It proves what the unit tests cannot — the M-8 read path
on a database where `cbdc_app` holds **no `SELECT`** on the base table:

* `quarantine()` inserts a synthetic item; a redelivery returns **`false`**, not
  an exception.
* `findItem()` and `queue()` read it back **through the synthetic view**, with
  the envelope verbatim and the limit respected.
* `cbdc_review_reader_observed` **reads the observed view** and finds it
  **empty**, which is the true state before S3.
* The boundary from **both** sides, all **42501**: `cbdc_app` cannot read the
  observed family or the base table; the reader cannot read the synthetic
  family or the base table.

**It fabricates no real row.** A row labelled `real` in an append-only table
cannot be taken back, so the observed family is asserted **readable and
empty** rather than populated by a lie.

### 7.7 S3 — IMPLEMENTED, off by default, fail-closed

**Owner approval Y-7 and the S3 authorization of 6 December 2026.** The intake
may admit **one** Gate 3-approved real source, and nothing else.

| # | Change | File |
|---|---|---|
| **1** | **`REAL_SOURCE`** — five **exact literals**: `govuk.bank_holidays`, `scheduled`, the one URL, the Gate 3 ref, and `bank_holiday` **alone**. No pattern, no prefix, no list; a second real source needs its own Gate 3 decision and its own entry | `src/review/validate.ts` |
| **2** | `validateIntake(body, options)` — a **real** branch taken only when the caller passes `allowRealSource === true` **and** the envelope says `real`. Every marker must equal its literal, the Gate 3 ref must be `active`, and `synthetic` must be `null` | same |
| **3** | **`provenanceClass` is carried out of validation** and written explicitly by the store, instead of relying on the column default. A real item must be stored `real` or it would land in the family `cbdc_app` can read | `port.ts`, `store.ts` |
| **4** | **`REVIEW_REAL_INTAKE`**, **off by default**, requiring `REVIEW_QUEUE=on`; an unrecognised value is a **start-up failure**, not a silent off | `config.ts`, `server.ts`, `app.ts`, `routes.ts` |
| **5** | The stale *"Gate 3 is CLOSED"* message corrected: what makes a Gate 3 reference wrong on the synthetic branch is that a **synthetic event has no provider decision behind it**, not that the gate is closed | `validate.ts` |

**Fail-closed, three ways, each asserted.** The flag is read **once at
start-up** and passed in, so the validator never consults the environment; the
check is **`=== true`**, so `1`, `"on"`, `"true"`, `{}` and `[]` all leave the
path shut; and with the flag off the refusal **does not name the approved
source id**, so the off-path cannot teach a caller how to become acceptable.

**14 new tests** (`test/unit/reviewRealIntake.test.ts`): default-off refusals,
the truthy-but-not-true set, a perfect real envelope accepted with
`provenanceClass: "real"`, each marker broken in turn, `announcement` and
**`fx_rate` refused for this source**, a real envelope still carrying a
`synthetic` block refused, a synthetic envelope **unchanged** with the flag on,
and four configuration tests.

**What S3 does NOT do:** it **fetches nothing**, **displays nothing**,
**releases nothing**, and **`REVIEW_REAL_INTAKE` is off**, so **no live
real-data intake is enabled**. No real row exists in any database.

### 7.8 S4 and S6 stay blocked

**S2 is applied and verified on `cbdc-36l-private-dev` (§7.5), and S3 is
implemented and off by default (§7.7). S4 and S6 are what remain, and each is
blocked by something specific:**

| Slice | Blocked by |
|---|---|
| **S4** the adapter | **F-2(c)**: deferred until the **actual response schema is verified**, which needs **Z-6's named fetch permission**. A real source must declare `timestamp_basis: published` and the provider documents none, so writing the adapter first would mean inventing a timestamp |
| **The first fetch** | **Z-6** alone. Its preconditions are now met: Gate 3 approved, the record inert by default, **S5's egress demonstrated both ways**, and no display path exists. Terms **T-1 to T-4** and restrictions **X-1 to X-9** are fixed |
| **S6** end to end | **S4**, and separately the **route-level wiring of the observed family** — the review routes still construct one store on `cbdc_app`, so a real item could be quarantined by S3 and **not listed**, because only `cbdc_review_reader_observed` may read it. That wiring is S6's, and it needs the reader's connection in `config.ts` |
| **Any display** | **D-1**, **L-G1**, **L-G8** — not a sequencing matter, out of scope for this slice |
| **The knowledge write** | No authorization exists; **Gate 2 authorizes none** (its **O-2**). **D-11**: this is why reaching S6 is not 3.6-L |

**One consequence of S3 worth stating plainly**: with `REVIEW_REAL_INTAKE=on`
a real item could be **stored** and then be **invisible to the queue**, because
the reading half is S6's work. That is **fail-closed in the right direction** —
nothing leaks — but it means **turning the flag on before S6 is pointless**,
not merely premature.

## 8. State

**Gates 1, 2 and 4 stay CLOSED**; **Gate 3 covers two sources and two event
types**; **`ppoProjected` stays disabled**; **the D-24 defaults are unchanged** —
the generator and `GET /v1/latest` are still the service default, and
`GOVUK_BANK_HOLIDAYS_ADAPTER`, `ECB_FX_ADAPTER`, `OBSERVED_INGEST`,
`REVIEW_QUEUE`, `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`,
`OBSERVATIONS_ROUTE_STATUS`, `OBSERVABILITY` and `OBSERVED_DASHBOARD` are all
**off by default**. **No PR, no `main` merge, no deployment.**

## 9. Z-6 — the single authorized GOV.UK fetch, MADE and recorded (6 December 2026)

**The owner granted Z-6 on 6 December 2026 UTC**, under terms **T-1 to T-4** and
restrictions **X-1 to X-9** of `docs/PHASE3_36L_FIRST_FETCH_PROCEDURE.md` v1.1,
**with one amendment: the raw response stays OUTSIDE Git, in local secure
storage; only its metadata and SHA-256 are committed.** P-1 was the only
outstanding precondition and it is now met.

**One request was made and it succeeded.** `GET
https://www.gov.uk/bank-holidays.json`, 6 December 2026 at **14:51:43 UTC**,
through the `govuk_private` CONNECT-only proxy: **HTTP 200**,
`application/json; charset=utf-8`, **20 070 bytes**, **not truncated**, body
SHA-256 **`d699abfa…dd2c`**, **one** transport call, **no fault, no redirect, no
retry, no credential** (keyless). Committed metadata:
`infra/govuk_fetch/evidence/govuk_single_fetch_20261206T145143Z.metadata.json`.

| Term | Honoured as |
|---|---|
| **T-1** date | The grant day, 6 December 2026 UTC |
| **T-2** 1 MiB hard | The shipped `MAX_BODY_BYTES`, **asserted** in the runner; a body at the ceiling would have been recorded `truncated` and **not parsed** |
| **T-3** one call | One `GET`, no retry on any status; `transport_calls: 1` |
| **T-4** 30 s | Connect and read, set for this process only |
| **X-1 to X-5** | Inside `govuk_private` through the proxy, that exact URL, TLS verified against the system trust store, no redirect read, no credential — the first three asserted by the runner before the socket is opened |
| **X-6, X-7** | The body is recorded verbatim with its SHA-256 and **not interpreted in code**; the record omits `observations`, `source_timestamp` and `source_timestamp_basis` |
| **X-8, X-9** | No knowledge write, no display, no database row; the evidence file is the only output, and it is outside Git |

**What was added:** `infra/govuk_fetch/run_single_fetch.py` and one
`govuk-fetch` service in `infra/compose.govuk-egress.yaml`. The TLS context, the
CONNECT tunnel and the **bounded whole-response read with the 3.7-L
`Content-Length` rejection** are the shipped `EcbHttpsTransport`'s, inherited
unmodified (decision **A-3**); only the request line is overridden, since this
URL carries no query and asks for JSON. **No ECB path changed.**
`test_compose_govuk_egress.py`'s *"there is no fetch service"* test is replaced
by three that bound the one there now — exactly one fetcher, the evidence
directory **required with no default** so an unset variable fails the run rather
than writing a provider response into the checkout, and the runner pinned to one
host and one path with no invented timestamp: **14 passed**.

**The evidence mount is a `${GOVUK_EVIDENCE_DIR:-/nonexistent-…}` default rather
than a `:?` requirement**, because a `:?` broke `egress-check` on the same file:
Compose interpolates every service before running one, so S5's own evidence
command stopped working. The default points **outside the repository at a path
that does not exist**, with `create_host_path: false`, so a `govuk-fetch` run
without the variable **fails** instead of writing a provider response into the
checkout. `egress-check` re-run after the change: **26/26, `RESULT: OK`**. The
negative control — that `govuk-fetch` without the variable does indeed fail —
was **NOT executed**, deliberately: running that service again would be a
**second request to `www.gov.uk`**, which **Z-6 does not authorize** (**T-3**).
It is asserted statically by the two new tests.

### 9.1 The schema, inspected offline — and the finding that decides F-2

Read from the saved evidence with no network and no adapter. The recorded body's
SHA-256 was re-computed and matches.

| | |
|---|---|
| Top level | An **object of three division keys**: `england-and-wales`, `scotland`, `northern-ireland`. **Not** an array, and **not** wrapped in any envelope |
| Each division | `{"division": <slug>, "events": [...]}` — two keys, nothing else |
| Each event | **Exactly four fields**: `title`, `date` (`YYYY-MM-DD`), `notes` (often `""`), `bunting` (boolean) |
| Counts | 75 / 85 / 93 events; years **2021 to 2029** inclusive |

**A genuine publication timestamp does NOT exist in the response body.** There
is **no** `updated_at`, `published`, `last_modified`, `version`, `generated` or
any field of that kind at any level — asserted, not assumed: the field-name
union over all 253 events is `{bunting, date, notes, title}`, and a text scan
for `updat`, `publi` and `modif` in the whole body returns **nothing**. The only
dates present are the holidays themselves, which are the **subject**, never the
publication instant.

**Consequence for F-2.** The option (c) question is answered and the answer is
**no**: an adapter for this source **cannot** declare `timestamp_basis:
published` from the body. Nothing has been invented and no control has been
relaxed. **This is the bar S4 now has to clear, and clearing it needs an owner
decision, not code.**

**Honestly bounded:** the HTTP **response headers were not captured**. The
shipped `Response` type carries only status, content type, body and the
truncation flag, so a `Last-Modified`, `ETag` or `Date` header — the one place a
publication instant might still live — **is not in the evidence and is not
known**. Finding out needs a **second request**, which **Z-6 does not cover**
(**T-3**), so it is recorded as the open question **G-TS1** and **no second
request was made**.

### 9.2 Follow-up: the previously observed transient test failure

Recorded for follow-up, not diagnosed and not re-run here: a test failure
observed earlier in this work that **did not reproduce** and that no suite
result in §4 reflects. It is carried as **G-FLAKE1**, with the project's
standing rule that a flake is disclosed rather than absorbed. **Its identity is
not recorded in this document** — the earlier observation was not written down at
the time — so the follow-up is to **name it from the session or CI log before
treating any suite result as clean**. No threshold, tolerance window, retry or
skip has been introduced anywhere.

### 9.3 The exact next step for S4 and S6

**S4** is still **not startable**, and the blocker has changed from *unknown
schema* to a **decided fact**: there is no publication timestamp in the body.
The next step is **one owner decision**, in this order:

1. **Decide the timestamp basis for `govuk.bank_holidays`.** Either (a) resolve
   **G-TS1** by authorizing **one further HEAD or GET** purely to read
   `Last-Modified`/`ETag`, and adopt it as the basis if present; or (b) approve a
   **narrowly scoped control change** letting this one source declare a basis
   other than `published` — the "option (a)" the procedure's §5 anticipated.
   **Without one of these, S4 cannot be written without inventing a timestamp,
   and it will not be.**
2. Only then: authorize S4 itself — the adapter, its calendar coverage refusal,
   its ceiling and its fault set.

**S6** is unchanged and still needs **S4 first**, plus the route-level wiring of
the observed family (§7.8): the review routes construct one store on `cbdc_app`,
so a real item quarantined by S3 would not be listed. **`REVIEW_REAL_INTAKE`
stays off**; turning it on before S6 is pointless, not merely premature.

**State unchanged by this fetch:** **Gates 1, 2 and 4 stay CLOSED**, Gate 3
covers two sources and two event types, **S3 stays disabled**, and the **D-24
defaults are unchanged**. **No ingestion, no database write, no
restricted-data display, no knowledge write, no PR, no merge, no deployment.**

## 10. G-TS1, the mount fix, and F-2(a) (6 December 2026)

### 10.1 G-TS1 — one HEAD request, made and recorded

**Granted 6 December 2026 UTC**: exactly one evidence-only **HEAD** of the
approved endpoint, that UTC day only, through the verified isolated proxy, no
retry, no redirect, no ingestion, no database write.

`HEAD https://www.gov.uk/bank-holidays.json`, **15:00:11 UTC**, inside
`govuk_private` through the CONNECT-only proxy: **HTTP 200**, one transport call,
no fault, no redirect, no credential, TLS verified, header read bounded to
**8 KiB**, header block SHA-256 `092890b5…ba1d`. A **HEAD** deliberately: Z-6
already holds the body with its SHA-256, so this took no second copy of it.
Raw record in local secure storage outside Git; committed metadata, the
**selected** headers and the SHA-256 only — the full block carries a long CSP
and CDN request identifiers, which are not useful evidence and are not
committed. Runner: `infra/govuk_fetch/run_single_head.py`, which inherits the
TLS context and CONNECT tunnel from the shipped `EcbHttpsTransport` unmodified
and **interprets nothing** (no `source_timestamp`, no `observations`, no
`json.loads`).

**`Last-Modified` is ABSENT.** The headers present are `Date: Sun, 06 Dec 2026
15:00:10 GMT`, `Age: 508`, `ETag: W/"d699abfad684b428392302cd9f3fd32f"`,
`Cache-Control: max-age=3600, public`, `X-Cache: HIT`, `Via: 1.1 router, 1.1
varnish`, plus security and CDN headers.

**Assessment, deliberately not automatic:** none of them is a publication
instant. `Date` is the CDN's response time — eight minutes after our own GET.
`Age` dates a **cache entry on one Fastly node**. The **`ETag` is a content
identity, not a time**: it is exactly the **first 32 hex characters of the
body's SHA-256**, measured. `Cache-Control` is a policy that bounds staleness to
about an hour. So **no defensible publication timestamp exists for this source**,
in the body or in the headers, and the question of equating HTTP modification
time with publication **does not arise, because there is no `Last-Modified` to
equate**. **G-TS1 is answered and spent.**

### 10.2 The default-mount risk is fixed — explicit configuration required

The `${GOVUK_EVIDENCE_DIR:-/nonexistent-…}` default recorded in §9 is **gone**.
The two authorized requests are moved out of `compose.govuk-egress.yaml` into a
separate overlay, `infra/compose.govuk-fetch.yaml`, which must be named
explicitly and which **requires `GOVUK_EVIDENCE_DIR` with no default**
(`:?`, plus `create_host_path: false`). The split is what makes the requirement
possible: Compose interpolates **every** service in a file before running one,
so a required variable in the egress file broke `egress-check`.

| Check | Result |
|---|---|
| `docker compose -f compose.govuk-egress.yaml -f compose.govuk-fetch.yaml config` with **no** `GOVUK_EVIDENCE_DIR` | **exit 1**, *"required variable GOVUK_EVIDENCE_DIR is missing a value"* — **at interpolation, before any container, network or socket exists, so no network access occurs and no request can be made** |
| `compose.govuk-egress.yaml config --services` | **`egress-proxy`, `egress-check`** only: no command in that file can make a request |
| `egress-check`, live, after the split | **26/26, `RESULT: OK`** |
| `test_compose_govuk_egress.py` | **16 passed** — the overlay holds one service per named permission, the evidence directory is required with **no** `:-` default anywhere, both containers stay confined to `govuk_private`, read-only, `cap_drop: ALL`, no published port, and both runners are pinned to one host and one path with no invented timestamp |

### 10.3 F-2(a): the narrowest adjustment, proposed not approved

`docs/PHASE3_36L_F2A_TIMESTAMP_PROPOSAL.md` v1.0 requests **one** decision,
**F-2A-1**, and recommends **option (i)**: a **source-scoped `retrieved` basis
for the single literal `source_id` `govuk.bank_holidays`**, with the **`ETag`
recorded as the content identity**, keyed in source the way S3's `REAL_SOURCE`
is — no pattern, no prefix, no environment variable, no second source.
**`ecb.fx.reference` is untouched**: it keeps `published`, its calendar refusal,
its D-G3-7 ceiling and its one-host allowlist. Deriving a timestamp from `Date`
or `Age` is **recorded as rejected**. **No timestamp rule is relaxed by this
document and no code is written.**

### 10.4 G-FLAKE1 — not identifiable from the logs available

Searched: this work's own session logs (`infra/scripts` whole suite **695
passed**, backend **115 integration pass, fail 0**, ingestion **1706 passed**)
and every retained session scratchpad. **No failing run of this work exists in
any log reachable from here** — the failures that do appear in older scratchpads
belong to 3.7-S and 3.7-L runs that are already recorded and explained. So
**G-FLAKE1 cannot honestly be identified**, and it is **not** being attributed
to either documented flake (3.7-S's `observations.spec.ts` slot-release poll, or
3.7-L's ten `services/web` tests that fail only in a full parallel run) without
evidence. It stays open, with the follow-up unchanged: **name it from the
original terminal or CI output before any suite result is treated as clean.**
No retry, tolerance window or skip has been introduced anywhere.

**State unchanged:** **Gates 1, 2 and 4 CLOSED**, Gate 3 two sources and two
event types, **S3 disabled**, **no display, no knowledge write, no ingestion, no
database write, no PR, no merge, no deployment**, D-24 defaults unchanged. **Z-6
and G-TS1 are both spent; no further provider request is authorized.**

## 11. S4 — IMPLEMENTED, offline, inert by default (6 December 2026)

**The owner approved F-2A-1 as option (i) and authorized S4 implementation.**
No provider request was made by any of this work: the adapter was built and
checked against the **securely stored Z-6 response**, offline.

### 11.1 The timestamp, as approved

`timestamp_basis: retrieved`, permitted for **`govuk.bank_holidays` and nothing
else**. Enforced in three places:

| Where | What |
|---|---|
| `adapters/base.py` | `retrieved` added to `TIMESTAMP_BASES` |
| `adapters/registry.py` | **`RETRIEVED_BASIS_SOURCE_ID`, a single literal.** For that one `source_id` the record **must** be `retrieved`; for **every** other real source the rule is unchanged — it must be `published`. Both directions are tested: a `published` GOV.UK record is refused, and an ECB record that tried `retrieved` is refused |
| `contracts/.../source-record.v1.schema.json` | the enum widened, with the scope written into the field's description |

`source_timestamp_ms` is **the instant of our own successful fetch**, from the
context clock. **No publication timestamp is invented**, and the HTTP `Date`,
`Age` and `ETag` are never used as one. **The holiday's own date is preserved
separately**, verbatim as published, in `payload.date` — it is the subject
matter, not a publication instant.

**The event-envelope schema is deliberately NOT widened.** A `retrieved`
envelope therefore cannot be built or stored: **fail-closed**, and seeking that
widening is S6's work, under its own authorization.

### 11.2 ECB controls: unchanged, and asserted

`ecb.fx.reference` keeps `timestamp_basis: published`, its `published`
derivation, the TARGET calendar refusal, the D-G3-7 ceiling and its one-host
allowlist. **`live_max_age_ms` is `null` on both records** (never Live), and a
test asserts all four facts together so a future edit to either record fails.
The only shared-file change is the one literal and the widened enum; no ECB code
path was touched.

### 11.3 The adapter

`services/ingestion/cbdc_ingestion/adapters/govuk_bank_holidays.py`. One
resource (`/bank-holidays.json`, a constant, not a template), one event type
(`bank_holiday`), **one request per calendar day** (L-G4's ceiling in code, not
merely recorded), `suspend()` available, deferrals counted rather than silent,
and transport failures classified by the **shipped** `classify_client_failure`.

**Validation is strict and fail-closed — any deviation is one
`contract_violation` and NO observation is produced at all, never a partial
batch:** the document must be a JSON object with **exactly** the three approved
division keys; each block **exactly** `{division, events}` with a matching slug
and a non-empty list; each event **exactly** `{title, date, notes, bunting}`
with a non-empty title, a string `notes`, a real boolean `bunting`, and a date
that is strictly `YYYY-MM-DD` and a real calendar day (`2026-1-1` and
`2026-02-30` are both refused); **no date twice within a division** (`dedup:
within_run`); and **coverage of the retrieval year and the next**, or
`coverage_insufficient` — the same refusal shape as the ECB calendar's, because
GOV.UK publishes only a year or two ahead. A non-200, a **truncated** body, an
unexpected content type or an oversized body each produce nothing.

**The ETag is content identity only.** G-TS1 measured that it is the first 32
hex characters of the body's SHA-256, so it says **which** content was served
and never **when** it changed, and it carries no freshness guarantee. It is
recorded as `payload.content_identity` when the transport supplies one, and
**no change detection is implemented**: the adapter never compares ETags, never
skips a fetch on an unchanged one and makes no conditional request — asserted by
a test that a second day's cycle fetches regardless.

### 11.4 Evidence

| Check | Result |
|---|---|
| `verify_adapter_offline.py` against the **real stored Z-6 response** (no network) | **13/13, `RESULT: OK`** — the shipped parser accepts it; the three divisions exactly; **75 / 85 / 93** events; every event exactly the four measured fields; years **2021–2029**; **no field in it is a publication timestamp**; one observation per event; **every basis `retrieved`, never `published`**; every timestamp our fetch instant and none in the future; the holiday's date verbatim; the ETag carried as content identity only |
| `tests/test_govuk_adapter.py` | **32 passed** — the timestamp and basis, the separately preserved event date, the single-source permission and both refusal directions, record/`describe()` agreement, the ETag rules, 13 schema deviations each by reason, three malformed bodies, the oversize guard, three coverage cases, the per-event output, three bad responses, the daily ceiling, suspension, and that one path only is requested |
| `services/ingestion`, whole suite | **1760 passed** (was 1706; +32 above, +22 from the shared contract suite now covering this adapter) |
| Backend `run-tests.mjs`, unit | **2420 pass, 0 fail**. The integration half needs a live `DATABASE_URL`, not set here, so it is **not claimed** |
| `tsc --noEmit`, backend | clean |

The adapter joined the **shared adapter contract suite** (`adapter_cases.py`),
which is what the suite's own guard demands — the state machine, cancellation
and shutdown tests now run against it. Its fixture is **synthetic**, in the
shape Z-6 measured: Gate 3's **L-C4 forbids redistribution**, so **no provider
data is committed** and the real-response check reads local secure storage.

### 11.5 Stale Gate 2 wording corrected

**Gate 2 is APPROVED and authorizes NO knowledge write (its O-2).** Eight places
said or implied *"Gate 2 is CLOSED"*, which has been wrong since the approval:
`app.ts`, `review/port.ts`, `review/routes.ts` (a comment **and** the
`effect` string, now *"display_only; no knowledge-layer write (Gate 2 authorizes
none)"*), `review/store.ts`, `review.test.ts` (a comment and a `describe`
title), `announcements.py`, and the OIDC smoke check's label. **The substance is
unchanged: no knowledge write exists or may be built**, and the structural
refusals are untouched.

### 11.6 What S4 does NOT do

**No provider request, no live ingestion, no database write, no display, no
knowledge write, no PR, no merge, no deployment.** The record stays **inert by
default** — `GOVUK_BANK_HOLIDAYS_ADAPTER` off and `CBDC_INGESTION_SOURCES` empty,
and this service refuses every real record outright — `REVIEW_REAL_INTAKE` stays
**off**, and display stays blocked by **L-G1**, **D-1** and the unread OGL
attribution wording (**L-G8**).

**Limitations, as part of the record:**

- **A `retrieved` basis is weaker evidence than `published`.** Age is measured
  from **our** fetch, so a stale object served from cache looks as fresh as a new
  one; `Cache-Control: max-age=3600` bounds that to about an hour, as a provider
  policy we do not control and have measured **once**.
- **One observation of the headers.** The absence of `Last-Modified` is **not
  proven permanent**.
- **No change detection**, by design and unauthorized.
- **No capacity, latency, rate-limit, support-status or versioning evidence**;
  GOV.UK still calls this an **unsupported API that may change without notice**.
- **The envelope schema is unwidened**, so nothing on this path can be stored.
- **G-FLAKE1 remains open** (§10.4) and unidentified.

### 11.7 The exact remaining S6 work

**S6 is NOT authorized and not started.** What it must do, in order:

1. **Widen the event-envelope schema for `retrieved`** — `contracts/events/
   event-envelope.v1.schema.json` enumerates `observed | published | none` in
   two places. An **owner decision**, since it is the contract.
2. **Wire the observed family into the review routes.** They construct one store
   on `cbdc_app`, which **cannot read the observed family**, so a real item
   admitted by S3 would be **stored and invisible**. S6 needs
   `cbdc_review_reader_observed` on the read path in `config.ts` — and that role
   does not exist yet for the review tables, so it needs a **privilege proposal**
   like 3.4-L's, derived statement by statement.
3. **Decide the `fx_rate`-style release question for `bank_holiday`.** AD-12
   §6.2 leaves release from quarantine **`[OPEN]`**; nothing may leave quarantine
   until it is decided.
4. **Only then** turn `REVIEW_REAL_INTAKE` on in a private environment, with the
   adapter still off by default.

**Display is not in that list** and is not S6's to unblock: **D-1**, **L-G1** and
**L-G8** are separate, and **Gate 2 authorizes no knowledge write**, which is why
reaching S6 is **not** 3.6-L.

**State:** **Gates 1 and 4 CLOSED**, **Gate 2 APPROVED and authorizing no
knowledge write**, Gate 3 two sources and two event types, **S3 disabled**, D-24
defaults unchanged, **no further provider request authorized**.

## 12. S6 — IMPLEMENTED and VERIFIED end to end, real intake still OFF by default (6 December 2026)

**The owner authorized bounded S6 implementation** on 6 December 2026. No
provider request was made: the real envelope driven end to end is a **fixture**
built by the test driver, carrying Z-6's recorded fetch instant. **Z-6 and
G-TS1 are both spent and no further request is authorized.**

### 12.1 The envelope contract, extended and scoped

`contracts/events/event-envelope.v1.schema.json`: `retrieved` is added to the
`source_timestamp_basis` enum (and to the non-null branch), and a **new first
`allOf` member scopes it** — `if source.source_id == "govuk.bank_holidays"` then
unconstrained, `else` the basis enum is the original
`observed | published | none`. Probed with `jsonschema`'s Draft 2020-12
validator: `govuk.bank_holidays`/`retrieved` **accepted**;
`ecb.fx.reference`/`retrieved` and `synthetic.fx`/`retrieved` **refused at
`allOf.0.else`**; `govuk.bank_holidays`/`published` still accepted. **ECB
controls are untouched.**

The **intake** matches it: `validateIntake` admits `retrieved` **only on the
real branch**, which has already required every `REAL_SOURCE` literal, so it is
admitted for `govuk.bank_holidays` and nowhere else. A synthetic envelope — flag
on or off — is still `"observed" or "published"`, and with the real branch off a
`retrieved` envelope is refused **without naming the approved source**.

### 12.2 The observed-family wiring, on separate read access

| Where | What |
|---|---|
| `config.ts` | **`REVIEW_OBSERVED`**, off by default, requiring `REVIEW_QUEUE=on` **and** `REVIEW_READER_DATABASE_URL`; an unrecognized value is a start-up failure. **`reviewReaderUrl`** is read with `readSecret`, so the `_FILE` form works and it is never logged |
| `db/prisma.ts` | **`getReviewReaderClient`**, a THIRD slot — not a relaxed refusal. It cannot share the observed one: `cbdc_obs_reader_observed` holds **no** privilege on the observed quarantine view, and `cbdc_review_reader_observed` holds **nothing but** that view. `disconnectPrismaClient` disconnects it too |
| `server.ts` | with the flag on, the store is built `{ family: "observed", reader }`; with it off, it is 3.6-S's synthetic store **unchanged** |

**No new grant was needed, and none was made.** S2 had already created
`cbdc_review_reader_observed` with `GRANT SELECT ON "QuarantinedEventObserved"`
and nothing else, and the decision, its `SecurityEvent` and the P-10 enrolment
run on `cbdc_app`'s **existing** `SELECT, INSERT` on `"ReviewRecord"` and
`"ReviewerIdentity"` and its existing `INSERT` on `"SecurityEvent"`. **No SQL
was presented for approval because none is required**: no role, privilege,
migration, trigger or schema change was made.

**One family per deployment, deliberately.** The two views are read on two
different roles; a store instance reads one view; merging them would mean one
route answering from two connections with no transaction spanning them. So
reviewing the observed family is a deployment choice, not a per-request one —
and with `REVIEW_OBSERVED=on` a **synthetic** item is stored and deliberately
**not listed**.

### 12.3 AD-12: quarantine, decision and audit only — no release

The approved item **stays in P-4**, asserted live, and **no observation row
exists at all**. There is no release path, no downstream consumer and **no
knowledge write**: Gate 2 is **APPROVED and authorizes none** (its O-2).
AD-12 §6.2's `fx_rate` release stays **`[OPEN]`**, and the intake still admits
`REVIEW_REQUIRED` alone.

### 12.4 Evidence

| Run | Result |
|---|---|
| `CBDC_REVIEW_OBSERVED=1 bash infra/scripts/review_stack.sh` — one disposable private-dev stack, **real Nginx**, backend as **`cbdc_app`**, queue on **`cbdc_review_reader_observed`** | **41 passed, 0 failed, `RESULT: OK`** |
| `bash infra/scripts/review_stack.sh` — the 3.6-S **synthetic** flow, unchanged | **49 passed, 0 failed, `RESULT: OK`** — the same 49 as 3.6-S |
| `verify-db-roles.mjs`, live, disposable PostgreSQL 18 with the migrations and the **unchanged** `db-roles.sql` applied | **125/125, `RESULT: OK`** (the same 125 as S2; no grant changed) |
| Backend `run-tests.mjs` with a live `DATABASE_URL` | **2434 unit pass + 38 integration pass, 0 fail, 0 skipped** |
| The 14 new S6 unit tests | included above |
| `services/ingestion` | **1760 passed**, after the envelope change |
| `tsc --noEmit` | clean |
| `infra/scripts/tests` selected: compose, import boundaries, env examples, contracts | **292 passed, 0 failed** in 505 s |
| `check_event_contracts.py` | **conforms** — envelope 4 valid + 19 invalid, ingestion-latest 8 + 17, stream-message 6 + 19, handoff-page 9 + 10 |
| `check_import_boundaries.py` | **AD-6 B-3 import rules hold** |

What the end-to-end run proves, in its own words: the real envelope is
**admitted as `cbdc_app`** and stored **`provenanceClass real`** with its stored
basis **`retrieved`**; a redelivery is **409**; **D-2 holds on the real path**
(a reviewer may not submit); the queue **lists the real item**, which only the
observed reader can see, `display_only` and with the basis intact; the reviewer
reference is an opaque UUID; a non-reviewer decision is **403**; the approval is
**201** and says display_only with no knowledge write; a second decision is
**409**; the item leaves the queue; **P-5 holds one decision**, one
`review_approved` event by the reviewer, one `reviewer_enrolled`, and **no
`AuditLog` row at all**; the approved item is **still quarantined** and **no
observation event exists**; and the isolation, from both roles: **`cbdc_app`
cannot read the observed view or the base table** (it can still read the
synthetic one), and the **review reader cannot read the synthetic view, the base
table or any review record, and can delete nothing**.

The two reader password files that `compose.review-test.yaml` requires were
**missing from the driver script** — S2 added the secrets to the overlay but not
their creation — so the stack could not have started as it stood. Both are now
generated per run, outside the checkout.

### 12.5 Real intake stays disabled

**`REVIEW_REAL_INTAKE` and `REVIEW_OBSERVED` are both OFF by default.**
`REVIEW_REAL_INTAKE=on` is set **only** inside
`infra/compose.review-observed-test.yaml`, a test-only third `-f` passed only by
the driver with `CBDC_REVIEW_OBSERVED=1`, on a **disposable** stack that is
destroyed with its volume at the end of the run. **No default, and no other
stack, admits a real envelope.**

### 12.6 Remaining blockers, and the acceptance position

**S6's own deliverables are satisfied** — the contract is extended and scoped,
the observed family is wired on separate read access with isolation preserved
and no new grant, the AD-12 flow is quarantine/decision/audit only, and the
end-to-end verification passes. **What is NOT satisfied, and blocks 3.6-L:**

| # | Blocker |
|---|---|
| **B-1** | **The adapter's payload shape and the intake's do not match.** S4 emits `{division, date, title, notes, bunting, retrieved_at, content_identity}`; the intake requires a `bank_holiday` payload of **exactly `{country, date, name}`**. So **no S4 observation can be admitted as it stands** — the end-to-end run used a conforming fixture. Reconciling them changes an **approved payload contract** and needs an owner decision; it is **not** in S6's authorization |
| **B-2** | **Nothing connects the adapter to the intake.** There is no code path from `GovUkBankHolidaysAdapter` to `POST /api/rt/v1/review/quarantine`, by design: the ingestion service refuses every real record outright, and building that path needs its own authorization |
| **B-3** | **Release stays `[OPEN]`** (AD-12 §6.2). An approved item goes nowhere, so the flow ends at the decision |
| **B-4** | **Display stays blocked** — **D-1**, **L-G1** and the unread OGL attribution wording (**L-G8**) |
| **B-5** | **No knowledge write** exists or may be built: **Gate 2 authorizes none** (O-2). This is why reaching S6 is **not** 3.6-L |
| **B-6** | **`ReviewRecord` and `ReviewerIdentity` are still not privilege-split** (owner **D-5**, an accepted limitation): "which rows concern real data" stays answerable from an unisolated table |
| **B-7** | **No capacity or latency evidence** for these routes, and **none of this runs in CI** — every figure is developer-machine evidence |
| **B-8** | **G-FLAKE1** remains open and unidentified (§10.4) |

**One measurement artefact, disclosed:** passing the two reader connections to
the **whole** backend suite makes one pre-existing start-up test fail
(*"refuses AUTH_MODE=oidc without DATABASE_URL"*), because a reader URL with no
`DATABASE_URL` adds a second start-up problem to the set that test asserts. It
is **test-environment pollution, not a regression**: without those variables the
suite is **2434 + 38, 0 fail**, and the reader connection is configured per
service in Compose, never process-wide. The integration count is 38 here
against the 115 recorded on the full Compose stack, which supplies more
environment; the end-to-end evidence for this slice is the 41-check stack run.

**`verify-db-roles.mjs` needed one row, not a grant:** on a bare database
`INSERT Session` fails with **23503**, a foreign-key violation, because no
`User` row exists — the check expects the seeded `u-analyst-1`. With that row
inserted as the owner it is **125/125, `RESULT: OK`**. Recorded so the 124/125
first reading is not mistaken for a privilege defect.

**State:** **Gates 1 and 4 CLOSED**, **Gate 2 APPROVED and authorizing no
knowledge write**, Gate 3 two sources and two event types, **`REVIEW_REAL_INTAKE`
and `REVIEW_OBSERVED` off by default**, D-24 defaults unchanged, **no provider
request, no display, no PR, no merge, no deployment.**

## 13. B-1 / B-2 — the complete pipeline, offline and default-off (6 December 2026)

**The owner authorized bounded B-1/B-2 integration work.** No provider request
was made: **Z-6 and G-TS1 are spent**, the pipeline reads a **file**, and the
only real data involved is the already-stored Z-6 response, read **offline**
from local secure storage.

### 13.1 B-1 — reconciled inside the existing contract, with two amendments presented

`services/ingestion/cbdc_ingestion/govuk_intake.py` maps S4's observations to
the intake's **unchanged** `bank_holiday` payload: **`{country: "GBR", date,
name}`**, the date and the title **verbatim**. **Nothing in the intake, the
envelope schema, the store or any privilege changed.**

**The country/division semantics, verified:** `country` must be ISO 3166-1
**alpha-3**, which has **no code** for England and Wales, Scotland or Northern
Ireland — those are ISO 3166-**2** (`GB-EAW`, `GB-SCT`, `GB-NIR`). So `GBR` is
**correct and deliberately under-determined**, and **the division cannot be
carried**; `notes` and `bunting` have no field at all. The division survives
only inside the deterministic `event_id`, so items stay distinct and a
redelivery is a 409 — but **a reviewer sees `GBR` and cannot tell which division
an item came from**.

**The second finding, measured:** **54 of the 253** real titles contain
**U+2019** (`New Year's Day`, `St Andrew's Day`, `St Patrick's Day`, `Battle of
the Boyne (Orangemen's Day)`). They are refused by **two** independent rules —
the intake's printable-ASCII rule **and this package's own P-9 canonicalizer**,
so such an item has **no admissible `payload_sha256`** and relaxing the text
rule alone would not help. The pipeline **refuses and counts** them and **never
rewrites provider text**.

**Two decisions are requested, in
`docs/PHASE3_36L_B1_PAYLOAD_AMENDMENT_PROPOSAL.md` v1.0** — **B1-A**, an optional
ISO 3166-2 `subdivision` field (recommended), and **B1-B**, how to handle
U+2019: accept the refusal, implement a full RFC 8785 canonicalizer
(recommended), or normalize explicitly. **Neither is implemented**; the pipeline
works today **without** them, lossily and fail-closed.

### 13.2 B-2 — the connection, and what kind of connection it is

**A hand-run CLI, and nothing else.** `python -m cbdc_ingestion.govuk_intake
<document> --retrieved-at-ms <ms> --confirm-real-intake` writes envelopes to
stdout; a person submits them. It makes **no network request of any kind** —
not to the provider and **not to the backend**. Nothing in the service calls it,
the ingestion service still refuses every real record outright, and
`GOVUK_BANK_HOLIDAYS_ADAPTER`, `REVIEW_REAL_INTAKE` and `REVIEW_OBSERVED` are
all **off by default**. Building an automatic service-to-service submit path
would need its own authorization and **was not built**.

**Fail-closed, four ways, each tested:** `--confirm-real-intake` is **required**
(exit 2 without it, asserted in the live run); an observation on any basis but
`retrieved` is refused; any event type but `bank_holiday` is refused; and a
non-ASCII or over-long title is refused **per item, with a count**, never
coerced. The source URL and the Gate 3 reference are read from the **registry
record**, never from a literal — so `tests/test_boundary.py`'s rule that no
provider URL appears in this package's code still holds, and the record is the
single source of truth.

### 13.3 Evidence

| Run | Result |
|---|---|
| `CBDC_REVIEW_OBSERVED=1 bash infra/scripts/review_stack.sh` — one disposable private-dev stack, **real Nginx**, backend as **`cbdc_app`**, queue on **`cbdc_review_reader_observed`**, now including the complete pipeline | **62 passed, 0 failed, `RESULT: OK`** (was 41) |
| The **shipped parser + normalizer + mapper** against the **real stored Z-6 response**, offline | **253 observations → 199 admissible, 54 refused**, 199 distinct `event_id`s, every `country` `GBR`, `source_url` taken from the record |
| `tests/test_govuk_intake.py` | **13 passed** — exact payload keys, the hash recomputed with the shipped canonicalizer, GBR for all three divisions with the division absent from the payload, division-separated and deterministic identities, the real/quarantined/`retrieved` envelope shape, the U+2019 refusal, the over-long title, the wrong basis, the wrong event type, both CLI paths, and **C-7/C-10 at source level** for both GOV.UK modules |
| `services/ingestion`, whole suite | **1774 passed** |
| Backend `run-tests.mjs`, unit | **2434 pass, 0 fail**; `tsc` clean |
| `infra/scripts/tests` compose + import boundaries | **106 passed** |

What the pipeline half of the live run proves: the mapper produces envelopes
**from the adapter's own output**, refusing nothing in a clean document and
**refusing to run at all** without the explicit flag; the envelope's payload
carries **exactly `country`, `date`, `name`** with `GBR` and the **`retrieved`**
basis; the intake admits it **unmodified**; a redelivery is **409** because the
identity is deterministic; a second holiday is a second item; **both appear in
the observed queue**; a **refusal** is recorded, P-5 holds two decisions with
one `review_refused` security event; **no `AuditLog` row**; the refused item is
**still in P-4**; **no `ObservationEvent` exists after the whole pipeline**;
**all three stored items are `real`**; and the U+2019 item is refused with the
character **absent from every envelope** while its eleven siblings still map.

### 13.4 B-3 to B-8 against the agreed acceptance criteria (C-1 to C-12)

| Criterion | State |
|---|---|
| **C-1** default build mounts no GOV.UK path | **MET** — asserted by `test_govuk_registry.py`; three further flags (`REVIEW_REAL_INTAKE`, `REVIEW_OBSERVED`, the mapper's `--confirm-real-intake`) now stand in front of it |
| **C-2** live privilege checks | **MET** — §12.4 and §13.3: **125/125** `verify-db-roles.mjs`, both roles' refusals asserted live, 3.6-S's synthetic run **49/49** unchanged |
| **C-3 / C-3a** V-M6 and A-M8 | **MET at S2** (§6.1, §7.5), unchanged by this work |
| **C-4** fault set T-1 to T-6 | **NOT MET** — the adapter's fault classification is unit-tested, but **no local in-process injector run** exists for it. S4's authorization deferred the fault set; it is **outstanding work**, not a passed criterion |
| **C-5** ≤ 1 fetch/day in code | **MET** — `MAX_REQUESTS_PER_DAY = 1`, asserted |
| **C-6** unrecognised key/division/date/shape is a reported fault | **MET** — 13 parametrised deviations, each by reason, no coercion |
| **C-7** no HTML parser, no ScrapeGraphAI | **MET** — asserted at source level for both GOV.UK modules |
| **C-8 / C-8a** egress checks, G-E8 both ways | **MET at S5** (§2.2): 26/26, 26/26, 27/27 |
| **C-9** no displayed value | **MET** — no display path exists; **B-4** keeps it so |
| **C-10** no knowledge write on the path | **MET** — asserted at source level; **B-5** |
| **C-11** end to end on a real item through real Nginx | **MET for the capability, with one honest qualification**: the flow runs end to end through real Nginx on **`cbdc_app`**, and the approval's effect is a P-5 row plus a `SecurityEvent` in one transaction and nothing else — but the item is a **synthetic fixture in the real shape**, not the provider's own 199. Admitting one of those needs **B1-A/B1-B** and a further authorization |
| **C-12** suites green with `DATABASE_URL` set | **MET** — §12.4: 2434 unit + 38 integration, 0 fail; ingestion 1774; Phase 1 untouched |

**B-3 to B-8, unchanged by this work and all still open:**

| # | State |
|---|---|
| **B-3** | **Release stays `[OPEN]`** (AD-12 §6.2). Asserted again: an approved item is **still in P-4** and **no `ObservationEvent` exists** |
| **B-4** | **Display stays blocked** — **D-1**, **L-G1**, **L-G8**. Out of scope by exclusion |
| **B-5** | **No knowledge write**; **Gate 2 authorizes none** (O-2). Asserted at source level |
| **B-6** | **`ReviewRecord`/`ReviewerIdentity` still unsplit** — owner **D-5**, an **accepted** limitation, excluded by the authorization |
| **B-7** | **No capacity or latency evidence**, and **none of this runs in CI**: every figure here is developer-machine evidence |
| **B-8** | **G-FLAKE1** still unidentified (§10.4) |

**So: 3.6-L-partial is NOT complete.** The criteria that remain are **C-4** (the
fault set), **C-11's real-item half**, and the two **B1-A/B1-B** decisions;
**B-3 to B-6 are excluded or accepted by the authorization itself**, and **B-7
and B-8** are limitations to carry into any exit record.

### 13.5 Risks

- **A reviewer cannot see the division** (B1-A). A decision recorded against
  `GBR` is a weaker audit record than the data supports, and the queue cannot be
  filtered by jurisdiction.
- **A fifth of the calendar is unreachable** (B1-B): 54 of 253, **New Year's Day
  included**.
- **The mapper's refusals are only as visible as the operator makes them.** They
  go to stderr with a count; nothing persists them, because nothing on this path
  may write.
- **The CLI is a human step.** That is the control, and also the weakness: there
  is no audit trail of what an operator chose to submit beyond the stored rows.
- **`event_id` is derived from `division|date|title`.** If the provider
  **renames** a holiday, the same holiday arrives as a **new item**. Deliberate
  (a changed title is a changed payload), and worth knowing.

**State:** **Gates 1 and 4 CLOSED**, **Gate 2 APPROVED and authorizing no
knowledge write**, Gate 3 two sources and two event types, every flag **off by
default**, D-24 defaults unchanged, **no provider request, no release, no
display, no knowledge write, no PR, no merge, no deployment.**

## 14. B1-A, B1-B (ii), C-4 and C-11 (7 December 2026)

**The owner approved B1-A and B1-B option (ii)**, authorized **C-4**'s fault set
and **C-11** verification on a genuine Z-6 record in a **disposable private test
database only**. **No provider request was made** — Z-6 and G-TS1 remain spent
and the genuine record came from the stored evidence file, read offline from
local secure storage **outside the repository**.

### 14.1 B1-A — the optional ISO 3166-2 subdivision

`services/backend/src/review/validate.ts`, `bank_holiday` only:

- `subdivision` is **optional**: `{country, date, name}` is still valid **byte
  for byte**, and its subject is still `bank_holiday.GBR` — asserted.
- It is a **closed list of three**, `GB-EAW | GB-SCT | GB-NIR`, **not** a
  `GB-[A-Z]{3}` pattern as the proposal first drafted: a fourth division in the
  provider's document is a provider change to review, so it is **refused rather
  than guessed**. The mapper refuses an unmapped division too.
- **Subject and identity, verified.** With a subdivision the subject becomes
  `bank_holiday.GBR.GB-SCT`; without one it is unchanged. The `event_id` was
  **already** keyed on `division|date|title`, so **no identity moved**: the same
  envelope maps to the same id as before this change, and a redelivery is still
  a 409. An unknown fifth key is still refused.
- `notes` and `bunting` are **still dropped**: the contract has no field for
  either and adding one was not part of B1-A.

### 14.2 B1-B option (ii) — RFC 8785 over full Unicode, provider text untouched

`services/ingestion/cbdc_ingestion/canonical.py`. **Two things changed and
nothing else:** string escaping follows RFC 8785 §3.2.2.2 for **every** code
point (the two-character escapes, `\u00xx` for the other C0 controls, everything
else literal), and object keys sort by **UTF-16 code unit** (§3.2.3) instead of
by code point. Numbers and booleans **stay refused** — AD-4 §4 carries numbers
as decimal strings precisely so that number formatting cannot move a hash — and
an **unpaired surrogate** or **U+FFFE/U+FFFF** is refused in a value *and* in a
key, because it has no UTF-8 encoding at all.

**Compatibility, asserted rather than claimed:**

| Check | Result |
|---|---|
| Every committed cross-language vector's canonical string and digest | **unchanged**, byte for byte (`test_payload_hash.py`, plus a new test that asserts exactly this) |
| AD-4 §10's documented hash `22fe8747…8ca4` | **reproduced** |
| Against the `rfc8785` reference package on seven Unicode cases, U+2019, accents, C0 controls, non-BMP and escapes included | **identical output** |
| The one case where code-unit and code-point order disagree (`U+10000` vs `U+E000`) | **matches the RFC**, and `sorted()` would have got it wrong |
| T-7 protected paths, `check_event_contracts.py`, import boundaries | **unaffected / conforming** |

The intake's rule was widened to the **same** subset, for a bank holiday's
`name` **only**: no control character, no non-character, no unpaired surrogate,
length in **code points**. **`announcement` text is unchanged** and stays
printable ASCII.

**The effect on real data:** the stored Z-6 response now maps **253
observations → 253 admissible, 0 refused** (it was 199 / 54). The **54 titles
carrying U+2019** — `New Year's Day`, `St Andrew's Day`, `St Patrick's Day`,
`Battle of the Boyne (Orangemen's Day)` — are carried **verbatim** and hashed.
**Nothing is transliterated, normalized or rewritten.**

**Stopped short, as instructed:** the backend's TypeScript twin
`src/observations/canonical.ts` is **still ASCII-only and was NOT changed**. It
is not on this path — the intake does **not** recompute `payload_sha256` (the
documented `shortcut` in `validate.ts`) — so nothing is inconsistent today. But
it is a **real residual**: if the backend is ever made to recompute the hash, or
the observation path is ever given a non-ASCII payload, that module must be
upgraded first. Changing it now would touch approved 3.4-S/3.5-S code and is
**not authorized**. Carried as **B-9**.

### 14.3 C-4 — the fault set, against a local in-process injector

`services/ingestion/tests/test_govuk_faults.py`, **17 tests**, classification
read from **the adapter's own `last_fault`**, never from the test's expectation:

- **T-1** `tls_handshake_failed`, **T-2** `dns_resolution_failed`, **T-3**
  `connection_reset_mid_response` → `transient_network`; **T-4**
  `redirect_refused`, **T-5** `egress_host_not_allowed`, and
  `certificate_verification_failed` → `contract_violation`; an **unknown**
  client reason → `transient_network`, so a new reason cannot retire the source.
- **T-6**, eight cases: 500, 429, **301** (a redirect is a status here, never
  followed), the wrong content type, a **truncated** body, an empty document, a
  non-JSON body and an **insufficient coverage** horizon — each produces **no
  value at all** and the adapter's own reason.
- Two behaviours worth naming: a **failed** attempt still spends the daily
  ceiling (it bounds *requests*, not successes), and the next day's cycle
  recovers and produces a full document.

**These faults are SIMULATED in process.** A real TLS handshake failure, a real
DNS failure, a real socket reset and redirect following on the wire are the
**live-transport set**, done for the ECB source in 3.7-L S2 and **still
outstanding for this one** — recorded, not implied.

### 14.4 C-11 — one genuine Z-6 record, disposable database only

`CBDC_REVIEW_OBSERVED=1 GOVUK_EVIDENCE_FILE=<outside the repo> bash
infra/scripts/review_stack.sh` — **80 passed, 0 failed, `RESULT: OK`** on one
disposable private-dev stack, through **real Nginx**, backend as **`cbdc_app`**,
the queue on **`cbdc_review_reader_observed`**, brought down with its volume at
the end.

The genuine half (§8g), opt-in and skipped entirely without the evidence path:
the stored response maps **253 → 253 admissible, 0 refused**; **one** item is
chosen, deliberately one whose title carries **U+2019**; it is `real`,
`quarantined`, on the **`retrieved`** basis, with an ISO 3166-2 subdivision; the
intake **admits it (201)**; it appears in the **observed** queue; its stored
**subject carries the subdivision**; **the stored name hashes to the provider's
own bytes** — compared as two SHA-256s **so no raw provider text is printed**;
it is stored `real`; a decision is recorded; P-5 holds three decisions; the item
is **still quarantined**; **no `ObservationEvent`**; **no `AuditLog` row**; and
**exactly one** genuine record was admitted (4 rows: 3 synthetic-shaped
fixtures + 1 genuine).

**No raw-data logging:** the run prints the `event_id`, the subdivision pattern
result and hash comparisons. The title is never echoed, and the evidence file is
never copied into the repository.

### 14.5 Full test evidence

| Suite | Result |
|---|---|
| `review_stack.sh` observed + pipeline + C-11 | **80 passed, 0 failed, `RESULT: OK`** |
| `services/ingestion` | **1800 passed** (+26: 6 mapper, 17 fault, 3 canonicalizer) |
| Backend `run-tests.mjs` unit | **2444 pass, 0 fail** (+10 for B1-A/B1-B) |
| `tsc --noEmit` | clean |
| Phase 1 `python -m pytest tests/` | **193 passed, 9 warnings** — the known pandas `pct_change` warnings, unchanged |
| `check_event_contracts.py` | conforms, envelope 4 valid + 19 invalid |
| `check_import_boundaries.py` | AD-6 B-3 import rules hold |

Three failures on the way, all **stale assertions of the pre-approval
behaviour** in the stack script, each fixed and disclosed: the payload-key check
expected three keys; §8f expected U+2019 to be *refused*; and one inline Node
check had a literal newline inside a regular expression (`split(/\n/)` through
two layers of quoting) and crashed rather than asserting — it now splits on
`String.fromCharCode(10)`.

### 14.6 Acceptance criteria, rechecked in full

| # | State |
|---|---|
| **C-1** default build mounts no GOV.UK path | **MET** — four controls now stand in front of it: the record's own flag pair, `REVIEW_REAL_INTAKE`, `REVIEW_OBSERVED`, and the mapper's `--confirm-real-intake` |
| **C-2** live privilege checks | **MET** — 125/125 `verify-db-roles.mjs`; both roles' refusals asserted live in the run |
| **C-3 / C-3a** V-M6, A-M8 | **MET at S2**, unchanged |
| **C-4** fault set T-1 to T-6, local injector | **NOW MET** — §14.3, 17 tests, classification from the adapter's own report |
| **C-5** ≤ 1 fetch/day in code | **MET**, and a failed attempt spends it too |
| **C-6** unrecognised key/division/date/shape is a reported fault | **MET** — 13 schema deviations plus the unmapped-division refusal |
| **C-7** no HTML parser, no ScrapeGraphAI | **MET** — asserted at source level on both modules |
| **C-8 / C-8a** egress, G-E8 both ways | **MET at S5** |
| **C-9** no displayed value | **MET** — no display path exists |
| **C-10** no knowledge write | **MET** — asserted at source level |
| **C-11** end to end on a **real item** through real Nginx | **NOW MET** — §14.4, a genuine Z-6 record, approval's effect a P-5 row plus one `SecurityEvent` in one transaction and nothing else |
| **C-12** suites green with `DATABASE_URL` set | **MET** — §12.4's 2434 + 38 run, now 2444 unit; ingestion 1800; Phase 1 193 |

**All twelve acceptance criteria are now met.** That is **not** a milestone exit:
an exit is the owner's to grant, on a record of its own, and the blockers below
are part of any such record.

### 14.7 Remaining blockers and risks

| # | State |
|---|---|
| **B-3** | **Release stays `[OPEN]`** (AD-12 §6.2). Asserted again: the approved genuine item is **still in P-4** and **no `ObservationEvent` exists** |
| **B-4** | **Display stays blocked** — **D-1**, **L-G1**, **L-G8** (the OGL attribution wording is still unread). A genuine record is now **stored**, which makes this the sharpest remaining limit: the project holds real GOV.UK text it may not show |
| **B-5** | **No knowledge write**; **Gate 2 authorizes none** (O-2) |
| **B-6** | **`ReviewRecord`/`ReviewerIdentity` still unsplit** — owner **D-5**, accepted |
| **B-7** | **No capacity or latency evidence**, and **none of this runs in CI**: every figure here is developer-machine evidence |
| **B-8** | **G-FLAKE1** still unidentified (§10.4) |
| **B-9** | **NEW. The backend's TypeScript canonicalizer is still ASCII-only.** Harmless today because the intake does not recompute the hash, and **a blocker for anything that would** (§14.2) |

**Risks:**

- **A genuine record is now in a database for the first time on this path** —
  a disposable one, destroyed with its volume, but the precedent is set. The
  only controls between that and a persistent environment are flags and the
  absence of an automatic submit path.
- **The mapper is still a human step** (B-2): there is no audit trail of what an
  operator chose to submit beyond the stored rows.
- **A retitled holiday arrives as a new item**, because the identity includes
  the title. Deliberate; it means a provider rename is reviewed twice.
- **The U+2019 decision widened a trust boundary.** The intake now accepts
  non-ASCII in one field. It is bounded to `bank_holiday.name`, the subset is
  exactly what the canonicalizer can hash, and announcement text is untouched —
  but it is a widening, and the text is stored and returned as plain text,
  never rendered as HTML (AD-4 §4).
- **`notes` and `bunting` are still discarded**, so "substitute day" is
  invisible to a reviewer.

**State:** **Gates 1 and 4 CLOSED**, **Gate 2 APPROVED and authorizing no
knowledge write**, Gate 3 two sources and two event types, every flag **off by
default**, D-24 defaults unchanged, **no provider request, no release, no
display, no knowledge write, no PR, no merge, no deployment.**

---

## 15. Review response, 7 December 2026 — the four critical findings

A `/review` of the finished S1–S6 work reported **four critical findings** and
thirteen informational ones. **The reviewer's own report is not in the
repository and could not be recovered**, so the four criticals below were
re-derived from their one-line summaries and **confirmed against the code with
evidence**; the informational list is this session's own, not the reviewer's,
and the original thirteen should be re-obtained before the next review is
treated as answered.

**C-1 to C-12 were previously reported as met. Two of them were not.** C-9 was
never asserted anywhere (finding 4), and C-3a's "both halves in one change" was
a procedure with nothing enforcing it (finding 3). Both are now enforced in
code and asserted by tests.

### 15.1 Finding 1 — a provider request could be started by accident

`infra/compose.govuk-fetch.yaml` declared `govuk-fetch` and `govuk-head` as
ordinary services, so **`docker compose -f … -f … up` started BOTH**, and
nothing refused a permission already spent: **Z-6 and G-TS1 are spent**, and
either script would have made a second request under a grant covering one.

Two independent guards now:

* **a Compose profile.** Both services carry `profiles: [govuk-request]`, so an
  `up` on the two files starts only `egress-proxy` and `egress-check`. Measured:
  `docker compose … config --services` lists two services without the profile
  and four with it.
* **a named-permission interlock.** `infra/govuk_fetch/permission.py` holds the
  spent set (`Z-6`, `G-TS1`) and refuses an unset, blank or spent
  `GOVUK_REQUEST_PERMISSION` with exit 2, before any socket exists. Both scripts
  call it as the first statement of `main()`, and the permission is recorded on
  the evidence record. The overlay also requires the variable with `:?`, so an
  accidental run fails at interpolation.

Four tests in `infra/scripts/tests/test_compose_govuk_egress.py`.

### 15.2 Finding 2 — the generated envelopes violated the normative contract

Validating a **generated** envelope with the project's own checker
(`infra/scripts/check_event_contracts.py --instance envelope`) returned:

```
FAIL schema: payload: Additional properties are not allowed ('subdivision' was unexpected)
FAIL schema: source/gate3_decision_ref: … is not of type 'string'
```

* **`payload.subdivision`.** B1-A was applied to the producer and to
  `services/backend/src/review/validate.ts` but **not to
  `contracts/events/event-envelope.v1.schema.json`**, whose `bank_holiday`
  payload is `additionalProperties: false` over `{country, date, name}`. The
  optional field is now in the normative schema as the **same closed list** of
  `GB-EAW`, `GB-SCT`, `GB-NIR`. This finishes approved B1-A; it adds nothing the
  owner did not approve.
* **`source.gate3_decision_ref`.** The producer emitted `{ref, status}` and the
  review intake **required** that object. Both the normative schema and
  `services/backend/src/observations/envelope.ts` — the observation envelope
  contract the **ECB real path already uses** — require a **string** on a `real`
  envelope. The review intake was the outlier, and it is now a string. The
  decision's **active status** is the registry's own and is asserted in
  `govuk_intake.gate3_ref()` before an envelope exists; it was never a fact that
  boundary could verify from the wire. **This narrows no other check**: the
  intake still requires the literal reference, the literal source id, transport
  and URL, and `bank_holiday` alone.

The generated envelope now conforms. **The gap that let this ship is closed**:
`infra/scripts/tests/test_govuk_envelope_conformance.py` runs the real producer
and validates every envelope with the project's own checker, so a producer
change that leaves the contract behind fails. Nothing had ever validated a
generated envelope — only hand-written fixtures and the TypeScript intake.

### 15.3 Finding 3 — the migration and the privileges were not enforced together

`20261206120000_phase36l_review_provenance_views` widens the `provenanceClass`
CHECK to admit `'real'`, and **its own comment says the privilege half "must be
applied in the same step"** — but `prisma migrate deploy` without
`infra/scripts/db-roles.sql` leaves `cbdc_app` holding `SELECT` on the base
table while the database now accepts a real row. C-3a was a procedure
(A-M8-1 to A-M8-3) with nothing enforcing it, and forgetting one command gives
**a real row in an unisolated table**.

`assertObservedIsolation` now runs at startup when `REVIEW_REAL_INTAKE=on`: on
`cbdc_app`'s own connection, reading `"QuarantinedEvent"` **and**
`"QuarantinedEventObserved"` must both be **refused** (SQLSTATE 42501). Anything
other than a privilege refusal is rethrown as itself, and a success means the
grants are not applied, so the process **exits 1** with the three-step AD-8
§8.3.1 recovery in the message. It is two bare `SELECT 1 … LIMIT 1` reads: **no
grant, revoke, create or alter.**

The existing source-level guard that forbids raw SQL naming the base table was
**not weakened to let it through** — it was given one named exception for this
probe, asserted by text, with its own three tests.

### 15.4 Finding 4 — the observed queue served real GOV.UK content

`GET /api/rt/v1/review/queue` returned `entry.envelope` **verbatim for both
families**, so a real item's `payload.name` — the provider's own text — left the
process over HTTP. The registry record for this source says
`redistribution.permitted: false`, the authorization's **first bound** is "no
display", and **C-9 required it asserted: nothing asserted it.**

The payload is now **withheld on the observed family** (`payload: null` plus a
`payload_withheld` reason) while every provenance marker — source, class,
timestamps, validation, `usage` — and `payload_sha256` are still served, which
is how C-11's own evidence identified the item. **The synthetic family is byte
for byte unchanged**, asserted. Three tests, including one that scans the whole
serialized response for every payload value.

**This is the one change that narrows what a reviewer can see, and it needs
ratification**: a reviewer now decides on provenance, shape and content
identity, not on the content itself. The alternative — serving real provider
text — contradicts a granted bound, so the conservative side was taken.

### 15.5 Evidence

| Suite | Result |
|---|---|
| `services/backend` `node scripts/run-tests.mjs` | **2450 pass, 0 fail**; integration **SKIPPED, no `DATABASE_URL`** |
| `npx tsc --noEmit` (backend) | clean |
| `services/ingestion` `python -m pytest -q` | **1800 passed** |
| `infra/scripts` `python -m pytest -q` | **707 passed** |
| Phase 1 `python -m pytest tests/` | **193 passed, 9 warnings** |
| `python infra/scripts/check_event_contracts.py` | conforms: envelope 4 valid + 19 invalid, and the three other kinds |
| `--instance envelope` on a generated envelope | **conforms** (it did not, before) |
| import boundaries (`tests/test_boundary.py`) | hold |

**Not run:** the backend **integration** suite (no database available here —
the project's own pre-push rule, so it must not be reported as passing), the
live privilege checks (`verify-db-roles.mjs`, `smoke-m8-review-queue.mjs`),
`infra/scripts/review_stack.sh`, and the Compose egress evidence runs. **C-2,
C-3, C-3a, C-8, C-8a and C-11 therefore have no new live evidence**, and their
earlier evidence predates these changes.

### 15.6 Informational findings, this session's own

| # | Finding |
|---|---|
| **I-1** | **The ≤1 request/day ceiling is per process.** `requests_today` is adapter state, so a restart resets it: it bounds one long-lived adapter, not a loop of short-lived ones. Nothing schedules the adapter and the named permission is the real bound today, but **C-5 should not be read as a durable ceiling**. A durable counter is a store decision, not taken here. Recorded in the adapter's docstring. |
| **I-2** | The adapter's docstring claimed the envelope schema was "deliberately NOT widened" for `retrieved`. It **was** widened, scoped to this one `source_id`. Corrected. |
| **I-3** | The fetch overlay's header still said "there is still no adapter (S4 deferred under F-2(c))". S4 exists. Corrected, with the point that matters kept: nothing in that file loads it. |
| **I-4** | **"No non-character" is inaccurate** in both `_admissible_text` and `unicodeText`: both reject U+FFFE/U+FFFF only, not U+FDD0–U+FDEF or the other plane non-characters. The two implementations **agree with each other**, and RFC 8785 encodes them, so no hash or compatibility defect follows — but the comment overstates the rule. Widening the admissible set is a contract change; **not made**. |
| **I-5** | `govuk_intake.main()` prints real provider text to stdout. It is a hand-run CLI behind `--confirm-real-intake`, but **`redistribution.permitted: false`**, so its output must not be committed, pasted into a document or logged. No code change; stated so it is not forgotten. |
| **I-6** | The registry record carries `plausibility.max_relative_jump: 0.2` with empty `ranges` — meaningless for a bank holiday and read by nothing on this path. Dead configuration, left alone. |
| **I-7** | `payload_sha256` covers the payload including `subdivision`, so B1-A changed the hash of a subdivision-carrying payload while `event_id` (keyed on `division|date|title`) did not move. Intended and already recorded in §14; noted because the two identities now disagree in what they cover. |
| **I-8** | The queue's two reads are not one transaction (§3's stale-row-then-409), and on the observed family they are on **two different connections**. Already a carried limitation; unchanged. |

**The reviewer's thirteen informational findings are not these.** They were not
recoverable from the repository and should be re-obtained.

---

## 16. Review response, round 2 — the 13 informational findings, and live evidence

The owner supplied the original `/review`'s **13 informational findings** on
7 December 2026, and **ratified** the two decisions §15 left open: Critical 2's
contract-aligned `gate3_decision_ref` **string** and Critical 4's API
**redaction** as an **L-G1 safeguard**. The ratification carries a condition
that is recorded here as a standing constraint:

> **No content-level human review may be claimed while the content is hidden.**
> §15.4's redaction means a reviewer sees provenance, shape and content
> identity. **C-11 and S6 are a pipeline and authorization demonstration, not
> evidence that a human judged the content.** Any later record that claims
> content-level review must first resolve **D-1** and lift **L-G1**.

**This round also produced the live evidence §15.5 could not**, on the existing
`cbdc-36l-private-dev` target.

### 16.1 Finding by finding

| # | Finding | Status |
|---|---|---|
| **1** | Unbounded SQL queue and decided-set reads | **FIXED** |
| **2** | `REAL_INTAKE` enabled without `REVIEW_OBSERVED` | **FIXED** |
| **3** | Nonpersistent daily ceiling and clock rollback | **rollback FIXED; nonpersistence RECORDED, not fixed** |
| **4** | JSON nesting / duplicate-key validation weaknesses | **FIXED** |
| **5** | Adapter suspension incorrectly reports running | **CONFIRMED, needs an owner decision** |
| **6** | Python/TypeScript canonicalizer mismatch, missing Unicode vectors | **bound ASSERTED; B-9 stays open** |
| **7** | False-positive `grep` assertions | **FIXED** |
| **8** | Environment-overridable GOV.UK egress allowlist | **FIXED, both instances** |
| **9** | Tautological ECB egress assertion | **FIXED** |
| **10** | Unbounded `--retrieved-at-ms` | **FIXED** |
| **11** | Missing Gate 3 silently swallowed; repeated registry loads | **FIXED** |
| **12** | `REVIEW_REAL_INTAKE` configuration typo | **FIXED (a doc comment)** |
| **13** | Stale contract and implementation documentation | **FIXED** |

**Finding 1.** `queue()` read the provenance view with **no `LIMIT` at all** and
built the decided set from **every `ReviewRecord` ever written**, so one request
grew without bound as two append-only tables grew. A single bounded query cannot
replace it: for the observed family `ReviewRecord` is on a **different
connection**, so there is no join to push down, and the documented
"filter after the page, so a page is not silently short" property depends on the
filter being applied late. The view is now **paged** (`LIMIT`/`OFFSET`, page
size = the route's validated `limit`, at most `QUEUE_PASS_CAP = 20` passes) and
each pass asks about **only the ids in its own page** (`where ... in`). Both
reads are bounded and the property is kept. The recorded shortcut: a page is
short only if more than 20 × limit of the **oldest** items are all decided.

**Finding 2.** A real envelope is quarantined with `provenanceClass: 'real'`, so
the row lands in the **observed** family, readable only by
`cbdc_review_reader_observed`. `REVIEW_REAL_INTAKE=on` with `REVIEW_OBSERVED=off`
was accepted, and the store would read the **synthetic** view — the item
accepted and then **invisible and unreviewable**. The configuration is now
refused at start-up. One pre-existing test asserted exactly that combination as
valid and has been updated, deliberately and visibly.

**Finding 3, in two halves.** The **clock rollback is fixed**: the counter reset
on `self._request_day != now.date()`, so a clock that went **backwards** — an
NTP step, a container clock, a reused test clock — bought another request on a
day whose ceiling was already spent. It now resets only when the day
**advances**. The **nonpersistence is not fixed and is recorded as a
limitation**: `requests_today` is adapter state, so it bounds one long-lived
adapter and not a loop of short-lived ones. A durable counter is a store
decision nobody has taken, and nothing schedules this adapter; **the named
permission (§15.1) is what actually bounds requests today.** **C-5 must not be
read as a durable ceiling.**

**Finding 4.** `json.loads` keeps the **last** of a duplicated key, so
`{"scotland": …, "scotland": …}` parsed silently and the strict key-set checks
could not see it; a duplicate is now `duplicate_json_key`. And CPython's decoder
**recurses**, so a deeply nested body raised `RecursionError` **past** the
handlers instead of being refused; it is now `body_too_deeply_nested`.

**Finding 5 — confirmed, and it needs a decision.** `suspend()` records
`suspended_reason` and `_produce` returns nothing, but the state machine stays
`running`, so a suspended source reports healthy. **The same is true of the ECB
adapter**, which is 3.3-L's evidenced behaviour. Every available fix is outside
this authorization: a transition to `degraded` moves what the internal status
machine reports, and §5 excludes **any change to `SourceStatus`**; a new
"suspended" state is **AD-9** work, and 3.3-L's **N-5** already records that
AD-9 has no display state for "closed, not failing". `suspended_reason` is
exposed, so an operator reading the adapter object has the truth. **Presented,
not guessed at.**

**Finding 6 — the bound is now asserted rather than assumed.** The Python P-9
canonicalizer is RFC 8785 over full Unicode; the TypeScript one is
**printable ASCII**. This is blocker **B-9** and it stays open. What is new is
that the safety argument is tested: the review intake **does not recompute**
`payload_sha256` (**L-6**), AD-6 B-3's import boundary keeps `src/review/` away
from `src/observations/canonical.ts` (already asserted), and the canonicalizer
**throws** on the provider's own U+2019 rather than producing a different digest
— so the failure mode is fail-closed, not silent disagreement. **The missing
cross-language Unicode vectors are NOT added**: a committed vector must be
reproduced by both languages, so adding one would require fixing the TypeScript
canonicalizer, which is a change to a shared contract component with no
authorization. **Unresolved decision.**

**Finding 7.** The import-surface scan reads **import lines**, so a dynamic
import was invisible to it and the whole assertion could pass vacuously —
`govuk_intake.py` itself used `__import__("sys")` twice. Those are now a plain
`import sys`, and `__import__`, `importlib`, `exec(` and `eval(` are forbidden
in both modules, so the scan means what it says. Finding 9's assertion is the
same class and is fixed with it.

**Findings 8 and 9 together.** The proxy's allowlist was
`"${GOVUK_EGRESS_ALLOW:-www.gov.uk}"`, so **an environment variable could change
the one host the proxy admits** — the control §3.5.1's whole evidence rests on.
It also made the test tautological: `assert "www.gov.uk" in command[...]` matched
the **default inside the string** whatever the variable was set to. Both hosts
are now **literals**, the assertion is **exact equality**, and a new test
forbids `$` in either allowlist. **The ECB file carried the identical defect and
is fixed with it**; `docker compose config` was diffed before and after on both
files and the rendered configuration is **byte-identical**, so 3.3-L's egress
records stay valid for exactly the configuration they were taken on.

**Finding 10.** `--retrieved-at-ms` was `type=int`, so a typo or a
seconds/milliseconds mix-up produced an envelope whose **four** timestamps all
named 1970 or the year 50000 — and because all four are the same instant, AD-4
§5's ordering rule could not catch it. It is now bounded to
`[2026-01-01, now + 24 h]`.

**Finding 11.** `gate3_ref()` raised `NotAdmissible`, which `envelopes_for`
catches **per item**, so a **withdrawn or missing Gate 3 decision** came out as
253 identical per-item refusals and **exit 0** rather than a stopped run. It is
now `SourceNotApproved`, a distinct type `envelopes_for` does not catch, and a
test asserts it is **not** a subclass of the per-item type. The same two
functions were called **per observation**, loading and re-validating the registry
**506 times** for one real document; they are resolved **once** per run, asserted
at 2 loads.

**Finding 12.** `config.ts`'s doc comment said `REVIEW_REVIEW_REAL_INTAKE`. The
code was always correct; the comment is the thing an operator reads.

**Finding 13.** `port.ts` still said the envelope "is returned verbatim", which
§15.4 made false; the adapter docstring claimed the envelope schema was not
widened for `retrieved`, which was false; the fetch overlay still said S4 was
deferred; and a test named "the adapter module" reads the intake module. All
corrected.

### 16.2 Live evidence, on `cbdc-36l-private-dev`

Container `cbdc-36l-private-dev-postgres`, `127.0.0.1:55435`, PostgreSQL 18,
the S2 migration and the S2 `db-roles.sql` already applied.

| Check | Result |
|---|---|
| `verify-db-roles.mjs`, all three roles | **125/125, `RESULT: OK`** |
| `smoke-m8-review-queue.mjs` | **13/13, `RESULT: OK`** — re-run **after** finding 1's rewrite |
| backend `run-tests.mjs` with `DATABASE_URL` | **2456 unit + 38 integration, 0 fail, 0 skipped** |
| `npx tsc --noEmit` | clean |
| ingestion `python -m pytest -q` | **1812 passed** |
| `infra/scripts` `python -m pytest -q` | **708 passed** |
| Phase 1 `python -m pytest tests/` | **193 passed, 9 warnings** |
| `check_event_contracts.py` | conforms; a generated envelope conforms |
| GOV.UK egress check | **26/26, `RESULT: OK`** |
| ECB egress check (**G-E8**'s other half) | **26/26, `RESULT: OK`** |
| ECB `egress-check-service` (3.7-L S3) | **27/27, `RESULT: OK`** |
| `docker compose config` diff, both egress files | **byte-identical** before and after |
| `review_stack.sh` synthetic | **49 passed, 0 failed, `RESULT: OK`** |
| `review_stack.sh` `CBDC_REVIEW_OBSERVED=1` | **67 passed, 0 failed, `RESULT: OK`** |

### 16.2.1 Two defects the harness itself had, found by running it

**Neither was in the reviewer's list; both were found by actually running the
observed stack, which §15 had not done.**

1. **`review_stack.sh` exited 0 after stopping early.** `set -e` aborted the run
   at section 8e and the process still exited **0**, because the `EXIT` trap's
   own last command (`rm -rf`) succeeded and **replaced the failing status**. A
   harness that stops early and reports success is worse than no harness. The
   trap now captures `$?` first and re-raises it, and a run that never reaches
   its summary prints `RESULT: FAIL` and exits non-zero in its own right.
2. **`RETRIEVED_MS` was a year wrong.** It read `1765032703000`, which is
   **2025**-12-06T14:51:43Z — the same clock time one year before Z-6's actual
   instant — and the §14 pipeline evidence was taken with it, because **nothing
   bounded the value**. Finding 10's new bound refused it, which is how it
   surfaced. It is now `1796568703000`, **2026**-12-06T14:51:43Z.

**And one in this session's own first attempt, recorded because it is finding
7's exact class.** The four new L-G1 checks were first inserted into the
**synthetic** section, which observed mode skips, so they **never ran** while
the run still reported `RESULT: OK` at 63 checks. They are now in section 8a and
the count is **67** — four more than before, which is how it is known they
executed. A check that does not run is indistinguishable from a check that
passes, unless the count is read.

**The L-G1 safeguard is now verified LIVE, through real Nginx**, on the observed
family:

```
[PASS] the real payload is WITHHELD from the response
[PASS] and the response says why
[PASS] the content is still identified by its hash
[PASS] no stored payload value appears anywhere in the served response
```

The last of those scans the **whole serialized response** for every payload
value of the stored row, excluding only what `subject` legitimately carries.

**How the role connections were made, stated because it qualifies the
evidence.** The five role secrets are held in files **outside the repository**
and were not available to this session, so each role was driven as
`?options=-c role=<role>` from the owner connection. PostgreSQL evaluates
privileges for the `SET ROLE` target, and none of the three target roles is a
superuser, so **every privilege result is the same result**. What this does
**not** exercise is that each role's **password and login** work — that half
rests on the 6 December apply evidence, unchanged since.

**One number differs from an earlier record and the earlier one was a
projection:** C-8a anticipated counts of 25 and 26; both instances measure
**26/26**.

**The integration count is 38, not the 115 of the apply evidence.** Those extra
suites need fixture connections this session could not reproduce without the
role secrets; several of them `TRUNCATE "ObservationEvent"`, which `cbdc_app` is
**correctly denied**, so they are meant for an owner-level fixture connection.

### 16.3 C-1 to C-12, reassessed against evidence

| # | Verdict |
|---|---|
| **C-1** | **MET.** Default off asserted; `selected_records(allow_real=False)` fails closed |
| **C-2** | **MET, LIVE.** 125/125 and 13/13, including every 3.6-S behaviour and `cbdc_retention` granted nothing |
| **C-3** | **MET**, on the 6 December capture. **Not re-taken here**, and M-4 is applied, so it cannot be |
| **C-3a** | **MET, and now ENFORCED** rather than procedural — §15.3's start-up assertion. `verify-db-roles.mjs` green **125/125** on the applied state |
| **C-4** | **MET.** 17 fault tests, every classification read from the adapter's own report |
| **C-5** | **MET AS WRITTEN, with a correction**: the ceiling is **in code** and the **rollback hole is closed**, but it is **per process, not durable** (finding 3). Do not read it as a durable ceiling |
| **C-6** | **MET, and stronger**: duplicate keys and nesting now refuse too (finding 4) |
| **C-7** | **MET, and now meaningful**: the scan could previously be defeated by a dynamic import (finding 7) |
| **C-8** | **MET, LIVE.** 26/26 |
| **C-8a** | **MET, LIVE, both ways.** 26/26 and 26/26, each naming its instance |
| **C-9** | **MET, and now LIVE.** It was **NOT** met when first reported (§15.4). Three unit tests plus **four checks through real Nginx** on the observed family, the last scanning the whole serialized response |
| **C-10** | **MET**, at source level, now undefeatable by a dynamic import |
| **C-11** | **MET as a pipeline and authorization demonstration ONLY, LIVE at 67/67.** Under the ratified L-G1 safeguard it is **NOT** evidence of content-level human review. **8g, the genuine Z-6 record, did NOT run here**: it needs `GOVUK_EVIDENCE_FILE` naming the response in local secure storage outside the repository, which this session did not have. Its evidence remains §14's, taken at the wrong `RETRIEVED_MS` — **it should be re-run** |
| **C-12** | **MET, LIVE.** See §16.2. The backend integration suite ran with a database and is **not** reported as skipped |

### 16.4 Unresolved decisions

1. **Finding 5** — a suspended adapter reports `running`, in **both** adapters.
   Every fix touches `SourceStatus` (§5 excludes it) or AD-9 (**N-5**).
2. **Finding 6 / B-9** — the TypeScript canonicalizer stays ASCII-only and the
   cross-language Unicode vectors stay unwritten. Fail-closed and unreachable on
   this path, asserted; **not** resolved.
3. **Finding 3's nonpersistence** — a durable daily ceiling needs a store.
4. **D-1** stays unresolved, so **L-G1** stays in force and **no content-level
   review may be claimed**.
5. **D-20 is NOT satisfied**: the owner is the sole reviewer throughout.

---

## 17. Review response, round 3 — C-11 on the genuine record, the guard's negative control, and the three remaining findings

### 17.1 C-11 §8g, on the secured Z-6 evidence

§16 left this unrun: it needs `GOVUK_EVIDENCE_FILE` naming the recorded
response in local secure storage, which that session did not have. **It has now
been run.**

The file was located outside the repository and **verified against its recorded
digests before use** — not assumed:

| Property | Value |
|---|---|
| File SHA-256 | `252acdb2a27e0eaa06ec6236458a4f86f2030691bce6398e222c6ce05bd58db8` — **matches** the committed metadata |
| Body SHA-256 | `d699abfad684b428392302cd9f3fd32f3550ff11ede9e6870954e5ea9046dd2c` — **matches** |
| Bytes, status, truncated | **20 070**, **200**, **false** |
| `run_at` | **2026-12-06T14:51:43.193954+00:00** |

§8g reads `run_at` **from the evidence file itself**, so it was never affected by
§16.2.1's wrong `RETRIEVED_MS` constant — that constant drives §8e's synthetic
pipeline only.

`CBDC_REVIEW_OBSERVED=1 GOVUK_EVIDENCE_FILE=… bash infra/scripts/review_stack.sh`:
**84 passed, 0 failed, `RESULT: OK`** (67 → 84). **253 observations, 253
admissible, 0 refused.** One genuine item admitted end to end through real
Nginx, backend as `cbdc_app`, the observed family on
`cbdc_review_reader_observed`: real, quarantined, `retrieved` basis, carrying an
ISO 3166-2 subdivision and the provider's own U+2019, **its stored name hashing
to the provider's own bytes**, its subject carrying the subdivision, a decision
recorded, **still quarantined afterwards**, **no `ObservationEvent`**, **no
`AuditLog` row**, and **exactly one** genuine record admitted.

**No provider request was made.** The response was read offline; Z-6 and G-TS1
stay spent and §15.1's interlock refuses them by name. **No provider text was
printed**: the name is compared as SHA-256s.

**This also confirms §15.4's redaction did not break the genuine path**, because
the byte-identity check reads the stored row over SQL, not the API.

### 17.2 Critical 3's guard, with a discriminating negative control

§16 recorded the honest gap: the start-up guard had **no live negative
control** — it had never been run against a database with the migration applied
and the grants missing. `infra/scripts/isolation_guard_check.sh` now does it,
**on its own disposable database, never the persistent private-dev one**:

| Case | Expected | Result |
|---|---|---|
| migration applied, `db-roles.sql` **not** applied | refuse, naming the base table | **PASS** — `this connection can read "QuarantinedEvent"`, exit 1 |
| **both applied** (the positive control) | **start** | **PASS** — `Backend listening` |
| both applied, then `SELECT` on the observed view granted back to `cbdc_app` | refuse, naming the **view** | **PASS** — `this connection can read "QuarantinedEventObserved"`, exit 1 |

**5 passed, 0 failed, `RESULT: OK`.** The middle case is what makes the other
two evidence: the same flags and the same code start cleanly once the privilege
half is in place, so the guard **discriminates** rather than always refusing.
The third proves **both** relations are checked, so a half-applied privilege set
is caught too.

The unsafe state was confirmed before the first attempt, not assumed: the CHECK
read `ARRAY['synthetic','real']`, the base table and the observed view were both
**readable**, and **none** of the five roles existed.

The script creates its own container, port, volume, role secrets and token file
and removes all of them on exit; it carries §16.2.1's trap fix, so a run that
stops early fails rather than exiting 0. **The persistent private-dev target was
re-verified afterwards at 125/125 `RESULT: OK` and no container was left
behind.** One honest detail: on the disposable database `verify-db-roles.mjs`
gives **124/125**, the single failure being `INSERT Session` with **SQLSTATE
23503** — a foreign-key violation on an empty database, not a privilege denial.

### 17.3 The three remaining findings

**Finding 3's nonpersistence — FIXED, by reusing the approved mechanism.** The
ECB adapter already has a durable ceiling: `infra/ecb_fetch/ceiling_ledger.py`,
injected as a seam because this package writes no file, written **atomically
before each request** so a crash still spends it. C-5's own wording is *"as
3.3-L's D-G3-7 ceiling is"*, and 3.3-L's **is** ledger-backed, so the GOV.UK
adapter now takes the same seam and its own file. `ledger=None` keeps today's
behaviour, so **no default changed** and every existing test is untouched. The
only change to the shared module is an **optional `label`** whose default leaves
every existing message byte-for-byte unchanged.

Proved, not asserted: a new adapter constructed from the same ledger file on the
same day **holds the ceiling and makes no request**; without a ledger it does
**not**, pinned so the limitation cannot drift; the counter is on disk **before**
the request, so a crash mid-request is still spent; an unwritable ledger
**refuses at construction**; and a refusal names **GOV.UK**, with the ECB
default unchanged.

**It is presented as X-2 for ratification** in
`PHASE3_36L_PARTIAL_EXIT.md`, because it is the one change in three rounds that
could be read as exceeding the authorization. **If the owner reads it that way,
revert it and restore the gap as an open limitation.** The residual either way
is **L-3**: the ledger has 3.3-L's own recorded shortcut — **no file lock** — so
concurrent or scheduled use needs an exclusive lock first.

**Finding 5, suspension — DEFERRED, with an activation restriction.** Confirmed,
and **present in the ECB adapter too**, so it is not specific to this source.
Every fix is outside this authorization: a transition to `degraded` moves what
the internal status machine reports, which §5 excludes, and a new `suspended`
state is **AD-9** work that 3.3-L's **N-5** already records as missing. What
bounds it: `adapter.state` has **no wire, response or display surface** in this
slice — `service.py` logs it once at start-up and `SourceStatus` is a separate
`SourcePipeline` construct — and `suspended_reason` plus the
`deferred_suspended` counter carry the truth. **Activation restriction:
`adapter.state` must not be used as a health signal for this source.** A test
now **pins** the behaviour, so a later change makes the limitation be re-read
rather than silently resolved.

**Finding 6, B-9 — DEFERRED, with the restriction now enforced structurally.**
The cross-language Unicode vectors stay unwritten: a committed vector must be
reproduced by **both** languages, so writing one requires fixing the TypeScript
canonicalizer — a change to a shared contract component with no authorization.
**Activation restriction: nothing on the review path may recompute a payload
hash until B-9 is resolved**, and that is now asserted at source level rather
than written down — no review module may name `observations/canonical`,
`canonicalize` or `rfc8785`, nor hash a payload field, and the intake must keep
validating the hash's **shape** while taking the producer's value.

**One note on that test, recorded because it is finding 7's exact class.** Its
first version was a whole-file substring scan and **failed on a comment** in
`validate.ts` that discusses the canonicalizer. It now strips comments first
**and asserts that stripping left enough code to scan**, because a scan over an
empty string passes vacuously.

### 17.4 Evidence, round 3

| Suite | Result |
|---|---|
| `review_stack.sh` observed **with §8g** | **84 passed, 0 failed, `RESULT: OK`** |
| `isolation_guard_check.sh` | **5 passed, 0 failed, `RESULT: OK`** |
| `verify-db-roles.mjs` (private-dev, after) | **125/125, `RESULT: OK`** |
| backend `run-tests.mjs`, live `DATABASE_URL` | **2458 unit + 38 integration, 0 fail, 0 skipped** |
| `npx tsc --noEmit` | clean |
| ingestion | **1818 passed** |
| `infra/scripts` | **708 passed** |
| Phase 1 | **193 passed, 9 warnings** |
| `check_event_contracts.py` | conforms |

**Not run in round 3:** nothing in CI (**L-12**), and no real network fault.

### 17.5 C-1 to C-12, final

**The authoritative table is `PHASE3_36L_PARTIAL_EXIT.md` §3.** Three verdicts
changed in round 3, and each change is a strengthening rather than a
re-reading:

* **C-3a** was *met and enforced*; it is now **met, enforced and
  discriminating** — the guard has a positive control, so it is not a constant.
* **C-5** was *met as written, with the ceiling not durable*; the ceiling is now
  **durable with a ledger configured**, subject to **X-2**'s ratification and
  **L-3**'s no-lock residual.
* **C-11** was *met, with §8g unrun*; **§8g has now run on the genuine Z-6
  record**. It remains **a pipeline and authorization demonstration ONLY**: the
  payload is withheld, so **no content-level human review is claimed**.

**All twelve are met, which is not an exit.** The exit is **X-1** in
`PHASE3_36L_PARTIAL_EXIT.md`, and it is **UNDECIDED**. The author does not
approve it.

---

## 18. 3.6-L-partial is CLOSED — the owner's grant of 7 December 2026

**X-1 and X-2 are both APPROVED**, under **D-26**, **expressly accepting
limitations L-1 to L-13**. `PHASE3_36L_PARTIAL_EXIT.md` is **v1.1 GRANTED** and
**3.6-L-partial is REACHED and CLOSED TO NEW FEATURES**.

**X-2: the durable ledger is RETAINED**, with an **operating prohibition** that
is now a term of the grant and is recorded at **L-3**:

> **Concurrent or scheduled fetching is PROHIBITED** until an exclusive lock
> exists that fails closed on a held lock. One hand-run process at a time, as
> `run_single_fetch.py` is.

**That prohibition is recorded where an implementer meets it**, not only in a
document: it is in the adapter's own module docstring, and two tests assert it.

**The second of those tests found that the prohibition's stated basis was
wrong, and the truth is stronger.** §17.3 said "nothing in the service
schedules this adapter". The service's tick loop **is** a scheduler —
`_tick_adapters` calls `produce()` on every started adapter once a cycle — so
the claim held only by accident of wording. What actually holds is a **refusal**:
`_start_adapters` raises `RegistryInvalid` on **every non-synthetic record**, a
start-up failure whose message names 3.6-L-partial, so selecting this source can
never put it on that loop. **That refusal is the control behind X-2's
prohibition**, and the test now asserts *it*, so the prohibition's basis fails
loudly if the refusal is ever relaxed. The first version of that test — a scan
for the string `govuk` across the package — was a **false negative**: it failed
on `service.py` and `settings.py`, which name the source for selection and
refusal, and would have been "fixed" by excluding exactly the file that
mattered.

**Full 3.6-L is NOT reached** (**Z-10 / D-11**). What remains, which
authorizations it needs and which dependencies are not Phase 3's to resolve are
in **`docs/PHASE3_36L_COMPLETION_PLAN.md`**. The single hard blocker, stated
plainly: **Gate 2 is APPROVED but its O-2 authorizes no implementation**, so a
knowledge write still needs **its own authorization, which does not exist**.

### 18.1 Targeted evidence for the grant's changes

Only the changed code was re-tested; §§16–17's figures stand for everything else.

| Check | Result |
|---|---|
| `test_govuk_adapter.py` | **44 passed** |
| `govuk` + boundary + ECB adapter + service suites | **225 passed** |

**No change to behaviour** was made in this step: the docstring carries the
prohibition and the two tests assert it. No full-suite rerun was taken, by the
owner's instruction, and §§16–17's figures are reused as the evidence for
everything else.
