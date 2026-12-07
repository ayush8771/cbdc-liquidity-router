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
    -- Phase 3.3-L S2 (owner approval M-1, 5 December 2026): the observed-family
    -- reader. Read-only, one view, no base-table privilege of any kind.
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cbdc_obs_reader_observed') THEN
        CREATE ROLE cbdc_obs_reader_observed LOGIN;
    END IF;
    -- Phase 3.6-L-partial S2 (owner approvals Z-3, Z-4, Z-7, 6 December 2026):
    -- the observed-family reader for the REVIEW QUEUE. Read-only, one view, no
    -- base-table privilege of any kind, and no write privilege anywhere.
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cbdc_review_reader_observed') THEN
        CREATE ROLE cbdc_review_reader_observed LOGIN;
    END IF;
END
$$;

ALTER ROLE cbdc_app PASSWORD :app_password;
ALTER ROLE cbdc_retention PASSWORD :retention_password;
ALTER ROLE cbdc_seed PASSWORD :seed_password;
ALTER ROLE cbdc_obs_reader_observed PASSWORD :obs_reader_password;
ALTER ROLE cbdc_review_reader_observed PASSWORD :review_reader_password;

-- No role may create objects in the schema; only the owner (migrate) may.
REVOKE ALL ON SCHEMA public FROM cbdc_app, cbdc_retention, cbdc_seed, cbdc_obs_reader_observed, cbdc_review_reader_observed;
GRANT USAGE ON SCHEMA public TO cbdc_app, cbdc_retention, cbdc_seed, cbdc_obs_reader_observed, cbdc_review_reader_observed;

-- Start from nothing, so a re-run after a privilege change cannot leave a
-- stale grant behind.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM cbdc_app, cbdc_retention, cbdc_seed, cbdc_obs_reader_observed, cbdc_review_reader_observed;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM cbdc_app, cbdc_retention, cbdc_seed, cbdc_obs_reader_observed, cbdc_review_reader_observed;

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
-- Phase 3.6-L-partial S2, owner approvals Z-3, Z-4 and Z-7 of 6 December 2026:
-- AD11-D5 provenance isolation for "QuarantinedEvent", and that table only.
-- Before this, the rows were held apart from observed data by query and by a
-- CHECK constraint, not by privilege (3.4-S exit L-5). The CHECK is now a
-- domain constraint and the isolation is a PRIVILEGE:
--
--   * cbdc_app may INSERT into the base table and may read ONLY the SYNTHETIC
--     view. It has NO SELECT on "QuarantinedEvent", so it cannot read a real
--     row by any query, and no UPDATE and no DELETE, so the table stays
--     append-only by privilege.
--   * cbdc_review_reader_observed may read ONLY the OBSERVED view, and holds
--     nothing else anywhere.
--
-- M-6, CONFIRMED by capture on 6 December 2026 and not assumed: the writer
-- needs NO SELECT on the base table. The shipped quarantine() path compiles to
--   INSERT INTO "public"."QuarantinedEvent" (...) VALUES (...) ON CONFLICT DO NOTHING
-- with NO conflict target and NO RETURNING, so neither PostgreSQL's
-- conflict-target SELECT requirement nor a RETURNING read applies. 3.3-L's S2
-- finding does not fire here. The statement was captured from the shipped code
-- under log: ["query"] against a disposable database; see
-- docs/PHASE3_36L_PARTIAL_PROGRESS.md §6.1.
--
-- "ReviewRecord" and "ReviewerIdentity" are NOT split: owner decision D-5, an
-- ACCEPTED limitation. They hold an outcome, a reason, an opaque reviewer
-- reference and a superseding event id -- decision metadata, not provider
-- payload -- so no provider value crosses the boundary. The accepted residual,
-- stated at its worst: "which rows concern real data" stays answerable from an
-- unisolated table.
--
-- Owner decision D-5 (retention): cbdc_retention is deliberately given NOTHING
-- on any of the three tables, and nothing on either view, so no role in the
-- system can delete a quarantined item or a review record.
GRANT INSERT ON "QuarantinedEvent" TO cbdc_app;
GRANT SELECT ON "QuarantinedEventSynthetic" TO cbdc_app;
GRANT SELECT, INSERT ON "ReviewRecord", "ReviewerIdentity" TO cbdc_app;

-- Phase 3.6-L (A-1/A-2): the append-only knowledge-update ledger. cbdc_app gets
-- SELECT and INSERT and NOTHING else -- no UPDATE, no DELETE, no TRUNCATE -- so
-- the table is append-only by privilege. cbdc_retention is granted nothing, so
-- no role can erase a written knowledge record. This is NOT the feasibility
-- knowledge layer (a file the Python provider reads); it cannot affect routing.
GRANT SELECT, INSERT ON "KnowledgeUpdate" TO cbdc_app;

