# Phase 3.6-S — implementation authorization (synthetic-only)

**Status: v1.1, 4 December 2026 — GRANTED by the project owner.** The five §5 decisions were
answered as recorded in **§8**, and slices **S1 to S4 are implemented** on branch
`feature/phase3-target-b` (**§9**). The body below §7 is the authorization as proposed and is
unchanged apart from this status block and the new §8 and §9, so what was granted is substantially
what was read.

**3.6-S is NOT complete and NO exit is claimed.** No exit record exists, the milestone has not
exited, and §7's non-claims all stand. Prepared under **D-26** (solo governance: no independent
human review).

**v1.0, 4 December 2026 — PROPOSED.** Prepared under **D-26** on branch
`feature/phase3-target-b`.

**All four capability gates remain CLOSED (D-18).** **Gate 2** governs every knowledge-layer write
and **Gate 3** every provider and every site; neither moves. Operation is **synthetic-only** in the
private development environment (D-16). The **D-24 defaults are unchanged**: the generator and
`GET /v1/latest` stay the service default, and every feature added here is **off by default**.
`ppoProjected` stays **disabled** and the OpenAPI files stay **DRAFT** (`docs/PHASE2_API_CONTRACT.md`
v0.4 normative). **ScrapeGraphAI stays unapproved and is excluded** (§4 exclusion E-x6).

---

## 1. Approved inputs this slice builds on

| Input | What it fixes for 3.6-S |
|---|---|
| `docs/PHASE3_34S_EXIT.md` | **3.4-S REACHED.** 3.6 depends on 3.4-S, not on 3.5-S (scope §7.1) |
| `docs/PHASE3_AD12_SYNTHETIC_HARNESS.md` — **Part B approved** 3 Dec 2026 | §6.1's AD-4-fixed outcomes and quarantine reasons; §6.3's Stage 1E rules incl. the three-way $500,000 cap rule; §6.4's what-may-be-built-before-gates; §7's test hooks |
| `docs/PHASE3_AD11_AUDIT_PERSISTENCE.md` — approved, **AD11-D1 to D13, D15 decided** | **AD11-D1** separate schema (provisional); **AD11-D3** opaque mapped reviewer ID; **AD11-D4** refusal = a new record; **AD11-D5** synthetic/observed separation by table or schema + roles; **AD11-D6** retention (P-3/P-4 90 days, P-5/P-10 indefinite); **AD11-D9** reviewer ≠ submitter; **AD11-D12** non-payload digest in P-5 |
| `docs/PHASE3_AD10_THREAT_MODEL.md` v0.3 — approved, **AD10-D19** | Reviewer role required at action time; **no automatic self-review and no waiver path in code**; S-11 per-action reviewer check; §5.7 role allowlist |
| `docs/PHASE3_AD1_ARCHITECTURE.md` **v0.7 — APPROVED** | §2.2 placement of **C-11** quarantine store, **C-12** review queue, **C-13** extraction at milestone 3.6; §4.4's flow; §8's deliverable and gate mapping |
| `docs/PHASE2_API_CONTRACT.md` v0.4, `docs/PHASE3_D26_SOLO_GOVERNANCE.md` | Contract and governance constraints, unchanged |

### 1.1 Component placement — **verified, and it is satisfied**

3.5-S exit §9 prerequisite 3 reads as if an AD-1 component view for 3.6 were still missing. **It is
not.** `docs/PHASE3_AD1_ARCHITECTURE.md` (AD-1 Part 2) **v0.7** is **APPROVED for the §2.2 placement
and the §8 mapping** (26 November 2026) and its status block states that the approval **"satisfies
D-22's component-view condition for milestones 3.2–3.7 — the placement only"**. §2.2 places
**C-11** (durable quarantine store, zone Z3), **C-12** (human review queue, **Gate 2** for any
write) and **C-13** (extraction, **Gate 3** per site) at milestone **3.6**, with their "must not"
constraints, and §4.4 gives the announcement flow with the Gate 2 arrow absent before Gate 2.

