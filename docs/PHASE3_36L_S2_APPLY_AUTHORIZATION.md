# Proposed minimum authorization — applying S2 to the target environment

**Status: `[GRANTED (Y-1 to Y-7) and EXECUTED on a NEW isolated target,
6 December 2026: 125/125 live. The original stop at step 0 stands as the record
of why `cbdc-router` was not used.]` v1.2, 6 December 2026.**

> **Executed, 6 December 2026.** After the stop below, the owner instructed
> that **`cbdc-router` be left entirely alone** and authorized a **new,
> isolated, persistent** target, `cbdc-36l-private-dev`. S2 was applied there
> and verified **125/125**. The evidence, including the backup's size and
> SHA-256, the pre-S2 **107/107** pre-check and the non-destructive R-2
> rehearsal, is `docs/PHASE3_36L_S2_APPLY_EVIDENCE.md`. **`cbdc-router` was
> not touched.** **S3 remains blocked and needs its own authorization
> (Y-7).**

> **Stop record, 6 December 2026.** The owner approved **Y-1 to Y-7** with all
> documented safeguards and instructed: *"If the target database is uncertain
> or any check fails, stop without proceeding."* **It is uncertain, so the
> apply did not start.** §8 records what was measured and what is needed. **No
> backup was taken, no migration applied, no role created, no password
> changed, and no service restarted.**
Branch `feature/phase3-target-b`. Prepared under **D-26**: **no independent
human review exists, and D-20 is NOT satisfied.**

S2 is **implemented and verified on a disposable database** (`a500182`;
`verify-db-roles.mjs` **125/125**). This document asks for the **narrowest
authorization that makes applying it safe** in the private development
environment. **S3 stays blocked until that is done and verified live.**

**Target environment, named so it cannot be read wider:** the **private
development environment only** (**D-16**). Nothing exposed, no shared staging,
no LAN, no tunnel. **Gate 4 is not involved and stays CLOSED.**

## 1. What would be applied, and nothing else

| # | Artefact | Effect |
|---|---|---|
| **1** | Migration `20261206120000_phase36l_review_provenance_views` | Two views; the `provenanceClass` CHECK replaced by a **strict superset** |
| **2** | `infra/scripts/db-roles.sql`, unchanged except S2's statements, through the shipped `apply-db-roles.mjs` **as the owner** | `cbdc_app` loses `SELECT` on `"QuarantinedEvent"` and gains it on the synthetic view; the new role `cbdc_review_reader_observed` is created with `SELECT` on the observed view and nothing else |
| **3** | One new secret file, `db_review_reader_password`, and one connection string, `database_url_review_reader` | **Z-7**. Created by the operator, never committed |

**Not in scope, and not authorized by this:** no other migration, no privilege
beyond M-4 to M-7, no trigger, no row-level security, no schema change to any
other table, **no S3 code**, **no provider fetch**, **no display**, **no
knowledge write**, no PR, no merge, no deployment.

## 2. Why this is a one-way step, stated plainly

**M-3 cannot be reversed by a migration while a real row exists.** Narrowing
the CHECK back to `= 'synthetic'` fails if any `'real'` row is present. Today
none can exist — the intake refuses a real envelope by construction and S3 is
not started — so **a rollback is clean exactly as long as S3 has not landed**.
That is the real reason the order matters, beyond A-M8-3.

**The privilege change is reversible; the CHECK is reversible only while the
table holds no real row.** Both facts belong in the operator's hands before
the step, not after.

## 3. Backup — required before, not optional

| # | Step |
|---|---|
| **B-1** | `infra/scripts/db_backup.py` dump, **before** anything is applied. Record the byte size and the SHA-256, as 3.7-L did (42 081 bytes, `ce4acf4221a8…`) |
| **B-2** | **Know, going in, that `pg_restore` does not restore the privilege split.** `db_backup.py` carries `--no-privileges` on **both** ends, so a restore brings the tables back with **zero** grants. **AD-8 §8.3.1** therefore makes R-5 three steps: restore, **re-apply the unchanged `db-roles.sql`**, then **`verify-db-roles.mjs` green BEFORE restarting the services** |
| **B-3** | A restore after this change re-applies the **S2 version** of `db-roles.sql`, so recovery lands on the new split, not the old one. **That is correct and intended**, and it is the one sentence an operator must read before using a pre-S2 dump with a post-S2 roles file |

