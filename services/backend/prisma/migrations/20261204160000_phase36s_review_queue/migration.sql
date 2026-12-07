-- Phase 3.6-S (S2, S3), authorized in docs/PHASE3_36S_AUTHORIZATION.md and
-- granted by the owner's decisions D-1 to D-5 of 4 December 2026, as a bounded
-- E-12 exception of the same shape as 3.4-S1's P-2 migration, 3.4-S4's Parts A
-- and B, and 3.5-S2's P-6 table.
--
-- ADDITIVE ONLY. Three new tables, one new enum value, their keys, indexes and
-- CHECK constraints. No existing table, column, constraint or index changes;
-- nothing is dropped or renamed; no Phase 2 table is read or altered; no
-- trigger, view, definer function or separate schema is created; and no role is
-- created, altered or revoked here. AD-11 Part A stays the only database
-- enforcement in effect, Part C of the 3.4-S4 proposal stays UNAPPLIED, and
-- AD11-D2's append-only triggers stay a proposal.
--
-- The new enum value is owner decision D-3. AD10-D18 permits `reviewer` "only
-- with AD-11", which has been an approved document since 3 December 2026. The
-- role is still read from the seeded User row and never from an IdP claim
-- (D-27 R8), so no IdP-driven authorization is introduced. `ALTER TYPE ... ADD
-- VALUE` is safe inside the migration transaction on PostgreSQL 12 and later
-- because the new value is not used in this same migration.
--
-- The GRANTs for these tables live in infra/scripts/db-roles.sql, which is
-- idempotent and re-applied after every migration, as every other grant is.
-- cbdc_app gets SELECT and INSERT and NOTHING else: no UPDATE, no DELETE, so
-- all three tables are append-only by PRIVILEGE (AD11-D4, AD11-D13). No
-- retention or deletion privilege is created on them (owner decision D-5), and
-- cbdc_retention is granted nothing.
--
-- There are deliberately NO foreign keys, between these tables or to any other:
--   * AD11-D12 requires a P-5 review record to outlive its P-4 evidence, so a
--     record whose evidence is gone resolves as "deleted by retention" rather
--     than failing or cascading;
--   * P-5's reviewerRef names a P-10 enrolment row, and a dangling pointer must
--     read as unknown rather than block a decision's insert;
--   * nothing here points at a Phase 2 table, so no routing record can be
--     blocked, delayed or cascaded by this feature (AD-6 §6.1, B-7).
--
-- Everything from the first generated comment below down to the manual-edit
-- marker is Prisma's own output, unedited.

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'reviewer';

-- CreateTable
CREATE TABLE "QuarantinedEvent" (
    "eventId" UUID NOT NULL,
    "eventType" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "sourceTimestamp" TIMESTAMPTZ(3),
    "envelope" JSONB NOT NULL,
    "provenanceClass" TEXT NOT NULL DEFAULT 'synthetic',
    "submittedBy" TEXT NOT NULL,
    "insertedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuarantinedEvent_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "ReviewRecord" (
    "id" UUID NOT NULL,
    "quarantineEventId" UUID NOT NULL,
    "evidenceDigest" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "reviewerRef" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "supersedingEventId" UUID,
    "decidedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewerIdentity" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "supersedesRef" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewerIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuarantinedEvent_insertedAt_idx" ON "QuarantinedEvent"("insertedAt");

-- CreateIndex
CREATE INDEX "ReviewRecord_decidedAt_idx" ON "ReviewRecord"("decidedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReviewRecord_quarantineEventId_key" ON "ReviewRecord"("quarantineEventId");

-- CreateIndex
CREATE INDEX "ReviewerIdentity_issuer_subject_idx" ON "ReviewerIdentity"("issuer", "subject");

-- CreateIndex
CREATE INDEX "ReviewerIdentity_supersedesRef_idx" ON "ReviewerIdentity"("supersedesRef");

-- Manual edits. Prisma expresses neither a CHECK constraint nor a PARTIAL
-- unique index, and both carry properties this slice depends on.

-- P-4 is synthetic-only and holds no displayable value type. An unconstrained
-- text column would let an fx_rate -- a displayable VALUE, whose release from
-- quarantine AD-12 §6.2 leaves [OPEN] -- into the review path, or a `real`
-- provenance class onto a table with no privilege-level provenance separation
-- (AD11-D5 unimplemented; 3.4-S exit L-5).
ALTER TABLE "QuarantinedEvent"
    ADD CONSTRAINT "QuarantinedEvent_eventType_check"
    CHECK ("eventType" IN ('announcement', 'bank_holiday'));

ALTER TABLE "QuarantinedEvent"
    ADD CONSTRAINT "QuarantinedEvent_provenanceClass_check"
    CHECK ("provenanceClass" = 'synthetic');

-- AD-4 §6's closed reason set.
ALTER TABLE "QuarantinedEvent"
    ADD CONSTRAINT "QuarantinedEvent_reason_check"
    CHECK ("reason" IN ('FUTURE_SOURCE_TIMESTAMP', 'VALUE_OUT_OF_RANGE', 'VALUE_JUMP', 'REVIEW_REQUIRED'));

-- P-5: the outcome pair, and the AD-4 §6 rule that only an approval carries a
-- superseding event. A refusal supersedes nothing, and it never writes.
ALTER TABLE "ReviewRecord"
    ADD CONSTRAINT "ReviewRecord_outcome_check"
    CHECK ("outcome" IN ('approved', 'refused'));

ALTER TABLE "ReviewRecord"
    ADD CONSTRAINT "ReviewRecord_superseding_check"
    CHECK (("outcome" = 'approved' AND "supersedingEventId" IS NOT NULL)
        OR ("outcome" = 'refused' AND "supersedingEventId" IS NULL));

-- P-10: the uniqueness-and-deactivation resolution the owner asked for before
-- this migration (schema.prisma records the full reasoning). Rows are of two
-- kinds; the uniqueness is PARTIAL, over the enrolment rows only.
--
-- A plain UNIQUE("issuer", "subject") would make AD-11 P-10's "deactivation is
-- a new row" impossible: the deactivation could never be inserted. An index
-- restricted to the ACTIVE rows fails for the opposite reason: with no UPDATE
-- privilege the earlier active row stays, so the deactivation would never take
-- effect. A partial index over the enrolments gives both -- at most one
-- enrolment per subject ever, and any number of deactivation rows.
ALTER TABLE "ReviewerIdentity"
    ADD CONSTRAINT "ReviewerIdentity_kind_check"
    CHECK ("kind" IN ('enrolment', 'deactivation'));

-- An enrolment names no predecessor; a deactivation must name the enrolment it
-- revokes, so a revocation can never be ambiguous about its target.
ALTER TABLE "ReviewerIdentity"
    ADD CONSTRAINT "ReviewerIdentity_supersedes_check"
    CHECK (("kind" = 'enrolment' AND "supersedesRef" IS NULL)
        OR ("kind" = 'deactivation' AND "supersedesRef" IS NOT NULL));

CREATE UNIQUE INDEX "ReviewerIdentity_enrolment_key" ON "ReviewerIdentity"("issuer", "subject") WHERE "kind" = 'enrolment';

-- A deactivation is recorded once per enrolment, so "active" is a single
-- EXISTS test rather than a count two concurrent revocations could skew.
CREATE UNIQUE INDEX "ReviewerIdentity_deactivation_key" ON "ReviewerIdentity"("supersedesRef") WHERE "kind" = 'deactivation';