**So prerequisite 3 is met for 3.6-S.** What §9 also says, and what stays true, is that **the final
AD-1 is an unwritten wave-4 deliverable** (AD-1 Part 2 §13). The final AD-1 is **not** a D-22
prerequisite; the approved **placement** is, and it exists. No new or revised AD-1 is needed to
start 3.6-S, and **revising `docs/PHASE3_AD1_COMPONENT_VIEW.md` v0.5 is still prohibited** (it would
suspend the D-24 authorization).

### 1.2 AD-12's own residue

AD-12 Part B is approved **as a document**; three of its items are **not** closed by it and are
therefore **out of 3.6-S scope**: the **second-reviewer** question (not answerable under D-26), the
**release of quarantined FX observations** (`[OPEN]`), and **§3.3's load modes** (DEFERRED, D-5).
AD-12 §8 limitation 4 — "nothing in it is implemented or tested" — is what this slice would change,
and only for the synthetic half.

---

## 2. Start prerequisites (all must hold before the first line of code)

| # | Prerequisite | State |
|---|---|---|
| 1 | 3.4-S reached | **Met** (`docs/PHASE3_34S_EXIT.md`) |
| 2 | AD-12 approved for 3.6's content, §3.3 load modes excluded | **Met**, with §1.2's residue excluded |
| 3 | Approved AD-1 component view for 3.6's components (D-22, F-1) | **Met** — §1.1 |
| 4 | A bounded owner authorization of its own, before any code | **This document, once approved** |
| 5 | No automatic knowledge write; synthetic items only | **Held by design** — §4 exclusions |
| 6 | ScrapeGraphAI unapproved | **Held** — C-13 excluded |
| 7 | The §5 owner decisions answered | **OPEN** |

---

## 3. Scope — four slices, synthetic-only

**3.6-S1 — synthetic announcement and holiday events.** Extend the D-24/A-4 synthetic generator to
emit `announcement` and `bank_holiday` envelopes carrying `REVIEW_REQUIRED`, behind a new
**off-by-default** flag. The envelope vocabulary already admits both types and that reason
(`services/backend/src/observations/envelope.ts`, `services/ingestion/cbdc_ingestion/validation.py`),
and the backend conformance check already refuses a `validated` announcement with no quarantine
reason, so this slice adds generation and fixtures, not vocabulary.

**3.6-S2 — durable quarantine store (C-11, P-4).** Persist withheld valid envelopes verbatim with
their quarantine reason, behind an off-by-default flag. Distinct from C-1's in-memory withholding,
which stores no payload and is unchanged. **Synthetic rows only** (AD-8 partial approval).

**3.6-S3 — review queue, reviewer identities and audit records (C-12, P-5, P-10).** List queued
items; approve or refuse each with an authenticated reviewer. An approval emits a **new** envelope
with `supersedes` set, copying the reviewed timestamps except `emitted_at` (AD-4 §6), and **means
display only — never a knowledge-layer write**. A refusal is a **new append-only record**
(AD11-D4). The reviewer reference is the **opaque P-10 id** mapped from the authenticated
`(iss, sub)` (AD11-D3); the name and email stay out of P-5. P-5 holds a **non-payload digest** of
its evidence (AD11-D12), so a P-4 row deleted by retention resolves as "deleted by retention"
rather than failing at read time. Each action also writes an existing-shape `AuditLog` row
(§4 lists the additive action values).

**3.6-S4 — extraction validation on synthetic items.** Validate an extracted item against the
AD-4 quarantine reasons and the Stage 1E rules: announcement text is **untrusted plain text, never
rendered as HTML and never an instruction to a model** (AD-4 §4); an item with no cited source is
refusable but never approvable; and a reviewed item **never writes a cap or any other fact**, with
the three-way $500,000 equality (`tests/test_stage1e.py::test_generator_cap_matches_knowledge_base_cap`)
left as the check that it did not.

### Exclusions (explicit)

