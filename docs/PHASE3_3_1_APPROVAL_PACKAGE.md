# Phase 3.1 architecture approval package (consolidated)

**Status:** **APPROVED by the project owner, 3 December 2026**, subject to the three conditions in
**§11.1**. **Approved under D-26: no independent human review.** On `feature/phase3-target-b`.

The approval covers **§9's P-1 to P-11** and the **AD decisions recommended in §3**, in the dependency
order of §10 block B. **§11 is the approval record** and is authoritative for what was granted.

**What the approval does not do.** It approves **documents and decisions**, nothing else. It does
**not** close a deferral, satisfy an evidence requirement, implement or enforce a control, meet an exit
criterion, complete or exit a milestone, supply independent review, or open a gate:

- **Every §4 deferral (D-1 to D-10) stays open**, including the gap-safe replay **mechanism** (AD2-D8 =
  AD11-D14), **B-4**, **TLS**, the **§3.3 load modes** and **AD5-Q6**.
- **Every §5 evidence requirement (E-1 to E-13) stays unmet**, including **E-1** independent review,
  **E-2** B-4, **E-3** T6 instrumentation, **E-4** criterion 9's load tests, and **E-5/E-12/E-13**
  AD-11's schema, roles and triggers and AD-6's database enforcement. **No migration is authorized.**
- **Every unresolved review in §6 stays unresolved.** Five documents carry changes-requested rounds
  their reviewers never re-reviewed; the approval does not convert, resolve or re-attribute them.
- **All four capability gates remain CLOSED** (D-18). **F-5's targets and official exit criterion 9 are
  advanced on paper only — criterion 9 stays unmet** until load tests exist.
- **Milestone 3.2 is not content-ready until P-3 is applied, and does not exit without 3.7.**
  **Milestone 3.7 is not startable.** **No code milestone 3.3-L, 3.4, 3.5, 3.6 or 3.7 is authorized.**
  Target A stays synthetic-only and local-only; `ppoProjected` stays disabled; the OpenAPI files stay
  DRAFT and non-normative. **No implementation, deployment, PR or merge is authorized.**

**Written and approved under D-26 (solo development mode).** This package does **not** claim,
substitute for or waive independent human review. §6 states exactly what review each document has and
has not had, and **§11.1 condition 3 preserves it.**

**No tests, audits or implementation were run for this document.** It rests on the decision registers,
status blocks and recorded reviews of the documents it cites. Where a row needs runtime evidence, §5
says so rather than assuming it.

---

## 1. Reconciliation of the already-approved documents

These are approved or partly approved already and are **not reopened**. What matters here is what each
one left for someone else to decide, because three of those hand-offs land on this package.

| Document | State | What it left open, and where it lands |
|---|---|---|
| **AD-1** (`PHASE3_AD1_ARCHITECTURE.md`, Part 2 v0.7) | **APPROVED** 26 Nov 2026 for the §2.2 placement and §8 mapping; satisfies **D-22** for milestones 3.2–3.7 | **AD1P2-Q1 to Q6 decided.** **AD1P2-Q7 (CODEOWNERS) DEFERRED** → §9 **P-8**. §7.3.1's split stands: "`compose.yaml` is not changed" is a **D-24 condition**, not an architectural rule — which is the hinge on which **B-4** turns (§5 **E-2**) |
| **AD-1 component view** (v0.5) | **APPROVED** 25 Nov 2026 for the D-24 slice; the **C-1** derivation `UUIDv5(seed, pair, sequence, source_timestamp)` approved | The **C-1 residual risk** stays open, contained by the AD-4 Part 2 §3.4 item 3 registry rule → **AD4P2-Q1, Q2**. **AD-1 §3.4's `event_id`-inequality conflict rule** is what **AD5-Q11(b)** asks about |
| **AD-4** (v0.2) | **APPROVED** 25 Nov 2026 for the D-24 slice, **extended 26 Nov 2026 to milestone 3.3** | Satisfies the AD-4 part of **F-1** for 3.3. **No AD-4 text change is authorized** — which is why **AD4P2-Q5** must say explicitly whether the new rejection codes force an AD-4 minor revision (§9 **P-11**) |
| **AD-5** (v0.8) | **APPROVED** 26 Nov 2026, **AD5-Q1 to Q11 decided**, with **Q7 provisional** and **Q11(b) deferred** | **Three live hand-offs.** **AD5-Q5** (who may enter a `manual` observation, and whether a second person must confirm) is **deferred to AD-10** → §3.3 **AD10-D19**. **AD5-Q7** (delivery semantics) is provisional until **AD-2 states** and **AD-3 chooses** → §3.2, §3.5. **AD5-Q11(b)** was deferred *"until AD-7 or a slice revision next opens AD-1 §3.4"* — **this package opens AD-7, so Q11(b) is now due** → §9 **P-4**. **AD5-Q6** stays deferred to Gate 3 terms and AD-11 |
| **AD-12** (v0.4) | **APPROVED** 26 Nov 2026, **Part A only**; **Part B and the §3.3 load modes DEFERRED** | **Part B (§6) is `[PENDING: AD-10, AD-11]` in full.** Four questions inside it: who may review; whether a reviewer may review an item they submitted or caused to be submitted; whether a **second reviewer** is required; how an authenticated identity maps to the reviewer reference. The identity mapping and self-review rule are answered by **AD11-D3** and **AD11-D9**; the **second-reviewer question is answered by nobody** → §9 **P-2**. AD-12's **release of quarantined FX observations** stays `[OPEN]` → §9 **P-7** |
| **AD-11 Part A** | **APPROVED** 2 Dec 2026, **P-7 and P-8 only**, for milestone 3.2 | Its §4 role subset is **in effect** (`db:roles:verify` 25/25, backend connecting as `cbdc_app`). The **`cbdc_security_log` role** and running the backend integration suite on `cbdc_app` are **deferred**, and D-27 records that reopening them "belongs to **AD10-D14 / AD11-D10**" → §3.3, §3.4, **D-9**, **E-5** |
| **3.3-A authorization** (v1.1) | **APPROVED** 26–27 Nov 2026, bounded | **AD4P2-Q2 granted for Phase 3.3-A only.** AD-4 Part 2 gains nothing as a document; **AD4P2-Q1 and Q3 to Q7 stay undecided** → §3.1 |

**Consequence.** Three decisions that look as if they belong to already-approved documents are in fact
owed by the documents below: **AD5-Q5** by AD-10, **AD5-Q7** by AD-2 and AD-3, and **AD5-Q11(b)** by
the owner, now, because AD-7 is in scope.

---

## 2. The pivot decision: AD2-D3 at the lower capacity envelope

**Proposed: AD2-D3 adopts the AD-8 §6.2 envelope as written — 20 events/s sustained, 100 burst, 20
browser streams at 3 per user — and AD-2's R-3 and R-11 are NOT adopted at their higher figures.**

