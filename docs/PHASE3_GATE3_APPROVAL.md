# Gate 3 Decision Record — APPROVED: ECB Euro FX Reference Rates, EUR/USD

**GATE 3 STATUS: APPROVED**, for the defined scope in §2. Not proposed, not conditional on a further
decision, not awaiting anything.
**Decided by:** the project owner, **5 December 2026**. **Branch:** `feature/phase3-target-b`. **v1.0.**
**Approved under D-26: no independent human review exists for this decision.** §7.

**Gates 1, 2 and 4 remain CLOSED.** This approval unlocks **one** capability — the ECB's data may be
ingested in the private development environment — and **authorizes no implementation**: see
`PHASE3_33L_AUTHORIZATION.md` and §6.

**Evidence base, not repeated here:** `PHASE3_GATE3_PROVIDER_EVALUATION.md` v0.1 (O-2),
`PHASE3_GATE3_O3_ECB_EVIDENCE.md` v0.1 (O-3, V-1 to V-9), `PHASE3_GATE3_DECISION_RECORD.md` v0.2
(§1 currency evidence, §2 licensing conditions, §2.1 third-party uncertainty, §3 timestamps,
§4.2 privilege design, §5 recommendations). **No provider evaluation is reopened.**

## 1. AD-13 §3.1 common template

| Field | Content |
|---|---|
| **Gate, capability** | **Gate 3**, per provider. Unlocks the ECB's data in any environment, recorded samples and fixtures included (D-5, D-17) |
| **Environment** | The **private development environment** only. Exposure beyond it — shared staging, LAN, tunnels, public URLs — is **Gate 4's, CLOSED** (D-6, D-16) |
| **Decision** | **APPROVED**, with the §3 binding conditions and the §4 waivers, **5 December 2026** |
| **Commit and artefacts** | This commit. Evidence at `c915532` (O-3) and `dbf0e1f` (decision record v0.2). No checkpoint, image or schema identity is involved: no code or migration is part of this decision |
| **Evidence list** | §2 of this record, drawing on O-3 §2's V-1 to V-9 and decision record §1 to §3 |
| **Not shown** | §5 |
| **Reviews** | **`review: owner (solo), no independent reviewer`**. §7 |
| **Wording review** | **Completed — §8.** Four findings; **W-1 is a blocking 3.3-L deliverable** |
| **Waivers** | §4: **two** recorded |
| **Approver** | Project owner. §9 |
| **Records kept** | `docs/`, in version control on `feature/phase3-target-b`. **No secret, credential or token appears in this record or its evidence** |

## 2. Approved scope

