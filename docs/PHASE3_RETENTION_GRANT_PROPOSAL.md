# Retention maintenance — the privilege proposal, statement by statement

**Status: `[PREPARED AND UNAPPLIED. R-3 authorizes the implementation and
requires that any actual privilege grant have a statement-by-statement record
and remain UNAPPLIED pending review. This is that record. NOT ONE STATEMENT
BELOW HAS BEEN EXECUTED ANYWHERE, and infra/scripts/db-roles.sql is
unchanged.]` v1.0, 8 December 2026.**
Prepared under **D-26: no independent human review exists, and D-20 is NOT
satisfied.** Derived in the form of `PHASE3_37S_HANDOFF_GRANT.md`, as R-3
requires.

**The implemented path needs none of this.** `infra/scripts/retention_maintenance.py`
runs its statements as the **superuser the PostgreSQL container already has**
(`$POSTGRES_USER`), exactly as `infra/scripts/db_backup.py` does, so the
authorized implementation and its evidence
(`infra/scripts/retention_maintenance_check.py`) required **no grant at all**.
This document exists for the case the owner later wants a **non-superuser**
maintenance role, and it is the thing that must be reviewed before that
happens.

---

## 1. What is not sought, in terms

- **No privilege for `cbdc_app`.** Not `DELETE`, not `TRUNCATE`, not on any
  table. The application must never be able to erase its own audit trail,
  review decisions, knowledge ledger or observation history. **This is the one
  line R-2 drew and it is not approached here.**
- **No `TRUNCATE` for anyone.** A horizon is a predicate; `TRUNCATE` is not.
- **No trigger dropped, no CHECK constraint relaxed, no `RULE`, no
  `ALTER TABLE`.** Append-only-by-privilege stays the control.
- **No new role beyond the one that already exists.** `cbdc_retention` was
  created by `db-roles.sql` on the first day. **Correction, measured
  8 December 2026: it is NOT granted nothing.** `infra/scripts/db-roles.sql`
  line 293 reads
  `GRANT SELECT, DELETE ON "Session", "SecurityEvent" TO cbdc_retention;`, and a
  live catalogue read returned exactly those four grants. See §2.1: **half the
  statements this document proposed already exist.**
- **No schema change.** Conflict **C-1** — `User` has no deactivation
  timestamp — is *not* solved by a grant and is not solved here.

## 2. The statements, each with the reason it is the minimum

Four tables have a **computable** adopted period (`PHASE3_RETENTION_POLICY.md`
§3): `SecurityEvent` 90 days, `Session`, `AuditLog` and `ContextClaim` 365
days. Every other family is **pilot + 365 days** with no recorded pilot end
date, so nothing expires and **no statement below names them**.

| # | Statement | Why it is needed | Why it is the minimum |
|---|---|---|---|
| **S-1** | `GRANT SELECT ("at") ON "SecurityEvent" TO cbdc_retention;` | the horizon is `at < now() - interval '90 days'`; a `DELETE … WHERE` must read the column it filters on | **column-scoped**: the role can read the timestamp and **not** the actor, the action or the detail payload |
| **S-2** | `GRANT DELETE ON "SecurityEvent" TO cbdc_retention;` | the deletion itself | `DELETE` only. No `SELECT` on other columns, no `UPDATE`, no `INSERT`, no `TRUNCATE` |
| **S-3** | `GRANT SELECT ("createdAt") ON "Session" TO cbdc_retention;` | as S-1, for the 365-day horizon | as S-1: not `userId`, not the token hash |
| **S-4** | `GRANT DELETE ON "Session" TO cbdc_retention;` | the deletion itself | as S-2 |
| **S-5** | `GRANT SELECT ("at") ON "AuditLog" TO cbdc_retention;` | as S-1 | as S-1: not `userId`, not `action`, not `outcome` |
| **S-6** | `GRANT DELETE ON "AuditLog" TO cbdc_retention;` | the deletion itself | as S-2 |
| **S-7** | `GRANT SELECT ("receivedAt") ON "ContextClaim" TO cbdc_retention;` | as S-1, on the **server's** clock — never the client-claimed `capturedAt` | as S-1: not `userId`, not the claim items |
| **S-8** | `GRANT DELETE ON "ContextClaim" TO cbdc_retention;` | the deletion itself | as S-2 |

