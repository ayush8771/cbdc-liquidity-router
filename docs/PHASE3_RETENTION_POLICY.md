# Retention position and schedule — the Option B pilot

**Status: `[R-1, R-2, R-3, R-4 and R-5 are all DECIDED. The periods are adopted
and §3 carries one for every table family; the maintenance implementation is
authorized and exercised on DISPOSABLE DATABASES ONLY; the privilege R-3 would
need is PREPARED AND UNAPPLIED; and R-5 approves OPTION A -- the pre-existing
cbdc_retention grants and the Session DELETE exception are PRESERVED, for
private use, with the §1.1 disclosure standing. Nothing is enforced on any real
database, no grant changed, and N-8 remains mandatory before exposure.]` v3.0,
8 December 2026.**
Prepared under **D-26: no independent human review of this document exists, and
D-20 is NOT satisfied.**

**This document introduces no permission.** No role is created, no `DELETE`,
`TRUNCATE` or `UPDATE` is granted, no migration is written, no trigger is added
and no row is deleted anywhere. **`cbdc_retention`'s grants are unchanged** — and
see the **measured correction in §1.1**: it is *not* granted nothing.

It exists because a document that *states* a retention period and a system that
ignores it is worse than a system with no stated period — and `AD-10` §6's
Storage row names **90 days** for the security-event table while nothing
implements it.

---

## 1. The position, effective now

**For the pilot, retention is unenforced, and append-only-by-privilege is the
recorded position** (owner decision **D-5**).

- **No application role holds `DELETE` or `TRUNCATE` on any audit, observation,
  quarantine, review or knowledge table**, so no role can erase a quarantined
  item, a review decision, an observation event or a knowledge update. Measured
  live, 8 December 2026: for `AuditLog`, `ContextClaim`, `ReviewRecord`,
  `KnowledgeUpdate`, `QuarantinedEvent` and `ObservationEvent` the set of
  application roles holding `DELETE` is **empty**.
- **Two exceptions exist and are NOT what this project's summaries say** — see
  **§1.1**.
- That is a **control**, not an oversight: it is the only database-level
  integrity guarantee the project has, and it must not be traded away to obtain
  retention.
- **`AD-10` §6's 90-day figure is recorded here as aspirational and NOT in
  effect.** No document should claim it as an implemented control until §5's
  decisions are taken.

### 1.1 A measured correction: `cbdc_retention` is NOT granted nothing

**Found by running the authorized implementation's own evidence check on
8 December 2026, not by reading a document.** The first version of that check
asserted *"`cbdc_app` holds no `DELETE`"* and *"`cbdc_retention` is granted
nothing"* — the two claims this project repeats in a dozen records, including an
earlier version of this one — and **both failed against the shipped
`db-roles.sql`**.

What is actually true, read from `information_schema.role_table_grants` on a
live PostgreSQL 18 with the unchanged `db-roles.sql` applied:

| Claim as usually written | Measured |
|---|---|
| *"`cbdc_app` has no `DELETE` on any table"* | **`cbdc_app` may `DELETE` from `Session`**, and from nothing else. This is deliberate and documented at source: AD-10 §5.6 carves `Session` out of the append-only rule, and `db-roles.sql:77` grants it. The file's own header is precise — *"no `UPDATE` and no `DELETE` on any **business or audit** table"* — and the blanket restatements drop that scope |
| *"`cbdc_retention` is granted nothing"* | **FALSE for two tables.** `db-roles.sql:293` reads `GRANT SELECT, DELETE ON "Session", "SecurityEvent" TO cbdc_retention;` — **four grants**, present since the role was created. It is granted nothing on `AuditLog`, `ContextClaim`, `ReviewRecord`, `KnowledgeUpdate`, `QuarantinedEvent`, `ObservationEvent`, the cursors and the views, which is where the per-table comments in `db-roles.sql` are careful and correct |

**Why it matters, in both directions.**

- **The integrity claim survives where it counts.** No application role can
  erase a quarantined item, a review decision, an observation event, a knowledge
  update, an audit row or a displayed-context claim. That was measured, table by
  table, and is the property the project actually relies on.
- **But `SecurityEvent` is not append-only against `cbdc_retention`.** A role
  exists that can delete security events, and its password is in the secret set
  `db-roles.sql` consumes. Nothing reads that credential —
  `infra/compose*.yaml` passes it to no container — so there is no path today;
  the capability is nonetheless real, undisclosed in the summaries, and it is
  **exactly** the capability the owner's R-2 instruction says must come with a
  statement-by-statement record. For `SecurityEvent` and `Session` that record
  was never written, because the grant predates the instruction.
- **It changes `PHASE3_RETENTION_GRANT_PROPOSAL.md`**: half of what that
  document proposed already exists. See its §2.1.

**Nothing was changed in response.** No grant was added, removed or narrowed:
`db-roles.sql` is untouched, and this is a disclosure, not a remediation. **The owner
DECIDED this on 8 December 2026: R-5, option A — the grants are KEPT for private
use, with the `Session` `DELETE` exception preserved and this disclosure
standing.** See §5's **R-5** for the four terms it is conditional on.

