# Phase 3.3-L Authorization — ECB EUR/USD Live Adapter (Bounded)

**Status: `[GRANTED]`** by the owner on **5 December 2026** — **G-1 to G-9**, on the §1 scope, the
§1.1 exclusions and the **binding S1 → S6 order**, with the §9.1 prerequisite resolutions. **The
§4 privilege migration is NOT applied and NOT approved for application**: it is proposed for the
owner's review, and **S2, and therefore S3 onwards, wait on that approval**. No role change and no
provider contact has occurred.
**Date:** 5 December 2026. **Branch:** `feature/phase3-target-b`. **Prepared by:** Dev A. **v0.1.**
**Prepared under D-26: no independent human review exists for this document.** §8.

**Prerequisite met:** **Gate 3 is APPROVED** for `ecb.fx.reference` — `PHASE3_GATE3_APPROVAL.md`
v1.0, 5 December 2026. **Gate 3 alone does not authorize implementation**, which is why this
document exists. **Gates 1, 2 and 4 remain CLOSED.**

## 1. Scope — what 3.3-L is

The **first real-data ingestion path in the project's history**: one provider, one pair, one daily
figure, inside the private development environment, behind a flag that is **off by default**.

| Item | Value |
|---|---|
| Source | `ecb.fx.reference`, as approved: **EUR/USD**, `fx_rate`, `scheduled`, `real` |
| Environment | **Private development environment only.** Exposure beyond it is **Gate 4's, CLOSED** |
| Default state | **Off.** The source is enabled only by a new flag, **`ECB_FX_ADAPTER`**, absent and off by default |
| D-24 defaults | **Unchanged.** The synthetic generator and `GET /v1/latest` stay the service default; the four-pair synthetic panel is untouched; every existing Phase 3 flag stays off by default |
| Branch | `feature/phase3-target-b`. **No PR, no `main` merge, no deployment** |

### 1.1 Exclusions — explicitly NOT authorized

| # | Excluded |
|---|---|
| X-1 | **Any second provider, second pair, second event type or second series.** No `economic_indicator`, `announcement` or `bank_holiday`; no historical backfill; no bulk download |
| X-2 | **Crossing, inversion, rounding, rescaling or any `derived` value** — forbidden by L-C3 |
| X-3 | **Any exposure beyond the private environment**, including shared staging, LAN, tunnels, public URLs and publishing the metrics surface (Gate 4, CLOSED) |
| X-4 | **Any knowledge write.** **Gate 2 is CLOSED**; **ScrapeGraphAI and C-13 stay unapproved** |
| X-5 | **`ppoProjected`** stays **disabled**; the OpenAPI files stay **DRAFT**; **no observation becomes a PPO or routing input** (AD-6) |
| X-6 | **Any privilege or schema change beyond §4's**, and **no `DELETE`, `UPDATE` or `TRUNCATE` on `ObservationEvent` for any role**. `cbdc_retention` stays granted **nothing** |
| X-7 | **Retention enforcement.** Unenforced for every table (3.6-S L-3); 3.3-L does not change that, and the §4 design adds no deletion privilege |
| X-8 | **Load testing of the real path**, and any claim of capacity or latency evidence for it. Exit criterion 9's evidence (3.7-S) was measured on the **synthetic** producer |
| X-9 | **Admitting real observed data to any path that cannot distinguish it by privilege** — see S2, which is a **blocking precondition**, not a parallel task |

## 2. Authorization requested, slice by slice

**Order is binding: S1 → S2 → S3 → S4 → S5 → S6.** **S2 precedes every line of adapter code that
can write a `real` row, and S5 precedes the first provider request.**

| # | Slice | Contents |
|---|---|---|
| **S1** | **Registry activation (O-5)** | The `ecb.fx.reference` record from O-3 §4, with **D-G3-10's resolution applied** (`timestamp_basis: published`), **D-G3-11's approved freshness and plausibility values**, `status: active`, `gate3_decision_ref` → `PHASE3_GATE3_APPROVAL.md`, `egress_allowlist: ["data-api.ecb.europa.eu"]` (**corrected**, §10), `credential_ref: null`. Loaded as **configuration**, validated against a closed schema, **a startup failure if invalid** (AD-5 §2.1), and inert while `ECB_FX_ADAPTER` is off |
| **S2** | **Database provenance isolation** | §4. **Blocking: no `real` row may be written before S2 is applied and asserted** |
| **S3** | **The scheduled ECB adapter** | §3 |
| **S4** | **Display, labelling and the W-1 fix** | §5 |
| **S5** | **Transport fault testing** | §6. **Blocking: precedes the first real request** |
| **S6** | **Acceptance evidence and the exit record** | §7 |

