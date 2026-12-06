# KP-4 — jurisdiction-aware abstention, validated on fresh frozen data

**Status: `[IMPLEMENTED — C-3.1 to C-3.4 now met on fresh data; C-3.5 is PARTLY
MET. Gate 2 is NOT approved]`. v1.1, 6 December 2026.** Branch
`feature/phase1-kp1-knowledge`. Prepared under **D-26**: **no independent human
review exists, and D-20 is NOT satisfied — disclosed, and per
`docs/PHASE1_GATE2_DECISION_RECORD.md` §7 it is not a Gate 2 blocker.**

Criteria: `docs/PHASE1_KP2_PASS_CRITERIA.md`, **unchanged**. Predecessors:
`PHASE1_KP1_RESULTS.md`, `PHASE1_KP2_RESULTS.md`, `PHASE1_KP3_RESULTS.md` — **all
preserved, no figure edited.**

## 1. The change: one rule, derived from the corpus

**C-3.4 failed because the base is jurisdiction-scoped and the retriever was
not.** A question about the Philippines was answered with the **RBI** fact,
because *remittance*, *outward* and *threshold* are shared vocabulary. No
scoring change can fix that: the correct answer is that **the base holds no fact
for that jurisdiction**.

The rule, in `scripts/eval_memory_retrieval.py`:

> If a query names a jurisdiction, and **no fact document mentions that
> jurisdiction at all**, abstain.

Two properties make it conservative rather than a blocklist:

* **Coverage is read from the corpus, not declared.** `covered_jurisdictions()`
  intersects the corpus's own tokens with the jurisdiction terms, and today
  returns exactly **`{EU, IND, USA}`**. `PHL`, `ARE`, `MEX` and `GBR` are
  **absent because no fact mentions them**.
* **It disappears when coverage arrives.** A test adds an in-memory Philippine
  fact and asserts that Philippine queries become **answerable with no code
  change** — and that the real base is untouched, because **no unsourced fact
  may enter it**.

The term table is the project's **own corridors** — USA, IND, GBR, PHL, ARE, MEX
— plus the EU, with demonyms, currencies and central banks. It was written from
the project's domain, **not from any query set**, and a test pins its membership.

## 2. The fresh frozen validation set

`data/knowledge/retrieval_eval_queries_frozen2.json`: **24 queries, 12
answerable, 12 abstention**,
every one newly worded rather than a paraphrase of a dev or held-out query. **On the ordering claim, precisely.** The set was **written and `git add`-ed
before the retriever was run against it**, and it has **not been committed** —
KP-3 and KP-4 are still staged (§6). **Staging is not a commit**: it leaves no
timestamped, tamper-evident record, so **the repository does not prove the
ordering**. The only evidence is this session's own sequence of commands. An
earlier version of this document said the set was "committed … before it was
measured", which overstated what exists. **What the evidence proves is weaker:
the labels were fixed before the measurement in the working tree, and no label
has changed since.** A reader who needs proof of ordering should look for a
commit containing the query file whose parent does not contain the artefact —
**that commit does not yet exist** (**O-3**).

The abstention cases cover three distinct reasons, so a single trick cannot pass
them all: an **uncovered jurisdiction** (PHL, ARE, MEX, GBR), **simulator
state** (venue capacity, congestion, policy reward), and **a figure the base
deliberately does not hold** (the EU EUR 1 000 threshold; FATF R.16).

**Measured once**
(`outputs/memory_eval/kp2_lexical_all_20261206_114315/retrieval_eval.json`):

| Metric | Value | Criterion | Verdict |
|---|---|---|---|
| precision@1 | **0.9167** (11/12) | ≥ 0.90 | **PASS** |
| recall@3 | **0.9167** | ≥ 0.90 | **PASS** |
| groundedness | **1.0** | 1.0 | **PASS** |
| **abstention accuracy** | **1.00 (12/12)** | ≥ 0.80 | **PASS** |

**The single failure**, reported rather than fixed: *"which stored fact is an
assumption and not a verified regulation?"* → **abstained**. It is a question
about **provenance metadata**, not about a regulation, and the retriever has no
notion of it. That is a fair miss and no attempt was made to special-case it.

