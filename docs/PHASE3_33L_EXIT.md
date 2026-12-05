# Phase 3.3-L exit record — PROPOSED

**Status: `[GRANTED — 3.3-L REACHED]`. v1.1, 5 December 2026.** The owner granted **X-1** on
**5 December 2026**, **strictly within this record's documented scope and its §6 non-claims**: the
grant covers what §1 to §5 evidence and nothing beyond it. Branch `feature/phase3-target-b`.
Prepared under **D-26**: **no independent human review exists for this document, and D-20 is NOT
satisfied.**

**This is a milestone exit, not a gate.** The grant is on the evidence below and is bounded by it. **Gates 1, 2 and 4 remain CLOSED**, and Gate 3 remains approved for this one source.

**What 3.3-L delivered: the first real-data ingestion path in the project's history** — one
provider, one pair, one daily figure, inside the private development environment, behind a flag
that is **off by default**. **One provider request has been made**, and it is recorded in full.

## 1. The authorized work, slice by slice

| Slice | State | Evidence |
|---|---|---|
| **S1** registry activation (G-2) | **DONE**, accepted by the owner | `cbdc_ingestion/registry/sources.json`; `tests/test_ecb_registry.py`, 29 tests |
| **S2** provenance isolation (G-3, M-1 to M-4) | **DONE**, verified live, accepted by the owner | `PHASE3_33L_S2_VERIFICATION.md`: **101/101** privilege checks, **14/14** R-A to R-D |
| **S3** the adapter (G-5) | **DONE** | `cbdc_ingestion/adapters/ecb_fx.py`; `tests/test_ecb_adapter.py`, 56 tests |
| **S4** display and W-1 (G-6) | **DONE** as a capability; **no real value has been displayed end to end** (§6 N-3) | `ObservationPanel.tsx`, `validate.ts`, `constants.ts`; `w1Provenance.test.tsx` 13, `ecbFreshnessProfile.test.ts` 7 |
| **S5** transport fault testing (G-7) | **DONE against a local injector**; **no real network fault exercised** (§6 N-1) | `tests/test_ecb_adapter.py` T-1 to T-6; `infra/testing/fake_ecb/` |
| **A-7** egress enforcement (owner decision 1) | **DONE**, verified live | `infra/compose.ecb-egress.yaml`, `egress_check.py`: **22/22**, RESULT: OK; AD-10 §3.5.1 |
| **Calendar** (owner decision 2) | **DONE** for 2026 and 2027 | `registry/target_closing_days.json`; an uncovered year is a **refusal** |
| **S6** acceptance and this record (G-8) | **DONE** | §3 |
| **G-9** the single provider contact | **DONE — one fetch, recorded** | §2 |

## 2. G-9: the one provider request, in full

**One request. One response. One observation.** Performed on **5 December 2026 at 10:54:30 UTC**,
inside the confined network, after S5 and A-7 passed.

