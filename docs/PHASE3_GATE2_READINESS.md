# Gate 2 (Cognee readiness) — readiness assessment

**Status: `[ASSESSMENT — Gate 2 is CLOSED and is not ready to be decided]`.
v1.0, 6 December 2026.** Branch `feature/phase3-target-b`. Prepared under
**D-26**: **no independent human review of this document exists, and D-20 is
NOT satisfied.**

**This document decides nothing and asks for nothing.** It measures the four
pieces of evidence `docs/PHASE3_SCOPE.md` §5 requires for Gate 2 against what
is in the repository today, so the distance to a decision is a fact rather than
an impression. **Knowledge-layer writes remain disabled**, and **no Phase 3
code writes knowledge** (`docs/PHASE3_36S_EXIT.md`: "No knowledge is written:
Gate 2 stays CLOSED").

> **Dated correction, 6 December 2026, after Gate 2 was decided.** **Gate 2 is
> APPROVED**, under **D-26**, on `docs/PHASE1_GATE2_DECISION_RECORD.md` v1.3
> (branch `feature/phase1-kp1-knowledge`, commit `5d8af33`), expressly accepting
> its limitations **L-1 to L-9**, including that **C-3.5 is PARTLY MET** and that
> **D-20 is NOT satisfied**. **Nothing else below changes, and no conclusion
> moves.** Gate 2's approval **authorizes no implementation** (its **O-2**), so
> **no knowledge write exists or may be built**, and a knowledge write still
> needs **its own authorization**. Where a line below reads "Gate 2 is CLOSED"
> as a reason, read "**no knowledge write is authorized**", which is still true.
> Historical exit and grant records are **not** rewritten: each was accurate
> when granted, and this correction applies to the forward-looking documents.

> **SUPERSEDED AS AN ASSESSMENT — dated correction, 8 December 2026.** Every
> **unmet** verdict below was measured on a **pre-KP-1 tree** and is no longer
> the state of the repository. On `main` today:
>
> | Item | This document's verdict | The state on `main` |
> |---|---|---|
> | **E2-1** real, cited facts | "the base holds exactly one fact, and it is not a real one" | **MET.** `data/knowledge/regulatory_facts.json` holds **five** entries: **four** with `verified: true`, `provenance_tag: "real_regulation"` and the non-feasibility `rule_type: "informational"`, plus the original `project_assumption` transfer cap |
> | **E2-2** retrieval-quality measurement | unmet | **MET.** `scripts/eval_memory_retrieval.py`, 22 labelled queries (precision@1 1.0, recall@3 1.0, groundedness 1.0, **abstention accuracy 0.6**, recorded as a finding and not tuned away) |
> | **E2-3** AD-12 as a document | met | **MET**, unchanged |
> | **E2-4** P5 | undecided | **DECIDED: No** — a knowledge update never affects routing feasibility, enforced structurally by the `informational` rule type, which `StaticMemoryProvider._decide` does not read |
>
> KP-1 reached `main` in PR **#44** (`528878e`); `PHASE1_KP1_RESULTS.md` is
> authoritative for the measurements and carries limitations **L-1 to L-9**.
>
> **Gate 2's verdict is not restated here.** It was **decided APPROVED on
> 6 December 2026** in `PHASE1_GATE2_DECISION_RECORD.md` **v1.3**, which is the
> only document that decides it. **This assessment decides nothing, reapproves
> nothing, and should be read as history.** Its **O-2** still holds: the
> approval authorized no implementation, and the knowledge write that did happen
> was authorized separately, by the 3.6-L authorization
> (`PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` v3.0).

## 1. What Gate 2 governs, exactly

`PHASE3_SCOPE.md` §5 **D-4**: Gate 2 blocks **knowledge-layer updates only**.
It does not block the streaming path, the review queue, or any milestone's
synthetic work. Line 669 of the scope: "Writing to the knowledge layer from a
Phase 3 pipeline → Gate 2."

What is therefore **not** waiting on Gate 2: everything 3.6-S built. The
quarantine store, the review queue and the decision flow are **approved and
reached** on synthetic items, precisely because a review decision writes **no
knowledge** — it writes a P-5 record and a superseding event, and says so in
its own effect string.

## 2. The four evidence items, measured

| # | Scope §5 requirement | State today | Measured how |
|---|---|---|---|
| **E2-1** | "a knowledge base populated with real, cited facts (a Phase 1 item)" | **NOT MET. The base holds exactly one fact, and it is not a real one.** `data/knowledge/regulatory_facts.json` contains **1** entry, `global_max_single_transfer_usd`, with `verified: false`, `provenance_tag: "project_assumption"` and a `source` field that reads *"Frozen project constraint previously hard-coded in src/memory/cognee_layer.py … **Not a real regulation.**"* **Real, cited facts: zero.** | Parsed the file on 6 December 2026 |
| **E2-2** | "a retrieval-quality measurement, since none exists" | **NOT MET.** `docs/STAGE1E_MEMORY.md` records a **live smoke test, 7 of 7**, which proves the integration runs and that retrieval was grounded to the one `fact_id`. That is a functional check on a one-fact base, **not a quality measurement**, and the document lists measuring retrieval quality as **deferred** | Read `STAGE1E_MEMORY.md`; no measurement artefact exists under `outputs/` |
| **E2-3** | "the review-queue design (AD-12)" | **MET, as a document.** AD-12 Part A **v0.4** and **Part B** are approved (3 December 2026), with the policy decisions P-1 to P-11. **One clause inside it is still `[OPEN]`**: §6.2's release of a quarantined `fx_rate` | `PHASE3_SCOPE.md` §2.2.7 and the 3.6-S records |
| **E2-4** | "a written decision on P5" | **NOT MET. P5 is open.** `PHASE3_SCOPE.md` §10.2 **P5** — *"Does any live knowledge update ever affect feasibility?"* — reads **"Open. Proposed default: no. Anything else needs a separately approved environment change. Required for Gate 2."* A proposed default is not a decision | Read the scope's open-questions table |

**Three of four are unmet, and E2-1 is the one that cannot be closed by Phase 3
work at all** — it is Stage 1E content population, Major Phase 1, deferred by
`CLAUDE.md`'s own research status ("**Deferred:** real knowledge population,
and measuring retrieval quality").

## 3. The dependency that decides the order

`PHASE3_SCOPE.md` line 726: **"3.6 is last to reach its live exit: it needs
both Gate 3 and Gate 2, and Gate 2 needs Phase 1 knowledge population."**

So the shortest honest path to Gate 2 is **not** a Phase 3 milestone:

1. **E2-1** — populate the knowledge base with real, cited facts. Phase 1 work,
   bounded by Stage 1E's own rule: *"New facts need a real, cited source.
   `verified: true` is only for checked `real_*` sources."* Needs its own
   authorization and a source decision; **it is not started.**
2. **E2-2** — measure retrieval quality against that base. Impossible to make
   meaningful on one fact, so it follows E2-1.
3. **E2-4** — the owner writes the P5 decision. **Available now**, and the only
   item needing neither code nor data. The proposed default (**no live
   knowledge update ever affects feasibility**) is consistent with every
   approved record, including Stage 1E's rule that feasibility comes only from
   the deterministic knowledge base through `StaticMemoryProvider`.
4. **E2-3** — close AD-12 §6.2's `fx_rate` release clause, or record that
   Gate 2 does not require it.

## 4. What is NOT evidence for Gate 2

* **The 3.6-S review flow.** It is approved and reached, and it writes no
  knowledge. It demonstrates the *design*, which is E2-3, and nothing else.
* **The 3.3-L / 3.4-L / 3.5-L observation path.** It carries `fx_rate` values
  to a dashboard. No part of it touches the knowledge layer.
* **The Stage 1E smoke test.** See E2-2: a functional check, not a measurement.
* **A mechanical check of any kind.** **D-20 is not satisfied** and a mechanical
  check is not human review.

## 5. Standing constraints, unchanged

* **Gate 2 is CLOSED**, so no automatic knowledge write exists anywhere, and
  none may be built. **Gate 3** stays approved for **one source and one event
  type**. **Gates 1 and 4 are CLOSED.**
* **ScrapeGraphAI and C-13 remain unapproved**, so no extraction pipeline may be
  built toward Gate 2.
* **A-4 forbids knowledge as a PPO input**, whatever Gate 2 decides.
* **Gate 1's `ppoProjected` stays disabled**, and its **D-19 technical review
  and D-20 second-reviewer rule are still outstanding**
  (`docs/PHASE3_GATE1_REVIEW_HANDOFF.md`; **G1-8**).
