-- Phase 3.3-L S2: AD11-D5 provenance isolation, the schema half.
-- Owner approval M-1 of 5 December 2026 (docs/PHASE3_33L_S2_MIGRATION_PROPOSAL.md v1.2).
--
-- Additive only: two views. No table, column, constraint, index, trigger or
-- definer function is created, dropped or altered, and no Phase 2 object is
-- touched. The privilege half lives in infra/scripts/db-roles.sql, which is
-- applied as the owner by scripts/apply-db-roles.mjs.
--
-- `security_invoker` is deliberately NOT set: the view runs with its owner's
-- privileges, which is the whole mechanism -- a grantee reads its own family's
-- view while holding no privilege on the base table.
--
-- `SELECT *` freezes the column list at creation time. A column added to
-- "ObservationEvent" later is invisible to both views until they are recreated;
-- recorded as a known limit (proposal section 2), not discovered later.

CREATE VIEW "ObservationEventObserved" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('real', 'derived');

CREATE VIEW "ObservationEventSynthetic" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('synthetic', 'assumed');
