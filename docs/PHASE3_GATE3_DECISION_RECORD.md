# Gate 3 Owner Decision Record — ECB Euro FX Reference Rates, EUR/USD Only

**Status:** `[PREPARED FOR DECISION]`. **Gate 3 is NOT approved. 3.3-L is NOT authorized.**
Nothing in this document approves, authorizes or starts anything.
**Date:** 5 December 2026. **Branch:** `feature/phase3-target-b`. **Prepared by:** Dev A. **v0.1.**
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

### 4.1 Smallest defensible privilege design — recommended

**Constrain the role that is actually used, instead of adding one that is not.** Postgres privileges
are per privilege type **and can be column-scoped** — the shape 3.7-S already used for the
column-scoped UPDATE on the two cursors.

```sql
-- The two views (Part C, unchanged).
CREATE VIEW "ObservationEventObserved" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('real', 'derived');
CREATE VIEW "ObservationEventSynthetic" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('synthetic', 'assumed');

GRANT SELECT ON "ObservationEventObserved", "ObservationEventSynthetic" TO cbdc_app;

-- Close the mixing path on the role that is actually used.
REVOKE SELECT ON "ObservationEvent" FROM cbdc_app;
GRANT  SELECT ("seq") ON "ObservationEvent" TO cbdc_app;  -- for RETURNING "seq" only
-- INSERT on "ObservationEvent" is UNCHANGED. No DELETE, no UPDATE, no TRUNCATE.
```

**What this buys that Part C does not:** after it, **no query on the connection that serves
observations can read `payload`, `provenanceClass` or any other column of the base table.** A
defective or hand-written observed-only query cannot return a synthetic row, because the privilege —
not a predicate in the query — forbids reading the base table at all. AD-11 §11 item 6 becomes
**enforced**, not merely satisfied.

**Why `SELECT ("seq")` and not a full revoke.** `replayStore.ts:75` does
`INSERT INTO "ObservationEvent" … RETURNING "seq"`, and `RETURNING` needs SELECT on the columns it
returns. A column-scoped grant on `seq` alone keeps that one insert working while leaving every data
column unreadable. A bare integer sequence value is not observation content.

**What it costs: three reads must move to the views** — `replayStore.ts:93` (`payloadHash` by
`eventId`) and the two replay queries at `:199` and `:218`. That is **I-4**, and it is **3.3-L code
work, not a documentation claim**.

| Option | New role | New credential | Real enforcement | Verdict |
|---|---|---|---|---|
| Part B alone (today) | — | — | **No** — predicate only | Sufficient for synthetic-only; **not** once real data shares the table |
| **Part C as drafted** | 1 | 1 | **No** — unused role; `cbdc_app` keeps base SELECT | **Not recommended** |
| Part C + I-3 + I-4 | 1 | 1 | Partial — `cbdc_app`'s base SELECT remains | More cost, less closure |
| **§4.1, recommended** | **0** | **0** | **Yes**, on the role actually used | **Recommended** |

**Two honest caveats.** (1) It is still **one** application role: it does not separate *writer* from
*reader*, so the insert path and the read path share a credential — defence in depth AD11-D11's
option (c) would add, and §5's D-G3-12 addresses. (2) `REVOKE SELECT` **alters AD-11 Part A**, the
only database enforcement in effect, exactly as Part C would; **E-12 does not cover it**, so it needs
the owner's explicit authorization either way. The recommendation reduces the change, not its status.

## 5. Recommendations: D-G3-11 to D-G3-13, and the minimum 3.3-L set

