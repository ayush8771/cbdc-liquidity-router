# Phase 3.3-L S2 — the exact privilege migration, for owner approval

**Status: `[PROPOSED — NOT APPLIED]`. v1.0, 5 December 2026.** Branch `feature/phase3-target-b`.
Prepared under **D-26**: no independent human review exists for this document.

**Authority.** The owner granted **G-3** on 5 December 2026 *in principle* and ruled under **R-3**
that this migration is **prepared for review and applied only on explicit approval**. It is the
3.3-L form of `PHASE3_34S4_MIGRATION_PROPOSAL.md` **Part C**, which was written and deliberately
left unapplied. **It alters AD-11 Part A, the only database enforcement in effect, and E-12 does
not cover it.**

**Until this is applied and asserted, the standing term of every synthetic milestone holds: real
observed data must not be admitted** (3.4-S L-5, 3.6-S L-2, 3.7-S). S3 onwards are blocked by the
binding order, and the ingestion service **refuses at startup** if the ECB source is selected
(`test_ecb_registry.py::test_starting_the_service_on_the_real_source_refuses_rather_than_substituting`).

---

## 1. What it changes, in one table

| # | Change | Kind |
|---|---|---|
| 1 | Two views over `ObservationEvent`, one per provenance family | **Additive** |
| 2 | `REVOKE SELECT ON "ObservationEvent" FROM cbdc_app`, replaced by a **column grant** | **Narrowing** — this is the part that needs the grant |
| 3 | `GRANT SELECT` on the **synthetic** view to `cbdc_app` only | **Additive** |
| 4 | A new login role `cbdc_obs_reader_observed`, with `SELECT` on the **observed** view and nothing else | **Additive** |
| 5 | Three application reads moved from the base table to the views | **Code**, in the same slice |

**Not changed, and asserted afterwards:** `INSERT` on `ObservationEvent` stays with `cbdc_app`
(**P-6 / D-G3-12**: AD11-D11 option (a), the writer unchanged, for 3.3-L only). **No `DELETE`, no
`UPDATE`, no `TRUNCATE` for any role, on any table.** `cbdc_retention` is granted **nothing**. The
3.7-S handoff grants on `ObservationConsumerPosition` and `ObservationHandoffCursor` are untouched.
No table, column, constraint, index, trigger, definer function or schema is created, dropped or
altered. **No Phase 2 table is touched.**

## 2. The SQL, exactly as it would be applied

Migration directory: `services/backend/prisma/migrations/20261205T_phase33l_provenance_isolation/`.

```sql
-- Phase 3.3-L S2. AD11-D5 provenance isolation by privilege, not by predicate.
-- Owner grant G-3 of 5 December 2026; applied only on explicit approval (R-3).

-- 1. One view per provenance family. `security_invoker` is NOT set, so the view
--    runs with its owner's privileges: that is the whole mechanism — a grantee
--    reads the view without any privilege on the base table.
CREATE VIEW "ObservationEventObserved" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('real', 'derived');
CREATE VIEW "ObservationEventSynthetic" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('synthetic', 'assumed');

-- 2. cbdc_app loses whole-table SELECT. The column grant below is the ONLY
--    base-table read it keeps. See §3 for why it is three columns, not one.
REVOKE SELECT ON "ObservationEvent" FROM cbdc_app;
GRANT SELECT ("seq", "eventId", "payloadHash") ON "ObservationEvent" TO cbdc_app;

-- 3. The synthetic family, and NOT the observed one.
GRANT SELECT ON "ObservationEventSynthetic" TO cbdc_app;

-- 4. The observed reader: read-only, one view, no base-table privilege at all.
CREATE ROLE cbdc_obs_reader_observed LOGIN PASSWORD NULL;
GRANT USAGE  ON SCHEMA public TO cbdc_obs_reader_observed;
GRANT SELECT ON "ObservationEventObserved" TO cbdc_obs_reader_observed;
```

**The password is not in this file and not in any file.** The role is created with no password and
the secret is set out of band (§5), so **no credential enters source control** — R-4, AD-10.

**`SELECT *` freezes the column list at creation time.** A later column added to
`ObservationEvent` would be invisible to both views until they are recreated. Recorded here as a
known limit rather than discovered later; the alternative, an explicit column list, has the same
property and is noisier to review.

**Rollback** (if the owner withdraws approval after application):

