# Gate 3 O-3 Evidence Package — ECB Euro FX Reference Rates, EUR/USD Only

**Status:** `[PROPOSED]` — an AD-5 §2.3 **O-3 submission**. **Gate 3 is NOT approved.**
**Date:** 5 December 2026. **Branch:** `feature/phase3-target-b`. **Author:** Dev A.
**Version:** v0.1. Builds on `PHASE3_GATE3_PROVIDER_EVALUATION.md` v0.1.
**Approved under D-26: no independent human review exists for this document.**

## 0. Standing boundaries

- **All four capability gates stay CLOSED.** This document is a submission, not a decision.
- **No provider contact.** No application call, no API request, no trial key, no sample download,
  no recorded response, no fixture, no committed registry record, no code change. Under scope
  **D-17** every one of those is ingestion and needs Gate 3 first.
- **No code.** The registry record in §4 is a **draft on paper**. It is committed to **no**
  environment's registry file.
- **Hard boundary (scope §5; AD-13 §3.2).** An FX reference rate is a published price observation.
  It is **not** CBDC bridge liquidity, congestion, venue capacity or any other bridge telemetry,
  and no ECB value may be displayed, stored, labelled or reasoned about as such. Phase 1 bridge
  liquidity and congestion stay **synthetic**.
- **3.3-L is NOT authorized** and is not requested here. §8 separates the two.

## 1. Owner selection, recorded

| Item | Value |
|---|---|
| Provider | **European Central Bank** — euro foreign exchange reference rates |
| Interface | **ECB Data Portal**, `scheduled`. Not streaming |
| Proposed real subject | **EUR/USD, and that pair only** |
| Other three pairs | **USD/INR, GBP/PHP, AED/MXN remain SYNTHETIC.** No crossing, no `derived` adapter path |
| §4.1 option taken | **(a)** of `PHASE3_GATE3_PROVIDER_EVALUATION.md` — "EUR/USD only as `real`" |
| Recorded | Project owner, 5 December 2026 |

**What option (a) closes:** decision **D-G3-1** (candidate) and **D-G3-4** (subject coverage) of the
evaluation are now **decided by the owner**. Blocker **B-G3-4** (AED/MXN unobtainable) is
**dissolved, not solved** — the pairs that cannot be served `real` simply stay synthetic.
Blocker **B-G3-9** (crossing rule, `derived` adapter path, oldest-timestamp handling) is
**dissolved**: option (a) needs none of it.

## 2. V-1 to V-9 verification record

**Method, and its limit.** Each item was verified from **published ECB documentation read as
documentation**. Nothing below was obtained by fetching a rate, a dataset, a series or the
reference-rate table itself. Where a claim could only be settled by such a fetch, that is stated
and the item is **not** marked verified. Verification date for every item: **5 December 2026**.

