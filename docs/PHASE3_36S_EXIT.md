# Phase 3.6-S — synthetic exit record

**Status: v1.1, 4 December 2026 — GRANTED by the project owner. Milestone 3.6-S is REACHED.**
The grant is recorded in **§10**. It was given on this record, on the passing CI at **`77b65a8`** of
branch `feature/phase3-target-b` (§3.3), and with an **explicit ratification of migration
`20261204200000`**, which widens the `SecurityEvent` action CHECK constraint (**L-8**).

**It is a milestone exit, not a gate.** **All four capability gates remain CLOSED (D-18)**,
**official exit criterion 9 remains UNMET**, operation is **synthetic-only**, the **D-24 defaults
are unchanged**, and **every §6 non-claim and every §7 limitation L-1 to L-8 is preserved as part of
the grant**. **Milestone 3.7 is NOT authorized** (§11).

The body below §9 is the record as proposed and is unchanged apart from this status block, §3.3's CI
evidence and the new §10 and §11, so what was granted is substantially what was read.

**v1.0, 4 December 2026 — PROPOSED.** Prepared under **D-26** (solo governance: no independent
human review) on branch `feature/phase3-target-b`. Nothing in this document passes a gate, approves
a provider, enables egress, admits real observed data or asserts deployment readiness.

**A milestone exit, not a gate** — exactly as for 3.3-S, 3.4-S and 3.5-S.
**All four capability gates remain CLOSED (D-18).** **Gate 2** governs every knowledge-layer write
and **Gate 3** every provider and site; neither moves. Operation is **synthetic-only** in the
private development environment (D-16). The **D-24 defaults are unchanged**: the generator and
`GET /v1/latest` remain the service default, `REVIEW_QUEUE` is **off by default**, `ppoProjected`
stays **disabled** and the OpenAPI files stay **DRAFT** (`docs/PHASE2_API_CONTRACT.md` v0.4
normative).

**The §6 non-claims and the §7 limitations L-1 to L-8 are part of what is proposed, not caveats
attached to it.**

---

## 1. Authority

| Record | What it fixes |
|---|---|
| `docs/PHASE3_36S_AUTHORIZATION.md` **v1.1** | The bounded 3.6-S scope, its exclusions E-x1 to E-x9, the §6 acceptance criteria, and owner decisions **D-1 to D-7** |
| `docs/PHASE3_36S_VERIFICATION.md` **v1.0** | The four verification items, the measured evidence, and the resolutions of §7 |
| `docs/PHASE3_AD12_SYNTHETIC_HARNESS.md` | Part B §6: the quarantine and review flow, §6.4's what-may-be-built-before-gates |
| `docs/PHASE3_AD11_AUDIT_PERSISTENCE.md` | P-4, P-5, P-10; AD11-D3, D4, D5, D6, D12 |
| `docs/PHASE3_AD10_THREAT_MODEL.md` §6, §6.1 | Case (a), its mechanisms, AD10-D14, AD10-D18, AD10-D19 |
| `docs/PHASE3_AD1_ARCHITECTURE.md` **v0.7** | §2.2's C-11, C-12 placement at 3.6 and §4.4's flow; satisfies **D-22** for 3.2–3.7 |
| `docs/PHASE2_API_CONTRACT.md` §6.2 | The audit rule's closed list |

**The milestone's prerequisites held before any code was written**: 3.4-S reached; AD-12 approved
for 3.6's content with §3.3's load modes excluded; an approved AD-1 component view (**D-22**); a
bounded authorization of its own; no automatic knowledge write; ScrapeGraphAI unapproved.

---

## 2. The exit requirement, and whether it is met

Scope §7.1's 3.6-S exit reads: **"the review flow works end to end on synthetic items, with no
automatic write."**

| Half | State | Evidence |
|---|---|---|
| **The review flow works end to end on synthetic items** | **MET** | §3: 49 checks through the real Nginx proxy with the backend on `cbdc_app`, on an item from the real S1 generator |
| **With no automatic write** | **MET** | §4: no code path reaches the knowledge layer, asserted structurally, and **Gate 2 remains CLOSED** |