-- The review queue's observed-family reader: SELECT on one view, and nothing
-- else. No privilege of any kind on the base table, no DELETE, no TRUNCATE, no
-- INSERT, no UPDATE, no sequence, and no other table or view. Unlike 3.4-L's
-- replay reader it needs no durable cursor: the queue is re-derived on each
-- request, as the 3.5-L display path is, so there is no bookkeeping table and
-- no write privilege to grant (readiness S2-5).
GRANT SELECT ON "QuarantinedEventObserved" TO cbdc_review_reader_observed;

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
-- **Phase 3.3-L S2 closes AD11-D5 for "ObservationEvent" and for that table
-- only.** Until 5 December 2026 this grant gave cbdc_app the same access to a
-- synthetic row and to an observed one, which is what 3.4-S exit L-5 and 3.6-S
-- L-2 record as the gap. The block below replaces it with role separation by
-- privilege. **It does not extend to any other table**: the 3.6-S review tables,
-- ContextClaim and the two cursor tables are still held apart by query and by a
-- CHECK constraint, not by privilege, and real observed data must not be
-- admitted on any of those paths (D-16, D-17).
-- Phase 3.3-L S2 REPLACES the whole-table SELECT above with AD11-D5 isolation by
-- privilege (owner approval M-1 and M-2, 5 December 2026). The boundary falls
-- BETWEEN the provenance families, so it needs two grantees:
--
--   * cbdc_app keeps INSERT, and reads the SYNTHETIC view only.
--   * cbdc_obs_reader_observed reads the OBSERVED view only, and nothing else.
--
-- Base-table SELECT is limited to ("seq"), and that grant exists for
-- `INSERT ... RETURNING "seq"` alone. **The narrow metadata exception, stated
-- plainly:** a PostgreSQL column privilege covers every reference to the column,
-- the WHERE clause included, so cbdc_app cannot run ANY filtered base-table
-- query -- `SELECT "seq" ... WHERE "eventId" = $1` is denied, because it
-- references a column it may not read. What the grant does leave readable is
-- `SELECT "seq" FROM "ObservationEvent"` unfiltered: row COUNT and the seq
-- values themselves, across both families. That is cardinality and ordering
-- metadata, never event data -- no subject, rate, timestamp, source, hash,
-- envelope or provenance class -- and it is the minimum RETURNING needs.
--
-- The duplicate check that used to read the base table now goes through the
-- family's own view on the role authorized for it (proposal section 3), so a
-- cross-provenance collision reads as a conflict and never as a duplicate.
GRANT INSERT ON "ObservationEvent" TO cbdc_app;
GRANT SELECT ("seq") ON "ObservationEvent" TO cbdc_app;
GRANT SELECT ON "ObservationEventSynthetic" TO cbdc_app;

-- The observed reader: SELECT on one view, and from Phase 3.4-L its own replay
-- position below. No privilege of any kind on the base table, no DELETE, no
-- TRUNCATE, no sequence, and no other table.
GRANT SELECT ON "ObservationEventObserved" TO cbdc_obs_reader_observed;

-- Phase 3.4-L (owner approval of 5 December 2026, derived statement by
-- statement in docs/PHASE3_34L_REPLAY_GRANT_PROPOSAL.md): the observed reader
-- needs somewhere to record how far it has replayed, or the only role allowed
-- to read the observed family is the only one that cannot replay it. Positions
-- are an opaque XID and a consumer id, and carry no observation data, so this
-- moves no value across the AD11-D5 boundary. No DELETE, no TRUNCATE, no
-- privilege on "ObservationEvent", no UPDATE on "consumerId", no new role.
--
-- ACCEPTED RESIDUAL, stated at its worst: column privileges are not row
-- privileges, so cbdc_app and cbdc_obs_reader_observed can each read and
-- advance ANY position row, not only their own. Rewinding is the harmless
-- direction; setting a position PAST rows a consumer never read means those
-- rows are never selected again, which is LOSS, not the redelivery the replay
-- module's at-least-once design absorbs. cbdc_app has held this capability on
-- this table since 3.7-S, so what is new is the second role, not the risk
-- class. The cross-FAMILY case -- the one the grant made reachable -- is closed
-- in code instead: replayStore.ts's positionKeyFor namespaces the observed
-- family's key, so the two families can never address one row. What remains is
-- one role interfering with another consumer of its own family inside one
-- private environment (D-16). The owner accepts it; closing it needs row-level
-- security and is not done here.
--
-- The three granted columns are the whole table today, so the column list is
-- not a narrowing: it is a ratchet. A fourth column added later is unreadable,
-- which fails a query rather than leaking, and a test asserts the column set.
GRANT SELECT ("consumerId", "positionXid", "updatedAt")
    ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
GRANT INSERT ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
GRANT UPDATE ("positionXid", "updatedAt")
    ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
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
REVOKE ALL ON "_prisma_migrations" FROM cbdc_app, cbdc_retention, cbdc_seed, cbdc_obs_reader_observed, cbdc_review_reader_observed;
