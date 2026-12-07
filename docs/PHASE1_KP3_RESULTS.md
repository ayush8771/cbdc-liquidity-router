# KP-3 — closing KP-2's failed retrieval criteria, and what stayed blocked

**Status: `[IMPLEMENTED — Gate 2 is NOT approved. C-3.2 and C-3.3 now PASS;
C-3.4 still FAILS and the cause is proved]`. v1.0, 6 December 2026.** Branch
`feature/phase1-kp1-knowledge`. Prepared under **D-26**: **no independent human
review exists, and D-20 is NOT satisfied.**

Criteria: `docs/PHASE1_KP2_PASS_CRITERIA.md`, **unchanged** — no threshold was
moved, and no query label was changed. Predecessors:
`docs/PHASE1_KP1_RESULTS.md`, `docs/PHASE1_KP2_RESULTS.md` (whose measured
figures are **preserved, not edited**).

**Gate 2 is NOT approved and nothing here approves it.** No 3.6-L work, no PR,
no merge. `feature/phase3-target-b` is untouched, **no T-7 exception was
widened**, and the two uncommitted GOV.UK documents are left in place.

## 1. Held-out results, every measurement disclosed

| Run | p@1 | recall@3 | groundedness | abstention | Code state |
|---|---|---|---|---|---|
| `kp2_lexical_heldout_20261206_100431` | 0.846 | 0.846 | 1.0 | 0.60 | KP-2, before the adversarial review |
| `kp2_lexical_heldout_20261206_101650` | 0.846 | 0.846 | 1.0 | 0.60 | KP-2, after the review fixes |
| **`kp2_lexical_heldout_20261206_104358`** | **0.923** | **0.923** | **1.0** | **0.60** | KP-3, after the tokenizer fixes |
| final re-run at shipped code | **0.923** | **0.923** | **1.0** | **0.60** | this commit |

| Criterion | Target | Now | Verdict |
|---|---|---|---|
| **C-3.1** groundedness | 1.0 | **1.0** | **PASS** |
| **C-3.2** precision@1 | ≥ 0.90 | **0.923** | **PASS** (was 0.846) |
| **C-3.3** recall@3 | ≥ 0.90 | **0.923** | **PASS** (was 0.846) |
| **C-3.4** abstention | ≥ 0.80 | **0.60** | **FAIL**, cause proved in §3 |

### 1.1 The leakage risk, stated rather than glossed

**The held-out split has now been measured four times, and the defects fixed in
§2 were identified from its failure list.** That is inspection of held-out
output, and it means **this split is no longer unseen**. Three things bound the
damage, and none of them makes it untrue:

* **No parameter was tuned on it.** `MIN_IDF_SCORE 2.5` and
  `DISCRIMINATIVE_MAX_DF 0.34` are **unchanged** from KP-2, where they were
  chosen on `dev`. A sweep after the fixes showed the same pair is still best
  **on dev**, so nothing was re-selected.
* **Both fixes were validated on `dev` too**, where precision rose 0.769 →
  0.846 on the same change.
* **No label was altered.** The two queries the base cannot answer are still
  labelled as abstentions, which is why **C-3.4 still fails** instead of being
  relabelled into a pass.

**Consequence for any later work:** a genuinely unseen query set must be written
by someone other than whoever reads this, before the next retrieval claim. The
honest status of the current split is **"used four times"**, not "held out".

## 2. The two defects fixed — both tokenizer bugs, not thresholds

| # | Defect | Evidence |
|---|---|---|
| **1 — grouped numerals** | `fact_to_document` renders the cap as **"500,000.00 USD"**, which tokenised to `{"500", "000", "00"}`. The query **"single transfer cap of 500000 USD"** therefore **could not match the one fact that states it** — the number was unreachable by construction | `normalise("500,000.00 USD") == "500000 USD"`, asserted; `"3000" in tokenize("…$3,000 or more")` |
| **2 — plurals** | The 1010.311 fact says *"deposit, withdrawal"*; the query *"which **deposits** and **withdrawals** must a bank report?"* matched neither and abstained. A conservative final-`s` strip on tokens longer than three characters folds them together. It is **deliberately not a stemmer**: `usd`, `eur`, `gbp`, `business`, `status`, `analysis` are all asserted unchanged, and a real stemmer would be a dependency | `singular("deposits") == "deposit"`, and the query now ranks the 1010.311 fact first |

