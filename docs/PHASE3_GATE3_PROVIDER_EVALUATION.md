# Gate 3 Provider Evaluation (O-2 Desk Evaluation) — FX Reference Rates

**Status:** `[PROPOSED]` — a desk evaluation only, submitted as the AD-5 §2.3 **O-2** stage.
**Date:** 5 December 2026. **Branch:** `feature/phase3-target-b`. **Author:** Dev A.
**Version:** v0.1.

**Superseded in part, 5 December 2026.** The owner selected the ECB with **EUR/USD as the only
proposed direct real pair**, closing **D-G3-1** and **D-G3-4** (option (a)) and dissolving blockers
**B-G3-4** and **B-G3-9**. The O-3 submission, the V-1 to V-9 verification record and the proposed
registry record are in `PHASE3_GATE3_O3_ECB_EVIDENCE.md`. This document stands as the O-2 desk
evaluation; where the two differ on the open decisions, the O-3 package is current.

## 0. What this document is, and what it is not

This is the **O-2 desk evaluation** of candidate public FX reference-rate providers, prepared
**from published documentation only**, as AD-5 §2.3 requires. It is the input to an **O-3 Gate 3
submission**; it is **not** that submission, and it is **not** a Gate 3 decision.

**Nothing here authorizes anything.** Specifically:

- **All four capability gates remain CLOSED.** Gate 3 is undecided for every provider named below.
- **No provider was contacted.** No application call, connectivity test, trial key, sample
  download, recorded response or captured fixture exists. Under scope D-17 every one of those is
  **ingestion** and needs Gate 3 first; under AD-5 §2.3 nothing after O-2 may touch the provider.
- **No code was written.** No adapter, no registry record, no credential reference, no egress
  allowlist entry, no endpoint constant. Milestone **3.3-L is not authorized** and needs an
  authorization of its own in addition to a Gate 3-approved provider.
- **The D-24 defaults are unchanged.** The synthetic generator remains the ingestion service's
  default source; `GET /v1/latest` remains its distribution path.
- **Hard boundary (scope §5, Gate 3; AD-13 §3.2).** An FX reference rate is a **published price
  observation**. It is **not** CBDC bridge liquidity, bridge congestion, venue capacity or any
  other bridge telemetry, it is not a proxy for any of those, and no value from any provider below
  may be displayed, labelled, stored or reasoned about as such. Phase 1's bridge liquidity and
  congestion are and remain **synthetic** (`docs/STAGE1F_RESULTS.md`). This boundary is restated
  per provider in §3 and is a required term of any Gate 3 approval.

### 0.1 Evidence integrity

Every factual claim below is a **desk claim read from published documentation or from secondary
sources**, not a measurement. AD-13 §2.6 requires gate evidence to be measured or recorded;
desk claims are neither. Each claim that an O-3 submission must re-verify against the provider's
own current terms page is listed in **§6 (V-1 to V-9)**. Where a figure could not be confirmed from
a primary source it is marked **[unverified]** and is **not** to be carried into a Gate 3 record as
evidence. Three figures in §3 are **recollected, not read** and are marked **[recalled]**; they are
the weakest claims here and V-1 exists to settle the most load-bearing of them.

## 1. Scope of the evaluation

| Item | Value |
|---|---|
| Source category | `fx_rate` (AD-4 §4), the first candidate live-data category (scope F-4) |
| Subjects required | The four pairs the D-24 slice displays: **EUR/USD, USD/INR, GBP/PHP, AED/MXN** (`services/ingestion/cbdc_ingestion/pairs.py`) |
| Event types required | `fx_rate` only. `announcement`, `bank_holiday` and `economic_indicator` are out of scope here |
| Governing records | scope §5 Gate 3 and D-5, D-17, D-19; AD-4 §2–§5, §3.1, §7, §8.1; AD-4 Part 2 §7; AD-5 §2.2, §2.3, §2.5, §6, §7.4, §9, §10; AD-12 §6.2; AD-13 §3.1, §3.2 |
| Excluded by instruction | Scraped sources. ScrapeGraphAI is unapproved (scope; C-13), and scraping permissibility is a per-site Gate 3 decision that no candidate below requires |

