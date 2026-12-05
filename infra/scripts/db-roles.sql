-- Phase 3.2 database roles (AD-10 §5.6 minus the observation roles; AD-11
-- Part A §4), approved under D-27 (AD10-D10).
--
-- Idempotent: safe to re-run after every migration. Applied by
-- `services/backend/scripts/apply-db-roles.mjs`, which substitutes the three
-- :NAME placeholders from the *_FILE secrets and runs each statement in one
-- transaction as the schema owner.
--
-- Passwords are NEVER written here. :app_password, :retention_password and
-- :seed_password are bound as literals by the applier, which reads them from
-- the mounted secret files and never logs them.
--
-- What this enforces:
--   * contract §6.1 append-only: cbdc_app has no UPDATE and no DELETE on any
--     business or audit table;
--   * AD-11 Part A: Session is the one mutable table; SecurityEvent is
--     INSERT-only for cbdc_app;
--   * AD-6 B-5: the inference service gets no role at all.
-- There is deliberately no cbdc_security_log role: with INSERT-only
-- SecurityEvent privileges on cbdc_app and no privileged mutation in 3.2 to
-- make atomic, it would add a second pool for no property this milestone
-- needs. Reopening it is AD10-D14 / AD11-D10, which stay out of scope.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cbdc_app') THEN
        CREATE ROLE cbdc_app LOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cbdc_retention') THEN
        CREATE ROLE cbdc_retention LOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cbdc_seed') THEN
        CREATE ROLE cbdc_seed LOGIN;
    END IF;
END
$$;

ALTER ROLE cbdc_app PASSWORD :app_password;
ALTER ROLE cbdc_retention PASSWORD :retention_password;
ALTER ROLE cbdc_seed PASSWORD :seed_password;

-- No role may create objects in the schema; only the owner (migrate) may.
REVOKE ALL ON SCHEMA public FROM cbdc_app, cbdc_retention, cbdc_seed;
GRANT USAGE ON SCHEMA public TO cbdc_app, cbdc_retention, cbdc_seed;

-- Start from nothing, so a re-run after a privilege change cannot leave a
-- stale grant behind.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM cbdc_app, cbdc_retention, cbdc_seed;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM cbdc_app, cbdc_retention, cbdc_seed;

-- cbdc_app: read and append only, on the Phase 2 business and audit tables.
GRANT SELECT, INSERT ON
    "User",
    "TransactionRequest",
    "RoutingDecision",
    "Allocation",
    "Comparison",
    "Explanation",
    "AuditLog"
TO cbdc_app;

-- Session (P-8) is the one mutable table: AD-10 §5.6 carves it out of the
-- append-only rule, and no business record is involved.
GRANT SELECT, INSERT, UPDATE, DELETE ON "Session" TO cbdc_app;

-- SecurityEvent (P-7) is INSERT-only: the application writes events and can
-- never read, alter or remove them. src/db/sessions.ts must therefore use
-- createMany, not create: Prisma compiles `create` to INSERT … RETURNING,
-- which needs SELECT and would fail here.
GRANT INSERT ON "SecurityEvent" TO cbdc_app;

-- The ONE column the application rewrites after inserting it, and the only
-- UPDATE cbdc_app holds on a business record. src/db/exactEngineResponse.ts
-- writes `engineResponse` again from text, inside the same transaction as the
-- insert, because Prisma rounds every double in a Json field to 16 significant
-- digits (contract §3.4, §6.1). The grant is COLUMN-scoped, so every other
-- column of these three tables stays immutable to the application: amounts,
-- corridors, policies, timestamps and foreign keys cannot be altered, and
-- nothing can be deleted. Without it `POST /transactions` fails with
-- "permission denied for table RoutingDecision".
GRANT UPDATE ("engineResponse") ON "RoutingDecision" TO cbdc_app;
GRANT UPDATE ("engineResponse") ON "Comparison" TO cbdc_app;
GRANT UPDATE ("engineResponse") ON "Explanation" TO cbdc_app;

-- ContextClaim (AD-11 P-6) is INSERT-only, exactly like SecurityEvent: the
-- application appends a browser claim and can never read, alter or remove one
-- (AD11-D13 -- the pilot never erases; 3.5-S2 excludes any read-back). It is
-- therefore the strictest append-only form, and src/contextClaims/store.ts must
-- use createMany, not create: Prisma compiles `create` to INSERT ... RETURNING,
-- which needs SELECT and would fail here. Without this grant the endpoint fails
-- with "permission denied for table ContextClaim" on the OIDC role path, while
-- working on the owner-role dev path -- the gap this grant closes.
GRANT INSERT ON "ContextClaim" TO cbdc_app;

