# Gate 3 Owner Decision Record — ECB Euro FX Reference Rates, EUR/USD Only

**Status:** `[PREPARED FOR DECISION]`. **Gate 3 is NOT approved. 3.3-L is NOT authorized.**
Nothing in this document approves, authorizes or starts anything.
**Date:** 5 December 2026. **Branch:** `feature/phase3-target-b`. **Prepared by:** Dev A. **v0.2.**

**SUPERSEDED as a decision document, 5 December 2026: Gate 3 is APPROVED.** The decision is
`PHASE3_GATE3_APPROVAL.md` v1.0, which resolves D-G3-2, 3, 5 to 9 and 11, makes L-C1 to L-C5
binding, records waivers W-A and W-B, and completes the wording review. **D-G3-12 and D-G3-13 are
carried as proposed 3.3-L implementation decisions**, in `PHASE3_33L_AUTHORIZATION.md` §4 — not
Gate 3 prerequisites. This document stands as the prepared analysis behind that decision; §2.1,
§3 and §4.2 remain the current reasoning on licensing, timestamps and privileges.

**Owner position recorded, 5 December 2026:** the **informational-use, attribution, freshness,
scheduled-fetch and private-pilot restrictions are accepted in principle**. That is an in-principle
acceptance of the §2 conditions and §3's freshness treatment, **not a Gate 3 approval** — the open
decisions listed in `PHASE3_GATE3_O3_ECB_EVIDENCE.md` §9, with §5's recommendations, remain the
owner's, and Gate 3 stays undecided.

**v0.2 changes, on the owner's correction of 5 December 2026:** §2.1 is new — the third-party-data
uncertainty, clarified without claiming legal certainty. **§4.1 is corrected and its earlier
recommendation withdrawn:** granting `cbdc_app` SELECT on **both** provenance views leaves one role
able to read both families, so it does **not** establish the role-based separation AD11-D5 requires.
§4.2 replaces it. **D-G3-12 and D-G3-13 are re-recommended accordingly** (§5), and prerequisite 3 in
§5.1 is restated. §3's approximate-publication-time limitation and §6's D-26 disclosure are
unchanged.
**Approved under D-26: no independent human review exists for this document.**

**Reads with, and does not repeat:** `PHASE3_GATE3_PROVIDER_EVALUATION.md` v0.1 (O-2 desk
evaluation) and `PHASE3_GATE3_O3_ECB_EVIDENCE.md` v0.1 (O-3 package, V-1 to V-9, draft registry
record). The provider evaluation is **settled and not reopened**: candidate **ECB**, subject
**EUR/USD only**, option (a), the other three pairs **synthetic**.

**AD-13 §3.1 template fields this record does NOT fill:** Decision, Approver, signature and date —
**the owner's**; Reviews and Wording review — see §6. The rest is below.

| Field | Content |
|---|---|
| Gate, capability | **Gate 3**, per provider: the ECB's data in any environment, recorded samples and fixtures included (D-5, D-17) |
| Environment | The **private development environment** only. Exposure beyond it is Gate 4's, CLOSED |
| Commit | `c915532` (O-3 package) and this commit |
| Not shown | No measurement, no provider contact, no fixture, no code. §7 |

## 1. Currency-list evidence (documentary, not a rate-table check)

**Documentary source:** ECB, *Framework for the euro foreign exchange reference rates*, revision
dated **23 June 2026**
(`https://www.ecb.europa.eu/stats/pdf/exchange/Frameworkfortheeuroforeignexchangereferencerates.en.pdf`),
read as documentation on **5 December 2026**.

**What it establishes — inclusion *criteria*, which is stronger than a snapshot:** the reference
rates cover the **official currencies of non-euro-area EU Member States** and **world currencies
with the most liquid active spot FX markets**; they are determined daily at about **14:10 CET** with
the calculation agents and published at about **16:00 CET** on each **working day**, quoted as
**foreign currency per one euro**, for **information purposes only**, with transaction use
**strongly discouraged**.

