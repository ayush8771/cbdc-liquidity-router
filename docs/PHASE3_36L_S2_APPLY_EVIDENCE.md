# S2 applied to `cbdc-36l-private-dev` — evidence

**Status: `[APPLIED and VERIFIED on the new isolated private-dev target.
125/125 live. S3 remains BLOCKED and needs its own authorization.]` v1.0,
6 December 2026.** Branch `feature/phase3-target-b`. Under **D-26**: **no
independent human review exists, and D-20 is NOT satisfied.**

**Owner grants of 6 December 2026:** **Y-1 to Y-7** with all documented
safeguards, plus the instruction to **leave `cbdc-router` entirely alone** and
stand up a **new, isolated, persistent** target instead.

**`cbdc-router` was not touched.** Its container, database, volume
(`cbdc-router_pgdata`) and credentials are unchanged; nothing connected to it,
and no statement ran against it. The other three leftover databases
(`cbdc-p3s-5d552b92`, `cbdc-p3s-70f786a1`, `cbdc-a1b-pg`) and the native
`postgresql-x64-18` service were likewise untouched.

**No S3, no GOV.UK fetch, no display, no knowledge write, no PR, no merge, no
deployment.** **T-7 untouched. L-G1's display block holds.**

## 1. The target, identified

| Field | Value |
|---|---|
| **Container** | `cbdc-36l-private-dev-postgres`, id `80c0f64caa9e` |
| **Image** | `postgres:18.6-bookworm` — the project's own pinned image |
| **Volume** | `cbdc-36l-private-dev_pgdata` — **persistent**, created for this target |
| **Bind** | **`127.0.0.1:55435` → 5432.** Loopback only: nothing is exposed (**D-16**) |
| **Databases** | `cbdc` (the target) and `cbdc_test` (for the integration suite) |
| **Owner role** | `cbdc` |
| **Credentials** | **Five fresh local secrets, generated with `openssl rand -hex 24`, held as files outside the repository.** None is committed, none appears in this document, none was passed on a command line into the database, and none reaches `docker inspect` |

**`PGDATA` note, recorded because it cost a container.** PostgreSQL 18 images
keep their data under **`/var/lib/postgresql`**, not `/var/lib/postgresql/data`;
the first attempt mounted the latter and the image **refused to start**. The
mount matches `infra/compose.yaml:43`, which already documents this.

## 2. The runbook, as executed

| Step | What ran | Result |
|---|---|---|
| **1** | Volume and container created; `pg_isready` | **ready in 1 s** |
| **2** | Migrations **1 to 9 only** — the tenth was held aside — then the **pre-S2** `db-roles.sql` and the **pre-S2** `apply-db-roles.mjs`, both taken from `a500182^` | **31 role statements applied** |
| **3** | **Y-3's pre-check**: the **pre-S2** `verify-db-roles.mjs` on that state | **107/107, `RESULT: OK`** |
| **4** | **B-1 backup**, `pg_dump --format=custom --no-owner --no-privileges`, exactly R-5's command | **42 084 bytes**, SHA-256 **`906998690366935136f75e9de4dca4f594d778977ae0cb1a27c70f0f045090fd`** |
| **5** | **S2, as ONE operation (Y-4)**: `prisma migrate deploy` applying `20261206120000_phase36l_review_provenance_views`, then **immediately** `apply-db-roles.mjs` with the S2 `db-roles.sql` | migration applied; **35 role statements applied**. **Nothing ran the review queue in between** — no application service existed at any point |
| **6** | **Y-1's gate: live privilege verification with BOTH reader URLs** | **125/125, `RESULT: OK`**, including **20 `R-Q` lines** |
| **7** | Backend suite against this target (**Z-8**) | **2406 unit + 115 integration, 0 fail, 0 skipped** |

**Step 2 is why this is real evidence rather than a fresh-database rehearsal.**
The target was first brought to the **pre-S2** state — nine migrations and the
pre-S2 privilege set, from git — so step 5 exercised the **actual upgrade
path**, including **M-3 replacing a CHECK on an existing table**, and step 4's
backup is a backup of something that existed.

**Y-3, stated precisely:** the pre-check was green **on the pre-S2 state**, so
a failure after step 5 would have been attributable to S2 and to nothing else.

