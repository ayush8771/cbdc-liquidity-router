# KP-2 — results against the pre-stated pass criteria

> **Superseded in part by `docs/PHASE1_KP3_RESULTS.md` (6 December 2026).** KP-3
> fixed two tokenizer defects, after which **C-3.2 and C-3.3 PASS** on the
> held-out split (0.923 each). **C-3.4 still fails at 0.60.** The figures in §1
> and §4.2 below are **preserved as measured** and are not edited.

**Status: `[IMPLEMENTED — Gate 2 is NOT approved. Three retrieval criteria
FAILED and are reported as failures]`. v1.0, 6 December 2026.** Branch
`feature/phase1-kp1-knowledge`. Prepared under **D-26**: **no independent human
review exists, and D-20 is NOT satisfied.**

Criteria: `docs/PHASE1_KP2_PASS_CRITERIA.md`, **written and committed before the
measurements below**. Predecessor: `docs/PHASE1_KP1_RESULTS.md` (**L-1 to L-9**).

**Gate 2 is NOT approved and nothing here approves it.** **No automated
knowledge write exists or may be built.** No 3.6-L work, no PR, no merge. The
Phase 3 branch is untouched and **no T-7 exception was widened**.

## 1. Headline: what passed, what failed

| Criterion | Target | Measured | Verdict |
|---|---|---|---|
| **C-3.1** groundedness | 1.0 both splits, both retrievers | **1.0** | **PASS** |
| **C-3.2** precision@1 | ≥ 0.90 heldout | **0.846** | **FAIL** |
| **C-3.3** recall@3 | ≥ 0.90 heldout | **0.846** | **FAIL** |
| **C-3.4** abstention accuracy | ≥ 0.80 heldout | **0.60** | **FAIL** |
| **C-1, C-2, C-4, C-5, C-6** | see §3–§7 | — | **PASS**, with the stated limits |

**The three failures are reported, not fixed by retuning**, because **C-3.5**
forbids fitting anything on `heldout` and the criteria were fixed in advance.
**§4.2 shows the failures are a coverage problem, not a ranking problem**, which
is the useful result.

## 2. Facts: 3 → 5, and the four sources that stayed unreadable

`knowledge_version` **2026-12-06.2**, 5 facts: the frozen cap plus **four**
`informational`, `real_regulation`, `verified: true` facts.

**Added:** `us_currency_transaction_report_usd_10000` — **31 CFR 1010.311**,
2024 CFR edition (FDSYS date 2024-07-01), read on govinfo: a report is required
where a transaction involves *"a transaction in currency of more than $10,000"*,
the test being **strictly greater**, with the Postal Service exclusion noted. It
is deliberately distinct from `1010.410(e)`'s **$3,000** recordkeeping
threshold, and the fact's `notes` says so, because two US thresholds in one base
invite exactly that confusion.

**Still unreadable, so still absent — L-1 and L-2 are only PARTLY closed:**

| Source | Attempts today | Result |
|---|---|---|
| **EU EUR 1 000 threshold** (Articles 5(2), 6(2)) | 3 further URL forms | **HTTP 202 with empty bodies.** The `eli/…/oj/eng` form that returned 200 during KP-1 now returns an empty 202 at every offset, so the article text has **never** been read and the figure is **still absent by design** |
| **Philippines** (GBR→PHL) | Official Gazette **403**, BSP MORB **PDF > 10 MB fetch limit**, AMLC **404** | **absent** |
| **United Kingdom** | `legislation.gov.uk` HTML and `data.xml`, five URLs | **HTTP 202, empty body, every time** — systematic for that host from here. FCA Handbook returned a 13-character shell |
| **OGL v3.0 / FATF / nationalarchives** | — | unchanged from KP-1: 403 |

**Corridor coverage, measured and asserted by a test rather than claimed:**
`USA→IND` **covered**; **`GBR→PHL` and `ARE→MEX` NOT covered.** GBR→PHL is the
corridor every diagnosed PPO failure sits in, so **the most research-relevant
corridor still has no real regulatory fact.**

## 3. The P5 proof, extended to PPO (C-2)

* **C-2.1 PASS** — `check_transaction` is **identical** between the populated
  base and the same base with every informational fact stripped, across
  **6 corridors × 12 amounts × 5 dates = 360 decisions**, now including the
  amounts straddling **$10,000**.
* **C-2.2 PASS** — no informational `fact_id` is ever in
  `explain()`'s `decisive_fact_ids` over the same grid.