| # | Item | Outcome | Authoritative source | Finding |
|---|---|---|---|---|
| **V-1** | The published currency list; is **AED** present? | **RECORDED on the owner's assertion — NOT independently verified by Dev A** | `https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html` (ECB, *Euro foreign exchange reference rates*) | **The owner asserts AED is absent from the published currency list** (5 December 2026), and that assertion is **accepted and recorded as the basis of §1's option (a)**. **Dev A did not read the list**: the authoritative page *is* the rate table, so opening it is a provider data fetch barred by D-17 and by this task's own instruction. **Secondary sources disagree even on the count** — "about 30" against the Bank of Greece's "32". **Consequence, stated plainly:** AED's absence is an **owner-asserted fact, not measured evidence**, and AD-13 §2.6 bars it from a Gate 3 record as evidence. **It does not need to be evidence.** Option (a) proposes AED/MXN stay synthetic regardless of why, so **no decision in this package depends on V-1 being true.** Settle it after Gate 3, when reading the page is permitted |
| **V-2** | Disclaimer and ESCB statistics usage policy, quoted by reference | **VERIFIED** | `https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html`; `https://www.ecb.europa.eu/services/disclaimer/` | See §3. Core: free access and free reuse, subject to conditions; source must be credited; data and metadata unchanged; no right to confidential data; **third-party data excluded without the originator's prior permission**; access restrictable in exceptional circumstances. Website content is ECB copyright |
| **V-3** | Rate definition, basis, publication time | **VERIFIED** | `https://www.ecb.europa.eu/stats/pdf/exchange/Frameworkfortheeuroforeignexchangereferencerates.en.pdf` (ECB, *Framework for the euro foreign exchange reference rates*, revision dated 23 June 2026) | Rates are **determined daily at about 14:10 CET** between the administrator and the calculation agents, then **published at about 16:00 CET** on each working day. Quote convention: **foreign currency per one euro**. Purpose: **information only**; transaction use **strongly discouraged** |
| **V-4** | Publication calendar, incl. TARGET closing days | **PARTIALLY VERIFIED** | Same framework document; the TARGET calendar, published separately by the ECB | **Confirmed in principle:** no rate is published on a **TARGET closing day**. The **specific 2027 closing dates were not read** and are **not** reproduced here. Sufficient for §4's `schedule` and for **D-G3-8**'s rule shape; insufficient to hard-code a calendar — which §4 therefore does not do |
| **V-5** | Data Portal interface, limits, terms | **PARTIALLY VERIFIED** | `https://data.ecb.europa.eu/methodology/exchange-rates`; Data Portal developer documentation | Confirmed: an **SDMX/REST** interface over the `EXR` dataset, keyless, HTTPS, with a documented series-key convention (the portal's own catalogue text shows the daily rupee series `EXR.A.INR.EUR.SP00.E`). **No documented hard rate limit, quota or cost was found [unverified]**; **no SLA and no machine-readable status page were found [unverified]**. **The absence of a documented limit is not permission**: §4's self-imposed ceiling stands on its own |
| **V-5a** | API host, corrected | **VERIFIED from documentation** | ECB Data Portal API help pages (`https://data.ecb.europa.eu/help/api/data`, read as documentation) | **The §4 record named the wrong host.** `data.ecb.europa.eu` serves the **portal and help pages**; the SDMX/REST interface is **`data-api.ecb.europa.eu`** — `https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A`, series key `EXR.D.USD.EUR.SP00.A`. **§4's `endpoint` and `egress_allowlist` are corrected to that host** (5 December 2026); see `PHASE3_33L_AUTHORIZATION.md` §10. **No rate, dataset or series was fetched.** The allowlist stays **one** host: the portal host is **not** added |
| **V-6** | Full proposed registry record, AD-5 §2.2 | **DRAFTED** — §4 | AD-5 §2.2; AD-8 §4.2, §4.4 | Complete except the two values AD-8 has **not approved** for this category: §4.2. **Draft only; committed nowhere** |
| **V-7** | `credential_ref` null; no secret exists | **VERIFIED by construction** | V-5 | The interface is keyless, so **`credential_ref: null`**: no account, no key, no rotation, no secret. This source's AD-10 secrets surface does not exist. **No credential is in this pack** (AD-5 §2.5(7)) |
| **V-8** | Expected-absence rule for closing days | **DRAFTED, NOT AGREED** — §5 | AD-5 §9; AD-9 | A rule shape is proposed. Under **D-26** the Dev B agreement AD-5 §9 contemplates **cannot happen**; it is the owner's, as **D-G3-8** |
| **V-9** | No-bridge-telemetry statement | **STATED** | scope §5; AD-5 §2.5(8) | §0 and §6 item 8. Proposed as a **term of approval** |

**Summary: 3 verified, 1 verified by construction, 3 partially verified, 2 drafted, 1 recorded on
the owner's assertion and not independently verified.** Nothing below was fabricated and no item is
claimed stronger than it is.

## 3. Licensing, attribution, redistribution, informational use

### 3.1 What the published terms say

| Obligation | Source | The text's effect, in our own words |
|---|---|---|
| **Free reuse** | ESCB usage policy | The ESCB subscribes to **free access and free reuse** of its **publicly released** statistics, subject to conditions. The euro reference rates are publicly released statistics |
| **Attribution** | ESCB usage policy | The **source must be credited**, conventionally as **"Source: ECB statistics"** |
| **Integrity** | ESCB usage policy | The **data and its metadata must be left unchanged** |
| **Disclaimer carried** | ECB disclaimer; NCB restatements | Reuse is tied to the ECB's and the NCBs' **disclaimers**; the ECB disclaims liability for use of the rates |
| **Copyright** | ECB disclaimer | The website's content is **copyright ECB, Frankfurt am Main** |
| **No confidential data** | ESCB usage policy | The policy confers **no right to confidential data**. Not engaged: reference rates are public |
| **Third-party exclusion** | ESCB usage policy | Free reuse **does not extend to third-party data without the originator's prior permission**. **Engaged in principle** — the rates are concerted with calculation agents — and **not resolved here**: **D-G3-3** |
| **Standard format** | NCB restatement (Bundesbank) | The free-reuse right covers the statistics **as published, in standard format** |
| **Exceptional restriction** | ESCB usage policy | Access may be restricted in exceptional circumstances, e.g. a user acting against other users' interests. One reason the self-imposed ceiling (§4) matters |
| **Informational use** | ECB reference-rate page; framework document | Published **for information purposes only**; use **for transaction purposes is strongly discouraged** |

### 3.2 The informational-use obligation, and why it is the gating question

This project **executes nothing**. It is an offline routing prototype whose allocations are
simulated against synthetic bridge state. An ECB rate displayed beside a simulated allocation does
not price, settle, convert or transact anything, and nothing downstream consumes it: **an
observation is never a PPO input** (AD-6's engine boundary — the same shape as Stage 1E's rule that
knowledge is never a PPO input). On that reading the use is informational and the ECB's
discouragement is not engaged.

**That reading is not Dev A's to adopt.** AD-13 §3.2 reserves the licence and terms decision to the
owner. Two counter-readings belong on the record rather than argued away:

1. A rate shown **inside a liquidity-routing product**, beside a corridor and an amount, may read to
   a pilot user as a transactable price even though nothing transacts — a **presentation** risk that
   attribution alone does not cure.
2. The prototype's stated trajectory is a product. Informational today is not informational at
   Gate 4 exposure, and **Gate 3 approval is per provider, not per milestone** — it would not
   automatically be revisited.

**Proposed mitigation, as a term of approval:** every displayed ECB value carries **"Source: ECB
statistics"**, the value's **timestamp**, the **ECB disclaimer by reference**, and an explicit
**"Reference rate — information only, not a transactable price"** label. AD-4 §8.1 already requires
the source display name and the timestamp on every value; the disclaimer and the information-only
label are **additions this package proposes**, and they bind the UI. See **D-G3-3** and **D-G3-5**.

### 3.3 Redistribution and retention

- **Redistribution:** `redistribution: pilot users only, with "Source: ECB statistics", the value's
  timestamp and the ECB disclaimer displayed`. **Not** public exposure — that is Gate 4's, closed.
- **Retention:** no retention ceiling was found in the published terms **[unverified]**. Proposed
  `retention_policy_ref: ecb-reference-rates-v1` = **indefinite retention of stored envelopes
  permitted, with no deletion obligation identified**.
- **The honest caveat:** AD-11 retention is **unenforced in code** (3.6-S **L-3**). A retention term
  recorded at Gate 3 would be **recorded and not enforced**. Disclose with any approval
  (**B-G3-7**, open).

## 4. Proposed registry record — EUR/USD only

**Drafted against AD-5 §2.2. Committed to no environment. `status: proposed` by definition:
AD-5 §2.3 permits `active` only at O-5, after a Gate 3 decision.**

```yaml
source_id: ecb.fx.reference          # no `synthetic.` prefix: the class is not synthetic (AD-4 §3.2)
display_name: "ECB euro foreign exchange reference rates"
provider_id: ecb
event_types: [fx_rate]               # fx_rate only; the other three types are out of scope
subjects: ["EUR/USD"]                # EXACTLY one. Not `open`. The other three pairs stay synthetic
transport: scheduled                 # stated as it is (AD-5 §2.5(1)): NOT streaming, NOT a feed
provenance_class: real
endpoint: "https://data-api.ecb.europa.eu"   # CORRECTED 5 Dec 2026 — see V-5a. HTTPS; no credential, query or fragment (AD-4 §2)
egress_allowlist: ["data-api.ecb.europa.eu"]
credential_ref: null                 # keyless (V-7). No secret exists for this source
gate3_decision_ref: null             # REQUIRED and `active` before this record may load (AD-5 §2.2)
freshness_profile:                   # AD-8 §4.2 "FX, daily reference rate (scheduled)" row
  expected_interval_ms: 86400000
  live_max_age_ms: null              # NEVER LIVE. A daily reference rate is never a live rate
  stale_after_ms: 129600000          # 1.5 days
  unavailable_after_ms: 604800000    # 7 days
  clock_tolerance_ms: 60000
plausibility:                        # see §4.2 — NOT an approved AD-8 category
  fx_rate:
    "EUR/USD": { min: "0.50", max: "2.00" }   # decimal strings (AD-4 §4)
rate_limits:
  documented: null                   # none found in published documentation [unverified]
  self_imposed: "1 fetch per publication; max 3 retries with backoff; max 6 requests/day"
schedule: "weekdays, after 16:00 CET; skip TARGET closing days"
timestamp_basis: published           # the ECB publishes a date; see §4.1 — CONTESTED
retention_policy_ref: ecb-reference-rates-v1
redistribution: "pilot users only; 'Source: ECB statistics' + timestamp + ECB disclaimer displayed"
status: proposed
```

### 4.1 The timestamp problem, stated not hidden

`timestamp_basis: published` is right in kind — the ECB publishes, it does not observe-and-stamp —
but AD-4 §5 is strict: **"A date-only source value is not given an invented time.
`source_timestamp` is null unless the provider documents the publication time."**

V-3 establishes that the ECB **does** document a publication time: determined ~14:10 CET, published
~16:00 CET each working day. Two readings follow, and they differ:

| Reading | `source_timestamp` | Consequence |
|---|---|---|
| **(i)** "About 16:00 CET" **is** a documented publication time | The published date at 16:00 CET, converted to UTC | A real timestamp; freshness works as designed |
| **(ii)** "**About**" is not a documented time; the value is **date-only** | **null**, with `source_timestamp_basis: none` | Freshness age falls back to `retrieved_at` (AD8-Q6, approved), which measures **our fetch**, not the value's age — so a stale rate could look fresh after a restart-and-refetch |

**Reading (ii) is the safer one and the one Dev A proposes**, with the `retrieved_at` fallback
accepted and its weakness disclosed. **But the record above writes `published`, matching reading
(i).** That contradiction is deliberate and is **decision D-G3-10**: Dev A cannot resolve it, because
AD-4 §5's "documents the publication time" is a reading of the provider's words, and
`timestamp_basis` must equal what the adapter emits (AD-5 §2.2). **Whichever is chosen, the record
and the adapter must agree, or AD-5's A-2 startup check fails.**

### 4.2 Two values AD-8 has not approved for this category

AD-8's **26 November 2026 approval covered the `synthetic` column only.** Therefore:

| Value | Status |
|---|---|
| The **"FX, daily reference rate (`scheduled`)"** freshness row | **`[PROPOSED]` in AD-8 §4.2, NOT APPROVED.** §4's numbers are copied from it unchanged. They satisfy AD-4 §7's `live ≤ stale ≤ unavailable` ordering (null ≤ 1.5 d ≤ 7 d), so AD-5's **A-2** startup check would pass — but the row itself still needs the owner. **D-G3-11** |
| The **plausibility bounds** | **AD-8 §4.4 approved the synthetic category only.** EUR/USD 0.50–2.00 is **Dev A's proposal**: wide enough to pass any plausible rate, narrow enough to reject a decimal shift or an inverted quote. Needs the owner. **D-G3-11** |

## 5. Expected absence on closing days (V-8, drafted)

A TARGET closing day produces **no rate**. Treating that as staleness would show a false fault every
weekend. Proposed rule:

1. **Absence of a publication on a non-publication day is `expected`, not an outage.** AD-5 §9's
   outage trigger — consecutive failures, or silence beyond a multiple of the interval — must **not**
   count a day on which no publication was due.
2. **Age keeps running.** AD-4 §7 is explicit that a source outage does not refresh or reset age, so
   **Friday's rate legitimately becomes stale over a long weekend**: `stale_after_ms` of 1.5 days
   makes Friday's value stale by Sunday. **That is correct and must not be "fixed"** by widening the
   threshold to hide weekends — the value genuinely is a day and a half old.
3. **The display therefore must say two things at once** — "stale" and "no publication was due" — so
   AD-9 must distinguish *the source is failing* from *the source published nothing because it was
   closed*. **This is a real gap: AD-9 has no such state today.**
4. **The calendar is configuration, not code**, and **V-4 did not read the specific dates**, so the
   rule above is deliberately expressed without a hard-coded calendar.

**Not agreed.** Under **D-26** the Dev B agreement AD-5 §9 contemplates cannot occur. **D-G3-8.**

## 6. AD-5 §2.5 evidence pack — the eight required items

| # | AD-5 §2.5 item | Where |
|---|---|---|
| 1 | Interface stated as it is | **`scheduled`.** Not streaming, not a feed, not a WebSocket. §1, §4; evaluation C-2 |
| 2 | Rate limits, quotas, cost, and the self-imposed ceiling | §2 V-5 — none documented **[unverified]**; ceiling in §4 `rate_limits.self_imposed` |
| 3 | Licence/terms covering ingestion, storage, retention, display to pilot users | §3.1, §3.2; **unresolved as D-G3-2** |
| 4 | Retention and redistribution limits | §3.3 → §4 `retention_policy_ref`, `redistribution` |
| 5 | Reliability and published outage history | **None found [unverified].** No SLA, no status page. The real risk is scheduled non-publication (§5), not downtime |
| 6 | The full proposed registry record | §4, with §4.1 and §4.2's open values |
| 7 | Authentication and credential handling, **no credential in the pack** | §2 V-7. Keyless; `credential_ref: null`; **no credential appears in this document** |
| 8 | A statement that the source carries **no bridge liquidity or congestion telemetry** | **Stated: the ECB publishes no CBDC bridge liquidity, congestion, capacity or venue data of any kind. Nothing in this feed could be mistaken for bridge telemetry, and no ECB value will be presented as such.** §0; proposed as a term of approval |

## 7. AD11-D5 provenance isolation — exactly what must change

**The problem, concretely.** Today `ObservationEvent.provenanceClass` defaults to `'synthetic'` and
is constrained to AD-4's four classes by `ObservationEvent_provenanceClass_check` (migration
`20261203190000`). Separation of observed from synthetic rows is **by query predicate and that CHECK
constraint, not by privilege** — recorded as 3.4-S **L-5**, 3.6-S **L-2**, and again at 3.7-S.
**AD11-D5 decided "table or schema + roles"**, and AD-11 §3 says in terms that **a
`provenance_class` column is not enough by itself**. AD-11 §11 item 6 is the test: *an observed-only
query returns zero synthetic rows.*