```sql
REVOKE SELECT ON "ObservationEventObserved" FROM cbdc_obs_reader_observed;
REVOKE USAGE  ON SCHEMA public FROM cbdc_obs_reader_observed;
DROP ROLE cbdc_obs_reader_observed;
REVOKE SELECT ON "ObservationEventSynthetic" FROM cbdc_app;
REVOKE SELECT ("seq", "eventId", "payloadHash") ON "ObservationEvent" FROM cbdc_app;
GRANT  SELECT ON "ObservationEvent" TO cbdc_app;   -- the pre-3.3-L state
DROP VIEW "ObservationEventSynthetic";
DROP VIEW "ObservationEventObserved";
```

Rollback restores privileges exactly. **No data is created, moved or destroyed by either
direction**, which is why no backup step is listed: there is nothing to restore.

## 3. One decision the owner should see before approving

**P-4 asks for `SELECT ("seq")` only. Three columns are needed, and here is why.**

`replayStore.ts:93` reads back `payloadHash` by `eventId` **after** an `ON CONFLICT DO NOTHING`
insert returns no row. That read is what distinguishes an **idempotent retry** (`duplicate`) from a
genuine **`conflict`**. With `SELECT ("seq")` alone, that read fails outright; routed through the
**synthetic** view it would return nothing for a conflicting **real** row, and the service would
report a `conflict` where a retry of the same ECB event is in fact a duplicate — turning
at-least-once delivery with an idempotent effect (3.4-S L-1) into a spurious error.

**Proposed, and exactly within P-4's own clause** *("the column grant widens to exactly those
columns and no further")*: `"seq"`, `"eventId"` and `"payloadHash"`. **None of them is a value.**
`payloadHash` is a hash, `eventId` an identifier, `seq` a counter. **No rate, subject, timestamp or
envelope is readable** by `cbdc_app` on the base table, so AD11-D5's provenance boundary holds for
every field that carries observed content.

**The alternative, if the owner prefers the literal `SELECT ("seq")`:** `persist` must then treat a
no-row insert on a real event as `conflict`, and the exit record must state that an idempotent
retry of a real event is reported as a conflict. **Dev A recommends the three-column grant.**

## 4. The code moved in the same slice (P-4)

| Site | Today | After |
|---|---|---|
| `replayStore.ts:75` | `INSERT … RETURNING "seq"` | **Unchanged.** `INSERT` is untouched; `SELECT ("seq")` covers the `RETURNING` |
| `replayStore.ts:93` | `SELECT "payloadHash" FROM "ObservationEvent" WHERE "eventId" = $1` | **Unchanged statement**, now served by the three-column grant (§3) |
| `replayStore.ts:199` | `min("insertedAt") FROM "ObservationEvent"` | Reads `"ObservationEventSynthetic"`, or `"ObservationEventObserved"` on the observed connection |
| `replayStore.ts:218` | the replay row read | Same |

**Verified**: `RETURNING` appears on `ObservationEvent` in exactly one place and names `"seq"`
only (`grep -rn RETURNING services/backend/src`), so no further column is required by a write path.
`scripts/a1b-probe.mjs` reads and deletes on a throwaway database as a privileged role, not as
`cbdc_app`; it is a harness, outside this boundary, and is not changed.

**The class filter is no longer a predicate the caller chooses.** An observed-only query on the
observed connection returns zero synthetic rows **because the privilege makes the others
unreadable** (P-3), not because a `WHERE` clause was passed correctly.

## 5. The second credential (R-4)

| # | Rule |
|---|---|
| 1 | `OBSERVED_READER_DATABASE_URL`, a **local, git-ignored** environment secret. Never in source control, never in an image, never in a document, never logged |
| 2 | **Fail closed**: if the observed path is configured and the variable is absent or empty, the backend **refuses to start**. It never falls back to `cbdc_app` — a fallback would silently restore the boundary it exists to remove |
| 3 | The role is created **without a password** (§2); the secret is set out of band with `ALTER ROLE … PASSWORD`, by the operator, and appears in no artefact of this repository |
| 4 | `.gitignore` and `.dockerignore` are asserted to cover the file that holds it, by the test in §6 |

## 6. Verification plan — what `verify-db-roles.mjs` asserts live

Run as the live check, after application, exactly as 3.7-S's grant was verified. **Every negative
is asserted, not assumed** (P-2).

