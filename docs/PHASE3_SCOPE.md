# Major Phase 3 — Real-Time Streaming & Production: Scope

**Document type:** Phase 3 scope and decision record. Not an implementation specification.
**Status:** v1.8, 4 December 2026. **Accepted.** v1.8 records the **Phase 3.6-S synthetic exit as REACHED** (granted 4 December 2026 on `docs/PHASE3_36S_EXIT.md` and the CI at `77b65a8`), with migration `20261204200000` **explicitly ratified**: a **milestone exit, not a gate** — **all four capability gates remain CLOSED**, **official exit criterion 9 is still UNMET**, operation is **synthetic-only**, the D-24 defaults are unchanged, the record's §6 non-claims and §7 limitations **L-1 to L-8** stand, and **3.7 is not authorized**. v1.7 records the **Phase 3.5-S synthetic exit as REACHED** (granted 4 December 2026 on `docs/PHASE3_35S_EXIT.md` and the CI at `ae8dd95`): a **milestone exit, not a gate** — **all four capability gates remain CLOSED**, **official exit criterion 9 is still UNMET**, operation is **synthetic-only**, the D-24 defaults are unchanged, and **3.6 is not authorized**. v1.6 records **§2.2.7**, the consolidated milestone 3.1 architecture approval of 3 December 2026 — AD-2 to AD-13 and the policy decisions P-1 to P-11, under D-26 and subject to three conditions. **It approves architecture decision records only: no gate passes, all four capability gates remain CLOSED, no milestone is authorized to start, and no control is implemented.** The project owner accepted v0.3 as the milestone 3.0 decision record on 24 November 2026. v1.5 records **D-26** and **D-27** — which the earlier versions did not mention — and reviews milestone 3.2 against its approved content (§2.2.6). v1.4 records the D-24 implementation authorization: the owner's approval of the AD-1 component view v0.5, AD-4 v0.2 and AD-6 v0.2 for the D-24 slice, and D-25, the D-24-only inference-network isolation exception. v1.3 records D-24, the synthetic demo slice. v1.2 records that AD-4 and AD-6 are drafted, not approved. v1.1 adds D-22 (an approved AD-1 component view is required before any code milestone) and D-23 (the AD-2, AD-5 and AD-12 reviewers are confirmed). v1.0 added the decisions made with the acceptance: the first milestone 3.1 decisions F-1 to F-6 (§2.3), and the approved gate reviewers, second-reviewer rule and deliverable leads (D-19 to D-21).
**Milestone state:** 3.0 is **complete**. 3.1 (architecture documents) has **begun**: its first decisions are recorded. The **AD-1 component view v0.5, AD-4 v0.2 and AD-6 v0.2 are approved for the D-24 slice only** (25 November 2026, §2.2.3); the other deliverables are not written yet. **Milestone 3.2's security foundation is authorized (D-27, 2 December 2026) and implemented, but 3.2 is NOT complete**: its approved content includes "dev mode removed", and D-27 §3 deliberately preserved `AUTH_MODE=dev` (§2.2.6). **3.3-L, 3.4, 3.5, 3.6 and 3.7 are not started and not authorized**, as is the 3.3-S exit. *(Dated pointer, 3 December 2026: **the 3.3-S synthetic exit has since been REACHED** — A-4 is exercised, and the owner granted the exit on 3 December 2026 on the record in `docs/PHASE3_33S_EXIT.md`, subject to two conditions that were checked and hold. That is a **milestone exit, not a gate**: **all four gates stay CLOSED**, the faults are **in-process and simulated** with **no real network fault exercised**, and **3.3-L, 3.4, 3.5, 3.6 and 3.7 remain not started and not authorized** — 3.4's own prerequisites, including the gap-safe replay **mechanism** (AD2-D8 = AD11-D14, deferred under D-2) and an authorization of its own, are listed in that record §6.)* *(Second dated pointer, 3 December 2026: **the 3.4-S synthetic exit has since been REACHED** too. 3.4's prerequisites were met — AD2-D8 = AD11-D14 was decided as the XID-watermark mechanism and AD-3 **H-1** as the durable spool — the work was authorized slice by slice (`docs/PHASE3_34S_AUTHORIZATION.md`, `PHASE3_34S2_AUTHORIZATION.md`, `PHASE3_34S3_AUTHORIZATION.md`, `PHASE3_34S4_MIGRATION_PROPOSAL.md`), and the owner granted the exit on 3 December 2026 on the record in `docs/PHASE3_34S_EXIT.md` and the passing CI at `9eb5a57`. That is again a **milestone exit, not a gate**: **all four gates stay CLOSED**, operation is **synthetic-only**, the **D-24 defaults are unchanged**, and the record's limitations **L-1 to L-7** stand — including no privilege-level provenance isolation, no capacity or latency evidence (T6 uninstrumented, exit criterion 9 unmet) and **no full-Compose run**. **3.3-L, 3.4-L, 3.5, 3.6 and 3.7 remain not started and not authorized**; 3.5-S's minimum prerequisites are listed in that record §8.)* *(Third dated pointer, 4 December 2026: **the 3.5-S synthetic exit has since been REACHED** too. The work was authorized by `docs/PHASE3_35S_AUTHORIZATION.md` and `PHASE3_35S2_AUTHORIZATION.md` v1.1, and the owner granted the exit on 4 December 2026 on the record in `docs/PHASE3_35S_EXIT.md`, conditional on the CI at `ae8dd95` — checked and holding: all four workflows green, `phase3-observations` 12/12 on a **successful rerun**. A **milestone exit, not a gate**: **all four gates stay CLOSED**, operation is **synthetic-only**, the **D-24 defaults are unchanged**, and the record's **§6 non-claims** stand — including **official exit criterion 9 UNMET** (no load test exists, AD-8 §6.2's envelope never driven), **no capacity evidence**, **no real network fault**, and **no `main` merge, PR or deployment**. **3.6, 3.7, 3.5-L, 3.3-L and 3.4-L remain not started and not authorized**; 3.6-S's minimum prerequisites are listed in that record §9.)* *(Fourth dated pointer, 4 December 2026: **the Phase 3.6-S synthetic exit has since been REACHED** too. The work was authorized by `docs/PHASE3_36S_AUTHORIZATION.md` v1.1 (owner decisions **D-1 to D-7**) and verified in `docs/PHASE3_36S_VERIFICATION.md`, and the owner granted the exit on 4 December 2026 on the record in `docs/PHASE3_36S_EXIT.md`, on the passing CI at `77b65a8` — all four workflows green on **attempt 1**, `phase3-observations` 12/12 — and with migration `20261204200000` **explicitly ratified**. A **milestone exit, not a gate**: **all four gates stay CLOSED**, operation is **synthetic-only**, the **D-24 defaults are unchanged** (`REVIEW_QUEUE` is off by default), and the record's **§6 non-claims** and **§7 limitations L-1 to L-8** stand — including **official exit criterion 9 UNMET**, **no capacity or latency evidence**, **AD11-D5's privilege-level provenance separation unimplemented**, the **untested OIDC review-session path** (**L-4**, carried to 3.7), and **retention unenforced**. **3.7, 3.6-L, 3.5-L, 3.3-L and 3.4-L remain not started and not authorized**; 3.7's minimum prerequisites are listed in that record §11, where the only outstanding one is **an authorization of its own**.)* *(Fifth dated pointer, 5 December 2026: **the Phase 3.7-S synthetic exit has since been REACHED** too. 3.7 was authorized by `docs/PHASE3_37S_AUTHORIZATION.md` v1.1 (owner decisions **Q-1 to Q-9**) and the owner granted the exit on 5 December 2026 on the record in `docs/PHASE3_37S_EXIT.md` **v1.1**, under **D-26** and subject to **four conditions**, all discharged in that version: N-3's burst rate reconciled from the recorded timing evidence (§1.1.1), A-2's five unexercised alerts recorded as limitation **L-A2** rather than passes, **P-12** and **AD11-D5** preserved as unresolved, and the **Gate 4 scope corrected**. **Official exit criterion 9 is now MET**, on the **first ever dispatch** of `phase3-load.yml` (run 47485192798, commit `e6582bd`, all three jobs green): sustained **20.00 events/s over 300 s** with **T1 → T6 p95 217.4 ms over 2 416 samples**, segments T1-T2 4.8 ms and T3-T4 237.9 ms, and a **100 events/s, 10 s burst** that recovered in **1.77 s** with T1 → T6 p95 **48.0 ms** — the figure that **failed** before this milestone's spool fix, on the **same assertion**, with **no threshold relaxed**. The drills **R-1 to R-7** are recorded from the same run. The milestone also closed **3.4-S L-7** (every 3.4-S/3.5-S/3.6-S feature on at once, **70/0**, backend as **`cbdc_app`**) and **3.6-S L-4** was already closed; it needed the owner's **minimal handoff grants** of 5 December 2026 (`docs/PHASE3_37S_HANDOFF_GRANT.md`): SELECT and INSERT on three tables, one sequence USAGE, and a **column-scoped** UPDATE on the two cursors, with **no DELETE, no new role and no schema change**. A **milestone exit, not a gate**: **all four gates stay CLOSED**, operation is **synthetic-only**, the **D-24 defaults are unchanged**, and the record's **§5 non-claims** and **§4 limitations** stand — including **L-A2**, **P-12** (no drain headroom at the burst rate), **AD11-D5** (no privilege-level provenance isolation), **L-N3** (a labelling defect in the load driver), **no real network fault exercised** and **S6 TLS/HSTS not implemented**. **3.7-L, 3.3-L, 3.4-L, 3.5-L and 3.6-L remain not started and not authorized**, each needing **an authorization of its own**; **Gate 4 governs exposure beyond the private development environment (D-6, D-16), not every private live milestone**.)*
**Authorization:** **The D-24 slice is authorized for implementation** as of 25 November 2026: its three document preconditions are met (§2.2.2, §2.2.3). **Milestone 3.2's security foundation is additionally authorized by D-27** as of 2 December 2026 (§2.2.6), and the bounded 3.3-A and 3.3-S Target A work by §2.2.4 and §2.2.5. No other application code is authorized. Under F-1, as tightened by D-22, a code milestone (3.2–3.7) may begin once the **AD-1 component view** and its own required 3.1 deliverables are approved, subject to its dependencies, and each gated capability also needs its gate. **No gate has passed.**
**Derived from:** `docs/FUTURE_PHASES_ROADMAP.md` §4 (Phase 3), §5 (technology status), §6 "Architecture decisions that remain open" and §7 (principles); `docs/PHASE2_ARCHITECTURE.md`; `docs/PHASE2_API_CONTRACT.md` v0.4; `docs/PHASE2_STATUS.md`.
**Phase 3 implementation status:** **not started.** No live feeds, no streaming, no production inference.
**Phase 2 status:** **integration sign-off recorded** (D-14, §2.2). This is not a production-readiness statement and not formal OpenAPI approval.
**Milestone 3.1 work plan:** `docs/PHASE3_MILESTONE_3_1_PLAN.md` (leads and first decisions approved).

> **How to read this document.** Every statement is tagged.
>
> - **[ROADMAP]** — an official requirement, constraint or open decision in `docs/FUTURE_PHASES_ROADMAP.md`. Restated, **not changed**. The section is cited.
> - **[APPROVED]** — a decision approved either in another project document (cited) or by the project owner on 24 November 2026 (decision numbers D-1 to D-24 in §2.2, and F-1 to F-6 in §2.3).
> - **[PROPOSED]** — not yet approved: an implementation option, or a detail left to a milestone 3.1 deliverable. Each is to be accepted, amended or rejected by the project owner.
>
> Where they conflict, **[ROADMAP] and [APPROVED] win.** This document does not override the live repository, root `CLAUDE.md`, `docs/PROJECT_HANDOVER.md`, `docs/PHASE2_ARCHITECTURE.md` or `docs/PHASE2_API_CONTRACT.md`.

### Revision history

- **v1.9 (5 December 2026).** Records the **Phase 3.7-S synthetic exit as REACHED**: the owner granted it on 5 December 2026 on `docs/PHASE3_37S_EXIT.md` v1.1, under **D-26** and subject to four conditions, all discharged in that version. **Official exit criterion 9 is now MET**, on the first ever dispatch of `phase3-load.yml` (run 47485192798, commit `e6582bd`), and the **drills R-1 to R-7** are recorded with it. Also records the owner's **minimal `cbdc_app` handoff grants** (`docs/PHASE3_37S_HANDOFF_GRANT.md`) — no DELETE, no new role, no schema change — which closed **3.4-S L-7**. Updates the §7.1 **3.7** row and the milestone-state line, and **corrects the Gate 4 scope**: Gate 4 blocks **exposure beyond the private development environment** (**D-6**, **D-16**); it does not govern every private live milestone, which need **their own authorizations**. A **milestone exit, not a gate**: **all four capability gates remain CLOSED**, operation is **synthetic-only**, the **D-24 defaults are unchanged**, and the record's limitations stand — **L-A2** (five alerts never exercised), **P-12**, **AD11-D5**, **L-N3**, no real network fault, and **S6 TLS/HSTS not implemented**. No code, privilege, schema, network or deployment change is authorized by this revision.
- **v1.8 (4 December 2026).** Records the **Phase 3.6-S synthetic exit as REACHED**: the owner granted it on 4 December 2026 on `docs/PHASE3_36S_EXIT.md` and the passing CI at `77b65a8` (all four workflows green on **attempt 1**; `phase3-observations` 12/12), and **explicitly ratified migration `20261204200000`**, which widens the `SecurityEvent` action CHECK constraint — a **schema change, not a privilege change**, and a strict superset. Updates the §7.1 **3.6** row, the §7.1 **3.7** row (the carried **L-4** OIDC review-session limitation) and the milestone-state line. A **milestone exit, not a gate**: **all four capability gates remain CLOSED**, **official exit criterion 9 remains UNMET**, operation is **synthetic-only**, the **D-24 defaults are unchanged**, the record's §6 non-claims and §7 limitations **L-1 to L-8** stand, and **3.7 is NOT authorized** — its only outstanding prerequisite is an authorization of its own. No code, privilege, schema, network or deployment change is authorized by this revision.
- **v1.7 (4 December 2026).** Records the **Phase 3.5-S synthetic exit as REACHED**: the owner granted it on 4 December 2026 on `docs/PHASE3_35S_EXIT.md`, conditional on the CI at `ae8dd95`, which was checked and holds (all four workflows green; `phase3-observations` 12/12 on a successful rerun). Updates the §7.1 **3.5** row and the milestone-state line. A **milestone exit, not a gate**: **all four capability gates remain CLOSED**, **official exit criterion 9 remains UNMET**, operation is **synthetic-only**, the **D-24 defaults are unchanged**, the record's §6 non-claims stand, and **3.6, 3.7, 3.5-L, 3.3-L and 3.4-L are not started and not authorized**. No code, privilege, schema, network or deployment change is authorized by this revision.
- **v1.5 (3 December 2026).** Records **D-26** (solo development mode) and **D-27** (the narrow AD-10 authorization for the rest of milestone 3.2: authentication, sessions, secrets, request guards and CSP enforcement), neither of which appeared in v1.4, together with the two bounded exceptions E-1 and E-2 of 3 December 2026. Reviews milestone **3.2 against its approved §7.1 content** and records that it is **not complete**: "dev mode removed" is outstanding because D-27 §3 deliberately preserved `AUTH_MODE=dev`. Classifies the exit criteria 3.2 touches as satisfied, deferred or blocked, and names the next actionable Target B work (§2.2.6). **No gate passes, no exit criterion is lowered, and no milestone beyond 3.2's authorized security foundation is started or authorized.**
- **v1.4 (25 November 2026).** Records the **D-24 implementation authorization** (§2.2.3): the project owner's approval of the AD-1 component view **v0.5**, AD-4 **v0.2** and AD-6 **v0.2**, for the D-24 slice only; the reviewer verdicts behind them (Dev B, Dev C and Dev D approvals of AD-1 v0.5, and Dev A's technical approval of the ingestion contract, the four FX pairs, the ordering and quarantine rules and the shared hash fixtures); and **D-25**, the D-24-only inference outbound-network isolation exception. **AD-6 B-4 stays unresolved** and is closed by AD-10; T-5 is claimed for the ingestion side only. No milestone 3.2–3.7 is authorized, no exit criterion, gate or milestone dependency changed, and **no gate has passed.**
- **v1.3 (24 November 2026).** Records D-24 (§2.2.2): the owner approves a local-only synthetic FX demo slice, as a narrow exception to F-1. D-22 applies to it in full. The AD-1 component view is drafted, not approved. No gate has passed, and no exit criterion, gate or milestone dependency changed.
- **v1.2 (24 November 2026).** Records that AD-4 and AD-6 are drafted, not approved, and that the owner decided eight of their questions: AD4-Q2, Q3, Q4 and Q8 (AD-4 §11.1) and AD6-Q1 to Q4 (AD-6 §9.1). §3.D's proposed fallback is noted as not applying to observation outages (AD6-Q2). No gate has passed, and no exit criterion, milestone dependency or gate changed.
- **v1.1 (24 November 2026).** Records two owner decisions. D-22 requires an approved AD-1 component view before any code milestone (3.2–3.7), which tightens F-1. D-23 confirms the reviewers of AD-2, AD-5 and AD-12. The start rules in §2.3, §6 and §7, and §2.4 and §12, are updated to match, and §2.2.1 reflects the updated Phase 2 status page. No gate has passed, and no exit criterion changed.
- **v1.0 (24 November 2026).** Records the project owner's acceptance of v0.3, which completes milestone 3.0. Records the first milestone 3.1 decisions F-1 to F-6 (§2.3) and the approval of:
  - the gate technical reviewers (D-19);
  - the second-reviewer rule (D-20);
  - the revised deliverable leads (D-21).

  The milestone 3.1 plan is updated to match. No scope, gate, milestone or exit criterion changed.
