# KP-1 — knowledge population and retrieval-quality measurement: results

**Status: `[IMPLEMENTED — Gate 2 remains CLOSED]`. v1.0, 6 December 2026.**
Branch `feature/phase3-target-b`. Authorized by the owner on 6 December 2026:
**K-1, K-2, K-3 and K-6 approved as recommended**, **K-4 accepted as a
candidate only**, **K-5 pending**. Prepared under **D-26**: **no independent
human review exists, and D-20 is NOT satisfied.**

Scope record: `docs/PHASE1_KNOWLEDGE_POPULATION_PROPOSAL.md`.

> **Branch status (6 December 2026).** KP-1's code, data, tests and evaluation
> script live on **`feature/phase1-kp1-knowledge`** (commit `935b0bb`), **not** on
> `feature/phase3-target-b`. They were reverted from the Phase 3 branch under the
> owner's **Option B** of 6 December 2026: the **AD-6 T-7** protected-paths gate
> forbids a Phase 3 branch touching `src/`, `data/`, `outputs/` or `tests/`, and
> KP-1 is Phase 1 work. **No T-7 exception was widened.** This document stays here
> as the decision record; the implementation it describes is on that branch.

**What this is not.** It is **not** a Gate 2 decision and **does not open
Gate 2**. It is **not** an authorization for 3.6-L. **No automated knowledge
write exists or was built**: the knowledge base is a hand-authored file in
version control, edited by a person, exactly as Stage 1E always intended. **No
ECB request was made, no allowlist was changed, `ppoProjected` stays disabled,
Gates 1, 2 and 4 stay CLOSED**, and Gate 3 stays approved for one source and
one event type.

## 1. P5, decided

**P5 — DECIDED: No** (owner, 6 December 2026, **K-1**). A live knowledge update
**never** affects routing feasibility. Feasibility comes only from the
deterministic knowledge base read through `StaticMemoryProvider`, and any change
to that needs a separately approved environment change. Knowledge remains
**never a PPO input** (A-4).

**Gate 2's E2-4 is therefore MET.** Gate 2 itself stays CLOSED.

## 2. How P5 is enforced, and why it is structural

`src/memory/knowledge.py` previously accepted **two** rule types and
`StaticMemoryProvider._decide` acts on **both** — so any real fact added under
the old schema would have moved feasibility. The change is one line of schema:

```python
FEASIBILITY_RULE_TYPES = {"max_single_transfer_usd", "restricted_corridor"}
RULE_TYPES = FEASIBILITY_RULE_TYPES | {"informational"}
```

`_decide` is **untouched**. It selects facts by `rule_type` from the two
feasibility types, so an `informational` fact cannot cap an amount, restrict a
corridor, or become decisive — not by policy, but because nothing reads it.
`parse_fact`'s existing rule already forces `value: null` on any non-cap type,
so an informational fact carries no number in a field anything could compare.

`cognee_adapter.fact_to_document` gained a third branch: without it an
informational fact rendered as *"Transfers on the corridor … are restricted"*,
which would have put a false restriction into every explanation and every
retrieval document. It now renders *"Informational only: this fact never
affects routing feasibility."*

## 3. The facts, and what was dropped

**Three** facts were added, not the proposed five to eight. Every candidate was
read from its **primary issuer's own document**; four could not be read, and
**nothing unread was carried forward** — which is the S1 drop rule doing its
job rather than failing.

| fact_id | Issuer, citation | Content | Corridor |
|---|---|---|---|
| `rbi_lrs_annual_limit_usd_250000` | RBI, FED Master Direction No. 7/2015-16, 1 Jan 2016, updated as on 6 Sep 2024, **paragraph A.1** | **USD 2,50,000 per Financial Year (April–March)** for outward remittances by resident individuals; not available to corporates, firms, HUF or Trusts (A.1); available to all resident individuals including minors (A.3) | `IND → *` |
| `us_funds_transfer_recordkeeping_usd_3000` | **31 CFR 1010.410(e)**, 2024 CFR edition dated 2024-07-01, amendment citation 75 FR 65812 / 81 FR 76864 | Recordkeeping attaches to *"a transmittal of funds in the amount of $3,000 or more"*. The figure is in the **(e) lead-in**, not a sub-paragraph | `USA → *` |
| `eu_tfr_2023_1113_application_date` | **Regulation (EU) 2023/1113**, OJ L 150, 9.6.2023, pp. 1–39, CELEX 32023R1113, **Article 40** | *"It shall apply from 30 December 2024."* Article 39 repeals Regulation (EU) 2015/847 from that date | `* → *` |

Each `source` carries the issuer, document number, dates, the clause, the URL
read and the **retrieval date 2026-12-06**; a test asserts the URL and the date
are present. All three are `provenance_tag: "real_regulation"`,
`verified: true` — permitted only because the tag is a `real_*` one, which
`parse_fact` has always enforced.