Every synthetic milestone therefore carried the same term: **real observed data must not be admitted
on this path.** Admitting EUR/USD as `provenance_class: real` is precisely that admission.

**The changes required, each already drafted and none applied:**

| # | Change | Where it already exists | Status |
|---|---|---|---|
| **I-1** | `CREATE VIEW "ObservationEventObserved"` = rows whose class ∈ (`real`,`derived`); `CREATE VIEW "ObservationEventSynthetic"` = class ∈ (`synthetic`,`assumed`) | `PHASE3_34S4_MIGRATION_PROPOSAL.md` **Part C**, drafted in full | **NOT APPLIED** |
| **I-2** | `CREATE ROLE cbdc_observations_observed_reader NOLOGIN`; `GRANT USAGE ON SCHEMA public`; `GRANT SELECT` on the observed view; **`REVOKE ALL ON "ObservationEvent"`** from it | Part C | **NOT APPLIED.** This is the one that bites: creating a role and revoking a privilege **alters AD-11 Part A**, the only database enforcement in effect, which **E-12 does not cover** — E-12 covers additive schema proposals only |
| **I-3** | A **second database credential** in the backend's configuration, so a connection can actually use that role | Part C's own note | **NOT DESIGNED.** A **security decision, not a migration**: it adds a credential to a service that today needs none beyond `cbdc_app` |
| **I-4** | Reads of observed data go through the view on that role, never through `ObservationEvent` directly | No code exists | **NOT WRITTEN.** 3.3-L work |
| **I-5** | The AD-11 §11 item 6 test — **an observed-only query returns zero synthetic rows** — asserted live against the role, in the shape `verify-db-roles.mjs` already uses | No such test exists | **NOT WRITTEN** |
| **I-6** | **AD11-D11:** does the observation writer stay shared `cbdc_app`, or become a distinct role with its own pool and timeouts? Its provisional answer is **(c), a distinct role** — and 3.7-S's handoff grants went the **other way**, granting `cbdc_app` itself `SELECT, INSERT` on `ObservationEvent` | `PHASE3_37S_HANDOFF_GRANT.md`; AD-11 §12 | **PROVISIONAL AND NOW IN TENSION.** Admitting real data on a path where `cbdc_app` is the observation writer takes the opposite of AD11-D11's provisional answer. **Must be settled, not inherited** |
| **I-7** | The retention consequence: AD-11 §9 extends `cbdc_retention` to **observed P-2 rows past their source's approved retention**, per-source from the registry | AD-11 §8, §9 | **NOT APPLIED and unenforced** (3.6-S L-3). `cbdc_retention` is granted **nothing** today |

