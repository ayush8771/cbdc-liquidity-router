# AD-8: Non-Functional Budgets — Latency, Freshness, Monitoring and Recovery

**APPROVAL RECORDED — project owner, 3 December 2026.** **APPROVED AS A WHOLE DOCUMENT**, with **AD8-Q1 to Q5 and Q7 to Q10** decided as in §3.7 of the package. This supersedes the 26 November 2026 partial approval; **AD8-Q6 is unchanged**. Granted under **D-26: no independent human review**, through `docs/PHASE3_3_1_APPROVAL_PACKAGE.md` §11, **subject to its §11.1 conditions 1 to 3**. **AD8-Q4 and Q8 are decided and, under AD2-D3's lower envelope, moot — no AD-8 revision, re-approval or budget re-measurement is required before milestone 3.4.** **AD8-Q9 → a harness-only hook**, which approves a **direction, not a measurement**. **Gap 1a stays OPEN: T6 is not instrumented**, so §3.1's end-to-end p95, §3.2's T5→T6 segment and §3.4's reconnect-to-render p95 and first-snapshot figure remain **unmeasured** and **N-1 and N-4 remain blocked (E-3)**. **Official exit criterion 9 remains UNMET: this approval records the budget; no load test exists (E-4), and the rate limits are not load-tested (E-9).** **AD8-Q2 requires the authorized AD-4 minor revision (P-11), which has not been made.** **F-5's targets are no longer provisional as numbers, but nothing is measured against them.**

**The status line below is kept verbatim as the record of this document's review state.** Per §11.1 condition 3 it is **not** amended: the changes-requested rounds recorded there were **never re-reviewed**, and this approval does not convert, resolve or re-attribute them (**E-1**). **It authorizes no code, migration, privilege change, role, schema, trigger, network change, deployment, PR or merge; it closes no deferral and meets no evidence requirement.** **All four capability gates remain CLOSED.**


**Revision v0.9, 6 December 2026 — a narrow, owner-authorized CORRECTION to §8.3, and nothing else.** Adds **§8.3.1**: drill **R-5** must **re-apply the existing, unchanged `infra/scripts/db-roles.sql`** after a restore and **verify privileges with `verify-db-roles.mjs` before restarting the services**, because `pg_restore` under this project's `--no-privileges` dump and restore brings the tables back **without their grants** — measured, 32 grants to 0 and the verifier failing 28 assertions (`docs/PHASE3_37L_EXIT.md` §2.1). **No threshold, budget, objective, metric, alert, acceptance criterion or other drill changes**, the approval status above is untouched, and **no code, migration, privilege change, role, schema, trigger, network change, deployment, PR or merge is authorized**. **All four capability gates remain CLOSED.**

**Status:** **DRAFT v0.8. PARTIALLY APPROVED — the synthetic rows only.** 26 November 2026. **The document as a whole is NOT approved**, so **F-5's targets stay provisional and official exit criterion 9 is unmet** (scope §2.3, §8.2 item 9). v0.7's text is unchanged by the partial approval; v0.8 records it.
**What the project owner approved, 26 November 2026 — synthetic-only, as requested in `docs/PHASE3_33A_AUTHORIZATION.md` §5** (relayed in session, not quoted): **§3.5's `synthetic` column only** — outage at 3 consecutive failures or a silence window of 3 × `expected_interval_ms`, `dedup_window` **300 s**, `stop()` shutdown budget **2 000 ms**; **§4.2's `synthetic` row with §4.3** — `expected_interval_ms` 2,000; `live_max_age_ms` **null**, so a synthetic value is **never Live**; `stale_after_ms` 6,000; `unavailable_after_ms` 30,000; `clock_tolerance_ms` 1,000; and **§4.4's plausibility bounds for the synthetic category only**. **These values apply to a newly registered synthetic source**, and the **D-24 slice keeps its own approved values** (§3.5, §4.3) — a test states which of the two it exercises and never applies one set to the other.
**What that partial approval decides and does not decide:** it decides **AD8-Q6** — age from `source_timestamp`, falling back to `retrieved_at` — because the synthetic profile rests on it directly. It does **not** decide **AD8-Q1, Q2, Q3, Q4, Q5, Q7, Q8, Q9 or Q10**, which stay **open**; `3 × expected_interval_ms` is adopted **for the synthetic category only** and **not** as the general stale rule (Q5). **Q4 and Q8 must be settled before milestone 3.4.** The **§8.2 service-level 10 s shutdown budget is not approved** and was not requested: it concerns Express, the hub and the database. **No gate passes, and all four capability gates remain closed.**
**Technical sign-offs, relayed from PR #38 and not quoted:** **Dev B (Anvesh) — §8.2 GRANTED as technically acceptable**, the shutdown requirements recorded as accurately reflecting `lifecycle.ts`, Compose's default grace period and the **zero-margin** limitation; **Dev C (Varshini) — PASS** on the synthetic freshness profile, its 3× and 15× arithmetic, monotonic age advancement, exact threshold boundaries, null-timestamp handling and the never-Live synthetic label, all confirmed compatible with the existing D-24 frontend; **Dev D (Nisarga) — accepted** published-status ownership, synthetic timing, shutdown and harness requirements. **Review history:** PR #30 — **CHANGES_REQUESTED by Nisarga (26 Nov, on v0.1) and by Varshini, Dev C (26 Nov)** — findings applied.
**Revision v0.8, 26 November 2026 — PARTIALLY APPROVED, synthetic rows only.** Records the three technical sign-offs of PR #38 and the project owner's **bounded** approval of the synthetic values, with **AD8-Q6 decided** and **Q1 to Q5 and Q7 to Q10 left open**. **No number, threshold, budget, metric, alert, objective or gate changes**, and the **D-24 slice keeps its own approved values**. The document as a whole stays a **DRAFT awaiting full approval**, so **F-5 stays provisional and exit criterion 9 stays unmet**.

**Revision v0.7, 26 November 2026 — still DRAFT, and not re-reviewed.** Two clarifications, **documentation only**. **No threshold, enum, schema, contract, ownership, runtime, Compose file, CI workflow or code changes, and nothing is authorized.** Changes:

- **§8.2 — the 10 s shutdown budget is the whole Docker grace period, not a figure below one.** v0.6 said 10 s was "below the Compose and orchestrator default kill timeout"; Docker's default stop grace period **is** 10 s, so the margin is **zero** and an overrun is a **SIGKILL with a non-zero exit**, failing **R-6** and AD-1 §6 item 4. The budget is restated with that cliff named, and **no Compose or `stop_grace_period` change is proposed or authorized**.
- **§5.1 — Express owns the published `source.status`.** v0.6 attributed it to ingestion. Ingestion publishes **no** status field (`ingestion-latest.v1.schema.json`, `additionalProperties: false`) and its internal state is never serialized; Express derives the published `starting`/`ok`/`outage` from its **own** poll (`services/backend/src/observations/poller.ts`). Ingestion keeps the **internal** adapter status (AD-5 §9), which reaches the browser through no field today.

**Revision vv0.5, 26 November 2026 — still DRAFT, and not re-reviewed.** Applies **Anvesh's (Dev B's) CHANGES_REQUESTED re-review of PR #30** on commit `e457bcf`, together with the conditions in **Nisarga's** re-review that fall in the same sections. Both texts are on the pull request, not in the repository. Documentation only; it preserves every correction from **Varshini's** and Nisarga's earlier rounds, and changes no approved D-24 contract, schema, threshold, ownership or implementation. Cross-AD decisions stay **provisional**: AD-2 is itself a draft (PR #32), and nothing here approves it or is approved by it. Changes:

- **Blocker 3 (H6) fixed — §6.2.1 rewritten and extended beyond event rates.** A dimension-by-dimension table now covers **burst rate and duration** (AD-8 100/s for 10 s versus **AD-2 R-3** 200/s for 60 s, 12× the events), **browser stream concurrency** (20 total versus **R-11** 60, 3×), **server-side consumers** (**R-11** ≤ 3, AD-8 silent), **distinct subjects**, **producer retention before acceptance** (**R-7** 12,000 events / 32 MiB / 10 min, AD-8 silent), **consumer replay** (**R-9** 24 h, AD-8 silent), **browser replay**, **durability**, **overload** and **latency**. The reconciliation rule now applies **per dimension**, and adds a case for dimensions AD-8 leaves silent: AD-8 **adopts** AD-2's approved figure without re-measuring a bound it never claimed. §8.1 records where a recovery objective would come from.
- **Blocker 3, second part — the contradictory G-1 target is corrected. New §6.1a.** "100%, with unexplained loss ≥ 99.9% accounted" was two incompatible targets in one cell. G-1 is now (1) an **accounting identity** that must balance exactly, with **no percentage target**, matching **AD-2 R-6**; (2) **measured** loss that is bounded and counted, not budgeted — AD-2 **L-1** buffer exhaustion and **L-2** expiry; and (3) **crash and restart loss**, which is **unquantifiable** (AD-2 **L-3**), reported as a **gap marker with the last acknowledged position and never as a number**, with the identity reset at the boundary and **no zero-loss claim across it**. **N-13** and the metric catalogue are aligned, and a durable producer buffer is noted as needing an approved change to ingestion's no-volume isolation.
- **Blocker 4 (M1) fixed — §4.2:** the economic-indicator `unavailable_after_ms` becomes **max(3 × release period, 90 days)**, so AD-4 §7's `stale_after ≤ unavailable_after` invariant holds at every period. The old 90-day constant broke it for anything published less often than every 60 days — an annual series would have been **withdrawn at 90 days before going stale at 547**. A worked table and the AD-5 **A-2** startup check are recorded.
- **New §6.2.1a** (Nisarga): the **500-subject** capacity bound is a **store and pipeline** figure and is **not** a browser contract. The approved channel carries **exactly four FX pairs in a fixed order**, enforced in the schema, Express and the browser, so growing the subject set is a **protocol change** (AD-4 Part 2 §6.2.1, **AD4P2-Q7**), not a capacity decision. **Nothing in AD-8 authorizes a fifth pair.**
- **Message-size wording corrected** (Nisarga): §6.2 now distinguishes the **65,536-byte event payload** limit, excluding SSE framing, from the **131,072-byte** client parser buffer, and notes neither bounds a stored envelope.

**Revision v0.6, 26 November 2026 — still DRAFT, and not re-reviewed.** Documentation only. One arithmetic and wording correction, raised in the project owner's review of PR #36 and requested in `docs/PHASE3_33A_AUTHORIZATION.md` §5.4: **§4.3** said the D-24 slice satisfied §4.2's synthetic row "for the first three settings" and that its `unavailable_after_ms` of 30 000 was "**tighter**" than 15 × interval. **15 × 2 000 ms = 30 000 ms**, so the fourth setting agrees as well and neither value is tighter. A table now states all four, and the coincidence is explicitly **not** offered as validation of §4.2's multiples. No threshold, formula, approved value or behaviour changes.

**Revision v0.2, 26 November 2026 — still DRAFT.** Applies **Nisarga's CHANGES_REQUESTED review of PR #30**, submitted on v0.1 (`5f78500`); its text is on the pull request, not in the repository. Nothing in it approves this document, and no approved decision, contract, threshold, ownership or gate moves. Changes:

- **Blocker 1 fixed:** **new §6.0** separates **G-1 event delivery** (no loss, T1 to T4) from **G-2 browser update coalescing** (convergence, T4 to T6). v0.1 stated one ≥ 99.9% delivery target while §6.3's newest-wins backpressure deliberately discards superseded updates — a contradiction. §6.1's single indicator becomes two, §6.3's backpressure is identified as G-2, and acceptance is split into **N-13** (accounting identity) and **N-14** (coalescing and convergence invariants).
- **New §6.2.1:** the provisional capacity difference between the slice's measured 2 events/s, AD-8's 20/100 design envelope and AD-2's unwritten requirement, with a reconciliation rule — if AD-2 exceeds the envelope, AD-8 is revised, re-approved and its budgets **re-measured** before milestone 3.4.
- §4 and §8.1 now cross-reference null source timestamps (AD-5 §8.4), restart-safe deduplication (AD-5 §8.5) and the pending delivery semantics (AD-5 §3.7). **New N-15 and N-16** accept those two.
- §7.1 gains `stream_coalesced_updates_total`, `stream_newest_dropped_total` and `observation_unaccounted_total`; §7.3 gains alerts **G-1** and **G-2**, both of whose defect counters must stay zero.
- §11 gains **AD8-Q7** (the G-1/G-2 split) and **AD8-Q8** (the reconciliation rule).

**Revision v0.4, 26 November 2026 — still DRAFT, and not re-reviewed.** Applies **Varshini's (Dev C's) second CHANGES_REQUESTED review of PR #30**, on commit `40735e5`; its text is on the pull request, not in the repository. Documentation only, and it preserves every earlier correction. Changes:

- **Finding 2 fixed — §3.1.** The claim that the p95 target is "already met with margin by the D-24 slice's architecture" is **removed**. The row now states the target is **unmeasured**, because T6 is not instrumented, and that the slice's figure covers a **narrower** interval and is not evidence for this one — consistent with §2.3.1, §2.4's T6 block and gap **1a**.
- **Finding 3 fixed — §3.4 rewritten, new §3.4.1.** The **attribution is corrected**: AD-1 §3 defines reconnect as "from the moment the backend is reachable through Nginx" and names **no render endpoint**, so the to-render half was this document's proposal, not approved text. §3.4's table now marks every row's measurement status; §3.4.1 tabulates measured against proposed, records that the probe ends at **first snapshot frame arrival** and that the Playwright spec **counts streams started without measuring any duration**, so **no mechanism measures reconnect-to-render**. §3.2 marks the **T5-to-T6 segment unmeasured** in both paths. Gap **1a** is extended to every render-endpoint target and **new gap 1b** records that the **real client's** reconnect behaviour is unmeasured — the probe implements none of its backoff, header-timeout, no-bytes-timeout, single-connection or permanent-stopped behaviour. **N-4** now carries both obligations explicitly, and the "backoff fits the target" reasoning is marked as an argument from the schedule rather than a measurement.

**Revision v0.3, 26 November 2026 — still DRAFT, and not re-reviewed.** Applies **Varshini's (Dev C's) CHANGES_REQUESTED review of PR #30**, whose text is on the pull request, not in the repository. It preserves Nisarga's v0.2 corrections and changes no approved D-24 contract, schema, threshold or ownership: every finding was a **documentation** inaccuracy about the existing implementation, and the corrections describe that implementation rather than proposing a change to it. Unresolved architecture decisions stay **provisional**. Changes:

- **Finding 3 fixed — new §2.3.1:** distinguishes the **measured** quantity from the **proposed** one. The D-24 probe measures `emitted_at` (T2) to **frame arrival** at a programmatic SSE client, clock-skew-corrected, against AD-1 §3's approved p95 ≤ 1 s; AD-8 proposes **T1 to T6**, retrieval to render. The proposed interval is strictly wider at both ends, so the slice's passing figure is **necessary but not sufficient** and is **not evidence** for §3.1. The shared 1000 ms number is a coincidence of F-5's target, not a derivation. §3.1 and **N-1** now say so.
- **Finding 4 fixed — §2.4 gains an explicit status block:** T6 is **not instrumented** anywhere in the slice; the client's existing `performance.now()` use is for advancing a value's age and is unaffected. It is a proposed **test-harness measurement** for N-1 and N-14 — **not** a product requirement, **not** production browser telemetry (which §7.2 already forbids and which would be AD-10's to assess), and **not** a change to the approved D-24 client. Two build options are sketched; **AD8-Q9** asks which, if either.
- **Finding 2 fixed — §5.1:** the published `source.status` is the approved **closed three-value enum** `starting | ok | outage`. `down` is **internal** to ingestion and publishes as `outage` (AD-5 §9.3). §7.1 labels the metric with the internal set and §7.3's **S-2** is identified as the only place the distinction is actionable.
- New **AD8-Q9** (T6 instrumentation) and **AD8-Q10** (accepting §2.3.1's distinction); new gap **1a**: §3.1 has no measurement at all until T6 exists.

**Lead:** Dev A. **Reviewers:** Dev B, Dev C, Dev D (3.1 plan §3). **Approver:** project owner. Dev A is also the approver, so the second-reviewer rule (D-20) applies: at least one of Dev B, Dev C and Dev D reviews before the decision.
**Scope source:** `docs/PHASE3_SCOPE.md` v1.4 §2.3 (F-5, F-6), §7.3 (AD-8 row), §8.2 item 9, §10.2 (P2); **D-12** — "the numeric latency budget and the freshness thresholds are set in milestone 3.1".
**Needs first:** F-5, F-6. **Feeds:** AD-9; milestones 3.5 and 3.7; exit criterion 9. It supplies every number that **AD-5** names and leaves unset, and the profile values that **AD-4 §7** places in the AD-5 registry.
**Relies on:** AD-4 **v0.2** (approved for the D-24 slice only) for the freshness model; AD-1 component view **v0.5** for the D-24 slice's own figures, which it does not change.

Every statement cites the decision it rests on. Everything else is **[PROPOSED]**. This document changes no code, no schema, no Compose file, no CI workflow and nothing in API contract v0.4. It sets **no** Phase 1 or Phase 2 budget: the engine pool's 10 s execution limit and 12 s request deadline are unchanged (**A-8**), and no routing figure here replaces one of theirs.

**What this document does not do.** It does not approve a milestone, pass a gate, or authorize any exposure beyond the private development environment (D-6, D-16, D-18). It sets targets for a **single-host, containerized research pilot** (F-6), which are engineering objectives, not a claim about performance on a real CBDC network (roadmap §1, §7.7).

---

## 1. What is being budgeted, and what is not

| Budgeted here | Not budgeted here |
|---|---|
| Observation delivery latency, end to end and per segment (§3) | Routing request latency, which keeps its Phase 2 budgets (A-8) |
| The **two delivery guarantees**: G-1 event delivery and G-2 browser update coalescing (§6.0) | The delivery **semantics** — at-least-once versus at-most-once, acknowledgement, replay — which are **AD-2** and **AD-3**'s, and are enumerated in AD-5 §3.7 |
| Observation freshness, staleness and withdrawal (§4, §5) | What is *shown* at each state — **AD-9** |
| Reconnect and resync time for the browser channel (§3.4) | The channel's protocol and messages — **AD-7** |
| Availability, capacity and the event-rate envelope (§6) | Throughput requirements and the mechanism — **AD-2**, **AD-3** |
| Monitoring metrics, SLIs and alert thresholds (§7) | The exposure plan, identity and rate limits — **AD-10** |
| Recovery objectives and drills (§8) | Storage, retention and the audit trail — **AD-11** |
| Clock discipline and tolerance (§10) | The engine's reference-date limits, which are unchanged (A-6) |

**Routing is unaffected by every number in this document.** An observation that misses its budget, goes stale, is withdrawn or disappears entirely changes only the observation panel: **AD6-Q2** (owner-decided) requires that an observation outage never block simulation-based routing, and AD-6 §6 requires the converse too — an inference failure does not hide observations.

---

## 2. The measurement model

### 2.1 Why this section comes first

F-5 gives "event-to-display p95 ≤ 1 s" without saying where the measurement starts, and the 3.1 plan §6 records this as a risk: *"event-to-display can be measured from the source timestamp or from ingestion. Until AD-8 fixes this, the 1 s figure cannot be tested."* A budget without a defined start point is not testable, so the points are named before any number is given.

### 2.2 Named measurement points

**[PROPOSED]** One timeline per observation. Every point is recorded in milliseconds on the clock named, and the clock matters: only differences measured on **one** clock are valid latencies.

| Point | Meaning | Clock | Recorded by |
|---|---|---|---|
| **T0** | `source_timestamp`: when the provider observed or published the value | **Provider's** | The provider; copied into the envelope (AD-4 §5) |
| **T1** | `retrieved_at`: the raw value is received by ingestion | Ingestion host | Ingestion (AD-4 §5) |
| **T2** | `emitted_at`: the envelope is assembled, validated and hashed | Ingestion host | Ingestion (AD-4 §5) |
| **T3** | The event is accepted by distribution | Distribution host | Distribution (AD-3's mechanism) |
| **T4** | Express accepts the event as the subject's current value | Express host | Express |
| **T5** | The bytes of the corresponding `update` message are written to the client socket | Express host | Express |
| **T6** | The browser has rendered the new value | Browser | The web client, by `performance.now()` |

In the single-host pilot (F-6), T1 to T5 are on **one** host and one clock, which is what makes the segment budgets in §3 measurable without clock synchronization. T0 is on a third party's clock and T6 is on the user's; §2.4 and §10 handle both.

### 2.3 The definitions that F-5 left open

**[PROPOSED]** Two different quantities, both needed, deliberately given different names:

| Name | Interval | What it answers | Budgeted in |
|---|---|---|---|
| **Delivery latency** | **T1 to T6** | "How fast is *our* pipeline?" — the part the project controls | §3.1, and it is what **F-5's 1 s** is applied to |
| **Observation age** | **T0 to the evaluation time** | "How old is this *value*?" — what the user must be told | §4, and it is what freshness and the labels use |

**[PROPOSED] F-5's "event-to-display" means delivery latency, T1 to T6.** The alternative, starting at T0, would make the budget depend on a provider's publication delay and on a third party's clock, so a provider's 3 s delay would show as a failure of our pipeline. The provider's contribution is not ignored: it is **T0 to T1**, measured and reported separately as **source delay** (§3.3), and it is what freshness and the display label already carry to the user.

#### 2.3.1 This is not what the D-24 slice measures today

**The existing, approved measurement is a different quantity, and its figure is not evidence for the proposed budget.** Both ends differ.

| | **Measured today (approved)** | **Proposed here** |
|---|---|---|
| Name | **Arrival latency** | **Delivery latency** |
| Interval | **`emitted_at` (T2) to arrival** at the SSE client | **T1 to T6**, retrieval to render |
| Start | **T2**, envelope assembly | **T1**, `retrieved_at` |
| End | **Arrival** of the frame at the client, before any parsing or rendering | **T6**, the value rendered in the browser |
| Client | A **programmatic** SSE reader, `e2e/p3_stream_probe.py`, on the host | The **browser** |
| Clocks | Two — the stack in the Docker VM, the probe on the host — so the figure is **clock-skew-corrected**, and the probe reports the raw and corrected values side by side | One host, with T6 handled by §2.4's correlated marker |
| Budget | **p95 ≤ 1000 ms**, as AD-1 §3 states it: "display p95 ≤ 1 s from `emitted_at`, with both clocks on one host" | p95 ≤ 1000 ms (§3.1) |
| Status | **Approved for the D-24 slice**, and AD-1 §3 calls its numbers "for the slice, not final budgets" | **Proposed**, unapproved, and **not yet instrumented** (§2.4) |

**What follows from the difference:**

- **The slice's passing figure does not demonstrate the proposed budget.** It omits T1 to T2 at the start and everything after arrival at the end — parsing, validation, state update and render. Those are small, but "small" is an expectation, not a measurement.
- **The two budgets happen to carry the same 1000 ms number**, which is a coincidence of F-5's target, not a derivation. The proposed interval is strictly wider than the measured one, so meeting the measured budget is **necessary but not sufficient** for the proposed one.
- **The slice's approved target is unchanged by this document.** AD-1 §3 keeps its own definition for as long as the slice runs; §2.3 governs the full-Phase-3 budget that AD-8 proposes.
- **§9's N-1 therefore needs new instrumentation** (§2.4), not a re-reading of the existing probe output. Until it exists, §3.1's figures are design targets with **no** corresponding measurement, which §12 item 1 records.

**[PROPOSED] AD4-Q1 is decided here, as AD-4 §11.2 directs.** Freshness **age** is measured from `source_timestamp`, with `retrieved_at` as the fallback where the source timestamp is null — which is AD-4 §7's draft position, adopted unchanged. The two decisions are consistent: age starts at T0 because it describes the value; delivery latency starts at T1 because it describes the system.

### 2.4 How each is measured

**[PROPOSED]**

- **T1 to T5** are differences on one host's monotonic clock, so they are exact and need no tolerance.
- **T6** is a browser clock, so **T1 to T6 cannot be computed by subtraction across machines.** It is measured by a **correlated marker**: Express stamps each `update` with its own `server_time` (AD-1 §3.2 already carries this field), the client records a monotonic timestamp at render and reports the paired values, and the figure is derived in the acceptance harness from a session whose clock offset was measured by a round trip at connection. In the single-host pilot the browser and the server are the same machine, as AD-1 §3 already assumes for the slice's target — "with both clocks on one host".

##### T6 instrumentation does not exist, and what it would be

**[PROPOSED.]** To be unambiguous, because the paragraph above describes a mechanism rather than a fact:

| Question | Answer |
|---|---|
| Is T6 instrumented in the D-24 slice? | **No.** Nothing in `services/web/src` or the browser spec measures render latency. The client's existing `performance.now()` use is for **advancing a value's age** monotonically (AD-4 §7; AD-1 §3.3), which is a different purpose and is unaffected |
| What is being proposed, then? | A **test-harness measurement**, used only to accept §3.1's budget in **N-1** and §6.0's convergence in **N-14** |
| Is it a product requirement? | **No.** No pilot user sees it, no UI element depends on it, and nothing in AD-9's display rules needs it |
| Is it production telemetry from the browser? | **No, and none is proposed.** Shipping render timings from a user's browser would be new outbound data about a named pilot user, and §7.2 already forbids a metric carrying a user identity. If it is ever wanted, it is **AD-10**'s to assess and the owner's to approve |
| Does it change the D-24 client? | **No.** Instrumenting it is a change to the **web client**, owned by **Dev C**, in a **later milestone** (3.5). This document proposes no change to the approved slice |
| What happens until it exists? | §3.1's end-to-end figures have **no measurement**. The existing probe measures §2.3.1's narrower arrival latency, which is necessary but not sufficient |

**How it would be built, if approved.** The least invasive form is a **harness-only hook**: the client exposes a render timestamp for the harness to read in a test build or behind a test-only flag, so no timing path exists in the production bundle. A second option is a Playwright-side measurement taken entirely from outside the client, which needs no client change at all but measures paint rather than state commit. **AD8-Q9** (§11) asks the owner which, if either, is wanted; **Dev C** owns the answer's implementation and **AD-13** the harness.
- **T0 to T1** is a difference across clocks and is therefore an estimate, bounded by `clock_tolerance_ms` (§10). It is reported as a distribution, never as a precise per-event number, and it is **never** used to judge the pipeline.
- **Percentiles** are computed over a stated window and a stated sample, both reported with the figure. A p95 over 20 events is not a p95.

---

## 3. Latency budgets

### 3.1 End-to-end delivery latency (T1 to T6)

**[PROPOSED]** Finalizing F-5's provisional target.

| Measure | Target | Rationale |
|---|---|---|
| p50 | ≤ 250 ms | — |
| **p95** | **≤ 1000 ms** | **F-5's figure, adopted unchanged.** **Unmeasured:** no measurement of this interval exists, because T6 is not instrumented (§2.4, §2.3.1, gap **1a**). The slice's passing figure is for a **narrower** interval — `emitted_at` to programmatic SSE frame arrival — and is **not** evidence for this one |
| p99 | ≤ 2000 ms | One slow GC or one backpressure event must not count as a breach |
| Hard ceiling | 5000 ms | Beyond this the event is **late**, counted as a breach, and still delivered — never dropped. A dropped event would make the panel silently wrong, which is worse than a slow one |

Conditions: the §6.2 event-rate envelope, the §6.3 concurrency limits, one host, a warm process. Measured over a window of at least 300 s with at least 500 delivered events — the same shape as the soak the D-24 acceptance harness already runs (`docs/PHASE3_D24_ACCEPTANCE.md` §1, a 300-second soak).

**These figures are proposed and unmeasured.** The existing soak measures §2.3.1's **arrival latency** — `emitted_at` to frame arrival at a programmatic SSE client, clock-skew-corrected, against AD-1 §3's approved p95 ≤ 1 s — which is a **narrower interval at both ends** than T1 to T6. Meeting it is necessary but not sufficient here, and the end-to-end figures above have no corresponding measurement until **T6 instrumentation exists** (§2.4), which it does not. **The slice's own approved target is unchanged.**

### 3.2 Segment budgets

**[PROPOSED]** They sum to less than the p95 ceiling, leaving headroom; a breach is attributed to a segment rather than to the pipeline as a whole.

| Segment | Interval | p95 | Owner |
|---|---|---|---|
| Ingestion processing | T1 to T2 | ≤ 50 ms | Dev A |
| Ingestion to distribution | T2 to T3 | ≤ 100 ms | Dev A, Dev D |
| Distribution to Express | T3 to T4 | ≤ 300 ms | Dev B |
| Express to the wire | T4 to T5 | ≤ 100 ms | Dev B |
| Wire to render | T5 to T6 | ≤ 250 ms | Dev C |
| **Measurement status** | **T5 to T6 is unmeasured**, in the steady-state path and in the reconnect path alike: no mechanism measures render (§2.4, §3.4.1). Every other segment is measurable on one host's clock today | — | — |
| **Total** | **T1 to T6** | **≤ 800 ms**, against the 1000 ms budget | — |

**The D-24 slice's own figures are unchanged.** Its poll adds up to one poll interval of its own (500 ms, AD-1 §3), because a poll is not a push; AD-1 §3 states its target as "display p95 ≤ 1 s from `emitted_at`, with both clocks on one host", and calls its numbers "for the slice, not final budgets". When AD-3's mechanism replaces the poll (AD-1 §4), the T2-to-T4 path becomes push-driven and §3.2 applies.

### 3.3 Source delay (T0 to T1)

**[PROPOSED]** Measured and reported, **not** budgeted by this project: it is the provider's. Per source, the p50 and p95 of T0-to-T1 are recorded, and a p95 that exceeds the source's `expected_interval_ms` is a **data-quality finding for Gate 3 review**, not a pipeline breach. For a synthetic source it is the generator's own offset and is near zero by construction.

### 3.4 Reconnect and resync

**[PROPOSED]** Finalizing F-5's second figure. **Every target in this section is unmeasured**, for the reasons in §3.4.1.

| Measure | Target | Definition | Measured? |
|---|---|---|---|
| Reconnect **p95** | **≤ 5000 ms** | **F-5's figure, adopted unchanged.** From the moment the backend is reachable **through the edge proxy** to the moment a valid `snapshot` has been **rendered** | **No.** The render endpoint is **proposed here**; nothing measures it (§3.4.1) |
| First snapshot after connect | p95 ≤ 500 ms | A connection that opens without a snapshot is not a working stream. Measured to **arrival**, not render | **No.** The probe asserts a snapshot arrives, not how long it took |
| Resync completeness | 100% | A snapshot replaces all client state, so no subject may be left stale from before the gap (AD-1 §3.3) | Partly: the probe checks the new stream's frames against the shared checker |

**Excluded from the reconnect target**, as AD-1 §3.3 already excludes them for the slice: permanent stopped states; a 429; a server-requested wait (`Retry-After`); and the hidden-tab and resumption states of AD-1 §3.3.1. Each is a deliberate wait, so counting it as latency would punish correct behaviour.

#### 3.4.1 The render endpoint is proposed, not approved, and is unmeasured

**The attribution in earlier drafts was wrong, and is corrected here.** AD-1 §3 defines the slice's reconnect target as **"reconnect p95 ≤ 5 s from the moment the backend is reachable through Nginx"**. It names **no render endpoint**, so "AD-1 §3's definition, generalized" misattributed the **to-render** half to approved text. The start point is AD-1 §3's; **the end point is this document's proposal**.

| | **Measured today** | **Proposed here** |
|---|---|---|
| Start | The backend is reachable through Nginx, from health probes | Same |
| End | **The new stream's first `snapshot` frame arrives** at `e2e/p3_stream_probe.py`, a programmatic SSE reader | **The snapshot is rendered** in the browser (**T6**) |
| Reported | `reconnect after restart: [...] ms; p95 ... ms`, against a 5000 ms budget, over a handful of samples | p95 ≤ 5000 ms over a stated sample |
| Status | **Approved for the slice** (AD-1 §3) | **Proposed, and not instrumented** |

**What the browser does and does not contribute.** The Playwright spec (`e2e/p3/observations.spec.ts`) asserts **how many streams started** — for example that a soak needs no reconnect, that faults needed none, and that a restore starts exactly one. It is a **correctness** check on reconnect *behaviour*, and it measures **no duration**. So:

- **no mechanism measures reconnect-to-render**, in either the probe or the browser spec, and none is implemented;
- the gap is the same one as §2.4's: it needs **T6 instrumentation**, which does not exist (**AD8-Q9**);
- consequently the **T5-to-T6 segment** of §3.2 is **unmeasured** too, in the reconnect path as in the steady-state path.

**The real client's own behaviour still needs acceptance testing against this target, separately from instrumenting T6.** The probe is not the product client: it does not implement the client's backoff schedule, its 2 s response-header timeout, its 35 s no-bytes timeout, its single-connection rule or its permanent stopped states (AD-1 §3.3, §3.3.1, §3.3.2). The approved reasoning that the backoff **fits** the target — AD-1 §3.3 lowered the slice's maximum from 4 s to 2 s because "4 s after a hung 2 s attempt would exceed the 5 s target" — is an argument from the schedule, **not a measurement of the client**. **N-4** therefore has two obligations, neither met: measure the real client's reconnect duration from each recoverable cause, and do it to the render endpoint.

**Backoff must fit the target.** The general rule stands as a design constraint: **the attempt timeout plus the maximum backoff must be under the reconnect p95 target.** It is a property of the configured schedule, verifiable by inspection, and it is **not** evidence that the target is met.

### 3.5 Adapter-side timing values (the numbers AD-5 defers)

**[PROPOSED]** Per transport, as registry defaults; a source's record may tighten them, never loosen them beyond the ceiling.

| Setting | `websocket` | `poll` | `scheduled` | `synthetic` |
|---|---|---|---|---|
| Request or connect timeout | 10 000 ms | 2 000 ms | 30 000 ms | n/a |
| Read timeout, per item or chunk | 35 000 ms | 2 000 ms | 30 000 ms | n/a |
| Backoff `base` (§7.2 of AD-5) | 1 000 ms | 1 000 ms | 60 000 ms | n/a |
| Backoff `ceiling` | 30 000 ms | 30 000 ms | 900 000 ms | n/a |
| `Retry-After` clamp | 1 to 300 s | 1 to 300 s | 1 to 3600 s | n/a |
| Breaker: failures / window | 5 in 60 s | 5 in 60 s | 3 in 3600 s | n/a |
| Breaker cooldown | 60 s | 60 s | 600 s | n/a |
| Outage: consecutive failures | 3 | 3 | 1 | 3 |
| Outage: silence window | 3 × `expected_interval_ms` | 3 × `expected_interval_ms` | 1.5 × the scheduled period | 3 × `expected_interval_ms` |
| Max response body | 1 MiB | 1 MiB | 8 MiB | n/a |
| `dedup_window` | 300 s | 300 s | 7 days | 300 s |
| Shutdown budget (`stop()`) | 2 000 ms | 2 000 ms | 2 000 ms | 2 000 ms |

The 35 000 ms websocket read timeout is deliberately above the 15 s heartbeat interval the slice uses (AD-1 §3.2) and matches the slice's own 35 s no-bytes rule (AD-1 §3.3), so one missed heartbeat is not a fault and two are.

**The D-24 slice keeps its own values** — a 400 ms poll deadline, a 500 ms interval, a 1 to 30 s `Retry-After` clamp, 3 failures or 2 s to outage, a 64 KiB body limit (AD-1 §3.1) — because they are approved for that slice and tuned to a 2 s generator interval. §3.5 governs new adapters.

---

## 4. Freshness

### 4.1 The model is AD-4's

**[APPROVED]** (AD-4 §7) Freshness is a function of the event, its source profile and the evaluation time; **age** is the evaluation time minus `source_timestamp`, or minus `retrieved_at` when the source timestamp is null; a negative age within the clock tolerance counts as 0; the ordering `live_max_age_ms` ≤ `stale_after_ms` ≤ `unavailable_after_ms` holds where set; a source without `stale_after_ms` cannot be displayed unless its transport is `manual`; **a source outage does not refresh or reset age**; the server evaluates with its own clock and sends the evaluation time, and the browser advances age by **elapsed monotonic time, not by its wall clock**.

AD-8 supplies the values. It changes none of the rules above.

**Sources with no source timestamp** take their age from `retrieved_at`, which is our fetch time and therefore a **lower bound** on the true age. AD-5 §8.4 gathers the four consequences — run-local keys, no restart-safe deduplication, arrival-order ordering, and never the label **Live** — and **AD5-Q4** puts the display question to the owner. The D-24 slice **rejects** a null `source_timestamp` outright (AD-1 §3.4), and that approved rule is unchanged.

### 4.2 Profile values per source category

**[PROPOSED]** `expected_interval_ms` is the cadence actually documented or configured for the source; the three thresholds are multiples of it, so one rule explains every row.

| Category | `expected_interval_ms` | `live_max_age_ms` | `stale_after_ms` | `unavailable_after_ms` | `clock_tolerance_ms` |
|---|---|---|---|---|---|
| Synthetic FX (AD-12 generator) | As configured (2 000 in the slice) | **null** — never Live | **3 × interval** | 15 × interval | 1 000 |
| FX, genuine streaming | Provider's, typically 1 000 to 5 000 | 2 × interval | 3 × interval | 15 × interval | 2 000 |
| FX, polled | The poll interval | 2 × interval | 3 × interval | 15 × interval | 2 000 |
| FX, daily reference rate (`scheduled`) | 86 400 000 | **null** — never Live | 129 600 000 (1.5 days) | 604 800 000 (7 days) | 60 000 |
| Economic indicator | Release schedule, or null | **null** | **1.5 × the release period**, or 30 days if irregular | **max(3 × the release period, 90 days)**, or 90 days if irregular | 60 000 |
| Announcement | null (irregular) | **null** | **null** — an announcement does not go stale; it is dated | null | 60 000 |
| Bank holiday calendar | 86 400 000 | **null** | 7 days | 30 days | 60 000 |
| Manual entry | null | **null** | **null** — shows its age and no freshness state (AD-4 §7) | null | 0 |

**Why synthetic is never Live.** A synthetic value is labelled **Simulated** by AD-4 §8.1 rule 4, which precedes the Live rule, so a `live_max_age_ms` would have no effect. Setting it to null states that plainly instead of leaving a dead setting in the registry. AD-1 §3.2 fixes exactly this for the slice: `live_max_age_ms: null`.

**Why `3 × interval` for stale.** It is **F-5's rule** — "a synthetic source's value is stale after three expected update intervals" — generalized to every interval-driven source. Two intervals would make a single missed update stale, which is normal jitter; three means two consecutive misses, which is a real gap.

**The invariant binds, so a long release period lifts the withdrawal threshold too.** AD-4 §7 requires `live_max_age_ms` ≤ `stale_after_ms` ≤ `unavailable_after_ms` where set, and §4.2's earlier draft broke it for any indicator published less often than every 60 days: an annual series would have had `stale_after_ms` of 1.5 × 365 = **547 days** against an `unavailable_after_ms` of **90 days**, so it would have been withdrawn before it was ever stale. Both thresholds are therefore expressed as multiples of the **same** release period — 1.5× and 3× — with 90 days as a floor, which keeps the ordering true at every period:

| Release period | `stale_after` (1.5×) | `unavailable_after` (max(3×, 90 d)) | Ordering holds |
|---|---|---|---|
| Monthly (30 d) | 45 d | 90 d | Yes |
| Quarterly (90 d) | 135 d | 270 d | Yes |
| Annual (365 d) | 547 d | 1,095 d | Yes |
| Irregular (no period) | 30 d | 90 d | Yes |

**A registry record is validated against the invariant, not trusted to satisfy it.** AD-5 §13 obligation **A-2** already makes an out-of-order freshness profile a **startup failure**, so a per-source override that broke the ordering could not load. §4.2's formulas are defaults; the check is what guarantees the invariant.

**Why announcements and manual entries never go stale.** They are not samples of a continuing quantity, so there is no interval against which lateness means anything. An announcement from last month is not stale, it is dated, and AD-4 §8.1 already requires every value to show its timestamp. AD-4 §7 permits this for `manual`; for `announcement` it needs the **AD8-Q2** decision (§11), because AD-4 §7 says a source without `stale_after_ms` cannot be displayed unless its transport is `manual`.

### 4.3 The slice's profile is unchanged

The D-24 slice's profile — `expected_interval_ms` 2000, `live_max_age_ms` null, `stale_after_ms` 6000, `unavailable_after_ms` 30000, `clock_tolerance_ms` 1000 (AD-1 §3.2) — **satisfies §4.2's synthetic row exactly, at every setting**, at the 2 s interval:

| Setting | Slice value (approved) | §4.2 synthetic formula | At a 2 000 ms interval |
|---|---|---|---|
| `live_max_age_ms` | null | null — never Live | null |
| `stale_after_ms` | 6 000 | 3 × interval | 6 000 |
| `unavailable_after_ms` | 30 000 | 15 × interval | **30 000** |
| `clock_tolerance_ms` | 1 000 | 1 000 | 1 000 |

**Corrected in v0.6.** Earlier revisions said the slice satisfied the row "for the first three settings" and that its `unavailable_after_ms` of 30 000 was **tighter** than 15 × interval. Both were wrong: **15 × 2 000 ms = 30 000 ms exactly**, so the fourth setting agrees too and nothing is tighter than anything. The formula and the approved value coincide; neither was derived from the other, and §4.2 does not loosen the slice. The slice's value stays as approved — AD-1 v0.5 requires a mandatory positive `unavailable_after_ms` for the slice, a Dev C condition — and the coincidence is **not** evidence that §4.2's multiples are validated: 30 000 ms is the only one of these figures that has ever run.

### 4.4 Plausibility bounds (the numbers AD-5 §10 defers)

**[PROPOSED]** Wide by design: they exist to catch a decimal-point error or a test value in a production feed, not to smooth real volatility (AD-5 §10).

| Setting | FX | Economic indicator | Bank holiday |
|---|---|---|---|
| `value_min`, `value_max` | Per pair, from the registry: a factor of 10 either side of a documented reference level, recorded with its date and source | Per indicator, from the publisher's documented range | n/a (a date, validated as a real calendar date by AD-4 §6) |
| `max_relative_jump` | 20% from the subject's current value within one `expected_interval_ms` | 100% between consecutive releases | n/a |

For the synthetic source the bounds are the generator's declared range, so a generator defect is caught rather than displayed. The D-24 generator's rates are **deliberately unrealistic** (AD-1 §3), so its bounds are the generator's, never a market range.

---

## 5. Stale, unavailable and outage

### 5.1 The states, and who decides each

**[PROPOSED]** Four independent questions, each with one owner, so that no two components can disagree:

| Question | State | Decided by | From |
|---|---|---|---|
| Is the value old? | `fresh` / `stale` | **Express**, on the server clock, at evaluation | Age against `stale_after_ms` (AD-4 §7) |
| Is the value too old to show? | `unavailable` | **Express**, and the browser as age advances | Age against `unavailable_after_ms` |
| Is the source connected? | **Published:** `starting` / `ok` / `outage` — the approved closed enum (AD-1 §3.1, §3.2; `stream-message.v1.schema.json`). **Internally** ingestion also distinguishes `down`, a permanent fault, which would publish as `outage` (AD-5 §9.3) | **Published value: Express** (see below). **Internal adapter status: ingestion** (AD-5 §9) | Express: its poller's own result. Ingestion: §3.5's outage criteria |
| What does the user see? | The label | **AD-4 §8.1**, first match wins | The above, plus class, transport and Gate 3 status |

**Who owns the published `source.status`, clarified (v0.7): Express does.** v0.6's row said "Decided by **Ingestion**", which is right about the internal adapter status and wrong about the value on the wire. In the approved slice:

- **ingestion publishes no status at all.** `GET /v1/latest` conforms to `ingestion-latest.v1.schema.json` with `additionalProperties: false` and has **no status field**; the internal state is **never serialized** (AD-5 §9.3; `docs/PHASE3_33A_AUTHORIZATION.md` §9 criterion 6);
- **Express derives the published value** from the outcome of its **own poll** — `starting` / `ok` / `outage`, set in `services/backend/src/observations/poller.ts` from its consecutive-failure and silence criteria (AD-1 §3.1, §3.2), with the enum in `services/backend/src/observations/constants.ts`. It is a statement about **Express's view of the source**, which is why a `failed_permanent` adapter still leaves `/v1/latest` answering **200** with its last-held value;
- **ingestion owns the internal status**, which AD-5 §9 specifies and §7.1 labels metrics with. It reaches the browser through **no field today**.

**So §3.5's adapter-side outage criteria govern ingestion's internal status, and Express's own criteria govern what the browser is told.** Carrying the internal state onto the wire would need an **AD-7** protocol change and an **AD-9** display decision, and **none is proposed**: the enum, the schemas, the poller's thresholds and ownership are **unchanged by this clarification**.

**Freshness and source status are separate** (AD-5 §9.1), and the display shows both: AD-1 §3.3 requires source `outage` to be shown separately from a disconnected stream.

**The published status set is not extended by this document.** `down` is an internal ingestion state and is **never a fourth wire value**: the deployed client validates `source` strictly, so adding to the enum would fault every open stream (AD-5 §9.3; AD-4 Part 2 §6.2.1). The distinction is carried in operations instead, which is why §7.1 labels `observation_source_status` with the **internal** state and §7.3 pages **S-2** for a permanent fault while leaving **S-1** unpaged for a recoverable outage. Publishing a distinct `down` would be an **AD-7** protocol change and an **AD-9** display decision, neither of which is proposed.

### 5.2 Boundary semantics

**[PROPOSED]** Exact-threshold behaviour is specified, because an unspecified boundary is a defect each implementation resolves differently. Following AD-1 §3.3's rule for the slice — "exactly 6.000 s is fresh; exactly 30.000 s is stale":

- `stale` when **age > `stale_after_ms`**; exactly at the threshold is `fresh`.
- `unavailable` when **age > `unavailable_after_ms`**; exactly at the threshold is `stale`.
- `Live` requires **age ≤ `live_max_age_ms`** (AD-4 §8.1 rule 6); exactly at the threshold is Live.

Monotonicity holds: age only increases between events, so a value never returns from `unavailable` to `stale` without a new event.

### 5.3 What happens at each state

**[PROPOSED]** Display is **AD-9's** to specify; these are the invariants AD-8 places on it, all from approved text:

| State | Invariant |
|---|---|
| `stale` | The number is still shown, with "stale" as a **qualifier beside the label, not a sixth label** (**AD4-Q3**, owner-decided), and the age is shown. A stale value is never Live (AD-4 §8.1) |
| `unavailable` | **No number is shown.** The last value may appear only as history, with its timestamp (AD-4 §8.1). The current event stays as the ordering watermark, but its number is not sent (AD-1 §3.4) |
| Source `outage` | Values keep their own ages and states; the outage is shown separately. **No value is refreshed by a reconnection** (AD-4 §7) |
| Stream disconnected | Values stay and their ages keep advancing through the same states; a new snapshot replaces all state (AD-1 §3.3) |
| Any of the above | **Routing continues unchanged** (**AD6-Q2**). An observation outage cannot cause a routing refusal; AD-6 §6 records this against scope §3.D's fallback proposal |

---

## 6. Availability, capacity and the event-rate envelope

### 6.0 Two different delivery guarantees

**[PROPOSED]** The observation path has **two segments with deliberately different guarantees**, and stating one target for both is a contradiction: the pipeline must not lose an event, while the browser channel is designed to discard superseded ones.

| | **G-1 — event delivery** | **G-2 — browser update coalescing** |
|---|---|---|
| Segment | Adapter to the sink, distribution, Express acceptance, and the observation store (**T1 to T4**) | Express to the rendered panel (**T4 to T6**) |
| Unit | An **event** | The **current value** of a subject |
| Guarantee | **No event is lost or unaccounted for.** Every emitted event ends in exactly one recorded outcome | **Convergence:** once the client is caught up, every subject shows the latest accepted value |
| Loss | **A defect.** §3.1 delivers late rather than dropping | **Expected and correct**, for a value a newer one has already superseded |
| Mechanism | Validation, deduplication, ordering, the store | Newest-wins coalescing, one pending `update` per subject (§6.3) |
| Measured by | §6.1's **accounting identity** | §6.1's **convergence** indicator |
| Accepted by | §9 **N-13** | §9 **N-14** |

**Why coalescing loses nothing that matters.** The panel displays only the **current** value of each subject (AD-1 §3.3), and coalescing discards only a value that a newer accepted event for the same subject has already replaced. It therefore drops **history the panel never shows**, and never the newest value. Two invariants make that precise, and both are tested:

1. **Never the newest.** A coalesced drop is only ever of a value that is superseded for that subject at the moment of the drop. The newest pending `update` per subject is always the one written (AD-1 §3.5).
2. **Convergence after quiescence.** When updates stop and the socket drains, every subject's displayed value equals the latest value Express accepted. A `snapshot` restores all state unconditionally, so a reconnection is also a convergence point (AD-1 §3.3).

**Where the history is, if it is wanted.** Not in the channel. **G-1's** path carries every event to the observation store (AD-11), so a dropped *update* is never a dropped *event*. Until AD-11 and AD-3 exist, there is no store and no durability, which §12 item 2 records as a gap — so today a coalesced update is genuinely gone, and the slice's panel is correct about the present and holds no past.

**Routing is outside both guarantees.** G-1 and G-2 govern the observation path only; neither applies to a routing request, whose behaviour is Phase 2's (A-8), and a failure of either never affects routing (**AD6-Q2**).

### 6.1 Availability targets for the single-host pilot

**[PROPOSED]** Targets for a **controlled, single-host, containerized pilot** (F-6), measured inside the private development environment. They are objectives for a research pilot with named users (D-1), not a service-level agreement, and nothing here authorizes exposure (D-6, D-16).

| Service level indicator | Target | Window | Notes |
|---|---|---|---|
| Observation channel availability | 99.0% | Calendar month | A single host with no redundancy; planned restarts are excluded and announced |
| Routing path availability | **Unchanged from Phase 2** | — | Not set here; A-8's limits stand |
| **G-1** event accounting: within one ingestion process lifetime, every emitted event is in **exactly one** recorded outcome | **The identity balances exactly** (§6.1a). There is **no percentage target**: an unaccounted event is a **defect**, not a budgeted loss | Per process lifetime, reported rolling 24 h | §3.1 delivers late rather than dropping. Coalesced updates are **not** counted here: they are G-2 (§6.0). **Loss across a crash or restart is a separate, unquantifiable case** and is reported as a gap, never as a number (§6.1a) |
| **G-2** convergence (share of quiescent evaluations where a subject's displayed value equals the latest value Express accepted) | **100%** | Rolling 24 h | A **coalesced** superseded update is not a loss (§6.0). Dropping the **newest** value, or failing to converge, is a defect |
| Freshness attainment (share of evaluations where a displayed value is `fresh`) | ≥ 95% per source | Rolling 24 h | Depends on the provider, so it is reported per source and is a Gate 3 data-quality input, not only an engineering one |
| Planned maintenance | ≤ 1 window per week | — | Announced to the named pilot users |

##### 6.1a G-1 accounting: an identity, a bounded measured loss, and an unquantifiable gap

**[PROPOSED]** The earlier draft stated G-1 as "**100%**, with unexplained loss ≥ 99.9% accounted", which is **two incompatible targets in one cell** — a 100% guarantee and a 0.1% allowance — and it had no account of what a crash loses. It is replaced by three separate statements, aligned with **AD-2 R-6** and AD-2 §7's fault model.

**1. The accounting identity (the real G-1 target).** Within one ingestion process lifetime, per source:

```text
emitted = accepted + rejected + quarantined + duplicates
        + buffer_exhausted + buffer_expired + still_buffered
```

It **balances exactly or the test fails**. This is a conservation property, not a percentage: there is no acceptable residue, because an event that is in no outcome is one nobody can account for. **AD-2's R-6 invariant is the same identity**, and §9's **N-13** asserts it.

**2. Measured loss is bounded and counted, not budgeted.** Some outcomes in that identity *are* losses, and they are legitimate because they are **counted**:

| Loss | AD-2 | Accounted as |
|---|---|---|
| Producer buffer exhaustion | **L-1** | `buffer_exhausted` per source; source status degraded; the discard rule is AD-3's |
| Buffer entry expiry | **L-2** | `buffer_expired` per source |

They are **not** a reliability allowance to be spent: each occurrence is a capacity or outage signal, alertable under §7.3, and the identity still balances.

**3. Crash and restart loss is unquantifiable and is reported as a gap.** This is the case the earlier wording omitted:

- **An ingestion crash or restart with an in-memory buffer loses every unacknowledged entry** (AD-2 **L-3**). The count dies with the process, so the number lost is **not knowable**.
- It is therefore recorded as a **gap indication** — a restart marker with the last acknowledged position — and **never as a number of lost events**.
- **The identity is reset at the boundary**, and **no claim of zero loss is made across it**. A G-1 figure is always "within one process lifetime".
- Making it quantifiable would need a **durable** producer buffer, which would need an approved change to ingestion's no-volume isolation (AD-1 §3.6) — so it is **not** proposed here.
- **Provider-side loss before ingestion received anything** (AD-2 **L-4**) is likewise only *indicated*, by timestamp-gap counters, and is unrecoverable without a Gate 3-permitted backfill.

**What this does not weaken.** G-1 still forbids silent loss: every loss is in a counter, a gap marker, or both, and §7.3's **G-1** alert fires on `observation_unaccounted_total` above zero. What it stops claiming is a *guarantee across a crash*, which a single host with an in-memory buffer cannot give.

**Explicitly not targeted:** redundancy, failover, multi-host operation and a recovery-point objective for observations. A single host cannot provide them, and claiming otherwise would breach exit criterion 8.

### 6.2 Event-rate envelope

**[PROPOSED]** The envelope the budgets hold under. AD-2 owns the throughput **requirements**; this is the capacity AD-8 commits to and tests against.

| Measure | Value |
|---|---|
| Sustained, all sources | **20 events/s** |
| Burst, for up to 10 s | **100 events/s** |
| Distinct subjects in current state | ≤ 500 |
| Largest single event payload | **65,536 UTF-8 bytes** of one event's `data` JSON, **excluding SSE framing**; exactly 65,536 is accepted. The client's unterminated parser buffer is a **separate** limit of **131,072 bytes** (AD-1 §3.3.5, clarification **C-2**). Neither is a limit on an envelope's size in the store |
| Sustained, per source | 10 events/s |

The D-24 slice runs at **2 events/s** across four pairs (AD-1 §3), so the envelope is an order of magnitude above the only measured workload. It is a **design envelope**, not a measurement, until §9's load test runs.

#### 6.2.1 Provisional capacity and recovery: where AD-2 and AD-8 differ, and how they reconcile

**[PROPOSED]** Three different kinds of number are in play, and they are **not** three estimates of one quantity. Conflating them would let a slice measurement be read as a requirement, or a design envelope as evidence.

| Figure | Value | Kind | Owner | Status |
|---|---|---|---|---|
| **Slice throughput** | **2 events/s**, 4 pairs every 2 s staggered 500 ms; Express polls every 500 ms | **Measured**, on the only workload that exists | AD-1 §3, approved for the slice | **Approved**, and explicitly "for the slice, not final budgets" |
| **AD-8 design envelope** | §6.2 and §6.3 | **A commitment to test against.** It is what §3's latency budgets are claimed under | AD-8 | **Provisional**, until the owner approves this document and §9's load tests run |
| **AD-2 requirements** | R-1 to R-17 | **Requirements**, derived from estimated rates per source category | AD-2, lead Dev B | **Drafted, not approved** |

**The order of derivation is backwards today, and that is deliberate.** Scope §7.3 has AD-2 state throughput, ordering, replay, durability and operational burden **with estimated event rates per source category**, and AD-3 then choose the mechanism **from** AD-2 — because the roadmap forbids choosing a mechanism before its requirements exist (§4.B). AD-8 cannot wait for AD-2, because AD-9 and milestone 3.5 need the budgets, and a latency budget is meaningless without a stated load. So AD-8 **asserts an envelope** and AD-2 states requirements against it.

##### The open differences, by dimension

**Every row is unresolved and every number on both sides is provisional.** Reconciliation is **AD-2's and the owner's**, not this document's; AD-8 records the difference rather than picking a winner.

| Dimension | AD-8 (this document) | AD-2 draft | Difference |
|---|---|---|---|
| **Sustained rate** | 20 events/s (§6.2) | **R-1** 20 events/s | **Agree** |
| **Burst rate and duration** | **100 events/s for 10 s** (= 1,000 events) | **R-3** **200 events/s for 60 s** (= 12,000 events) | **Differs on both axes**, 2× the rate and 6× the duration, so 12× the events. AD-2 records it as its conflict **X-1** |
| **Browser stream concurrency** | **20 in total**, 3 per user (§6.3) | **R-11** **60 browser streams** (20 users × 3), plus ≤ 3 server-side consumers | **Differs 3×.** AD-2 records it as **X-1**. §6.3's per-user cap of 3 agrees |
| **Server-side consumers** | Not bounded here | **R-11** ≤ 3 | **AD-8 is silent**; AD-2's bound stands unless it is contradicted |
| **Distinct subjects** | ≤ 500 (§6.2) | R-1 assumes ≤ 20 FX subjects at 1/s | **AD-8's is far wider**, and it is a **store and memory** bound, not a browser one (§6.2.1a) |
| **Producer retention before acceptance** | **Not specified here.** §8.1 states only that observations have no recovery-point objective in v1 | **R-7** a bounded ordered buffer: **12,000 events**, **32 MiB**, **10 min** entry age, first limit reached applies | **AD-8 is silent.** AD-2's buffer is the mechanism that would give §8.1 an objective at all |
| **Consumer replay window** | Not specified here | **R-9** **24 h**, positions stored durably | **AD-8 is silent.** It bears directly on §8.1's recovery objectives |
| **Browser replay** | Implicit in §3.4: a snapshot replaces all state | **R-10** browsers **never** replay; one snapshot per (re)connection | **Agree**, and AD-2 states it explicitly |
| **Durability after acceptance** | **G-1** (§6.0): no accepted event lost or unaccounted | **R-6** under AD-2 §7's fault model, with **L-1 to L-6** naming what is **not** covered | **Compatible, and AD-2 is more precise.** §6.1 is corrected to match (§6.1a) |
| **Overload behaviour** | **G-2** coalescing, newest wins per subject (§6.0, §6.3) | **R-12** accepted events are never dropped by overload; coalescing is **not** loss and is counted separately; an undrainable stream is **closed and resyncs by snapshot** | **Agree in substance.** AD-2 adds the stream-close rule, which §6.3's "no drain within 10 s destroys the stream" already implies |
| **Latency** | §3.1, §3.4, with §2.3.1's and §3.4.1's unmeasured status | **R-13** defers measurement points to AD-8 and withdraws its own segment number | **Agree:** AD-2 defers to AD-8 here, and AD-8 defers capacity to AD-2 |

##### Reconciliation rule

**[PROPOSED]** When AD-2 is approved, for **each dimension independently** — the rows above are separate constraints, so one may move without the others:

| If AD-2's approved requirement is | Then |
|---|---|
| **At or below** AD-8's figure | Nothing changes. AD-8's budgets already hold at or above what is required, and AD-2 cites the envelope as headroom |
| **Above** AD-8's figure | **AD-8 is revised and re-approved, and its affected budgets re-measured, before milestone 3.4 begins.** A latency budget measured under one envelope is not evidence under a larger one. This applies to **burst rate and duration** and to **stream concurrency**, where AD-2's draft is already higher |
| **A dimension AD-8 leaves silent** — producer retention, consumer replay, server-side consumers | AD-8 **adopts** AD-2's figure and states the recovery objective it implies in §8.1. No AD-8 re-measurement is needed for a bound it never claimed |
| **Lower but differently shaped** | The envelope is amended on the dimension that changed only |

**What may not happen:** AD-2 must **not** cite the slice's 2 events/s as a capacity finding — it is the generator's configured rate, not a measured ceiling — and must **not** derive rates from recorded provider samples, which are ingestion and need Gate 3 (D-17; 3.1 plan §5). Published provider documentation or synthetic load only.

**Until both are approved,** §6.2, §6.3 and this section are a design envelope and nothing more: **no capacity claim is evidence**, and exit criterion 9 needs the recorded number **and** the load tests (§12 item 8).

##### 6.2.1a The 500-subject bound is a store bound, not a browser contract

**[PROPOSED]** §6.2's "≤ 500 distinct subjects in current state" is a **capacity** figure for ingestion, distribution, Express's in-memory state and the observation store. It is **not** a statement about what the browser displays, and it must not be read as relaxing an approved contract.

| | Approved today | §6.2's proposal |
|---|---|---|
| What it governs | What the **channel** carries and the **client** accepts | How many subjects the **pipeline and store** hold |
| Value | **Exactly 4 FX pairs**, in a fixed order | ≤ 500 subjects |
| Where | `stream-message.v1.schema.json`; AD-1 §3.2, §3.4; enforced in the schema, in Express and in the browser | AD-8 §6.2 only |
| Enforcement | A `snapshot` whose `values` is not exactly the four pairs in order, or an `update` outside the allowlist, is a **protocol fault** (AD-1 §3.3.3) | A capacity target, tested by load |

**So growing the subject set is a protocol change, not a capacity decision.** AD-4 Part 2 §6.2.1 and **AD4P2-Q7** record that adding a fifth FX pair faults the deployed client; §6.2's 500 would be reached by **server-side consumers and the store**, or by a later channel version that AD-7 defines, long before the browser contract changes. The two numbers are not in conflict because they are not about the same thing — and nothing in AD-8 authorizes a fifth pair.

### 6.3 Concurrency limits

**[PROPOSED]** Generalizing AD-1 §3.5, whose numbers are approved for the slice:

| Limit | Value | Reason |
|---|---|---|
| Streams per user | **3** | AD-1 §3.5. Browsers allow about 6 HTTP/1.1 connections per origin, so several tabs would otherwise starve ordinary requests (AD-1 §5 item 4) |
| Streams in total | **20** | AD-1 §3.5. Sized for the named-user pilot |
| Behaviour at the limit | `429` with `Retry-After: 5`; **a new stream never evicts an old one** | AD-1 §3.2, §3.5 |
| Backpressure | At most one pending `update` per subject and one pending heartbeat, newest wins; no drain within 10 s destroys the stream | AD-1 §3.5 |
| Heartbeat interval | 15 s, and at once on a source-status change | AD-1 §3.2 |

**Backpressure is a latency decision, not only a memory one.** Keeping the newest update per subject means a slow client receives current values late rather than a correct history very late — the right trade for a panel that displays only the current value, and the reason ages and `stream_seq` are computed **at write**, not at enqueue (AD-1 §3.5).

**This is G-2, not G-1** (§6.0). Coalescing operates **after** Express has accepted, counted and (once AD-11 exists) stored the event, so a coalesced update is a discarded *transmission* of a superseded value, never a discarded event. Each coalesced drop increments `stream_coalesced_updates_total` (§7.1), so the behaviour is measured rather than assumed, and §9 **N-14** tests both §6.0 invariants.

---

## 7. Monitoring

### 7.1 Metric catalogue

**[PROPOSED]** Names are stable; labels are bounded, because an unbounded label is an outage of its own. Every latency metric is a histogram, so percentiles are computed rather than averaged.

| Metric | Type | Labels | Budget it serves |
|---|---|---|---|
| `observation_delivery_latency_ms` | Histogram | `source_id`, `event_type` | §3.1 |
| `observation_segment_latency_ms` | Histogram | `segment` (T1-T2 … T5-T6), `source_id` | §3.2 |
| `observation_source_delay_ms` | Histogram | `source_id` | §3.3 |
| `observation_events_total` | Counter | `source_id`, `outcome` (`validated`, `quarantined`, `rejected`, `duplicate`, `late`, `conflict`) | §6.1 |
| `observation_quarantine_total` | Counter | `source_id`, `reason` (the AD-4 §6 codes) | §4.4 |
| `observation_source_status` | Gauge | `source_id`, `status` (the **internal** set of AD-5 §9.2, including `down`, which is not a wire value) | §5.1; AD-5 §9.3 |
| `observation_adapter_faults_total` | Counter | `source_id`, `class` (the AD-5 §7.1 classes) | §7.3 |
| `observation_breaker_state` | Gauge | `source_id` | AD-5 §7.4 |
| `observation_value_age_ms` | Gauge | `source_id`, `subject` | §4 |
| `observation_freshness_state` | Gauge | `source_id`, `freshness` | §5 |
| `stream_connections` | Gauge | — | §6.3 |
| `stream_connect_duration_ms` | Histogram | `outcome` | §3.4 |
| `stream_reconnects_total` | Counter | `reason` | §3.4 |
| `stream_rejections_total` | Counter | `code` (`STREAM_LIMIT`, `UNAUTHENTICATED`, …) | §6.3 |
| `stream_backpressure_events_total` | Counter | — | §6.3 |
| `stream_coalesced_updates_total` | Counter | `source_id` | **G-2** (§6.0). A superseded update not transmitted. **Expected, not a defect** |
| `stream_newest_dropped_total` | Counter | `source_id` | **G-2 defect counter.** Must stay **zero**: it counts a drop of a value that was *not* superseded |
| `observation_unaccounted_total` | Counter | `source_id` | **G-1 defect counter.** Must stay **zero**: an emitted event that reached no recorded outcome |
| `observation_buffer_exhausted_total`, `observation_buffer_expired_total` | Counter | `source_id` | §6.1a's **measured** loss terms (AD-2 L-1, L-2). Non-zero is a capacity or outage signal, not a defect, and the identity still balances |
| `observation_buffer_entries`, `observation_buffer_bytes`, `observation_buffer_oldest_age_ms` | Gauge | `source_id` | Occupancy against AD-2 **R-7**'s three limits, whichever binds first |
| `observation_restart_gap_marker` | Counter | `source_id` | A process-lifetime boundary (AD-2 **L-3**). It records **that** a gap exists with the last acknowledged position, **never a number of lost events** (§6.1a) |
| `stream_destroyed_no_drain_total` | Counter | — | §6.3 |

**Cardinality:** `subject` is labelled only where the subject allowlist is bounded (AD-5 §6.3) and at most 500 subjects exist (§6.2). `reason` and `class` are closed enumerations. **No label ever carries a payload value, a user identity, a token or a URL.**

### 7.2 What is never recorded

**[PROPOSED]** A metric or a log line never carries: a payload value; a credential or token; a user's identifier beyond the opaque internal reference AD-4 §2 already requires for `review`; a provider URL with a query; or the text of an `announcement`. AD-1 §3.4's rule stands: counters by reason, and rate-limited logs with the reason and, where well formed, the `event_id`.

### 7.3 Alerts

**[PROPOSED]** Each alert names its condition, its window and what the responder does. Debounced, because a flapping source must not drown the signal (AD-5 §9.2).

| # | Alert | Condition | Severity |
|---|---|---|---|
| L-1 | Delivery latency breach | p95 of `observation_delivery_latency_ms` > 1000 ms for 5 min | Warning |
| L-2 | Severe latency breach | p99 > 5000 ms for 5 min, or any event past the hard ceiling | Error |
| S-1 | Source outage | `observation_source_status` = `outage` for > 3 × `expected_interval_ms`, and at least 60 s | Warning |
| S-2 | Source down | **internal** status = `down`, that is a permanent fault: authentication, authorization or contract violation | **Error, paged.** It never self-heals (AD-5 §3.3), and it is indistinguishable from `outage` on the wire (AD-5 §9.3), so the alert is the only place the difference is actionable |
| S-3 | Retry storm | `observation_adapter_faults_total` with class `rate_limited` rising for 10 min | Error |
| Q-1 | Quarantine rate | > 5% of a source's events quarantined over 15 min | Warning |
| Q-2 | Conflict loop | any `conflict` outcome for the same subject twice in 5 min | **Error.** The C-1 defect presented exactly this way, and it failed silently in a counter (AD-1 §3.4.1) |
| F-1 | Freshness attainment | a source below 95% fresh over 24 h | Warning |
| C-1 | Stream capacity | `stream_connections` ≥ 90% of 20, or `stream_rejections_total{code="STREAM_LIMIT"}` rising | Warning |
| C-2 | Backpressure | `stream_destroyed_no_drain_total` rising | Warning |
| G-1 | **Unaccounted event** | `observation_unaccounted_total` > 0 | **Error.** G-1 is a no-loss guarantee (§6.0); a single unaccounted event is a defect |
| G-2 | **Newest value dropped** | `stream_newest_dropped_total` > 0, or a subject failing to converge within the §9 N-14 quiescence window | **Error.** Coalescing may only ever drop a superseded value |
| B-1 | **Boundary violation** | any AD-6 control failing at runtime: an unexpected egress attempt, an import-boundary failure, or a credential present where §12 of AD-5 forbids it | **Error, paged.** It is a safety property, not a performance one |

**No alert is wired to a routing action.** An alert changes operator attention and the observation panel, never an engine request, a policy, a scenario or a result (AD-6 §1, §4).

### 7.4 Logs and traces

**[PROPOSED]** Structured JSON lines, with the `event_id` as the correlation key through ingestion, distribution and Express, and the request id for the routing path, which stays separate. One trace per observation across T1 to T5 where the mechanism supports propagation (AD-3). **Observation traces and routing traces are never joined**, because a joined trace would record an observation as context for a decision, which AD-6 §6.1 confines to a separate record described as "displayed context", never as an input.

---

## 8. Recovery

### 8.1 Objectives

**[PROPOSED]** Per component, in a single-host pilot with no redundancy. "Recovery" means a correctly labelled display again, not necessarily a complete history.

| Component restarts | Objective | What is lost |
|---|---|---|
| **Ingestion** | Serving again within 10 s; the first event within one `expected_interval_ms` | In-memory current state. For the D-24 slice a restart may lose state and needs no reset: a clock moved backwards yields late events, and values age out safely (AD-1 §3, §3.4) |
| **Distribution** | Accepting again within 30 s | Durability and replay are **AD-3's** to decide; until then, events in flight |
| **Express** | Listening within 15 s; clients reconnected and resynced within the §3.4 p95 | Current state, rebuilt from the next events. Polling starts after the server listens, and **readiness and routing never depend on it** (AD-1 §3.5) |
| **Browser** | One fresh `snapshot`, exactly one per resumption (AD-1 §3.3.1) | Nothing beyond the gap; a snapshot replaces all state |
| **Provider outage ends** | `ok` within one successful item; the breaker admits a probe after its cooldown | The events of the outage, unless the provider offers a backfill, which is a Gate 3 question |

**Observations have no recovery-point objective in v1**, because no durability is decided (AD-3) and the slice stores nothing. That is stated as a limitation rather than left to be inferred.

**Where a recovery objective would come from.** §6.2.1 records that AD-8 is **silent** on producer retention and the consumer replay window, and that AD-2's draft proposes both — **R-7**'s bounded buffer (12,000 events, 32 MiB, 10 min, first limit reached) and **R-9**'s 24-hour consumer replay. Those are the mechanisms that would give this section an objective at all. Under §6.2.1's reconciliation rule, **AD-8 adopts AD-2's approved figures for a dimension it never claimed**, and states the resulting objective here, with no AD-8 re-measurement needed. Until AD-2 and AD-3 are approved there is **no retention, no replay and no recovery-point objective**, and a crash loses an unquantifiable amount (§6.1a).

**Two things a restart depends on, both open.** Recovery correctness rests on **restart-safe deduplication** (AD-5 §8.5), which holds for every transport whose keys derive from observation properties and **fails** for a source with no source timestamp (`dedup: within_run`, AD-5 §8.4); and on the **delivery semantics** of AD-5 §3.7 **H-1 to H-6**, which are pending. At-least-once delivery makes restart-safe deduplication load-bearing; at-most-once makes §8.1's "what is lost" column real rather than theoretical. **§6.2.1's reconciliation rule applies to AD-2 here too:** if AD-2 requires durability or replay, this section is revised and re-approved before milestone 3.4. Acceptance is **N-15**.

### 8.2 Graceful shutdown

**[PROPOSED]** Generalizing AD-1 §3.5, which is approved for the slice: refuse new streams with `503` and `Retry-After: 1`; stop polling and abort the request in flight; end all streams, destroying any left after 1 s; then close the server and disconnect the database. **The process exits 0** — AD-1 §6 item 4 makes "a shutdown with open streams exits 0" an acceptance item, and the D-24 harness asserts `sigterm: the backend exits 0` (`docs/PHASE3_D24_ACCEPTANCE.md` §1). Total shutdown budget: **10 s**.

**The 10 s, clarified (v0.7): it is the whole grace period, not a figure below one.** v0.6 called 10 s "below the Compose and orchestrator default kill timeout". It is not below it — **Docker's default stop grace period *is* 10 s** (`docker stop` and Compose's default `stop_grace_period`), after which the container is **SIGKILLed**. So:

- the **budget and the deadline are the same number**, and the margin is **zero**. The whole sequence — refuse new streams, stop polling, abort the poll in flight, end streams and destroy any left after 1 s, close the server, disconnect the database — must complete **strictly inside** 10 s;
- **overrunning it is not a slow clean exit but a kill**: the process is terminated, the exit code is **not 0**, and the §9 **R-6** evidence and AD-1 §6 item 4 both fail. AD-1 §3.5 records the same cliff from the other side — without the additive pre-close hook, open streams hold `server.close` until "the 10 s forced exit with code 1";
- the shutdown work is therefore budgeted **well inside** the grace period, and **R-6 is measured under full load**, where it is tightest, rather than idle.

**No change to any Compose file, `stop_grace_period`, runtime or code is proposed or authorized here.** Raising the grace period explicitly would be a change to `infra/compose.yaml`, which **D-24 forbids for the slice** (AD-1 Part 2 §7.3.1); if measurement ever shows 10 s too tight, that is a separate, **approved** change, and this clarification neither requests nor pre-authorizes one. **This paragraph records what the existing deadline is; it moves no threshold.**

### 8.3 Drills

**[PROPOSED]** Inside the private development environment, which needs no gate (scope §5, Gate 4 row). Each is a milestone 3.7 deliverable and an exit-criterion-5 input.

| # | Drill | Passes when |
|---|---|---|
| R-1 | Kill and restart ingestion under load | §8.1's objective is met; no conflict, no duplicate storm, no stalled subject — the C-1 failure mode is specifically checked |
| R-2 | Kill and restart Express with open streams | Every client resyncs within the §3.4 p95; no slot, timer or listener leaks (AD-1 §6 item 4) |
| R-3 | Provider outage and recovery, by the fake provider | Values go stale, then Unavailable, at the §5.2 boundaries; recovery is one successful item; **no value is refreshed by the reconnection** |
| R-4 | Clock moved backwards on the ingestion host | Late events, values age out safely, no negative age shown (AD-1 §3.4) |
| R-5 | Disk or database loss, then restore from backup | Phase 2 records restore; observation loss is bounded as §8.1 states and is **reported, not hidden** |
| R-6 | Graceful shutdown under full load | §8.2 holds; exit code 0 |
| R-7 | **Routing non-interference during every drill above** | AD-6 T-1's `decision_id` and engine responses are identical throughout. This is the drill that matters most: it proves the observation path can fail in every way without touching routing |

#### 8.3.1 R-5 has a second step, and without it the restore is not a recovery

**[CORRECTION, narrowly authorized by the project owner on 6 December 2026, on the
evidence of `docs/PHASE3_37L_EXIT.md` §2.1.]** This subsection **adds a required step to
R-5 and nothing else**. It moves no threshold, budget, objective, metric, alert or
acceptance criterion, changes no other drill, and **authorizes no code, migration,
privilege change, role, schema, trigger, network change, deployment, PR or merge**. Every
gate stays as it was.

**`pg_restore` does not restore the privilege split.** `infra/scripts/db_backup.py` carries
**`--no-privileges` in both `DUMP_ARGS` and `RESTORE_ARGS`**, so the dump contains no access
control list and the restore recreates every table without one. **Measured** by
`infra/scripts/restore_privileges_check.py` (8/8, `RESULT: OK`) with R-5's own commands:
`cbdc_app` held **32** table-level grants and `verify-db-roles.mjs` reported `RESULT: OK`
before; after the dump, `drop schema public cascade` and the restore, the tables were back
but **0** grants remained and the verifier reported **`RESULT: FAIL (28 mismatched or not
run)`**, its first problem `FAIL SELECT User expected allowed got denied`.

So the tables come back and the application cannot read them. **An operator who followed
this section as it stood before this correction would have restored a database the
application could not use**, and would have discovered it only when the backend failed
after the restart.

**R-5 therefore has three steps, in this order:**

1. restore from the backup, as the row above describes;
2. **re-apply the existing `infra/scripts/db-roles.sql`**, through the shipped
   `services/backend/scripts/apply-db-roles.mjs`, as the schema **owner**. The file is
   **unchanged and idempotent**: re-applying it reproduced the baseline exactly — **32**
   grants, not merely a non-zero count — so this needs **no new grant, role, privilege or
   schema change**, and none is authorized here;
3. **verify before restarting the services**: `services/backend/scripts/verify-db-roles.mjs`
   must report `RESULT: OK`. Verification comes **before** the restart deliberately. A
   backend started against a database whose grants are missing fails with `permission denied`
   at the first query, which reads as an application fault rather than an incomplete recovery
   — the privilege gap 3.7-S disclosed and A-10 demonstrated, in exactly the place it is
   hardest to recognise.

**R-5 passes only when step 3 reports `RESULT: OK`**, in addition to the row above's own
condition. **§9's N-10 is unchanged**: R-5 is one of the drills it already requires, and this
subsection states what passing it means rather than adding a criterion.

**What this does not say.** It does not change `db_backup.py`'s arguments. Removing
`--no-privileges` would make the dump carry grants and the restore replay them, which is a
**code** change to the recovery path and a different decision from this one; it is neither
proposed nor authorized here. Re-applying the roles file is the step that is proven to work
with nothing new granted.

---

## 9. Acceptance criteria

**[PROPOSED]** Exit criterion 9 requires that "the latency budget is a recorded number, and load tests measure against it" (scope §8.2). AD-8 is where the numbers are recorded; these are the tests.

| # | Criterion | Method |
|---|---|---|
| N-1 | §3.1's p50, p95, p99 and the hard ceiling are met at the §6.2 sustained rate | A ≥ 300 s soak with ≥ 500 events, reporting the window and the sample size with every percentile (§2.4). **Blocked on T6 instrumentation** (§2.4, **AD8-Q9**): until it exists, only §2.3.1's arrival latency can be measured, and N-1 cannot be claimed |
| N-2 | §3.2's segment budgets are met, and a breach is attributed to a segment | Per-segment histograms from one host's clock |
| N-3 | §3.1 is met during a §6.2 burst, and recovers within 10 s of its end | Burst injection by the AD-12 harness |
| N-4 | §3.4's reconnect p95 is met from each recoverable cause, and the excluded states are **not** counted. **Two obligations, neither met** (§3.4.1): (a) measure the **real client**, not the probe — its backoff schedule, 2 s header timeout, 35 s no-bytes timeout, single-connection rule and permanent stopped states; and (b) measure to the **render** endpoint, which needs T6 instrumentation | The AD-1 §3.7 client fault catalogue, extended with a duration measurement. **Blocked on AD8-Q9** for (b); (a) additionally needs a browser-side timing harness, since the current spec counts streams started and measures no duration |
| N-5 | §4.2's thresholds behave exactly at their boundaries | Fake clocks, as AD-1 §3.7 requires for threshold tests |
| N-6 | §5.3's invariants hold in the browser at every state | The browser acceptance suite, as in the D-24 slice's own §6 item 8 |
| N-7 | §6.3's limits hold, with no eviction of an existing stream and no leak | Connection-storm and slow-client tests |
| N-8 | §7.1's metrics all exist, with bounded cardinality, and §7.2's prohibitions hold | A metrics-surface test, plus a scan for forbidden fields |
| N-9 | §7.3's alerts fire on their conditions and do **not** fire on the excluded states | Synthetic fault injection per alert |
| N-10 | §8.3's drills R-1 to R-7 pass | Recorded drill runs |
| **N-13** | **G-1, event accounting** (§6.0, §6.1a): over a soak with faults injected, §6.1a's identity — `emitted = accepted + rejected + quarantined + duplicates + buffer_exhausted + buffer_expired + still_buffered` — **balances exactly**, and `observation_unaccounted_total` is **zero**. Asserted as an identity on the counters, not as a percentage of a sample. **Scoped to one ingestion process lifetime**: a deliberate restart mid-soak must produce a **gap marker with the last acknowledged position**, reset the identity, and make **no** zero-loss claim across the boundary (AD-2 **L-3**) | A ≥ 300 s soak with the §13 fault set; the harness compares the generator's emitted count against the sum of outcomes, per process lifetime. Buffer exhaustion and expiry are exercised deliberately, so the loss terms are non-zero and still balance |
| **N-14** | **G-2, coalescing and convergence** (§6.0): under a slow client at burst rate, (a) `stream_newest_dropped_total` is **zero** — every coalesced drop was of a value already superseded for that subject; and (b) after updates stop and the socket drains, **every** subject's displayed value equals the latest value Express accepted, within one heartbeat interval of quiescence. A reconnection converges the same way, by `snapshot` | A slow-consumer harness with a throttled socket, plus a browser run; the per-subject accepted value is read from Express and compared with the rendered value |
| **N-15** | **Restart-safe deduplication** (AD-5 §8.5): across a restart under load, no already-published observation is republished as current, no genuinely newer observation is discarded, and no subject stalls. Dev B's C-1 restart measurement is the precedent | Drill **R-1**, with the counters asserted |
| **N-16** | **Null source timestamps** (AD-5 §8.4): a source with `timestamp_basis: none` is never labelled **Live**, its age is measured from `retrieved_at`, and it is marked `dedup: within_run`. The D-24 slice's own rejection of a null `source_timestamp` is unaffected | Fixture-driven, at Express and in the browser |
| N-11 | **Routing non-interference holds throughout every test above** | AD-6 T-1, T-2 and T-6, run before and after each (`docs/PHASE3_D24_ACCEPTANCE.md` §2 is the precedent) |
| N-12 | **No provider data is used in any of it** | Every load and fault fixture is synthetic or hand-written (D-17; AD-5 §13 obligation A-10) |

**Reporting rules.** Every figure is reported with its window, sample size, event rate, host and commit. A figure from the synthetic path is described as **"streaming pipeline exercised with synthetic events only; no live source integrated"** (scope §6), and no engineering figure is presented as evidence about routing quality (scope §4.2).

---

## 10. Clock discipline

**[PROPOSED]**

| Rule | Reason |
|---|---|
| Latency is measured only between points on **one** clock (§2.4) | A cross-machine subtraction measures skew, not latency |
| The ingestion host runs NTP; its offset is monitored and alertable | Every age and every `retrieved_at` depends on it |
| A provider's timestamp is **never** rewritten, even when it is implausible | It is quarantined as `FUTURE_SOURCE_TIMESTAMP` (AD-4 §6). Rewriting would destroy the evidence that the clocks disagree (AD-5 §3.5) |
| The browser advances age by **elapsed monotonic time**, never its wall clock, and applies the received `profile` | AD-4 §7, AD-1 §3.3. A user's clock may be wrong by hours |
| `clock_tolerance_ms` is per source (§4.2) | A streaming FX source and a daily calendar need different tolerances |
| A negative age within tolerance counts as 0 | AD-4 §7. Never a negative age on screen |

---

## 11. Questions for the project owner

| # | Question | Draft position | Decides |
|---|---|---|---|
| AD8-Q1 | Is **delivery latency T1 to T6** adopted as the meaning of F-5's "event-to-display", with source delay T0 to T1 reported separately? | Yes (§2.3). Starting at T0 would make a provider's publication delay a failure of our pipeline | Owner, on this document. It closes the 3.1 plan §6 risk and **P2** |
| AD8-Q2 | May an `announcement` source be displayed with **no** `stale_after_ms`? AD-4 §7 permits that only for `manual` | Yes: an announcement is dated, not stale (§4.2). It needs either this decision or an AD-4 revision | Owner; it touches AD-4 §7, approved text |
| AD8-Q3 | Are §6.1's availability targets accepted as **research-pilot objectives** for a single host, with no redundancy and no observation recovery-point objective? | Yes, stated as limitations rather than implied | Owner |
| AD8-Q4 | Is the §6.2 envelope (20 events/s sustained, 100 burst) accepted as the design envelope before **AD-2** states requirements? | Yes, as a ceiling AD-2 may lower or justify raising | Owner; revisited in AD-2 |
| AD8-Q5 | Is `3 × expected_interval_ms` adopted as the **general** stale rule, not only the synthetic one F-5 names? | Yes (§4.2). Two intervals would make normal jitter stale | Owner |
| AD8-Q6 | Does **AD4-Q1** stand as decided in §2.3 — age from `source_timestamp`, falling back to `retrieved_at`? | Yes, AD-4 §7's draft position unchanged | Owner. AD-4 §11.2 names AD-8 as the decider | **DECIDED YES, 26 Nov 2026**, by the synthetic-only partial approval: age from `source_timestamp`, falling back to `retrieved_at`. For the D-24 slice the fallback is unreachable (AD-1 §3.4 rejects a null `source_timestamp`).
| AD8-Q7 | Are the **two delivery guarantees** of §6.0 adopted — G-1 no event loss, G-2 convergence with superseded updates coalesced — with separate indicators and separate acceptance (**N-13**, **N-14**)? | Yes. One target for both is a contradiction: the pipeline must not lose an event while the channel is designed to discard superseded ones | Owner, with Dev B and Dev C |
| AD8-Q8 | Is **§6.2.1's reconciliation rule** adopted — if AD-2's requirement exceeds the §6.2 envelope, AD-8 is revised and re-approved, and its budgets re-measured, **before** milestone 3.4 begins? | Yes. A budget measured under one envelope is not evidence under a larger one | Owner, with Dev B (AD-2's lead) |
| AD8-Q9 | Is **T6 render instrumentation** wanted, and in which form — a harness-only hook in a test build, a Playwright-side paint measurement needing no client change, or neither (keeping §2.3.1's arrival latency as the only measured figure)? | A harness-only hook, because it measures state commit rather than paint. **No production browser telemetry**, which §2.4 and §7.2 both exclude | Owner, with **Dev C** who owns the client and **Dev D** who owns the harness |
| AD8-Q10 | Is **§2.3.1's distinction** accepted — that the slice's approved `emitted_at`-to-arrival figure is **not** evidence for the proposed T1-to-T6 budget, so §3.1 stays unmeasured until T6 exists? | Yes. The proposed interval is strictly wider at both ends; the shared 1000 ms figure is a coincidence of F-5's target, not a derivation | Owner |

---

## 12. Known gaps

| # | Gap | Closed by |
|---|---|---|
| 1 | **Every figure here is a design target, not a measurement**, except where it restates an approved slice figure or a measured D-24 runtime. Nothing in §3, §4 or §6 has been load-tested. **§6.2's envelope is provisional and AD-2's requirement is unwritten** (§6.2.1) | §9's tests, in milestones 3.5 and 3.7; **AD-2** for the requirement |
| 1a | **T6 is not instrumented** (§2.4), so **every target whose endpoint is render is unmeasured**: §3.1's end-to-end p95, §3.2's **T5-to-T6 segment**, and §3.4's **reconnect-to-render** p95 and first-snapshot figure (§3.4.1). What *is* measured is narrower at the end in each case — `emitted_at` to programmatic SSE frame arrival, and reachability to first snapshot **arrival** — against the slice's own approved targets, and it is **not** evidence for the proposed ones | **AD8-Q9**; Dev C in milestone 3.5; **AD-13** for the harness |
| 1b | **The real client's reconnect behaviour is unmeasured**, separately from T6. The probe is not the product client: it implements none of the client's backoff schedule, 2 s header timeout, 35 s no-bytes timeout, single-connection rule or permanent stopped states, and the browser spec counts streams started without measuring any duration (§3.4.1). The approved "backoff fits the target" reasoning is an argument from the schedule, not a measurement | **N-4**, both obligations; Dev C and Dev D in milestone 3.5 |
| 2 | **No durability or replay is decided**, so §8.1 has no recovery-point objective for observations, **G-1 has no store to deliver into** (§6.0), and the delivery semantics **H-1 to H-6** are pending (AD-5 §3.7). Today a coalesced update is genuinely gone, because there is no observation store. **Producer retention, the consumer replay window and the server-side consumer bound are dimensions AD-8 leaves silent** and AD-2 proposes (§6.2.1) | **AD-2**, **AD-3**; **AD-11** for the store |
| 3 | **Provider-specific freshness values cannot be finalized**, because no provider is approved and no documentation has been read for one. §4.2 gives category defaults only | **Gate 3**, per provider; then a registry record under AD-5 §2.2 |
| 4 | **The metric and alert mechanism is unchosen.** §7 specifies names, labels and conditions, not a stack | Milestone 3.7; AD-10 for anything exposed |
| 5 | **AD-6 B-4 is unresolved on the inference side.** D-25 waives it for the D-24 slice only; it is not Gate 4 evidence and no gate has passed | **AD-10** (scope §2.2.3, D-25) |
| 6 | **§3.4's reconnect figure assumes an edge proxy whose behaviour is reasoned, not tested.** AD-1 §3.6 states this for Nginx: "reasoned from the configuration, not tested" | AD-1 §3.6's verification list, through the published port |
| 7 | **AD-9 is not written**, so what is displayed at each §5 state is specified only as an invariant here | **AD-9** (lead Dev C), which needs AD-4, AD-6 and this document |
| 8 | **Load testing has not run**, so exit criterion 9 is unmet even after this document is approved: it requires a recorded number **and** load tests against it | §9 N-1 to N-3; milestone 3.7 |

---

## 13. Approval checklist

**Partially given.** Three technical sign-offs are in, **scoped to the areas each reviewer named**, and the **owner's approval is bounded to the synthetic rows** (status block). **The document as a whole is still a DRAFT and is NOT approved**, so **F-5 stays provisional and exit criterion 9 stays unmet**. Every review text is on PR #38, relayed and not quoted.

- [x] **Dev B — §8.2 GRANTED** as technically acceptable against `lifecycle.ts`, Compose's default grace period and the zero-margin limitation. **The rest of Dev B's remit below is not signed off.**
- [x] **Dev C — PASS** on the §4.2 synthetic row, §4.3, the 3× and 15× arithmetic, monotonic age, exact boundaries, null timestamps and the never-Live synthetic label, confirmed compatible with the D-24 frontend. **The rest of Dev C's remit below is not signed off.**
- [x] **Dev D — accepted** published-status ownership, synthetic timing, shutdown and harness requirements.
- [x] **Project owner — PARTIAL APPROVAL, synthetic rows only**, 26 November 2026: §3.5's `synthetic` column, §4.2's `synthetic` row with §4.3, and §4.4's synthetic plausibility bounds. **AD8-Q6 decided; Q1 to Q5 and Q7 to Q10 open. Q4 and Q8 must be settled before milestone 3.4.** No gate passes.
- [ ] **Second-reviewer rule (D-20)** — satisfied by any review above, since Dev A is both lead and approver
- [ ] **Project owner — full approval**, with **§11's remaining questions** decided. **Not given**

**Still required for the full approval, unchanged:**

- [ ] **Dev B** — review: §3.2's Express segments; **§6.0's G-1/G-2 split and §6.3's backpressure against AD-1 §3.5**; **§6.2.1's reconciliation rule, as AD-2's lead**; §7's metrics and labels on the Express side; §8.1's dependence on AD-5 §3.7 and §8.5; §8.2's shutdown budget against `lifecycle.ts`
- [ ] **Dev C** — review: §3.2's wire-to-render segment; §3.4's reconnect definition and exclusions; **§6.0's G-2 convergence invariants and N-14's test method**; §5.3's display invariants; §4's browser-side monotonic age rule and the null-timestamp label
- [ ] **Dev D** — review: §2.4's measurement method and harness implications; §9's acceptance tests against the existing CI; §7.4's logs and traces; §8.3's drills
- [ ] **Second-reviewer rule (D-20)** — satisfied by any review above, since Dev A is both lead and approver
- [ ] **Project owner** — approval, with §11's questions decided

On **full** approval, which has **not** been given: **F-5's targets become final** (D-12), the 3.1 plan §6 measurement-point risk closes, **P2** is answered, and **AD-9** and milestone 3.5 gain a required input. Exit criterion 9 still needs the load tests of §9. **No gate passes by this document.**