* **C-2.3 PASS, and this is new** — a source-level test walks every `.py` under
  `src/envs`, `src/training` and `src/models` and asserts **none** imports
  `knowledge`, `provider`, `cognee_adapter` or `explanation_audit`. **Knowledge
  cannot be a PPO input**, and that is now enforced mechanically rather than by
  the architecture note alone (**A-4**).
* **C-2.4 PASS** — the frozen cap is 500000.0, global, undated,
  `project_assumption`, `verified: false`, and still **equal to the generator's
  `MAX_REGULATORY_TRANSFER_USD`**, which a test now asserts directly.

## 4. Retrieval (C-3)

### 4.1 What changed, and the one defect found on the way

The KP-1 floor counted matched tokens, so vocabulary a regulatory corpus shares
everywhere scored as well as a real match. Three changes, **all chosen on the
`dev` split only**:

1. **IDF weighting**, so a token in every document is worth almost nothing.
2. **A discriminative requirement**: at least one matched token must appear in
   ≤ **0.34** of the corpus. A query matching only common words has evidence for
   no particular fact, and silence is the honest answer.
3. **An out-of-domain gate**, which is a **domain rule, not a tuned parameter**:
   liquidity, congestion, venue, bridge, fee, latency, slippage, allocation,
   routing, reward, PPO and waterfall are **synthetic Phase 1 simulator state
   and never regulatory facts** — the same boundary Gate 3 states from the
   provider side. Such a query is refused **before** scoring.

**Defect found and fixed:** `fact_to_document` rendered **every** informational
fact's `rule` line as the *same constant string*, so two informational facts
were nearly indistinguishable to any retriever and to any explanation. It now
carries the fact's own first sentence. KP-1 introduced that line; it was wrong.

**Parameters:** `MIN_IDF_SCORE 2.5`, `DISCRIMINATIVE_MAX_DF 0.34`, selected on
`dev` by the pre-stated rule (groundedness, then abstention, then precision).
Dev, **re-measured at those exact shipped values** after review finding 2
(`outputs/memory_eval/kp2_lexical_dev_20261206_101648/`): p@1 **0.769**,
recall@3 **0.846**, groundedness **1.0**, abstention **0.80**. The earlier dev
artefact (`…_100326`) was taken at `1.6` and is **superseded but kept**.

### 4.2 The held-out measurement, taken once

`outputs/memory_eval/kp2_lexical_heldout_20261206_100431/retrieval_eval.json` —
18 queries, 13 answerable, 5 abstention:

| Metric | Value |
|---|---|
| precision@1 | **0.846** (11/13) |
| recall@3 | **0.846** |
| groundedness | **1.0** |
| abstention accuracy | **0.60** (3/5) |

**The four failures, named:**

* *"which deposits and withdrawals must a bank report?"* → **abstained**. The
  discriminative threshold refused a query whose words are all common.
* *"single transfer cap of 500000 USD"* → **abstained**, likewise.
* *"what is the Philippine outward remittance documentation threshold?"* →
  the **RBI** fact.
* *"what is the UAE central bank limit on outbound remittances?"* → the **RBI**
  fact.

**Disclosure, in full.** The held-out split was measured **twice**: once before
the adversarial review (`…_heldout_20261206_100431`) and once after its fixes
(`…_heldout_20261206_101650`). **Both runs give identical figures** — 0.846,
0.846, 1.0, 0.60 — so none of the review fixes, the veto-list trim included,
moved a held-out number. Nothing was tuned on `heldout`, and the second run is
reported because hiding a second measurement would be worse than explaining it.

**The finding that matters: the two abstention failures are both questions about
jurisdictions the base has no fact for**, and they were attracted to the only
remittance-limit fact in it. That is **L-1, the unreadable sources**, showing up
as a retrieval number — **not a ranking defect**. Adding a Philippine and a UAE
fact would very likely fix both; tuning would not, and was not attempted.

The abstention metric also has a **degenerate optimum**: a retriever that
answers nothing scores **1.0** on both groundedness and abstention. A test now
proves that and a non-degeneracy guard is asserted alongside every groundedness
assertion, so the number can never be met by silence.

## 5. The Cognee adapter (C-4) — measured in part, and the gap is the point

**C-4.1 is met only in its "record the failure" form. A live Cognee run was NOT
performed, because the `cognee` package is NOT INSTALLED** in this environment
(`ModuleNotFoundError: No module named 'cognee'`). Ollama **is** present with the
documented models (`llama3.1:8b`, `nomic-embed-text:latest`), so the obstacle is
the Python dependency, not the model host. Installing it was out of this work's
scope and would have been an unrequested dependency change.