**The honest reading of Part C's own note.** Part C says the difference between Part B and Part C is
"**defence in depth, not correctness of the current path**" — and that is true **of the synthetic
path**. It stops being merely defence in depth the moment real data shares the table, because the
term that made Part B sufficient — *synthetic-only; real observed data must not be admitted* — is
exactly the term being lifted. **I-1 to I-3 and I-5 are prerequisites for real-data ingestion, not
hardening to follow it.**

**Scale, so this is not read as bigger than it is:** two views, one role, three grants, one revoke,
one extra credential, one test. It is small. It is also the first change to **AD-11 Part A**, which
every milestone so far has preserved unchanged — so its size is not the point, its status is.

## 8. Gate 3 prerequisites vs 3.3-L authorization

**Two separate decisions.** Gate 3 approves **a provider's data**; it authorizes **no code**.

### 8.1 Gate 3 prerequisites — what must be true to decide Gate 3

| # | Prerequisite | Status |
|---|---|---|
| G3-P1 | A provider named and a desk evaluation recorded (O-1, O-2) | **Done** — evaluation v0.1 |
| G3-P2 | The §6 AD-5 §2.5 evidence pack, all eight items | **Done**, with items 2 and 5 **[unverified]** and item 3 unresolved |
| G3-P3 | The AD-13 §3.1 common template filled: gate, capability, environment, decision, commit, evidence list, **not shown**, reviews, wording review, waivers, approver, records kept | **Not done.** This package is the evidence list, not the record. The record is the owner's to write |
| G3-P4 | **D-G3-2** — the licence and informational-use reading | **OPEN. Gating** |
| G3-P5 | D-G3-3, D-G3-5 to D-G3-8, D-G3-10, D-G3-11 | **OPEN** — §9 |
| G3-P6 | Technical review by Dev A **and Dev B** (scope D-19; AD-5 O-4) | **Not satisfiable** — §10 |
| G3-P7 | **D-20** second review, Dev A being author and prospective lead | **NOT SATISFIED** — §10 |
| G3-P8 | A **wording review** of UI strings and status documents against scope §1.3 and §6 (AD-13 §3.1; T-8) | **Not done.** §3.2's labels and D-G3-5's "real-time" correction are its subject |
| G3-P9 | The decision recorded in writing with its evidence and any waiver (exit criterion 10) | Pending the decision |