---

## 3. What was built, slice by slice

| Slice | Delivered |
|---|---|
| **3.6-S1** | `cbdc_ingestion/announcements.py` — deterministic `announcement` and `bank_holiday` envelopes, **always `quarantined` with `REVIEW_REQUIRED`** (AD-4 §6), with no path that can emit `validated`. Wired into **no service route**; a harness CLI emits JSON lines. Text is printable ASCII and plainly SYNTHETIC, and names no institution, rate or cap |
| **3.6-S2** | `QuarantinedEvent` (**P-4**, C-11) — the durable store, synthetic-only by CHECK constraint, holding the envelope verbatim |
| **3.6-S3** | `ReviewRecord` (**P-5**, C-12) and `ReviewerIdentity` (**P-10**); three routes under `/api/rt/v1/review`; opaque reviewer references; **P-5 is the audit of decisions** (D-7) |
| **3.6-S4** | `review/validate.ts` — the closed AD-4 intake for the two reviewable types, refusing `fx_rate`, anything non-synthetic, anything already `validated`, a submitter-asserted review, and non-ASCII or control characters |

### 3.1 Measured evidence

| Command | Result |
|---|---|
| `bash infra/scripts/review_stack.sh` | **49 passed, 0 failed. RESULT: OK** |
| `cd services\backend ; npm test` | **2261 passed, 0 failed** |
| `cd services\backend ; npx tsc -p tsconfig.json --noEmit` | clean |
| `PGPORT_OVERRIDE=... bash scripts/verify-36s-privileges.sh` | **43/43 privilege checks as specified, RESULT: OK**, twice |
| `bash infra/scripts/a1b_diagnose.sh 15` | **15 passed, 0 failed** |
| `cd services\ingestion ; python -m pytest -q` | **1535 passed** |
| `python -m pytest tests/` | **193 passed, 9 warnings** (the known `pct_change` FutureWarnings) |
| `python infra\testing\a4_demo\run_demo.py` | **30/30 checks across 6 scenarios** |
| `python infra\testing\a4_demo\run_fixture_demo.py` | **RESULT: OK (0 failing)** |

### 3.2 The end-to-end run, through Nginx and on the application role

`infra/scripts/review_stack.sh`, with the **test-only** overlay `infra/compose.review-test.yaml`:

- every request crosses the **published Nginx port**, and the run asserts the backend's own port
  **4000 is not reachable from the host** (AD-1 §7.4);
- the backend connects as **`cbdc_app`**, so a missing `GRANT`, a forbidden `UPDATE` or a `create`
  where `createMany` is required fails there — the class of gap the 3.5-S2 `ContextClaim` grant
  closed, which passed on the owner role and failed on `cbdc_app`;
- the item reviewed comes from the **real S1 generator**, not a fixture written for the test;
- the run reads **P-4, P-5, P-10, `SecurityEvent` and `AuditLog` back from the database**, and
  confirms from `cbdc_app` itself that `UPDATE` and `DELETE` on a review record are refused.

### 3.3 CI evidence at `77b65a8`, which the grant was given on

All four workflows **green on attempt 1 — no rerun**: **20 check runs, 18 success, 2 skipped,
0 failures.**

| Workflow | Attempt | Result |
|---|---|---|
| `tests` | 1 | success |
| `phase2-docker` | 1 | success |
| `phase3-oidc-smoke` | 1 | success — this is the job that runs `db:roles:verify` as `cbdc_app` against the live Compose database, so the privilege checks run per commit in CI |
| `phase3-observations` | 1 | success, **12/12 jobs** |

`phase3-observations` passing **first attempt** is itself evidence for §7.1: the
`phase34-handoff-e2e` job needed a rerun at both `ae8dd95` and `a7ea17d` because of A1b, and the
corrected test removed that.

---

## 4. The four properties that matter, and how each is held

### 4.1 No knowledge is written — Gate 2 stays CLOSED

