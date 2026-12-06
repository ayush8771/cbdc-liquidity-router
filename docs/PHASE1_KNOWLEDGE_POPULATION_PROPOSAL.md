# Phase 1 knowledge population, retrieval-quality evaluation, P5, and a Gate 3 candidate

**Status: `[PROPOSAL — DECIDED 6 December 2026. See `docs/PHASE1_KP1_RESULTS.md`]`.
v1.1, 6 December 2026.** The owner approved **K-1, K-2, K-3 and K-6 as
recommended**, accepted **K-4 as a candidate only**, and left **K-5 pending**
source-specific terms and an egress review. The paragraphs below are the
proposal as put, unchanged; what was actually delivered — including the sources
that proved unreadable and were dropped — is in the results record.
> **Branch status (6 December 2026).** KP-1's code, data, tests and evaluation
> script live on **`feature/phase1-kp1-knowledge`** (commit `935b0bb`), **not** on
> `feature/phase3-target-b`. They were reverted from the Phase 3 branch under the
> owner's **Option B** of 6 December 2026: the **AD-6 T-7** protected-paths gate
> forbids a Phase 3 branch touching `src/`, `data/`, `outputs/` or `tests/`, and
> KP-1 is Phase 1 work. **No T-7 exception was widened.** This document stays here
> as the decision record; the implementation it describes is on that branch.
 Branch `feature/phase3-target-b`. Prepared under **D-26**:
**no independent human review of this document exists, and D-20 is NOT
satisfied.**

**This document writes no knowledge, fetches nothing, scrapes nothing and makes
no provider request.** No code, test, schema, flag, migration or CI change is
part of it. **Gates 1, 2 and 4 stay CLOSED**; Gate 3 stays approved for **one
source (`ecb.fx.reference`) and one event type (`fx_rate`)**; `ppoProjected`
stays **disabled**. Every threshold quoted below is a **candidate read from a
web search on 6 December 2026, not a verified fact** — verification is the
first slice of the proposed work (§3, S1), and no value may enter the knowledge
base before it.

It addresses four things the owner's brief asked for, in the order they can be
decided:

* **Part A** — candidate official sources for real, cited regulatory facts
  (Gate 2 **E2-1**).
* **Part B** — a small Phase 1 knowledge-population scope with a
  retrieval-quality evaluation (Gate 2 **E2-1** and **E2-2**).
* **Part C** — **P5 presented for decision** (Gate 2 **E2-4**). It is free, it
  needs no code and no data, and it is the only Gate 2 item the owner can close
  today.
* **Part D** — **one** candidate announcement / bank-holiday provider for a
  **new Gate 3 decision** (3.6-L blocker **B-1** / **P-1**).

---

## Part A — Candidate official sources

The selection rule is Stage 1E's own: *"New facts need a real, cited source.
`verified: true` is only for checked `real_*` sources."* Four filters were
applied: (1) the issuer is the **primary** authority, not a summary or a law
firm note; (2) the text is **publicly readable without an account**; (3) it
bears on **this project's corridors** — USD/INR, GBP/PHP, AED/MXN, and the
GBR→PHL and ARE→MEX routes; (4) a stable citation exists (document number,
date, URL).

| # | Issuer (primary) | Document | What it carries (candidate, UNVERIFIED) | Corridor relevance |
|---|---|---|---|---|
| **S-A1** | **Reserve Bank of India** | FED Master Direction No. 7/2015-16, *Liberalised Remittance Scheme*, 1 January 2016, updated as on 6 September 2024 — `rbi.org.in` id 10192 | **USD 250,000 per resident individual per financial year (April–March)**; above that needs prior RBI permission; not available to corporates, firms, HUF or trusts | USD/INR |
| **S-A2** | **European Union** (Official Journal) | **Regulation (EU) 2023/1113**, 31 May 2023, CELEX `32023R1113`, applicable from 30 December 2024 | A **EUR 1 000** threshold for verifying originator/beneficiary information on a transfer of funds, with linked transfers aggregated; Articles 5 and 6 distinguish transfers within the Union from transfers outside it. **The exact paragraph was not confirmed** | Any EUR leg; the general payer-information model |
| **S-A3** | **FATF** | *Recommendation 16* and its Interpretive Note (the wire-transfer / "travel" rule), current consolidated standards | An originator- and beneficiary-information requirement on cross-border transfers above a de-minimis threshold | The cross-corridor baseline; the reason the other three exist |
| **S-A4** | **FinCEN / eCFR** | **31 CFR 1010.410(e)** (the funds-transfer recordkeeping rule) | The **USD 3,000** recordkeeping threshold for funds transfers | Any USD leg (USD/INR, AED/MXN pricing legs) |
| **S-A5** | **Bangko Sentral ng Pilipinas** | Manual of Regulations for Foreign Exchange Transactions (MORFXT), as amended | Documentation and reporting requirements on inward and outward remittances | **GBP/PHP, GBR→PHL** — the corridor every diagnosed PPO failure sits in |
| **S-A6** | **European Central Bank** | The published **TARGET closing days** calendar | The TARGET closing days for a given year | Settlement-day feasibility; **already partly in-repo** (`registry/target_closing_days.json`, verified for 2026–2027) and therefore the one candidate with an existing ground truth |