**Note on G3-P2 items 2 and 5.** AD-13 §2.6 requires measured or recorded evidence. Rate limits and
outage history are **absent from the provider's published documentation**, not merely unmeasured by
us. If the owner approves Gate 3, the approval rests on **"no documented limit and no published
outage history"** — a fact about the provider, which should be recorded as a **waiver**, not as a
satisfied criterion.

### 8.2 3.3-L prerequisites — separate, later, additional

A Gate 3 approval does **not** start 3.3-L. 3.3-L additionally needs:

| # | Prerequisite | Status |
|---|---|---|
| L-P1 | **An authorization of its own**, in the shape of the `PHASE3_3xS_AUTHORIZATION.md` records | **Does not exist** |
| L-P2 | Registry activation O-5: the record at `status: active` with its decision reference, the egress allowlist and credential provisioning | Blocked on Gate 3 |
| L-P3 | **AD11-D5 isolation I-1 to I-3 and I-5** applied, and **AD11-D11 (I-6)** settled | **NOT APPLIED** — §7 |
| L-P4 | **The live-transport set**, never exercised: TLS handshake failure, DNS failure, socket reset, redirect following, **A-9 T-5 egress**. **S6 TLS/HSTS is not implemented** (3.7-S Q-3; E-7, M-7 open) | **OPEN.** The first ECB call would be this project's **first real network egress** |
| L-P5 | **A real `scheduled` adapter**, a once-daily poll, and §5's expected-absence handling | Not written |
| L-P6 | **A quarantine release path for `fx_rate`** — AD-12 §6.2 leaves it **`[OPEN]`** (3.6-S L-5) | **OPEN. An approved FX provider still has no specified way out of quarantine** |
| L-P7 | `REVIEW_QUEUE`, `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`, `OBSERVABILITY` and the rest stay **off by default**; D-24 defaults unchanged | Holds today |
| L-P8 | AD-8's **unapproved** daily-reference-rate freshness row and plausibility bounds (§4.2) approved | **OPEN** — D-G3-11 |