**`USAGE` on the schema is already held** (`db-roles.sql` line 57 grants it to
all five roles), so no schema-level statement is sought.

**No sequence privilege** is sought: deleting rows touches no sequence.

### 2.1 Correction: four of the eight statements already exist

Measured live on 8 December 2026, not read from a document
(`infra/scripts/retention_maintenance_check.py`, 22/22, `RESULT: OK`):

| # | Status |
|---|---|
| **S-1** `SELECT ("at")` on `SecurityEvent` | **WITHDRAWN.** `db-roles.sql:293` already gives `cbdc_retention` **table-wide `SELECT`**, and **R-5 (8 December 2026, option A) decided to KEEP it rather than narrow it** — so S-1 would be a narrowing the owner declined |
| **S-2** `DELETE` on `SecurityEvent` | **ALREADY GRANTED, and R-5 option A KEEPS it.** Withdrawn as a request |
| **S-3** `SELECT ("createdAt")` on `Session` | **WITHDRAWN**, as S-1: R-5 option A keeps the wider existing grant |
| **S-4** `DELETE` on `Session` | **ALREADY GRANTED, and R-5 option A KEEPS it** — this is the AD-10 §5.6 `Session` exception. Withdrawn as a request |
| **S-5 to S-8** (`AuditLog`, `ContextClaim`) | **genuinely new.** These two tables are the only ones in the adopted schedule where a computable period exists and no deletion capability does |

**R-5 decided this on 8 December 2026: option A.** The existing grants and the
`Session` `DELETE` exception are **preserved for private use**, so **S-1 to S-4
are WITHDRAWN** and only **S-5 to S-8** — `AuditLog` and `ContextClaim` —
remain as a proposal, **still unapplied**.

**So the privilege gap this document was written to close is half the size it
claimed**, and the other half is a **disclosure** rather than a request: a role
that can delete security events and sessions has existed since the role was
created. `docs/PHASE3_RETENTION_POLICY.md` §1.1 records the finding and §5's
**R-5** is the owner decision it raises. **Nothing was granted, revoked or
narrowed in response.**

## 3. What each statement makes newly possible — the honest version

With S-1 to S-8 applied, `cbdc_retention` could delete **any** row of those four
tables, not only expired ones. **A column-scoped `SELECT` constrains what it can
read; nothing in PostgreSQL constrains which rows a `DELETE` may name.** The
horizon lives in the maintenance script, not in the grant.

That residual is the reason this stays unapplied. Two mitigations exist and
neither is a substitute for review:

1. the credential for `cbdc_retention` is an **owner-held secret** that no
   service reads — nothing in `infra/compose*.yaml` passes it to any container;
2. the script takes a **pre-deletion dump** and verifies the difference against
   its plan, so an over-broad deletion is detected and recoverable.

**Row-level security would constrain it properly and is NOT authorized**
(3.4-L L-1 records the same gap for cursor interference).

## 4. Verification that would be required before it is applied

| # | Assertion | How |
|---|---|---|
| **V-1** | `cbdc_app` holds **no** `DELETE` on any table, before and after | `verify-db-roles.mjs`, plus the live catalogue count already asserted by `retention_maintenance_check.py` |
| **V-2** | `cbdc_retention` holds **exactly** S-1 to S-8 and nothing else | `information_schema.role_table_grants` and `column_privileges`, counted |
| **V-3** | `cbdc_retention` **cannot** read the non-timestamp columns | a live `SELECT` that must be refused |
| **V-4** | `cbdc_retention` **cannot** delete from any other table, in particular `ReviewRecord`, `KnowledgeUpdate`, `QuarantinedEvent` and `ObservationEvent` | a live `DELETE` that must be refused on each |
| **V-5** | no trigger, constraint or role attribute changed | catalogue comparison against the pre-grant state |

## 5. Decision — NOT SOUGHT TODAY

> **UNAPPLIED.** The owner's **R-3** authorization explicitly requires that any
> actual privilege grant have this record **and remain unapplied pending
> review**. Nothing here is requested for execution now. Applying S-1 to S-8
> needs a separate owner decision **and** the **N-8** Gate 4 prerequisite, and
> it should not precede an **E-8** reviewer's sight of §3's residual.

**State of the world, unchanged by this document:** `cbdc_retention` is granted
nothing, no role holds `DELETE` or `TRUNCATE` on any table, retention is
unenforced, and **N-8 remains mandatory before exposure**.