### 1.1 The evaluation criteria, and where each comes from

AD-5 §2.5 fixes the adapter half of the evidence pack in eight items; AD-13 §3.2's Gate 3 row and
scope §5 fix the rest. The criteria used in §3 are exactly those, with one addition:

| # | Criterion | Source |
|---|---|---|
| C-1 | Provenance and institutional standing of the rate | AD-4 §3 |
| C-2 | Interface **stated as it is** — genuine streaming, polled or scheduled | AD-5 §2.5(1); roadmap §4.A |
| C-3 | Update frequency, and whether a `live_max_age_ms` can exist at all | AD-4 §7; AD-5 §9 |
| C-4 | Licence or terms covering **this** use: ingestion, storage, retention, display to named pilot users | AD-5 §2.5(3); scope §5 |
| C-5 | Currency-pair coverage against the four required subjects | AD-5 §2.2 `subjects`, §6.3 |
| C-6 | Documented rate limits, quotas, cost, and the self-imposed ceiling | AD-5 §2.5(2), §7.4 |
| C-7 | Reliability and published outage history | AD-5 §2.5(5) |
| C-8 | Retention and redistribution limits | AD-5 §2.5(4); AD-11 |
| C-9 | Authentication and credential handling | AD-5 §2.5(7); AD-10 |
| C-10 | The no-bridge-telemetry statement | AD-5 §2.5(8); scope §5 |
| C-11 | **Added here:** provenance *class* each of the four subjects would carry | AD-4 §3.1 |

C-11 is added because it is the finding that decides the recommendation (§4.1) and no existing
criterion surfaces it.

## 2. The candidates

Four candidates were considered. Two are evaluated in full; two are set aside with reasons.

| Candidate | Type | Carried to §3 |
|---|---|---|
| **P-A** European Central Bank — euro foreign exchange reference rates, via the ECB Data Portal | Central bank, primary publisher | Yes |
| **P-B** Frankfurter | Free hosted API that republishes central-bank reference rates | Yes |
| **P-C** Open Exchange Rates | Commercial aggregator | No — §2.1 |
| **P-D** ExchangeRate-API | Commercial aggregator with a keyless open endpoint | No — §2.1 |

### 2.1 Candidates set aside, and why

- **P-C Open Exchange Rates.** Its licence and redistribution terms could not be established from
  a primary source in this desk pass **[unverified]**, and secondary sources report a free tier
  limited to a **USD base** with roughly **1 000 requests per month** **[unverified]** — a USD base
  cannot express GBP/PHP or AED/MXN without crossing (C-11), so it inherits P-A's central weakness
  while adding a commercial licence to clear. It is not rejected on the merits; it is **deferred**,
  and §7 names the condition under which it should be re-evaluated.
- **P-D ExchangeRate-API.** Its own documentation states its rates are "only suitable for
  informational or illustrative purposes" and its open endpoint requires **attribution on the pages
  using the rates**. The first is a direct conflict with C-4 as this project needs it — a routing
  prototype that *displays* a rate beside an allocation is arguably more than illustrative, and that
  is an owner judgement, not Dev A's — and the second is a display obligation the Phase 2 dashboard
  does not implement. **Deferred**, not rejected.
- **exchangerate.host** was considered and dropped before evaluation: secondary sources disagree on
  whether it is still keyless, and one explicitly flags its figures as not independently
  re-verifiable **[unverified]**. A source whose current terms cannot be read is not submittable.

## 3. Evaluation

### 3.1 P-A — ECB euro foreign exchange reference rates