## 2. Why the obvious fix is the wrong one

Granting `DELETE` to `cbdc_app` would let the application erase its own audit
trail, its own review decisions and its own observation history. Every
append-only property the project has proved — 3.6-S's 43/43 live checks, 3.7-S's
minimal handoff grants, 3.4-L's column-scoped cursor `UPDATE` — exists to make
that impossible. **A retention mechanism must therefore be a separate,
owner-run maintenance path, never a capability of the serving role.**

## 3. The schedule, per table family — **R-1 DECIDED, 8 December 2026**

The owner adopted these periods on 8 December 2026. **Every family now carries a
period; none is blank.** The **mechanism is still "none — append-only by
privilege"** on every row: adopting a period is not enforcing it, and nothing in
the running system deletes anything.

Horizons are measured from the row's own timestamp unless a different clock is
named. "**Pilot + 365 days**" means the pilot's end date plus 365 days, for
controlled archival review — it is **not** a rolling window and nothing expires
while the pilot runs.

| Table | Data class | Personal data? | **Period (R-1)** | Clock | Mechanism today | Review |
|---|---|---|---|---|---|---|
| `SecurityEvent` | security-relevant events | **yes** (actor id where present) | **90 days** | `createdAt` | none — append-only | at Gate 4 |
| `Session` | authenticated session records | **yes** | **365 days** | `createdAt` | none; expiry is enforced in code, rows remain | at Gate 4 |
| `AuditLog` | Phase 2 audit trail | **yes** (actor id) | **365 days** | `createdAt` | none — append-only | at Gate 4 |
| `ContextClaim` | what a dashboard displayed, as claimed | **yes** (claiming user) | **365 days** | `createdAt` | none — append-only, `INSERT` only | at Gate 4 |
| `User` | pilot user identity (id, email, role) | **yes** | **while active, then 365 days after deactivation** | **none exists — see C-1** | none — no role holds DELETE | at Gate 4 |
| `ReviewerIdentity` | reviewer enrolment and deactivation rows | **yes** | **while active, then 365 days after deactivation** | the deactivation row's `createdAt` | none — append-only | at Gate 4 |
| `ReviewRecord` | human review decisions | **pseudonymous** — opaque `reviewerRef` | **pilot + 365 days** | `createdAt` | none — append-only; it **is** the review audit record (**D-7**) | at Gate 4 |
| `QuarantinedEvent` | payloads refused at intake | no (provider payloads) | **pilot + 365 days** | `createdAt` | none — `SELECT, INSERT` only | at Gate 4 |
| `KnowledgeUpdate` | reviewer-approved knowledge facts | **pseudonymous** | **pilot + 365 days** | `createdAt` | none — append-only ledger | at Gate 4 |
| `ObservationEvent` (and the `…Observed` / `…Synthetic` views) | observed and simulated observations; **two real values captured** | no | **pilot + 365 days** | `createdAt` | none — `INSERT` plus a narrow `SELECT`; no `UPDATE`, no `DELETE` | at Gate 4 |
| `ObservationConsumerPosition`, `ObservationHandoffCursor` | replay bookkeeping (consumer id, opaque XID, timestamp) | no | **pilot + 365 days**, and **not before the events they point at** (**C-4**) | `updatedAt` | none; column-scoped `UPDATE` only | at Gate 4 |
| `TransactionRequest`, `RoutingDecision`, `Allocation`, `Comparison`, `Explanation` | synthetic routing research records | no | **pilot + 365 days** | `createdAt` | none | at Gate 4 |

**Not in this table, deliberately:** the Phase 1 datasets, checkpoints and
experiment outputs under `data/` and `outputs/`. They are files in the
repository, not database rows, and the AD-6 **T-7** protected-paths gate governs
them.

### 3.1 Legal and integrity conflicts in the adopted schedule — **FLAGGED, not resolved**

R-1 asked for these to be flagged. Each is a reason a period cannot simply be
executed; **none is resolved here**, and **C-1 and C-2 need an owner answer
before any enforcement runs on data that matters**.