| # | Excluded |
|---|---|
| E-x1 | **Any knowledge-layer write**, by any route, including a cap — **Gate 2**, CLOSED |
| E-x2 | Any real provider, site, credential, transport, egress, DNS, TLS or network route — **Gate 3**, CLOSED |
| E-x3 | **Real observed data on this path.** Quarantine and review hold **synthetic rows only** |
| E-x4 | `manual` observations — **DISABLED** under D-26; no `manual` source is registered and none may be; `confirmed: false` stays unimplemented (**E-14**) |
| E-x5 | The **second-reviewer** rule, the **quarantined-FX release** workflow, and AD-12 **§3.3 load modes** |
| E-x6 | **C-13 ScrapeGraphAI or any extraction tool** — unapproved. S4 validates items, it does not scrape or extract from a site |
| E-x7 | Any load or capacity test; **exit criterion 9 stays UNMET** and AD-8 §6.2.1 untouched |
| E-x8 | Any change to Phase 1, Phase 2 behaviour, the D-24 defaults, `ppoProjected`, the OpenAPI status, or `docs/PHASE3_AD1_COMPONENT_VIEW.md` v0.5 |
| E-x9 | Any PR, `main` merge or deployment. The work stays on `feature/phase3-target-b` |

---

## 4. Required migrations (additive; **not** authorized by this document)

One additive migration, three new tables and one enum value. **No destructive change, no trigger,
no separate schema, no new database role, no revocation.**

| # | Change | Authority | Note |
|---|---|---|---|
| M-1 | **`QuarantinedEvent`** (P-4): append-only; `eventId` unique, `subject`, `sourceId`, `reason`, `envelope` Json, `payloadHash`, `provenanceClass` default `"synthetic"`, `insertedAt` | AD-11 §3 P-4; AD-1 §2.2 C-11 | No FK to P-1 or P-2 |
| M-2 | **`ReviewRecord`** (P-5): append-only; `quarantineEventId`, `evidenceDigest`, `outcome` (`approved`\|`refused`), `reviewerRef` (P-10 id), `reason`, `supersedingEventId` nullable, `decidedAt` | AD-11 §3 P-5, AD11-D4, AD11-D12 | A refusal is a row, never an edit |
| M-3 | **`ReviewerIdentity`** (P-10): append-only mapping; `id` (the opaque reference), `issuer`, `subject` (unique together), `userId`, `active`, `createdAt`. Deactivation is a **new row** | AD-11 §3 P-10, AD11-D3 | No name or email in P-5 |
| M-4 | Enum `Role` gains **`reviewer`** | AD-10 §5.7, AD10-D19 | **Needs owner decision D-3 below**: a new role is an authorization change |
| M-5 | `AUDIT_ACTIONS` gains `REVIEW_APPROVE`, `REVIEW_REFUSE`; `AUDIT_ENTITY_TYPES` gains `ReviewRecord` | API contract §6.2 | Code constants, not a migration |

**Privilege gap, disclosed and unchanged.** `cbdc_app` writes these tables under the same
application role as 3.4-S's P-2/P-4 work and 3.5-S's `ContextClaim`. **AD11-D5's table-or-schema +
role separation is NOT implemented**: synthetic and observed rows are kept distinct **by query, not
by privilege**, exactly as 3.4-S exit **L-5** records. That is why **E-x3** forbids real observed
data on this path. **AD-11 Part A's privileges are untouched.** An `INSERT` grant on each new table
is required and is **part of what the owner is asked to grant** (D-4).

---

## 5. Minimum owner decisions needed before coding

| # | Decision | Why it cannot be assumed |
|---|---|---|
| **D-1** | **Approve this bounded 3.6-S scope, its exclusions and its §6 acceptance criteria.** | Prerequisite 4. Every slice so far has needed one |
| **D-2** | **How reviewer ≠ submitter (AD11-D9) is satisfied under D-26, with one human.** Proposed answer: **synthetic items have no human submitter** — the generator submits them, so the rule holds without a waiver, and **no waiver is created**. Confirm that reading, or require something else | AD11-D9 is "required, waivable only by a recorded owner waiver"; AD10-D19 forbids a waiver path in code and says a waiver is **never independent confirmation**. The proposal avoids needing one, but the reading is the owner's |
| **D-3** | **Approve the `reviewer` role** (M-4) and its AD-10 §5.7 claim-allowlist mapping, or direct that `analyst` reviews instead | A new role is an authorization change; the enum has only `viewer` and `analyst` |
| **D-4** | **Grant `INSERT` on the three new tables** to `cbdc_app`, and approve the additive migration M-1 to M-3 | AD-11 **E-12**: no migration or privilege change is authorized without it |
| **D-5** | **Confirm AD11-D6's retention is recorded but NOT implemented** in 3.6-S (no deletion job, no `cbdc_retention` role) | AD11-D13: never erase in the pilot; creating a deletion privilege would exceed this scope |