**What Gate 3 alone would permit:** recording the decision, and nothing else. **AD-5 §2.3 marks O-5
"No" before Gate 3, and L-P1 gates it after.** Gate 3 is necessary and not sufficient.

**Gate 4 is not engaged.** Per the 3.7-S correction, Gate 4 blocks **exposure beyond the private
development environment**. Ingesting ECB data privately needs Gate 3 and the 3.3-L authorization,
**not** Gate 4 — but **showing** it to anyone outside the private environment needs Gate 4 and its
**E-8** external security review, which **D-26 §1.1** says solo approval cannot substitute for.

## 9. Remaining owner decisions

Carried from the evaluation, **minus the two closed in §1**, plus four new.

| # | Decision | Status |
|---|---|---|
| ~~D-G3-1~~ | Candidate choice | **CLOSED — ECB** (§1) |
| **D-G3-2** | Does the ESCB free-reuse policy, read with "information purposes only" and the strong discouragement of transaction use, **permit this project's ingestion, storage, retention and display to named pilot users?** | **OPEN — GATING.** §3.2 states the case and both counter-readings. A negative answer refuses Gate 3 |
| **D-G3-3** | Accept **attribution** ("Source: ECB statistics"), the **disclaimer** and the **unchanged-data** obligation; and confirm the **third-party-data exclusion** does not reach the reference rates | **OPEN.** Binds the UI. §3.1 |
| ~~D-G3-4~~ | Subject coverage | **CLOSED — option (a), EUR/USD only** (§1) |
| **D-G3-5** | Accept a source that is **never live** (`live_max_age_ms: null`) as the first real provider, and correct Phase 3's **"real-time" vocabulary** wherever it would mislead about this source | **OPEN.** Feeds the G3-P8 wording review |
| **D-G3-6** | Confirm the retention and redistribution terms, **knowing AD-11 retention is unenforced** | **OPEN** |
| **D-G3-7** | Accept the self-imposed ceiling: 1 fetch per publication, ≤ 3 retries, ≤ 6 requests/day | **OPEN** |
| **D-G3-8** | **Expected absence** on TARGET closing days: adopt §5's rule, and decide what AD-9 shows when a value is legitimately stale **because no publication was due** — a state AD-9 does not have | **OPEN** |
| **D-G3-9** | Approve / condition / refuse / defer, recorded with reviewers and waivers | **OPEN** |
| **D-G3-10** | **NEW.** `source_timestamp`: reading **(i)**, 16:00 CET as a documented publication time, or **(ii)**, date-only with `source_timestamp` **null** and the `retrieved_at` fallback? §4's record says (i); Dev A proposes (ii) | **OPEN.** The record and the adapter must agree or A-2 fails |
| **D-G3-11** | **NEW.** Approve AD-8 §4.2's **"FX, daily reference rate (`scheduled`)"** freshness row and §4.4 plausibility bounds for a **non-synthetic** category — AD-8's 26 November approval covered the **synthetic column only** | **OPEN** |
| **D-G3-12** | **NEW.** **AD11-D11 (I-6):** does the observation writer stay shared `cbdc_app` — as 3.7-S's handoff grants made it — or become the distinct role AD11-D11 provisionally chose, before real data is admitted? | **OPEN.** §7 |
| **D-G3-13** | **NEW.** **Apply Part C (I-1 to I-3, I-5)**, altering AD-11 Part A for the first time, or refuse real-data ingestion until it is applied. **These are the only two options:** accepting Part B as sufficient is not available once real data shares the table (§7) | **OPEN.** A prerequisite to 3.3-L, not to Gate 3 |

