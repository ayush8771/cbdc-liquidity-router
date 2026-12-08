# Retention position and schedule — the Option B pilot

**Status: `[THE POSITION IS RECORDED. The durations, the deletion authority and
any privilege that enforcement would need are UNDECIDED and are prepared as
exact owner decisions in §5.]` v1.0, 8 December 2026.**
Prepared under **D-26: no independent human review of this document exists, and
D-20 is NOT satisfied.**

**This document introduces no permission.** No role is created, no `DELETE`,
`TRUNCATE` or `UPDATE` is granted, no migration is written, no trigger is added
and no row is deleted anywhere. `cbdc_retention` stays **granted nothing**, which
is the state 3.6-S proved live (43/43) and every grant since has preserved.

It exists because a document that *states* a retention period and a system that
ignores it is worse than a system with no stated period — and `AD-10` §6's
Storage row names **90 days** for the security-event table while nothing
implements it.

---

## 1. The position, effective now

**For the pilot, retention is unenforced, and append-only-by-privilege is the
recorded position** (owner decision **D-5**).

- No role holds `DELETE` or `TRUNCATE` on any audit, observation, quarantine,
  review or knowledge table. `cbdc_retention` is granted nothing, deliberately,
  so **no role can erase a quarantined item, a review decision, an observation
  event or a knowledge update**.
- That is a **control**, not an oversight: it is the only database-level
  integrity guarantee the project has, and it must not be traded away to obtain
  retention.
- **`AD-10` §6's 90-day figure is recorded here as aspirational and NOT in
  effect.** No document should claim it as an implemented control until §5's
  decisions are taken.

## 2. Why the obvious fix is the wrong one

Granting `DELETE` to `cbdc_app` would let the application erase its own audit
trail, its own review decisions and its own observation history. Every
append-only property the project has proved — 3.6-S's 43/43 live checks, 3.7-S's
minimal handoff grants, 3.4-L's column-scoped cursor `UPDATE` — exists to make
that impossible. **A retention mechanism must therefore be a separate,
owner-run maintenance path, never a capability of the serving role.**

## 3. The schedule, per table family

The data class and the enforcement mechanism are recorded now; the **period** is
the owner's decision **R-1** in §5 and is left blank rather than invented. Every
row's mechanism today is the same: **none — append-only by privilege**.

| Table | Data class | Personal data? | Period | Mechanism today | Review |
|---|---|---|---|---|---|
| `User` | pilot user identity (id, email, role) | **yes** | `[R-1]` | none — no role holds DELETE | at Gate 4 |
| `Session` | authenticated session records | **yes** (user-attributable) | `[R-1]` | none; expiry is enforced in code (idle and absolute timeouts), rows are not removed | at Gate 4 |
| `AuditLog` | Phase 2 audit trail of requests and decisions | **yes** (actor id) | `[R-1]` | none — append-only | at Gate 4 |
| `SecurityEvent` | security-relevant events | **yes** (actor id where present) | `[R-1]`; **AD-10 §6 names 90 days, aspirational and not in effect** | none — append-only | at Gate 4 |
| `TransactionRequest`, `RoutingDecision`, `Allocation`, `Comparison`, `Explanation` | synthetic routing research records | no | `[R-1]` | none | at Gate 4 |
| `ObservationEvent` (and the `…Observed` / `…Synthetic` views) | observed and simulated market observations; **two real values captured** | no | `[R-1]` | none — `cbdc_app` holds `INSERT` plus a narrow `SELECT`, no `UPDATE`, no `DELETE` | at Gate 4 |
| `ObservationConsumerPosition`, `ObservationHandoffCursor` | replay bookkeeping (consumer id, opaque XID, timestamp) | no | `[R-1]` | none; column-scoped `UPDATE` only | at Gate 4 |
| `ContextClaim` | what a dashboard displayed, as claimed by a client | **yes** (claiming user) | `[R-1]` | none — append-only, `INSERT` only | at Gate 4 |
| `QuarantinedEvent` | payloads refused at intake | no (provider payloads) | `[R-1]` | none — `SELECT, INSERT` and nothing else | at Gate 4 |
| `ReviewRecord` | human review decisions | **pseudonymous** — opaque `reviewerRef` | `[R-1]` | none — append-only; it **is** the review audit record (**D-7**) | at Gate 4 |
| `ReviewerIdentity` | reviewer enrolment | **yes** | `[R-1]` | none — append-only; a deactivated reviewer cannot be re-enrolled (3.6-S **L-7**) | at Gate 4 |
| `KnowledgeUpdate` | reviewer-approved knowledge facts, with citation and evidence digest | **pseudonymous** | `[R-1]` | none — append-only ledger | at Gate 4 |

**Not in this table, deliberately:** the Phase 1 datasets, checkpoints and
experiment outputs under `data/` and `outputs/`. They are files in the
repository, not database rows, and they are governed by the AD-6 **T-7**
protected-paths gate.

## 4. What is already true and needs no decision

1. **Nothing can be erased today**, by any role, which is a stronger property
   than any retention schedule and is the reason this can wait.
2. **`Session` expiry is enforced** in `services/backend/src/auth/session.ts`
   (idle and absolute timeouts): an expired session grants nothing. The **row**
   remains, which is a retention question, not an authorization one.
3. **The pilot is private** (**D-16**): no exposed component accumulates
   user-attributable data, because no component is exposed. That is exactly why
   §5 is a **Gate 4 prerequisite** rather than a release blocker.

## 5. The exact owner decisions — UNDECIDED

Each is written so it can be recorded verbatim. **None is implemented, and
recording the first two implies no permission.**

> **R-1 — the periods.** For each family in §3, the retention period is
> `__________`. Recommended starting point, to be confirmed or replaced:
> **`SecurityEvent` 90 days** (aligning the figure AD-10 already names),
> **`AuditLog`, `ContextClaim`, `Session` 365 days**, **`ReviewRecord`,
> `ReviewerIdentity`, `KnowledgeUpdate` indefinite** (they are the audit record
> of a human decision and deleting them would destroy the evidence 3.6-L rests
> on), **`ObservationEvent` and the routing research records indefinite** while
> the data is synthetic or consists of the two captured real values.

> **R-2 — the deletion authority.** Deletion is performed by
> `__________`. **Recommended: the database owner, manually, from a
> documented maintenance script — never the application role.** Recording
> *"no deletion authority exists for the pilot"* is a complete answer and is
> the status quo.

> **R-3 — the privilege, if any.** Enforcement that needs a privilege requires
> **its own proposal, derived statement by statement**, in the form of
> `PHASE3_37S_HANDOFF_GRANT.md`, and **must not grant `DELETE` to `cbdc_app`**.
> Until such a proposal is granted, **no privilege changes**. This document
> seeks none.

> **R-4 — the Gate 4 prerequisite.** Retention enforcement is **N-8** in
> `PHASE3_GATE4_DECISION_PACK.md` §4: a **named prerequisite, not an accepted
> limitation**. Before an exposed pilot may run, R-1, R-2 and (if needed) R-3
> must be decided and the schedule in §3 must carry no `[R-1]` placeholder.

## 6. What this document does not claim

- It **enforces nothing**. No period in §3 is honoured by any code today.
- It **grants nothing** and **deletes nothing**.
- It is **not an independent review**: prepared under **D-26**, **D-20
  unsatisfied**.
- It **opens no gate**. Gates 1, 2 and 4 are unaffected; **Gate 4 remains
  CLOSED** and this adds one more prerequisite to it rather than removing any.
