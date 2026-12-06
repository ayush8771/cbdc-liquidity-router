# Gate 2 Decision Record — Cognee readiness

**GATE 2 STATUS: APPROVED.** Decided by the **project owner on 6 December
2026**, under **D-26**, **expressly accepting limitations L-1 to L-9**,
including that **C-3.5 is PARTLY MET** and that **D-20 is NOT satisfied**.
**v1.3, 6 December 2026.**

**What the approval unlocks and what it does not.** Gate 2 blocks
**knowledge-layer updates only** (scope §5 **D-4**). The owner's **O-2**
confirms that **no implementation is authorized**: a knowledge write may not be
built without its own authorization, and **3.6-L remains blocked**. **O-4**
defers the missing jurisdiction coverage. **O-5** records that **Cognee remains
explanation-and-audit only** — Gate 2 is **not** a quality endorsement of it.
**Gates 1 and 4 stay CLOSED**; Gate 3 stays approved for one source and one
event type.

**The approval is on the stated terms, not on a clean bill.** Scope §5's four
evidence items are met and the `[APPROVED]` conditions hold, but **C-3.2, C-3.3
and C-3.4 failed when first measured** and pass only on the evidence §3
describes, **C-3.5 is PARTLY MET**, **both evaluation sets are spent**, there is
**no PHL / ARE / MEX / GBR fact**, the **EU EUR 1 000 threshold was never read**,
and **Cognee loses to the deterministic floor**. **Gate 2 is no longer CLOSED: it was decided on the terms above.** The
limitations are **part of the grant**, not footnotes to it. Branch
`feature/phase1-kp1-knowledge`; the evidence is committed (§1, §6.1), and
**the commit preserves the evidence without proving any evaluation ordering**
(§3.1).

**v1.3 records the owner's approval of 6 December 2026 and the O-1 to O-5 outcomes. v1.2 sharpened O-1 and O-3 (§8). v1.1 corrected two claims v1.0 made and should not have**: that the frozen
evaluation set was *committed* before measurement (it was **staged**, which
proves nothing), and C-3.5's verdict, which is **PARTLY MET**, not met. §3.1.

**Approved under D-26: NO INDEPENDENT HUMAN REVIEW OF THIS RECORD OR OF THE
WORK IT CITES EXISTS, AND D-20 IS NOT SATISFIED.** That is a condition of the
approval, not a caveat on it. §7.

**Standing effects after the approval:** **no knowledge write exists, and none
may be built without its own authorization** — Gate 2 passing is **not** an
implementation authorization (**O-2**); **Gates 1 and 4 stay CLOSED** and Gate 3
stays approved for **one source and one event type**; `ppoProjected` stays
**disabled**; **3.6-L stays unauthorized and not started**; no PR, no merge, no
deployment.

## 1. AD-13 §3.1 common template

| Field | Content |
|---|---|
| **Gate, capability** | **Gate 2 — Cognee readiness.** Per `PHASE3_SCOPE.md` §5 **D-4**, it blocks **knowledge-layer updates only**. It does not block the streaming path, the review queue, or any milestone's synthetic work |
| **Environment** | Not environment-scoped. Knowledge is a file in version control, read deterministically; the **private development environment** limit (D-16) is unaffected |
| **Decision** | **APPROVED, 6 December 2026**, by the project owner under D-26, on §8's terms: **O-1 approved expressly accepting L-1 to L-9**, **O-2 confirmed** (no implementation authorized; 3.6-L blocked), **O-3 authorized** (commit for durability only; see §6.1), **O-4 deferred**, **O-5 recorded** (Cognee explanation-and-audit only) |
| **Commit and artefacts** | `feature/phase1-kp1-knowledge`. KP-1 **`935b0bb`**, KP-2 **`8de648b`**, KP-3 and KP-4 **`2e090c0`** (full: `2e090c0346d6882a8eda6824a48e90023c0e5762`), committed under **O-3** on 6 December 2026 **after** this approval. Knowledge `2026-12-06.2`, SHA-256 recorded in every evaluation artefact. **Local only: not pushed** |
| **Evidence list** | §2 |
| **Not shown** | §4 |
| **Reviews** | **`review: owner (solo), no independent reviewer`.** §7 |
| **Waivers** | **None.** §7 explains why no waiver is needed, and why none is claimed |
| **Approver** | Project owner |
| **Records kept** | `docs/` and `outputs/memory_eval/`, in version control. **No secret, credential or token appears in this record or its evidence.** The live Cognee run used **local Ollama** — no hosted provider, no API key, no data leaving the machine |

## 2. The four evidence items, as measured

`PHASE3_SCOPE.md` §5, verbatim: *"**Evidence:** a knowledge base populated with
real, cited facts (a Phase 1 item); a retrieval-quality measurement, since none
exists; the review-queue design (AD-12); and a written decision on P5."*

