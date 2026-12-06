# Proposed 3.6-L-partial S2 migration — AD11-D5 isolation for `QuarantinedEvent`

**Status: `[PROPOSAL — NOT APPROVED. No migration written, generated or
applied. No privilege, role, view, schema or trigger changed. No code changed.]`
v1.0, 6 December 2026.** Branch `feature/phase3-target-b`. Prepared under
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
| **M-6** | **Column-scoped `SELECT` on the base table for whatever the writer provably needs — see §3, which is unresolved** | 3.3-L needed `SELECT ("seq")`. The equivalent here is **not yet derived** |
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
| **S2-1** | Adopt **M-1 to M-7** as the shape, with **M-6 left to be derived** from the captured SQL | **ADOPT THE SHAPE.** The migration may not be written until §3.1 is captured |
| **S2-2** | Must **M-3 and M-4 to M-7 be in one migration**? | **YES, non-negotiable.** M-3 alone admits a real row to an unisolated table |
| **S2-3** | Does the review of a **real** item read on the **second connection** (§3.3)? | **YES** — it is the only role that may. The cross-connection `ReviewRecord` join is **open** and belongs to S3/S6 |
| **S2-4** | Is a **new role password** needed in `infra/env`? | **YES**, as `cbdc_obs_reader_observed` has one. **No secret appears in any document**, and `db-roles.sql` takes it as a `:variable` |
| **S2-5** | Does `cbdc_review_reader_observed` get **any** write privilege? | **NO.** Unlike 3.4-L's replay reader, this path has **no durable cursor** — the queue is re-derived each request, as 3.5-L's display path is. **If implementation finds it needs one, that is a new proposal, not an extension of this one** |

**Nothing is authorized by this document.** No migration exists, none may be
written until §3.1 is captured, and none may be applied without its own
approval. **S3 stays blocked until S2 is applied and asserted live.** **Gates 1
and 4 stay CLOSED**, **Gate 2 authorizes no knowledge write** (its **O-2**),
**no real row may be stored**, and **D-20 is NOT satisfied**.