| # | Criterion | Finding |
|---|---|---|
| C-1 | Provenance | The **primary publisher**. The rates are the ECB's own concertation-based reference rates, published under a documented framework (`Frameworkfortheeuroforeignexchangereferencerates`). Strongest provenance of any candidate: there is no intermediary to trust |
| C-2 | Interface | **`scheduled`** (AD-5 §6). An SDMX/REST query over the Data Portal's `EXR` dataset, plus a published daily XML/CSV file. **There is no streaming interface and no WebSocket.** Stated as it is, per AD-5 §2.5(1) |
| C-3 | Update frequency | **Once per TARGET working day, at about 16:00 CET.** No intraday revision in the normal case. Consequences: `freshness_profile.live_max_age_ms` must be **null — this source is never live** (AD-4 §7, AD-5 §2.2); `source_timestamp_basis` is **`published`**; and no value from it may be displayed as a live or current market rate (AD-4 §8.1) |
| C-4 | Licence / terms | The ECB website's content is **ECB copyright**. The ESCB operates a general **free-access, free-reuse policy** for publicly released statistics, subject to the ECB's and the NCBs' disclaimers, and **excluding third-party data without the originator's prior permission**. The ECB states the rates are published **for information purposes only** and **strongly discourages using them for transaction purposes**. A prototype that displays a rate alongside a simulated allocation and executes nothing appears to sit inside "information purposes" — **but that reading is the owner's to make, not Dev A's**, and it is decision **D-G3-2** in §5 |
| C-5 | Pair coverage | The ECB publishes euro reference rates for **30 currencies** each working day. **EUR/USD is published directly.** **USD/INR, GBP/PHP and AED/MXN are not published at all** — every ECB rate has EUR as its base. **AED is believed absent from the 30 entirely** **[recalled]**, which would make AED/MXN unobtainable from this provider by any route. **V-1** settles this |
| C-6 | Rate limits / cost | **No cost, no quota and no documented hard rate limit** for the Data Portal's public interface **[unverified]**. The absence of a documented limit does not license abuse: because the data changes once a day, the adapter's self-imposed ceiling (AD-5 §7.4) should be **one scheduled fetch per publication, with at most a small bounded number of retries** — materially below any plausible limit |
| C-7 | Reliability | No published uptime SLA and no machine-readable status page were found **[unverified]**. Qualitatively the strongest candidate: an institutional publisher with a documented publication calendar. The relevant risk is **not** downtime but **non-publication** — TARGET closing days produce no rate, which AD-5 §9 must treat as *expected absence*, not staleness or outage |
| C-8 | Retention / redistribution | Reuse is permitted under the ESCB policy **with the disclaimer and the copyright notice carried**, and the third-party-data exclusion respected. No retention ceiling was found **[unverified]**. Maps to `redistribution: pilot users, with attribution and the ECB disclaimer displayed`, and `retention_policy_ref` to be drafted against AD-11 |
| C-9 | Authentication | **None. No credential, no account, no API key.** `credential_ref` is **null**, which removes the whole AD-10 secrets surface for this source — a substantial, and under-rated, security advantage |
| C-10 | No bridge telemetry | **Confirmed by construction.** The ECB publishes no CBDC bridge liquidity, congestion, capacity or venue data of any kind. There is nothing in this feed that *could* be mistaken for bridge telemetry, and §0's boundary would be a term of approval |
| C-11 | Provenance class per subject | **EUR/USD → `real`.** **USD/INR → `derived`** (EUR/USD and EUR/INR crossed). **GBP/PHP → `derived`** (EUR/GBP and EUR/PHP crossed). **AED/MXN → not obtainable** if V-1 confirms AED is absent; `derived` at best otherwise. Under AD-4 §3.1 a crossed rate is `derived` or keeps the weaker class of its inputs, and under AD-4 §5 a derived event takes the **oldest** input timestamp. This is the finding that shapes the recommendation |

### 3.2 P-B — Frankfurter