**What is recorded about AED, and how:**

| Claim | Basis | Strength |
|---|---|---|
| **EUR/USD is published** | The framework's criteria; USD is the most liquid spot market there is | Documentary, safe |
| **AED is not published** | **(a)** the framework's criteria — the **UAE is not an EU Member State**, and the dirham is **pegged to the USD**, so it has no liquid *independent* spot market of the kind the second criterion selects; **(b)** the owner's assertion of 5 December 2026 | **Criteria-based inference plus owner assertion.** Not a transcription |

**Explicitly not claimed.** The **enumerated currency list was not transcribed**, and **the current
rate table was NOT checked** — that page *is* the rate table, so opening it is a provider data fetch
barred by D-17. Secondary sources disagree even on the count ("about 30" against the Bank of
Greece's "32"), so no count is asserted here.

**Why this is sufficient.** It does not need to be load-bearing. **EUR/USD's presence** rests on the
framework's criteria. **AED's absence changes nothing**: option (a) keeps AED/MXN synthetic
regardless of the reason. **V-1 is closed as documentary evidence of the criteria, and remains
unverified as a transcription of the list** — and no decision below depends on the latter.

## 2. Licensing decision — prepared, conditional, informational use

**Prepared for the owner as D-G3-2. Not decided here.** The recommendation is **APPROVE, subject to
the five conditions below**, on this reasoning: the project **executes nothing** — allocations are
simulated against synthetic bridge state, and an observation is **never a PPO input** (AD-6's engine
boundary). A displayed rate prices, settles and converts nothing, so the use is **informational**
and the ECB's discouragement of transaction use is not engaged. The two counter-readings stand
recorded in `PHASE3_GATE3_O3_ECB_EVIDENCE.md` §3.2 and are not re-argued; conditions L-C2 and L-C5
answer them.

| # | Condition | Obligation it discharges |
|---|---|---|
| **L-C1** | **Attribution.** Every displayed ECB value carries **"Source: ECB statistics"** and the value's **timestamp** | ESCB usage policy; AD-4 §8.1 already requires source name and timestamp |
| **L-C2** | **Disclaimer and information-only label.** Every displayed value carries the **ECB disclaimer by reference** and **"Reference rate — information only, not a transactable price"** | The ECB disclaimer; the informational-use statement. **A UI-binding term** |
| **L-C3** | **Integrity.** The rate is stored and displayed **as published**, in standard format: no rounding, no rescaling, no inversion, no crossing, no derived value. Decimal strings end to end (AD-4 §4) | "Data and metadata unchanged"; "as published, in standard format" |
| **L-C4** | **Redistribution bounded.** `redistribution: pilot users only`, inside the private environment. **No public exposure** — that is Gate 4's, CLOSED, and its **E-8** external review, which **D-26 §1.1** says solo approval cannot substitute for | ESCB policy; scope D-16 |
| **L-C5** | **Third-party data.** The approval is **limited to the ECB's own published reference rates** and extends to **no** contributor, calculation-agent or vendor data reached through the same interface. **If any ECB value is identified as third-party data, this approval does not cover it** and the source is suspended pending the originator's permission | "Free reuse does not extend to third-party data without the originator's prior permission". **The one condition that could not be resolved from the published terms** |

**Two further terms of approval, carried from the O-3 package:**

- **No-bridge-telemetry (AD-5 §2.5(8)):** the ECB publishes **no** CBDC bridge liquidity,
  congestion, capacity or venue data, and no ECB value will be presented as such.
- **Waiver, recorded not hidden (AD-13 §2.6):** the provider publishes **no rate limit, no quota, no
  cost schedule, no SLA and no outage history** that was found. Approval rests on their **absence
  from the provider's documentation**, which is a fact about the provider, and belongs in the record
  as a **waiver**, not as a satisfied criterion. The self-imposed ceiling — **1 fetch per
  publication, ≤ 3 retries, ≤ 6 requests/day** (D-G3-7) — stands independently of it.

### 2.1 The third-party-data uncertainty (L-C5), clarified — not resolved

**No legal certainty is claimed here, and none is available from the published terms.** What follows
is the uncertainty stated precisely enough to be decided as a risk.

**The two things that must not be conflated:**

| | What it is | Status under the ESCB policy |
|---|---|---|
| **The published reference rate** | A single daily figure per currency, **computed by the ECB** under its own documented framework and **released under the ECB's name** as an ESCB statistic | **Plausibly the ECB's own publicly released statistic**, and so within free reuse |
| **The contributors' underlying quotes** | The inputs concerted with the calculation agents at about 14:10 CET | **Plausibly third-party data** — and **not published, not obtained and not requested** by this project |

**The reasoning, stated as a reading and not as a conclusion.** The ECB's framework describes the
rate as *determined* by the ECB with the calculation agents, and the ECB publishes the result as its
own statistic. The free-reuse policy covers *publicly released* ESCB statistics; the third-party
exclusion covers *third-party data*. On the natural reading the published rate is the former and the
contributors' quotes the latter — so this project, which ingests only the published figure, stays
inside free reuse. **But the policy does not say so in terms**, and a derived statistic computed from
third-party inputs is exactly the case it leaves unaddressed. **That gap is real and this document
cannot close it.**

**Why the risk is nonetheless bounded:**

1. **Only the published figure is ingested.** No contributor, agent, vendor or quote-level data is
   obtained — there is no interface to it and none is sought.
2. **L-C5 makes the approval self-limiting.** It covers the ECB's own published reference rates and
   nothing else, and **suspends the source** if any value is identified as third-party data.
   A suspension stops the adapter and withdraws display without deleting history (AD-5 §2.4).
3. **The exposure is small and private.** One pair, one daily figure, pilot users only, inside the
   private development environment. **Gate 4 is CLOSED**, so no public redistribution is possible
   without a separate decision and the **E-8** external review.

**How it could actually be resolved, neither being done here:** a **documentation enquiry** to ECB
statistics asking in writing whether free reuse covers the published reference rates — which is
correspondence about terms, **not** a data request, and therefore permissible before Gate 3 — or a
**legal review**, which this project has not commissioned and Dev A cannot substitute for.

**What the owner is therefore deciding (D-G3-3):** not whether reuse is lawful, but **whether to
proceed on the stated reading with L-C5 as the containment**, with the residual uncertainty
**recorded as a known, unresolved licensing risk** rather than treated as settled.

## 3. D-G3-10 resolved — reading (i), with the fallback forbidden

**Decision recommended: reading (i).** `source_timestamp` = **the published date at 16:00 CET,
converted to UTC**; `source_timestamp_basis: published`; `timestamp_basis: published` in the
registry, as drafted. **The §4.1 contradiction in the O-3 package is hereby closed**, and the record
may be committed once Gate 3 and 3.3-L permit it (M-7 discharged).

**Why (ii) is rejected, which is the substance of the question.** Reading (ii) sets
`source_timestamp` null, so AD8-Q6's fallback measures age from **`retrieved_at`** — *our fetch*.
**A rate published a week ago, fetched a minute ago, would have an age of one minute and display as
fresh.** That is exactly the failure to be prevented, and it is not a corner case: it is the
**normal** behaviour of a restart, a redeploy or a manual refetch. Reading (i) measures age from
**publication**, so a week-old rate is a week old no matter when it was fetched.

**AD-4 §5 permits (i).** Its bar is that `source_timestamp` is null *unless the provider documents
the publication time* — and V-3 shows the ECB **does** document it, in the framework, as part of a
published daily procedure. This is not an invented time; it is the documented one.

**Three guards, so (i) cannot be weakened in implementation:**

| # | Guard |
|---|---|
| **G-1** | **The `retrieved_at` fallback is FORBIDDEN for this source.** `source_timestamp_basis` is `published`, **never** `none`. An envelope from this source with a null `source_timestamp` is a **validation failure**, not a fallback — so no code path exists by which a fetch time can become this source's age |
| **G-2** | **Age is never reset by a fetch, a refetch, a restart or a replay.** AD-4 §5 already requires replay and redelivery to keep original timestamps, and AD-4 §7 that an outage does not reset age. A refetch of an unchanged rate produces the **same** `source_timestamp` and therefore the **same** age — and, by AD-5 §8's identity keys, the same event |
| **G-3** | **Withdrawal is on age, not on arrival.** `unavailable_after_ms` 7 days is evaluated against `source_timestamp`, so a stale rate is withdrawn from display however recently it was retrieved. `live_max_age_ms: null` means **never Live** regardless |

**The residual, disclosed:** "**about** 16:00 CET" carries a few minutes' imprecision, so
`source_timestamp` is accurate to minutes, not to the second. Against a **1.5-day** staleness
threshold and a **60 s** clock tolerance this is immaterial, and it is recorded rather than smoothed
over. The imprecision is **in the provider's wording**, not in our clock.

## 4. Does Part C enforce isolation while `cbdc_app` keeps base-table access? No.

**Finding: Part C as drafted enforces nothing on the path that serves observations.**

Part C creates `cbdc_observations_observed_reader`, grants it SELECT on the observed view and revokes
its access to the base table. But **the backend serves observations as `cbdc_app`**, which retains
`SELECT, INSERT` on `ObservationEvent` from the 3.7-S handoff grants. A new role that no connection
uses constrains no query. Worse, it would **read as** privilege-level isolation in the record while
AD11-D5 stayed unimplemented in fact — the gap 3.4-S L-5, 3.6-S L-2 and 3.7-S each disclosed. Part C
only becomes enforcement together with **I-3** (a second credential) and **I-4** (the read path
moved onto that role), and even then `cbdc_app`'s own SELECT on the base table remains a standing
mixing path.

### 4.1 WITHDRAWN — granting `cbdc_app` both views is not role-based separation

**v0.1 recommended** keeping one application role: revoke `cbdc_app`'s SELECT on `ObservationEvent`,
grant it `SELECT ("seq")` for the one `RETURNING` insert, and **grant it SELECT on both provenance
views**. **That recommendation is withdrawn. The owner's correction is right and the error was
Dev A's.**

**Why it fails.** AD11-D5 decided **"table or schema + roles"**, and AD-11 §3 states that a
`provenance_class` column is not enough **by itself**; AD-11 §11 item 6 is the test that *an
observed-only query returns zero synthetic rows*. A single role holding SELECT on **both** views can
read both families, and nothing stops a query joining or unioning them. What v0.1 closed was the
**base-table mixing path**; **role-based separation it did not establish**, because separation by
definition needs the privilege boundary to fall **between** the families, and with one grantee it
falls around both. Calling that AD11-D5 would have repeated Part C's own defect in a smaller form —
a record that reads as privilege isolation while the privileges separate nothing.

**The general point, which constrains every option below:** provenance separation **by privilege**
requires at least **two grantees**, hence at least **two connections**. There is no
single-credential design that satisfies AD11-D5. The minimum is therefore not zero new credentials;
it is **one**.

### 4.2 Minimum defensible design for 3.3-L — recommended

**One new role and one new credential: the observed reader. `cbdc_app` keeps the synthetic path it
already serves and loses all access to observed rows.**

```sql
-- The two views (Part C, unchanged).
CREATE VIEW "ObservationEventObserved" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('real', 'derived');
CREATE VIEW "ObservationEventSynthetic" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('synthetic', 'assumed');

-- Writer and synthetic reader: the existing role, narrowed.
REVOKE SELECT ON "ObservationEvent" FROM cbdc_app;
GRANT  SELECT ("seq") ON "ObservationEvent" TO cbdc_app;      -- for RETURNING "seq" only
GRANT  SELECT ON "ObservationEventSynthetic" TO cbdc_app;     -- synthetic only. NOT the observed view
-- INSERT on "ObservationEvent" is UNCHANGED. No DELETE, no UPDATE, no TRUNCATE.

-- Observed reader: the one new role, reads nothing else.
CREATE ROLE cbdc_obs_reader_observed LOGIN;
GRANT USAGE  ON SCHEMA public TO cbdc_obs_reader_observed;
GRANT SELECT ON "ObservationEventObserved" TO cbdc_obs_reader_observed;
-- No INSERT, no UPDATE, no DELETE, no base-table privilege of any kind.
```

**What this establishes, in AD11-D5's own terms.** The privilege boundary falls **between** the
families: **no role can read both.** `cbdc_app` cannot read a `real` or `derived` row at all, and
`cbdc_obs_reader_observed` cannot read a synthetic one or write anything. An observed-only query
returns zero synthetic rows **because the privilege forbids it**, not because a predicate was
written correctly — which is what makes AD-11 §11 item 6 **enforced** rather than satisfied.

**Why the writer keeps `SELECT ("seq")`.** `replayStore.ts:75` does
`INSERT INTO "ObservationEvent" … RETURNING "seq"`, and `RETURNING` needs SELECT on the columns
returned. A column-scoped grant on `seq` keeps that insert working while leaving every data column
unreadable. A bare sequence integer is not observation content. This is the shape 3.7-S already used
for the column-scoped UPDATE on the two cursors.

**What it costs.**

| Cost | Detail |
|---|---|
| One new credential | `cbdc_obs_reader_observed` in the backend's configuration — **a security decision, not a migration**, and the item Part C never designed (I-3) |
| A second pool | The observed read path connects as the new role; the synthetic path is untouched |
| Three reads moved | `replayStore.ts:93` (`payloadHash` by `eventId`) and the replay queries at `:199` and `:218` must read a view, and the observed ones must do so **on the new role**. That is **I-4**: **3.3-L code work, not a documentation claim** |

| Option | New roles | New credentials | Satisfies AD11-D5 | Verdict |
|---|---|---|---|---|
| Part B alone (today) | 0 | 0 | **No** — predicate only | Sufficient for synthetic-only; **not** once real data shares the table |
| Part C as drafted | 1 | 1 | **No** — the role is unused; `cbdc_app` keeps base SELECT | **Not recommended** |
| §4.1 (v0.1, withdrawn) | 0 | 0 | **No** — one grantee reads both views | **Withdrawn** |
| **§4.2, recommended** | **1** | **1** | **Yes** — no role reads both families | **Recommended** |

**Three honest caveats.** (1) **Writer and synthetic reader remain the same role**, `cbdc_app`: the
separation achieved is **between provenance families**, which is what AD11-D5 asks, and **not**
between writing and reading, which is AD11-D11's concern and stays open. (2) `REVOKE SELECT` and
`CREATE ROLE` **alter AD-11 Part A**, the only database enforcement in effect; **E-12 does not cover
it**, so it needs the owner's explicit authorization, exactly as Part C would. (3) **Untested** —
see N-5.

## 5. Recommendations: D-G3-11 to D-G3-13, and the minimum 3.3-L set

| # | Decision | Recommendation |
|---|---|---|
| **D-G3-11** | AD-8 §4.2's daily-reference-rate freshness row and the plausibility bounds | **Approve, narrowly: for `ecb.fx.reference` only, not for the whole category.** Values unchanged — interval 86 400 000; `live_max_age_ms` **null**; stale 129 600 000; unavailable 604 800 000; tolerance 60 000 — which satisfy AD-4 §7's ordering, so AD-5's **A-2** check would pass. Plausibility **EUR/USD 0.50–2.00**: wide enough for any plausible rate, narrow enough to reject a decimal shift or an inverted quote. **The narrow form leaves the general category open**, so one source does not silently set the rule for the next |
| **D-G3-12** | AD11-D11: shared `cbdc_app` or a distinct observation writer | **Settle as option (a), shared `cbdc_app` as the writer, for 3.3-L only; keep (c) as the approved future design.** §4.2 answers **provenance** separation, which is AD11-D5's; AD11-D11 is about **failure isolation** — the writer's own pool and timeouts (AD-3 H-7) — a different concern with no evidence yet that it binds. (a) is also what 3.7-S's handoff grants already made true, so this **records reality rather than adding a second unimplemented provisional**. **Disclose** that `cbdc_app` is both writer and synthetic reader (§4.2 caveat 1) |
| **D-G3-13** | Apply Part C, or refuse real ingestion until it is applied | **Neither as framed: apply §4.2.** Part C as drafted **should not be applied** — it would enter the record as isolation while enforcing none (§4) — and **Part B alone is not available** once real data shares the table. §4.2 is Part C's two views plus the grants that make the boundary fall **between** the families, at the same cost Part C already implied: **one role, one credential**. **v0.1's zero-credential variant is withdrawn** (§4.1) |

### 5.1 Minimum 3.3-L prerequisites

**The two decisions stay separate.** **Gate 3** decides one thing: whether the ECB's data may be
ingested at all, in any environment, this one included (D-5, D-17). It is decided on §1's evidence,
§2's licensing conditions and §3's freshness treatment — **and on nothing below.** Items 2 to 7 are
**not Gate 3 criteria**: requiring them would conflate a provider's licence with our readiness to
build, and AD-5 §2.3 deliberately puts the Gate 3 decision at **O-4**, before any of it. Conversely
**a Gate 3 approval starts nothing**: O-5 and O-6 both follow it, and item 2 gates them.

With the above decided, 3.3-L's **necessary and sufficient** set is:

| # | Prerequisite |
|---|---|
| **1** | **Gate 3 approved** for `ecb.fx.reference`, recorded per AD-13 §3.1 with the L-C1 to L-C5 conditions, the §2 waiver and the §6 review disclosure |
| **2** | **A 3.3-L authorization of its own** — it does not exist, and Gate 3 does not supply it |
| **3** | **The §4.2 privilege design** applied — the two views, `cbdc_app` narrowed to the synthetic view plus `SELECT ("seq")`, and the new `cbdc_obs_reader_observed` role — asserted live by `verify-db-roles.mjs`, **including the negative assertions**: `cbdc_app` cannot read the observed view, and the new role can read neither the synthetic view nor the base table. Plus the **AD-11 §11 item 6** test, and **I-4**: the three base-table reads moved to the views, the observed ones on the new role |
| **4** | **The `scheduled` adapter**: a once-daily poll honouring the self-imposed ceiling, §3's three guards, and §5's expected-absence rule (**D-G3-8**, still open) |
| **5** | **A quarantine release path for `fx_rate`** — AD-12 §6.2 leaves it **`[OPEN]`** (3.6-S L-5). Without it an approved provider's first real event has **nowhere defined to go**. This is a specification gap, not a coding task |
| **6** | **The live-transport set**, never exercised: TLS handshake failure, DNS failure, socket reset, redirect following, **A-9 T-5 egress**. The first ECB call is this project's **first real network egress**, and **S6 TLS/HSTS is not implemented** (3.7-S Q-3; E-7, M-7 open) |
| **7** | **D-24 defaults unchanged**: the generator and `GET /v1/latest` stay the service default; every Phase 3 flag stays **off by default**; the new source is **opt-in** |

**Dropped from the earlier list as unnecessary:** a crossing rule, a `derived` adapter path and
oldest-input timestamp handling (option (a) needs none); and **I-7**, observed-data retention — AD-11 retention is
**unenforced for every table today** (3.6-S L-3), so requiring it of this source alone would be a
condition no other path meets. Recorded as a **known unenforced term under D-G3-6**, not a blocker.

## 6. D-26 and D-20 — preserved verbatim in effect

- **Scope D-19** names **Dev A and Dev B** as Gate 3's technical reviewers. **Under D-26 the project
  owner is the sole technical reviewer and approver**, and a gate review is recorded as
  **`review: owner (solo), no independent reviewer`**. **There is no Dev B**; the reviewer names in
  these documents are role labels in a solo project.
- **D-20's independent second-review requirement is NOT SATISFIED.** Dev A prepared this record and
  would lead 3.3-L; the owner would approve it. D-26 records D-20 as **"Not satisfiable, and not
  claimed"**, replaced by a **mechanical** check — a self-review checklist plus the test suites —
  and states in terms that **a mechanical check is not equivalent to human review**.
- **No reviewer is invented. No sign-off is recorded. No finding is attributed to anyone. No
  approval is claimed.** G3-P6 and G3-P7 remain **unsatisfied** and must be recorded as such in the
  decision.
- **The AD-13 §3.1 wording review (G3-P8) has not been done.** Its subject is L-C1 and L-C2's
  labels and **D-G3-5**'s correction of "real-time" wording where it would mislead about a source
  that is **never Live**.
- **Gate 4 is untouched and CLOSED**, and **D-26 §1.1** holds: solo approval cannot substitute for
  the **E-8** external security review.

## 7. What this record does not cover

| # | Limitation |
|---|---|
| **N-1** | **Nothing here is measured.** No provider contact, no fixture, no code, no migration, no registry file written. AD-13 §2.6 excludes desk material from being gate evidence in itself |
| **N-2** | **The current rate table was not checked** (§1). The enumerated currency list was not transcribed; AED's absence rests on the framework's inclusion criteria plus the owner's assertion, and **no decision depends on it** |
| **N-3** | **Rate limits, quotas, cost, SLA, outage history and any retention ceiling are absent from the provider's documentation**, and are proposed as a **waiver** (§2), not as satisfied criteria |
| **N-4** | **L-C5 is unresolved by evidence, and no legal certainty is claimed.** Whether the published reference rate counts as the ECB's own statistic or as a statistic derived from third-party data **cannot be settled from the published terms** (§2.1). L-C5 bounds the risk; it does not answer the question. Resolution would need a written documentation enquiry or a legal review, **neither done** |
| **N-5** | **§4.2's privilege design is untested.** `REVOKE SELECT` with a column-scoped `SELECT ("seq")`, the two view grants and the new role are read from the privilege model and `replayStore.ts`, **not run**. If any other write path uses `RETURNING` on further columns, the grant must widen to those columns; whether the views are usable where the current code expects the base table is likewise unverified. **A 3.3-L verification step, deliberately not asserted here** |
| **N-5b** | **The publication time is approximate.** "**About** 16:00 CET" is the provider's own wording, so §3's `source_timestamp` is accurate to **minutes, not seconds**. Immaterial against a 1.5-day staleness threshold and a 60 s clock tolerance, and **recorded rather than smoothed over**: the imprecision is in the provider's wording, not in our clock |
| **N-6** | **AD-9 has no state for "legitimately stale because no publication was due"** (D-G3-8). Surfaced, not solved |
| **N-7** | **Writer and synthetic reader share `cbdc_app`.** §4.2 separates the **provenance families** by privilege, as AD11-D5 requires; it does **not** separate writing from reading, nor provide AD11-D11 (c)'s failure isolation. **v0.1's claim that no new credential was needed was wrong and is withdrawn** (§4.1) |
| **N-8** | **No independent human review** of this document (§6) |