Held **by construction**, not by intention: `src/review/` imports no routing, mapper,
inference-client, observation, database-layer or memory module, and its code names no knowledge
path, no `StaticMemoryProvider`, no `CogneeMemoryLayer`, no `load_knowledge` and not the
`$500,000` cap. An approval produces a P-5 row and a superseding event id and stops; the response
says so in words (`display_only; no knowledge-layer write (Gate 2 is closed)`). The Stage 1E
three-way cap test still passes among the root suite's 193.

### 4.2 The reviewer is never the submitter — D-2, with no waiver

Enforced **structurally**: the intake route **refuses the `reviewer` role outright**, so a reviewer
cannot submit at all and can never decide an item they submitted. **AD11-D9 is satisfied without
invoking its waiver clause; no waiver exists and none is recorded**, and a source-level test asserts
there is **no waiver path in the code** (AD10-D19). The Compose run confirms the stored submitter is
the analyst and never the reviewer.

### 4.3 Append-only — by privilege, not by convention

`cbdc_app` holds **`SELECT, INSERT` and nothing else** on all three tables (owner **D-4**): no
`UPDATE`, no `DELETE`. `npm run db:roles:verify` asserts it against a live PostgreSQL 18 —
**43/43**, including `permission denied (42501)` for every `UPDATE` and `DELETE` — and
`cbdc_retention` is granted **nothing** on them, so **no role in the system can erase a quarantined
item or a decision** (**D-5**, AD11-D13).

### 4.4 A decision cannot exist without its durable record — D-6 option (i)

AD-10 §6 case (a) names "a review approval or refusal, a reviewer-identity row in the P-10 family".
For each, the `SecurityEvent` is written **in the same transaction** as the mutation, so **both
exist or neither does**. A logging failure **rolls the mutation back** and the route answers
**503 with `Retry-After: 5`**; the refusal goes to the stdout fallback, which AD-10 §6 states is
never sufficient evidence for case (a) — which is exactly why the mutation must not stand.

The mechanism is AD-10 §6.1's option **(b)**, `cbdc_app`'s **existing** `INSERT` on
`SecurityEvent`, in effect since Phase 3.2. **AD10-D14's option (c), the `SECURITY DEFINER`
function, is PRESERVED as the approved future design** and is not implemented (E-5, E-12).

An **authorization refusal** stays **fail open** and outside every transaction, which is AD-10 §6's
default: it mutates nothing, so there is nothing to be atomic with, and a test asserts a throwing
logger still yields 403 rather than 500.

### 4.5 `ReviewerIdentity` uniqueness and deactivation

Two row kinds with a **partial** unique index over the enrolment rows: at most one enrolment per
`(issuer, subject)` ever, while a deactivation row can always be inserted. A plain
`UNIQUE (issuer, subject)` would make AD-11 P-10's "deactivation is a new row" impossible, and an
index restricted to the active rows could never take effect without an `UPDATE` privilege this role
must not hold. The enrolment row's random `id` is the opaque P-5 reference — not a UUIDv5 of the
subject, which would be brute-forceable.

---

## 5. Migrations and privileges

| # | Change | Authority |
|---|---|---|
| 1 | `20261204160000_phase36s_review_queue` — three append-only tables (**P-4, P-5, P-10**), their keys, indexes, CHECK constraints and two **partial** unique indexes, and the `reviewer` enum value | **D-3**, **D-4**; AD10-D18 permits `reviewer` "only with AD-11", approved 3 December 2026 |
| 2 | `20261204200000_phase36s_review_security_events` — **widens** `SecurityEvent_action_check` with `review_approved`, `review_refused`, `reviewer_enrolled` | **D-6**; see **L-8** |
| 3 | `infra/scripts/db-roles.sql` — `GRANT SELECT, INSERT` on the three tables to `cbdc_app` | **D-4** |

**No role is created or altered, no `REVOKE` is issued, and no trigger, view, definer function or
separate schema is created.** AD-11 Part A remains the **only database enforcement in effect**,
Part C of the 3.4-S4 proposal stays **UNAPPLIED**, and AD11-D2's append-only triggers stay a
proposal. The role is read from the seeded `User` row and **never from an IdP claim** (D-27 **R8**),
so **no IdP-driven authorization is introduced**.