### 3.1 What was dropped, with the reason

* **The EU EUR 1 000 payer-information threshold — dropped, and this is the
  most important line in the document.** It was the headline figure of the
  proposal's **S-A2**. EUR-Lex **truncated both** the OJ view (at character
  39,941 of 154,981) and the TXT view, before Articles 5 and 6. A summary
  attributed it to Articles 2(5)(c), 5(2), 6(2), 7(3)–(4), 14(5) and 16(2) —
  and that summary **contradicted itself**, claiming twelve occurrences while
  listing ten, and claiming verbatim reading the page content disproved. **It
  was never read, so it is not recorded.** The fact kept is the Article 40
  application date, which **was** read verbatim. The exclusion is written into
  the fact's own `notes`, so a later reader cannot mistake its absence for an
  oversight.
* **FATF Recommendation 16 (S-A3) — dropped.** `fatf-gafi.org` returned
  **HTTP 403** to the automated fetch. Nothing was read.
* **BSP MORFXT (S-A5) — dropped.** The 93-page PDF fetched (HTTP 200, ~1.42 MB)
  but returned **binary stream data with no extractable text**; the index page
  returned **404**. **This is the gap that matters most for the research**:
  GBR→PHL is the corridor every diagnosed PPO failure sits in, and it has no
  real regulatory fact.
* **UK Payment Services Regulations 2017 (an added candidate) — dropped.**
  `legislation.gov.uk` returned **HTTP 202 with an empty body**.
* **ECB TARGET closing days (S-A6) — not attempted, by instruction.** **K-5 is
  pending**, so no ECB fetch was made and the A-7 allowlist is unchanged.
* **eCFR — refused** the automated fetch (HTTP 302 to
  `unblock.federalregister.gov`); the figure came from **govinfo's** 2024 CFR
  XML instead, which is why the edition date is recorded rather than "current".

## 4. The proof that feasibility is unchanged

`tests/test_stage1e_knowledge_population.py`, **9 tests**. The central one is
differential rather than assertional: it builds a second knowledge base with
**every informational fact stripped out** and requires
`check_transaction` to agree **exactly** with the populated base across a grid
of **6 corridors × 12 amounts × 5 dates = 360 decisions**, the amounts
deliberately straddling every threshold now in the base (2 999 / 3 000 / 3 001,
249 999 / 250 000 / 250 001, 499 999.99 / 500 000 / 500 000.01) and the dates
straddling the EU application date. A second test asserts no informational
`fact_id` is ever **decisive** in `explain()` over the same grid.

The rest: `informational` is not in `FEASIBILITY_RULE_TYPES`; the frozen cap is
still the **only** feasibility fact, at 500 000.0, `project_assumption`,
`verified: false`, and 500 000.01 is still refused; every informational fact is
value-free, real-tagged, verified, URL-cited and date-cited; and an
informational fact's rendered document contains *"Informational only"* and
**not** *"are restricted"*.

Two pre-existing Stage 1E tests necessarily changed, because they asserted the
base was **unpopulated**; their intent is preserved, not weakened:

* `test_seed_knowledge_file_loads_and_is_provenance_tagged` asserted the fact
  list was **exactly** `["global_max_single_transfer_usd"]`. It now asserts the
  frozen cap is the **first** fact and all its other assertions are
  **unchanged**; the stronger "only feasibility fact" claim moved to the new
  suite, where it is asserted over `FEASIBILITY_RULE_TYPES` and is therefore
  **stricter** than a list comparison.
* `test_seed_file_contains_no_verified_or_real_regulation_facts` asserted
  **nothing** was verified or real — which KP-1 falsifies by design. It is now
  `test_only_real_sourced_facts_are_verified`: `verified` **implies** a `real_*`
  tag for every fact, and the project assumption is **still** `verified: false`.
  The invariant it was protecting — no project assumption may pose as a checked
  fact — is intact.

**No Stage 1A–1D test was touched**, and no test was removed.

## 5. Retrieval quality (Gate 2's E2-2)

`scripts/eval_memory_retrieval.py`, with the hand-labelled query set
`data/knowledge/retrieval_eval_queries.json` (v`2026-12-06.1`): **22 queries,
17 answerable and 5 whose correct answer is "no applicable fact"**. Evaluation
only; it writes nothing to the knowledge base and uses no network in its default
mode.

Measured run, `outputs/memory_eval/kp1_lexical_20261206_075230/retrieval_eval.json`
(knowledge `2026-12-06.1`, 4 facts; both the knowledge and query-set SHA-256s
are recorded in the artefact):

| Metric | Value |
|---|---|
| precision@1 | **1.0** (17/17) |
| recall@3 | **1.0** |
| groundedness | **1.0** — no answer ever cited a `fact_id` absent from the base |
| **abstention accuracy** | **0.6 — 2 of the 5 unanswerable queries were answered anyway** |