| Item | Value |
|---|---|
| **Provider** | **European Central Bank** (`provider_id: ecb`) |
| **Source** | `ecb.fx.reference` — euro foreign exchange reference rates, via the ECB Data Portal |
| **Subject** | **`EUR/USD` and that pair only.** USD/INR, GBP/PHP and AED/MXN stay **synthetic** |
| **Event type** | **`fx_rate` only.** `economic_indicator`, `announcement` and `bank_holiday` are **not approved** for this provider |
| **Transport** | **`scheduled`.** Not streaming, not a feed, not a WebSocket |
| **Provenance class** | **`real`** |
| **Purpose** | A **private, non-transactional university research pilot**. Nothing is priced, settled, converted or transacted; an observation is **never a PPO input** (AD-6's engine boundary) |
| **Audience** | **Named pilot users inside the private development environment.** No public exposure |
| **Approved interface use** | One scheduled fetch of the published daily figure. **No bulk download, no historical backfill, no other dataset, no other series** |

**Hard boundary, restated as a term of this approval (scope §5; AD-5 §2.5(8)).** An FX reference rate
is a published price observation. It is **not** CBDC bridge liquidity, congestion, venue capacity or
any other bridge telemetry, and **no ECB value may be displayed, stored, labelled or reasoned about
as such**. Phase 1 bridge liquidity and congestion remain **synthetic**.

**Evidence relied on.** Currency coverage rests on the framework document of **23 June 2026** and its
inclusion **criteria**, which carry EUR/USD; the **current rate table was not checked** and the
enumerated list was not transcribed (decision record §1, O-3 V-1). Licence, publication basis and
interface rest on V-2, V-3 and V-5, read as documentation on **5 December 2026**.

## 3. Binding conditions — L-C1 to L-C5

**These are conditions of the approval, not recommendations. A breach of any one suspends the source
under AD-5 §2.4.** Each is testable, and each is an acceptance criterion of
`PHASE3_33L_AUTHORIZATION.md`.

| # | Condition | Binds |
|---|---|---|
| **L-C1** | **Attribution.** Every displayed ECB value carries **"Source: ECB statistics"** and the value's **timestamp** | The UI |
| **L-C2** | **Disclaimer and information-only display.** Every displayed ECB value carries the **ECB disclaimer by reference** and **"Reference rate — information only, not a transactable price"** | The UI |
| **L-C3** | **Unchanged published values.** Stored and displayed **as published**: no rounding, rescaling, inversion, crossing or derivation. Decimal strings end to end (AD-4 §4) | The adapter and the store |
| **L-C4** | **Private use only.** `redistribution: pilot users only`, inside the private development environment. **No public exposure**, which needs **Gate 4** and its **E-8** external review — and **D-26 §1.1** says solo approval cannot substitute for that | Deployment |
| **L-C5** | **The ECB's own published reference rates only, and suspension on contrary evidence.** The approval extends to **no** contributor, calculation-agent or vendor data. **If licensing evidence to the contrary emerges — including any indication that the published rate is third-party data — the source is SUSPENDED**: the adapter stops and display is withdrawn, while stored history keeps its provenance and this decision reference (AD-5 §2.4) | Operations |

**Residual licensing uncertainty, accepted.** The owner **explicitly accepts** the third-party-data
uncertainty documented at decision record **§2.1**: the published figure is plausibly the ECB's own
released statistic and the contributors' concerted quotes plausibly third-party data, which this
project never obtains — but **the published policy does not address a derived statistic in terms, and
no legal certainty is claimed**. The decision proceeds **on that stated reading, with L-C5 as the
containment**, and the uncertainty is recorded as a **known, unresolved licensing risk**, not as
settled. **This is an accepted risk, not an absence of risk.**

## 4. Waivers

| # | Waiver | Rationale | Expiry / follow-up |
|---|---|---|---|
| **W-A** | **No documented rate limit, quota or cost schedule; no SLA; no published outage history.** AD-13 §3.2 asks for rate limits, cost and reliability evidence; it **does not exist in the provider's published documentation** | Their absence is a fact **about the provider**, not an unmeasured fact about us. The self-imposed ceiling (§5 of this record's conditions below, and D-G3-7) stands independently: **1 fetch per publication, ≤ 3 retries with backoff, ≤ 6 requests per day** | Revisit if the ECB publishes limits, or if a fetch is ever throttled or refused. A throttle or refusal is an **operational suspension trigger** |
| **W-B** | **The third-party-data question is unresolved** (§3, decision record §2.1) | Accepted explicitly by the owner, bounded by L-C5 | Resolution would need a **written documentation enquiry** to ECB statistics, or a **legal review**. **Neither is done, and neither is a condition of this approval** |

## 5. Not shown — what this decision's evidence does not cover

| # | |
|---|---|
| **N-1** | **No measurement.** No provider contact, no fixture, no recorded response, no code, no migration. Every figure is read or recorded documentation (AD-13 §2.6) |
| **N-2** | **The current rate table was not checked**; AED's absence rests on the framework's criteria plus the owner's assertion. No decision depends on it |
| **N-3** | **Reliability is unquantified** (W-A). The real operational risk is **scheduled non-publication**, not downtime |
| **N-4** | **The publication time is approximate.** "**About** 16:00 CET" is the provider's wording, so `source_timestamp` is accurate to **minutes, not seconds** — immaterial against a 1.5-day staleness threshold and a 60 s clock tolerance, and **recorded rather than smoothed over** |
| **N-5** | **No capacity or latency evidence** for a real-provider path. Official exit criterion 9's evidence (3.7-S) was measured on the **synthetic** producer |
| **N-6** | **No real network fault has ever been exercised**: TLS handshake failure, DNS failure, socket reset, redirect following, **A-9 T-5 egress** all outstanding; **S6 TLS/HSTS is not implemented** |
| **N-7** | **AD-9 has no state for "legitimately stale because no publication was due"** (§6 item 4). Surfaced, not solved |
| **N-8** | **AD-11 retention is unenforced for every table** (3.6-S L-3), so §6 item 3's retention term is **recorded and not enforced** |
| **N-9** | **No independent human review** (§7) |

