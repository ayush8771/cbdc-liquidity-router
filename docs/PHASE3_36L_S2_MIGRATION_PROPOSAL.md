# Proposed 3.6-L-partial S2 migration — AD11-D5 isolation for `QuarantinedEvent`

**Status: `[FINAL for owner decision. S2-1, S2-2, S2-4 and S2-5 ACCEPTED as
design decisions only. S2-3 is RESOLVED (§7). M-6 is PROVISIONAL (§6) and stays
so until the generated statement is captured live. A new blocker M-8 was found (§8). No migration
written, generated or applied; no privilege, role, view, schema, trigger or
code changed.]` v1.1, 6 December 2026.** Branch `feature/phase3-target-b`. Prepared under
**D-26**: **no independent human review exists, and D-20 is NOT satisfied.**

Prepared under the owner's **D-4** (the §4.2 isolation design approved **as a
design only**), **D-5** (`ReviewRecord` and `ReviewerIdentity` stay
**unsplit**) and **D-7** of 6 December 2026. Authority for the design:
`docs/PHASE3_GATE3_GOVUK_DECISION_PACK.md` v1.2 §4. **It blocks S2, and S2
blocks S3** — the isolation must exist before the intake opens, or a real row
lands in an unisolated table, which every exit record since 3.4-S has refused.

Pattern source: `docs/PHASE3_33L_S2_MIGRATION_PROPOSAL.md` v1.2 (**M-1 to
M-4**) and `PHASE3_33L_S2_VERIFICATION.md`, which did this for
`ObservationEvent`; and `docs/PHASE3_34L_REPLAY_GRANT_PROPOSAL.md`, whose
finding is carried below.

## 1. What is in force today, verified in the repository

* `infra/scripts/db-roles.sql:123` —
  `GRANT SELECT, INSERT ON "QuarantinedEvent", "ReviewRecord", "ReviewerIdentity" TO cbdc_app;`
  **No UPDATE, no DELETE**: append-only **by privilege**. **`cbdc_retention` is
  granted nothing.**
* Migration `20261204160000` carries `CHECK ("provenanceClass" = 'synthetic')`
  on `QuarantinedEvent`. **The database refuses a real row today**, which is the
  right starting point.
* `services/backend/src/review/validate.ts` independently requires all four
  AD-4 §3.2 synthetic markers and `provenance_class === "synthetic"`.
* **AD11-D5 is therefore NOT implemented here**: synthetic and observed are kept
  apart **by query and a CHECK constraint, not by privilege** — 3.6-S **L-2**,
  3.4-S **L-5**.

## 2. Proposed statements, derived one at a time

**Additive. No table is dropped, no column removed, no row rewritten.**

| # | Statement | Why, and what it costs |
|---|---|---|
| **M-1** | `CREATE VIEW "QuarantinedEventSynthetic" AS SELECT * FROM "QuarantinedEvent" WHERE "provenanceClass" = 'synthetic';` | The family `cbdc_app` may read. Mirrors `ObservationEventSynthetic` |
| **M-2** | `CREATE VIEW "QuarantinedEventObserved" AS SELECT * FROM "QuarantinedEvent" WHERE "provenanceClass" = 'real';` | The family only the new reader may read. Mirrors `ObservationEventObserved` |
| **M-3** | Drop the `= 'synthetic'` CHECK; add `CHECK ("provenanceClass" IN ('synthetic','real'))` | The CHECK **stops being the isolation** and becomes a domain constraint. **This is the one statement that opens the door, and it is why M-4 to M-7 must land in the same migration.** A bare `IN` with no privilege split would be the exact failure this proposal exists to prevent |
| **M-4** | `REVOKE SELECT ON "QuarantinedEvent" FROM cbdc_app;` | Removes `cbdc_app`'s ability to read the real family at all |
| **M-5** | `GRANT SELECT ON "QuarantinedEventSynthetic" TO cbdc_app;` | Restores the synthetic reads it has today |
| **M-6** | **PROVISIONAL (§6): grant NOTHING on the base table.** The writer needs no `SELECT` at all. **Not settled until the generated statement is captured live — see §6.3, which is a precondition of M-4** | 3.3-L needed `SELECT ("seq")` because its writer used `RETURNING`. This writer deliberately does not — §6 |
| **M-7** | `CREATE ROLE cbdc_review_reader_observed LOGIN;` + `GRANT USAGE ON SCHEMA public` + `GRANT SELECT ON "QuarantinedEventObserved"` **and nothing else** | Mirrors `cbdc_obs_reader_observed`. **No DELETE, no TRUNCATE, no INSERT, no privilege on the base table, no sequence, no other table** |