**No other decision is requested, and none of these opens a gate.**

---

## 6. Acceptance tests (to be written in the slice, after approval)

| # | Test | Asserts |
|---|---|---|
| A-1 | The synthetic generator emits `announcement` and `bank_holiday` with `REVIEW_REQUIRED`, deterministically for a seed | AD-12 §3.2 |
| A-2 | A `validated` announcement with no quarantine reason is **refused** | AD-4 §6; existing conformance rule still holds |
| A-3 | A quarantined item is **never served as a value** on any read path | AD-4 §6.1 |
| A-4 | Approval writes a **new** envelope with `supersedes`, copying the reviewed timestamps except `emitted_at`; the original row is unchanged | AD-4 §6 |
| A-5 | Refusal writes a **new** P-5 row; no row is ever updated or deleted | AD11-D4 |
| A-6 | P-5 holds the **opaque** reviewer reference; no name or email appears in P-5 or in any response | AD11-D3 |
| A-7 | An unauthenticated or non-reviewer actor is **refused**, and the refusal is logged as a P-7 security event | AD-10 S-11, §5.7 |
| A-8 | **No code path writes to `data/knowledge/` or the knowledge layer.** An import-boundary test asserts the review module imports neither `src/memory` nor any knowledge writer | D-4, Gate 2; AD-6 B-3 |
| A-9 | Announcement text is stored and returned as plain text, never as HTML, and never reaches a model prompt | AD-4 §4 |
| A-10 | `tests/test_stage1e.py::test_generator_cap_matches_knowledge_base_cap` still passes, unchanged | AD-12 §6.3 |
| A-11 | Non-interference: **AD-6 T-1, T-2, T-6, T-10** hold while the review flow runs | AD-12 §7 |
| A-12 | Every flag is **off by default**; with the flags off the service behaves exactly as at `9ad5dca` | D-24 defaults |
| A-13 | A P-5 row whose P-4 evidence is absent resolves as "deleted by retention", not an error | AD11-D12 |

The existing suites must stay green: root `tests/`, `services/ingestion` pytest, `services/backend`
tests, and the `phase3-observations` CI jobs.

---

## 7. What an exit record could and could not claim

**Could:** the review flow works end to end on **synthetic items, with no automatic write** — which
is scope §7.1's 3.6-S exit wording — and AD-12 §8 limitation 4 is closed for the synthetic half.

**Could not:** **no gate passes**; **no knowledge is written**; **no real announcement, site or
provider is involved**; **no extraction tool is evaluated** (that is C-13 under Gate 3); **no
capacity or latency evidence** (T6 aside, **exit criterion 9 stays UNMET**); **no privilege-level
provenance isolation** (AD11-D5 unimplemented; by query, not by privilege); **no second-reviewer
rule**; **no FX release workflow**; **no retention enforcement**; and under **D-26** every approval
here is **solo and unconfirmed** — a waiver is never independent confirmation, and `confirmed:
false` stays unimplemented (**E-14**). **Milestones 3.7, 3.3-L, 3.4-L, 3.5-L and 3.6-L stay
unauthorized.**

---

## 8. The owner's decisions, 4 December 2026 (GRANTED)