---

## 6. Non-claims — part of what is proposed

- **No gate passes.** All four capability gates remain **CLOSED**.
- **No knowledge is written**, by any route, including a cap. Phase 1 knowledge population remains
  a **Gate 2** requirement and is deferred.
- **No real provider, site, credential, transport, egress, DNS, TLS or network route** is involved,
  and **no real network fault has been exercised**. The live-transport set stays outstanding.
- **No extraction tool is evaluated.** C-13 and **ScrapeGraphAI stay unapproved**; S4 validates an
  extraction block that arrived with an item, and runs nothing.
- **Official exit criterion 9 remains UNMET.** No load test exists for this path, AD-8 §6.2's
  envelope has never been driven, and §6.2.1's escalation is untouched.
- **No capacity or latency evidence** for the review routes: nothing was timed.
- **`manual` observations remain DISABLED** (D-26), no `manual` source is registered and none may
  be, and **`confirmed: false` stays unimplemented (E-14)**.
- **Under D-26 every approval here is solo and unconfirmed.** A waiver is never independent
  confirmation.
- **Nothing is reachable beyond host loopback**, and **no PR, `main` merge or deployment** exists.

---

## 7. Limitations — part of the grant, if given

| # | Limitation |
|---|---|
| **L-1** | **Synthetic-only, and real observed data must not be admitted on this path.** The intake requires all four AD-4 §3.2 synthetic markers and a CHECK constraint pins `provenanceClass` to `synthetic`. |
| **L-2** | **AD11-D5's privilege-level provenance separation is NOT implemented.** Synthetic and observed data are kept apart **by query and by a CHECK constraint, not by privilege** — the same limitation 3.4-S exit **L-5** records. |
| **L-3** | **Retention is unenforced** (**D-5**). AD11-D6's values stay recorded and unimplemented; no deletion job and no deletion privilege exist. A P-5 row whose P-4 evidence were removed would resolve as "deleted by retention" (AD11-D12), but nothing removes evidence today. |
| **L-4** | **The OIDC review-session path is untested.** The end-to-end run uses the **`AUTH_MODE=dev` bearer-token** stack (`ALLOW_DEV_AUTH`, D-28) with the backend on `cbdc_app`. The privilege split, the Nginx route and the role check are the same code either way, but the **session-cookie path for these three routes is unexercised**. **Recorded as a Phase 3.7 limitation** by owner decision, in `docs/PHASE3_SCOPE.md` §7.1's 3.7 row. |
| **L-5** | **The second-reviewer rule and the quarantined-FX release workflow stay `[OPEN]`** in AD-12 §6.2. The second-reviewer question is not answerable under D-26, and no FX observation can enter this path at all (the intake refuses `fx_rate`). |
| **L-6** | **The intake does not recompute `payload_sha256`**; it checks the hash is well formed. The RFC 8785 canonicalizer sits behind AD-6 **B-3**'s import boundary, and moving it would be a refactor of approved 3.4-S and 3.5-S code. Carried in the source as a `shortcut:` comment with its upgrade condition. |
| **L-7** | **A deactivated reviewer cannot be re-enrolled.** The enrolment index is unique over all enrolment rows; re-enrolment would need an approved change (a generation column in the index). No deactivation flow is exposed in 3.6-S: rows can only be inserted by an approved change. |
| **L-8** | **D-6 required one migration the grant did not foresee.** The privileges are unchanged, but AD11-D8's `SecurityEvent` action CHECK set had **no value** for any case (a) mutation, so the fail-closed write was unexecutable without widening it. That widening is a **SCHEMA change, disclosed as such**; it is a strict **superset** (asserted value by value) and creates no role, grant, trigger, view, function or schema. **It also records a gap in AD-10**: §6's Events row and AD11-D8's set do not list the case (a) mutations §6 case (a) demands events for, and AD-10's catalogue should absorb the three values when it is next revised. |