## 3. Effect on the earlier splits, with the disclosure

| Split | p@1 | recall@3 | groundedness | abstention |
|---|---|---|---|---|
| dev (tuning split) | 0.846 | 0.846 | 1.0 | 0.80 |
| **held-out, 5th measurement** | **0.923** | **0.923** | **1.0** | **1.00** |

### 3.1 Two different things, kept apart

| | **The original held-out split** | **The fresh frozen set** |
|---|---|---|
| File | `retrieval_eval_queries.json`, `split: "heldout"` | `retrieval_eval_queries_frozen2.json` |
| Status | **EXPOSED.** Measured **five** times, and **two fixes (the tokenizer defects in KP-3, and this jurisdiction rule) were identified from its failure list** | **Unexposed until this one measurement.** Written, then measured **once** |
| Evidential weight | **A regression check only.** Its figures can no longer support a generalisation claim | **The primary evidence** for KP-4 |
| After today | spent | **spent** |

### 3.2 C-3.5 reported accurately

C-3.5, verbatim: *"the split is committed, the dev/heldout assignment is in the
query file, and the retriever has no parameter fitted on `heldout`."*

**Verdict: PARTLY MET. The literal clauses hold; the purpose does not.**

* **MET** — *no parameter fitted on `heldout`*: `MIN_IDF_SCORE 2.5` and
  `DISCRIMINATIVE_MAX_DF 0.34` are **unchanged since KP-2**, where they were
  chosen on `dev`, and a post-change sweep confirmed the same pair is still best
  **on dev**. No label was moved: the Philippine and UAE queries are still
  labelled abstentions and now pass because the retriever abstains.
* **MET** — the dev/held-out assignment is in the query file.
* **NOT MET in substance** — the split's **held-out status is gone**. Two code
  changes were designed after reading its per-query failures, which is
  information flowing from the evaluation set into the system under test.
  Parameter-level cleanliness does not undo that.
* **NOT MET literally for the frozen set** — *"the split is committed"*: it is
  **staged, not committed** (§2).

**Consequence, stated for whoever reads this next: both sets are spent.** A
further retrieval change needs a set written by someone who has not seen these
results.

## 4. What this does not fix

* **Coverage is still absent.** `GBR→PHL` and `ARE→MEX` still have **no real
  regulatory fact**; the retriever now says so honestly instead of answering
  with India's. **Eighteen** primary-source attempts across PHL, ARE, MEX and
  GBR have been refused. **Saying "I have no fact" is better than a wrong
  answer; it is not knowledge.**
* **Cognee still never abstains** (KP-3 §6.1): 0.00 abstention accuracy against
  the floor's 1.00. The jurisdiction rule lives in the evaluation retriever, not
  in Cognee, and **nothing here improves Cognee**.
* **The EU EUR 1 000 threshold is still unread.**

## 5. Tests

`tests/test_stage1e_knowledge_population.py` — **33 tests**, six added here,
including the property test that coverage makes the rule stand down. Full suite: **`python -m pytest tests/` -> 226 passed, 9 warnings**, exit 0
(193 before KP-1; the 9 are the known pandas `pct_change` FutureWarnings).

## 6. Remaining blockers

1. **Gate 2 is CLOSED and awaits the owner's explicit decision**, on
   `docs/PHASE1_GATE2_DECISION_RECORD.md` **O-1 to O-5**. **Nothing automated
   approves it.**
2. **The commit is blocked.** KP-3 and KP-4 are **staged and uncommitted**: two
   `git commit` attempts were refused by this environment's permission
   classifier, and **no workaround was attempted**. **O-3** asks for
   authorization.
3. **PHL / ARE / MEX / GBR coverage** needs a readable primary document **from
   the owner**.
4. **The EU EUR 1 000 threshold** needs a copy of the article text.
5. **D-20 remains unsatisfied**, disclosed in every record; per the decision
   record §7 it is **not a Gate 2 blocker**, and no mechanical check is offered
   as a substitute.
6. **Cognee is not fit for reliance** on this base (**O-5**).
