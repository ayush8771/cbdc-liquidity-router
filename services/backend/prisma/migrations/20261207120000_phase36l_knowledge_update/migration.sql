-- Phase 3.6-L (A-1/A-2), authorized by the owner under D-26 in
-- docs/PHASE3_36L_INTEGRATION_AND_A1A5_DECISIONS.md §2.1, as a bounded E-12
-- exception of the SAME shape as 3.6-S's review_queue migration.
--
-- ADDITIVE ONLY. One new table, its key, one unique index, one plain index and
-- one CHECK constraint. No existing table, column, constraint or index changes;
-- nothing is dropped or renamed; no Phase 2 table is read or altered; no
-- trigger, view, definer function, enum value or separate schema is created;
-- and no role is created, altered or revoked here. AD-11 Part A stays the only
-- database enforcement in effect.
--
-- The GRANTs live in infra/scripts/db-roles.sql, which is idempotent and
-- re-applied after every migration. cbdc_app gets SELECT and INSERT and NOTHING
-- else: no UPDATE, no DELETE, so the table is append-only by PRIVILEGE
-- (AD11-D4, AD11-D13). cbdc_retention is granted nothing (owner decision).
--
-- NO foreign keys: a knowledge record must outlive its P-4 evidence (AD11-D12),
-- and nothing here points at a Phase 2 table, so no routing record can be
-- blocked, delayed or cascaded by this feature (AD-6 §6.1).
--
-- This table is NOT the feasibility knowledge layer. The Python
-- StaticMemoryProvider reads data/knowledge/regulatory_facts.json and never
-- queries this table, so a row here cannot reach a routing decision (W-4).

-- CreateTable
CREATE TABLE "KnowledgeUpdate" (
    "id" UUID NOT NULL,
    "quarantineEventId" UUID NOT NULL,
    "factId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceTimestamp" TIMESTAMPTZ(3),
    "confidence" TEXT NOT NULL,
    "validationStatus" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeUpdate_quarantineEventId_key" ON "KnowledgeUpdate"("quarantineEventId");

-- CreateIndex
CREATE INDEX "KnowledgeUpdate_createdAt_idx" ON "KnowledgeUpdate"("createdAt");

-- MANUAL EDIT (owner-approved, A-2): the confidence is a closed set, so a bad
-- value is a write failure rather than a silently stored token.
ALTER TABLE "KnowledgeUpdate"
    ADD CONSTRAINT "KnowledgeUpdate_confidence_check"
    CHECK ("confidence" IN ('reviewer_approved'));