## 6. Decisions resolved by this record

| # | Decision | Resolution |
|---|---|---|
| **D-G3-2** | Informational use | **APPROVED** on the §2 scope and §3 conditions, for a private non-transactional research pilot |
| **D-G3-3** | Attribution, disclaimer, integrity, third-party exclusion | **ACCEPTED as binding** — L-C1, L-C2, L-C3, L-C5. The third-party residual is **accepted as a recorded risk** (§3, W-B) |
| **D-G3-5** | A **never-Live** source as the first real provider | **ACCEPTED.** `live_max_age_ms: null`: an ECB value is **never labelled Live**. The "real-time" vocabulary correction is **§8's W-2 and W-3** |
| **D-G3-6** | Retention and redistribution | **ACCEPTED.** `retention_policy_ref: ecb-reference-rates-v1` — indefinite retention permitted, no deletion obligation identified; `redistribution: pilot users only` (L-C4). **Recorded knowing retention is unenforced** (N-8) |
| **D-G3-7** | Self-imposed fetch ceiling | **ACCEPTED: 1 fetch per publication, ≤ 3 retries with backoff, ≤ 6 requests per day.** A throttle or refusal is a suspension trigger (W-A) |
| **D-G3-8** | Expected absence on TARGET closing days | **ACCEPTED** as decision record §5: absence on a non-publication day is **`expected`, not an outage**; **age keeps running**, so Friday's rate is legitimately stale by Sunday and **the threshold must not be widened to hide weekends**; the calendar is **configuration, not code**. **AD-9's missing state is a 3.3-L deliverable** (N-7) |
| **D-G3-9** | Approve / condition / refuse / defer | **APPROVED**, §2 scope, §3 conditions, §4 waivers |
| **D-G3-11** | AD-8 freshness row and plausibility bounds | **APPROVED NARROWLY, for `ecb.fx.reference` only** — not for the category. `expected_interval_ms` 86 400 000; `live_max_age_ms` **null**; `stale_after_ms` 129 600 000; `unavailable_after_ms` 604 800 000; `clock_tolerance_ms` 60 000; plausibility **EUR/USD min 0.50, max 2.00** as decimal strings. The ordering holds, so AD-5's **A-2** startup check passes. **AD-8 §4.2's general category stays `[PROPOSED]`** |
| **D-G3-10** | `source_timestamp` | Already resolved at decision record §3: **reading (i)** — the published date at **16:00 CET in UTC**, `basis: published`, the **`retrieved_at` fallback FORBIDDEN** (a null timestamp is a validation failure), **age never reset by a fetch, refetch, restart or replay**, and **withdrawal evaluated on age, not arrival**. Carried into this approval unchanged |

**D-G3-12 and D-G3-13 are NOT resolved here, by design.** They are **database-role design decisions
for 3.3-L implementation**, not provider-licensing matters, and **Gate 3 does not depend on them**.
They are carried as **proposed implementation decisions** in `PHASE3_33L_AUTHORIZATION.md` §4.
**Gate 3 is complete without them.**

**What this approval does and does not unlock.** It unlocks **O-5 registry activation** —
`ecb.fx.reference` may be recorded at `status: active` with `gate3_decision_ref` pointing at this
record — and nothing further. **O-6, first contact with the provider, requires the separate 3.3-L
authorization** (AD-5 §2.3). **No code is authorized by this record. No migration. No provider
request.** The **D-24 defaults are unchanged**: the synthetic generator and `GET /v1/latest` remain
the service default, and every Phase 3 flag stays **off by default**.

## 7. D-26 and D-20 — disclosed, not satisfied