## 10. D-20 and D-26 — recorded, not satisfied

**D-20's independent second-review requirement is NOT SATISFIED, and no approval is claimed.**

- **Scope D-19** names **Dev A and Dev B** as Gate 3's technical reviewers. **Under D-26 the project
  owner is the sole technical reviewer and approver**, and a gate review is recorded as
  `review: owner (solo), no independent reviewer`. **There is no Dev B.** The reviewer names in
  these documents are role labels in a solo project.
- **D-20** requires a second reviewer where the approver also leads the work under review. **Dev A
  authored this package and would lead 3.3-L; the owner would approve it.** D-26 records D-20 as
  **"Not satisfiable, and not claimed"**, replaced by a **mechanical** second check — a written
  self-review checklist plus the test suites. **D-26 states in terms that a mechanical check is not
  equivalent to human review.**
- **No reviewer is invented here. No sign-off is recorded. No finding is attributed to anyone.** No
  part of this document may be read as a technical review having occurred.
- **Consequence for Gate 3:** it can be **decided** under D-26, as a documented solo decision with
  **G3-P6 and G3-P7 recorded as unsatisfied**. It **cannot** be recorded as having passed
  independent review. For **Gate 4**, **D-26 §1.1** says solo approval **cannot** substitute for the
  **E-8** external security review; Gate 3 has no equivalent external requirement, which is a
  **difference in the record, not a finding that Gate 3 deserves less scrutiny**.