**Not proposed, and this is a decision not an omission (D-5, approved):**
`ReviewRecord` and `ReviewerIdentity` are **not split**. They hold an outcome, a
reason, an opaque reviewer reference and a superseding event id — decision
metadata, not provider payload. **The accepted limitation, stated at its worst:
"which rows concern real data" stays answerable from an unisolated table**, and
that must be carried into the exit record, not discovered.

## 3. The two findings that must be carried over, or this repeats a known failure

### 3.1 `createMany` is the same trap as `ON CONFLICT ("col")` — UNRESOLVED

3.3-L found that **PostgreSQL requires `SELECT` on a conflict-target column**,
so a narrowed writer could no longer use an inference clause; it had to use
**target-less `DO NOTHING`**, guarded by a live assertion that the table has
**exactly the expected unique indexes**.

`services/backend/src/review/store.ts:116` inserts with
`prisma.quarantinedEvent.createMany({ ..., skipDuplicates: true })` — *"so a
duplicate is a count rather than an exception"*. **`skipDuplicates` is compiled
to `ON CONFLICT DO NOTHING`, and whether Prisma emits an inference clause here
must be read off the generated SQL, not assumed.** **This is open work:** the
exact statement must be captured before the migration is written, and if it
infers a target, either the writer moves to target-less `DO NOTHING` with the
index assertion, or **M-6** must grant the conflict column — a choice that is
itself a privilege decision.

### 3.2 The reader that may read often cannot write its own bookkeeping

3.4-L found the observed reader could not record its replay position
(`permission denied for table ObservationConsumerPosition`), and needed three
further narrowly derived statements. **Any per-reader state this path needs must
be derived statement by statement before implementation, not discovered at run
time.**

**And a reads problem this path has that 3.3-L did not.** `store.ts` serves the
review queue from `cbdc_app`:

* `:139` `prisma.reviewRecord.findMany({ select: { quarantineEventId: true } })`
* `:140` `prisma.quarantinedEvent.findMany(...)`
* `:150` `prisma.quarantinedEvent.findUnique({ where: { eventId }, ... })`

After **M-4** those last two **stop returning real items**. So **the human
review of a real item must read the observed family on the second connection**,
exactly as the 3.5-L observed dashboard already does — and the `:139` join
against the **unsplit** `ReviewRecord` then spans **two connections**, which is
not a transaction. **Whether that matters for correctness (a decided item
reappearing in the queue between the two reads) is unresolved and must be
settled in the S3/S6 authorization, not here.**

## 4. Evidence the implementation must produce

In the shape of 3.3-L's **101/101** and 3.4-L's **107/107**, run live against a
real PostgreSQL with migrations and `db-roles.sql` applied:

1. `cbdc_app` **cannot** read `QuarantinedEventObserved` or the base table.
2. `cbdc_review_reader_observed` **cannot** read `QuarantinedEventSynthetic`,
   and **cannot** `UPDATE`, `DELETE` or `INSERT` anywhere.
3. `cbdc_app` **can** still insert and read the synthetic family — **every
   existing 3.6-S behaviour unchanged**, including the 43/43 append-only checks.
4. `cbdc_retention` still **granted nothing**.
5. The unique-index assertion of §3.1, if target-less `DO NOTHING` is adopted.
6. `verify-db-roles.mjs` green, and — per **AD-8 §8.3.1**, corrected 6 December
   2026 — **re-applying `db-roles.sql` after a restore remains a required R-5
   step**, since `db_backup.py` still carries `--no-privileges` on both ends.

## 5. Decisions needed

| Ref | Decision | Recommendation |
|---|---|---|
| **S2-1** | **[ACCEPTED as a design decision, 6 December 2026]** Adopt **M-1 to M-8** as the shape. **M-6 is resolved** (§6) and **M-8 is added** (§8) | **ACCEPTED AS DESIGN ONLY.** The migration may not be written until **M-8's read rewrite is authorized**, which is now the blocking item rather than §3.1 |
| **S2-2** | **[ACCEPTED — YES]** Must **M-3 and M-4 to M-7 be in one migration**? | **YES, non-negotiable.** M-3 alone admits a real row to an unisolated table. **And M-8's code must ship with it**, or the migration breaks the running queue (§8) |
| **S2-3** | **[RESOLVED, §7]** Does the review of a **real** item read on the **second connection** (§3.3)? | **YES**, and the cross-connection read skew is **a stale display, not a correctness defect**: the write-side unique index is the control. **No privilege, transaction or new role is added to fix it** |
| **S2-4** | **[ACCEPTED — YES]** Is a **new role password** needed in `infra/env`? | **YES**, as `cbdc_obs_reader_observed` has one. **No secret appears in any document**, and `db-roles.sql` takes it as a `:variable` |
| **S2-5** | **[ACCEPTED — NO]** Does `cbdc_review_reader_observed` get **any** write privilege? | **NO.** Unlike 3.4-L's replay reader, this path has **no durable cursor** — the queue is re-derived each request, as 3.5-L's display path is. **If implementation finds it needs one, that is a new proposal, not an extension of this one** |