| # | Decision as granted |
|---|---|
| **D-1** | **The bounded synthetic scope of §3 is APPROVED**, with §3's exclusions E-x1 to E-x9 and §6's acceptance criteria. |
| **D-2** | **The generator submits; the human reviewer is a distinct principal. No self-review and no waiver.** Implemented **structurally**, not as an after-the-fact comparison: the intake route **refuses the `reviewer` role outright**, so a reviewer cannot submit at all and therefore can never decide an item they submitted. **No waiver exists, none is recorded, and there is no waiver path in the code** (AD10-D19), which a source-level test asserts. AD11-D9 is satisfied without invoking its waiver clause. |
| **D-3** | **The dedicated `reviewer` role is APPROVED.** AD10-D18 permits `reviewer` "only with AD-11", and AD-11 has been an approved document since 3 December 2026. The role is read from the seeded `User` row and **never from an IdP claim** (D-27 **R8**, AD10-D18), so **no IdP-driven authorization is introduced** and no claim allowlist was needed — §5's D-3 anticipated one, and it turned out not to be required. `reviewer` grants exactly one thing: deciding a quarantined synthetic item. It does **not** grant `ppoProjected`, which stays analyst-only under Gate 1. |
| **D-4** | **The three additive tables are APPROVED, with the minimum privileges: `SELECT, INSERT` and nothing else.** No UPDATE, no DELETE, so all three are append-only **by privilege**. `cbdc_retention` is granted **nothing** on them. SELECT is genuinely needed, unlike on `ContextClaim`: a reviewer reads the queue and the item, and the P-10 mapping is read to resolve the opaque reference. |
| **D-5** | **Retention enforcement is DEFERRED.** AD11-D6's values stay recorded in AD-11 §8 and unimplemented; no deletion job and no deletion privilege exist (AD11-D13 — the pilot never erases). |
| **D-6** | **Option (i) APPROVED, for synthetic 3.6-S only** (granted 4 December 2026, on `docs/PHASE3_36S_VERIFICATION.md` §2.4). A successful review mutation and its `SecurityEvent` write are made **atomic in one Prisma `$transaction`**, using the privileges already in effect — AD-10 §6.1's mechanism **(b)**, `cbdc_app`'s existing `INSERT` on `SecurityEvent`. A logging failure **rolls the mutation back and returns 503**. **AD10-D14's option (c), the `SECURITY DEFINER` function, is PRESERVED as the approved future design** and is not implemented (E-5, E-12). |
| **D-7** | **The S3 correction is RATIFIED.** **P-5 is the review audit record**; a review decision writes **no Phase 2 `AuditLog` entry**. S3's closing sentence and §4's **M-5** are **superseded** by contract §6.2's closed list and AD-10 §6 case (a). |

### 8.1 `ReviewerIdentity` uniqueness and deactivation — resolved before the migration

AD-11 P-10 requires an "append-only mapping" where "deactivation is a new row". Two obvious
schemas both fail:

- **`UNIQUE (issuer, subject)`** makes deactivation **impossible**: the new row cannot be inserted.
- **A unique index restricted to the *active* rows** never takes **effect**: with no UPDATE
  privilege the earlier active row remains, so the deactivation changes nothing.

**The resolution: two row kinds and a PARTIAL unique index.**

- `kind = 'enrolment'` — at most **one per (issuer, subject), ever**, enforced by
  `CREATE UNIQUE INDEX ... WHERE "kind" = 'enrolment'`. Its `id` **is** the stable opaque reviewer
  reference P-5 stores. It is a random UUID, not derived from the subject, so unlike a UUIDv5 of
  `(issuer, subject)` it cannot be brute-forced back to an IdP subject.
- `kind = 'deactivation'` — names the enrolment it revokes in `supersedesRef`, with its own partial
  unique index so "active" is a single `EXISTS` test rather than a count two concurrent revocations
  could skew. CHECK constraints hold each kind to its own shape.
- A reviewer is **active** iff an enrolment row exists and no deactivation row names it: a query
  over append-only rows, needing no UPDATE and deterministic under concurrency.

**Enrolment happens on first use**, so no new role, script or seeding step was added.

**Known limit, deliberate and recorded:** because the enrolment index is unique over **all**
enrolment rows, a deactivated reviewer **cannot be re-enrolled** — a second enrolment is refused by
the database. Re-enrolment is out of 3.6-S scope and would need an approved change (a generation
column in the index).

---

## 9. What is implemented on this branch

**Commands run, and their outcomes.** Every figure below is measured, not projected.

| Command | Result |
|---|---|
| `cd services\ingestion ; python -m pytest -q` | **1535 passed** |
| `cd services\backend ; npm test` | **2249 passed, 0 failed** |
| `cd services\backend ; npx tsc -p tsconfig.json --noEmit` | clean |
| `python -m pytest tests/` | **193 passed, 9 warnings** (the known `pct_change` FutureWarnings) |
| `python infra\testing\a4_demo\run_demo.py` | **30/30 checks across 6 scenarios** |
| `python infra\testing\a4_demo\run_fixture_demo.py` | 12 fixture cases and the breaker sequence, **RESULT: OK (0 failing)** |
| `bash scripts/verify-36s-privileges.sh` | **43/43 privilege checks as specified, RESULT: OK**, twice in a row |

