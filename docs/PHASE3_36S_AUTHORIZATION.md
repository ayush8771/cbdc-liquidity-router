# Phase 3.6-S — PROPOSED implementation authorization (synthetic-only)

**Status: v1.0, 4 December 2026 — PROPOSED. NOT APPROVED. No code, test, migration, privilege
change, role, schema or deployment is authorized by this document.** Prepared under **D-26** (solo
governance: no independent human review) on branch `feature/phase3-target-b`.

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