- **v0.3 (24 November 2026).** Records the owner's approval of D-1 to D-13, the gates, milestones 3.0–3.7 and exit criteria 7–12, and the five clarifications D-14 to D-18:
  - the Phase 2 integration sign-off, based on PR #14 and its post-merge checks;
  - "real-time monitoring with simulation-based routing" as the name of the initial capability;
  - the Gate 4 exposure list;
  - recorded provider samples needing Gate 3;
  - the project owner as accountable approver of all four gates.

  Statements covered by those decisions are re-tagged [APPROVED]. Proposes technical reviewers per gate (§5) and adds the milestone 3.1 work plan as a separate document.
- **v0.2 (24 November 2026).** Added the research-pilot framing, capability-specific gates, local synthetic streaming development, capability-specific Phase 1 restrictions, milestone dependencies and the 3.1 deliverables. Corrected v0.1's misquotation of roadmap §7.2, which concerns Phase 1 before Phase 2.
- **v0.1 (24 November 2026).** First scope draft.

---

## 1. Goal and framing

### 1.1 Official goal

**[ROADMAP]** (§4) Evolve the Phase 2 application to consume approved live external data, publish changing state and routing updates, and operate with production-oriented reliability and security controls.

**[ROADMAP]** (§7.2) Keep phases separate: complete and validate Phase 1 before building the Phase 2 application around it; add continuous live streaming in Phase 3.

**[ROADMAP]** (§1, §7.7) The project is a research prototype. Simulator results are evidence under stated assumptions, not proof of performance on a real production CBDC network.

### 1.2 A production-oriented research pilot

**[APPROVED]** (D-1) Phase 3 delivers a **production-oriented research pilot**: the Phase 2 application, fed by approved live data, run with production-grade engineering controls, for a small set of named users. It is **not** a real-money CBDC deployment.

| | In the pilot | Not in the pilot |
|---|---|---|
| **Money** | Routing recommendations for hypothetical transactions | Any movement of funds, settlement instruction, payment message or customer funds |
| **External systems** | Approved read-only data providers (FX, economic, announcements, holidays) | Any connection to a real CBDC ledger, bridge, vault, payment rail or bank system |
| **Bridge state** | Simulated, manually supplied or explicitly assumed, labelled as such | Any claim of observed bridge liquidity or congestion (roadmap §4.A, critical limitation) |
| **Output status** | Research output, shown with provenance, freshness and Phase 1 limitations | Execution instructions, compliance determinations, or claims of real-world effectiveness |
| **Users** | Named, invited users in the Phase 2 roles | Public sign-up or anonymous access |
| **"Production-oriented"** | Engineering controls: security, auditing, observability, reliability, deployment, recovery | Financial or operational reliance on the routing output |

### 1.3 Initial capability: real-time monitoring with simulation-based routing

**[APPROVED]** (D-15) The initial Phase 3 capability is described as **"real-time monitoring with simulation-based routing."**

- **Real-time monitoring:** approved live external observations, such as FX rates, economic updates, announcements and holidays, are ingested, distributed and displayed with provenance and freshness labels.
- **Simulation-based routing:** routing continues to use Phase 2's state modes (replay, scenario and explicit synthetic states) over the frozen Phase 1 engine. Bridge liquidity and congestion stay simulated.
- **Live observations are display-only** (D-9) until a separate engine change is approved. They are shown beside routing results, never fed into them. The engine accepts no reference date after 2025-09-30, and its cost baseline and risk cannot be overridden (A-6).

Status documents and the UI use this description. They do not describe Phase 3 routing as "live routing" or "routing on live data".

**[APPROVED]** (D-1) *Phase 3 changes where the data comes from and who may see the answer — it does not change what the routing engine computes.* Any Phase 3 work that would alter Phase 1 execution, reward or feasibility semantics is out of scope and needs a separate approved research change.

---

## 2. Decision register

### 2.1 Decisions approved in other project documents

| # | Decision | Source |
|---|---|---|
| A-1 | Phase 2 authentication is development-only. It must not be deployed beyond a developer's machine or a private Compose network. Real identity management is Phase 3 hardening. | `PHASE2_ARCHITECTURE.md` D10, §8 |
| A-2 | Phase 3 replaces dev authentication with a real identity provider (for example OIDC), removes dev mode, and uses httpOnly cookies and a strict CSP. | `PHASE2_ARCHITECTURE.md` §8.1, §8.3 accepted risk |
| A-3 | The served PPO variant is `ppo_projected`, labelled experimental, with `waterfall` as the default policy. Raw PPO is not a served policy. Enabling `ppo_projected` needs the owner's checkpoint approval. | API contract v0.4 §1 (`policy` enumeration); `PHASE2_ARCHITECTURE.md` §11.1 |
| A-4 | Feasibility comes only from the deterministic knowledge base through `StaticMemoryProvider`. Cognee is used for explanations and audit only, and knowledge is never a PPO input. | Root `CLAUDE.md`; `docs/STAGE1E_MEMORY.md` |
| A-5 | Cognee is optional, and `semantic_context` is always null in the v1 API. | `PHASE2_ARCHITECTURE.md` §11, resolved in v0.4 |
| A-6 | The engine accepts reference dates only up to 2025-09-30. Cost baseline, risk and regulatory feasibility cannot be overridden by the caller. Explicit states are labelled `user_supplied_synthetic`. | `PHASE2_ARCHITECTURE.md` §9.1, §9.2 |
| A-7 | The FastAPI/Express responsibility split. | `PHASE2_ARCHITECTURE.md` §2, v0.4 |
| A-8 | Engine worker pool, the 10 s execution limit and the 12 s request deadline. | `PHASE2_ARCHITECTURE.md` §6.2, §11 |

### 2.2 Phase 3 decisions approved by the project owner (24 November 2026)

| # | Decision | Section |
|---|---|---|
| D-1 | Phase 3 is a production-oriented research pilot, not a real-money deployment. | §1.2 |
| D-2 | The gates are capability-specific: each blocks only its capability, not Phase 3 as a whole. The project owner approves each gate (D-18). | §5 |
| D-3 | Gate 1 (PPO approval) blocks **PPO activation** only. The baselines may run on the real-time path before it passes. | §5 |
| D-4 | Gate 2 (Cognee readiness) blocks **knowledge-layer updates** only. | §5 |
| D-5 | Gate 3 (provider approval) blocks **that provider's ingestion** only, in every environment, including recorded samples (D-17). | §5 |
| D-6 | Gate 4 (production security) blocks **exposure beyond the private development environment**, including the cases listed in D-16. | §5 |
| D-7 | Local streaming development with synthetic test events may proceed before Gates 1–4 pass, under the rules in §6. | §6 |
| D-8 | Unresolved Phase 1 research items restrict specific capabilities and claims. They do not block Phase 3 as a whole. | §4.2 |
| D-9 | Live observations are display and context only. They are not engine inputs until a separate engine change is approved. | §1.3, §4.2 |
| D-10 | If Gate 1 passes, Phase 3 serves `ppo_projected` only, never raw PPO, and the waterfall stays the default. | §5 |
| D-11 | Milestones 3.0 and 3.1 (documents) were allowed to proceed before Phase 2 sign-off. Code milestones 3.2–3.7 begin after Phase 2 sign-off, which is now recorded (D-14). | §4.1, §7 |
| D-12 | The numeric latency budget and the freshness thresholds are set in milestone 3.1. | §7.3 AD-8 |
| D-13 | Milestone 3.0 is "Scope approval and gate register" (v0.1 called it "Gate clearance"). | §7 |
| D-14 | **Phase 2 integration sign-off is recorded**, on the evidence below. It satisfies D-11's Phase 2 sign-off condition. It is **not** a production-readiness statement and **not** formal OpenAPI approval. | §2.2.1 |
| D-15 | The initial Phase 3 capability is described as **"real-time monitoring with simulation-based routing."** Live external observations stay display-only until a separate engine change is approved. | §1.3 |
| D-16 | (Answers P9.) **Shared staging hosts, LAN access, tunnels and public demo URLs require Gate 4**, as does any other exposure beyond a developer's machine or a private Compose network. | §5 |
| D-17 | (Answers P10.) **Recorded provider samples require Gate 3 approval** for that provider. | §5, §6 |
| D-18 | **The project owner is the accountable approver for all four gates**, with technical reviews from the relevant team members. **None of the gates has passed.** | §5 |
| D-19 | The technical reviewers for each gate, as listed in §5. Gate 3's ingestion-component reviewer is Dev A, under F-2. | §5 |
| D-20 | **Second-reviewer rule:** when the accountable approver is also the lead of the work under review, at least one other team member reviews it before the decision. | §5 |
| D-21 | The milestone 3.1 deliverable leads: **Dev A** AD-4, AD-5, AD-6, AD-8; **Dev B** AD-2, AD-7, AD-10, AD-11; **Dev C** AD-9; **Dev D** AD-1, AD-3, AD-12, AD-13. | §7.3; `docs/PHASE3_MILESTONE_3_1_PLAN.md` |
| D-22 | **The AD-1 component view must be approved before any code milestone (3.2–3.7) begins**, in addition to that milestone's own required deliverables. The final AD-1 is not required for this; it is completed last, as planned. | §7; `docs/PHASE3_MILESTONE_3_1_PLAN.md` §3 |
| D-23 | The reviewers adjusted after a lead changed are **confirmed**: **AD-2** Dev A and Dev D; **AD-5** Dev B and Dev D; **AD-12** Dev A (Stage 1E rules) and Dev B (review-queue persistence). | `docs/PHASE3_MILESTONE_3_1_PLAN.md` §3 |
| D-24 | **Synthetic demo slice:** one local-only, synthetic FX streaming slice (Python generator → Express SSE → React dashboard) may be built as a narrow exception to F-1, under the conditions in §2.2.2. D-22 stays mandatory. | §2.2.2 |
| D-25 | **Inference outbound-network isolation exception, D-24 only.** For the D-24 slice the owner waives enforcement of AD-6 **B-4** on the **inference** side: the slice delivers only the ingestion side. **B-4 stays unresolved**, is closed by **AD-10**, whose exposure plan must state how inference egress is controlled, and the exception extends to no later milestone or component. It is **not Gate 4 evidence, and no gate has passed** (D-6, D-18). | §2.2.3; AD-1 component view §5 item 1 |
| D-26 | **Solo development mode.** The project owner is the sole reviewer and approver; **D-20's second-reviewer rule is not satisfiable and is not claimed**, and D-23's reviewer assignments are superseded for future reviews and kept as history. Documents approved this way state that **no independent human review** exists. Also records the **narrow AD-10 authorization for the Phase 3.2-S1 security-header slice only**; AD-10 stays DRAFT v0.2 and milestone 3.2 as a whole stays unauthorized. **No gate passes.** | `docs/PHASE3_D26_SOLO_GOVERNANCE.md` |
| D-27 | **Narrow AD-10 authorization for the rest of Phase 3.2** — authentication, sessions, secrets, request guards and CSP enforcement — with corrections C1 to C4 and remedies R1 to R9; approves `PHASE3_AD11_PART_A.md` (P-7, P-8) and `PHASE2_API_CONTRACT_V05.md` as prerequisites. **AD-10 stays DRAFT v0.2 as a document.** Milestone 3.2 is thereby authorized and implemented, but **not complete**: "dev mode removed" is outstanding (§2.2.6). Two bounded exceptions, **E-1** and **E-2**, were approved on 3 December 2026. **No gate passes; the external security review Gate 4 needs is not obtained.** | `docs/PHASE3_D27_AD10_32_AUTHORIZATION.md`; §2.2.6 |