### 9.1 The live privilege evidence (D-4)

`scripts/verify-36s-privileges.sh` starts a **disposable PostgreSQL 18 container**, applies **every
committed migration** with `prisma migrate deploy`, applies `infra/scripts/db-roles.sql` as the
owner, and runs `npm run db:roles:verify` as **`cbdc_app`**. It removes the container on exit and
touches no existing database. Measured, 4 December 2026:

- **43/43 privilege checks as specified, RESULT: OK** — the 23 that existed before, unchanged, plus
  **20 new ones**. The new checks prove, against a real database: `SELECT` allowed and `UPDATE` and
  `DELETE` **denied (42501)** on all three tables; `INSERT` allowed on all three; one decision per
  item **denied (23505)**; an approval without a superseding event **denied (23514)**; an `fx_rate`
  and a `real` provenance class in the quarantine store **denied (23514)**; a second enrolment per
  subject **denied (23505)**; and a deactivation row **allowed**.
- The migration applied cleanly, so `ALTER TYPE "Role" ADD VALUE 'reviewer'` is confirmed safe
  inside the migration transaction on PostgreSQL 18.
- A **second** run gives the same result, so the verifier is re-runnable against a database the
  first run already wrote to — which matters, because these tables cannot be cleaned up.

### 9.2 Files

| Area | Files |
|---|---|
| **S1** generator | `services/ingestion/cbdc_ingestion/announcements.py`, `services/ingestion/tests/test_announcements.py` |
| **S2–S4** backend | `services/backend/src/review/{port,validate,store,routes}.ts`, `services/backend/test/unit/review.test.ts` |
| Schema and migration | `services/backend/prisma/schema.prisma`, `prisma/migrations/20261204160000_phase36s_review_queue/migration.sql`, `test/unit/migration.test.ts` |
| Role and privileges | `services/backend/src/config/devTokens.ts`, `infra/scripts/db-roles.sql`, `services/backend/scripts/verify-db-roles.mjs`, `scripts/verify-36s-privileges.sh` |
| Wiring | `services/backend/src/app.ts`, `src/server.ts`, `src/config/config.ts` |

### 9.3 Three deviations from §3 and §4, each deliberate