**Deliberately excluded**, with the reason, because the exclusions are as much
of the proposal as the inclusions:

* **BIS / CPMI reports.** Descriptive and analytical, not rules. They cannot
  produce a fact with a `rule_type`.
* **Any aggregator, consultancy, vendor or news summary.** Not a primary
  issuer; fails filter (1). Several appeared high in the searches that produced
  the table above and none is cited here.
* **CBUAE and Banxico** for the ARE→MEX leg. Likely relevant, but the project's
  ARE→MEX cost baseline is already a **documented synthetic fallback**
  (`src/training/cost_baseline.py`), so a real regulatory fact there would sit
  on top of synthetic economics. Out of this scope; revisit if the corridor
  becomes real.
* **Anything requiring scraping.** **ScrapeGraphAI and C-13 are unapproved**,
  and every source above is a single document a person can read and cite by
  hand — which is why the proposed scope needs no extraction pipeline at all.

---

## Part B — Proposed scope: `KP-1`, a small, hand-cited population with a measurement

### B.1 The constraint that shapes the whole design

`src/memory/knowledge.py` line 31:

```python
RULE_TYPES = {"max_single_transfer_usd", "restricted_corridor"}
```

and `StaticMemoryProvider._decide` reads **only** those two: a
`max_single_transfer_usd` fact binds as the smallest active cap, and a
`restricted_corridor` fact blocks the corridor outright. **Every rule type the
schema accepts today is a feasibility rule.** So adding any of the Part A facts
under an existing rule type would **change routing feasibility** — which is
exactly what **P5** says must not happen, and what Stage 1E says needs an
approved environment change.

The whole proposal therefore turns on one small addition: **a non-feasibility
rule type.**

### B.2 The change, in full

| Slice | Change | Size |
|---|---|---|
| **S1 — verify** | For each Part A source actually chosen: read the primary document, record its **URL, document number, publication date, the clause or article, the retrieval date and the body SHA-256**, in the fact's `source` field. A source that cannot be read in full is **dropped, not paraphrased**. No value from §Part A is carried forward unverified | Document work only; **no code** |
| **S2 — one new rule type** | Add `informational` to `RULE_TYPES`, validated as **`value: null`** and with scope permitted to be a wildcard. `_decide` is **not touched**, so an `informational` fact is structurally incapable of blocking or capping a transaction | ~5 lines in `knowledge.py`, one assert |
| **S3 — the facts** | **5 to 8** verified facts, every one `rule_type: "informational"`, `provenance_tag: "real_primary_source"`, `verified: true` only where S1's check actually passed. `knowledge_version` bumped. **The existing `global_max_single_transfer_usd` fact is left byte-for-byte unchanged** — it is the cap the generator mirrors and a test enforces | Data only |
| **S4 — the P5 test** | One test asserting that, over the whole populated base, `check_transaction` returns **exactly** what it returns against the one-fact base, for a grid of corridors and amounts. This is P5 enforced mechanically rather than promised | One test file |
| **S5 — retrieval quality** | §B.3 | One script, one fixture |

**Not in scope**, and named so they are not quietly added later: no new
provider, no fetch, no scraping, no extraction, no dated or corridor-scoped
feasibility fact, no cap change, no PPO change, no retraining, no Phase 3 code,
no CI job, and **no knowledge write from any pipeline** (Gate 2 is CLOSED — this
is a **hand-authored data file in version control**, which is what Stage 1E
always was, and is not a Gate 2 activity).

### B.3 The retrieval-quality evaluation (`E2-2`)

The honest reason no measurement exists is that **one fact cannot be measured**
— precision@1 against a single-document corpus is 1.0 by construction. 5 to 8
facts makes it meaningful but still cheap:

* **A labelled query set**, hand-written and committed: **~20 natural-language
  queries** (e.g. *"how much may an Indian resident remit abroad in a year?"*),
  each with its **expected `fact_id` set**, plus **3 to 5 deliberate
  out-of-base queries** whose correct answer is **"no applicable fact"** — the
  abstention cases are the ones that catch a retriever that always answers.