## 3. S3 — the adapter

| # | Requirement |
|---|---|
| **A-1** | **One adapter, one `source_id`**, inside the ingestion service. It **constructs no envelope and computes no hash** — the service owns AD-4 construction, canonical hashing, validation, the clock, the sink, backoff, metrics and logging (AD-5 §3.1) |
| **A-2** | **`scheduled` transport**: one fetch per publication, after 16:00 CET on working days, **skipping TARGET closing days**. The ceiling is enforced in code: **≤ 3 retries with backoff, ≤ 6 requests per day** (D-G3-7). A throttle or refusal **suspends the source** and is recorded (W-A) |
| **A-3** | **`source_timestamp` = the published date at 16:00 CET in UTC**, `source_timestamp_basis: published`. **The `retrieved_at` fallback is forbidden for this source: a null `source_timestamp` is a validation failure, not a fallback.** A refetch, restart or replay reproduces the **same** timestamp and therefore the same age and the same event identity. Withdrawal is evaluated on **age, not arrival** |
| **A-4** | **L-C3 integrity**: the published figure is carried as a **decimal string**, unrounded, unscaled, uninverted, never crossed. Plausibility **0.50 to 2.00** rejects a decimal shift or an inverted quote |
| **A-5** | **Expected absence** (D-G3-8): no publication on a non-publication day is **`expected`**, never an outage; **age keeps running**, so Friday's rate is legitimately stale by Sunday, and **the threshold is not widened to hide weekends**. The calendar is **configuration, not code** |
| **A-6** | **AD-9's missing state**: the display must distinguish *the source is failing* from *the source published nothing because it was closed*. **AD-9 has no such state today** — 3.3-L must add it, or state in its exit record that it did not and what is shown instead |
| **A-7** | **Egress** is confined to `data-api.ecb.europa.eu` (§10), enforced **outside the process too** (AD-5 §12.2). No other host is reachable from the adapter |
| **A-8** | **The hard boundary holds in code**: no ECB value reaches any bridge-liquidity, congestion or capacity field, and no routing or PPO input (AD-6) |

## 4. S2 — database provenance isolation, and D-G3-12 / D-G3-13

**These remain PROPOSED implementation decisions. They are not Gate 3 prerequisites and Gate 3 is
complete without them** (approval §6). They are **3.3-L prerequisites**, and the owner decides them
**with this authorization**, not before it.

**Recommended (decision record §4.2): one new role, one new credential.** The privilege boundary
must fall **between** the provenance families, which requires at least two grantees — so the minimum
is one new credential, **not zero**. Decision record **§4.1 is withdrawn** because granting
`cbdc_app` both views left one role able to read both families, which is not role-based separation.

```sql
CREATE VIEW "ObservationEventObserved" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('real', 'derived');
CREATE VIEW "ObservationEventSynthetic" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('synthetic', 'assumed');

REVOKE SELECT ON "ObservationEvent" FROM cbdc_app;
GRANT  SELECT ("seq") ON "ObservationEvent" TO cbdc_app;    -- for RETURNING "seq" only
GRANT  SELECT ON "ObservationEventSynthetic" TO cbdc_app;   -- synthetic only; NOT the observed view
-- INSERT on "ObservationEvent" UNCHANGED. No DELETE, UPDATE or TRUNCATE for any role.

CREATE ROLE cbdc_obs_reader_observed LOGIN;
GRANT USAGE  ON SCHEMA public TO cbdc_obs_reader_observed;
GRANT SELECT ON "ObservationEventObserved" TO cbdc_obs_reader_observed;
-- No write privilege, and no base-table privilege of any kind.
```

