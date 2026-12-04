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

-- cbdc_retention: the 3.7 retention job. Created now, used by nothing yet.
-- Never a Phase 2 business record.
GRANT SELECT, DELETE ON "Session", "SecurityEvent" TO cbdc_retention;

-- cbdc_seed: development seeding of User only (seedDevUsers.ts).
GRANT SELECT, INSERT, UPDATE ON "User" TO cbdc_seed;

-- Prisma's own migration bookkeeping stays with the owner.
REVOKE ALL ON "_prisma_migrations" FROM cbdc_app, cbdc_retention, cbdc_seed;
