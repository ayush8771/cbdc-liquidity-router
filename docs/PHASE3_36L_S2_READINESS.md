# Phase 3.6-L-partial S2 — implementation readiness for Z-3, Z-4 and Z-7

**Status: `[READINESS — NOT APPROVED and NOT STARTED. v1.2: V-M6 is CAPTURED
and M-6 is CONFIRMED, so M-4's precondition is MET. No migration written,
generated or applied. No privilege, role, view, schema, trigger or code change.
Z-3, Z-4 and Z-7 are undecided.]` v1.0, 6 December 2026.** Branch
`feature/phase3-target-b`. Prepared under **D-26**: **no independent human
review exists, and D-20 is NOT satisfied.**

This turns `docs/PHASE3_36L_S2_MIGRATION_PROPOSAL.md` v1.1 from a design into
something that can be executed in one sitting once **Z-3**, **Z-4** and **Z-7**
are granted: the exact statements, the exact call sites, the exact verification
harness, and the order. **It adds no decision and relaxes nothing.**

**Pattern source, verified in the repository:** 3.3-L's migration
`services/backend/prisma/migrations/20261205090000_phase33l_provenance_views/migration.sql`
and the privilege half in `infra/scripts/db-roles.sql`.

## 1. The statements, as they would be written

**Schema half** — a new migration, additive. Two notes carried from 3.3-L's own
migration because they are easy to lose:

* **`security_invoker` is deliberately NOT set.** The view runs with its
  owner's privileges, which *is* the mechanism: a grantee reads its family's
  view while holding **no** privilege on the base table.
* **`SELECT *` freezes the column list.** A column added to
  `"QuarantinedEvent"` later is invisible to both views until they are
  recreated. **A known limit, recorded now rather than discovered.**

```sql
-- M-1, M-2. The partition predicate mirrors 3.3-L's exactly, so a later
-- 'derived' or 'assumed' row is not invisible to both views.
CREATE VIEW "QuarantinedEventSynthetic" AS
  SELECT * FROM "QuarantinedEvent" WHERE "provenanceClass" IN ('synthetic', 'assumed');
CREATE VIEW "QuarantinedEventObserved" AS
  SELECT * FROM "QuarantinedEvent" WHERE "provenanceClass" IN ('real', 'derived');

-- M-3. The CHECK stops being the isolation and becomes a domain constraint.
-- THIS IS THE STATEMENT THAT OPENS THE DOOR, which is why M-4 to M-7 and M-8
-- must land in the same change (S2-2, A-M8-1).
ALTER TABLE "QuarantinedEvent" DROP CONSTRAINT "QuarantinedEvent_provenanceClass_check";
ALTER TABLE "QuarantinedEvent"
  ADD CONSTRAINT "QuarantinedEvent_provenanceClass_check"
  CHECK ("provenanceClass" IN ('synthetic', 'real'));
```

**Privilege half** — `infra/scripts/db-roles.sql`, applied as the owner by
`services/backend/scripts/apply-db-roles.mjs`. Today line 123 reads
`GRANT SELECT, INSERT ON "QuarantinedEvent", "ReviewRecord", "ReviewerIdentity" TO cbdc_app;`.

```sql
-- M-4, M-5, M-6. cbdc_app keeps INSERT on the base table and reads only the
-- synthetic view. M-6 grants NOTHING on the base table: see §3.
REVOKE SELECT ON "QuarantinedEvent" FROM cbdc_app;
GRANT SELECT ON "QuarantinedEventSynthetic" TO cbdc_app;
-- "ReviewRecord" and "ReviewerIdentity" keep SELECT, INSERT: D-5, unsplit.

-- M-7. The second reader: one view, and nothing else.
--   no DELETE, no TRUNCATE, no INSERT, no UPDATE, no privilege on the base
--   table, no sequence, no other table. cbdc_retention stays granted nothing.
CREATE ROLE cbdc_review_reader_observed LOGIN;          -- in the DO block, as the others
ALTER ROLE cbdc_review_reader_observed PASSWORD :review_reader_password;
GRANT USAGE ON SCHEMA public TO cbdc_review_reader_observed;
GRANT SELECT ON "QuarantinedEventObserved" TO cbdc_review_reader_observed;
```

**The new role must also be added to the four blanket `REVOKE ALL` lines** at
`db-roles.sql:49`, `:50`, `:54`, `:55` and to the `_prisma_migrations` revoke at
`:249`, or it starts with whatever `public` happens to carry. **That is the
line most easily missed**, and it is why the role is listed here rather than
left to the implementer.