What **was** measured: a `--cognee-mock` mode drives the **real**
`CogneeAdapter.ground()` over documents a stand-in search returns, on the same
held-out queries —
`outputs/memory_eval/kp2_cognee-mock_heldout_20261206_100507/`:

* **C-4.2 PASS** — **groundedness 1.0**, and `unknown_fact_ids` **empty
  throughout**, asserted inside the run. The adapter's text → `fact_id` mapping
  never invents a citation.
* **C-4.3** — **no semantic comparison exists.** The candidate order comes from
  the lexical index, so precision and recall in that artefact are the **lexical
  retriever's by construction** and say nothing about Cognee's retrieval
  quality. **KP-1's L-6 is therefore only half closed**: the adapter's grounding
  contract is measured; **its retrieval is not, and no claim is made that
  semantic retrieval beats the lexical floor.**

## 6. Freshness (C-5) — all four met

`scripts/check_knowledge_freshness.py`, **read-only by construction**: it
imports the loader, holds no writer and has no path that opens the knowledge
file for writing, which a test asserts by comparing the base's SHA-256,
version and every fact before and after a run.

* Every `real_*` fact now carries **`source_checked_on`** and
  **`review_interval_days`** (365). Both are **optional** schema fields, so no
  existing fact changed meaning, and `review_interval_days` is validated as a
  **positive integer** — `0`, `-1`, `2.5` and `True` are all rejected, which a
  test proves case by case.
* Today: **4 OK, 1 EXEMPT** (the project assumption cites no external document,
  so there is nothing to re-read), **exit 0**.
* `--today 2028-01-01`: **4 STALE**, **exit 1**, naming each fact and its due
  date. The check is live, not decorative.
* **C-5.4 PASS** — a fact with no policy is `NO POLICY` and **fails**. There is
  no state in which the checker prints OK for something it could not verify.

## 6.1 The adversarial review, and the eight defects it found

A red-team pass was run on the finished work **before any figure here was
final**, and it found **eight genuine defects — five of them checks or metrics
that reported well while proving little.** Every one is fixed, and every one has
a regression test. This section is the record, because a review that finds
nothing is worth less than the defects it names.

| # | Defect | Fix |
|---|---|---|
| **1 — the most serious** | **A dated `informational` fact made `CBDCLiquidityEnv` unconstructible.** `StaticMemoryProvider.legacy_constraints()` applied its undated-only guard to **every** fact, so adding an `effective_from` to an informational fact raised `NotImplementedError` out of the constructor. The P5 claim was true for *outcomes* and **false for availability**: a knowledge update that cannot change a decision could still stop **every** decision | The guard is scoped to `FEASIBILITY_RULE_TYPES`. A dated or corridor-scoped **cap or restriction** is still refused — that guard is preserved verbatim. A test sets dates on all four informational facts, asserts the environment still builds, asserts all 360 decisions are unchanged, **and** asserts a dated cap is still refused |
| **2** | **The committed dev artefact was not reproducible.** It recorded `min_idf_score: 1.6`; the shipped value is `2.5`, raised after that run, so the only measurement at the shipped value was the held-out one — which is what **C-3.5** exists to exclude | Dev was **re-measured at the shipped parameters** (§4.1). The superseded artefact is **kept, not deleted** (`kp2_lexical_dev_20261206_100326`, at 1.6), per the project's preserve-outputs rule |
| **3** | **The freshness check reported `OK` on a date it could not have verified.** A one-character year typo, `2026` → `2062`, printed `OK … due 2063-12-09` and exited 0 **for 37 years** — the exact failure its own docstring forbids | A future `source_checked_on` is **`UNKNOWN` and fails**. That also implements **C-5.4's** promised `UNKNOWN` status, which was declared and not built |
| **4** | **The `cognee-mock` groundedness of 1.0 was a tautology.** The run filtered the adapter's output down to ids it already knew, so a fabricated citation **could not reach the metric**; the only real check was a bare `assert`, which **vanishes under `python -O`** | The adapter's **own** output is fed to the metric, grounded and unknown ids together, so an invented id fails the known-id test. A mutation test feeds `fact_id: not_a_real_fact` through the real `ground()` and asserts groundedness drops to **0.0** |
| **5** | **The out-of-domain gate refused legitimate regulatory queries.** `fee`, `fees`, `routing`, `route`, `allocation(s)` and `reward` are ordinary regulatory vocabulary. Measured: *"what records must a US financial institution keep **when routing** a funds transfer?"* was silenced, while the same question without that word was answered correctly | Those tokens are **removed**; the list keeps only words denoting simulator state (`liquidity`, `congestion`, `venue`, `bridge`, `latency`, `slippage`, `ppo`, `waterfall`, `checkpoint`). A test asserts two previously-refused regulatory queries are now answered. **The held-out figures did not move** (§4.2), so the fix bought no score |
| **6** | **`groundedness` counted an abstention as grounded**, giving every silent query a free 1.0 and inflating the published figure | The denominator is now the **citing** queries, reported as `citing_query_count`. A degenerate retriever now scores `groundedness: None`, not 1.0, which its test asserts |
| **7** | **The import-boundary test was substring-based and evadable.** `from src.memory import knowledge` matched none of its six tokens, so a future PPO-side import would have passed | It is an **AST walk** over `Import` / `ImportFrom`. A mutation test proves four spellings of the violation are caught, and that the sanctioned `cognee_layer` wrapper still passes |
| **8** | The `fact_to_document` comment claimed a **retrieval** benefit that the index's own construction rules out (the token set already contains the notes) | The comment says what the change actually does — it helps a reader and an explanation — and says the earlier claim was wrong |