| # | Criterion | Finding |
|---|---|---|
| C-1 | Provenance | A **republisher**, not a publisher. It serves central-bank reference rates, ECB's prominently among them, and computes **blended** rates of its own. For AD-4 §3 this is an intermediary: a value arriving through it is at best `derived`, because the project cannot verify that the number equals what the ECB published |
| C-2 | Interface | **`poll`** or `scheduled`. A keyless HTTPS REST API. **No streaming interface** |
| C-3 | Update frequency | Inherits its sources': reference rates published **once or a few times a day**. `live_max_age_ms` is **null** here too |
| C-4 | Licence / terms | The **code and Docker images are MIT**. Its own site states the **blended rates are Frankfurter's own calculation and free to use**, while **direct queries to individual provider endpoints remain subject to each provider's terms** — so using it to reach ECB data does **not** escape §3.1's C-4 question, it adds a second licence on top. A third-party directory calls the hosted API free for commercial use **[unverified, secondary]** |
| C-5 | Pair coverage | Broader than P-A through blending, but the **blend is Frankfurter's calculation, not any central bank's rate**. It does not solve AED/MXN with a `real` value; it supplies a `derived` one from an unaudited method |
| C-6 | Rate limits / cost | Hosted endpoint: **no key, no account, no documented monthly or daily cap** **[unverified]** |
| C-7 | Reliability | **Weakest criterion.** A free community-hosted service with no SLA, no status page and no published outage history found **[unverified]**. Its MIT licence does permit **self-hosting**, which converts an availability risk into an operational one |
| C-8 | Retention / redistribution | Not established from a primary source **[unverified]**, and compounded by the pass-through of upstream terms |
| C-9 | Authentication | **None** |
| C-10 | No bridge telemetry | Confirmed: FX reference rates only |
| C-11 | Provenance class per subject | **`derived` for all four**, including EUR/USD, because the republishing step is unverifiable. This is strictly worse than P-A, which gets at least one `real` subject |

## 4. Recommendation

### Recommended candidate: **P-A, the European Central Bank's euro foreign exchange reference rates, taken directly from the ECB Data Portal.**

The reasoning, in order of weight:

1. **Primary provenance.** It is the only candidate that is the publisher rather than an
   intermediary, and so the only one that can yield a `real` value under AD-4 §3 at all.
2. **No credential.** `credential_ref` is null, which deletes this source's entire AD-10 secrets,
   rotation and leakage surface rather than mitigating it.
3. **Documented, institutional terms** with a stated free-reuse policy — a licence question that
   can actually be put to the owner as a decision, rather than one that is simply unreadable.
4. **An honest interface.** It is plainly `scheduled`, which satisfies AD-5 §2.5(1)'s requirement to
   state the interface as it is. No candidate found offers genuine FX streaming free of charge; a
   polled source presented as a feed is exactly what roadmap §4.A forbids.
5. **A publication calendar instead of an SLA**, which is a better fit for AD-5 §9's
   expected-absence handling than an unmonitored free service with neither.

P-B is recommended **against** as a primary source on C-1, C-7 and C-11 together. It remains a
reasonable *fallback shape* should the ECB interface prove operationally awkward, and it is the only
candidate that can be **self-hosted**, which is worth remembering if availability ever becomes the
binding constraint.

### 4.1 The recommendation's central weakness, stated plainly

**P-A cannot serve three of the four required subjects as `real` values, and probably cannot serve
AED/MXN at all.** Every ECB rate is EUR-based, so USD/INR and GBP/PHP are **crossed** and therefore
`derived` under AD-4 §3.1, and AED appears to be absent from the published 30 **[recalled; V-1]**.

This is a **scope finding, not a provider defect**, and it is the single most important thing in this
document. It means approving P-A at Gate 3 **does not** deliver a four-pair live panel. One of the
following must be chosen by the owner, as decision **D-G3-4**:

| Option | Consequence |
|---|---|
| **(a)** 3.3-L integrates **EUR/USD only** as `real`, the other three staying synthetic | Smallest, most honest step. Requires the dashboard to display a mixed-provenance panel, which AD-4 §8.1's labelling already supports |
| **(b)** 3.3-L integrates EUR/USD as `real` and USD/INR, GBP/PHP as `derived` crosses | Needs an approved crossing rule, a `derived` adapter path, and AD-4 §5's oldest-input timestamp rule. **AED/MXN still unserved.** More code, and three of four values carry a weaker class |
| **(c)** A **second provider** is evaluated and gated for AED | Two Gate 3 decisions, two adapters, and a cross-provider consistency question nobody has specified |
| **(d)** The **four required pairs are revisited**, since they were chosen for Phase 1's synthetic corridors and not for live-data availability | Cheapest of all if the panel's purpose permits it. Touches AD-1 §3.4 and so needs its own amendment |