* **Three metrics only**: **precision@1**, **recall@3**, and
  **groundedness** — the share of answers whose cited `fact_id`s all exist in
  the base, which is the metric that catches a fabricated citation.
* **Two systems compared**: `StaticMemoryProvider.get_context` (the
  deterministic floor) and the optional `CogneeAdapter`. If the adapter does
  not beat the floor on this set, that is a **reportable result**, not a
  failure to fix by tuning.
* **Output** to a **new timestamped directory** under
  `outputs/memory_eval/<UTC timestamp>/`, with the knowledge SHA-256 and the
  query-set SHA-256 recorded, previous runs preserved.
* **Mocked by default**; a live Cognee run uses local Ollama per
  `docs/STAGE1E_MEMORY.md` and needs `--yes`.

**What it will not show, stated in advance**: the query set is author-written
and small, so the figures are a **regression baseline for this base**, not a
general retrieval-quality claim, and they say nothing about a base of real size.

---

## Part C — P5, presented for decision

`PHASE3_SCOPE.md` §10.2 **P5**: *"Does any live knowledge update ever affect
feasibility?"* Recorded as **"Open. Proposed default: no… Required for
Gate 2."* A proposed default is not a decision, which is why **E2-4 is unmet**.

### C.1 The decision requested

> **P5 — DECIDED: No.** A live knowledge update **never** affects routing
> feasibility. Feasibility is determined **only** by the deterministic
> knowledge base read through `StaticMemoryProvider`, from the file in version
> control. No ingested, reviewed, retrieved, streamed or Cognee-derived item
> may cap an amount, restrict a corridor, or otherwise change what the
> environment permits. Any change to this requires a **separately approved
> environment change**, and knowledge remains **never a PPO input** (A-4).

### C.2 Why this costs nothing to approve

It **changes no behaviour**: it is what the code does today, on every path.
`StaticMemoryProvider` reads the file and nothing else; `cognee_adapter.py` and
`explanation_audit.py` are explanation-and-audit only and are forbidden from
being imported by `src/envs`, `src/training` or `src/models`; Gate 2 is CLOSED
so no pipeline writes knowledge at all; and a 3.6-S review decision writes a
P-5 record and a superseding event, **never knowledge** (3.6-S **D-7**).

It also makes Part B **safe by construction** rather than by care: with P5
decided, `informational` is the only rule type real facts may use, and S4's
test is the enforcement.

### C.3 What approving P5 does **not** do

It does **not** open Gate 2 — **E2-1** and **E2-2** stay unmet until Part B is
authorized and done. It approves **no code**, and Part B still needs its own
authorization. And it is **not** independent review: under **D-26** the owner is
the sole reviewer and **D-20 is not satisfied**.

---

## Part D — One candidate provider for a new Gate 3 decision

3.6-L's structural blocker is that **Gate 3 approves `fx_rate` only** while the
review intake accepts **`announcement` and `bank_holiday` only**, so no
approved provider can supply an item that queue would admit. Closing it needs
**one** new Gate 3 decision. Exactly one candidate is proposed, because the
cheapest second decision is the one that reopens nothing.

### D.1 The candidate

| Field | Proposed |
|---|---|
| **Provider** | **European Central Bank** — `provider_id: ecb`, **already Gate 3-approved as a provider** |
| **Source** | `ecb.target.closing_days` — the ECB's published TARGET closing-days calendar |
| **Event type** | **`bank_holiday` only.** Not `announcement`, not `fx_rate`, not `economic_indicator` |
| **Transport** | **`scheduled`**, at most **once per calendar year per year published**. Not streaming |
| **Provenance class** | **`real`** |
| **Credential** | **None.** The page is public and keyless, as `ecb.fx.reference` is |
| **Subject** | TARGET closing days for a stated year, and nothing else |

### D.2 Why this one

1. **No new licensor and no new licensing analysis.** The ECB's terms, the
   third-party residual (bounded by **L-C5**) and the attribution conditions
   **L-C1 to L-C5** were already analysed and approved for this provider on
   5 December 2026. A second source from the **same** issuer reuses that work;
   any other provider restarts it.
2. **It is the only candidate with an existing ground truth.** The
   project already holds the **verified 2026–2027 TARGET calendar as
   configuration** (`registry/target_closing_days.json`, D-G3-8), where an
   uncovered year is a **refusal, not an assumption**. So the first real
   `bank_holiday` item can be checked **against a value a person already
   verified** — which no FX value ever could be. That is unusually strong first
   evidence for a trust-boundary change.
