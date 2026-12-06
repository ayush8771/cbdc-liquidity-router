-- Phase 3.6-L-partial S2: AD11-D5 provenance isolation for "QuarantinedEvent",
-- the schema half. Owner approvals Z-3 and Z-4 of 6 December 2026
-- (docs/PHASE3_36L_S2_MIGRATION_PROPOSAL.md v1.1, PHASE3_36L_S2_READINESS.md).
--
-- Additive except for the CHECK, which is REPLACED by a strict superset. No
-- table, column, index, trigger or definer function is created or dropped, no
-- row is rewritten, and no Phase 2 object is touched. The privilege half lives
-- in infra/scripts/db-roles.sql, applied as the owner by
-- scripts/apply-db-roles.mjs.
--
-- `security_invoker` is deliberately NOT set: the view runs with its owner's
-- privileges, which is the whole mechanism -- a grantee reads its own family's
-- view while holding no privilege on the base table.
--
-- `SELECT *` freezes the column list at creation time. A column added to
-- "QuarantinedEvent" later is invisible to both views until they are
-- recreated; recorded as a known limit (readiness section 1), not discovered
-- later.
--
-- The partition predicate mirrors 20261205090000's exactly, so a later
-- 'derived' or 'assumed' row cannot fall outside both views. The CHECK below
-- admits only 'synthetic' and 'real', so those two values are unreachable
-- today; the views are written for the partition, not for the CHECK.

CREATE VIEW "QuarantinedEventSynthetic" AS
  SELECT * FROM "QuarantinedEvent" WHERE "provenanceClass" IN ('synthetic', 'assumed');

CREATE VIEW "QuarantinedEventObserved" AS
  SELECT * FROM "QuarantinedEvent" WHERE "provenanceClass" IN ('real', 'derived');

-- M-3. Until now the CHECK WAS the isolation: 20261204160000 pinned the column
-- to 'synthetic', so the database refused a real row outright. It now becomes a
-- DOMAIN constraint, and the isolation moves to PRIVILEGE -- which is the point,
-- and why the privilege half must be applied in the same step. A widened CHECK
-- without the narrowed grants would admit a real row to an unisolated table,
-- the failure every exit record since 3.4-S has refused.
ALTER TABLE "QuarantinedEvent" DROP CONSTRAINT "QuarantinedEvent_provenanceClass_check";
ALTER TABLE "QuarantinedEvent"
    ADD CONSTRAINT "QuarantinedEvent_provenanceClass_check"
    CHECK ("provenanceClass" IN ('synthetic', 'real'));