| # | Conflict | Why it blocks naive enforcement | What it would take |
|---|---|---|---|
| **C-1** | **`User` has no deactivation concept and no timestamp at all.** The model has `id`, `email`, `role` and relations — **no `createdAt`, no `isActive`, no `deactivatedAt`** | *"while active, then 365 days after deactivation"* is **not computable** for `User` today. There is nothing to measure the horizon from | A schema change (a nullable `deactivatedAt`), which is **not authorized** and is a migration. Until then `User` is **retained indefinitely in practice**, and the adopted period is **aspirational for this one table** |
| **C-2** | **Deleting a `User` breaks four foreign keys**: `TransactionRequest`, `Comparison`, `AuditLog` and `Session` all reference it, and the research and audit families are retained **longer** (pilot + 365, and 365 days) than a deactivated user would be | A delete would either be refused by the database or would cascade and destroy records that are explicitly retained | **Deletion must be ordered: never remove a `User` while any retained row references it.** The implementation enforces this as a refusal, not a cascade |
| **C-3** | **`SecurityEvent` 90 days vs `AuditLog` 365 days.** A security event and the audit row it accompanies tell one story | After 90 days the audit trail keeps the action and loses the security event, which can make an incident unreconstructable from the database alone | Accepted by **R-1** as adopted. It aligns the figure AD-10 §6 already names; the shorter period is the owner's decision and is recorded as such |
| **C-4** | **Deleting `ObservationEvent` rows can silently skip a consumer.** Replay is ordered on `(commit_xid, seq)` and a position is a watermark; events deleted *behind* a consumer that is behind the horizon are never delivered | At-least-once delivery becomes **at-most-once** for that consumer, which is loss, not redelivery | Enforcement must refuse to delete any event at or beyond the **oldest** `ObservationConsumerPosition`. The implementation does. The periods above make this unlikely (pilot + 365) but not impossible |
| **C-5** | **`KnowledgeUpdate` and `ReviewRecord` are the evidence 3.6-L was granted on.** Deleting them destroys the record of a human decision | A granted milestone's evidence would become unverifiable from the database | Mitigated, not resolved: the **durable** record of the 3.6-L write is the committed evidence JSON `infra/govuk_fetch/evidence/review_knowledge_write_20261207T142220Z.json`, which no retention job touches. The database rows carry pilot + 365 for that reason |
| **C-6** | **Every period conflicts with append-only-by-privilege.** No role holds `DELETE` or `TRUNCATE` on any of these tables, deliberately | **No period above can be executed by any existing role.** That is a control, not a defect | **R-3**: a separate owner-run path with its own statement-by-statement grant, prepared and **UNAPPLIED** in `PHASE3_RETENTION_GRANT_PROPOSAL.md`. **`cbdc_app` is never granted deletion** |
| **C-7** | **Legal minimisation points the other way for `Session` and `ContextClaim`.** Both are user-attributable and 365 days is long for a research pilot that needs neither | Not an integrity problem; a data-protection one, and it is the owner's to weigh | Recorded as adopted. A shorter period is a later R-1 amendment, not an implementation change |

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

> **R-5 — the pre-existing `cbdc_retention` grants. DECIDED, 8 December 2026:
> OPTION A, for private use.** The owner's words: *"Approve Option A for
> private use; preserve existing grants and Session DELETE exception."*
>
> **What is approved:** `cbdc_retention` **keeps** `SELECT, DELETE` on
> **`Session`** and **`SecurityEvent`** exactly as `infra/scripts/db-roles.sql`
> line 293 grants them, and **`cbdc_app` keeps `DELETE` on `Session`** — the
> AD-10 §5.6 exception that makes `Session` the one mutable table. **Nothing is
> granted, revoked or narrowed**, `db-roles.sql` is unchanged, and option (b)'s
> column-scoping and option (c)'s revocation are **not taken**.
>
> **What the approval is conditional on, and these are the terms:**
> **(1) private use only** — it is approved for the private development
> environment (**D-16**); exposure is **Gate 4** and an **E-8** reviewer should
> see §1.1's residual; **(2) the disclosure stands** — every forward-looking
> record now says `cbdc_retention` holds those four grants rather than
> "nothing", and `SecurityEvent` is **not** append-only against that role;
> **(3) no credential path to a running service** — stated precisely, because
> the looser version is false: the password **is** passed to the **one-shot
> `db-roles` applier**, which must set it (`ALTER ROLE … PASSWORD`) and then
> exits. **No long-running service receives it** — not the backend, the web
> container, the engine or the ingestion component — so nothing that serves a
> request can authenticate as `cbdc_retention`. A test asserts exactly that;
> **(4) the capability stays unused** — the maintenance path runs as the
> container's existing superuser, so it does not rely on these grants, and
> `cbdc_app` is never granted deletion.

> **R-4 — the Gate 4 prerequisite (DECIDED as a requirement, UNMET as a
> state).** Retention enforcement is **N-8** in
> `PHASE3_GATE4_DECISION_PACK.md` §4: a **named prerequisite, not an accepted
> limitation**. **R-1 is now decided and §3 carries a period for every family**,
> so what remains before an exposed pilot may run is: **R-3** (the privilege, if
> a non-superuser path is wanted — prepared and unapplied), **C-1**'s residual (there is
> still no `User` deactivation timestamp in the schema, so the horizon must be
> supplied by the operator — see §3.2), and enforcement actually running on
> something other than a disposable database. **R-5 is decided** (option A,
> private use). **N-8 remains MANDATORY and
> UNMET.**

## 6. What this document does not claim

- It **enforces nothing**. No period in §3 is honoured by any code today.
- It **grants nothing** and **deletes nothing**.
- It is **not an independent review**: prepared under **D-26**, **D-20
  unsatisfied**.
- It **opens no gate**. Gates 1, 2 and 4 are unaffected; **Gate 4 remains
  CLOSED** and this adds one more prerequisite to it rather than removing any.