## 2. Z-7 — the credential, wired where the observed reader's already is

**No secret appears in this document.** The three existing touch points, read
from the repository, and what S2 adds beside each:

| # | Existing (3.3-L / 3.5-L) | S2 adds |
|---|---|---|
| **1** | `db-roles.sql:46` `ALTER ROLE cbdc_obs_reader_observed PASSWORD :obs_reader_password;` | the same for `:review_reader_password` |
| **2** | `apply-db-roles.mjs:93` `obs_reader_password: secretFromFile("DB_OBS_READER_PASSWORD_FILE")` | `review_reader_password: secretFromFile("DB_REVIEW_READER_PASSWORD_FILE")` |
| **3** | `verify-db-roles.mjs:29` `process.env.CBDC_OBS_READER_DATABASE_URL`, and the **NOT RUN** path at `:67` and `:407` when it is unset | the same shape for the review reader, so its checks are **NOT RUN rather than silently passing** when the URL is absent |
| **4** | `config.ts:334` — `OBSERVED_DASHBOARD=on` **requires** `OBSERVED_READER_DATABASE_URL` | `REVIEW_QUEUE=on` must require the review reader's URL **only once the queue reads the observed family**, which is S3/S6, not S2 |

**The `NOT RUN` behaviour is the part that matters.** 3.3-L built it so a
missing URL cannot be mistaken for a pass; the new checks must use it.

## 3. M-6 is CONFIRMED — the harness ran, 6 December 2026

**V-M6-1 to V-M6-4 are MET.** The capture is recorded in
`docs/PHASE3_36L_PARTIAL_PROGRESS.md` §6.1; the statement is, verbatim:

```sql
INSERT INTO "public"."QuarantinedEvent" (...) VALUES ($1,…,$11) ON CONFLICT DO NOTHING
```

**No conflict target. No `RETURNING`.** So **M-6 grants nothing on the base
table**, and **M-4's precondition is met**. The harness, as run:

1. A `PrismaClient` with **`log: ["query"]`**, against a live PostgreSQL with
   the migrations applied, **on the pre-M-4 privileges** so a failure costs
   nothing.
2. It calls the **shipped** `createPrismaReviewStore(prisma).quarantine(...)` —
   `services/backend/src/review/store.ts:116` — **not** a hand-written query.
3. It **asserts** the logged statement contains `ON CONFLICT DO NOTHING`, and
   **does not** contain `ON CONFLICT (` or `RETURNING`.
4. **Neither appeared.** Had either, M-4 would not be applied: the writer would
   move to target-less `DO NOTHING` in raw SQL —
   `services/backend/src/observations/replayStore.ts:184-199`, with its live
   assertion on the unique-index count — **or M-6 becomes a column grant and
   the migration proposal returns for a new decision**.

**Why the inference is strong but insufficient:** `store.ts:112` says `create`
*"would compile to INSERT … RETURNING, needing privileges this role should not
need"*, the table has exactly one unique index
(`QuarantinedEvent_pkey PRIMARY KEY ("eventId")`, `@id` with no `@@unique`),
`skipDuplicates` cannot carry an inference clause, and the engine's string
table holds `ON CONFLICT DO NOTHING` as a standalone literal. **Four
convergent readings are still not the generated statement.**