## 6. M-6 PROVISIONAL — the writer needs no `SELECT`, and no conflict target exists

**Two independent reasons, both read off the repository.**

**6.1 No `RETURNING`, by deliberate design.** `services/backend/src/review/store.ts:112`
states it in terms:

> *"createMany with skipDuplicates, and the returned count rather than a caught
> error … `create` would compile to INSERT … RETURNING, needing privileges this
> role should not need. The primary key is the only unique constraint on the
> table, so `count === 0` can only be that redelivery."*

`createMany` returns an **affected-row count**, which PostgreSQL supplies in the
command tag — **no `SELECT` privilege is involved**. This is exactly why 3.3-L
needed `SELECT ("seq")` and this does not: that writer read a value back.

**6.2 No conflict target, so §3.1's trap does not fire here.** The migration
confirms **`QuarantinedEvent` has exactly one unique index**, the primary key:
`CONSTRAINT "QuarantinedEvent_pkey" PRIMARY KEY ("eventId")`, and the Prisma
model carries **`@id` with no `@@unique`**. On Prisma's side, `skipDuplicates`
means *skip on any unique violation*, which **cannot** be expressed with an
inference clause, and the installed engine's string table carries
**`ON CONFLICT DO NOTHING` as a standalone literal** (`@prisma/client` 6.19.3;
`node_modules/@prisma/engines/query_engine-windows.dll.node` and
`node_modules/prisma/build/query_compiler_bg.postgresql.wasm`), separately from
the bare `ON CONFLICT ` literal the targeted upsert path builds on. The
project's own reading already matches: `src/contextClaims/store.ts:36` —
*"ON CONFLICT DO NOTHING makes the answer a number."*

**Therefore M-6 grants nothing**, and `cbdc_app` keeps `INSERT` plus `SELECT` on
the **synthetic view only**. **No excessive privilege, and no read path to the
real family.**

### 6.3 Why this is PROVISIONAL, and the gate it must pass

> **LIMITATION, stated rather than hidden.** This was **not** confirmed against
> a live query log: **Docker is not running on this machine**
> (`failed to connect to the docker API … dockerDesktopLinuxEngine`), so no
> PostgreSQL was available and `log: ["query"]` could not be captured. The
> evidence is the **engine's string table, the schema, the migration and the
> code's own comments** — strong, convergent, and **still not the generated
> statement**. **The implementing authorization must capture the statement with
> `log: ["query"]` on a live database and assert it, before M-4 is applied.**
> If a target does appear, either the writer moves to target-less
> `DO NOTHING` in raw SQL — `src/observations/replayStore.ts:184-199` is the
> precedent, with its live assertion on the unique-index count — or **M-6
> becomes a column grant and this resolution is void**.

**M-6 is therefore PROVISIONAL, and the capture is a precondition of M-4, not a
follow-up.** The required form, so it cannot be satisfied loosely:

| # | Requirement |
|---|---|
| **V-M6-1** | A `PrismaClient` with **`log: ["query"]`** runs the **shipped** `store.ts` `quarantine()` path — not a hand-written query — against a **live PostgreSQL** with the migrations applied |
| **V-M6-2** | The logged statement is **asserted** to contain `ON CONFLICT DO NOTHING` and **no conflict target** (no `ON CONFLICT (`), and **no `RETURNING`**. A printed statement nobody asserts is not evidence — the 3.7-L lesson of five checks that printed PASS while proving nothing |
| **V-M6-3** | The assertion runs **before M-4 is applied**, on the pre-migration privileges, so a failure costs nothing |
| **V-M6-4** | **If a target or a `RETURNING` appears, M-4 is not applied.** The writer moves to target-less `DO NOTHING` in raw SQL (`replayStore.ts:184-199`, with its live unique-index assertion) **or** M-6 becomes a column grant and the migration proposal returns for a new decision |