| # | Requirement | State | Record |
|---|---|---|---|
| **E2-1** | real, cited facts | **MET in kind, thin in quantity.** **Four** real, cited, `verified: true` facts — RBI LRS ¶A.1 (USD 2,50,000 per financial year); 31 CFR 1010.410(e) ($3,000 recordkeeping); 31 CFR 1010.311 ($10,000 currency-transaction report); Regulation (EU) 2023/1113 Article 40 (applies from 30 December 2024) — each with issuer, document number, dates, clause, URL and retrieval date, plus the frozen project-assumption cap, unchanged | `PHASE1_KP1_RESULTS.md`, `PHASE1_KP2_RESULTS.md` §2 |
| **E2-2** | a retrieval-quality measurement | **MET.** A labelled query set with a dev/held-out split, a **fresh frozen validation set**, four metrics, and **a live Cognee run**. Figures in §3 | `PHASE1_KP2_RESULTS.md` §4, `PHASE1_KP3_RESULTS.md` §1 and §6.1, `PHASE1_KP4_RESULTS.md` |
| **E2-3** | the review-queue design (AD-12) | **MET as a document.** AD-12 Part A v0.4 and Part B approved 3 December 2026. §6.2's `fx_rate` release stays `[OPEN]`; **K-6** records that Gate 2 does not require it | `PHASE3_SCOPE.md` §2.2.7 |
| **E2-4** | a written decision on P5 | **MET.** **P5 — DECIDED: No**, 6 December 2026. Enforced structurally and proved: §5 | `PHASE1_KP1_RESULTS.md` §1, `PHASE1_KP2_RESULTS.md` §3 |

### 2.1 The `[APPROVED]` conditions in the same scope entry

Gate 2's entry also requires *"the A-4 rules, the cap-sync test, and no
feasibility effect from dated or corridor-scoped facts without an approved
environment change."* All three hold, and two are newly mechanical:

* **A-4, knowledge is never a PPO input** — an **AST walk** asserts no module
  under `src/envs`, `src/training` or `src/models` imports `knowledge`,
  `provider`, `cognee_adapter` or `explanation_audit`; four spellings of the
  violation are mutation-tested.
* **Cap-sync** — the knowledge cap equals the generator's
  `MAX_REGULATORY_TRANSFER_USD`, asserted directly.
* **No feasibility effect from dated or corridor-scoped facts** — the
  `legacy_constraints()` guard still **refuses** a dated or corridor-scoped
  **cap or restriction**; KP-2 narrowed it to feasibility rule types only,
  preserving that refusal while stopping a dated *informational* fact from
  breaking the environment constructor.

## 3. Retrieval quality, including what failed

**Primary evidence is the fresh frozen set** — written, then measured **once**
(24 queries, 12 answerable, 12 abstention):

| Metric | Fresh frozen set | KP-2 criterion | Verdict |
|---|---|---|---|
| precision@1 | **0.917** | ≥ 0.90 | **PASS** |
| recall@3 | **0.917** | ≥ 0.90 | **PASS** |
| groundedness | **1.0** | 1.0 | **PASS** |
| abstention accuracy | **1.00** (12/12) | ≥ 0.80 | **PASS** |

**The criteria history, which the owner should see rather than only the final
figures:**

| Stage | p@1 | recall@3 | abstention | Criteria met |
|---|---|---|---|---|
| KP-2, held-out | 0.846 | 0.846 | 0.60 | **3 of 5 FAILED** |
| KP-3, held-out (tokenizer fixes) | 0.923 | 0.923 | 0.60 | C-3.4 still **FAILED** |
| KP-4, **fresh frozen set** | **0.917** | **0.917** | **1.00** | **all met** |
| KP-4, held-out (5th measurement, disclosed) | 0.923 | 0.923 | 1.00 | all met |

**No threshold was ever lowered and no query label was ever moved.** The fixes
were: two tokenizer defects (grouped numerals, plurals) and one
**jurisdiction-aware abstention rule** derived from the corpus — if a query names
a jurisdiction no fact mentions, the retriever abstains. **Adding a Philippine
fact makes Philippine queries answerable with no code change**, which a test
proves, so the rule is data-driven and not a blocklist.

### 3.1 The two evaluation sets are not interchangeable, and C-3.5 is PARTLY MET

| | **Original held-out split** | **Fresh frozen set** |
|---|---|---|
| Status | **EXPOSED.** Measured **five** times, and **two of the three fixes above were designed after reading its per-query failures** | **Unexposed until one measurement**, then spent |
| Weight | **A regression check.** It can no longer support a generalisation claim | **The primary evidence** for KP-4 |

**C-3.5 — "the split is committed … and the retriever has no parameter fitted on
`heldout`" — is PARTLY MET:**

