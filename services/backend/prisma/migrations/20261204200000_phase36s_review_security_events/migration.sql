-- Phase 3.6-S, owner decision D-6 option (i), granted 4 December 2026 and
-- recorded in docs/PHASE3_36S_VERIFICATION.md §2.4 and
-- docs/PHASE3_36S_AUTHORIZATION.md §8.
--
-- WHY THIS MIGRATION IS NEEDED, and it was not foreseen when D-6 was granted.
-- D-6 authorizes making a successful review mutation atomic with its
-- SecurityEvent write "using the existing Prisma transaction and privileges".
-- The privileges are indeed unchanged: cbdc_app has held INSERT on
-- "SecurityEvent" since Phase 3.2 (AD-11 Part A §4), which is AD-10 §6.1's
-- mechanism (b). But AD-10 §6 case (a) requires a security event for "a review
-- approval or refusal, a reviewer-identity row in the P-10 family", and
-- AD11-D8's action CHECK set -- written by
-- 20261202152915_phase32_session_security_event -- contains NO value for any of
-- them: it holds login, logout, session and refusal values only. So the
-- fail-closed write D-6 asks for is unexecutable without widening that set.
--
-- This is therefore a SCHEMA change, not a privilege change. It is disclosed as
-- such: no role is created or altered, no GRANT or REVOKE is issued, no trigger,
-- view, definer function or separate schema is created, and AD-11 Part A stays
-- the only database enforcement in effect. AD10-D14's option (c) -- the
-- SECURITY DEFINER function -- remains the APPROVED FUTURE DESIGN and is NOT
-- implemented here (E-5, E-12).
--
-- WIDENING ONLY. The new set is a strict SUPERSET of the old one: every value
-- the old constraint admitted, it still admits, so no existing row can be
-- invalidated and no existing code path changes. The three added values are
-- used by src/review/store.ts and by nothing else.
--
-- PostgreSQL has no "ALTER CONSTRAINT ... CHECK", so a CHECK set is widened by
-- dropping and re-adding it. Both statements run in this migration's single
-- transaction, so no window exists in which the column is unconstrained.

ALTER TABLE "SecurityEvent" DROP CONSTRAINT "SecurityEvent_action_check";

ALTER TABLE "SecurityEvent" ADD CONSTRAINT "SecurityEvent_action_check" CHECK (
    "action" IN (
        -- Phase 3.2, unchanged (AD11-D8, approved under D-27).
        'login',
        'logout',
        'session_expired',
        'session_revoked',
        'login_refused_unmapped_subject',
        'login_refused_state',
        'login_refused_nonce',
        'login_refused_pkce',
        'login_refused_replay',
        'authz_refused',
        'origin_refused',
        'csrf_refused',
        'rate_limited',
        -- Phase 3.6-S, added by owner decision D-6 option (i). These are the
        -- AD-10 §6 case (a) mutations, each written in the SAME transaction as
        -- the mutation it records, so both exist or neither does.
        'review_approved',
        'review_refused',
        'reviewer_enrolled'
    )
);