1. **No `AuditLog` row is written** (§4's M-5 is withdrawn). AD-11 §3 makes **P-5 itself** the audit
   of decisions, and AD-11 Part A §3 sets the precedent that the Phase 3 tables write **no**
   `AuditLog` row, so contract §6 and Q19 stay unchanged. A refusal is recorded as a **`SecurityEvent`
   `authz_refused`**, a value the existing CHECK constraint already allows, so no migration touched
   `SecurityEvent`. Writing `AuditLog` would also have required the reviewer to exist in `User` with
   that table's `Restrict` foreign key, coupling a review to a Phase 2 table for no gain.
2. **The P-10 key is the principal, not the IdP subject.** AD11-D3 maps an authenticated
   `(iss, sub)`; under D-27 **R8** the IdP subject is *already* mapped to a seeded `User.id` before
   any authorization happens, and the role is read from that row. So the mapping is keyed
   `("cbdc.user", User.id)` and **the IdP subject is deliberately not copied into P-10** — one fewer
   place holding it, and the reference survives an IdP subject change.
3. **The intake does not recompute `payload_sha256`.** It checks the hash is well-formed. The RFC
   8785 canonicalizer lives in `observations/canonical.ts`, and AD-6 **B-3**'s import boundary —
   asserted by `test/unit/observationIsolation.test.ts` — forbids the review module from importing
   it; moving it to a neutral module would be a refactor of approved 3.4-S and 3.5-S code, which
   this slice is not authorized to make. Carried in the source as
   `shortcut: <the limit>, <when to upgrade>`.

### 9.4 Acceptance criteria against §6

A-1 to A-13 are all covered. A-10 is covered by the **root** suite's
`tests/test_stage1e.py::test_generator_cap_matches_knowledge_base_cap`, which still passes among the
193; it is deliberately **not** re-run from the backend suite, which must need no Python.

### 9.5 Two things found while implementing, both fixed

- **A throwing security log turned a 403 into a 500.** `sessionStore.ts` requires every factory
  taking a `SecurityLog` to wrap it in `neverThrows`, and the first version did not. Caught by its
  own test; fixed by `reviewDeps()`, which wraps once so no handler can forget. Authorization now
  fails **closed** on top of fail-open logging, as D-27 **C4** requires.
- **AD-10 §6 case (a) is no longer empty — disclosed, not solved.** D-27 recorded that case (a)
  (a database-backed privileged mutation to make atomic with its security-event write) was empty
  "only while AD10-D18 and R8 hold". D-3 changes AD10-D18's state, so a review decision is now such
  a mutation. **AD10-D14 / AD11-D10's definer function is NOT implemented (E-5)**, so a decision's
  P-5 insert and a refusal's `SecurityEvent` write are **not atomic**. This is a disclosed gap, it
  is not closed by this slice, and it belongs to whoever next revisits AD10-D14.

### 9.6 What this still does not do

Everything in §7 stands. In particular: **no gate passes**, **no knowledge is written**, **no real
announcement, site, provider, credential, transport or egress is involved**, **no extraction tool
is evaluated** (C-13 and ScrapeGraphAI stay unapproved), **no capacity or latency evidence** exists
and **exit criterion 9 stays UNMET**, **AD11-D5's privilege-level provenance separation stays
unimplemented** (synthetic and observed are distinct by query and a CHECK constraint, not by
privilege — 3.4-S exit L-5), the **second-reviewer rule** and the **quarantined-FX release
workflow** stay out of scope, **retention is unenforced**, and under **D-26** every approval here is
**solo and unconfirmed** — a waiver is never independent confirmation, and `confirmed: false` stays
unimplemented (**E-14**).

**No exit record exists and 3.6-S is not complete.** Milestones 3.7, 3.3-L, 3.4-L, 3.5-L and 3.6-L
stay unauthorized. The work stays on `feature/phase3-target-b`: **no PR, no `main` merge, no
deployment.**

### 9.7 CI evidence at commit `a7ea17d`

All four workflows **green** on `feature/phase3-target-b`: **20 check runs, 18 success, 2 skipped,
0 failures.**

| Workflow | Attempt | Result |
|---|---|---|
| `tests` | 1 | success |
| `phase2-docker` | 1 | success |
| `phase3-oidc-smoke` | 1 | success |
| `phase3-observations` | **2** | success, **12/12 jobs** |

**`phase3-observations` failed on attempt 1 and passed on the rerun, and the cause is recorded
here rather than glossed.** The one failing job was `phase34-handoff-e2e`, on the pre-existing
assertion **`A1b: delivers a row whose seq is lower but whose commitXid is higher`** in the Phase
3.4-S1 gap-safe replay suite. That test depends on two concurrent transactions producing a
particular `xid8`/`seq` interleaving, so it is **inherently racy**, and it exercises the observation
replay path, which this slice does not touch: the three new tables carry no relation, foreign key
or trigger to `ObservationEvent`, and no file under `src/observations/` was modified. **The same
job failed on attempt 1 and passed on attempt 2 at commit `ae8dd95`**, as `docs/PHASE3_35S_EXIT.md`
§4 records, so this is that known flake and not a regression from 3.6-S.

Two PostgreSQL `ERROR` lines in that job's log are **expected negative tests**, not faults: a
`provenanceClass` CHECK refusing `'invented'`, and a `FOR UPDATE NOWAIT` lock probe.

**`phase3-oidc-smoke` passing is the CI half of the D-4 evidence**: that workflow runs
`npm run db:roles:verify` as `cbdc_app` against the live Compose database, so the 20 new privilege
checks are exercised per run in CI as well as locally, with no workflow change required.

### 9.8 Not updated, deliberately

`docs/PHASE3_SCOPE.md` §7.1's 3.6 row and the root `CLAUDE.md` phase-status paragraph are **left
unchanged**. Both record milestone *exits*, and **3.6-S has not exited**: there is no exit record,
no exit was granted, and editing either would imply a milestone state that does not exist.
