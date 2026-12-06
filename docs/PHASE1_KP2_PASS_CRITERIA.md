# KP-2 — measurable pass criteria, fixed BEFORE any measurement

**Status: `[PASS CRITERIA — written before the work was run]`. v1.0,
6 December 2026.** Branch `feature/phase1-kp1-knowledge`. Prepared under
**D-26**: **no independent human review exists, and D-20 is NOT satisfied.**

These criteria are committed **in the same push as the work they judge**, and
they were written **before** the retrieval changes were measured. That ordering
is the point: a threshold chosen after seeing a number is not a criterion.

**Gate 2 is NOT approved by meeting these.** They close KP-1's limitations
**L-1 to L-9** as far as they can be closed; the gate is the owner's own record.

## C-1 Facts and provenance

| # | Criterion | Pass when |
|---|---|---|
| **C-1.1** | Every `informational` fact is read from its **primary issuer's own document** | every such fact's `source` carries issuer, document id, dates, clause, URL and retrieval date; asserted by test |
| **C-1.2** | No fact asserts a value that was not read verbatim | a value that could not be read is **absent**, and its absence is recorded in `notes` |
| **C-1.3** | `verified: true` only on a `real_*` provenance tag | `parse_fact` rejects otherwise (already enforced); asserted by test |
| **C-1.4** | Corridor coverage is **reported, not claimed** | a test lists which project corridors have no fact, and the count is recorded in the results document |

## C-2 Feasibility and PPO independence (the P5 proof)

| # | Criterion | Pass when |
|---|---|---|
| **C-2.1** | **No informational fact changes any feasibility decision** | `check_transaction` is **identical** between the populated base and the same base stripped of informational facts, over the full grid, **0 differences** |
| **C-2.2** | **No informational fact is ever decisive** | `explain()`'s `decisive_fact_ids` never intersects the informational set, over the same grid |
| **C-2.3** | **Knowledge is not a PPO input** | no module under `src/envs`, `src/training` or `src/models` imports `knowledge`, `provider`, `cognee_adapter` or `explanation_audit`; asserted by a source-level test |
| **C-2.4** | **The frozen cap is unchanged** | 500000.0, global, undated, `project_assumption`, `verified: false`; and the generator's cap still equals it |

## C-3 Retrieval quality

**The query set is split into a `dev` half and a `heldout` half before any
tuning. Thresholds are tuned on `dev` only; `heldout` is measured once and
reported whatever it says.**

| # | Criterion | Pass when |
|---|---|---|
| **C-3.1** | **Groundedness** | **1.0** on both halves. A cited `fact_id` absent from the base is a fabrication and fails outright |
| **C-3.2** | **precision@1** | **>= 0.90** on `heldout` |
| **C-3.3** | **recall@3** | **>= 0.90** on `heldout` |
| **C-3.4** | **Abstention accuracy** | **>= 0.80** on `heldout` — the KP-1 lexical floor scored **0.6**, so this is the criterion that demands an actual improvement |
| **C-3.5** | **No tuning on `heldout`** | the split is committed, the dev/heldout assignment is in the query file, and the retriever has no parameter fitted on `heldout` |

## C-4 Cognee adapter, against the held-out benchmark

| # | Criterion | Pass when |
|---|---|---|
| **C-4.1** | The adapter is measured on the **same held-out queries**, with its result recorded whatever it is | a live run artefact exists under `outputs/memory_eval/`, or the attempt and its failure are recorded |
| **C-4.2** | **Groundedness 1.0** | the adapter never cites a `fact_id` outside the base; `unknown_fact_ids` is empty throughout |
| **C-4.3** | The comparison against the lexical floor is **reported, not required to favour Cognee** | if it loses, that is the finding |

## C-5 Freshness

| # | Criterion | Pass when |
|---|---|---|
| **C-5.1** | A **read-only** freshness check exists and writes nothing to the knowledge base | asserted by test; the checker has no write path |
| **C-5.2** | Every fact carries a **review policy** | a `source_checked_on` date and a `review_interval_days`; a fact without one is **reported as a finding** |
| **C-5.3** | A fact past its review interval **fails the check** | exit code non-zero, naming the fact |
| **C-5.4** | The check **never** silently passes when it cannot verify | an unreachable source is `UNKNOWN`, never `OK` |

## C-6 Process

| # | Criterion | Pass when |
|---|---|---|
| **C-6.1** | **Phase 3 T-7 protections are preserved** | no T-7 exception is widened, and this work stays on the Phase 1 branch |
| **C-6.2** | The Phase 1 suite passes | `python -m pytest tests/` green, with the count recorded |
| **C-6.3** | **No measurement is presented as independent review** | **D-20 is NOT satisfied** and is reported as a remaining blocker |