| # | Decision | Recommendation |
|---|---|---|
| **D-G3-11** | AD-8 §4.2's daily-reference-rate freshness row and the plausibility bounds | **Approve, narrowly: for `ecb.fx.reference` only, not for the whole category.** Values unchanged — interval 86 400 000; `live_max_age_ms` **null**; stale 129 600 000; unavailable 604 800 000; tolerance 60 000 — which satisfy AD-4 §7's ordering, so AD-5's **A-2** check would pass. Plausibility **EUR/USD 0.50–2.00**: wide enough for any plausible rate, narrow enough to reject a decimal shift or an inverted quote. **The narrow form leaves the general category open**, so one source does not silently set the rule for the next |
| **D-G3-12** | AD11-D11: shared `cbdc_app` or a distinct observation writer | **Settle as option (a), shared `cbdc_app`, for 3.3-L only; keep (c) as the approved future design.** §4.1 closes the mixing path without a second role, so (c) buys **failure isolation** (its own pool and timeouts, AD-3 H-7) rather than provenance isolation — a different concern, with no evidence yet that it binds. (a) is also what 3.7-S's handoff grants already made true, so this **records reality instead of creating a second unimplemented provisional**. **Disclose** that writer and reader share a credential (§4.1 caveat 1) |
| **D-G3-13** | Apply Part C, or refuse real ingestion until it is applied | **Neither as framed: apply §4.1 instead.** It is strictly smaller — no new role, no second credential — and strictly stronger on the path that matters. **Part C as drafted should not be applied**, because it would enter the record as isolation while enforcing none (§4). Accepting **Part B alone is not available** once real data shares the table |

### 5.1 Minimum 3.3-L prerequisites

With the above decided, 3.3-L's **necessary and sufficient** set is:

| # | Prerequisite |
|---|---|
| **1** | **Gate 3 approved** for `ecb.fx.reference`, recorded per AD-13 §3.1 with the L-C1 to L-C5 conditions, the §2 waiver and the §6 review disclosure |
| **2** | **A 3.3-L authorization of its own** — it does not exist, and Gate 3 does not supply it |
| **3** | **The §4.1 privilege change** applied and asserted live by `verify-db-roles.mjs`, plus the **AD-11 §11 item 6** test: an observed-only query returns zero synthetic rows. Includes **I-4**: the three base-table reads moved to the views |
| **4** | **The `scheduled` adapter**: a once-daily poll honouring the self-imposed ceiling, §3's three guards, and §5's expected-absence rule (**D-G3-8**, still open) |
| **5** | **A quarantine release path for `fx_rate`** — AD-12 §6.2 leaves it **`[OPEN]`** (3.6-S L-5). Without it an approved provider's first real event has **nowhere defined to go**. This is a specification gap, not a coding task |
| **6** | **The live-transport set**, never exercised: TLS handshake failure, DNS failure, socket reset, redirect following, **A-9 T-5 egress**. The first ECB call is this project's **first real network egress**, and **S6 TLS/HSTS is not implemented** (3.7-S Q-3; E-7, M-7 open) |
| **7** | **D-24 defaults unchanged**: the generator and `GET /v1/latest` stay the service default; every Phase 3 flag stays **off by default**; the new source is **opt-in** |

**Dropped from the earlier list as unnecessary:** a crossing rule, a `derived` adapter path and
oldest-input timestamp handling (option (a) needs none); **I-2** and **I-3**, Part C's role and second
credential (§4.1 supersedes both); and **I-7**, observed-data retention — AD-11 retention is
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
| **N-4** | **L-C5 is unresolved by evidence.** Whether any ECB reference value is third-party data could not be settled from the published terms; the condition bounds the risk rather than answering it |
| **N-5** | **§4.1's privilege change is untested.** `REVOKE SELECT` with a column-scoped `SELECT ("seq")` is read from the privilege model and `replayStore.ts`, **not run**. If any other write path uses `RETURNING` on further columns, the grant must widen to those columns — **a 3.3-L verification step, deliberately not asserted here** |
| **N-6** | **AD-9 has no state for "legitimately stale because no publication was due"** (D-G3-8). Surfaced, not solved |
| **N-7** | **One application role.** §4.1 closes the provenance mixing path; it does **not** separate writer from reader, nor provide AD11-D11 (c)'s failure isolation |
| **N-8** | **No independent human review** of this document (§6) |