**A third defect was found while fixing these, in my own new code:** the
`_TRAILING_CENTS` pattern reached the file with a **literal backspace byte**
(`\x08`) where `\b` was intended, so it **never matched anything**. It is now
`(?<=\d)\.00(?![0-9])`, a test asserts `normalise("1,000.005")` is left alone,
and the tree was scanned for other stray control characters — **none**.

## 3. Why C-3.4 still fails, and why that is now a clean result

The **two** wrong abstentions on the held-out split are:

* *"what is the Philippine outward remittance documentation threshold?"* →
  the **RBI** fact;
* *"what is the UAE central bank limit on outbound remittances?"* →
  the **RBI** fact.

**Both are questions about jurisdictions the knowledge base has no fact for**,
attracted to the only remittance-limit fact in it. **Not one of the remaining
failures is a ranking defect.** C-3.4 is therefore **blocked on coverage**, and
coverage is blocked on sources:

| Source attempted today | Result |
|---|---|
| `bsp.gov.ph/Regulations/Issuances/2023/1162.pdf` | **404** |
| `amlc.gov.ph/…/the-anti-money-laundering-act-of-2001` | **404** |
| `officialgazette.gov.ph/downloads/…RA-09160…pdf` | **403** |
| `rulebook.centralbank.ae/en/rulebook/article-15-wire-transfers` | **403** |
| `centralbank.ae/media/…risks-related-to-payments.pdf` | **404** |
| `rulebook.centralbank.ae/…/cbuae-amlcft-guidelines-financial-institutions` | **403** |

With the six attempted in KP-2, that is **twelve** failed primary-source
attempts for the Philippines and the UAE. **No fact was invented to fill the
gap, and no label was moved to hide it.**

**What would close C-3.4:** the owner supplying a readable primary document for
either jurisdiction — a PDF or an HTML copy in the repository, or a URL that
serves to an automated client. One Philippine fact plus one UAE fact would very
likely take abstention accuracy from 0.60 to 1.00, since both failures are the
same cause. **That is a decision for the owner, not something I can resolve.**

## 4. Cognee (C-4) — the dependency position, corrected

**KP-2 reported this wrongly.** It said the obstacle was that the `cognee`
package is not installed, implying it could not be obtained. In fact:

* **`cognee==1.4.2` is already a pinned project dependency**, in **both**
  `requirements.txt` (line 12) and `requirements-lock.txt` (line 35). Installing
  it is **restoring the declared environment**, not an unapproved dependency
  change.
* **`pip download cognee` succeeds** from this machine, so the package is
  reachable. The earlier KP-2 conclusion rested on `curl` returning `000`, which
  reflects only that raw shell networking is unavailable here.
* **No project `venv` exists** on this machine, so the declared dependency was
  simply never installed into the interpreter running the suite.

**What was done:** `cognee==1.4.2` was installed into an **isolated scratch
virtual environment**, outside the repository, so the interpreter that runs the
Phase 1 suite is **untouched**. See §6 for the outcome.

**Why not the project interpreter:** installing Cognee's dependency tree into
the only working interpreter risks the currently-green suite (it shares pins
with `torch` and `pandas`). That is an environment decision for the owner.

## 5. Gate 2 — the approval path

`docs/PHASE1_GATE2_APPROVAL_PATH.md` sets this out from the approved text. In
short: **Gate 4 has a named precondition that only a second person can satisfy
(the external security review, D-26 §1.1). Gate 2 does not** — its evidence list
is four documents and measurements, and "independent review" is not among them.
**D-20 is a process rule which D-26 has already recorded, in advance, as not
satisfiable and not claimed.** So Gate 2 can be decided under D-26 **without
waiving anything and without calling any mechanical check a human review** —
what is required is that the decision record **says so explicitly**.