### 7.1 One pre-existing test was corrected, under its own authorization

`observationReplay.test.ts`'s **A1b** was corrected as a **test-only** change, authorized on
4 December 2026 (`docs/PHASE3_36S_VERIFICATION.md` §4, §7.3). Its stated premise — that `nextval`
reserves a sequence value "before it has an XID" — was false: `nextval` assigns a real transaction
id exactly when it WAL-logs the sequence, and the parked writer then pinned the watermark so the
reader **correctly** withheld the row. The reservation now happens in a committed statement of its
own. **Both original assertions stand verbatim, two preconditions are now asserted rather than
assumed, and no retry, tolerance window or skip was introduced**: an environment that pins the
watermark still fails the test, now naming the precondition it broke. **No product code was changed
and no assertion was weakened.**

---

## 8. What a grant would and would not start

**Milestone 3.7 is NOT authorized**, nor are 3.6-L, 3.5-L, 3.4-L or 3.3-L. 3.7 depends on 3.2's
content readiness, not its formal exit, and is **not started and not authorized to start**. No code
milestone may begin before its own required deliverables are approved and it has an authorization of
its own. **No gate has passed, and all four capability gates remain CLOSED.**

The work stays on **`feature/phase3-target-b`**: **no PR, no `main` merge, no deployment.**

---

## 9. Remaining open items this exit does not close

| Item | State |
|---|---|
| **Exit criterion 9** — load tests, AD-8 §6.2's envelope, §6.2.1's escalation | **UNMET**, and not a 3.6-S requirement |
| **Gate 1** (`ppo_projected`), **Gate 2**, **Gate 3**, **Gate 4** | all **CLOSED** |
| **B-4**, **AD10-D8** (TLS, HSTS) | deferred and open |
| **AD10-D14 / AD11-D10 option (c)** — the definer function | the **approved future design**, not implemented (E-5, E-12) |
| **AD11-D5** privilege-level provenance separation | not implemented (**L-2**) |
| **P-10** independent reviews of five approved documents | unresolved under D-26 |
| **Phase 1 knowledge population** | a **Gate 2** requirement, deferred (`docs/STAGE1E_MEMORY.md`) |
| **The OIDC review-session path** | untested; a **Phase 3.7** limitation (**L-4**) |

---

## 10. The grant, 4 December 2026

The project owner **approved the bounded Phase 3.6-S synthetic exit**. **Milestone 3.6-S is
REACHED.** Recorded under **D-26** (solo governance: no independent human review).

**What the grant covers:**

1. **The bounded 3.6-S synthetic exit**, on this record and on the passing CI at **`77b65a8`**
   (§3.3).
2. **An explicit ratification of migration `20261204200000`**, which widens the `SecurityEvent`
   action CHECK constraint with `review_approved`, `review_refused` and `reviewer_enrolled`. This
   was the one change **L-8** records as not foreseen when **D-6** was granted, and it is now
   ratified as made: a **schema change, not a privilege change**, a strict superset of the Phase 3.2
   value set, creating no role, grant, trigger, view, definer function or schema.
3. **All of §7's limitations L-1 to L-8 and all of §6's non-claims, preserved.** They are part of
   the grant, not caveats attached to it.

**What the grant does not do:**

- **No gate passes. All four capability gates remain CLOSED** (D-18).
- **Official exit criterion 9 remains UNMET.** No load test exists for this path, AD-8 §6.2's
  envelope has never been driven, and §6.2.1's escalation is untouched.
- **Milestone 3.7 is NOT authorized** (§11), nor are 3.6-L, 3.5-L, 3.4-L or 3.3-L.
- **No knowledge is written, no provider or site is approved, and no deployment is authorized.**
- The work stays on `feature/phase3-target-b`: **no PR, no `main` merge, no deployment.**

**AD-10's own catalogue gap stays open**, as **L-8** records: §6's "Events" row and AD11-D8's action
set still do not list the case (a) mutations that §6 case (a) requires events for. Ratifying the
migration does not amend AD-10; the three values should be absorbed into its catalogue when it is
next revised.

