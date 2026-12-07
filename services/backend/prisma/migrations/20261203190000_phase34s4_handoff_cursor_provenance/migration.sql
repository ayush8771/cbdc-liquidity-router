-- Phase 3.4-S4 Parts A and B, proposed in full in
-- docs/PHASE3_34S4_MIGRATION_PROPOSAL.md before being applied, and authorized as
-- a bounded E-12 exception of the same shape as 3.4-S1's P-2 migration.
--
-- ADDITIVE ONLY. One new table, one new column with its CHECK and one new index.
-- No existing column, constraint or index changes; no table is dropped or
-- renamed; no Phase 2 table is read or altered; no role, grant, view, trigger or
-- definer function is touched. Part C of the proposal — the per-class views, the
-- reader role and its REVOKE/GRANT — is NOT in this migration: it would alter
-- AD-11 Part A, the only database enforcement in effect, and needs the owner's
-- explicit authorization.
--
-- "provenanceClass" defaults to 'synthetic', which is true of every row already
-- stored: the envelope validator accepts synthetic provenance only, so the
-- backfill asserts nothing false. "ObservationHandoffCursor" holds the
-- producer's opaque spool position, written only after the events up to it are
-- committed (AD-3 H-5).
--
-- Prisma's generated SQL, then the one manual edit below it.

-- AlterTable
ALTER TABLE "ObservationEvent" ADD COLUMN     "provenanceClass" TEXT NOT NULL DEFAULT 'synthetic';

-- CreateTable
CREATE TABLE "ObservationHandoffCursor" (
    "sourceId" TEXT NOT NULL,
    "position" BIGINT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ObservationHandoffCursor_pkey" PRIMARY KEY ("sourceId")
);

-- CreateIndex
CREATE INDEX "ObservationEvent_provenance_replay_idx" ON "ObservationEvent"("provenanceClass", "commitXid", "seq");

-- Manual edit (AD-4 §3.2): Prisma has no CHECK constraint, and an unconstrained
-- text column would let a class outside AD-4's four reach the store.
ALTER TABLE "ObservationEvent"
    ADD CONSTRAINT "ObservationEvent_provenanceClass_check"
    CHECK ("provenanceClass" IN ('real', 'derived', 'synthetic', 'assumed'));