| Item | Value |
|---|---|
| Host | `data-api.ecb.europa.eu`, **through the A-7 proxy** (`via_proxy: true`) |
| Path | `/service/data/EXR/D.USD.EUR.SP00.A`, one series, with `startPeriod` and `endPeriod` both the requested publication |
| Requested publication | **2026-12-04** (the 5th is a Saturday; Friday's is the newest) |
| Response | **HTTP 200**, `text/csv`, **133 bytes**, not truncated |
| Body SHA-256 | `19ee5c1a9c344a54646cd448b60f3d3f7b481f78de244d5ce6f381e594733021` |
| Value | **EUR/USD `1.0801`**, carried as the published **decimal string** |
| `source_timestamp` | **2026-12-04T15:00:00Z** — 16:00 CET on the published date — basis **`published`** |
| Transport calls | **1**. `requests_today: 1`, state `running`, `suspended_reason: null`, no fault |
| Credential | **none**: the interface is keyless (Gate 3 V-7), so none was sent and none exists |
| Record | `infra/ecb_fetch/evidence/ecb_single_fetch_20261205T105430Z.json`, committed |

**The eight pre-flight refusals were re-asserted before anything was contacted**: the record
active, the Gate 3 decision active, provenance `real`, transport `scheduled`, exactly one
allowlisted host, no credential configured, basis `published`, never Live.

**`absence: expected_absence` is in the record and is correct**: 5 December 2026 is a Saturday, so
**no new publication was due**, while the newest available publication — Friday's — was fetched.
That distinction is the A-5 fix §3 C-6 describes.

## 3. The acceptance criteria

| # | Criterion | Result |
|---|---|---|
| **C-1** | Default build unchanged | **PASS.** `ECB_FX_ADAPTER` absent and off by default; `CBDC_INGESTION_SOURCES` empty; `selected_records(allow_real=False)` the default, so a caller that has not read the flag cannot select the real source. Every existing test passes unchanged |
| **C-2** | S2 asserted live, positives **and** negatives | **PASS.** 101/101, including every base-table column denied separately to both roles, and P-3's zero-synthetic-rows test |
| **C-3** | L-C1 to L-C5 demonstrated | **PARTIAL.** L-C1, L-C2, L-C3 and L-C4 are implemented and tested; **the suspension drill is code-level, not an end-to-end withdrawal of a displayed value** (§6 N-4) |
| **C-4** | W-1 fixed; a real value labelled `real`, never `SIMULATED` | **PASS** at the component level: `SIMULATED, REAL, SIMULATED, SIMULATED` for the four rows. **No real value has reached a browser** (§6 N-3) |
| **C-5** | Freshness: never Live; stale at 1.5 days; withdrawn at 7; age unchanged by refetch, restart or replay; the `retrieved_at` fallback demonstrably unreachable | **PASS.** The fallback is asserted **absent from the code** by parsing `normalize`'s AST, which is the only honest way to assert an absent path |
| **C-6** | Expected absence | **PASS**, and the live fetch exercised it: a closing day sets `expected_absence`, produces no **new** publication, raises no fault, and does **not** block fetching the newest available one. A-6's display state **is not rendered** (§6 N-5) |
| **C-7** | The ceiling honoured, against a counter | **PASS.** One fetch per publication, ≤ 3 retries, ≤ 6 requests a day, asserted against counters; the live fetch made exactly **1** request |
| **C-8** | T-1 to T-6 pass **before** the first real request | **PASS** against the injector, and they ran before the fetch |
| **C-9** | One real fetch, recorded, no credential | **PASS.** §2 |
| **C-10** | Hard boundary: no ECB value in any bridge, congestion or capacity field, none reaching routing or PPO | **PASS**, asserted on the payload's exact key set, not assumed |
| **C-11** | CI green, any rerun disclosed | §5 |
| **C-12** | This exit record, stating what is not claimed | §6 |

## 4. Tests

| Suite | Result |
|---|---|
| Ingestion (`services/ingestion`) | **1 680 passed** |
| Backend (`services/backend`) | **2 335 passed**, 0 failed |
| Backend integration, live PostgreSQL | **52 passed** |
| Web (`services/web`) | **1 828 passed** in 59 files |
| Phase 1 (`python -m pytest tests/`) | **193 passed, 9 warnings** |
| A-4 demonstrations | `run_demo.py` 30/30; `run_fixture_demo.py` OK (0 failing) |
| A-7 egress | **22/22**, RESULT: OK |
| S2 privileges, live | **101/101**, RESULT: OK |
| AD-6 T-7 and T-8 guards | **PASS**; no protected path touched, no forbidden phrase |

## 5. CI

**Green on commit `bac3c97`**, the head this record is proposed against: **19 check runs, 15
success, 4 skipped, 0 failures** — `tests`, `phase2-docker` and `phase3-observations` all success,
the latter **12/12 jobs**, on **attempt 1**. `phase3-oidc-smoke` does not run on this commit's
paths; it was **success on `3dc6ba7`**, which is where S2's role verification entered CI with the
fourth secret and the observed reader's own connection string.

### 5.1 Two earlier failures, disclosed with their cause

Both were **test-side debt from S4's rename**, not defects in behaviour — the browser spec encoded
the old panel copy and the old column count — and both were found by CI, not by me:

| Commit | Job | Cause | Fix |
|---|---|---|---|
| `e9c31e8` | Browser acceptance | `observations.spec.ts:79` asserted the panel title "Simulated FX observations", which **W-1 removed**: a single-provenance heading over a table that may contain a real value is the defect itself | `d60189a`: assert "FX observations" and the per-row badge |
| `e9c31e8` | AD-6 T-7 gate | It waits on `tests` for the same commit, and that run was **cancelled** when the next push superseded it | none needed; `tests` is success on `228aac9`, `d60189a` and `bac3c97` |
| `d60189a` | Browser acceptance | `observations.spec.ts:157` asserted an unavailable row has exactly **three** empty cells after the label; S4 added the attribution column, so there are **four** | `bac3c97`: four, with the reason named |

Each fix was verified locally on the full `@on` stack in a real browser before pushing: **8 of 8
tests passed**, including both of the tests CI had failed.

## 6. What is **not** claimed

| # | Non-claim |
|---|---|
| **N-1** | **No real network fault has been exercised.** T-1 to T-6 are **simulated in-process**. The live-transport set — a real TLS handshake failure, a real DNS failure, a real socket reset, redirect following on the wire, **A-9 T-5 from inside the service container** — stays **outstanding**. One real connection succeeded; none was made to fail |
| **N-2** | **S6 TLS/HSTS is not implemented** (3.7-S Q-3; **E-7**, **M-7** open). Outbound TLS verification **is** enforced and never disabled, and that is a different thing |
| **N-3** | **No real value has been displayed.** S4 delivers the capability and its tests; the ECB value was fetched by a standalone runner, and **no observation path carries real data**: the D-24 stream is the synthetic generator's, and admitting a real row needs the store path, which **R-2 leaves unchanged** |
| **N-4** | **The suspension drill is code-level.** `suspend()` stops the source and is tested, but no displayed value has been withdrawn end to end, and no stored history exists to retain |
| **N-5** | **AD-9 still has no display state for "closed, not failing."** The adapter has one (`expected_absence`) and reports it; **nothing renders it**. A-6's alternative — record the absence — is what this record does |
| **N-6** | **No capacity or latency evidence** for this path (**X-8**). Nothing was timed or loaded; exit criterion 9's evidence was measured on the synthetic producer |
| **N-7** | **Retention is unenforced** for every table (**X-7**, 3.6-S L-3). No role gained a deletion privilege |
| **N-8** | **AD11-D11 failure isolation stays open** (**P-6**): `cbdc_app` is both the writer and the synthetic reader. Option (c) remains the approved future design |
| **N-9** | **AD11-D5 is closed for `ObservationEvent` only.** `ContextClaim`, the three 3.6-S review tables and the two cursor tables are still held apart by query and a CHECK constraint, not by privilege |
| **N-10** | **The third-party licensing residual is accepted, not resolved** (approval **W-B**), bounded by **L-C5**. No documentation enquiry and no legal review has been made |
| **N-11** | **`fx_rate` quarantine release stays `[OPEN]`** (AD-12 §6.2, 3.6-S L-5). **R-2**: a valid event follows the approved validation path and an invalid one stays blocked, with **no automatic release** and **no release workflow implemented**. Validation is never bypassed |
| **N-12** | **The calendar covers 2026 and 2027 only.** A later year is a **refusal**, not an assumption, and extending it needs the ECB's published calendar read again |
| **N-13** | **A-7's enforcement is this one adapter's.** It is a standalone Compose file, not a general egress policy; **AD10-D1's B-4 network design stays open**, and the service container itself has no egress enforcement because it has no egress |
| **N-14** | **D-20 is NOT satisfied** and no independent approval is claimed (**D-26**). The mechanical check is the suites and the live probes, and **a mechanical check is not equivalent to human review** |
| **N-15** | **No exposure beyond the private environment**, and none is claimed. Publishing anything here needs **Gate 4** and its **E-8** external review, which **D-26 §1.1** says solo approval cannot substitute for |

## 7. Preserved

**D-24 defaults unchanged**: the generator and `GET /v1/latest` are still the service default;
`ECB_FX_ADAPTER`, `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`, `OBSERVATIONS_ROUTE_STATUS`,
`REVIEW_QUEUE`, `OBSERVABILITY` and `CBDC_INGESTION_LOAD_MODE` are all **off by default**;
`VITE_T6_PROBE` is harness-only; `ppoProjected` stays **disabled**; the OpenAPI files stay
**DRAFT**. **Gates 1, 2 and 4 CLOSED.** **No knowledge is written**; ScrapeGraphAI and C-13 stay
unapproved. **No PR, no `main` merge, no deployment.**

## 8. Grant

| # | To be granted | Owner decision |
|---|---|---|
| **X-1** | **Phase 3.3-L exit REACHED**, on §1 to §5's evidence and subject to §6's non-claims | ☑ **GRANTED** 5 December 2026 |

**What the grant does not extend to.** It is **not** a gate, and it adds nothing to §1's slices:
**Gates 1, 2 and 4 stay CLOSED**; Gate 3 stays approved for this **one** source; §6's fifteen
non-claims stand as limitations **of the grant**, not as work promised later in this milestone; and
**3.3-L is closed to new features**. In particular the grant does **not** claim a real network
fault (**N-1**), a displayed real value (**N-3**), an end-to-end suspension drill (**N-4**), an
AD-9 display state (**N-5**), capacity or latency evidence (**N-6**), enforced retention (**N-7**),
or independent review (**N-14**). **No milestone after 3.3-L is authorized**, and each needs an
authorization of its own: **3.4-L, 3.5-L, 3.6-L and 3.7-L** are untouched by this grant.