## 11. Limitations

| # | Limitation |
|---|---|
| **M-1** | A **desk package**. No figure here is measured. AD-13 §2.6 excludes it from being gate evidence in itself |
| **M-2** | **V-1 rests on the owner's assertion**, not on a reading of the ECB's list. Dev A did not and could not read it without a provider fetch. **No decision here depends on it** (§2) |
| **M-3** | Items marked **[unverified]** — rate limits, quotas, cost, SLA, outage history, retention ceiling — **must not** enter a Gate 3 record as satisfied criteria. §8.1 proposes recording them as a **waiver** |
| **M-4** | V-4 confirmed TARGET closing days **in principle only**; no specific calendar was read, and none is hard-coded |
| **M-5** | The licence analysis is **Dev A's reading of published terms, not legal advice**, and is subordinate to D-G3-2 |
| **M-6** | **No independent human review** of this document (D-26). D-20 unsatisfied (§10) |
| **M-7** | §4's registry record carries a **deliberate internal contradiction** at `timestamp_basis` (§4.1, D-G3-10). **It must not be committed to any registry in this state** |
| **M-8** | AD-9 has **no state** for "legitimately stale because no publication was due" (§5 item 3). A real gap, surfaced not solved |
| **M-9** | `fx_rate` has **no specified release path out of quarantine** (AD-12 §6.2 `[OPEN]`; 3.6-S L-5), so an approved provider's first real event has nowhere defined to go |
| **M-10** | The three non-FX event types are unevaluated and out of scope |
| **M-11** | Every URL in §2 is cited as the authoritative source **to be read at the Gate 3 decision**; only V-2, V-3 and V-5 were read as documentation in preparing this package |