-- Phase 3.6-S (AD-11 P-4, P-5, P-10; AD-1 §2.2 C-11, C-12), owner decision
-- D-4: the MINIMUM the review flow needs, and nothing more.
--
-- SELECT and INSERT, with NO UPDATE and NO DELETE on any of the three, so all
-- three are append-only by PRIVILEGE (AD11-D4: a decision is always a new row;
-- AD11-D13: the pilot never erases). SELECT is genuinely required here, unlike
-- on ContextClaim: a reviewer reads the queue and the item being decided, and
-- the P-10 mapping is read to resolve the opaque reviewer reference. So these
-- tables use Prisma's ordinary reads, while the inserts still go through
-- createMany so a duplicate is a count rather than an exception.
--
-- Owner decision D-5: retention enforcement is DEFERRED. cbdc_retention is
-- deliberately given NOTHING on these tables, so no role in the system can
-- delete a quarantined item or a review record. AD11-D6's retention values are
-- recorded in AD-11 §8 and are not implemented.
--
-- Synthetic-only (E-x3). AD11-D5's table-or-schema + role separation of
-- synthetic from observed data is NOT implemented: these rows are held apart
-- from observed data by query and by a CHECK constraint, not by privilege,
-- exactly as 3.4-S exit L-5 records. Real observed data must not be admitted
-- on this path, which the intake validator enforces by requiring all four
-- AD-4 §3.2 synthetic markers.
GRANT SELECT, INSERT ON "QuarantinedEvent", "ReviewRecord", "ReviewerIdentity" TO cbdc_app;

-- Phase 3.7-S (AD-11 P-2, P-3; AD-2 R-7, AD-3 H-5), owner authorization of
-- 5 December 2026, recorded in docs/PHASE3_37S_HANDOFF_GRANT.md: the MINIMUM the
-- 3.4-S durable handoff needs on cbdc_app, derived from the statements in
-- src/observations/replayStore.ts and nothing else.
--
-- Why it is needed at all: with OBSERVATIONS_HANDOFF=on the backend exits 1 at
-- start-up on the cbdc_app connection --
--   P2010 / 42501  permission denied for table ObservationHandoffCursor
-- from handoffRunner.start() -> handoffClient.start() -> replayStore.load().
-- So the handoff and the pilot's role split were mutually exclusive until this
-- grant, which is the gap 3.5-S's exit record disclosed for "3.4-S's P-2 and P-4
-- tables". Demonstrated by the A-10 run, not predicted.
--
-- Statement by statement, which is the whole derivation:
--   "ObservationEvent"             INSERT ... ON CONFLICT ("eventId") DO NOTHING
--                                  RETURNING "seq"  -> INSERT and SELECT
--                                  SELECT "payloadHash" ...                -> SELECT
--                                  SELECT min("insertedAt"), the replay window  -> SELECT
--     and `seq` is @default(autoincrement()), so the INSERT also needs USAGE on
--     its sequence -- line 49 revoked every sequence, which is why it is named
--     here explicitly rather than by a blanket ALL SEQUENCES grant.
--   "ObservationConsumerPosition"  INSERT ... ON CONFLICT DO NOTHING        -> INSERT
--                                  SELECT ... FOR UPDATE NOWAIT   -> SELECT and UPDATE
--                                  UPDATE SET "positionXid", "updatedAt"
--   "ObservationHandoffCursor"     SELECT                                   -> SELECT
--                                  INSERT ... ON CONFLICT DO UPDATE  -> INSERT, UPDATE
--                                  UPDATE SET "position", "instanceId", "updatedAt"
--
-- NO DELETE and NO TRUNCATE on any of the three: nothing in the handoff path
-- removes a row, and retention of P-2 stays DEFERRED exactly as owner decision
-- D-5 leaves it for the review tables -- cbdc_retention is given NOTHING here, so
-- no role in the system can delete an observation event or move a cursor back by
-- deleting it. The two cursors are the only tables in this system on which
-- cbdc_app holds UPDATE beyond `Session` and the three `engineResponse` columns,
-- and the UPDATE is COLUMN-SCOPED to the columns the statements above set, so
-- `consumerId` and `sourceId` -- the identities the compare-and-set depends on --
-- cannot be rewritten by the application. "ObservationEvent" itself stays
-- append-only by privilege: SELECT and INSERT only, no UPDATE at all.
--
-- No new role, no schema change, no trigger, no policy and no broadening of any
-- existing grant: this block only adds privileges on three existing tables and
-- one existing sequence.
--
-- Synthetic-only, and the limitation this does NOT close: **AD11-D5's
-- table-or-schema + role separation of synthetic from observed data is still NOT
-- implemented.** These rows stay held apart from observed data by query and by a
-- CHECK constraint, not by privilege, exactly as 3.4-S exit L-5 and 3.6-S L-2
-- record. This grant gives cbdc_app the same access to a synthetic row and to an
-- observed one, so it neither creates nor closes that isolation; real observed
-- data must not be admitted on this path (D-16, D-17).
GRANT SELECT, INSERT ON "ObservationEvent" TO cbdc_app;
GRANT USAGE ON SEQUENCE "ObservationEvent_seq_seq" TO cbdc_app;
GRANT SELECT, INSERT ON "ObservationConsumerPosition", "ObservationHandoffCursor" TO cbdc_app;
GRANT UPDATE ("positionXid", "updatedAt") ON "ObservationConsumerPosition" TO cbdc_app;
GRANT UPDATE ("position", "instanceId", "updatedAt") ON "ObservationHandoffCursor" TO cbdc_app;

-- cbdc_retention: the 3.7 retention job. Created now, used by nothing yet.
-- Never a Phase 2 business record.
GRANT SELECT, DELETE ON "Session", "SecurityEvent" TO cbdc_retention;

-- cbdc_seed: development seeding of User only (seedDevUsers.ts).
GRANT SELECT, INSERT, UPDATE ON "User" TO cbdc_seed;

-- Prisma's own migration bookkeeping stays with the owner.
REVOKE ALL ON "_prisma_migrations" FROM cbdc_app, cbdc_retention, cbdc_seed;