* **MET:** no parameter was fitted on `heldout`. `MIN_IDF_SCORE 2.5` and
  `DISCRIMINATIVE_MAX_DF 0.34` are **unchanged since KP-2**, chosen on `dev`.
  No query label was moved.
* **NOT MET in substance:** information flowed from the held-out failures into
  two code changes, so its **held-out status is gone**.
* **NOT MET literally:** the frozen set is **staged, not committed**. **Staging
  leaves no timestamped record, so the repository does not prove that the
  labels preceded the measurement** — only this session's command sequence
  does. v1.0 of this record claimed otherwise and was wrong. **Committing now
  would not fix it** (**O-3**): a later commit holds the query file and the
  artefacts together and proves nothing about their order.

**Both sets are now spent.** Any further retrieval claim needs a set written by
someone who has not seen these results. That is **L-4**, and it is a real limit
on what §3's figures can be used for.

**Live Cognee, and it loses to the deterministic floor.** Cognee **1.4.2** (the
pinned version) with local Ollama, on the held-out split: precision@1 **0.692**,
recall@3 **0.846**, groundedness **1.0**, **abstention accuracy 0.00** — against
the floor's 0.923 / 0.923 / 1.0 / 1.00. **Cognee never abstains**: it returned
chunks for every query, including all five whose correct answer is "no
applicable fact". On this base, **semantic retrieval does not beat token overlap
with an abstention rule**.

## 4. Not shown

* **No Philippine, UAE, Mexican or UK fact exists.** **Eighteen** primary-source
  attempts across those jurisdictions were refused (403, 404, empty 202, a PDF
  over the fetch limit, an unparseable PDF). **GBR→PHL — the corridor of every
  diagnosed PPO failure — still has no real regulatory fact.**
* **The EU EUR 1 000 payer-information threshold has never been read verbatim**
  and is deliberately absent; its exclusion is recorded in the fact's own notes.
* **Cognee is measured once**, one model, one 5-fact base, `CHUNKS` search only,
  default settings, non-deterministic ingestion, **no tuning attempted**.
* **Neither evaluation set is unexposed any longer** (§3.1). The held-out split
  is a **regression check**, not evidence of generalisation; the frozen set is
  the primary evidence and is **now spent**. **No ordering proof exists in the
  repository** for the frozen set, only in this session's transcript.
* **No lawyer reviewed any citation.** `verified: true` means *a person read the
  issuer's own page on 2026-12-06*.
* **No source re-verification exists.** The freshness check reports staleness;
  it cannot refresh, and building a refresher would be a knowledge-write
  mechanism that **Gate 2 itself forbids** until it passes.

## 5. P5 and the PPO boundary, as proved

**P5 — DECIDED: No.** A live knowledge update **never** affects routing
feasibility. Enforcement is structural, not procedural:

* `informational` is not in `FEASIBILITY_RULE_TYPES`, and
  `StaticMemoryProvider._decide` selects only those two types.
* `parse_fact` forces `value: null` on every non-cap type, so an informational
  fact carries no number anything could compare.
* **360 decisions** (6 corridors × 12 amounts × 5 dates) are **identical**
  between the populated base and the same base stripped of informational facts,
  and no informational `fact_id` is ever decisive in `explain()`.
* **Availability too**, after a review finding: a **dated** informational fact
  no longer raises out of the `CBDCLiquidityEnv` constructor, while a dated
  **cap** is still refused.

## 6. Limitations that would be part of the grant

**L-1** Four facts, no PHL/ARE/MEX/GBR coverage (§4). **L-2** The EU EUR 1 000
threshold absent. **L-3** Cognee measured once and **loses**; its retrieval is
not fit for reliance on this base. **L-4** **Both** evaluation sets
are spent, the held-out one **exposed** by five measurements and two fixes
derived from it (§3.1), and the frozen set's label-before-measurement ordering
is **not provable from the repository**. **L-5** `verified: true` is a reading, not
legal advice. **L-6** No automated re-verification. **L-7** Retrieval figures
are a regression baseline for a **five-fact** base, not a general claim.
**L-9** **C-3.5 is PARTLY MET, not met** (§3.1).
**L-8** **D-20 is not satisfied** (§7).

### 6.1 One procedural limitation the owner must know

**RESOLVED, and the resolution has a limit.** KP-3 and KP-4 are now committed as
**`2e090c0`** (`2e090c0346d6882a8eda6824a48e90023c0e5762`), after the owner authorized it under **O-3**. Two earlier
`git commit` attempts had been **refused by this environment's permission
classifier**, and **no attempt was made to work around that refusal**; the
commit was made only once the owner authorized it.