| # | Requirement |
|---|---|
| **P-1** | **The privilege change above**, applied as a migration proposed in full before it is applied, in the shape of `PHASE3_34S4_MIGRATION_PROPOSAL.md`. **It alters AD-11 Part A**, the only database enforcement in effect; **E-12 does not cover it**, so the owner's grant at §9 is the authorization |
| **P-2** | **`verify-db-roles.mjs` asserts it live, including the negatives**: `cbdc_app` **cannot** read the observed view or any data column of the base table; `cbdc_obs_reader_observed` **cannot** read the synthetic view, the base table, or write anything |
| **P-3** | **AD-11 §11 item 6**: an observed-only query returns **zero** synthetic rows — enforced by privilege, not by predicate |
| **P-4** | **I-4**: the three base-table reads move to the views — `replayStore.ts:93` (`payloadHash` by `eventId`) and the replay queries at `:199` and `:218` — with the observed reads on the new role. **Verify no other write path uses `RETURNING` on further columns**; if one does, the column grant widens to exactly those columns and no further |
| **P-5** | **The second credential** is provisioned as a secret, **never in source control** (AD-10), and the backend fails to start if it is configured for the observed path and absent |
| **P-6** | **D-G3-12 recorded**: **AD11-D11 option (a)** — `cbdc_app` stays the **writer** — **for 3.3-L only**, with option (c) kept as the approved future design. §4.2 answers **provenance** separation, which is AD11-D5's; AD11-D11 is **failure isolation**, a different concern that stays open. **Disclose** that `cbdc_app` is both writer and synthetic reader |
| **P-7** | **D-G3-13 recorded**: apply **§4.2**, not Part C as drafted — which would enter the record as isolation while enforcing none — and **not Part B alone**, which is unavailable once real data shares the table |

**Until P-1 to P-3 hold, the standing term of every synthetic milestone remains in force: real
observed data must not be admitted** (3.4-S L-5, 3.6-S L-2, 3.7-S).

## 5. S4 — display, labelling and W-1

| # | Requirement |
|---|---|
| **D-1** | **W-1 fixed (blocking).** `ObservationPanel.tsx`'s `OBSERVATION_COPY` is hard-coded synthetic — title "Simulated FX observations", `simulated: "SIMULATED"`, `aria-label="Simulated FX observations"` — and would label a **real** ECB rate **SIMULATED**, the inverse of AD-4 §8.1 and a false provenance statement. **Labelling must be driven by the envelope's `provenance_class`, never by a constant.** **No ECB value may be displayed until this is done** |
| **D-2** | **L-C1 binding**: every ECB value shows **"Source: ECB statistics"** and its **timestamp** |
| **D-3** | **L-C2 binding**: every ECB value shows the **ECB disclaimer by reference** and **"Reference rate — information only, not a transactable price"** |
| **D-4** | **Never Live.** `live_max_age_ms: null`, so no ECB value is ever labelled Live — in the panel or anywhere else |
| **D-5** | **Mixed provenance in one panel** is explicit: the real EUR/USD value and the three synthetic pairs are each labelled for what they are, with no shared heading that misstates either |
| **D-6** | **L-C4**: display reaches **named pilot users in the private environment** only |
| **D-7** | **W-3 recorded**: no "real-time" or "streaming" claim in any Phase 3 document applies to this source |

## 6. S5 — transport fault testing (blocking, precedes the first request)

**The first ECB call is this project's first real network egress.** The live-transport set has
**never** been exercised.

| # | Fault | Requirement |
|---|---|---|
| **T-1** | **TLS handshake failure** | Recorded as a fault, backoff applied, **no partial or unvalidated value stored**, the previous value's age unchanged |
| **T-2** | **DNS failure** | As T-1 |
| **T-3** | **Socket reset mid-response** | As T-1, and a truncated body is a **whole-response rejection** (AD-5 §7.3) |
| **T-4** | **Redirect following** | **Decide and test the policy explicitly.** A redirect off `data-api.ecb.europa.eu` is **refused**, by the egress allowlist, not by trust in the client |
| **T-5** | **A-9 T-5 egress** | The adapter reaches **no** host outside its allowlist |
| **T-6** | **HTTP error and malformed body** | 4xx, 5xx, HTML instead of data, a plausible-but-wrong payload: each a recorded fault, never a stored value |
| **T-7** | **S6 TLS/HSTS** | **Not implemented** (3.7-S Q-3; E-7, M-7 open). 3.3-L **states this as a limitation** and does **not** claim it. Outbound TLS verification is nonetheless **mandatory**: certificate validation is **never** disabled, in any environment |

**T-1 to T-6 are exercised against a local fault injector, not the provider** — the A-4 pattern.
**Faults are simulated; the provider is contacted only once the whole set passes.**

