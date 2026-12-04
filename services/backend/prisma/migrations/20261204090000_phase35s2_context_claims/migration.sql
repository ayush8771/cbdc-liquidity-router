-- Phase 3.5-S2, authorized in docs/PHASE3_35S2_AUTHORIZATION.md before being
-- applied, as a bounded E-12 exception of the same shape as 3.4-S1's P-2
-- migration and 3.4-S4's Parts A and B.
--
-- ADDITIVE ONLY. One new table, its primary key and one unique constraint.
-- No existing table, column, constraint or index changes; nothing is dropped or
-- renamed; no Phase 2 table is read or altered; and no role, grant, REVOKE,
-- view, trigger or definer function is touched. AD-11 Part A stays the only
-- database enforcement in effect, and Part C of the 3.4-S4 proposal stays
-- UNAPPLIED. The table is owned by the existing application user, exactly as
-- the 3.4-S tables are, so no privilege changes; AD-11 §4's P-5/P-6/P-10 role
-- column remains a proposal.
--
-- There is deliberately NO foreign key to "TransactionRequest" or "Comparison":
-- AD-6 §6.1 requires that a claim never block, delay or cascade a P-1 write,
-- and ownership is checked by a separate read-only lookup instead. The unique
-- constraint is what enforces AD-11 P-6's "at most one claim per record"
-- (AD-7 §8's non-blocking 4), so two concurrent claims cannot both be stored.

-- CreateTable
CREATE TABLE "ContextClaim" (
    "id" UUID NOT NULL,
    "requestKind" TEXT NOT NULL,
    "recordId" UUID NOT NULL,
    "capturedAt" TIMESTAMPTZ(3) NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "trustLevel" TEXT NOT NULL DEFAULT 'browser_claim',
    "items" JSONB NOT NULL,

    CONSTRAINT "ContextClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContextClaim_requestKind_recordId_key" ON "ContextClaim"("requestKind", "recordId");

-- Manual edits: Prisma has no CHECK constraint. An unconstrained text column
-- would let a kind outside AD-7 §8's closed pair, or a trust level the server
-- never assigns, reach the store.
ALTER TABLE "ContextClaim"
    ADD CONSTRAINT "ContextClaim_requestKind_check"
    CHECK ("requestKind" IN ('transaction', 'comparison'));

ALTER TABLE "ContextClaim"
    ADD CONSTRAINT "ContextClaim_trustLevel_check"
    CHECK ("trustLevel" = 'browser_claim');