3. **Lowest-volume real source imaginable.** A handful of dates, once a year.
   Rate limits, retention and capacity are non-issues, and **AD-8's unmet
   criterion 9 is not touched** by it.
4. **It needs no extraction pipeline.** **ScrapeGraphAI stays unapproved** and
   is not required: the calendar is a short published list. If the only machine
   -readable form turns out to need parsing beyond a trivial reader, that is a
   **reason to stop and ask**, not to approve ScrapeGraphAI inside this work.
5. **`bank_holiday` is a type the 3.6-S queue already accepts**, so the review,
   quarantine and decision flow needs **no new validation behaviour** — only the
   authorized, derived admission of a **real** envelope (3.6-L **B-2**).

### D.3 What it does not solve, and the decisions it needs

* It gives **no `announcement` source.** If the owner wants `announcement`, the
  natural ECB candidate is the press-release feed, and that is a **separate
  decision** with its own volume, parsing and content questions. Not proposed
  here.
* **The A-7 allowlist would gain a second host.** The calendar lives on the
  ECB **website**, not on `data-api.ecb.europa.eu`, and A-7's confinement is
  currently *"one host on port 443"*, evidenced 22/22. A second host is an
  **owner decision and a change to the confinement's own evidence** — and it is
  the single most important thing to settle before any 3.6-L authorization.
* **Whether a once-a-year static page is `scheduled`** in AD-5's sense, or
  something that should instead stay the hand-maintained configuration it is
  today. A defensible answer is *"keep the configuration, and let the real
  ingestion only corroborate it"* — which would make the first real item
  **confirmatory rather than load-bearing**.
* **Gate 2 still gates the knowledge write.** Even with this approved, 3.6-L can
  reach **quarantine, review and decision** on a real item and no further,
  unless the owner takes 3.6-L **D-3** (the split).
* **No fetch, no request and no code** until a Gate 3 decision **and** a 3.6-L
  authorization of its own both exist.

---

## Decisions requested

| Ref | Decision | Recommendation | Cost if approved |
|---|---|---|---|
| **K-1** | Approve **P5 = No** as written in §C.1 | **Yes.** It matches every approved record, changes no behaviour, and closes Gate 2's **E2-4** | None. No code, no data |
| **K-2** | Authorize **`KP-1`** (Part B) as Phase 1 work: S1–S5, 5–8 `informational` facts, hand-cited, with the retrieval evaluation | **Yes, bounded**, after **K-1** — S2's safety argument rests on P5 being decided | ~5 lines of schema, one data file, one test, one script |
| **K-3** | Which Part A sources are in `KP-1`? | **S-A1, S-A2, S-A4, S-A6** — each a single readable primary document with a stable citation. **S-A3** if a consolidated FATF text can be cited precisely; **S-A5** only if the MORFXT clause can be located exactly | Fewer sources is a smaller scope, never a worse one |
| **K-4** | Is **ECB TARGET closing days** (Part D) the candidate for the **second Gate 3 decision**? | **Yes as the candidate**, subject to **K-5**. It reopens no licensing and has an existing ground truth | Nothing yet: a candidate is not an approval |
| **K-5** | May the **A-7 allowlist carry a second ECB host**? | **Decide before any 3.6-L authorization.** If **no**, Part D cannot proceed and 3.6-L needs a different provider entirely | An explicit, evidenced change to the egress confinement |
| **K-6** | Does Gate 2 require **AD-12 §6.2's `fx_rate` release** clause closed first? | **No** — it concerns releasing an FX value, not a knowledge write (consistent with 3.6-L **D-5**) | None |

**After K-1 alone, Gate 2 stands at two of four met** (**E2-3** and **E2-4**),
with **E2-1** and **E2-2** both delivered by `KP-1`. **Gate 2 still does not
pass on that evidence alone**: it is an owner decision with its own record, and
**D-20 remains unsatisfied under D-26**.

## Standing constraints, unchanged by this document

* **Gates 1, 2 and 4 are CLOSED.** Gate 3 covers **one source and one event
  type**. **`ppoProjected` is disabled** and Gate 1's **D-19 and D-20** are
  outstanding.
* **No knowledge write from any pipeline exists or may be built.**
* **ScrapeGraphAI and C-13 remain unapproved.**
* **A-4 forbids knowledge as a PPO input**, whatever Gate 2 decides.
* **Nothing is exposed** beyond the private development environment (D-16), and
  the **D-24 defaults are unchanged**.
* **No PR, no `main` merge, no deployment.**