#### 2.2.1 Evidence for D-14

- PR #14, "Phase 2: Integrate CBDC Liquidity Router Platform", from `feature/phase2-platform` into `main`, was **merged on 24 November 2026 at 14:00:11 UTC** as merge commit `28da68f`.
- **11 of 11 check runs** on `28da68f` concluded `success`, as read from the GitHub check-runs API on 24 November 2026:
  - the compose configuration check;
  - the backend, inference and web image builds;
  - `pytest`;
  - contract conformance on `ubuntu-24.04` and on `windows-latest`;
  - backend PostgreSQL integration;
  - the full-stack run (compose, seed, API smoke tests and runtime security checks);
  - the changed-areas check;
  - the tracked-secret-files check.

**What D-14 does not cover:**

- **Not production readiness.** Phase 2 authentication remains development-only (A-1). Nothing in Phase 2 is approved for exposure beyond the private development environment.
- **Not formal OpenAPI approval.** The OpenAPI files in `contracts/openapi/` remain **DRAFT** pending formal approval by Dev A, B and C. `docs/PHASE2_API_CONTRACT.md` v0.4 remains the normative API definition.
- The other open items listed in `docs/PHASE2_STATUS.md` also remain open:
  - the response-size limit on inference responses;
  - Q20, the fixture-backed mock mode;
  - F1, the Phase 1 cost-baseline unit;
  - the provisional `AuditLog` `action`/`outcome` values;
  - the remaining fixture coverage.
- `docs/PHASE2_STATUS.md` records the merge, the sign-off and the CI evidence at `28da68f`. It keeps the items above open, and M4 is not marked done.

#### 2.2.2 D-24: synthetic demo slice

**[APPROVED]** (D-24) **Content:** a deterministic Python generator, an Express SSE endpoint and a React dashboard panel, for synthetic `fx_rate` events only. Local only; no broker, database or provider integration; off by default; every value clearly labelled SIMULATED (the AD-4 label "Simulated"); no routing-engine change.

**Before any code,** all of these must be approved by the project owner after their listed reviews, and the approvals recorded here. **All three are now approved** (25 November 2026, §2.2.3), so **the slice is authorized to begin**:

- the AD-1 component view (D-22) — **approved, v0.5**;
- AD-4 — **approved, v0.2**;
- AD-6 — **approved, v0.2**, subject to D-25 (B-4 unresolved).

**What the exception covers.** For this slice only, it waives F-1's requirement for AD-2, AD-3, AD-5, AD-7 to AD-9 and AD-12 (and AD-10, which AD-7 lists as an input), the AD-3 condition in §6, and the 3.3-S and 3.4-S dependencies. The AD-1 component view §3 states the slice's decisions in their place; it does not approve those deliverables. SSE is chosen for the slice, and AD-7 stays open.

**What it does not change:**

- Phase 1 and 2 behaviour, API contract v0.4, the existing Docker stack (`infra/compose.yaml`) and Gates 1–4. Nothing is reachable outside the private development environment.
- Every §6 labelling and reporting rule. Status text reads "streaming pipeline exercised with synthetic events only; no live source integrated".
- Milestones: the slice earns no S or L exit and starts no milestone. Extending it needs the normal F-1 and D-22 conditions, or a new decision.
- AD6-Q3: the slice stores nothing, so displayed context is not recorded. The requirement stays for milestone 3.5.

#### 2.2.3 D-24 implementation authorization (25 November 2026)

**[APPROVED]** The project owner approved, on **25 November 2026**, **for the D-24 slice only**:

| Document | Version | Approval |
|---|---|---|
| AD-1 component view (`docs/PHASE3_AD1_COMPONENT_VIEW.md`) | **v0.5** | Approved; satisfies **D-22 for the D-24 slice only** |
| AD-4 (`docs/PHASE3_AD4_EVENT_ENVELOPE.md`) | **v0.2** | Approved |
| AD-6 (`docs/PHASE3_AD6_ENGINE_BOUNDARY.md`) | **v0.2** | Approved, subject to **D-25** |

Each approval is **version-specific**. A later revision of any of the three needs fresh review and a fresh owner approval before the slice continues on it.

**Technical reviews behind the approvals**, all on the stated versions:

| Reviewer | Verdict |
|---|---|
| Dev A | **Technical approval** of the AD-1 v0.5 ingestion contract (`GET /v1/latest`, P-1), the four FX pairs AED/MXN, EUR/USD, GBP/PHP, USD/INR (P-3), the §3.4 ordering and quarantine rules (P-4), and the shared cross-language hash fixtures `contracts/test-vectors/event_payload_hash.v1.json` with the no-dependency validator (P-9), plus the generator. Dev A is also the owner, so D-20's second-reviewer rule is satisfied by Dev B, C and D |
| Dev B | **APPROVE** AD-1 v0.5; approved AD-4 v0.2 and AD-6 v0.2 |
| Dev C (Varshini) | **APPROVE** AD-1 v0.5, confirming blockers **B1 to B4 closed** (B5 was already resolved) and withdrawing the earlier REQUEST CHANGES; approved AD-4 v0.2 and AD-6 v0.2 |
| Dev D (lead) | **ADOPT + APPROVE** AD-1 v0.5; approved AD-4 v0.2 |

**What this authorization does:** the D-24 slice (§2.2.2) may be implemented, under every §2.2.2 condition — local only, off by default, synthetic `fx_rate` events only, SIMULATED labelling, no broker, database or provider integration, no routing-engine change, no change to Phase 1 or 2 behaviour, API contract v0.4 or `infra/compose.yaml`.

**What it does not do:**

- **It authorizes no milestone.** Milestones 3.2–3.7 stay **not started and not authorized**: the owner has **not** confirmed the component view's §4 placement of later components, so **D-22 is not satisfied for them**, and each still needs its own F-1 deliverables and gates. **[Updated 26 November 2026:** the placement **is** now confirmed (§2.2.4 item 2), so D-22's component-view condition is satisfied. **Milestones 3.2–3.7 are still not authorized**, each needing its own F-1 deliverables and gates; this bullet records what the 25 November slice approval did and is unchanged as that record.**]**
- **It passes no gate.** **No gate has passed** (D-18). Nothing is reachable outside the private development environment (D-16), and no exposure, staging host, LAN access, tunnel or demo URL is permitted (D-6).
- **It resolves no open deliverable.** AD-2, AD-3, AD-5, AD-7 to AD-13 remain unwritten or unapproved; the AD-1 component view §3 stands in for them **for this slice only** and approves none of them. AD-4 §11.2 and AD-6 §9.2 stay open, as does the final AD-1.
- **It does not resolve AD-6 B-4** (see D-25 below).
- The slice earns **no S or L milestone exit** and changes no milestone dependency or exit criterion.

**D-25, the inference-network isolation exception.** AD-6 B-4 requires that inference have no route to the internet. The Phase 2 stack does not enforce that, and the slice delivers only the **ingestion** side. The owner granted an exception **for the D-24 slice only**:

- **B-4 remains unresolved.** It is closed by **AD-10**, whose exposure plan must state how inference egress is controlled. The D-24 Compose overlay does not isolate inference, and `--profile full` is unchanged.
- **Test T-5 covers the ingestion side only** for this slice: ingestion has no route to inference, PostgreSQL or the internet, and holds no credential. The inference side of T-5 is **not run and not claimed**, so **AD-6 must not be described as fully enforced** (AD-1 component view §5 item 1, §6 item 5).
- The exception **extends to no later milestone or component**, and is **not Gate 4 evidence**.

### 2.2.4 Phase 3 decisions approved by the project owner (26 November 2026) — the 3.3-A authorization

**[APPROVED]** Relayed in session, **not quoted**; no separate approval document exists. `docs/PHASE3_33A_AUTHORIZATION.md` **v1.0** is the record, and each deciding document holds the authoritative text.

| # | Decision | Document | Bounds |
|---|---|---|---|
| 1 | **AD-4 v0.2's approval extended beyond the D-24 slice to milestone 3.3** | `PHASE3_AD4_EVENT_ENVELOPE.md` | **No AD-4 text change**; **AD4P2-Q1 unapproved**; the **C-1 `event_id` derivation unchanged**; milestone 3.3 only; **AD-4 Part 2 not covered** |
| 2 | **The AD-1 component view's §4 placement is confirmed**, satisfying **D-22's component-view condition** for milestones 3.2–3.7 | `PHASE3_AD1_ARCHITECTURE.md` **v0.7 APPROVED** | The **placement and §8 mapping** only. **AD1P2-Q1 to Q6 decided; Q7 (CODEOWNERS) deferred.** Each milestone still needs its own F-1 deliverables and gates. `PHASE3_AD1_COMPONENT_VIEW.md` **v0.5 stays the approved component view for the D-24 slice**, untouched |
| 3 | **AD-5 approved as a document** | `PHASE3_AD5_ADAPTER_CONTRACT.md` **v0.8 APPROVED** | **AD5-Q1 to Q11 decided**, with **Q7 decided *as provisional*** (AD-2 states the requirement, AD-3 chooses; §3.7 H-1 to H-6 pending) and **Q11(b) deferred**. **No provider, adapter, endpoint, credential or egress allowlist is approved; Gate 3 untouched** |
| 4 | **AD-12 approved as a document — Part A** | `PHASE3_AD12_SYNTHETIC_HARNESS.md` **v0.4 APPROVED** | **Part B (quarantine and human review) DEFERRED** in full: `[PENDING: AD-10, AD-11]`, the quarantined-FX release workflow `[OPEN]`. **The §3.3 load modes DEFERRED and unselected** — Peak A and Peak B conflict and the built generator tops out at **2 events/s**. The §8 limitations and the **open C-1 residual** are approved as part of it. **Gate 2 still governs every knowledge-layer write** |
| 5 | **AD-8 PARTIALLY approved — the synthetic rows only** | `PHASE3_AD8_BUDGETS.md` **v0.8, partial** | §3.5's `synthetic` column, §4.2's `synthetic` row with §4.3, §4.4's synthetic plausibility bounds. **Decides AD8-Q6**; **Q1 to Q5 and Q7 to Q10 stay open**, and **Q4 and Q8 must be settled before milestone 3.4**. The §8.2 service-level 10 s budget is **not** approved. **AD-8 as a whole is NOT approved, so F-5's targets stay provisional and official exit criterion 9 stays unmet** |
| 6 | **The bounded 3.3-A scope, exclusions and acceptance criteria approved** | `PHASE3_33A_AUTHORIZATION.md` **v1.0** | §7's scope as **complete and exclusive**, §8's **twelve exclusions**, §9's **nineteen** criteria — **except criterion 8's third clause**, "one active generator configuration per `source_id`", which was **`[PENDING: AD4P2-Q2]`** and **not authorized** on this record. *(Dated pointer, added 27 November 2026: that clause is **authorized for 3.3-A only** by the owner's grant of **AD4P2-Q2** of 27 November 2026 — §2.2.5 and `PHASE3_33A_AUTHORIZATION.md` **v1.1** §13.3. This row's 26 November record is otherwise unchanged.)* Criterion 10a stays **deferred**; **A-4 is not exercised, so the 3.3-S exit is not reached** |