## 3. What the live verification shows

`verify-db-roles.mjs` **125/125** (from **107/107** before S2 — the 18 new
checks plus two reassignments):

* **R-Q1, R-Q2** `cbdc_app` cannot `SELECT *` or a single column from
  `"QuarantinedEvent"` — **42501**. The base table is **write-only** for it.
* **R-Q3** it cannot read `QuarantinedEventObserved` — **42501**.
* **R-Q4** it **can** read `QuarantinedEventSynthetic`.
* **R-Q5** `TRUNCATE` denied; `UPDATE` and `DELETE` on the base table denied.
* **R-Q6** the CHECK still refuses an unknown class — **23514**.
* **R-Q7 to R-Q15** `cbdc_review_reader_observed` reads the observed view and
  **nothing else**: synthetic view, base table, `INSERT`, `UPDATE`, `DELETE`,
  `TRUNCATE`, both decision tables, the observation family, `SecurityEvent`,
  `User`, `CREATE TABLE` — all **42501**.
* **`cbdc_retention` is still granted nothing** on any of the three tables.
* Observed as fact: both views exist, and the constraint now reads
  `CHECK (("provenanceClass" = ANY (ARRAY['synthetic'::text, 'real'::text])))`.

**One prediction confirmed.** §3 of the apply authorization expected
`cbdc_app`'s table-grant count to be **unchanged** at **32**, because S2 removes
one table grant and adds one view grant and
`information_schema.role_table_grants` counts views. **Measured: 32.** So
**AD-8 §8.3.1's recorded figure still holds** and needs no correction.

## 4. Rollback readiness

| # | Item | State |
|---|---|---|
| **Backup** | Step 4's dump, size and SHA-256 recorded | **held outside the repository** |
| **R-2 rehearsed, non-destructively** | `BEGIN; DROP CONSTRAINT; ADD CONSTRAINT … = 'synthetic'; ROLLBACK;` as the owner | **SUCCEEDS today** — *"R-2 rehearsal: narrowing the CHECK back SUCCEEDS today"*, then rolled back, and the constraint is **still the S2 one**. So the one-way step of §2 of the authorization is **not yet one-way**, and stays reversible **only until S3 lands** |
| **R-5's three steps** | **AD-8 §8.3.1** — restore, re-apply `db-roles.sql`, **verify before restarting** | documented, not re-run here |
| **R-1, R-3, R-4** | Drop the views, re-apply the pre-S2 roles, deploy the pre-S2 `store.ts` | operator steps; **code and schema roll back together** |

## 5. Limitations — part of this record

* **L-1** **No application service was started against this target.** The
  evidence is the privilege boundary and the test suites; the review queue has
  **never run** against it. That is **deliberate** — S3 is blocked — but it
  means **the M-8 read path is proven by tests, not by a running service**.
* **L-2** **The credentials live in the session scratchpad**, which a reboot or
  a cleanup can clear. **If they are lost the database cannot be reached** —
  the owner role's password included. **They must be moved somewhere durable
  before this target is relied on**, and they must stay out of git.
* **L-3** **The pre-S2 roles were applied with the pre-S2 script**, because the
  current `apply-db-roles.mjs` requires the fifth password file. That is
  faithful to the old state and is recorded rather than worked around.
* **L-4** **`cbdc_test` was migrated as the owner**, not through the role path;
  it is a disposable test database, not part of the privilege evidence.
* **L-5** **Rollback was rehearsed, not performed.** R-1, R-3, R-4 and R-5 are
  documented procedures that have not been executed on this target.
* **L-6** **This is not the `cbdc-router` environment.** Anything that depends
  on *that* database is unaffected and remains unverified for S2.
* **L-7** **D-20 is NOT satisfied**; the owner is the sole reviewer.

## 6. State

**S2 is applied and verified on `cbdc-36l-private-dev`.** **S3 remains BLOCKED
and needs its own authorization** (**Y-7**). **Gates 1, 2 and 4 stay CLOSED**,
Gate 2 authorizes **no knowledge write**, Gate 3 covers two sources and two
event types, **D-1 is unresolved and L-G1 blocks all display**, `ppoProjected`
stays **disabled**, the **D-24 defaults are unchanged**, and there is **no PR,
no `main` merge and no deployment**.