**One documentation consequence to measure, not assume.** AD-8 §8.3.1 records
`cbdc_app` holding **32** table-level grants at the 3.7-L baseline. S2 removes
one table grant and adds one view grant, and
`information_schema.role_table_grants` counts views, so the number is
**expected to be unchanged** — but `restore_privileges_check.py` compares
against **its own measured baseline**, not a literal, so **nothing breaks
either way**. The figure in AD-8 is historical; **if it moves, it is recorded,
not corrected silently**.

## 4. Rollback

| # | Step | Note |
|---|---|---|
| **R-1** | `DROP VIEW "QuarantinedEventObserved"; DROP VIEW "QuarantinedEventSynthetic";` | Safe. Nothing depends on them once the pre-S2 `store.ts` is running |
| **R-2** | Restore the narrow CHECK: `CHECK ("provenanceClass" = 'synthetic')` | **Fails if any `'real'` row exists.** Safe only while S3 has not landed (§2) |
| **R-3** | Re-apply the **pre-S2** `db-roles.sql` to restore `GRANT SELECT, INSERT ON "QuarantinedEvent"` and drop the new role's grant | The role itself may be left in place: a role with no grant can do nothing |
| **R-4** | Deploy the **pre-S2 `store.ts`** | M-8's raw reads name views that R-1 removed, so **code and schema roll back together**, the same atomicity A-M8-1 requires forward |
| **R-5** | `verify-db-roles.mjs` green **before** restarting | Same reason as forward: a service started against the wrong grants fails `permission denied` at its first query and reads as an application fault |

**Rollback is not a migration file.** Prisma has no down-migration here;
**R-1 to R-5 are operator steps**, and writing them as a reversible migration
is **not** proposed, because a down-migration that can fail on data is worse
than a documented procedure.

## 5. The apply runbook — the order is the control

1. **B-1**: back up, record size and SHA-256.
2. **`verify-db-roles.mjs` green on the CURRENT state**, so a later failure is
   attributable to this step and not to something that was already wrong.
3. Create the **`db_review_reader_password`** secret file and the
   **`database_url_review_reader`** connection string (**Z-7**).
4. **`prisma migrate deploy`** — the migration.
5. **`apply-db-roles.mjs` as the owner** — the privilege half. **Steps 4 and 5
   are one step operationally**: between them, `cbdc_app` still holds
   `SELECT` on a table whose CHECK now admits `'real'`, which is the window
   **A-M8-3** exists to close. Nothing may run the review queue in between.
6. **`verify-db-roles.mjs` with BOTH reader URLs** → must be **125/125,
   `RESULT: OK`**. **48 checks report NOT RUN without the URLs, and NOT RUN is
   a failure**, so this cannot pass by omission.
7. **Only then** restart the services, on the **M-8 build**.
8. Record the figures in the progress document.

**If step 6 is not green, do not restart the services** — go to §4.

## 6. What the live verification must show

The same **125/125** as the disposable run, on the target database:
**R-Q1 to R-Q6** on `cbdc_app` (base table unreadable, observed view
unreadable, synthetic view readable, `TRUNCATE`/`UPDATE`/`DELETE` denied, an
unknown provenance class still refused), **R-Q7 to R-Q15** on
`cbdc_review_reader_observed` (one view, nothing else), **every 3.6-S
behaviour unchanged**, and **`cbdc_retention` still granted nothing**.

## 7. Decisions needed

| Ref | Decision | Recommendation |
|---|---|---|
| **Y-1** | Authorize applying **artefacts 1 to 3** to the **private development environment only** | **AUTHORIZE.** It is the narrowest step that makes S3 possible, and S3 stays blocked until §6 is green |
| **Y-2** | Require **B-1's backup, with size and SHA-256 recorded**, before anything is applied | **REQUIRE** |
| **Y-3** | Require **`verify-db-roles.mjs` green on the current state first** (step 2) | **REQUIRE.** Without it, a pre-existing fault would be blamed on this change |
| **Y-4** | Treat **steps 4 and 5 as one operation**, with nothing running the review queue in between | **REQUIRE.** This is **A-M8-3** at the operational level |
| **Y-5** | Accept **§4 as operator steps**, with **no down-migration file** | **ACCEPT.** A down-migration that can fail on data is worse than a documented procedure |
| **Y-6** | Accept that **M-3 is reversible only while no real row exists**, i.e. only before S3 | **ACCEPT, and record it.** It is the sharpest constraint in this document |
| **Y-7** | Does S3 need **its own authorization** after §6 is green, or does Y-1 carry it? | **ITS OWN.** Y-1 authorizes a database change; S3 opens a trust boundary, which is a different decision |