**What these six decisions do not do.** **No gate passes: all four capability gates remain CLOSED** (D-6, D-18). **No provider, site, checkpoint or knowledge write is approved.** **The D-24 slice is unchanged**, and its approved values, contracts and behaviour stand exactly as recorded in §2.2.2 and §2.2.3. **Milestones 3.2, 3.3-L, 3.4, 3.5, 3.6 and 3.7 are not authorized**, nor is the **3.3-S exit**. *(Dated pointer, 3 December 2026: **milestone 3.2's security foundation was subsequently authorized by D-27** on 2 December 2026, §2.2.6. This paragraph is unchanged as the record of what the 26 November decisions did; the other milestones and the 3.3-S exit are still unauthorized.)* **`ppoProjected` stays disabled and the OpenAPI files stay DRAFT.** Nothing is reachable outside the private development environment (D-16). **No implementation has been authorized to begin** on this record.

**Still not approved, for the avoidance of doubt:** **AD-4 Part 2** (a DRAFT with no technical review; **AD4P2-Q1 and Q3 to Q7 undecided** — **Q2 is granted for Phase 3.3-A only**, §2.2.5, which approves no part of the document), **AD-2 v0.2**, **AD-3 v0.3**, **AD-6 Part 2 v0.2**, **AD-7**, **AD-9**, **AD-10 v0.2**, **AD-11 v0.3**, **AD-13 v0.3**, and **AD-8 as a whole**. *(Dated pointer, 3 December 2026: **AD-11 Part A** — P-7 `SecurityEvent` and P-8 `Session` only — **was approved under D-27** on 2 December 2026, with the bounded E-1 exception added on 3 December. AD-11 as a document, and **AD-10 v0.2**, remain DRAFT and unapproved.)* **AD-6 B-4 stays unresolved** under **D-25**, and **AD-6 must not be described as fully enforced**.

**Technical sign-offs behind these decisions**, all relayed from PR #38 (merged at `4a4a7c4`) and **not quoted**: **Dev A** — AD-1 Part 2 D-22 placement, and AD-12's D-23 Stage 1E requirements including the three-way cap rule; **Dev B (Anvesh)** — AD-1 Part 2 D-22, AD-12 D-23, AD-5 v0.7b at `bfecb46` covering §8.2b and AD5-Q8, AD-8 §8.2; **Dev C (Varshini)** — AD-1 Part 2 within the Dev C scope, and AD-8's synthetic freshness profile; **Dev D (Nisarga)** — AD-1 Part 2 §7.3 and §7.3.1, AD-8, AD-12's harness items and AD-5's registry, posture and CI areas.

### 2.2.5 AD4P2-Q2 granted for Phase 3.3-A only (project owner, 27 November 2026)

**[APPROVED — BOUNDED]** Relayed in session, **not quoted**; no separate approval document exists. `docs/PHASE3_33A_AUTHORIZATION.md` **v1.1** §13.3 is the record.

| Decision | Document | Bounds |
|---|---|---|
| **AD4P2-Q2 granted — one active generator configuration per `source_id`**, adopted as a **registry configuration rule** on the **registry-selected synthetic adapter path**, which authorizes **acceptance criterion 8's third clause** | `PHASE3_33A_AUTHORIZATION.md` **v1.1** §6.1, §9 criterion 8, §13.3 | **Phase 3.3-A only.** **AD-4 Part 2 is NOT approved as a document** and stays a DRAFT with no technical review; **AD4P2-Q1 and Q3 to Q7 stay undecided**. **No derivation, envelope field, schema, contract or threshold changes**, and the approved **C-1 `event_id` derivation is unchanged**, its **residual risk still open**. **The D-24 slice is unchanged** and its generator keeps its exemption. **No milestone beyond 3.3-A is authorized**, nor the **3.3-S exit** |

**What this decision does not do.** It **passes no gate: all four capability gates remain CLOSED** (D-6, D-18). It **approves no provider, site, checkpoint or knowledge write**, **extends no other document's approval**, and **authorizes no implementation to begin** — the owner has directed that none begin on the 3.3-A record. The decisions of §2.2.4, and of §2.2.3 before it, stand exactly as recorded.

### 2.2.6 D-26 and D-27, and the Phase 3.2 status review (project owner, 2–3 December 2026)

**[APPROVED]** Two records the earlier versions of this document do not mention, and the status review
of what they produced. `docs/PHASE3_D26_SOLO_GOVERNANCE.md` and
`docs/PHASE3_D27_AD10_32_AUTHORIZATION.md` hold the authoritative text.

| # | Decision | Record | Bound |
|---|---|---|---|
| 1 | **D-26 — solo development mode** | `PHASE3_D26_SOLO_GOVERNANCE.md` | The owner is sole reviewer and approver. **D-20's second-reviewer rule is not satisfiable and is not claimed.** Every document approved this way states that no independent human review exists. Also records the **narrow AD-10 authorization for the 3.2-S1 security-header slice only** |
| 2 | **D-27 — narrow AD-10 authorization for the rest of Phase 3.2**: authentication, sessions, secrets, request guards and CSP enforcement | `PHASE3_D27_AD10_32_AUTHORIZATION.md`, approved 2 December 2026 | Authorizes **implementation of milestone 3.2's security foundation**, with corrections C1 to C4 and remedies R1 to R9, plus `PHASE3_AD11_PART_A.md` (P-7, P-8 only) and `PHASE2_API_CONTRACT_V05.md` as prerequisites. **AD-10 stays DRAFT v0.2 as a document**; the record approves the listed decisions and nothing else |
| 3 | **Two bounded exceptions**, 3 December 2026 | D-27 §7.5 | **E-1:** column-scoped `UPDATE` of `engineResponse` on three tables, for the existing verbatim-preservation transaction only (AD-11 Part A §4.1). **E-2:** the authentication throttle revised to **60 r/m, burst 20**, retaining Keycloak brute-force protection, with the NAT limitation documented (AD-10 §5.3.1) |

**This supersedes the blanket statement that milestone 3.2 is unauthorized.** Earlier text in §2.2.3
item "It authorizes no milestone", §2.2.4's closing paragraph and §12's summary were written before
D-27 and are kept as the record of what those earlier decisions did. From 2 December 2026, **milestone
3.2's security foundation is authorized and implemented**; milestones **3.3-L, 3.4, 3.5, 3.6 and 3.7
remain unauthorized**, as does the **3.3-S exit**.

#### Milestone 3.2 against its approved content (§7.1)

§7.1 defines 3.2 as "Identity provider, dev mode removed, httpOnly cookies, strict CSP, secrets
management, authorization and rate limits", and Gate 4's evidence list (§8, Gate 4) repeats it.
Measured against the evidence in D-27 §7.1, §7.4, §7.6 and §7.7:

| Content item | State | Evidence |
|---|---|---|
| Identity provider integrated | **Satisfied** | Keycloak 26.4.7 behind the web service, no published port; a real end-to-end login, and O-1, O-2, O-5, O-6 against the live provider. In CI each run: `phase3-oidc-smoke`, 35/35 |
| **Dev mode removed** | **NOT satisfied — deliberately** | **D-27 §3 preserves "contract v0.4 behaviour for every endpoint in `AUTH_MODE=dev`".** The cookie-session path is selected by `AUTH_MODE` / `VITE_AUTH_MODE`, and `dev` is what the shipped defaults choose: `infra/env/backend.env.example` sets `AUTH_MODE=dev` and `services/web/Dockerfile` defaults `ARG VITE_AUTH_MODE=dev`, so the plain `infra/compose.yaml` stack runs in dev mode and only the `compose.oidc.yaml` overlay selects `oidc`. (`config.ts` itself takes no implicit default — it **requires** `AUTH_MODE` to be `dev` or `oidc` — so what is outstanding is the removal of the mode, not of a fallback.) Removing it, or making a pilot build refuse it, is **outside D-27's grant** and needs a further decision |
| HttpOnly cookies | **Satisfied** | `cbdc_session` and `cbdc_login` are `HttpOnly`, `SameSite=Lax`; no credential exists in JavaScript under `oidc`. Asserted live and in the web suite |
| Strict CSP | **Satisfied** | Enforced, not report-only, as the §5.2 directive set with `form-action 'self'`; asserted by `nginxSecurityHeaders.test.ts` and observed live |
| Secrets management, nothing in source control | **Satisfied** | Compose secrets are files outside the checkout; X-1 passes in CI (no secret value in `docker inspect`), after the two defects in D-27 §7.2 item 7 and §7.7 item 2 were fixed |
| Authorization | **Satisfied** | Roles come only from the seeded `User` row, never an IdP claim (R8, AD10-D18); the AD-11 Part A privilege split is **in effect** — the backend connects as `cbdc_app` and `db:roles:verify` reports 25/25 in CI |
| Rate limits | **Satisfied as a control; not load-tested** | Per-user limit and edge zones, revised under E-2; `run_rate_checks.py` 8/8 in CI. Gate 4's "authorization and rate limits **tested**" also wants load, which is not run |

**Milestone 3.2 is therefore NOT complete**, on one item, and that item is outstanding because the
authorizing record deliberately kept it. Its §7.1 Exit column also reads "3.2 complete; **Gate 4
evidence assembled with 3.7's private-env items**", and 3.7 has not started — so the milestone's exit
cannot be reached yet even once dev mode goes. **No gate passes on this record; all four capability
gates remain CLOSED**, and the **external security review that Gate 4 requires is not obtained and is
not substituted by solo approval** (D-26 §1.1).

#### Official exit criteria (§8.1, §8.2) touched by 3.2

| Criterion | State |
|---|---|
| 5 — security, auditing, monitoring and deployment tested and documented | **Partially advanced, not met.** Security and auditing are implemented and documented for the private environment; **monitoring and deployment are milestone 3.7**, not started. Encryption in transit is absent (AD10-D8) |
| 9 — latency budget recorded, load tests measure against it | **Unmet and unchanged.** AD-8 is approved for synthetic rows only, so F-5's targets stay provisional; no load test exists |
| 10 — each gate has a written decision record | **Not yet applicable.** No gate has been decided, so there is nothing to record. D-26 and D-27 are authorization records, not gate decisions |
| 12 — the pilot boundary holds | **Holds.** No funds, no settlement, no real ledger, nothing reachable outside the private environment (D-16) |
| 1, 2, 3, 4, 6, 7, 8, 11 | **Untouched by 3.2.** They concern live sources, streaming, inference and provenance labelling |

#### Deferred, and genuinely blocked

| Item | Classification | Why |
|---|---|---|
| Dev-mode removal / a pilot build that refuses `AUTH_MODE=dev` | **Partly done, 3 December 2026 (D-28); the §7.1 item is NOT met** | `docs/PHASE3_D28_OIDC_ONLY_AUTHORIZATION.md` is the successor authorization. The pilot is oidc-only and dev auth fails closed without an explicit `ALLOW_DEV_AUTH=true` opt-in, but the dev path still exists for the preserved Phase 2 / D-24 regression stack, so "dev mode removed" as worded is **not** satisfied (D-28 §4) |
| TLS on the published port | **Deferred (AD10-D8 unapproved)** | Now known to be a **precondition** for any non-loopback use, not hardening: Keycloak marks its auth cookies `Secure`, and only loopback is a trustworthy origin over plain http (D-27 §7.4) |
| Load and soak test of the limits | **Blocked on AD-8** | Criterion 9 needs an approved budget to measure against. Functional checks exist; load does not |
| External security review | **Genuinely blocked** | A Gate 4 precondition that solo approval cannot satisfy (D-26 §1.1). Needs a person who is not the owner |
| Existing CI coverage of this branch | **Deferred** | `tests`, `phase2-docker`, `phase2-integration`, `phase2-stack`, `phase3-observations` and `phase3-acceptance-gate` restrict `push` to `main`, `feature/phase2-platform` and `feature/phase3-platform`, and their other trigger is `pull_request`. Only `phase3-oidc-smoke` runs here (D-27 §7.6) |
| `cbdc_security_log` role, and the backend integration suite on `cbdc_app` | **Deferred** | AD-11 Part A §4 and §5.1; reopening belongs to AD10-D14 / AD11-D10 |

#### The next actionable Target B milestone

**No new code milestone is actionable.** 3.4, 3.5 and 3.6 are blocked on unapproved 3.1 deliverables
(AD-2, AD-3 for 3.4; AD-6 Part 2 to AD-9 for 3.5; AD-12 Part B for 3.6), 3.3-L needs a Gate 3-approved
provider and Gate 3 is CLOSED, and 3.7 depends on 3.2 being complete.

*(Dated note, 4 December 2026. This paragraph is kept as the record of what was true when it was
written. Since then **AD-2, AD-3, AD-6 Part 2 to AD-9, AD-11, AD-12 Part B and AD-13 have all been
approved** (§2.2.7), and **milestones 3.4-S, 3.5-S and 3.6-S have each been authorized, built and
granted their synthetic exits**. The "3.7 depends on 3.2 being complete" clause is superseded by
§12's own later chain, which is the operative statement: **3.7 depends on 3.2's CONTENT READINESS,
not on its formal exit**, because 3.2's exit needs Gate 4 evidence assembled with 3.7's private-env
items. **3.3-L still needs a Gate 3-approved provider, and Gate 3 is CLOSED.** The next actionable
code work is therefore **milestone 3.7**, which is startable on the record and **needs a bounded
authorization of its own before any code** — see `docs/PHASE3_36S_EXIT.md` §11.)*

The next actionable work is therefore, in order:

1. **Finish milestone 3.2** — the dev-mode item. The successor authorization now exists (**D-28**,
   3 December 2026) and the fail-closed pilot-oidc-only change is implemented; what remains is the
   owner decision in D-28 §6 item 1 on whether that satisfies the §7.1 item.
2. **Milestone 3.1 deliverables** (documents, no gate required, always actionable under F-1):
   **AD-8 and AD-11** are the two that §7.3 names as feeding 3.7 (**AD-13** supplies the per-gate
   evidence templates, which Gate 4 needs rather than 3.7 itself), **AD-2 and AD-3** unblock 3.4, and approving **AD-10** and
   **AD-11** as documents would retire the "approved decisions inside a DRAFT" position that D-26 and
   D-27 created.
3. **Milestone 3.7** becomes startable only once 3.2 is complete **and** its own 3.1 deliverables —
   **AD-8** and **AD-11**, per §7.3's Feeds column — are approved; **AD-8 is also what criterion 9's
   load tests must measure against**. Its own exit needs official criterion 5 for the exposed pilot,
   which Gate 4 governs.

Dependencies, stated plainly: 3.2 → 3.7 → Gate 4 evidence; AD-8 → criterion 9; an external reviewer →
Gate 4. Nothing in this section passes a gate, starts a milestone or changes an exit criterion.


### 2.2.7 The consolidated milestone 3.1 architecture approval (project owner, 3 December 2026)

**[APPROVED]** `docs/PHASE3_3_1_APPROVAL_PACKAGE.md` holds the authoritative text, including its §11
approval record and its **§11.1 three conditions**. **Approved under D-26: no independent human review.**

**Approved as documents and decisions, in dependency order:** **AD-4 Part 2** (v0.3, AD4P2-Q1 to Q7),
**AD-2** (AD2-D1 to D7), **AD-10** (v0.3, AD10-D14 and the new AD10-D19), **AD-11** (AD11-D1 to D13 and
D15), **AD-3**, **AD-7** (AD7-D1 to D8), **AD-8 as a whole**, **AD-6 Part 2**, **AD-9**, **AD-12 Part
B**, **AD-13**, and the eleven policy decisions **P-1 to P-11**. **§2.4's three remaining `[PROPOSED]`
blocks are confirmed.** **AD2-D3 is approved at the lower AD-8 §6.2 envelope** — 20 events/s sustained,
100 burst, 20 browser streams at 3 per user — so AD-2's R-3 and R-11 are not adopted at their higher
figures, the §6.2.1 escalation does not trigger, and **no AD-8 re-measurement is required before 3.4**.

**The three conditions of approval:**

1. **Provider retention conflicts need separate approval.** Where a provider's terms conflict with
   AD2-D2's 24 h **R-9** replay floor, that source needs its own owner approval **under Gate 3**, and
   any reduction of R-9 is recorded explicitly against that source. **R-9 is never silently weakened.**
2. **Manual observations remain DISABLED under D-26.** No `manual` source is registered and none may
   be. A waiver is an exemption, **never independent confirmation**, and is never reported as one.
   **`confirmed: false` is a design requirement that is NOT implemented** and must not be described as
   implemented, verified or in effect.
3. **All deferrals, unmet evidence and unresolved independent reviews are preserved.** **No
   unimplemented control and no unverified criterion is marked complete.**

**What it does not do.** It approves **architecture decision records only**. It authorizes **no code, no
migration, no privilege change, no role, no schema, no trigger, no network change, no deployment, no PR
and no merge**, and it starts **no milestone**. **All four capability gates remain CLOSED** (D-18).
Specifically:

| Item | State after this approval |
|---|---|
| **AD-6** | Approved **as a design decision only**. **NOT enforced on either half** — the database half needs a migration that is unauthorized, the network half needs **B-4** |
| **AD-11 Part A** | **Preserved unchanged.** P-7 and P-8 are not re-homed; its role subset is the **only** database enforcement in effect. AD-11's new schema, roles, triggers and definer functions are **proposals** |
| **B-4** | **OPEN.** D-25's waiver stays D-24-only, T-5 stays ingestion-side only, T-13 is not run |
| **AD10-D8 (TLS, HSTS)** | **DEFERRED.** Still a precondition for any non-loopback use |
| **Gap-safe replay** (AD2-D8 = AD11-D14) | **Requirement approved; mechanism DEFERRED** to AD-3 implementation, accepted against AD-2 §5.3's concurrent-writer test |
| **AD-12 §3.3 load modes** | **DEFERRED and unselected** |
| **Official exit criterion 9** | **UNMET.** AD-8 records the budget; **no load test exists**, and every render-endpoint target is unmeasured — T6 is not instrumented |
| **Official exit criterion 5** | **Not met.** Monitoring and deployment are milestone 3.7 |
| **Independent review** | **Not supplied.** Five approved documents carry changes-requested rounds their reviewers never re-reviewed; the approval does not convert or re-attribute them |
| **External security review** | **Genuinely blocked** (D-26 §1.1). A Gate 4 precondition |

#### Milestone 3.2 and 3.7 after this approval

**P-3 narrows one §7.1 content item**, in these words: **dev authentication is removed from the
OIDC-only pilot deployment path, and retained only for isolated Phase 2 and D-24 regression tests.**
The dev-auth code is **not deleted** (D28-3 requires it kept) and the in-process `?? "dev"` harness
default **remains**; both are recorded as the residual.

**Content readiness and formal exit are different things, and conflating them creates a false
deadlock.** On this narrowing **milestone 3.2 is content-ready**; it **has not exited**, because its
§7.1 Exit column requires Gate 4 evidence assembled with **3.7's** private-env items. **3.7 depends on
3.2's content readiness, not on its formal exit** — otherwise the two block each other permanently.
The chain: `P-3 → 3.2 content readiness`; `3.2 content readiness + AD-8 + AD-11 → 3.7 startable`;
`3.7's private-env items → 3.2 formal exit`; `that evidence + an external security review → Gate 4`.

**3.7 is startable on this record but is not started and is not authorized to start**; it still needs
its own F-1 deliverables confirmed at its start and its own gates. **3.4** is unblocked as to its 3.1
deliverables (AD-2, AD-3) and **3.5** as to AD-6 Part 2 to AD-9 and **3.6** as to AD-12 Part B, but
**no code milestone is authorized by this record**, and **3.3-L still needs a Gate 3-approved provider,
with Gate 3 CLOSED.**

---

### 2.3 Milestone 3.1 first decisions (approved by the project owner, 24 November 2026)

| # | Decision | Feeds |
|---|---|---|
| F-1 | **Code-milestone start rule.** A code milestone may begin after its own required 3.1 deliverables (the "Depends on" column of §7.1) are approved, subject to its other dependencies and to the gates. It does not wait for all of 3.1. **Tightened by D-22:** the AD-1 component view must also be approved first. | §7 |
| F-2 | **A separate Python ingestion component, owned by Dev A.** It stays outside the inference service and outside Express request handling. Its directory and interfaces are set in AD-1 and AD-5. | AD-1, AD-5, AD-12 |
| F-3 | **Express terminates the authenticated browser update channel.** The choice between WebSocket and SSE is made in AD-7. | AD-7, AD-10 |
| F-4 | **FX rates are the first candidate live-data category.** No provider is approved; each still needs Gate 3. | AD-2, AD-5; Gate 3 |
| F-5 | **Provisional targets:** event-to-display p95 ≤ 1 s; reconnect p95 ≤ 5 s; a synthetic source's value is stale after three expected update intervals. Provider-specific freshness and the remaining budgets are finalized in AD-8. | AD-2, AD-8, AD-9 |
| F-6 | **Local Docker development first.** The design targets a controlled, single-host, containerized pilot, with no external exposure before Gate 4. | AD-3, AD-10; milestone 3.7 |

F-5's targets are provisional until AD-8 is approved, so they do not yet satisfy exit criterion 9. AD-8 also defines where each measurement starts and ends; for example, whether "event" means the source timestamp or the time of ingestion.

### 2.4 Still proposed

| Item | Where it is decided |
|---|---|
| Workstream implementation options marked [PROPOSED] in §3 | The 3.1 deliverable named next to each |
| Phase 3 non-goals in §11 not covered by D-1 or D-9 | Owner confirmation |
| §9.2: no retraining, and no in-place change to API contract v0.4 | Owner confirmation |

### 2.5 Open

The roadmap's §6 decisions, and the questions still open (P1, P2, P5, P6), are in §10.

---

## 3. The five official workstreams

Each workstream restates the roadmap, marks what the approved decisions settle, and lists the implementation options still [PROPOSED], with the 3.1 deliverable that decides each.

### Workstream A — Live data ingestion

**[ROADMAP]** (§4.A) Create provider-specific adapters for data sources that are actually available, licensed and appropriate. Candidate categories:

- FX rates, spreads and market data.
- Relevant economic and macroeconomic updates.
- Public central-bank, regulatory and operational announcements.
- Country banking holidays and other verified event calendars.

**[ROADMAP]** Live WebSocket feeds are part of the plan **only where a selected provider actually offers a suitable WebSocket/streaming API.** For sources without streaming support, use documented polling or scheduled ingestion instead. *Do not pretend a polled source is a WebSocket feed.*

**[ROADMAP]** ScrapeGraphAI is a **planned candidate** tool for extracting structured information from public central-bank announcements, regulatory notices, banking-holiday notices and operational news. It is an extraction aid — **not an authoritative source and not a compliance decision-maker.** Every extracted item must retain its source URL, timestamp, extraction status and confidence, and must be validated before it updates Cognee or affects routing. Its use remains subject to source reliability, terms of use and technical evaluation.

**[ROADMAP] Critical limitation.** Public real-time CBDC bridge/vault liquidity and congestion telemetry may not be available. Do **not** imply that external FX/news feeds provide actual bridge liquidity. Keep unavailable bridge-state fields simulated, manually supplied, or explicitly marked as assumptions until a legitimate data source exists.

**[APPROVED]** (milestone 3.3, D-7) A synthetic source adapter is built first, and one Gate 3-approved provider is then integrated end to end.

**[APPROVED]** (F-2, F-4)

- Ingestion runs in a separate Python component owned by Dev A, outside the inference service and outside Express request handling.
- FX rates are the first candidate live-data category. No provider is approved.

**[PROPOSED]** Implementation options:

- A uniform adapter contract. Each adapter emits a normalized envelope carrying `source_id`, `retrieved_at`, `source_timestamp`, `transport` (websocket | poll | scheduled | manual | synthetic), `provenance_class` (real | derived | synthetic | assumed) and `validation_status`. Decided in AD-4 and AD-5.
- `provenance_class` reuses Phase 1's real/derived/synthetic/assumed vocabulary rather than inventing a parallel one. Decided in AD-4.
- ScrapeGraphAI deferred until at least one non-scraped adapter works. Decided in AD-12 and milestone 3.6.

### Workstream B — Streaming and event distribution

**[ROADMAP]** (§4.B) Choose a streaming/event mechanism **only after** defining throughput, ordering, replay, durability and operational requirements. Candidate options may include a message broker or managed stream, but **no specific broker is mandated by the roadmap.**

**[ROADMAP]** Planned responsibilities:

- Ingest and validate incoming events.
- Normalize timestamps, currencies, symbols, units and source metadata.
- Handle duplicates, late events, outages and stale data.
- Publish state updates to downstream services.
- Maintain a clear distinction between observed data and simulated state.

**[APPROVED]** (milestone 3.1) The requirements (AD-2) and the mechanism decision (AD-3) are numbered deliverables. The mechanism is chosen from the approved requirements.

**[APPROVED]** (F-6) The mechanism must suit local Docker development first and a controlled, single-host, containerized pilot.

**[PROPOSED]** Implementation options:

- The smallest mechanism that meets the requirements. If the event rate is low, a PostgreSQL-backed queue with LISTEN/NOTIFY may suffice and avoids a new operational dependency. A dedicated broker should be justified by the requirements. Decided in AD-3.
- Idempotency keyed on (`source_id`, `source_timestamp`, `payload_hash`). Decided in AD-5.

### Workstream C — Knowledge and semantic context updates

**[ROADMAP]** (§4.C) Where Stage 1E establishes a reliable Cognee integration, Phase 3 may update the knowledge layer as verified regulatory announcements, holidays, institution notices or operational events arrive.

- Keep source references, timestamps, confidence and validation status for extracted claims.
- Do **not** let unverified scraped text directly impose financial or compliance decisions.
- Treat legal/compliance decisions as requiring authoritative sources and appropriate human oversight.
- Provide the routing engine with structured, controlled context rather than unrestricted text.

**[APPROVED]** (root `CLAUDE.md`, `docs/STAGE1E_MEMORY.md`) Feasibility comes only from the deterministic knowledge base. New facts need a real, cited source; `verified: true` is only for checked `real_*` sources. Letting dated or corridor-scoped facts affect feasibility requires an **approved environment change**. The generator's $500K cap must equal the knowledge-base cap, which a test enforces. The knowledge base currently holds one fact, the assumed $500K cap (`project_assumption`, `verified: false`).

**[APPROVED]** (milestone 3.6, D-4) Knowledge updates go through a quarantine store and a human review queue. Knowledge-layer writes need Gate 2. Populating Stage 1E with real cited facts remains Phase 1 work and is part of the evidence for Gate 2.

**[PROPOSED]** Implementation options:

- Nothing reaches the knowledge base without a named reviewer and a cited source. Decided in AD-12.
- Live knowledge updates stay limited to explanations and audit; see P5 (§10.2), which is still open.

### Workstream D — Real-time inference and dashboard updates

**[ROADMAP]** (§4.D)

- Serve the selected validated PPO checkpoint through a low-latency inference path.
- Cache model artifacts and reusable state safely where appropriate.
- Define stale-data behaviour and a safe fallback when the model or data service is unavailable.
- Push route status, data freshness and relevant state changes to the frontend through WebSockets or another suitable real-time channel.
- Display when a value is live, delayed, simulated, manually entered or unavailable.

**[APPROVED]** (`docs/STAGE1F_RESULTS.md`, `docs/PHASE2_STATUS.md`) Phase 1's findings stand. PPO is **not** shown to beat the liquidity-aware waterfall on reward, and the trained policy is **not** liquidity-aware on its own; the inference-time capacity projection is what makes it capacity-aware.

**[APPROVED]** (milestone 3.5, D-3, D-10, D-15, F-3, F-5)

- The real-time path runs on the Phase 2 engine pool.
- It runs the baselines (`waterfall`, `cheapest_feasible`) from the start. `ppo_projected` is added only when Gate 1 passes.
- Routing stays simulation-based.
- Express terminates the authenticated browser update channel. WebSocket or SSE is chosen in AD-7.
- Provisional targets: event-to-display p95 ≤ 1 s and reconnect p95 ≤ 5 s, finalized in AD-8.

**[PROPOSED]** Implementation options:

- Extend the existing Phase 2 provenance labelling to the live case rather than adding a parallel scheme. Decided in AD-4.
- Fallback order when the data service fails: the last known good value, labelled stale with its age shown; then a synthetic snapshot, labelled synthetic; then refuse to route rather than route on unlabelled data. Decided in AD-9. Refusal does not apply to observation outages, which never block simulation-based routing (owner decision AD6-Q2).

### Workstream E — Production hardening

**[ROADMAP]** (§4.E) Plan and implement, as appropriate:

- Secure secrets and credential management.
- Authentication, authorization and API rate limits.
- Encryption in transit and at rest where applicable.
- Audit trails for input data, model version, routing request, allocation and response.
- Monitoring, logs, traces, health checks and alerts.
- Retries, timeouts, circuit breakers, idempotency and graceful degradation.
- Deployment configuration, container orchestration, backup and recovery.
- Performance and load testing.

**[APPROVED]** Deferred to Phase 3 by Phase 2:

| Source | Deferred item |
|---|---|
| `PHASE2_ARCHITECTURE.md` D10 | Phase 2 authentication must not be deployed beyond a developer's machine or a private Compose network. |
| `PHASE2_ARCHITECTURE.md` §8.1 | Phase 3 replaces dev authentication with a real identity provider (for example OIDC) and removes dev mode. |
| `PHASE2_ARCHITECTURE.md` §8.3 accepted risk | `sessionStorage` token exposure is accepted for local development only. Phase 3 must use an identity provider, httpOnly cookies and a strict CSP. |
| `PHASE2_STATUS.md` | Development authentication: bearer tokens from a git-ignored `dev-tokens.json` of SHA-256 hashes, for a container on host loopback. |

**[APPROVED]** (D-6, milestone 3.2) The authentication replacement is complete before anything is reachable outside the private development environment.

**[APPROVED]** (F-6) Development is local Docker first. The deployment design targets a controlled, single-host, containerized pilot, with no external exposure before Gate 4. No specific host has been chosen; deployment belongs to milestone 3.7.

**[PROPOSED]** An append-only audit trail keyed by request id, recording input provenance, model version, checkpoint hash, allocation and response, which extends the Phase 2 persistence model rather than adding a new store. Decided in AD-11. No migration is written until it is approved.

---

## 4. Prerequisites and Phase 1 restrictions

### 4.1 Prerequisites

1. **[ROADMAP]** (preamble, §6, §8) Each phase and major architectural decision is planned and approved before implementation. For each open decision, document the problem, alternatives, evidence, trade-offs, risks and approval.
2. **[ROADMAP]** (§4) Phase 3 evolves the Phase 2 application. **[APPROVED]** (D-11, D-14) Code milestones begin after Phase 2 sign-off; the integration sign-off is now recorded.
3. **[ROADMAP]** (§4.C) A reliable Stage 1E Cognee integration before Phase 3 updates the knowledge layer: Gate 2.
4. **[ROADMAP]** (§4.D) The selected validated PPO checkpoint before it is served. **[APPROVED]** (arch §11.1) The owner approves the checkpoint: Gate 1.
5. **[ROADMAP]** (§4.A) Sources that are available, licensed and appropriate: Gate 3.

### 4.2 Unresolved Phase 1 research items: capability-specific restrictions

**[ROADMAP]** (§2) Six Major Phase 1 research items remain open. The roadmap does not make them Phase 3 prerequisites.

**[APPROVED]** (D-8) None of them blocks Phase 3 as a whole. Each restricts the specific capabilities or claims it affects, and the restriction stays until the item is resolved through its own approved Phase 1 change.

| Open Phase 1 item | Restricted capability or claim | Permitted meanwhile | Lifted by |
|---|---|---|---|
| **Reward accounting** hides never-requested amounts, inflating reward by up to 0.036 under liquidity shortage | No live display, ranking or alert based on the environment's reward or unrouted figures. Any reward shown uses Stage 1F's amount-based accounting and is labelled as such. | Completion, executed and unrouted amounts, fees and latency per route | An approved reward-accounting change |
| **Reward weights** are λ = 1.0 placeholders; rankings change with them | No single-score "best route" or "optimal" language, and no policy ranking by composite score. Any composite score shown is labelled "placeholder weights". | Component metrics side by side, as in Phase 2's comparison view | Calibrated, approved weights |
| **No independent out-of-time data** (all data ends 2025-09-30) | No claim that routing quality holds under current or live conditions. Live observations are **not** engine inputs (D-9, D-15). Routing output is labelled as research output; no production reliance. | Ingesting, storing, streaming and displaying live observations as labelled context beside simulation-based routing results | Extended data, an approved out-of-time evaluation, and an approved engine change mapping live data to engine inputs |
| **Learned capacity awareness**: PPO barely responds to liquidity; raw PPO completed 15.6% under a cheapest-venue outage against 96.5% projected | Raw PPO is never served (D-10). `ppo_projected` is served only after Gate 1, labelled experimental, and never as the default. No claim that PPO is liquidity-aware or beats the waterfall. | Baselines on the real-time path; `waterfall` stays the default | The owner formally adopting the projection as part of the policy, or approved retraining with new evidence |
| **Realistic stress**: scenarios are uniform multipliers | No claim that routing is resilient to real market shocks; stress results are described as uniform multipliers. | Phase 2 scenarios, labelled as uniform multipliers. Engineering SLOs (latency, availability) are unaffected. | Calibrated, historically grounded scenarios |
| **Stage 1E knowledge content**: the base holds one assumed fact | Knowledge-layer updates (Gate 2). Explanations must not present the knowledge base as populated regulatory content. | Quarantine store and review queue built and tested with synthetic announcements; announcements from a Gate 3-approved provider held in quarantine | Gate 2 |

---

## 5. Decision gates

**[APPROVED]** (D-2 to D-6, D-16 to D-18) Four gates, each protecting **one capability**. A gate blocks its capability in every environment. It does not block other work, and it does not block Phase 3 as a whole. **The project owner is the accountable approver for all four**, after technical review by the relevant team members. **None has passed.**

| Gate | Blocks | Does **not** block | State |
|---|---|---|---|
| **1 — PPO approval** | Activating `ppo_projected` on any served path: enabling it, mounting a checkpoint for it, or showing its results on a live dashboard | The real-time path itself; the baselines; dashboard work; offline Phase 1 evaluation | **Not passed.** `approved_checkpoints.json` is empty, no checkpoint is mounted, `ppoProjected` reports `enabled: false` |
| **2 — Cognee readiness** | Writes to the knowledge layer (the deterministic knowledge base or the Cognee store) from any Phase 3 pipeline | Ingesting announcements into a quarantine store; building the review queue; explanations from existing content | **Not passed.** Infrastructure is complete; real cited content and retrieval-quality measurement are deferred |
| **3 — Provider approval** (per provider) | Ingesting that provider's data in any environment, **including recorded samples or fixtures taken from it** (D-17) | Other approved providers; synthetic events; adapter and pipeline development | **Not passed for any provider.** None has been evaluated |
| **4 — Production security** | Exposing any component beyond the private development environment, **including shared staging hosts, LAN access, tunnels and public demo URLs** (D-16) | Development, testing, load testing and recovery drills inside the private development environment | **Not passed.** Phase 2 authentication is development-only (A-1) |

**[APPROVED]** (A-1, D-16) The **private development environment** is a developer's machine, with services on host loopback or a private Compose network. Anything else needs Gate 4. That explicitly includes a shared staging host, access from a LAN, a tunnel, a public demo URL, and any cloud or remote host.

**[APPROVED]** (D-19) Technical reviewers for each gate. The roles are those of `PHASE2_ARCHITECTURE.md` §3; the project owner also holds the Dev A role.

| Gate | Technical reviewers | What they review |
|---|---|---|
| 1 | Dev A; Dev C | Checkpoint identity, hash and registry entry, and its Stage 1F results; UI wording and labels for `ppo_projected` |
| 2 | Dev A; Dev B | Stage 1E rules and retrieval-quality evidence; review-queue persistence and provenance fields |
| 3 | Dev A (owner of the ingestion component, F-2); Dev B | Interface type (streaming or polled), rate limits and outage behaviour; storage, retention and redistribution limits. The licence and terms decision is the project owner's. |
| 4 | Dev B; Dev C; Dev D | Identity provider, authorization, rate limits and audit trail; httpOnly cookies and CSP; secrets, deployment, backup and recovery |

**[APPROVED]** (D-20) When the accountable approver is also the lead of the work under review (for example Dev A for Gate 1), at least one other team member reviews it before the decision.

**[APPROVED]** Each gate decision is recorded in writing, with its evidence and any waiver (exit criterion 10). Evidence templates are produced in AD-13.

### Gate 1 — PPO approval

- **[APPROVED]** (arch §11.1) The owner approves which checkpoint, if any, `ppo_projected` uses. The candidates are the six Stage 1F multi-seed checkpoints.
- **Evidence:** the checkpoint identity and hash; its Stage 1F results; confirmation that the served artifact is `ppo_projected`, not raw PPO (D-10); the wording the UI may use about it (§4.2).
- **[ROADMAP] Material open item:** whether the projection is formally adopted as part of the policy is an open Phase 1 item. Gate 1 can pass with `ppo_projected` labelled experimental while that stays open.

### Gate 2 — Cognee readiness

- **[ROADMAP]** (§4.C) "Where Stage 1E establishes a reliable Cognee integration."
- **[APPROVED]** The A-4 rules, the cap-sync test, and no feasibility effect from dated or corridor-scoped facts without an approved environment change.
- **Evidence:** a knowledge base populated with real, cited facts (a Phase 1 item); a retrieval-quality measurement, since none exists; the review-queue design (AD-12); and a written decision on P5.
- **[APPROVED] 6 December 2026: Gate 2 is APPROVED**, under **D-26**, on `docs/PHASE1_GATE2_DECISION_RECORD.md` v1.3 (commit `5d8af33`), accepting limitations **L-1 to L-9** (**C-3.5 PARTLY MET**, **D-20 NOT satisfied**). **It authorizes no implementation** (its **O-2**): **no automatic knowledge write exists or may be built**, and any knowledge write needs **its own authorization**. Lines elsewhere in this document that treat Gate 2 as closed are read as "**no knowledge write is authorized**".

### Gate 3 — Provider approval (per provider)

- **[ROADMAP]** (§4.A, §6) Sources must be available, licensed and appropriate. Which providers qualify, and whether ScrapeGraphAI suits them, are open decisions.
- **Evidence, per provider:** a licence or terms permitting this use, including storage and display; whether it offers a genuine streaming interface or must be polled; rate limits and cost; reliability and outage history; retention and redistribution limits. Scraping permissibility is decided **per site**.
- **[APPROVED]** (D-17) Recorded samples and fixtures from a provider count as ingestion and need this gate.
- **[ROADMAP] Hard boundary:** no live FX or news source may be presented as bridge liquidity or congestion telemetry.

### Gate 4 — Production security

- **[ROADMAP]** (§4.E) and **[APPROVED]** (A-1, A-2, D-16).
- **Evidence:**
  - milestone 3.2 complete: identity provider integrated, dev mode removed, httpOnly cookies, strict CSP, and secrets management with nothing in source control;
  - authorization and rate limits tested;
  - encryption in transit;
  - the audit trail covering input data, model version, request, allocation and response;
  - monitoring and alerting working;
  - backup and recovery exercised.

  All of it is gathered inside the private development environment, then reviewed before first exposure.

---

## 6. Local streaming development before the gates pass

**[APPROVED]** (D-7) Phase 3 does not wait for Gates 1–4 to build the streaming path. It may be developed and tested **in the private development environment, with synthetic test events.** Two conditions remain:

- the AD-1 component view (D-22) and the code milestone's own required 3.1 deliverables (F-1) are approved;
- for streaming, the mechanism decision (AD-3) is recorded (the D-24 slice excepted, §2.2.2), because the roadmap forbids choosing a mechanism before its requirements exist (§4.B).

Milestone 3.0 (complete) and the Phase 2 integration sign-off (D-14) are already satisfied. Any measurement spike done to inform 3.1 is disposable and is not merged as the mechanism.

**Permitted before the gates:**

- The adapter contract and a **synthetic source adapter** with a deterministic, seeded event generator (AD-12).
- The event pipeline on the chosen mechanism: validation, normalization, duplicates, late events, outages, staleness, idempotency and replay, exercised by synthetic fault injection.
- The real-time push channel and dashboard updates, including the live / delayed / simulated / manually entered / unavailable labels.
- Simulation-based routing with the baselines (`waterfall`, `cheapest_feasible`) through the Phase 2 engine pool, in Phase 2's existing state modes.
- The knowledge quarantine store and review queue, using synthetic announcements.
- Monitoring, tracing, alerting, load tests and recovery drills.

**Not permitted until the named gate passes:**

| Capability | Gate |
|---|---|
| Ingesting any data from a real provider, **including recorded samples** (D-17) | Gate 3, for that provider |
| Enabling `ppo_projected` or mounting a checkpoint for it | Gate 1 |
| Writing to the knowledge layer from a Phase 3 pipeline | Gate 2 |
| Making any component reachable outside the private development environment, including shared staging, LAN, tunnels and public demo URLs (D-16) | Gate 4 |

**Labelling and reporting rules:**

- Synthetic events carry `provenance_class: synthetic` and `transport: synthetic`, are displayed as **simulated**, and are stored so that they can never be mistaken for observed data.
- Synthetic events are never used to train, tune or select a policy.
- Status documents describe this work as **"streaming pipeline exercised with synthetic events only; no live source integrated."** Words such as "live", "real-time data" or "integrated with <provider>" are not used until that provider has passed Gate 3 and its live exit (3.3-L) is met. Even then, routing is described as simulation-based (D-15).
- Completing a milestone with synthetic events does **not** satisfy official exit criterion 1 (§8).

---

## 7. Milestones

**[APPROVED]** Milestones 3.0–3.7, their dependencies and the synthetic/live exit split. The roadmap itself gives five workstreams (A–E) without sequencing. No milestone waits for all four gates, and a milestone can reach a **synthetic exit (S)** before its **live exit (L)**.

### 7.1 Milestone table

**[APPROVED]** (D-22) Every code milestone, 3.2 to 3.7, also depends on the approved **AD-1 component view**, in addition to its "Depends on" entry below.

| Milestone | Content | Depends on | Before its gate (private env, synthetic) | Gate-blocked capability | Exit |
|---|---|---|---|---|---|
| **3.0 — Scope approval and gate register** | Owner accepts the scope. Records the pilot framing, the gate definitions, the gate approver, the §4.2 restrictions and the private-environment boundary. | — | Documents only | — | **Complete.** v0.3 accepted on 24 November 2026 as the decision record. |
| **3.1 — Architecture and requirements** | The 3.1 architecture deliverables (§7.3). | 3.0 | Documents only | — | AD-1 to AD-13 approved or explicitly deferred; mechanism recorded as a roadmap §6 decision. **Begun:** F-1 to F-6 decided; the AD-1 component view v0.5, AD-4 v0.2 and AD-6 v0.2 are approved for the D-24 slice only (§2.2.3). **On 26 November 2026** the §4 placement was **confirmed** (AD-1 Part 2 v0.7) and **AD-4's extension to 3.3, AD-5, AD-12 and AD-8's synthetic rows** were approved (§2.2.4), so **D-22's component-view condition is satisfied** and **F-1's three documents for milestone 3.3 are approved**. **On 27 November 2026 AD4P2-Q2 was granted for 3.3-A only** (§2.2.5), closing the 3.3-A record's last open clause. **Still open for 3.1's exit:** AD-2, AD-3, AD-4 Part 2, AD-6 Part 2, AD-7, AD-9, AD-10, AD-11, AD-13 and **AD-8 as a whole** (§12 items 4 to 6). |
| **3.2 — Security baseline** | Identity provider, dev mode removed, httpOnly cookies, strict CSP, secrets management, authorization and rate limits. | 3.1 (AD-10), Phase 2 sign-off (D-14) | All of it | None: it **produces** Gate 4 evidence | 3.2 complete; Gate 4 evidence assembled with 3.7's private-env items. **Authorized and implemented under D-27** (2 December 2026); **NOT complete** — six of seven content items are satisfied and **"dev mode removed" is outstanding**, because D-27 §3 preserved `AUTH_MODE=dev`. The exit also needs **3.7's private-env items**, and 3.7 has not started. Evidence and classification: §2.2.6 |
| **3.3 — First live adapter** | Adapter contract implemented; synthetic adapter; then one approved provider end to end with the full envelope, outage and stale handling. Polling is labelled as polling. | 3.1 (AD-4, AD-5, AD-12), D-14 | Contract, synthetic adapter, outage and stale handling | That provider's ingestion — Gate 3 | **S:** synthetic adapter feeding the envelope, faults handled. **REACHED — granted by the owner on 3 December 2026**, on the evidence in `docs/PHASE3_33S_EXIT.md` and subject to its two conditions, both checked. A-4 is exercised through an **in-process seam: simulated, not against a real connection**, and that record §4 carries the outstanding live-transport set (TLS, DNS, socket reset, redirect following, A-9 T-5 egress) forward. **It passes no gate and starts no milestone; 3.4 stays unauthorized.** **L:** one Gate 3-approved source live and labelled, outages handled, bridge state still simulated |
| **3.4 — Event distribution** | Workstream B on the approved mechanism: validation, normalization, duplicates, late events, idempotency, replay, downstream publication. | 3.1 (AD-2, AD-3), 3.3-S | All of it | None of its own. Real events flow only from a source that has passed 3.3-L. | **S:** replay and fault handling shown with synthetic events, observed and simulated state kept distinct. **REACHED — granted by the owner on 3 December 2026**, on the evidence in `docs/PHASE3_34S_EXIT.md` and the passing CI at `9eb5a57`, with that record's limitations **L-1 to L-7** part of the grant. Delivery is **at-least-once with an idempotent effect**, never exactly-once; a full spool **refuses** new events and counts the pre-acceptance loss (**S-2**); observed and simulated state is kept distinct **by query, not by privilege** (**S-5**, Part C unapplied, **no real observed-data access**); **no capacity or latency evidence exists** (T6 uninstrumented, exit criterion 9 unmet) and the **full Compose overlay with the handoff on was not run**. **It passes no gate and starts no milestone; 3.5 stays unauthorized** (that record §8). **L:** the same with 3.3-L traffic |
| **3.5 — Real-time inference and dashboard** | Real-time path on the Phase 2 engine pool, with routing kept simulation-based (D-15); stale-data behaviour; fallback; push updates; per-value provenance labels. | 3.4-S, 3.1 (AD-6 to AD-9) | Baselines, push channel, labels, fallback | `ppo_projected` activation — Gate 1. Exposure — Gate 4. | **S:** latency budget met and fallback exercised on synthetic events, with every displayed value labelled. **REACHED — granted by the owner on 4 December 2026**, on the evidence in `docs/PHASE3_35S_EXIT.md` and the passing CI at `ae8dd95` (all four workflows green; `phase3-observations` 12/12 on a successful rerun), with that record's **§6 non-claims** part of the grant. The AD-8 §3.1, §3.2 and §3.4 segment budgets are **measured** (T1→T6 p95 478.7 ms of ≤ 1000 ms; T5→T6 p95 0.9 ms; reconnect-to-render p95 1031.1 ms of ≤ 5000 ms) and T6 is instrumented behind a harness-only flag, so **E-3 / gap 1a is closed** — but **official exit criterion 9 stays UNMET**: no load test exists, AD-8 §6.2's **20/s sustained and 100 burst** envelope has never been driven, and **§6.2.1's escalation is untouched**. **No capacity evidence, no real network fault**; displayed-context capture happens **only while a dashboard is open**, and both `CONTEXT_CLAIMS` and `OBSERVATIONS_ROUTE_STATUS` are **off by default**. One **additive** migration and one `GRANT INSERT` on `ContextClaim` are **authorized and disclosed**. **It passes no gate and starts no milestone; 3.6 stays unauthorized** (that record §9). **L:** the same on 3.4-L, plus `ppo_projected` if Gate 1 has passed |
| **3.6 — Knowledge updates** | Quarantine store, review queue, validated announcement and holiday updates. ScrapeGraphAI evaluated here, if approved. | 3.4-S, 3.1 (AD-12); Phase 1 knowledge population for Gate 2 | Quarantine, review queue, extraction validation on synthetic announcements | Each source's ingestion — Gate 3. Knowledge-layer writes — Gate 2. | **S:** the review flow works end to end on synthetic items, with no automatic write. **REACHED — granted by the owner on 4 December 2026**, on the evidence in `docs/PHASE3_36S_EXIT.md` and the passing CI at `77b65a8` (all four workflows green on **attempt 1**; `phase3-observations` 12/12), with that record's **§6 non-claims** and **§7 limitations L-1 to L-8** part of the grant, and with migration `20261204200000` — which widens the `SecurityEvent` action CHECK — **explicitly ratified**. The flow runs end to end through real Nginx with the backend on **`cbdc_app`** (49 checks), the three tables are append-only **by privilege** (43/43 live checks), **P-5 is the review audit and no Phase 2 `AuditLog` row is written** (**D-7**), and a review mutation is **atomic with its security event**, rolling back to 503 on a logging failure (**D-6 option (i)**; AD10-D14 option (c) preserved as the future design). **No knowledge is written: Gate 2 stays CLOSED**, ScrapeGraphAI and C-13 stay unapproved, and no provider, credential, transport or egress is involved. **Official exit criterion 9 stays UNMET** and there is **no capacity or latency evidence** for these routes. **It passes no gate and starts no milestone; 3.7 stays unauthorized** (that record §11). **L:** reviewed, cited updates carrying source, timestamp, confidence and validation status; nothing unverified affects routing |
| **3.7 — Production operations** | The rest of Workstream E: monitoring, tracing, alerts, circuit breakers, graceful degradation, deployment, orchestration, backup, recovery, load testing. **3.7-S is REACHED (5 December 2026)**: criterion 9 is MET on `phase3-load.yml`'s first dispatch, the drills R-1 to R-7 are recorded, and `docs/PHASE3_37S_EXIT.md` v1.1 carries the limitations — **L-A2**, **P-12**, **AD11-D5**, **L-N3**. **3.7-L is NOT authorized** and needs an authorization of its own; **S6 TLS/HSTS is its deliverable**. | 3.2; operates what 3.3–3.6 deliver | Everything inside the private env, including recovery drills and load tests | Any **exposure** beyond the private env — Gate 4 (**D-6**, **D-16**). Private live-transport work is **not** a Gate 4 matter; it needs 3.7-L's own authorization | Official exit criterion 5 met and documented for the exposed pilot. **Carried limitation, recorded 4 December 2026 by owner decision:** the Phase 3.6-S review routes (`/api/rt/v1/review/*`) were verified end to end on the **`AUTH_MODE=dev` bearer-token** Compose stack with the backend on **`cbdc_app`** (`docs/PHASE3_36S_EXIT.md` **L-4**), **not** on the **OIDC session-cookie** path. The privilege split, the Nginx route and the role check are the same code either way, but the **OIDC review-session path is untested** and exercising it belongs to 3.7 |

### 7.2 Dependency graph

```text
Phase 2 integration sign-off — recorded (D-14)
                       │  (needed before code milestones 3.2–3.7,
                       │   with the approved AD-1 component view, D-22)
                       v
3.0 Scope & gate register ──> 3.1 Architecture ──┬──> 3.2 Security baseline ────────────┐
                                                 │                                      │
                                                 ├──> 3.3-S ──> 3.4-S ──┬──> 3.5-S      ├──> Gate 4 ──> exposure
                                                 │                      └──> 3.6-S      │    (pilot users)
                                                 └──> 3.7 private-env items ────────────┘

Gate 3 (provider X) ──> 3.3-L for X ──> 3.4-L ──> 3.5-L / 3.6-L      (live observations from X only)
Gate 1 ───────────────────────────────> ppo_projected in 3.5          (baselines need no gate)
Gate 2 ───────────────────────────────> knowledge-layer writes in 3.6
```

Rationale:

- **3.0 → 3.1 → everything:** nothing is built before the scope and architecture are approved (roadmap preamble, §8).
- **AD-1 component view → 3.2–3.7:** no code starts before the components and trust boundaries it belongs to are approved (D-22).
- **3.1 → 3.4:** the roadmap forbids choosing a mechanism before its requirements exist (§4.B).
- **3.3-S → 3.4:** the distribution layer needs a producer; the synthetic adapter is enough.
- **3.4 → 3.5, 3.6:** both consume distributed events.
- **3.2 and the 3.7 private-env items → Gate 4:** exposure order matters more than feature order.
- **3.6 is last to reach its live exit:** it needs both Gate 3 and Gate 2, and Gate 2 needs Phase 1 knowledge population.

**[APPROVED]** (F-1, D-22) A code milestone may start once the AD-1 component view and *its own* required 3.1 deliverables are approved, subject to its other dependencies and to the gates. It does not wait for all of 3.1 to exit.

### 7.3 Milestone 3.1 architecture deliverables

**[APPROVED]** (milestone 3.1) The deliverable list below. All are documents or schemas. No code, broker installation, Compose change or database migration is part of 3.1. **[APPROVED]** (D-21, F-1 to F-6) The leads and the first decisions; the sequencing is in `docs/PHASE3_MILESTONE_3_1_PLAN.md`.

| # | Deliverable | Content | Feeds |
|---|---|---|---|
| AD-1 | **Phase 3 architecture document** | A context and component view extending `PHASE2_ARCHITECTURE.md`: where the separate Python ingestion component (F-2), event distribution, the observation store and the Express-terminated update channel (F-3) sit; trust boundaries; what stays on the private network; how Phase 2 services are reused, not duplicated. The **component view** is approved first and is required before any code milestone (D-22) and the D-24 slice (**v0.5 approved 25 November 2026 for the D-24 slice only**: `docs/PHASE3_AD1_COMPONENT_VIEW.md`; its §4 placement of later components is not confirmed, so no milestone 3.2–3.7 is authorized); the final version follows the other ADs | All |
| AD-2 | **Streaming requirements** | Throughput, ordering, replay window, durability and operational burden, with estimated event rates per source category | 3.4 |
| AD-3 | **Streaming mechanism decision record** | Alternatives (for example a PostgreSQL queue with LISTEN/NOTIFY, or a dedicated broker), evidence, trade-offs, risks; the choice made **from** AD-2. Closes roadmap §6's broker decision. | 3.4 |
| AD-4 | **Event envelope and provenance schema** (**v0.2 approved 25 November 2026 for the D-24 slice only**; §11.2 open) | Envelope fields; schema versioning; the Phase 1 provenance classes and how they map to display labels (live, delayed, simulated, manually entered, unavailable); synthetic-marking rules | 3.3–3.6 |
| AD-5 | **Source adapter contract** | Transports (websocket, poll, scheduled, manual, synthetic), lifecycle, backoff, outage and staleness semantics, idempotency key | 3.3 |
| AD-6 | **Live-data-to-engine boundary** (**v0.2 approved 25 November 2026 for the D-24 slice only**, subject to D-25: B-4 unresolved, for AD-10; §9.2 open) | Records D-9 and D-15: every observed field is display or context only. Explains why (the engine's date limit, non-overridable cost and risk under A-6, simulated bridge state) and what approved engine change would be needed to go further. | 3.5 |
| AD-7 | **Real-time channel contract** | The channel Express terminates (F-3): WebSocket or SSE choice; message schemas; versioning; authentication on the channel; reconnect and resync. An extension alongside API contract v0.4, which it does not modify. | 3.5 |
| AD-8 | **Non-functional budgets** | Finalizes F-5's provisional targets (event-to-display p95 ≤ 1 s, reconnect p95 ≤ 5 s, synthetic stale after three expected intervals), defines their measurement points, and adds provider-specific freshness thresholds, the remaining latency budgets and an availability target for the single-host pilot (F-6) | 3.5, 3.7 |
| AD-9 | **Fallback and degradation spec** | The fallback order; when routing is refused; how stale, simulated or missing values are shown | 3.5 |
| AD-10 | **Threat model and exposure plan** | For local Docker development and the single-host pilot (F-6): trust boundaries, identity provider options, secrets management, channel authentication, rate limits, encryption in transit; the Gate 4 evidence checklist | 3.2, Gate 4 |
| AD-11 | **Audit trail and persistence proposal** | A data-model extension for an append-only audit trail and for observation storage. It is a proposal: no migration until approved. | 3.2, 3.7 |
| AD-12 | **Synthetic event harness and review-queue spec** | Seeded generator, fault injection (duplicates, late events, gaps, outages, malformed events), labelling, the rule that it uses no provider data before Gate 3; the quarantine and human-review flow for Workstream C | 3.3, 3.4, 3.6 |
| AD-13 | **Test strategy and gate evidence templates** | Contract, replay and fault-injection tests; how Phase 1 and Phase 2 suites stay untouched; one evidence template per gate | All gates |

---

## 8. Exit criteria

### 8.1 Official Phase 3 exit criteria

**[ROADMAP]** (§4), unchanged:

1. Approved live sources are integrated with documented limitations and provenance.
2. Data freshness, source outages, stale values and invalid events are handled explicitly.
3. Streaming updates reach the application and dashboard reliably.
4. Model inference is observable, versioned and has a documented fallback path.
5. Security, auditing, monitoring and deployment procedures are tested and documented.
6. The system makes no unsupported claim that simulated bridge state is real telemetry.

### 8.2 Additional exit criteria

**[APPROVED]** (24 November 2026)

7. Every value presented to a user carries a provenance and freshness label: live, delayed, simulated, manually entered or unavailable.
8. No user-facing claim exceeds the Phase 1 evidence or breaks a §4.2 restriction.
9. The latency budget (AD-8) is a recorded number, and load tests measure against it.
10. Each gate has a written decision record, including any waiver and its rationale.
11. Criterion 1 is met only by providers that have passed Gate 3 and reached 3.3-L. Synthetic exits (S) do not count, and status documents say which exit each milestone has reached.
12. The pilot boundary (§1.2) holds: no movement of funds, no settlement, and no connection to a real CBDC ledger, bridge or payment system.

---

## 9. Dependencies and boundaries

### 9.1 Inbound

**[ROADMAP] / [APPROVED]**

- **Phase 1 artifacts:** the validated checkpoints and their preprocessing and normalization assets; baseline tag `phase1-complete` (`bc9905e`), read-only for later phases.
- **Phase 2 platform:** merged to `main` in PR #14 (`28da68f`). It comprises the FastAPI inference service, Express application API, Prisma/PostgreSQL persistence, React/Vite dashboard, engine pool, and API contract v0.4 with its error codes.
- **Stage 1E:** `StaticMemoryProvider` and the deterministic knowledge base as the only feasibility authority; `src/memory/cognee_adapter.py` and `src/memory/explanation_audit.py` for explanations and audit only, never imported from `src/envs`, `src/training` or `src/models`.
- **External:** licensed data providers; an identity provider; the chosen streaming mechanism; a deployment target.

### 9.2 Outbound boundaries

**[ROADMAP]**

- Phase 3 must not alter Phase 1 model or reward semantics, nor present simulated values as observed measurements.
- Phase 3 must not make legal or compliance decisions from unverified extracted text; such decisions need authoritative sources and human oversight.
- Unavailable bridge-state fields stay simulated, manually supplied or explicitly flagged as assumptions.
- AMM-style slippage is an optional **Phase 1** simulator extension, not Phase 3 work.

**[PROPOSED]** Phase 3 does not retrain, re-tune or reselect policies, and it does not modify API contract v0.4 in place. New real-time interfaces are added alongside it (AD-7).

---

## 10. Unresolved decisions

### 10.1 Documented open decisions

**[ROADMAP]** (§6), future design decisions, not approved requirements:

| # | Decision | Workstream | Where it is handled |
|---|---|---|---|
| 1 | Which live FX/news/economic providers are usable, licensed, reliable and technically accessible | A | Gate 3, per provider. FX rates are the first candidate category (F-4); no provider is approved. |
| 2 | Whether ScrapeGraphAI is suitable for the chosen ingestion sources | A, C | Gate 3, per site; evaluated in 3.6 |
| 3 | Which message broker or streaming platform is appropriate | B | 3.1, AD-2 and AD-3 |
| 4 | Deployment target, cloud architecture, database operations and production service-level objectives | E | Target class decided (F-6): a controlled, single-host, containerized pilot. The host, database operations and SLOs are still open: AD-8, AD-10; milestone 3.7. |
| 5 | The exact Cognee graph schema, storage backend, retrieval strategy, and how semantic context is provided to PPO | C | Gate 2. A-4 still forbids knowledge as a PPO input. |
| 6 | Whether a Graph Attention Network or another graph-embedding approach is justified; it must be evaluated, not assumed | — | Not Phase 3 work |

**[ROADMAP]** (§6) For each: document the problem, alternatives, evidence, trade-offs, risks and approval before implementation. The FastAPI/Express split is already decided (A-7) and is not reopened.

### 10.2 Questions raised by this scope

| # | Question | Status |
|---|---|---|
| P1 | Which artifact is served? | **Partly answered (A-3):** `ppo_projected`. **Open:** which checkpoint (Gate 1), and whether the projection is formally adopted (Phase 1 item). |
| P2 | What is the numeric latency budget? | **Provisionally answered (F-5):** event-to-display p95 ≤ 1 s, reconnect p95 ≤ 5 s. Final budgets and provider-specific freshness are set in AD-8 (D-12). |
| P3 | Should the Phase 1 open items gate Phase 3? | **Answered (D-8):** no; they are capability-specific restrictions. |
| P4 | Pilot or production deployment? | **Answered (D-1):** a production-oriented research pilot. |
| P5 | Does any live knowledge update ever affect feasibility? | **Open.** Proposed default: no. Anything else needs a separately approved environment change. Required for Gate 2. |
| P6 | Is scraping permitted for each site? | **Open**, decided per site under Gate 3. |
| P7 | What may the dashboard claim? | **Answered (D-8, D-15, exit criterion 8).** |
| P8 | Do code milestones wait for Phase 2 sign-off? | **Answered (D-11, D-14):** yes. The integration sign-off is recorded. |
| P9 | Where does the private development environment end? | **Answered (D-16).** |
| P10 | Do recorded samples from a provider count as ingestion? | **Answered (D-17):** yes. |

---

## 11. Non-goals

**[ROADMAP]**

- Implementing any Phase 3 component before its decisions are approved.
- Treating the roadmap, or this scope, as authorization to build beyond the milestone and gate rules.
- AMM-style slippage, which belongs to Phase 1 as an optional simulator extension.
- Changing Stage 1A–1F semantics or Phase 1 reward and execution mechanics.
- Any claim of real-world effectiveness from simulator results.

**[APPROVED]** (D-1, D-9, D-15)

- Real-money operation: movement of funds, settlement, payment messages, or connection to real CBDC, bridge or payment systems.
- Compliance determinations made by the system.
- Feeding live observations into the engine without an approved engine change, or describing routing as "live routing".

**[PROPOSED]**

- Replacing the Phase 2 engine pool, API contract or persistence model, unless a measured requirement forces it.
- Building a second inference path alongside Phase 2's.

---

## 12. Approvals: recorded and remaining

**Recorded (project owner, 24 November 2026):**

- D-1 to D-24;
- F-1 to F-6;
- the four capability-specific gates;
- milestones 3.0–3.7;
- exit criteria 7–12;
- acceptance of v0.3 as the milestone 3.0 decision record.

**Recorded (project owner, 26 November 2026):**

- the **extension of AD-4 v0.2's approval beyond the D-24 slice to cover milestone 3.3**, which satisfies the **AD-4** part of **F-1** for milestone 3.3 (§7.1 row 3.3). **No AD-4 text change is authorized**, **AD4P2-Q1 stays unapproved**, and the **C-1 `event_id` derivation is unchanged**. It extends **no other deliverable**: the AD-1 component view's §4 placement (**D-22**), **AD-5** and **AD-12** are still not approved for milestone 3.3, so **F-1 and D-22 are not yet satisfied and no code milestone may begin**. **It passes no gate; all four capability gates remain closed.**

**Recorded (project owner, 25 November 2026):**

- D-25;
- the AD-1 component view **v0.5**, AD-4 **v0.2** and AD-6 **v0.2**, **for the D-24 slice only** (§2.2.3), which authorizes that slice's implementation and nothing else.

**Recorded (project owner, 26 November 2026) — the 3.3-A authorization:**

- **the AD-1 component view's §4 placement confirmed** (AD-1 Part 2 **v0.7**), satisfying **D-22's component-view condition** for milestones 3.2–3.7, with **AD1P2-Q7 deferred**;
- **AD-5 approved** (**v0.8**), with **AD5-Q1 to Q11** decided, **Q7 as provisional** and **Q11(b) deferred**;
- **AD-12 approved** (**v0.4**), **Part A only** — **Part B and the §3.3 load modes deferred**;
- **AD-8 partially approved**, the **synthetic rows only** (**v0.8, partial**), deciding **AD8-Q6**;
- **the bounded 3.3-A scope, exclusions and acceptance criteria approved** (`PHASE3_33A_AUTHORIZATION.md` **v1.0**), **except criterion 8's third clause**, then `[PENDING: AD4P2-Q2]`.

**Recorded (project owner, 27 November 2026):**

- **AD4P2-Q2 granted for Phase 3.3-A only** (§2.2.5; `PHASE3_33A_AUTHORIZATION.md` **v1.1**), which authorizes **criterion 8's third clause** within that scope. **AD-4 Part 2 is not approved as a document**, **AD4P2-Q1 and Q3 to Q7 stay undecided**, the **C-1 derivation is unchanged**, and the decision extends to **no later milestone**.

Full text and bounds: **§2.2.4**. **No gate passes, all four capability gates remain CLOSED, the D-24 slice is unchanged, no milestone 3.2–3.7 is authorized, and no implementation has been authorized to begin.** *(Dated pointer, 3 December 2026: **D-27 authorized milestone 3.2's security foundation** on 2 December 2026 and it is implemented though **not complete**, §2.2.6. The rest of this statement stands.)*

**Recorded (project owner, 3 December 2026) — the consolidated milestone 3.1 architecture approval:**

- **AD-4 Part 2** (v0.3), **AD-2**, **AD-10** (v0.3), **AD-11**, **AD-3**, **AD-7**, **AD-8 as a whole**,
  **AD-6 Part 2** (a design decision only, **not enforced**), **AD-9**, **AD-12 Part B** and **AD-13**,
  approved as documents in that dependency order, together with the policy decisions **P-1 to P-11** and
  the confirmation of **§2.4**'s three remaining `[PROPOSED]` blocks. Full text and bounds:
  **§2.2.7** and `docs/PHASE3_3_1_APPROVAL_PACKAGE.md` §11. **Subject to three conditions:** provider
  retention conflicts need separate Gate 3 approval and **R-9 is never silently weakened**; **manual
  observations stay DISABLED** and a waiver is **never independent confirmation**, with
  `confirmed: false` **not implemented**; and **all deferrals, unmet evidence and unresolved independent
  reviews are preserved**. **It authorizes no code, migration, privilege change, role, schema, trigger,
  network change, deployment, PR or merge, starts no milestone, and passes no gate.**

**Recorded (project owner, 2–3 December 2026):**

- **D-26** solo development mode, and the narrow AD-10 authorization for the **3.2-S1** security-header slice;
- **D-27**, the narrow AD-10 authorization for the **rest of milestone 3.2** — authentication, sessions, secrets, request guards and CSP enforcement — with corrections **C1 to C4** and remedies **R1 to R9**;
- **`PHASE3_AD11_PART_A.md`** (P-7 and P-8 only) and **`PHASE2_API_CONTRACT_V05.md`**, as prerequisites of that implementation;
- the two bounded exceptions **E-1** (column-scoped `engineResponse` UPDATE) and **E-2** (the 60 r/m, burst 20 authentication throttle), 3 December 2026.

**AD-10 stays DRAFT v0.2 and AD-11 stays DRAFT as documents.** Milestone 3.2 is authorized and implemented but **not complete** (§2.2.6). **No gate passes; all four capability gates remain CLOSED**, and the **external security review Gate 4 requires is not obtained and cannot be self-approved** (D-26 §1.1).

**Remaining during milestone 3.1:**

1. ~~Confirm the AD-1 component view **§4 placement of later components** (D-22)~~ — **DONE**, 26 November 2026 (§2.2.4 item 2). Each milestone still needs its own F-1 deliverables and its gates.
2. ~~**Approve AD-5 and AD-12** for milestone 3.3 (F-1, §7.1 row 3.3)~~ — **DONE**, 26 November 2026 (§2.2.4 items 3 and 4), together with AD-4's extension. **F-1's three documents for milestone 3.3 are now approved, with the deferrals §2.2.4 names.** The 3.3-S **exit** is still not reached: **A-4** fault injection is not exercised.
3. ~~**Decide AD4P2-Q2**, or strike the clause that rests on it — the one open prerequisite of the 3.3-A scope~~ — **DONE**, 27 November 2026: **granted for Phase 3.3-A only** (§2.2.5; `PHASE3_33A_AUTHORIZATION.md` v1.1 §13.3). **It approves no part of AD-4 Part 2** and extends no further, so item 4 stays open.
4. ~~**Approve AD-4 Part 2**, or explicitly defer it~~ — **DONE**, 3 December 2026 (§2.2.7): **APPROVED as v0.3** with AD4P2-Q1 to Q7 decided, AD4P2-Q1 in principle for a future generator version only and the **C-1 residual risk still OPEN**. Original text:  it is a DRAFT with **no technical review**, and **AD4P2-Q1 and Q3 to Q7 are undecided** — **Q2 is decided for Phase 3.3-A only** and grants the document nothing. **Still open.**
5. ~~**Approve AD-8 as a whole**, or defer it~~ — **DONE**, 3 December 2026 (§2.2.7): **APPROVED as a whole**, AD8-Q1 to Q5 and Q7 to Q10 decided. **AD8-Q4 and Q8 are settled, and moot under AD2-D3's lower envelope.** **Official exit criterion 9 remains UNMET: the budget is recorded, no load test exists, and T6 is not instrumented.** Original text:  only the synthetic rows are approved, so **F-5's targets stay provisional and official exit criterion 9 is unmet**. **AD8-Q4 and Q8 must be settled before milestone 3.4.** **Still open.**
6. ~~Approve the remaining AD-1 to AD-13 as they are delivered~~ — **DONE**, 3 December 2026 (§2.2.7): **AD-2, AD-3, AD-6 Part 2, AD-7, AD-9, AD-10, AD-11 and AD-13 are APPROVED as documents**, with AD-6 Part 2 approved **as a design decision only and NOT enforced**, and with every deferral and evidence requirement preserved. Original text: **AD-2, AD-3, AD-6 Part 2, AD-7, AD-9, AD-10, AD-11 and AD-13 are still unapproved or unwritten**. These include the streaming mechanism (AD-3), the WebSocket or SSE choice (AD-7), and the final budgets and measurement points (AD-8). **The final AD-1 is a wave-4 deliverable and is not written** (AD-1 Part 2 §13).
7. ~~Confirm or reject the items still [PROPOSED] (§2.4)~~ — **DONE**, 3 December 2026 (§2.2.7): all three §2.4 blocks **confirmed**.
8. **Decide the last milestone 3.2 content item: dev-mode removal.** **Partly addressed**, 3 December 2026: **D-28** (`docs/PHASE3_D28_OIDC_ONLY_AUTHORIZATION.md`) makes the pilot oidc-only and makes dev auth fail closed behind an explicit opt-in, while preserving the Phase 2 / D-24 regression path. The pilot overlay is **verified** to render oidc-only and to refuse dev auth (D-28 §5.1), and the `authMode` health defect is fixed through the scoped contract amendment **v0.5 §9**. **Still open:** whether that narrower outcome **is** the §7.1 item, or whether it requires deleting the dev path outright (D-28 §4, §6 item 1). **3.2 cannot be called complete** until that is decided, and **3.7 depends on 3.2** (§2.2.6). This remains the next actionable Target B item.
9. ~~**Approve AD-8 as a whole and AD-11**, or defer them~~ — **DONE**, 3 December 2026 (§2.2.7): both **APPROVED**, and **AD-13** with them. This makes **3.7 startable on 3.2's content readiness**; 3.7 is **not started and not authorized to start**, and **criterion 9's load tests still do not exist**. Original text:  per §7.3's Feeds column these are the 3.1 deliverables that **milestone 3.7** needs, and 3.7 is the only milestone whose other dependency (3.2) is close to met. **AD-13** is separate: it supplies the per-gate evidence templates required by exit criterion 10 (§5), not a 3.7 dependency.

**Later, at each gate** (the project owner approves; none has passed):

- **Gate 1:** checkpoint approval for `ppo_projected` (arch §11.1).
- **Gate 2:** Phase 1 knowledge population, retrieval-quality evidence, and the decision on P5.
- **Gate 3:** each provider and each scraped site.
- **Gate 4:** the security evidence pack, before first exposure.