### 5.1 The finding, and why it was not tuned away

The two failures are the result worth keeping:

* *"what is the bridge liquidity on the GBR to PHL corridor?"* →
  `eu_tfr_2023_1113_application_date`, on the shared words *corridor*,
  *transfers*, *funds*.
* *"what is the Philippine outward remittance documentation threshold?"* →
  `rbi_lrs_annual_limit_usd_250000`, on *outward*, *remittance*.

A lexical retriever **over-answers on vocabulary a regulatory corpus shares
everywhere**, and the right answer to a question about bridge liquidity is
silence — bridge liquidity is **synthetic Phase 1 state and never a regulatory
fact** (the Gate 3 hard boundary says the same thing from the other side).
The threshold was **not** raised to make the number look better: it is one
hand-set global constant, declared as a `shortcut:` in the code, and moving it
after seeing the result would be tuning against the measurement.

### 5.2 What these figures do not show

The base holds **4 facts** and the query set was written by the same author who
wrote the facts, so **precision@1 = 1.0 is close to free** and the figures are a
**regression baseline for this base**, not a retrieval-quality claim about
anything. The **Cognee adapter was not measured**: the `--live` path exists
(`--live --yes`, local Ollama per `docs/STAGE1E_MEMORY.md`) and was **not run**,
so there is **no comparison against the lexical floor** and no evidence that
semantic retrieval beats it. **E2-2 is met as "a measurement exists"**, which is
what the scope asks for; it is not met as "retrieval is good".

## 6. Gate 2 after this work

| # | Requirement | Before | Now |
|---|---|---|---|
| **E2-1** | a knowledge base populated with real, cited facts | NOT MET (1 fact, `verified: false`, "Not a real regulation") | **MET in kind, thin in quantity**: 3 real, cited, verified facts — and **no GBR→PHL fact**, the project's most-studied corridor |
| **E2-2** | a retrieval-quality measurement | NOT MET | **MET**, with §5.2's limits |
| **E2-3** | the review-queue design (AD-12) | MET as a document | **Unchanged.** §6.2's `fx_rate` release stays `[OPEN]`; **K-6**: Gate 2 does not require it closed |
| **E2-4** | a written decision on P5 | NOT MET | **MET** (§1) |

**Gate 2 is still CLOSED.** All four items being met is evidence, not a
decision: opening Gate 2 needs the owner's own record, and **D-20 remains
unsatisfiable under D-26** because the owner is the sole reviewer.

## 7. Limitations — part of any later Gate 2 decision

* **L-1 — three facts, not five to eight**, and none is scoped to **GBR→PHL**
  or **ARE→MEX**. Four sources were unreadable by automated fetch (§3.1).
* **L-2 — the EU fact records an application date, not the EUR 1 000
  threshold**, which was never read verbatim and is deliberately absent.
* **L-3 — the US figure is the 2024-07-01 CFR edition.** No check was made for
  later amendments, and eCFR refused the fetch.
* **L-4 — the RBI figure was read from the issuer's HTML page**, not the
  linked PDF; no body SHA-256 was recorded for any source, because none of the
  three was fetched as a stable byte stream.
* **L-5 — no source is re-verified automatically.** A fact silently goes stale
  when the issuer amends the document; there is no freshness check and
  **building one would be a knowledge-write mechanism, which Gate 2 forbids**.
* **L-6 — Cognee was not measured** (§5.2), so the semantic path has no quality
  figure and the adapter's `--live` route is untested by this work.
* **L-7 — the query set is author-written and small**, and its 0.6 abstention
  accuracy is a real defect of the lexical floor, carried as a finding rather
  than fixed.
* **L-8 — the `informational` rule type is new**, so no code outside
  `knowledge.py` and `cognee_adapter.fact_to_document` has ever seen one in
  production use. The import boundary is unchanged: nothing in `src/envs`,
  `src/training` or `src/models` imports the adapter or the audit module.
* **L-9 — `verified: true` here means "a person read the issuer's own page on
  2026-12-06"**, not that the clause is current, nor that its legal reading is
  right. No lawyer reviewed anything.

## 8. The K-4 candidate, accepted as a candidate only

**ECB TARGET closing days** is accepted as **the** candidate for a second
Gate 3 decision (`bank_holiday`, same already-approved provider, keyless, with
the verified 2026–2027 calendar in `registry/target_closing_days.json` as an
existing ground truth). **That is all it is.** No Gate 3 decision was taken, no
source-specific terms were reviewed, **K-5 is pending**, the **A-7 allowlist is
unchanged at one host**, and **no ECB request was made by this work or is
possible from it**. **3.6-L stays unauthorized and not started**, and its
structural blocker is unchanged: Gate 3 approves `fx_rate` only, while the
review intake accepts `announcement` and `bank_holiday` only.