Dev A's recommendation is **(a)**: it is the smallest change that produces one genuinely real,
genuinely attributable value end to end, which is what 3.3-L exists to demonstrate. Options (b) and
(c) add code and a second licence to serve a panel that is synthetic today and would remain
partly synthetic under either.

## 5. Owner decisions required for Gate 3 approval

Gate 3 is a decision on **one provider**, recorded per AD-13 §3.1, after technical review by
**Dev A and Dev B** (scope D-19, AD-5 O-4), with the licence and terms decision reserved to the
owner (AD-13 §3.2). **D-20 applies**: Dev A authored this evaluation and would lead the 3.3-L work,
so a **second reviewer is required** and must be recorded.

| # | Decision | Why it is the owner's |
|---|---|---|
| **D-G3-1** | Is **P-A the provider to submit**, or should P-C or P-D be evaluated first? | Candidate choice (O-1) |
| **D-G3-2** | Does the ESCB free-reuse policy, read with the ECB's "information purposes only" statement and its strong discouragement of transaction use, **permit this project's ingestion, storage, retention and display to named pilot users**? | AD-13 §3.2 reserves the licence and terms decision to the owner. **This is the gating decision.** A negative answer refuses Gate 3 for P-A |
| **D-G3-3** | Are the **attribution and disclaimer obligations** accepted as a display requirement, and is the **third-party-data exclusion** confirmed not to reach the reference rates? | A licence term that binds the UI |
| **D-G3-4** | Which **§4.1 option (a)–(d)** governs subject coverage? | Changes 3.3-L's scope, and (d) amends AD-1 §3.4 |
| **D-G3-5** | Is a source whose `live_max_age_ms` is **null — never live** acceptable as the first live-data provider, and is the **"real-time" vocabulary** in Phase 3's own documents to be corrected where it would mislead about this source? | Scope §1.3 and §6 wording review; AD-13 §3.1's wording-review row |
| **D-G3-6** | Confirm the **retention and redistribution terms** to be recorded, since AD-11's retention remains **unenforced** (3.6-S L-3) | A Gate 3 input that AD-11 cannot yet enforce in code |
| **D-G3-7** | Accept the **self-imposed rate ceiling** of one scheduled fetch per publication plus bounded retries | AD-5 §7.4 |
| **D-G3-8** | Is **non-publication on a TARGET closing day** to be modelled as expected absence (not staleness, not outage), and what does the dashboard show then? | AD-5 §9; AD-9 degradation |
| **D-G3-9** | Approve, condition, refuse or defer, and **record the decision and its reviewers in writing** | Exit criterion 10 |

## 6. Evidence required before an O-3 submission

Everything below is **from published documentation**; none of it contacts the provider. Items V-1 to
V-9 are prerequisites for O-3, not evidence of approval.

| # | Evidence item | How, without touching the provider's data |
|---|---|---|
| **V-1** | **The authoritative list of the 30 published currencies**, settling whether AED, MXN, PHP, INR and GBP are present | From the ECB's published reference-rate page or the Data Portal's documented series catalogue. **Note:** the catalogue CSV is a Data Portal **data** download; if it cannot be read without a data fetch, this item **waits for Gate 3** and D-G3-4 is decided on the §4.1 options alone |
| **V-2** | The ECB disclaimer and the ESCB statistics usage policy, **quoted by reference** with their URLs and the date read | Published pages |
| **V-3** | The reference-rate framework document, for the rates' definition, basis and publication time | Published PDF |
| **V-4** | The **publication calendar**, including TARGET closing days, for V-8 | Published calendar |
| **V-5** | The Data Portal's documented interface, limits and terms of service | Published developer documentation |
| **V-6** | The **full proposed registry record** per AD-5 §2.2, including the freshness profile and the §10 plausibility bounds for each approved subject | Written by Dev A; **configuration, drafted in the submission, not committed to any environment's registry** |
| **V-7** | A statement that `credential_ref` is null and no secret exists for this source | AD-5 §2.5(7); **no credential in the pack** |
| **V-8** | The **expected-absence rule** for closing days, agreed with Dev B against AD-5 §9 and AD-9 | Design, no provider contact |
| **V-9** | The **§0 no-bridge-telemetry statement** restated as a term of approval | AD-5 §2.5(8) |