**What the commit does and does not establish.** It **preserves** the evidence
and gives it a citable id. It **does not** prove that the frozen evaluation
set's labels preceded the measurement: the commit holds the query file and the
artefacts **together, after the fact**, and no commit separates them. That proof
does not exist and **cannot be created now**. Treat the hash as durability, not
as ordering evidence (§3.1).

**The commit is local.** It has **not been pushed**, so the evidence exists on
one machine only.

## 7. D-20, disclosed — and why it is not a Gate 2 blocker

**D-20 is NOT satisfied. No independent human review of this record, or of the
work it cites, exists.** That is stated here because D-26 requires it, not
because it is a formality.

**Why Gate 2 can nonetheless be decided**, from the approved text:

* **D-26** records, in advance and in writing, that *"D-20's second-reviewer
  rule is not satisfiable and is not claimed"*, and that documents approved this
  way **state that no independent human review exists** — which this one does.
* **D-26 §1.1** names exactly **one** thing solo approval cannot substitute for:
  *"An **external security review** remains a genuine precondition for **Gate
  4**."* **Gate 2 has no such precondition.**
* **Gate 2's evidence list is four documents and measurements.** Independent
  review is **not among them**.

**No waiver is claimed, and none is needed.** What is **not** offered as a
substitute: the 226-test suite, the adversarial review, and the GStack review
are **mechanical checks**, and **D-26 says in terms that a mechanical check is
not human review**. Every gate and milestone decision since 3 December 2026 was
taken on this same recorded basis.

**The residual risk, plainly:** the person who wrote the facts, the query sets,
the retriever and this record is the same person approving it. The frozen set,
the mutation tests and the preserved failing figures are mitigations; they are
not independence.

## 8. Owner decisions — DECIDED 6 December 2026

All five were decided by the project owner on 6 December 2026. The
recommendation column is kept as it was put, so the record shows what was
proposed as well as what was decided.

| Ref | Decision | Recommendation as put | **Owner's decision** |
|---|---|---|---|
| **O-1** | **Approve Gate 2** on §2's evidence, **expressly accepting limitations L-1 to L-9 as part of the grant**, including that **C-3.5 is PARTLY MET and not met** (§3.1), that **both evaluation sets are spent and the held-out one is exposed**, that there is **no PHL / ARE / MEX / GBR fact**, that the **EU EUR 1 000 threshold was never read**, that **Cognee loses to the deterministic floor and never abstains**, and §7's disclosure that **D-20 is not satisfied** | **Approve, on those terms and not on a clean bill.** Scope §5's **four evidence items are met** and the `[APPROVED]` conditions hold and are mechanically asserted. **Not every acceptance criterion passed**: KP-2's **C-3.5 is PARTLY MET**, and C-3.2, C-3.3 and C-3.4 **failed when first measured** and pass now only on the evidence §3 describes. Approving Gate 2 means accepting those limits, not asserting they are absent | **APPROVED**, expressly accepting **L-1 to L-9**, including **C-3.5 PARTLY MET** and **D-20 unsatisfied** |
| **O-2** | Confirm that approving Gate 2 **authorizes no implementation** — no knowledge write may be built without its own authorization, and **3.6-L stays unauthorized** | **Confirm.** Gate 2 unlocks a *capability class*, as Gate 3 did for the ECB | **CONFIRMED.** No implementation is authorized; **3.6-L remains blocked** |
| **O-3** | **Authorize the commit** of the staged KP-3 and KP-4 work (§6.1) | **Authorize it to preserve the evidence — but it cannot repair the ordering.** A commit made now records the query file and the artefacts **together, after the fact**; it **cannot retrospectively prove that the frozen set's labels preceded the measurement**, because no commit separates them. That proof does not exist and **cannot be created later**: the only record of the ordering is this session's command sequence. Commit for durability and for a citable id; **do not read it as ordering evidence**. Two `git commit` attempts were refused by this environment's permission classifier, and **no workaround was attempted** | **AUTHORIZED.** Committed as **`2e090c0`** after the approval. **Durability only — it proves no ordering** (§3.1, §6.1) |
| **O-4** | Do you want **PHL/ARE/MEX/GBR coverage** before Gate 2, or as later work? | **Later.** It is blocked on documents only you can supply; **L-1** records the gap, and Gate 2's evidence item does not demand a corridor quota | **DEFERRED.** **L-1 stands**: no PHL / ARE / MEX / GBR fact, and GBR→PHL — the corridor of every diagnosed PPO failure — has none |
| **O-5** | Given Cognee **loses** to the deterministic floor (§3), is Cognee to be relied on at all, or is it explicitly **explanation-and-audit only**? | **Explanation and audit only**, which is what Stage 1E already says. Recording it here stops a later reader treating Gate 2 as a quality endorsement of Cognee | **RECORDED: explanation and audit only.** Gate 2 is **not** a quality endorsement of Cognee, which **never abstains** and loses to the floor (**L-3**) |