## 8. Stop record — why the apply did not start

**Measured on 6 December 2026, before anything was changed.**

### 8.1 Five candidate databases, and no way to tell which is the target

| Candidate | What it is | Verdict |
|---|---|---|
| `cbdc-router-postgres-1` | The `infra/compose.yaml` project (`name: cbdc-router`), confirmed from the container's own `com.docker.compose.project.config_files` label, with a persistent volume `cbdc-router_pgdata` | **The only plausible target — and still not confirmed.** §8.2 |
| `cbdc-p3s-5d552b92-postgres-1` | A disposable `p3_stack` e2e leftover | Not a target |
| `cbdc-p3s-70f786a1-postgres-1` | A second disposable e2e leftover | Not a target |
| `cbdc-a1b-pg` | A disposable A-1b fixture | Not a target |
| `postgresql-x64-18` on `127.0.0.1:5432` | A native Windows service | Not a project database; no credential for it exists in the repository |

**All four containers report `Up 42 minutes`, i.e. they were restored when
Docker Desktop started**, not raised for this work. Three are plainly
disposable. **A one-way step (§2's M-3) must not be aimed at a guess.**

### 8.2 Two blocking facts about `cbdc-router`

* **Its credentials are not available.** `infra/env/*.env` **do not exist on
  disk** — only the `.example` files — so the stack is running on env files
  that have since been deleted. `apply-db-roles.mjs` needs the **owner**
  connection string **and five password files**, none of which can be derived.
* **It shows no sign of ever having had `db-roles.sql` applied.**
  `cbdc-router-backend-1` mounts **only** `dev-tokens.json` — no secret files —
  so it was started from the plain `infra/compose.yaml`, which carries **no
  `db-roles` service**: that service lives in `compose.review-test.yaml` and
  `compose.oidc.yaml`. A stack with no role separation is **not** the
  environment S2's privilege half is written for.

### 8.3 A hazard the runbook did not state, found by stopping

**Re-applying `db-roles.sql` ROTATES every role password.** Lines 49 to 53 are
unconditional `ALTER ROLE … PASSWORD :…`. So applying the privilege half with
**freshly generated** password files **changes `cbdc_app`'s password**, and a
**running** backend holding the old one fails `password authentication failed`
at its next connection — a different failure from the `permission denied`
AD-8 §8.3.1 warns about, and one the step-6-before-restart rule does **not**
catch, because the break happens at step 5.

> **Added to the runbook as a precondition: the apply must reuse the EXISTING
> role passwords**, from the same secret files the target stack was given, or
> the services must be stopped and restarted with the new ones. **A fresh
> `gen()` per role is correct only for a disposable stack.**

### 8.4 What is needed to proceed

1. **The target named unambiguously** — a compose project and its postgres
   container, or an owner connection string.
2. **The owner (schema-owner) connection string** for it.
3. **The five role password files** — `db_app_password`,
   `db_retention_password`, `db_seed_password`, `db_obs_reader_password` and the
   new `db_review_reader_password` — **the first four being the values that
   database already uses** (§8.3).
4. **Confirmation that `db-roles.sql` has been applied there before**, or an
   explicit decision that this apply establishes the role separation for the
   first time — which is a larger change than S2 and would need its own look.

**Until those exist, step 0 cannot be passed and the grant's stop condition
holds.**

**Nothing was applied by this document.** No migration has been applied to
any target environment, no secret was created, **no provider fetch**, **no
display** (**L-G1**, **D-1** unresolved), **no knowledge write** (**Gate 2
authorizes none**), **T-7 untouched**, **Gates 1 and 4 CLOSED**, and **D-20 is
NOT satisfied**.