Two further observations from the review are **accepted and recorded rather
than fixed**: `verified: true` is enforced by *excluding* two provenance tags,
so a fifth tag added later would silently be allowed to claim verification; and
`EXEMPT` is matched on tag alone, so a future `project_assumption` fact that
*does* cite a document would escape the freshness check. Both are noted in the
code and belong to a future change, not this one.

## 7. Tests and process (C-6)

* `tests/test_stage1e_knowledge_population.py` — **24 tests**, up from 9, the
  last six added by the adversarial review (§6.1).
* Full Phase 1 suite, after the review fixes: **`python -m pytest tests/` →
  217 passed, 9 warnings in 158.09s**, exit 0 (193 before KP-1). The 9 warnings
  are the known pandas `pct_change` FutureWarnings from `macro_risk.py`.
* `python scripts/check_knowledge_freshness.py` → **4 OK, 1 EXEMPT, exit 0**;
  `--today 2028-01-01` → **4 STALE, exit 1**; `--today garbage` → **exit 2**. **No Stage 1A–1D test was touched** and **no test
  was removed.**
* **C-6.1 PASS** — all of this is on `feature/phase1-kp1-knowledge`. The Phase 3
  branch `feature/phase3-target-b` is **untouched**, and **no T-7 exception was
  widened**. T-7 is a Phase 3 gate measured against the Phase 2 baseline; it is
  **not** expected to pass on a Phase 1 branch that changes Phase 1 paths, and
  no attempt was made to make it do so.

## 8. Gate 2 after KP-2

| # | Requirement | State |
|---|---|---|
| **E2-1** | real, cited facts | **MET in kind.** 4 real cited facts, **5 primary sources unreadable**, and **GBR→PHL and ARE→MEX still uncovered** |
| **E2-2** | a retrieval-quality measurement | **MET**, with **three of its own criteria FAILED** (§1) and **no semantic measurement** (§5) |
| **E2-3** | the review-queue design | **MET as a document**, unchanged |
| **E2-4** | a written decision on P5 | **MET**, and now **proved mechanically for PPO too** (§3) |

**Gate 2 stays CLOSED.** All four items are met **as evidence**; the decision is
the owner's own record.

## 9. Remaining blockers

1. **D-20 — independent human review. CANNOT be completed automatically, and
   nothing in this work substitutes for it.** Under **D-26** the owner is the
   sole reviewer. A test suite, a red-team pass and a GStack review are
   **mechanical checks**, and D-26 says in terms that a mechanical check is not
   human review. **This is the one blocker no further effort of mine can close.**
2. **C-3.2, C-3.3 and C-3.4 FAILED** on the held-out split (§4.2). The honest
   remedy is **coverage** — a Philippine and a UAE fact — not retuning.
3. **Five primary sources remain unreadable** from this environment (§2),
   including the EU EUR 1 000 threshold and everything for GBR→PHL.
4. **Cognee's retrieval quality is unmeasured** (§5): the package is not
   installed.
5. **`verified: true` still means "a person read the issuer's page on
   2026-12-06"** — not that the clause is current, nor that its legal reading is
   right. **No lawyer reviewed anything** (KP-1 **L-9**, unchanged).
6. **No automated re-verification exists**, and building one would be a
   knowledge-write mechanism, which **Gate 2 forbids**. The freshness check
   reports staleness; it cannot refresh.