| # | Assertion | Expected |
|---|---|---|
| **V-1** | `cbdc_app`: `SELECT * FROM "ObservationEvent"` | **DENIED** — permission denied for column(s) |
| **V-2** | `cbdc_app`: `SELECT "subject"`, `"envelope"`, `"sourceTimestamp"`, `"insertedAt"`, `"provenanceClass"`, `"commitXid"`, `"sourceId"` from the base table, **each column on its own** | **DENIED**, one by one |
| **V-3** | `cbdc_app`: `SELECT "seq", "eventId", "payloadHash"` from the base table | **ALLOWED** (§3) |
| **V-4** | `cbdc_app`: `SELECT * FROM "ObservationEventObserved"` | **DENIED** |
| **V-5** | `cbdc_app`: `SELECT * FROM "ObservationEventSynthetic"` | **ALLOWED** |
| **V-6** | `cbdc_app`: `INSERT INTO "ObservationEvent" … RETURNING "seq"` | **ALLOWED** — P-6, the writer is unchanged |
| **V-7** | `cbdc_app`: `UPDATE`, `DELETE`, `TRUNCATE` on `ObservationEvent` | **DENIED**, each separately |
| **V-8** | `cbdc_obs_reader_observed`: `SELECT * FROM "ObservationEventObserved"` | **ALLOWED** |
| **V-9** | `cbdc_obs_reader_observed`: `SELECT * FROM "ObservationEventSynthetic"` | **DENIED** |
| **V-10** | `cbdc_obs_reader_observed`: any `SELECT` on `"ObservationEvent"`, including `"seq"` | **DENIED** |
| **V-11** | `cbdc_obs_reader_observed`: `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` anywhere | **DENIED**, each separately |
| **V-12** | `cbdc_obs_reader_observed`: `SELECT` on `ObservationConsumerPosition`, `ObservationHandoffCursor`, `ContextClaim` and the three 3.6-S review tables | **DENIED**, each separately |
| **V-13** | `cbdc_retention` | **granted nothing**, unchanged |
| **V-14** | **P-3, end to end**: a real row and a synthetic row inserted, then the observed connection reads the observed view | **exactly the real row, zero synthetic rows** |
| **V-15** | The same, reversed: `cbdc_app` reads the synthetic view | **exactly the synthetic row, zero real rows** |
| **V-16** | The 3.7-S handoff grants | unchanged: `SELECT, INSERT` on the two cursor tables, the column-scoped cursor `UPDATE`, `USAGE` on the sequence |

**Also asserted, in the test suite rather than live:** the backend refuses to start without
`OBSERVED_READER_DATABASE_URL` when the observed path is configured (§5 rule 2); the ignore files
cover the secret (§5 rule 4); and no source file contains a connection string.

**V-14 and V-15 are the only assertions that insert a `real` row**, and they do so on the test
database, as part of applying and verifying this migration — not through the ECB adapter, which
does not exist.

## 7. What this does **not** do

| # | Non-claim |
|---|---|
| **N-1** | **It does not close AD11-D11.** Failure isolation is a different concern from provenance separation; `cbdc_app` remains **both** the writer and the synthetic reader, disclosed under **P-6**, with option (c) kept as the approved future design |
| **N-2** | **It grants no deletion privilege**, so **retention stays unenforced** for every table (X-7, 3.6-S L-3) |
| **N-3** | **It admits no real data by itself.** The ECB adapter does not exist; S3 follows this, and only after application and V-1 to V-16 pass |
| **N-4** | **It is not reviewed independently.** D-26; **D-20 is not satisfied** |
| **N-5** | **No capacity or latency evidence** is produced or claimed (X-8) |
| **N-6** | It does not change the 3.6-S review tables, `ContextClaim`, or any Phase 2 table |

## 8. Approval requested

| # | To be granted | Owner decision |
|---|---|---|
| **M-1** | **Apply §2's migration** as written | ☐ |
| **M-2** | **§3's three-column grant** (`"seq"`, `"eventId"`, `"payloadHash"`), or the literal `SELECT ("seq")` with §3's consequence recorded | ☐ |
| **M-3** | **§4's code move**, in the same slice | ☐ |
| **M-4** | **§5's credential handling** | ☐ |

**Nothing in this document is applied until §8 is completed.**