**The next step is the owner's**: a Gate 2 decision record, then the decision.
**Nothing here takes it.**

## 6.1 The first real Cognee measurement in this project — and it loses

**C-4.1 is now MET in its proper form: a live Cognee run happened.** Cognee
**1.4.2**, the pinned version, was installed into an **isolated scratch virtual
environment outside the repository**, with local **Ollama** (`llama3.1:8b`,
`nomic-embed-text:latest`, 768 dimensions) and the settings in
`docs/STAGE1E_MEMORY.md`, including `CBDC_COGNEE_DLL_DIR`. **The interpreter
that runs the Phase 1 suite was not touched, and no requirements file changed.**
The run ingested the 5-fact base and answered all 18 held-out queries.

`outputs/memory_eval/kp2_cognee_heldout_20261206_111943/`:

| Metric | **Cognee (live)** | Lexical floor | Verdict |
|---|---|---|---|
| precision@1 | **0.692** | **0.923** | **the floor wins** |
| recall@3 | **0.846** | **0.923** | the floor wins |
| groundedness | **1.0** | 1.0 | tie — Cognee cited no `fact_id` outside the base |
| **abstention accuracy** | **0.00** | 0.60 | **the floor wins outright** |

**The finding that matters: Cognee never abstains.** Its chunk retriever
returned three chunks for **every** query, including all five whose correct
answer is "no applicable fact" — among them *"what is the bridge liquidity on
the GBR to PHL corridor?"*, which is simulator state and not a regulatory fact
at all. A retriever that always answers cannot say "I have nothing", and on this
base that is the single most valuable thing a retriever can say.

**C-4.3 said this would be reported whichever way it went, and it went against
Cognee.** On a 5-fact base, with a local 8B model, **semantic retrieval does not
beat a deterministic token-overlap retriever with an abstention rule.** That is
not a claim about Cognee at scale; it is the measurement the project asked for,
on the base the project has.

**A measurement defect in my own harness, found and fixed before this figure was
recorded.** The first live run reported precision@1 **0.231**. That number was
wrong, and it was my fault: `CogneeAdapter.ground()` returns
`grounded_fact_ids` as a **sorted set**, so reading "top-1" from it measured
**the alphabet, not the retriever**. The harness now takes rank from the
per-result list, which preserves the search's own order, and the figure rose to
**0.692**. `ground()` itself — Stage 1E shipped code used for explanations and
audit — was **not changed** for the sake of a measurement. The first run's
artefact is **kept** (`…_111023`), labelled as superseded, because deleting a
measurement because it was wrong is how wrong measurements survive.

**What this does not establish:** one run, one model, one 5-fact base, one query
set, default Cognee settings, `CHUNKS` search type only, no repetition, and the
ingestion step is non-deterministic. **No tuning of Cognee was attempted.**

## 7. Tests

`python -m pytest tests/` → **220 passed, 9 warnings**, exit 0 (193 before KP-1;
the 9 are the known pandas `pct_change` FutureWarnings). The KP-2/KP-3 file is
**27 tests**. No Stage 1A-1D test was touched and no test was removed.

## 6. Remaining blockers

1. **D-20 / independent human review — unchanged and unclosable by automation.**
   Under **D-26** the owner is the sole reviewer. §5 shows this does **not**
   block Gate 2, provided the record states it; it is **not** waived here, and
   no mechanical check is offered as a substitute.
2. **C-3.4 FAILS at 0.60**, blocked on **Philippine and UAE coverage**, blocked
   in turn on **twelve** refused primary sources (§3). **Needs the owner to
   supply a document.**
3. **The EU EUR 1 000 threshold has still never been read** (EUR-Lex returns an
   empty 202 at every URL form and offset).
4. **The held-out split is no longer unseen** (§1.1). A future retrieval claim
   needs a fresh set written by someone else.
5. **Cognee's retrieval quality is now measured, and it LOSES to the lexical
   floor** (§6.1). Whether to act on that is an owner decision.
6. **`verified: true` still means "a person read the issuer's page"**, not that
   the clause is current or correctly construed. **No lawyer reviewed anything.**