## 7. S6 — acceptance criteria

**Each is a pass/fail check with recorded evidence. The exit record states every unmet item.**

| # | Criterion |
|---|---|
| **C-1** | **Default build unchanged**: with `ECB_FX_ADAPTER` absent, the service runs the D-24 generator, `GET /v1/latest` serves the four synthetic pairs, no ECB code path executes, no egress occurs, and **every existing test passes unchanged** |
| **C-2** | **S2 asserted live**: P-2's positive **and negative** assertions, and P-3's zero-synthetic-rows test |
| **C-3** | **L-C1 to L-C5 each demonstrated**: attribution, disclaimer and information-only label present; the stored value **byte-identical** to the published figure; no public exposure; and **a suspension drill** — the source suspended, the adapter stopped, display withdrawn, **history retained with its provenance and this gate reference** |
| **C-4** | **W-1 fixed** and a real value labelled **`real`**, never `SIMULATED`, with the three synthetic pairs still labelled synthetic in the same panel |
| **C-5** | **Freshness**: the D-G3-11 values in force; **never Live**; stale at 1.5 days; withdrawn at 7 days; **age unchanged by a refetch, restart or replay**, and **the `retrieved_at` fallback demonstrably unreachable** |
| **C-6** | **Expected absence**: a closing day produces no value, no outage and no false fault, with age continuing — and A-6's display state present, or its absence recorded |
| **C-7** | **The ceiling honoured**: ≤ 1 fetch per publication, ≤ 3 retries, ≤ 6 requests per day, asserted against a counter |
| **C-8** | **T-1 to T-6 all pass** against the fault injector, **before** the first real request |
| **C-9** | **One real fetch, recorded**: the first and only provider contact of the milestone, its request and response logged with **no credential** (there is none), and the resulting envelope validated as `real` |
| **C-10** | **Hard boundary**: no ECB value in any bridge-liquidity, congestion or capacity field, and none reaching routing or PPO — asserted, not assumed |
| **C-11** | **CI green** on the commit, with any rerun **disclosed** |
| **C-12** | **An exit record** in the shape of `PHASE3_37S_EXIT.md`, stating what is **not** claimed: no capacity or latency evidence (X-8), retention unenforced (X-7), S6 TLS/HSTS absent (T-7), AD11-D11 failure isolation open (P-6), the third-party licensing residual accepted not resolved (approval W-B), and **D-20 unsatisfied** |

## 8. D-26 and D-20

- **`review: owner (solo), no independent reviewer`.** **There is no Dev B**; the reviewer names in
  these documents are role labels in a solo project.
- **D-20 is NOT SATISFIED and no independent approval is claimed.** Dev A prepared this
  authorization and would lead the work; the owner would grant it. D-26's replacement is a
  **mechanical** check — a self-review checklist and the test suites — and D-26 states in terms that
  **a mechanical check is not equivalent to human review**.
- **No reviewer is invented and no sign-off is attributed to anyone.**

## 9. Grant

**Nothing in §2 to §7 is authorized until this section is completed by the owner.**

| # | To be granted | Owner decision |
|---|---|---|
| **G-1** | **Milestone 3.3-S → 3.3-L start**, on the §1 scope and the §1.1 exclusions | ☑ **GRANTED** 5 Dec 2026 |
| **G-2** | **S1** registry activation (O-5) | ☑ **GRANTED** |
| **G-3** | **S2 / §4's privilege change — D-G3-13 as §4.2**: the two views, `cbdc_app` narrowed, the new `cbdc_obs_reader_observed` role, and the second credential. **This alters AD-11 Part A and E-12 does not cover it** | ☑ **GRANTED in principle, NOT to be applied**: the migration is prepared for review and **applied only on the owner's explicit approval** (§9.1 R-3) |
| **G-4** | **D-G3-12 as P-6**: AD11-D11 option (a), `cbdc_app` the writer, for 3.3-L only | ☑ **GRANTED** |
| **G-5** | **S3** the adapter, including **A-6**: add AD-9's missing state, or record its absence | ☑ **GRANTED**, blocked by the S1 → S2 → S3 order until the migration is applied |
| **G-6** | **S4** display and the **W-1** fix | ☑ **GRANTED** |
| **G-7** | **S5** transport fault testing, **before the first real request** | ☑ **GRANTED** |
| **G-8** | **S6** acceptance and the exit record | ☑ **GRANTED** |
| **G-9** | **The first provider contact (O-6)** — one fetch, after S5 passes | ☑ **GRANTED**, one fetch only, after S5 passes in full |