---

## 11. Milestone 3.7 is NOT authorized

The grant covers **3.6-S and nothing after it.** **3.7, 3.6-L, 3.5-L, 3.4-L and 3.3-L remain not
started and not authorized.**

### 11.1 The minimum prerequisites for a 3.7 start

From §12's dependency chain — `3.2 content readiness + AD-8 + AD-11 → 3.7 startable` — and the
start rules in `docs/PHASE3_SCOPE.md` §2.3, §6 and §7:

| # | Prerequisite | State |
|---|---|---|
| 1 | **3.2 CONTENT READINESS**, not its formal exit. Scope §12 is explicit that conflating the two "creates a false deadlock": 3.2's own exit needs Gate 4 evidence assembled with **3.7's** private-env items, so each would otherwise block the other | **MET** on the **P-3** narrowing. 3.2 is **content-ready** and has **NOT exited** |
| 2 | **AD-8 approved as a document** — §7.3's Feeds column, and what criterion 9's load tests must measure against | **MET**: approved as a whole document, 3 December 2026. **Gap 1a is now closed** (T6 instrumented in 3.5-S), but **E-4 and E-9 stay open** |
| 3 | **AD-11 approved as a document** — §7.3's Feeds column | **MET**: approved as a whole document, 3 December 2026, with Part A preserved unchanged |
| 4 | **An approved AD-1 component view for 3.7's components** (**D-22**, F-1): **C-16** observability and **C-17** deployment and recovery | **MET**: `PHASE3_AD1_ARCHITECTURE.md` **v0.7** is approved for the §2.2 placement and the §8 mapping and satisfies D-22 for **3.2–3.7**. The final AD-1 is a wave-4 deliverable, is unwritten, and is **not** a D-22 condition |
| 5 | **A bounded owner authorization of its own**, with scope, exclusions and acceptance criteria recorded **before any code** — as D-24, 3.3-A, 3.3-S, 3.2-S1, 3.4-S1 to S4, 3.5-S, 3.5-S2 and 3.6-S each needed | **NOT MET. This is the only outstanding prerequisite, and it is why 3.7 is not startable today** |
| 6 | **Gate 4 for any exposure beyond the private environment.** 3.7's private-env work — monitoring, tracing, alerts, circuit breakers, graceful degradation, orchestration, backup, recovery drills and the load tests — needs **no** gate; publishing a port beyond host loopback does | **Gate 4 CLOSED** (D-18) |

**So prerequisites 1 to 4 and 6's condition are settled, and 3.7 awaits only its own
authorization.** It is **startable on the record** and **not started, and not authorized to start.**

### 11.2 What 3.7 would have to deliver, and what it would close

| Item | Note |
|---|---|
| **Official exit criterion 9** — the load tests, driving **AD-8 §6.2's 20/s sustained and 100 burst** envelope and **§6.2.1's escalation** | 3.7's own deliverable. Criterion 9 **cannot** be met before it, and the measured observed rate today is about **2 events/s** |
| **Official exit criterion 5** — security, auditing, monitoring and deployment tested and documented for the exposed pilot | 3.7's exit condition; Gate 4 governs the exposed half |
| **3.2's formal exit** | Needs Gate 4 evidence assembled with 3.7's private-env items |
| **The OIDC review-session path** (**L-4**) | Recorded as a 3.7 limitation on `docs/PHASE3_SCOPE.md` §7.1's 3.7 row by owner decision |
| **AD10-D8** (TLS, HSTS) and **B-4** | Deferred and open; neither is a 3.7 prerequisite, and encryption in transit remains absent |

**Not prerequisites for 3.7, and not closed by it:** Gate 1 (`ppo_projected`), Gate 2, Gate 3,
Gate 4, **AD10-D14 / AD11-D10 option (c)** (the approved future design, unimplemented), **AD11-D5**
privilege-level provenance separation, the **P-10** independent reviews, and **Phase 1 knowledge
population**, which is a **Gate 2** requirement.