Rationale: the higher ceilings buy capacity no single-host research pilot needs, and they cost a full
AD-8 revision, re-approval and budget re-measurement cycle before milestone 3.4 on a document this
package is trying to approve. One choice collapses five recorded standoffs:

| Standoff | Where recorded | How the lower envelope settles it |
|---|---|---|
| Peak 200/s × 60 s vs 100/s × 10 s; 60 streams vs 20 | AD-2 **X-1**; AD-3 **X-1**; AD-8 §6.2/§6.3 per-dimension table | The lower set governs. Nothing left to reconcile |
| The §6.2.1 escalation rule | AD-8 §6.2.1 "above" row; AD-2 §5.1; owner correction 1 of 26 Nov | **Never triggers.** No AD-8 revision, re-approval or re-measurement before 3.4 |
| **AD8-Q4** (is §6.2 the design envelope before AD-2 states requirements?) | AD-8 §11 | **Yes**, and AD-2 does not then raise it. Required before 3.4 regardless |
| **AD8-Q8** (the reconciliation rule) | AD-8 §11 | **Yes**, adopted, and immediately moot. Required before 3.4 regardless |
| **AD7-D6** (slice 3/20 vs AD-2's 60) | AD-7 §12 | Resolved to **3 per user, 20 total** |

**What it does not do.** It measures nothing. The §3.1, §3.2 and §3.4 targets whose endpoint is
**render** stay unmeasured until T6 instrumentation exists (**E-3**), and criterion 9's load tests stay
unwritten (**E-4**).

---

## 3. Proposed decision register

Dependency-ordered: each subsection assumes the ones above it are signed. Every row is **PROPOSED**.

### 3.1 AD-4 Part 2 → approve as a document (v0.3)

Closes scope §12 remaining item 4. Its reviewers' **CHANGES_REQUESTED rounds were applied in v0.2 and
never re-reviewed** (§6).

| ID | Proposed decision | Depends on / consequence |
|---|---|---|
| **AD4P2-Q1** | **Yes in principle, for a future generator version only.** C-1's derivation is untouched for existing events, and **no generator change is authorized by this**. The C-1 residual risk stays **open** (**D-1**) | AD-1 component view C-1; a future `synthetic.generator_version` |
| **AD4P2-Q2** | **Extend the 3.3-A grant to all of Phase 3**: one active generator configuration per `source_id`. Configuration only; no derivation change | AD-5 §2.2; supersedes the 3.3-A-only bound of 27 Nov 2026 |
| **AD4P2-Q3** | **Adopt** the §5.1 five-stage model with independent **V-3 re-validation at every boundary** | Names what AD-4 §3.1 and AD-1 §3.4 already do |
| **AD4P2-Q4** | **Adopt** the §5.2 monotonic restriction: no component may ever upgrade a validation status | Invariant |
| **AD4P2-Q5** | **Add** `OVERSIZE`, `EVENT_TYPE_NOT_PERMITTED`, `SUBJECT_NOT_PERMITTED`, **and revise AD-4 to v0.3** so the catalogue lives in one approved file rather than split across two | **Requires an AD-4 text change**, which the 26 Nov extension did not authorize → §9 **P-11** |
| **AD4P2-Q6** | **Adopt** the §6.4 deployment order — schema and vectors, Express, ingestion, web | A strict boundary must accept a form before a producer emits it |
| **AD4P2-Q7** | **Adopt:** the four-pair subject set is a **wire-compatibility constraint**. Adding a fifth FX pair is a **protocol change**, not a configuration change | Binds **AD-7**'s channel contract and **AD-5 §6.3**'s `subjects` allowlist (gap 4a) |

### 3.2 AD-2 → approve as a document

| ID | Proposed decision | Depends on / consequence |
|---|---|---|
| **AD2-D1** | **At-least-once handoff + idempotent persistence** (R-6 to R-8), with the §7 fault model | **Retires AD5-Q7's provisional status** once AD-3 chooses (§3.5) |
| **AD2-D2** | **Consumers only**, 24 h, plus browser snapshots (R-9, R-10). The 24 h window is a **floor** on AD-11's P-2 retention and is **bounded above by each provider's Gate 3 terms** | **AD11-D6**; Gate 3; §9 **P-6** |
| **AD2-D3** | **The AD-8 §6.2 envelope as written.** R-3 and R-11 not adopted at their higher figures | §2. Settles X-1, AD8-Q4, AD8-Q8, AD7-D6 |
| **AD2-D4** | **Adopt §6** as the late, correction and history rule | AD-5, AD-11, Gate 3 |
| **AD2-D5** | **12,000 events, 32 MiB, 10 min**, whichever is reached first | The L-1 exhaustion test needs real events → **E-6** |
| **AD2-D6** | **Refer to AD-5** (semantic key, null timestamps, C-1 residual) | Already decided there |
| **AD2-D7** | **Refer to AD-8** (§2.2 measurement points, §3.2 segments). **R-13 has no measurement until T6 exists** | **AD8-Q9**; **E-3** |
| **AD2-D8** | **DEFERRED — see D-2.** Approve the gap-safe replay **requirement**; do **not** approve a mechanism | Identical decision to **AD11-D14** |
| Retention **values** | **Not AD-2's.** Left to **AD11-D6**, including whether any observed source may retain less than 24 h | AD-2 recommends nothing on either; neither does this package (§9 **P-6**) |

### 3.3 AD-10 → approve as a document (v0.3)

This is what retires the "approved decisions inside a DRAFT" position D-26 and D-27 created. Everything
in AD-10 is now decided by **D-27** or **D-28**, explicitly deferred, or one of the rows below.

| ID | Proposed decision | Depends on / consequence |
|---|---|---|
| **AD10-D14** | **(c) definer function**, decided **jointly with AD11-D10** so the two documents cannot diverge | **Costs nothing in 3.2:** D-27 established AD-10 §6 case (a) is **empty** while **R8** and **AD10-D18** hold. A forward decision for 3.5–3.7, and what governs reopening **`cbdc_security_log`** (**D-9**, **E-5**) |
| **AD10-D19** *(new)* | **Answers the AD5-Q5 hand-off:** a `manual` observation may be entered only by a holder of the reviewer role **at the time of the action**, and **a second person's confirmation is required**. **There is no automatic self-review and no self-confirmation:** an attempt by the entering identity to confirm its own entry is **refused and logged**, with no waiver path in code. **An owner waiver does not supply the confirmation** — it only permits the entry to exist, recorded as **`confirmed: false`**, which must be surfaced wherever the value is, and never presented as independently confirmed. Under **D-26** no second person exists, so **no `manual` source is registered and none may be, until one does** | AD-5 §15 Q5 defers here explicitly; **AD11-D9**; **AD-12 Part B**; §9 **P-2** |
| **AD10-D1, D1a, D2** | **Explicitly DEFERRED, not resolved** (**D-3**). **B-4 stays OPEN**; D-25's D-24-only waiver stands; **T-5 stays ingestion-side only** | Closes only with **E-2**. **AD-6 must not be described as fully enforced** |
| **AD10-D8** | **Explicitly DEFERRED** (**D-4**). Now understood as a **precondition for any non-loopback use**, not hardening | **E-7**; milestone 3.7; §9 **P-9** |
| D-3 to D-7, D-9 to D-13, D-15 to D-18 | **Already decided** by **D-27** (C1–C5, R1–R9) and **D-28** (D28-1 to D28-6). Recorded, not re-decided | Approving the document does not reopen them |
| §4.5 MSW row | **Void** (R5, no MSW exists); struck in the v0.5 contract record | — |

### 3.4 AD-11 → approve as a document

**AD-11 Part A (P-7, P-8) is already approved and in effect; this does not reopen it.**

| ID | Proposed decision |
|---|---|
| **AD11-D1** | Separate schema in the same PostgreSQL, **for the P-2 to P-6, P-9 and P-10 families only**. **P-7 and P-8 stay exactly where Part A put them**, in the existing schema, and are **not moved, renamed or re-homed by this decision**. Moving them would need its own migration and its own authorization, and neither is proposed |
| **AD11-D2** | Append-only by **privileges first, triggers additively**. The privilege half is **already in effect for P-7** through Part A §4 — `UPDATE` and `DELETE` on `SecurityEvent` as `cbdc_app` fail, `INSERT` succeeds, and `db:roles:verify` reports 25/25. **This decision adds nothing to P-7 and weakens nothing**: the triggers are a **future, additive** control for the new families, requiring a migration that is **not authorized here** (**E-12**). Part A's column-scoped **E-1** grant and the `Session` (P-8) `UPDATE`/`DELETE` behaviour it depends on are **preserved unchanged** |
| **AD11-D3** | **Opaque mapped ID** as the reviewer reference — also AD-12 Part B's identity-mapping answer |
| **AD11-D4** | Refusals recorded as a **new record**, never an edited status |
| **AD11-D5** | Synthetic/observed separation by **table or schema + roles** |
| **AD11-D6** | **§8's values**, under owner authority and **bounded above by each provider's Gate 3 terms**, with AD2-D2's 24 h as the P-2 floor. **Flagged: §9 P-6** |
| **AD11-D7** | As AD-10 §6 and §4 — already in effect through Part A |
| **AD11-D8** | **Finalize** the `action`/`outcome` values with the Phase 3 additions in one approved change |
| **AD11-D9** | **Required, waivable only by a recorded owner waiver — and the waiver is an exemption, never a substitute.** A self-review attempt is **refused and logged**; the refusal has **no waiver path in code**, so no mechanism can grant a reviewer independent confirmation of their own submission. A waived item is stored and displayed as **unconfirmed**, and **a waiver is never recorded, counted or reported as independent confirmation**. Under **D-26** the waiver is in force; that is a stated gap, not compliance. **Flagged: §9 P-2** |
| **AD11-D10** | **(c) definer function**, jointly with **AD10-D14** |
| **AD11-D11** | **(c) distinct `cbdc_obs_writer` with its own connection pool, pool size, `statement_timeout` and `lock_timeout`.** The only option under which AD-3 **H-7 case (a)** is testable, and it matches **G4-2**. A complete PostgreSQL outage is **outside** the claimed boundary and is not claimed |
| **AD11-D12** | **(b) non-payload digest in P-5**; observed P-2 deletable by `cbdc_retention` per source. **No deletion may leave a P-5 row pointing at evidence it claims still exists** |
| **AD11-D13** | **Flagged: §9 P-1.** Policy, not engineering. Proposed default: **never erase in the pilot; no erasure privilege is created** |
| **AD11-D14** | **DEFERRED — D-2.** Identical decision to **AD2-D8** |
| **AD11-D15** | **(b) one transaction through a definer function**, consistent with §9.2; **R-1 to R-6 required under every option** |
| §9.3 | `cbdc_consumer` is a **group role, never a login**; observed-only consumers read P-2 through the observed partition or schema, not through a filter they could omit |

### 3.5 AD-3 → approve as a document

Approvable **only after AD-2** (§3.2). Its `[OPEN]` items — gap-detection factor, counters' home, queue
producer boundary, handoff position, buffer bound, replay window, backlog — are all AD-2-derived and
close with AD2-D1 to D7.

| Conflict | Proposed resolution |
|---|---|
| **X-1** capacity | **Closed** by AD2-D3 (§2) |
| **X-2** delivery ("never dropped" vs a 99.9% target vs no RPO, beside newest-per-subject coalescing) | **Closed** by **AD8-Q7**: G-1 no event loss and G-2 convergence are **two** guarantees with separate indicators and separate acceptance (N-13, N-14). One target for both is a contradiction |
| **X-3** idempotency | **Closed** by **AD-5 §8.2's per-path split** (Q11(a), already decided) and §8.4's four consequences for a null `source_timestamp`. The narrowing question is §9 **P-4** |
| **X-4** replay | **Requirement closed** by **AD2-D2**; the **mechanism stays deferred** (**D-2**) |
| **X-5** B-4 | **Stays OPEN.** AD-1 §7.3.1's split is why: closing B-4 on the inference side needs a `compose.yaml` or overlay network change that only an approved AD-10 change may make → **E-2** |
| **AD5-Q7** | **Chosen here as at-least-once**, matching AD2-D1, which retires its provisional status |

### 3.6 AD-7 → approve as a document

| ID | Proposed decision |
|---|---|
| **AD7-D1** | **SSE**, with the §3 reconsideration criteria recorded |
| **AD7-D2** | **Session cookie** from 3.2 — already implemented under D-27 (AD10-D3, AD10-D4) |
| **AD7-D3** | **§5**, minor `1.1`, with §5.1's correlation and §5.2's module boundary |
| **AD7-D4** | **Separate endpoint** for context capture (§8). CSRF protection reaches it through AD-10 §5.1's **method-and-prefix** rule, not a route list |
| **AD7-D5** | **§7** backpressure bounds |
| **AD7-D6** | **3 per user, 20 total** — resolved by AD2-D3, so AD-8 needs no revision |
| **AD7-D7** | **(a) explicit negotiation:** the client states the protocol versions it accepts and the server sends `1.1` types only to a client that accepts them. The D-24 client accepts **any `1.x`** and ignores unknown fields, so silent promotion is the riskier option. Nisarga required this resolved before final approval |
| **AD7-D8** | **(a) terminal only, keyed on record `id`**, produced by **response-observing middleware**. This also keeps **AD-6 B-3** intact: the mechanism arrives in `src/observations/` as a plain function value from `app.ts`, the only allowed composer |
| Consequence | **AD4P2-Q7** binds the channel: the four-pair subject set is a wire constraint, so a fifth pair is a protocol change here too |

### 3.7 AD-8 → approve as a whole document

Replaces the 26 Nov partial approval (synthetic rows only). **AD8-Q6 is already decided** and unchanged.

| ID | Proposed decision |
|---|---|
| **AD8-Q1** | **Yes:** delivery latency is **T1 to T6**, with source delay **T0 to T1 reported separately**. Starting at T0 would charge a provider's publication delay to our pipeline |
| **AD8-Q2** | **Yes:** an `announcement` source may be displayed with **no** `stale_after_ms` — it is dated, not stale. **This touches AD-4 §7, approved text** → §9 **P-11** |
| **AD8-Q3** | **Yes**, as **research-pilot objectives for a single host with no redundancy and no observation recovery-point objective**, stated as limitations rather than implied. **Flagged: §9 P-5** |
| **AD8-Q4** | **Yes** — and under AD2-D3 it is also the final envelope. Required before 3.4 |
| **AD8-Q5** | **Yes:** `3 × expected_interval_ms` as the **general** stale rule. Two intervals would make normal jitter stale |
| **AD8-Q7** | **Yes:** G-1 and G-2 adopted as **two** guarantees with separate indicators and separate acceptance (N-13, N-14). Closes AD-3 **X-2** |
| **AD8-Q8** | **Yes** — adopted, and moot under AD2-D3. Required before 3.4 |
| **AD8-Q9** | **A harness-only hook** in a test build or behind a test-only flag, so **no timing path exists in the production bundle**. This approves a **direction**, not a measurement → **E-3** |
| **AD8-Q10** | **Yes:** the slice's approved `emitted_at`-to-arrival figure is **not** evidence for the T1-to-T6 budget. §3.1 stays **unmeasured** until T6 exists |
| **Gap 1a** | **Stays open.** §3.1's end-to-end p95, §3.2's **T5→T6** segment and §3.4's reconnect-to-render p95 and first-snapshot figure are unmeasured, so **N-1 and N-4 are blocked** → **E-3** |
| **Criterion 9** | **Approving AD-8 records the number. It does not meet criterion 9**, which also needs load tests that do not exist → **E-4** |

### 3.8 AD-6 Part 2 → approve as a document

Approvable **only after AD-7 and AD-11**.

| ID | Proposed decision |
|---|---|
| **AD6-Q5** | **Database-role half: answered on paper only.** AD11-D10, AD11-D11 and §9.3 say *how* roles will be separated, but **none of it is enforced**: `cbdc_obs_writer` **does not exist**, the definer function **does not exist**, and no migration is authorized (**E-5**, **E-12**, **E-13**). The only database enforcement actually in effect is **Part A's 3.2 role subset**. **Network half: stays OPEN with B-4** → **E-2** |
| **Enforcement status** | **AD-6 must not be described as enforced, on either half.** Approving AD-6 Part 2 records a **design decision**, not a control. Its database half becomes a control only with **E-13**, its network half only with **E-2** |
| **AD6-Q6** | **Closed:** capture by **AD7-D4**'s separate endpoint; storage and retention by **AD-11** (D1, D6, D12). AD-6 §6.1's invariants hold — a separate record, never in an engine request |
| **AD6-Q3** | The slice exemption **expires at milestone 3.5**, where **T-9 becomes required** |
| §8 | Feeding an observation to the engine stays **neither planned nor authorized**. Recorded: **condition 2 cannot be met with existing data** (all data ends 2025-09-30, the holdouts share the test period) and **condition 1 has no candidate field** |

### 3.9 AD-9 → approve as a document

Approvable **only after AD-8 and AD-10**, since O-2, O-3 and O-9 are "those documents are not approved".

| ID | Proposed decision |
|---|---|
| **AD9-C1** | The scope §3 Workstream D fallback order is **corrected** to match the owner's 26 Nov decision and **AD6-Q2**: no fabricated or carried-forward substitute. A synthetic *source* is a source labelled Simulated, not a fallback |
| **AD9-C2** | **D-24 stands.** A history view is **not decided and not authorized** |
| **O-1** | **Already CLOSED** for D-24 and the observation display |
| **O-2, O-3, O-9** | **Closed by this package** (AD-8; AD-10; AD-2 and AD-7) — **except B-4**, which stays open |
| **O-4 to O-8, O-10** | **Decide as one batch of small frontend/AD-1 calls.** Proposed: "60 s of valid streaming" means **continuous**, measured as the client already reads it (O-4); Retry now stays disabled while idle or offline (O-5); keep **one** empty-state message (O-6); require a **test** for the 401 stop path rather than a statement (O-7); **announce fresh, stale and withdrawn changes** to assistive technology, since the connection area is already a status region (O-8); mark §4.3's label clause **unverified** until a test exists (O-10) |
| **O-11** | **Stays not decided and not authorized.** AD-4 §8's "unavailable shows no number" is intact |

### 3.10 AD-12 Part B → approvable, with one question nobody has answered

Unblocked by AD-10 and AD-11 above. The **§3.3 load modes stay DEFERRED and unselected** (**D-5**).

| Item | Proposed decision |
|---|---|
| Reviewer reference format | **AD11-D3**: opaque mapped ID |
| Review-queue persistence, retention, synthetic/observed separation | **AD11-D1, D5, D6, D12** |
| Refusal recording | **AD11-D4**: a new record |
| Who may review; may a reviewer review what they submitted | **AD11-D9** with **AD10-D19**: the reviewer role held at the time of the action; a self-review attempt is **refused and logged**, with no waiver path in code and **no automatic self-review anywhere** |
| **Second reviewer for some categories** | **Answered by nobody, and not answerable here.** Under **D-26** it is **not satisfiable**. A waived item is recorded **unconfirmed**; **the waiver is not independent confirmation and is never reported as one**. **Flagged: §9 P-2** |
| **Release of quarantined FX observations** `[OPEN]` | **Owner-only release, recorded as a P-5 outcome.** **Flagged: §9 P-7** |

### 3.11 AD-13 → approve last

Pure assembly over AD-2, AD-3, AD-8, AD-10 and AD-11; nothing in it is independently undecided once
those are signed. Its `[DEP]` rows close in order, its **stale D-24 lines (§2.5)** are corrected, and
**T-5 stays ingestion-side only** until **E-2**. Its per-gate evidence templates are what **Gate 4**
needs, not what milestone 3.7 needs.

---

## 4. Deferral register — named, bounded, and not closed by this package

| # | Deferral | Why it is not decided here | What closes it |
|---|---|---|---|
| **D-1** | **C-1 residual risk** — the `event_id` derivation omits `generator_version` and `case_id` | Changing an approved derivation belongs to a **new generator version**; existing events keep C-1's derivation | **AD4P2-Q1** executed in a future generator version, under its own `synthetic.generator_version` |
| **D-2** | **Gap-safe replay mechanism** (**AD2-D8** = **AD11-D14**) | Both documents record "**open — no recommendation**". A mechanism chosen on paper, with no concurrent-writer evidence, is precisely what this package must not approve | Approve the **requirement** now — every accepted event above a committed position, exactly once, in per-subject sequence order, **no row skipped because it committed late**, the sequence a storage attribute. Defer the **mechanism** to **AD-3 implementation**, with **AD-2 §5.3's concurrent-writer test** as acceptance |
| **D-3** | **AD10-D1, D1a, D2 — B-4** | Needs a network change `compose.yaml` cannot express, plus runtime probes | **E-2** |
| **D-4** | **AD10-D8 — TLS and HSTS** | The decision is the owner's; satisfaction is 3.7 implementation | **E-7**; §9 **P-9** |
| **D-5** | **AD-12 §3.3 load modes** | Deferred and unselected by the 26 Nov approval; untouched here | A separate owner decision, with **AD-8** approved first |
| **D-6** | **AD1P2-Q7 — CODEOWNERS** | Deferred 26 Nov; under **D-26** there is no second owner to name | §9 **P-8** |
| **D-7** | **AD5-Q6** — whether a `withdrawn` provider status ever forces deleting stored observations | A provider-terms question, not an engineering one | **Gate 3** terms per provider, with **AD11-D12** |
| **D-8** | **AD5-Q11(b)** — narrow the general rule or widen the slice's | Now **due**, because AD-7 opens AD-1 §3.4 | §9 **P-4** |
| **D-9** | **`cbdc_security_log` role; backend integration suite on `cbdc_app`** | Deferred by D-27; reopening belongs to **AD10-D14 / AD11-D10** | **E-5** |
| **D-10** | **AD-9 O-11** — a substitute display for an unavailable observation in a broader pilot | Not decided and not authorized | A later owner decision; AD-4 §8 holds meanwhile |

---

## 5. Evidence register — what no document approval can close

| # | Requirement | Current state | What it needs |
|---|---|---|---|
| **E-1** | **Independent human review** of AD-2, AD-3, AD-4 Part 2, AD-7, AD-9, AD-10, AD-11, AD-13 | **Not obtained** (§6) | A person who is not the owner. **Not satisfiable under D-26, and not claimed** |
| **E-2** | **B-4 — inference has no route to the internet** | **OPEN.** D-25 waives the inference side for the **D-24 slice only**; **T-5 is ingestion-side only**; **T-13 is not run and not claimed** | An **authorized** inference networking change (AD-1 §7.3.1 permits it only under an approved AD-10 change), **AD-10 §3.6 stages 1 to 4** with probes 1–8, and **T-13**; then a formal owner closure |
| **E-3** | **T6 render instrumentation** | **Does not exist** anywhere in the slice | Build the **AD8-Q9** harness-only hook. Until then **§3.1's end-to-end p95, §3.2's T5→T6 segment and §3.4's reconnect-to-render p95 and first-snapshot** are unmeasured, and **N-1 and N-4 are blocked** |
| **E-4** | **Exit criterion 9 — load tests measuring against the budget** | **Unmet.** No load test exists | AD-8 approved **and** 3.4/3.7 load and soak implementation. **Approving AD-8 does not meet criterion 9** |
| **E-5** | **AD10-D14 / AD11-D10 definer function actually in effect** | Decided on paper only (§3.3, §3.4) | A migration and privilege change, **not authorized here**, plus AD-11 §11 item 12: with P-7 unavailable a review outcome is refused with **no P-5 row left**; with the P-5 insert failing **no P-7 row is left**; `cbdc_app` holds **no P-7 table privilege** |
| **E-6** | **AD-2 L-1 producer-buffer exhaustion** | Not run | Real events — it is a count and byte bound, not a time bound, so an injected clock cannot shorten it |
| **E-7** | **TLS on the published port** | Absent; the stack is plain HTTP on loopback | 3.7 implementation. **A precondition for any non-loopback use**: Keycloak marks its auth cookies `Secure`, and only loopback is a trustworthy plain-HTTP origin |
| **E-8** | **External security review (Gate 4)** | **Genuinely blocked** | A person who is not the owner. **D-26 §1.1: solo approval cannot substitute** |
| **E-9** | **Rate limits "tested" in Gate 4's sense** | Functional only — `run_rate_checks.py` 8/8 in CI | Load testing, which needs **E-4** |
| **E-10** | **CSP evidence breadth** | **Chromium only**; the violation watch is per-page, so a popup is unwatched; the `@on` streaming-stability test ran a **60 s** soak, not 300 s | Another engine, and a full-length soak |
| **E-12** | **AD-11's new schema, roles and triggers** (AD11-D1, D2, D5, D11, D15) | **None of it exists.** The separate schema, `cbdc_obs_writer`, `cbdc_retention`, the definer functions and the append-only triggers are **proposals**. The only database controls in effect are **Part A's 3.2 subset**, which this package preserves unchanged | A migration and privilege change, **not authorized here**, then `db:roles:verify` extended and passing over the new families |
| **E-13** | **AD-6's database-isolation half as an enforced control** | **Decided on paper only** once §3.8 is signed. Nothing enforces it | **E-12** in effect, plus AD-11 §11 items 10 and 11 and **AD-13 G4-2**: as `cbdc_obs_writer` every read or write on P-1 fails; as `cbdc_app` every write on P-2 to P-4 fails. **Until then AD-6 is not enforced on either half** |
| **E-14** | **`confirmed: false` on a waived manual observation** (AD10-D19, AD11-D9) | **Not implemented.** It is a **design requirement only**; no code stores, surfaces or enforces it, and **manual observations are disabled under D-26** (§11.1 condition 2) | A `manual` source becoming registrable at all — which needs a second person to exist — then storage, display and a test. **Must not be described as implemented or in effect** |
| **E-11** | **CI coverage of this branch** | Deferred: `tests`, `phase2-docker`, `phase2-integration`, `phase2-stack`, `phase3-observations` and `phase3-acceptance-gate` restrict `push` to `main`, `feature/phase2-platform` and `feature/phase3-platform` | A workflow change, not requested here |

---

## 6. Independent review — stated, not waived

**This package does not claim, substitute for or waive independent human review.** Under **D-26** the
owner is the sole reviewer and approver, and **D-20's second-reviewer rule is not satisfiable and is
not claimed.** The position per document:

| Document | Independent review it has | What is missing |
|---|---|---|
| **AD-1, AD-1 component view, AD-4, AD-5, AD-12** | Dev A, Dev B, Dev C and Dev D technical sign-offs, recorded | Nothing outstanding; these stay valid as the records of those reviews and are **not re-attributed** (D-26) |
| **AD-10 v0.2** | **CHANGES_REQUESTED by Nisarga (Dev D) and Varshini (Dev C)**, both applied in v0.2 | **Neither reviewer has re-reviewed.** Approving it is a solo act over an unanswered changes-requested round |
| **AD-11 v0.3** | Owner draft-approval of v0.2 with two non-blocking corrections; **CHANGES_REQUESTED from Nisarga** | **Neither reviewer has re-reviewed v0.3** |
| **AD-4 Part 2 v0.2** | **CHANGES_REQUESTED by Nisarga and Varshini**, both applied | **Neither reviewer has re-reviewed**, and the document has **no technical review** as a whole |
| **AD-2 v0.2** | Draft-documentation approval by Nisarga with four conditions; **CHANGES_REQUESTED by the project owner** | **Not re-reviewed** |
| **AD-7 v0.4** | Draft-documentation approval by Nisarga on v0.3; **CHANGES_REQUESTED from Varshini on F1-a** | **v0.4 not re-reviewed** |
| **AD-3 v0.3, AD-13 v0.3** | Dev B technical review, approve with conditions | Owner approval pending; the conditions are tracked in each document |
| **AD-9 v0.1** | **None** | No technical review at all |

**Therefore:** signing §10 means the Phase 3.1 architecture rests on one person's judgment, with five
documents carrying changes-requested rounds their reviewers never re-reviewed. That is a **real
governance weakness and the substance of §9 P-10**, not a formality. The mechanical substitute D-26
allows is a written self-review checklist in the pull request plus the test suites — and the A-4
demonstrations are **verified locally only**, since no workflow runs them.

---

## 7. The 3.2 / 3.7 dependency distinction

Neither milestone is closed by this package, and they are blocked on different things.

**Milestone 3.2 — authorized, implemented, NOT content-ready and NOT exited.** Six of its seven §7.1 content items are
satisfied with evidence: identity provider integrated, HttpOnly cookies, strict CSP (enforced), secrets
management, authorization (the AD-11 Part A privilege split in effect), and rate limits **as a control**
but not load-tested. **One item is not satisfied: "dev mode removed"** — deliberately, because D-27 §3
preserves contract v0.4 behaviour under `AUTH_MODE=dev` for the Phase 2 and D-24 regression suites
(R-1). **D-28** then made the pilot **OIDC-only** and made `AUTH_MODE=dev` **fail closed** behind an
explicit `ALLOW_DEV_AUTH=true` opt-in, so **no deployment path can reach dev auth** — but `src/app.ts`
keeps `options.auth?.mode ?? "dev"` for the in-process Phase 2 test harness, which is exactly why
**D-28 §4 does not claim the criterion is met.** That residual is the whole of §9 **P-3**.

**Two different things are being called "3.2 complete", and conflating them produces a false deadlock.**

| | **Content readiness** | **Formal exit** |
|---|---|---|
| What it means | All seven §7.1 content items are satisfied | The §7.1 **Exit** column is met: "3.2 complete; **Gate 4 evidence assembled with 3.7's private-env items**" |
| What it needs | **P-3** signed, and nothing else | Content readiness **plus** 3.7's private-env items **plus** assembled Gate 4 evidence |
| State | **One item short** — the dev-mode item | **Not reachable yet, and not reachable by 3.2's own work** |

**3.7 depends on 3.2's content readiness, not on its formal exit.** This is the correction: 3.2's exit
requires 3.7's private-env items, and 3.7 requires 3.2 — so reading the dependency as exit-to-exit
makes the two milestones block each other forever. They do not. **3.7 becomes startable on 3.2's
content readiness**, and 3.2's formal exit is then reached **through** 3.7's output, not before it.

**Milestone 3.7 — not started, and not startable yet.** It needs:

1. **3.2 content readiness** — i.e. **P-3** signed. Not 3.2's formal exit;
2. its own 3.1 deliverables approved — **AD-8** and **AD-11**, per scope §7.3's Feeds column, both of
   which this package proposes (§3.4, §3.7);
3. its own exit needs **official criterion 5** for the exposed pilot, which **Gate 4** governs.

**The chain, stated once:** `P-3 → 3.2 content readiness`; `3.2 content readiness + AD-8 + AD-11 → 3.7
startable`; `3.7 private-env items → 3.2 formal exit`; `that evidence + E-8 external review → Gate 4`.
**AD-13** supplies the per-gate evidence templates **Gate 4** needs, not what 3.7 needs.

Signing this package discharges item 2 only. **Neither milestone is complete; this document closes
neither, and content readiness is not an exit.**

**No other code milestone becomes actionable.** 3.3-L needs a **Gate 3-approved provider** and Gate 3
is CLOSED; **3.4** needs AD-2 and AD-3; **3.5** needs AD-6 Part 2 to AD-9; **3.6** needs AD-12 Part B.
If this package is signed in full, **3.4 becomes the next startable code milestone** once 3.2 is
closed — subject to its own F-1 deliverables and its own gates.

---

## 8. Gates

**All four capability gates remain CLOSED. Nothing here opens one, and no gate is claimed.**

| Gate | State | What it still needs |
|---|---|---|
| **Gate 1** — PPO approval | **CLOSED** | Checkpoint approval for `ppo_projected`; whether the capacity projection is formally adopted is an open **Phase 1** item |
| **Gate 2** — Cognee readiness | **CLOSED** | Phase 1 knowledge population, retrieval-quality evidence, and the **P5** decision (does any live knowledge update ever affect feasibility — proposed default **no**) |
| **Gate 3** — Provider approval | **CLOSED**, per provider and per scraped site | No provider is approved; **P6** per site. Exit criterion 11: criterion 1 is met only by Gate 3-approved providers that reach **3.3-L**, and synthetic exits do not count |
| **Gate 4** — Production security | **CLOSED** | **E-8** external security review (genuinely blocked), the evidence pack, and **E-2**, **E-4**, **E-7**, **E-9** |

---

## 9. Policy decisions requiring the project owner's sign-off

These are not engineering calls. Each carries the default this package proposes; **none is adopted
until signed.**

| # | Policy decision | Proposed default |
|---|---|---|
| **P-1** | **AD11-D13 — reviewer-identity erasure.** Whether a reviewer's (`iss`, `sub`) in P-10 may ever be redacted, under whose policy, requested and approved by whom. Recorded as "open, no recommendation", and it blocks AD-11 as a document. **It is a privacy decision about personal data held indefinitely** — see **§9.1** | **Never erase in the pilot; no erasure privilege is created**, on the basis that P-10 holds only an **opaque mapped ID** (AD11-D3), not a name or an IdP subject in the clear. **Reopen the moment a real subject-rights obligation appears** — the default is an acceptance of risk under D-16, not a finding that none exists. Until decided, **no P-10 row is erased and no erasure privilege exists** |
| **P-2** | **Separation of duties under solo mode** — **AD11-D9**, **AD10-D19** and **AD-12 Part B's second-reviewer question**. One person cannot be both submitter and independent reviewer | **Record the waiver as an exemption in force, explicitly not as compliance and explicitly not as confirmation.** No automatic self-review exists anywhere; a self-review attempt is refused and logged with **no waiver path in code**; a waived item is stored and shown **unconfirmed**; and **no waiver is ever counted or reported as independent confirmation**. The second-reviewer requirement is **not satisfiable** under D-26 and must not be shown as met |
| **P-3** | **Does D-28 satisfy §7.1's "dev mode removed"?** (D-28 §6 item 1.) A literal reading is unmet — `src/app.ts` keeps an in-process `?? "dev"` for the Phase 2 harness | **Narrow the content item explicitly, in these words: dev authentication is removed from the OIDC-only pilot deployment path, and retained only for isolated Phase 2 and D-24 regression tests.** What that asserts and what it does not: the pilot overlay runs `AUTH_MODE=oidc` and blanks `ALLOW_DEV_AUTH`, and `AUTH_MODE=dev` fails closed at startup without an explicit opt-in, so **no deployment path reaches dev auth** (verified). It does **not** assert that the dev-auth code is deleted — D28-3 requires it kept — nor that the in-process `?? "dev"` harness default is gone. **Record the narrowing and the residual together; do not restate the item as plainly satisfied** |
| **P-4** | **AD5-Q11(b)** — now due, because AD-7 opens AD-1 §3.4. Narrow the general payload-hash conflict rule to the slice's `event_id`-inequality rule, or widen the slice's | **Neither: keep both rules, per path**, as Q11(a) resolved. **AD-1 §3.4 is not reopened** and no approved text changes |
| **P-5** | **AD8-Q3** — accepting the §6.1 availability targets as research-pilot objectives on a single host with **no redundancy and no observation recovery-point objective** | **Accept, stated as limitations rather than implied**, consistent with exit criterion 8 |
| **P-6** | **AD11-D6 — retention values**, and whether any observed source may retain **less** than 24 h, which would reduce AD-2 **R-9** for that source. **Three obligations can conflict here** — see **§9.1** | **Adopt §8's values** under owner authority, **bounded above by each provider's Gate 3 terms**, with AD2-D2's 24 h as the P-2 floor. **No source retains less than 24 h without a recorded per-source decision**, and where a provider's terms forbid 24 h, **the provider's terms win and that source's R-9 is reduced on the record** |
| **P-7** | **AD-12 Part B — release of quarantined FX observations**, currently `[OPEN]` | **Owner-only release, recorded as a P-5 outcome** |
| **P-8** | **AD1P2-Q7 — CODEOWNERS.** Recommended by the 3.1 plan, deferred 26 Nov; under **D-26** there is no second owner to name | **Keep deferred, and record that D-26 is why.** Revisit if the project stops being solo |
| **P-9** | **AD10-D8 — TLS timing.** Decide the direction now, satisfied at 3.7, or leave it undecided | **Decide the direction now and record satisfaction as 3.7 work**, since it is a **precondition for any non-loopback use**, not hardening |
| **P-10** | **Whether to approve AD-10, AD-11, AD-2, AD-4 Part 2 and AD-7 as documents at all under solo review**, given the changes-requested rounds their reviewers never re-reviewed (§6) | **Approve, with §6's table reproduced in each document's status block**, so the weakness travels with the approval instead of disappearing into it. **Do not record the un-re-reviewed rounds as resolved** |
| **P-11** | **Authorizing one AD-4 minor revision (v0.3)** for **AD4P2-Q5**'s three rejection codes and **AD8-Q2**'s no-`stale_after_ms` announcement case, which touches **AD-4 §7** — approved text the 26 Nov extension did not authorize changing | **Authorize one AD-4 minor revision covering both**, so the rejection catalogue and the staleness rule stay in a single approved file |

### 9.1 Privacy, and retention obligations that pull in opposite directions

Three obligations meet in AD-11 and can contradict each other. This package does **not** resolve them;
it states the precedence it proposes so that the contradiction is visible before sign-off.

| Obligation | Where it comes from | Direction |
|---|---|---|
| **Audit permanence** | AD11-D12, §8: P-5 decision outcomes and P-10 reviewer references are **indefinite** | Keep |
| **Provider terms** | **Gate 3**, per provider; **AD5-Q6** (**D-7**); AD11-D6's upper bound | **May require deletion**, and may forbid 24 h retention outright |
| **Replay floor** | **AD2-D2 / R-9**: consumers replay 24 h of P-2 | Keep for at least 24 h |
| **Subject rights over personal data** | Not currently obligated under **D-16**; **P-1** | May require erasure |

**Proposed precedence, in order:** a provider's terms override the replay floor; audit permanence
overrides payload retention; and a subject-rights obligation, if one ever attaches, overrides the
indefinite reviewer reference.

**Why that is executable rather than a contradiction:**

- **AD11-D12(b)** is what reconciles the first two: P-5 keeps a **non-payload digest**, so evidence can
  be deleted on a provider's terms while the decision record survives. **No deletion may leave a P-5
  row pointing at evidence it claims still exists** — the row must say the evidence is gone.
- **Where a provider forbids 24 h retention**, that source's **R-9 is reduced for that source**, on the
  record, and the reduction is a Gate 3 condition — not a quiet exception to AD-2.
- **Personal data held:** P-10 holds an **opaque mapped ID** (AD11-D3), not a name or a clear IdP
  subject; P-7 `SecurityEvent` and P-8 `Session` hold authentication-related data under Part A, which
  this package does not change. The IdP holds the identities. **That is what makes P-1's "never erase"
  defensible today** — and it stops being defensible the moment a clear identifier is stored or a real
  obligation attaches, which is why P-1 is written as an **acceptance of risk, not a finding**.
- **Nothing here authorizes a deletion, an erasure privilege or a retention job.** AD11-D6's values and
  the `cbdc_retention` role are proposals; **no erasure privilege exists** until P-1 is decided.

---

## 10. Final owner sign-off checklist

**SIGNED by the project owner, 3 December 2026**, subject to §11.1's three conditions. Blocks A and B are granted; block C is **acknowledged as still open** — ticking it records that it was read, never that it was satisfied.

**A — Policy decisions first (§9), because eleven document rows depend on them**

- [x] **P-1** reviewer-identity erasure — *never erase in the pilot, as an accepted risk under D-16, not a finding* (§9.1)
- [x] **P-2** separation of duties — *waiver is an exemption, never confirmation; no automatic self-review; waived items recorded unconfirmed*
- [x] **P-3** dev-auth removal — *narrowed to: removed from the OIDC-only pilot deployment path, retained only for isolated Phase 2 and D-24 regression tests; residual named*
- [x] **P-4** AD5-Q11(b) — *keep both rules per path; AD-1 §3.4 not reopened*
- [x] **P-5** AD8-Q3 availability targets — *accepted as pilot objectives, stated as limitations*
- [x] **P-6** AD11-D6 retention values — *Gate 3 terms win over the 24 h floor, per source, on the record* (§9.1)
- [x] **P-7** quarantine release — *owner-only, recorded as a P-5 outcome*
- [x] **P-8** CODEOWNERS — *keep deferred; D-26 is the reason*
- [x] **P-9** AD10-D8 TLS — *direction decided now, satisfaction at 3.7*
- [x] **P-10** approving five documents under solo review — *approve only with §6's review table reproduced in each status block*
- [x] **P-11** one AD-4 minor revision (v0.3) for AD4P2-Q5 and AD8-Q2

**B — Documents, in dependency order (§3)**

- [x] **AD-4 Part 2** (v0.3) — AD4P2-Q1 to Q7
- [x] **AD-2** — AD2-D1 to D7; **AD2-D8 deferred (D-2)**
- [x] **AD-10** (v0.3) — **AD10-D14**, **AD10-D19**; **D-3 (B-4)** and **D-4 (TLS)** deferred
- [x] **AD-11** — AD11-D1 to D13, D15; **AD11-D14 deferred (D-2)**; **Part A preserved unchanged, P-7 and P-8 not re-homed**
- [x] **AD-3** — after AD-2
- [x] **AD-7** — AD7-D1 to D8
- [x] **AD-8** as a whole — AD8-Q1 to Q5, Q7 to Q10
- [x] **AD-6 Part 2** — after AD-7 and AD-11; **as a design decision only, not as an enforced control**
- [x] **AD-9** — after AD-8 and AD-10
- [x] **AD-12 Part B** — §3.3 load modes **still deferred (D-5)**
- [x] **AD-13** — last
- [x] **Scope §2.4**'s three remaining `[PROPOSED]` blocks

**C — What signature does not do. Each is acknowledged as STILL OPEN, not satisfied.**

- [x] **E-1** independent review of eight documents — *not satisfiable under D-26, not claimed*
- [x] **E-2** B-4, inference egress — *OPEN; T-5 ingestion-side only; T-13 not run*
- [x] **E-3** T6 instrumentation — *absent; N-1 and N-4 blocked*
- [x] **E-4** criterion 9 load tests — *AD-8 records the number, does not meet the criterion*
- [x] **E-5**, **E-12**, **E-13** AD-11's schema, roles, triggers and AD-6's database enforcement — *proposals; no migration authorized; only Part A's controls are in effect*
- [x] **E-7** TLS; **E-8** external security review — *E-8 genuinely blocked, needs a non-owner*
- [x] **Gates 1 to 4 remain CLOSED**; **3.2 is not content-ready until P-3 and does not exit without 3.7**; **3.7 is not startable**; **no code milestone is authorized**

**Signed 3 December 2026 — see §11.** Each document's status block now carries the approval, its
deferrals and §6's review position. All four gates stay CLOSED and no milestone changes state.

---

## 11. Approval record

**Granted by the project owner, 3 December 2026, relayed in session and not quoted.**
**Approved under D-26: no independent human review.**

**Granted:** §9 **P-1 to P-11**, and the §3 recommended decisions for **AD-4 Part 2** (v0.3), **AD-2**,
**AD-10** (v0.3), **AD-11**, **AD-3**, **AD-7**, **AD-8** as a whole, **AD-6 Part 2**, **AD-9**,
**AD-12 Part B** and **AD-13**, in that dependency order, together with scope **§2.4**'s three
remaining `[PROPOSED]` blocks. **AD2-D3 is approved at the lower AD-8 §6.2 envelope** (§2).

### 11.1 The three conditions of approval

| # | Condition | Where it binds |
|---|---|---|
| **1** | **Provider retention conflicts require separate approval, and replay guarantees are never silently weakened.** §9.1's precedence is the *analysis*, not a standing authority: where a provider's terms conflict with the AD2-D2 / **R-9** 24 h replay floor, that source needs **its own owner approval under Gate 3**, and any reduction of R-9 is **recorded explicitly against that source**. A reduced guarantee may never be implied, inherited from §9.1, or left unstated | **§9.1**; **AD2-D2**, **R-9**; **AD11-D6**, **AD11-D12**; **D-7** (AD5-Q6); **Gate 3** |
| **2** | **Manual observations remain disabled under D-26.** No `manual` source is registered and none may be. A waiver is an exemption and is **never independent confirmation**, never recorded or reported as one. **`confirmed: false` is a design requirement, not an implemented control** — nothing in the codebase implements it, and it must not be described as implemented, verified or in effect | **AD10-D19**; **AD11-D9**; **AD-12 Part B**; **§9 P-2**; **E-14** |
| **3** | **All deferrals, unmet evidence and unresolved independent reviews are preserved.** §4 (D-1 to D-10), §5 (E-1 to E-14) and §6 stand exactly as written. **No unimplemented control and no unverified criterion is marked complete** | **§4**, **§5**, **§6**; every document status block |

### 11.2 What each approval is, exactly

- An approved **document** is an approved **architecture decision record**. It authorizes **no code, no
  migration, no privilege change, no role, no schema, no trigger, no network change and no deployment.**
- **AD-6 Part 2 is approved as a design decision only.** **AD-6 is not enforced on either half** — the
  database half needs **E-12** and **E-13**, the network half **E-2**.
- **AD-11's approval preserves AD-11 Part A unchanged.** **P-7 and P-8 are not moved or re-homed**, the
  in-effect privilege controls and the **E-1** column grant stand, and the new schema, roles and
  triggers are **proposals** (**E-12**).
- **AD-8's approval records the latency budget.** **Official exit criterion 9 stays unmet**: no load
  test exists (**E-4**), and every render-endpoint target stays unmeasured (**E-3**).
- **P-3 narrows one content item.** Dev authentication is removed from the **OIDC-only pilot deployment
  path** and retained **only for isolated Phase 2 and D-24 regression tests**. The dev-auth code is
  **not deleted** (D28-3 requires it kept) and the in-process `?? "dev"` harness default **remains**.
  **Milestone 3.2 is content-ready on this narrowing; it has not exited.**
- **No gate passes.** **Gates 1 to 4 remain CLOSED.** The **external security review (E-8)** stays a
  genuine Gate 4 precondition that solo approval cannot satisfy (D-26 §1.1).**