### 9.1 Prerequisite resolutions — owner decisions of 5 December 2026

| # | Resolution |
|---|---|
| **R-1** | **Granted** above. |
| **R-2** | **`fx_rate` quarantine is NOT released and NOT bypassed.** A **valid** ECB event follows the approved validation path and is never quarantined in the first place; an **invalid or quarantined** event **stays blocked**, with **no automatic release** authorized and **no release workflow implemented**. AD-12 §6.2's quarantined-FX release therefore **stays `[OPEN]`** (3.6-S L-5) and is recorded as a limitation of this milestone, not resolved by it. **Validation is never bypassed**, and an event that fails validation is never stored as a value or displayed. |
| **R-3** | **The §4 migration is prepared in full for the owner's review and NOT applied.** `PHASE3_33L_S2_MIGRATION_PROPOSAL.md` carries the exact SQL, the verification plan and the rollback. **S2 is applied only on the owner's explicit approval of that document**; until then the standing term holds — **real observed data must not be admitted**. |
| **R-4** | **The observed-reader credential is injected through a local, git-ignored environment secret**, never in source control, never in an image, never in a document. **Fail closed**: the backend refuses to start if the observed path is configured and the credential is absent, rather than falling back to `cbdc_app`. |
| **R-5** | **Redirects are not followed.** The client is configured not to follow them; **every 3xx is a recorded fault**, never a value, and the only reachable host is **`data-api.ecb.europa.eu`** (§10). The allowlist is the enforcement, not the client's default. |

**All five were resolved on 5 December 2026** — R-1 and R-2 to R-5 at §9.1, and the owner's
decisions of the same date on **A-7**, the **calendar** and **W-1**. The work is complete and its
exit record is `PHASE3_33L_EXIT.md`.

**Originally outstanding:**

| # | Requirement |
|---|---|
| **R-1** | **This authorization granted at §9.** Gate 3 does not supply it |
| **R-2** | **A quarantine release path for `fx_rate`.** **AD-12 §6.2 leaves it `[OPEN]`** (3.6-S L-5), so an approved provider's first real event has **nowhere defined to go**. **A specification decision, not a coding task** — it must be settled, or 3.3-L must state that ECB events bypass quarantine and why that is safe for one validated numeric field from an institutional publisher |
| **R-3** | **The §4 migration proposed in full and approved before it is applied**, in the shape of `PHASE3_34S4_MIGRATION_PROPOSAL.md` |
| **R-4** | **The second credential's handling decided** (P-5): where the secret lives, how it is injected, and that it is **never in source control** |
| **R-5** | **T-4's redirect policy decided** explicitly, rather than inherited from an HTTP client's default |

**Gates 1, 2 and 4 remain CLOSED.** **Preserve the D-24 defaults.** **No PR, no merge, no
deployment.**

## 10. Endpoint correction (5 December 2026, pre-grant)

**The host named in O-3 §4 and in §2's S1 row was wrong.** `data.ecb.europa.eu` is the ECB Data
Portal's **HTML site and help pages**; the SDMX/REST machine interface is served from
**`data-api.ecb.europa.eu`** (`https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A`,
series key `EXR.D.USD.EUR.SP00.A`, as V-5 describes). Verified from the ECB Data Portal API help
pages, **read as documentation — no rate, dataset or series was fetched** (D-17 observed).

**Applied:** the `endpoint` and `egress_allowlist` in `PHASE3_GATE3_O3_ECB_EVIDENCE.md` §4, and the
S1 row, **A-7** and **T-4** above, now name `data-api.ecb.europa.eu`. Nothing else changed, and
**this correction authorizes nothing.**

**Consequences the owner should note before granting:**

- **The allowlist is one host, not two.** `data.ecb.europa.eu` must **not** be added: the adapter
  has no reason to reach the HTML portal, and widening the allowlist to it would weaken **T-5**.
- **A redirect from the API host to the portal host is therefore refused** by the allowlist — which
  is **R-5's answer**, still to be recorded by the owner: **redirects are not followed at all**
  (`redirect: manual` / `follow_redirects=False`), a 3xx is a recorded fault, never a value.
- Gate 3's approval is unaffected: it approves the **source**, not a hostname.