**No privilege is granted "just in case" while this is open.** Granting a column
`SELECT` to cover the possibility would be the excessive privilege this
proposal exists to avoid.

## 7. S2-3 RESOLVED — the write-side index is the control, not the read

The risk was: after **M-4**, the queue's two reads span **two connections**, so
a decision committing between them could let an already-decided item reappear.

**It is not a correctness defect.** `ReviewRecord` carries
**`@@unique([quarantineEventId])`**, and the schema says why:

> *"One decision per item. The constraint — not a prior read — is what makes
> that safe when two decisions arrive at once: the second gets a 409."*

So acting on a stale item is **refused by the database**: `decide()`'s
`createMany` returns `count === 0` and the route answers **409**. The reviewer
sees a stale row and gets a refusal — **no double decision, no lost decision,
no write that should not have happened**.

**Two cheap requirements, and nothing more:**

1. **Read the decided set AFTER the items**, not before, and filter in
   application code — `notIn` cannot span two connections. The filter is then at
   least as fresh as the items, so the displayed set can only shrink.
2. **Carry the stale-row-then-409 behaviour as a limitation** in the exit
   record, with the 409's reason distinguishable from a malformed request.

**Explicitly rejected:** a cross-connection transaction (impossible), a
privilege letting one role read both families (that is the isolation this
proposal exists to build), and row-level security (**not authorized**; 3.4-L
already accepted the analogous residual).

## 8. M-8 — the blocker this resolution found: Prisma cannot read the views

**This was not in v1.0 and it changes what S2 costs.**

3.3-L's views have **no Prisma model**: `prisma/schema.prisma` contains neither
`ObservationEventSynthetic` nor `ObservationEventObserved`, and
`src/observations/replayStore.ts:25-26` reaches them as **raw SQL identifiers**
(`OBSERVED_VIEW`, `SYNTHETIC_VIEW`) through `$queryRawUnsafe`. That worked
because the observation writer was already raw SQL.

**The review store is not.** It reads through Prisma **model** methods, which
emit the **base table name**:

* `store.ts:139` `prisma.reviewRecord.findMany(...)` — unaffected (`ReviewRecord` stays unsplit, **D-5**).
* `store.ts:140` `prisma.quarantinedEvent.findMany(...)` — **breaks on M-4.**
* `store.ts:150` `prisma.quarantinedEvent.findUnique(...)` — **breaks on M-4.**

> **M-8 (proposed).** The two `quarantinedEvent` reads are rewritten as **raw
> SQL against the family's view**, following `replayStore.ts`, with the observed
> family read on the `cbdc_review_reader_observed` connection. **No Prisma
> `views` preview feature** — a preview feature on the isolation boundary is a
> worse bet than raw SQL with a precedent in this repository.

### 8.1 Atomicity — M-8 and the migration are one change, and S2 precedes S3

**Strict, and it is three separate requirements, not one.**

| # | Requirement |
|---|---|
| **A-M8-1** | **M-8's code and migration `M-1` to `M-7` are one commit and one deployment step.** Applying the migration without the rewritten reads leaves the running review queue answering `permission denied for table QuarantinedEvent` — the 3.4-L failure mode (*"the only role allowed to read the observed family was the only one that could not record how far it had read"*), repeated one layer up |
| **A-M8-2** | **Order inside the change: `db-roles.sql` is applied after the migration**, as every prior slice does, and **`verify-db-roles.mjs` runs before the services are restarted** — **AD-8 §8.3.1**, corrected 6 December 2026, because a backend started against a grant-less database fails with `permission denied` at its first query and reads as an application fault rather than an incomplete step |
| **A-M8-3** | **S2 completes — applied, roles applied, verified live — before any S3 code lands.** The intake must not be able to admit a real envelope during the window where the isolation is half-built. **This is D-6's "S2 before S3" at statement granularity**, and it is the failure every exit record since 3.4-S has refused |

**There is no partial-credit path.** A reviewer cannot be shown real items by a
half-applied S2, because `cbdc_app` either can read the base table (no
isolation) or cannot (and the reads must already be rewritten). **M-8 is a code
change and is NOT made here.**

**Nothing is authorized by this document.** No migration exists, none may be
written until **M-8 is authorized and §6's live statement capture is done**, and none may be applied without its own
approval. **S3 stays blocked until S2 is applied and asserted live.** **Gates 1
and 4 stay CLOSED**, **Gate 2 authorizes no knowledge write** (its **O-2**),
**no real row may be stored**, and **D-20 is NOT satisfied**.