- **Scope D-19** names **Dev A and Dev B** as Gate 3's technical reviewers. **Under D-26 the project
  owner is the sole technical reviewer and approver**, and this review is recorded as
  **`review: owner (solo), no independent reviewer`**. **There is no Dev B**; the reviewer names in
  these documents are role labels in a solo project.
- **D-20's independent second-review requirement is NOT SATISFIED.** Dev A prepared the evidence and
  would lead 3.3-L; the owner approves. D-26 records D-20 as **"Not satisfiable, and not claimed"**,
  replaced by a **mechanical** check — a self-review checklist and the test suites — and states in
  terms that **a mechanical check is not equivalent to human review**.
- **G3-P6 and G3-P7 are recorded as UNSATISFIED.** **No reviewer is invented, no sign-off is
  attributed to anyone, and no independent approval is claimed.** **This is a documented solo
  decision.** Its evidence is documentary, its residual licensing risk is accepted rather than
  resolved, and no part of this record may be read as having passed independent review.
- **Gate 4 is untouched and CLOSED**, and **D-26 §1.1** holds: solo approval cannot substitute for
  the **E-8** external security review.

## 8. Wording review — completed (G3-P8)

Reviewed against **scope §1.3 and §6**, **AD-4 §8.1** and **AD-6 T-8**, on **5 December 2026**, by
the owner under D-26 (**no independent reviewer**). Scope: the observation panel's visible copy and
this gate's own documents.

| # | Finding | Severity |
|---|---|---|
| **W-1** | **The observation panel's copy is hard-coded synthetic and would mislabel a real ECB value.** `services/web/src/features/observations/ObservationPanel.tsx` fixes `OBSERVATION_COPY.title` to **"Simulated FX observations"**, `description` to **"Synthetic FX rates from a local generator. The values are deliberately unrealistic."**, and `simulated` to **"SIMULATED"**, rendered per row and in the panel header, with `aria-label="Simulated FX observations"` on the card. A `real` ECB rate shown through this panel today would be labelled **SIMULATED** — the inverse of AD-4 §8.1's labelling, and a false provenance statement to the user | **BLOCKING for 3.3-L.** Authorization §3 S4 |
| **W-2** | **"Never Live" must be visible, not merely configured.** `live_max_age_ms: null` means an ECB value is never labelled Live, but a once-daily reference rate displayed beside simulated venue state invites the reading that it is a current market price. L-C2's **"Reference rate — information only, not a transactable price"** is the remedy, and it is **binding** | Addressed by L-C2 |
| **W-3** | **"Real-time" in Phase 3's own documents must not be read as applying to this source.** The milestone and roadmap documents speak of real-time streaming; **this source is `scheduled`, once daily, and never Live.** No document is reworded here — **it is recorded that no "real-time" or "streaming" claim in any Phase 3 document applies to `ecb.fx.reference`** | Recorded |
| **W-4** | **The existing comment in `ObservationPanel.tsx` — "nothing here says live, real or market (AD-4 §8, AD-6 T-8)" — stays true and becomes harder to keep.** Admitting a real source means the panel must say "real" of exactly one value and never of the others. The labelling must be **driven by the envelope's `provenance_class`, never by a constant** | Folded into W-1 |

**No visible string is changed by this record.** W-1 is a **3.3-L deliverable with an acceptance
criterion**; the panel must not display an ECB value until it is done.

## 9. Approver

| | |
|---|---|
| **Decision** | **Gate 3 APPROVED** for `ecb.fx.reference`, subject **EUR/USD**, event type `fx_rate`, transport `scheduled`, provenance `real`, in the **private development environment**, for a **private non-transactional university research pilot**, under the **binding conditions L-C1 to L-C5** and the **waivers W-A and W-B** |
| **Approver** | Project owner |
| **Date** | 5 December 2026 |
| **Review** | `review: owner (solo), no independent reviewer`. **D-20 unsatisfied and not claimed** (§7) |
| **Signature line** | ____________________ (project owner) |
| **Gates 1, 2, 4** | **CLOSED and untouched** |
| **Implementation** | **Not authorized by this record.** `PHASE3_33L_AUTHORIZATION.md` |