## 7. Genuine blockers

| # | Blocker | Status |
|---|---|---|
| **B-G3-1** | **Gate 3 is CLOSED and no provider has ever been evaluated** until this document. Gate 3 blocks the provider's data **in every environment**, recorded samples and fixtures included (D-5, D-17) | Open; this document is the first step toward closing it |
| **B-G3-2** | **The licence question (D-G3-2) is unresolved and is the owner's alone.** The ECB's "information purposes only" wording is a real tension with a displayed value, not a formality | Open; **gating** |
| **B-G3-3** | **No candidate offers free genuine FX streaming.** Every option is polled or scheduled. AD-2's streaming requirements cannot be demonstrated against a real FX provider at zero cost, and claiming otherwise is forbidden | Open; structural |
| **B-G3-4** | **AED/MXN is probably unobtainable from the recommended provider, and three of four pairs cannot be `real`** (§4.1) | Open; needs D-G3-4 |
| **B-G3-5** | **3.3-L is not authorized** and needs its own authorization in addition to a Gate 3-approved provider (scope §9) | Open |
| **B-G3-6** | **The live-transport set has never been exercised:** TLS handshake failure, DNS failure, socket reset, redirect following and A-9 T-5 egress all remain outstanding (3.7-S exit), and **S6 TLS/HSTS is not implemented** (3.7-S Q-3). The first real provider call would be this project's first real network egress | Open; a 3.3-L prerequisite, not a Gate 3 one |
| **B-G3-7** | **AD-11 retention is unenforced** (3.6-S L-3), so a Gate 3 retention term (D-G3-6) would be recorded but **not enforced in code** | Open; disclose with any approval |
| **B-G3-8** | **AD11-D5's privilege-level provenance isolation is not implemented** (3.4-S L-5, 3.7-S). Real observed data and synthetic data are separated **by query and a CHECK constraint, not by privilege** — and **real observed data must not be admitted** on the current path. Admitting a first real provider therefore touches an isolation gap that every synthetic milestone has explicitly deferred | Open; **the most consequential technical blocker to 3.3-L** |
| **B-G3-9** | **`derived` values need a crossing rule, a `derived` adapter path and AD-4 §5's oldest-timestamp handling**, none of which is specified or built, if §4.1 option (b) or (c) is chosen | Conditional on D-G3-4 |
| **B-G3-10** | **Dev B's technical review and the D-20 second review are both unrecorded**, and AD-13 §3.1's wording review has not been done | Open; required before O-4 |

## 8. Limitations of this document

- **L-1** It is a desk evaluation. Every figure is a read or recalled claim, **not a measurement**;
  AD-13 §2.6 excludes it from being gate evidence in itself.
- **L-2** Items marked **[unverified]** come from secondary sources or could not be confirmed, and
  **must not** enter a Gate 3 record as evidence. Items marked **[recalled]** were not read at all.
- **L-3** The licence analysis is **Dev A's reading of published terms, not legal advice**, and is
  explicitly subordinate to D-G3-2.
- **L-4** P-C and P-D were **deferred, not rejected on the merits**; §2.1 records the grounds.
- **L-5** Pair coverage for P-A rests on **V-1**, which is unresolved, and on a **[recalled]** claim
  about AED. If V-1 contradicts §3.1's C-5, §4.1 changes and the recommendation may change with it.
- **L-6** No reliability claim here is quantitative. Neither candidate publishes an SLA or an outage
  history that was found, so C-7 is qualitative for both.
- **L-7** The three non-FX event types are out of scope and unevaluated. `fx_rate`'s release from
  quarantine is left **[OPEN]** by AD-12 §6.2, which 3.6-S recorded as limitation L-5 — so even an
  approved FX provider has **no specified path out of quarantine** for its event type.
