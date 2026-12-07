# Phase 3.4-S4 — the exact migration and role proposal

**Status: v1.0, 3 December 2026.** Prepared under **D-26** on branch
`feature/phase3-target-b`, for two items the owner asked to be completed in the private,
synthetic-only 3.4-S work: a **durable backend handoff cursor** and **SQL-level provenance
isolation**. It states the exact DDL **before** any of it is applied, as instructed.

**Split, deliberately, because the two halves need different authority:**

| Part | What | Authority |
|---|---|---|
| **A** | `ObservationHandoffCursor`: a new table | **Additive DDL.** A bounded E-12 exception of the same shape as 3.4-S1's P-2 migration, under the owner's instruction to persist the cursor |
| **B** | `ObservationEvent."provenanceClass"` + its index, and the reader's filter | **Additive DDL.** Same basis. No existing column, constraint or index changes |
| **C** | A per-class view, a reader role and `REVOKE`/`GRANT` | **NOT APPLIED.** It alters **AD-11 Part A**, the only database enforcement in effect, so it needs the owner's explicit authorization. Stated here in full and left unapplied |

**Parts A and B are applied in one additive migration** (`20261203190000_phase34s4_handoff_cursor_provenance`).
**Part C is not.** Nothing in this proposal drops, renames or narrows anything that exists; no
Phase 2 table is read or altered; no trigger and no definer function is created.

---

## Part A — the durable handoff cursor (applied)

```sql
CREATE TABLE "ObservationHandoffCursor" (
    "sourceId" TEXT NOT NULL,
    -- The producer's opaque spool position, acknowledged only after the events
    -- up to it are COMMITTED in P-2 (AD-3 H-5).
    "position" BIGINT NOT NULL,
    -- The producer instance the position belongs to. A different instance_id
    -- with a lower position means the producer's storage was replaced, and the
    -- cursor must not be trusted across that: it is reported, not silently reused.
    "instanceId" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ObservationHandoffCursor_pkey" PRIMARY KEY ("sourceId")
);
```

**Why a table and not the existing `ObservationConsumerPosition`:** that row holds an **`xid8`
watermark** for gap-safe replay. A spool position is a different thing from a transaction id, and
storing one in the other's column would make the replay reader's `commitXid >= position` compare
two unrelated sequences. One small table is the honest form.

**Write rule, which is the whole point of the cursor:** the position is written in the **same
transaction** that is already committed — no, more precisely: it is written **after** the page's
events are committed and **only then**, by a compare-and-set on the previous value, so a crash
between the two redelivers the page rather than skipping it. A cursor that moved first would skip
events, which is exactly the loss this slice refuses.

## Part B — provenance as a column (applied)

```sql
ALTER TABLE "ObservationEvent"
  ADD COLUMN "provenanceClass" TEXT NOT NULL DEFAULT 'synthetic';
ALTER TABLE "ObservationEvent"
  ADD CONSTRAINT "ObservationEvent_provenanceClass_check"
  CHECK ("provenanceClass" IN ('real', 'derived', 'synthetic', 'assumed'));
CREATE INDEX "ObservationEvent_provenance_replay_idx"
  ON "ObservationEvent" ("provenanceClass", "commitXid", "seq");
```

**The default is correct for every existing row:** `envelope.ts` accepts `provenance_class:
"synthetic"` only, so every row already stored is synthetic, and the backfill asserts nothing
false. The value is taken from the validated envelope at write time, never inferred.

**The reader's filter** becomes one clause — `AND "provenanceClass" = ANY($3)` — so an
observed-only consumer's window is selected **in SQL**, not filtered in the publisher after the
rows have already been read. That closes AD-2 **R-14**'s "observed-only subscription and query
possible" at the query level.

## Part C — privilege-level isolation (NOT APPLIED; needs authorization)

```sql
-- One view per provenance family.
CREATE VIEW "ObservationEventObserved" AS
  SELECT * FROM "ObservationEvent"
   WHERE "provenanceClass" IN ('real', 'derived');
CREATE VIEW "ObservationEventSynthetic" AS
  SELECT * FROM "ObservationEvent"
   WHERE "provenanceClass" IN ('synthetic', 'assumed');

-- A role that can read the observed view and NOTHING else.
CREATE ROLE cbdc_observations_observed_reader NOLOGIN;
GRANT USAGE ON SCHEMA public TO cbdc_observations_observed_reader;
GRANT SELECT ON "ObservationEventObserved" TO cbdc_observations_observed_reader;
REVOKE ALL ON "ObservationEvent" FROM cbdc_observations_observed_reader;
```

**Why it is not applied.** **AD-11 Part A is preserved unchanged and its role subset is the only
database enforcement in effect** (D-26 record, 3 December 2026). Creating a role and revoking a
privilege is a change to that in-effect text, not an additive schema change, and **E-12** covers
schema proposals only. It also needs a connection using that role, which means a second
credential in the backend's configuration — a security decision, not a migration.

**What it would buy, stated plainly:** with Part B, an observed-only consumer's query cannot
return a synthetic row, because the predicate is in SQL. Part C additionally makes it impossible
for **any** query on that connection to return one, even a defective one. The difference is
defence in depth, not correctness of the current path.

**The one owner decision this section asks for:** apply Part C, or accept Part B as the
enforcement for the private synthetic phase and record that R-14 is enforced by query and not by
privilege. **No code waits on the answer** — Part B is implemented either way.