**How it was isolated.** A **disposable Docker PostgreSQL**
(`postgres:18.6-bookworm`, the project's own pinned image, host port 55433),
created for this run and **removed afterwards**; `prisma migrate deploy` applied
the migrations **to that database only**. **No project database was touched and
no migration was applied to one.** The harness lived in the scratchpad, ran once
from `services/backend`, and was **deleted**; the working tree is clean. **The
native PostgreSQL 18 on `127.0.0.1:5432` was never connected to**, and no
credential for it was guessed.

## 4. M-8 — the three call sites, and atomicity

`cbdc_app` serves the queue through Prisma **model** methods, which emit the
**base table** name. After **M-4**:

| Call site | Effect of M-4 | S2 action |
|---|---|---|
| `store.ts:116` `quarantinedEvent.createMany` | **unaffected** — `INSERT` is kept | none |
| `store.ts:139` `reviewRecord.findMany` | **unaffected** — `ReviewRecord` is unsplit (**D-5**) | none |
| `store.ts:140` `quarantinedEvent.findMany` | **breaks**: `permission denied for table QuarantinedEvent` | rewrite as raw SQL against the family's view |
| `store.ts:150` `quarantinedEvent.findUnique` | **breaks**, same | rewrite as raw SQL against the family's view |

**The rewrite follows `replayStore.ts`**, which names its views as raw SQL
identifiers (`OBSERVED_VIEW`, `SYNTHETIC_VIEW` at `:25-26`) because
`schema.prisma` carries **no model** for either. **No Prisma `views` preview
feature**: a preview feature on the isolation boundary is a worse bet than raw
SQL with a precedent in this repository.

**Atomicity, restated as the runbook order (A-M8-1 to A-M8-3):**

1. **§3's harness passes** — or stop; M-4 is not applied.
2. One change contains the **migration and M-8's rewritten reads**.
3. `db-roles.sql` applied **after** the migration, by `apply-db-roles.mjs` as
   the owner.
4. **`verify-db-roles.mjs` green BEFORE the services restart** — **AD-8
   §8.3.1**, corrected 6 December 2026: a backend started against a database
   with the wrong grants fails `permission denied` at its first query and reads
   as an application fault rather than an incomplete step.
5. **Live privilege evidence** in the shape of 3.3-L's **101/101** and 3.4-L's
   **107/107** — §5.
6. **Only then may any S3 code land.** The intake must not be able to admit a
   real envelope while the isolation is half-built.

## 5. The evidence S2 must produce

| # | Assertion |
|---|---|
| **E-1** | `cbdc_app` **cannot** read `QuarantinedEventObserved` **or** the base table |
| **E-2** | `cbdc_review_reader_observed` **cannot** read `QuarantinedEventSynthetic`, and **cannot** `INSERT`, `UPDATE`, `DELETE` or `TRUNCATE` anywhere |
| **E-3** | `cbdc_app` **can** still insert and read the synthetic family — **every 3.6-S behaviour unchanged**, its **43/43** append-only checks included |
| **E-4** | `cbdc_retention` is still **granted nothing** |
| **E-5** | The new role appears in every blanket `REVOKE ALL` (§1) |
| **E-6** | `verify-db-roles.mjs` green, with the review reader's checks **run, not NOT RUN** |
| **E-7** | §3's statement assertion, captured and recorded |

## 6. Z-3, Z-4 and Z-7 — readiness verdict on the evidence

| Decision | Ready to grant? | What the evidence says |
|---|---|---|
| **Z-3** (M-8 + **A-M8-1/2/3**) | **READY.** The three call sites are **read off the shipped code**, not inferred: `store.ts:140` and `:150` break on M-4, `:116` and `:139` do not. The rewrite has a precedent in the repository (`replayStore.ts:25-26`) and needs **no new privilege** | Nothing outstanding. Granting it unblocks writing the code, not applying anything |
| **Z-4** (**M-1 to M-7**) | **READY, and M-6 is now CONFIRMED rather than provisional.** Every statement is written out in §1, the partition predicate mirrors 3.3-L's, and the four `REVOKE ALL` lines the new role must join are named | **§3's capture passed on 6 December 2026**, so **M-4's precondition is met** and the grant carries no open evidence item |
| **Z-7** (the credential) | **READY.** The three touch points are located exactly (§2), and the **`NOT RUN`** behaviour already exists in `verify-db-roles.mjs`, so a missing URL cannot read as a pass | Needs a **password file** the owner creates. **No secret appears in any document** |

**All three are grantable now, with no outstanding evidence item.** §3's
capture — the one thing no decision could bring forward — **is done**. The
order is unchanged for the rest: **one change containing the migration and M-8,
then roles, then `verify-db-roles.mjs` green, then the live privilege evidence,
then S3.**

## 7. What this does not change, and what is still missing

* **No decision is taken here.** **Z-3**, **Z-4** and **Z-7** are undecided, and
  **S2 is not started**.
* **S2-3 stays as resolved**: a stale queue row is a **stale display**, refused
  at the write by `ReviewRecord`'s `@@unique([quarantineEventId])` with a
  **409**. Read the decided set **after** the items; filter in application code.
  **No cross-connection transaction, no both-families role, no row-level
  security.**
* **`ReviewRecord` and `ReviewerIdentity` stay unsplit** (**D-5**), so *"which
  rows concern real data"* stays answerable from an unisolated table — an
  **accepted** limitation that must appear in the exit record.
* **No knowledge write is authorized.** **Gate 2 is APPROVED** and authorizes
  none (its **O-2**).
* **Display stays blocked** by **L-G1**; **D-1** unresolved, **L-G8** open.
* **D-20 is NOT satisfied.**
