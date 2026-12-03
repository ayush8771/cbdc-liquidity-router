# Phase 3.3-S — exit record

**Status:** PROPOSED for owner sign-off. **Not an approval, and not a gate.**
**Branch:** `feature/phase3-target-b`.
**Scope of the claim:** milestone 3.3's **synthetic** exit only, as `docs/PHASE3_SCOPE.md`
§7.1 states it: *"**S:** synthetic adapter feeding the envelope, faults handled"*, with the
"before its gate" column's **contract, synthetic adapter, outage and stale handling**.
Approved under D-26: no independent human review.

**What this record does not do.** It does not reach **3.3-L**, which stays blocked on
**Gate 3**. **All four capability gates remain CLOSED** (D-18). No provider, credential,
transport, egress, network, site, checkpoint or knowledge write is approved. `usage:
display_only` stays on every envelope, the **D-24 generator remains the service default**
and **no registry record selects the adapter path**, `ppoProjected` stays disabled, the
OpenAPI files stay DRAFT, and nothing is reachable outside the private development
environment (D-16). It starts **no milestone**: **3.4 is not authorized** and **not
started**, and **A-9 T-5's per-adapter egress assertion, AD-10 and the whole live
transport set stay outstanding** (§4). **No real network fault has been exercised.**

---

## 1. Why this record exists now

`docs/PHASE3_33A_AUTHORIZATION.md` §1.1 and §9 and `docs/PHASE3_SCOPE.md` §2.2.4–§2.2.5
all say the same thing: the bounded 3.3-A work delivered the contract, the synthetic
adapter and the classification, but **A-4 — fault injection against a controllable fake
provider — was not exercised**, so the 3.3-S exit was **not reached**. Those statements
were correct when written and are preserved as history.

The **3.3-S A-4 work (Target A) has since been implemented and merged** on
`feature/phase3-platform` at **PR #42 / `549907b`**, described by
`docs/PHASE3_A4_INTERFACE.md`. This record is the comparison that was owed: the approved
criteria against the evidence that now exists, with the genuine gaps named and closed and
the simulated-only limits carried forward rather than hidden.

## 2. The exit criteria against the evidence

### 2.1 The "before its gate" content

| Required | Evidence | Verdict |
|---|---|---|
| **Adapter contract implemented** | AD-5 §3.2 operations in `cbdc_ingestion/adapters/base.py`; one shared conformance suite, `describe()` checked against the registry record, mismatch is a startup failure — `tests/test_adapter_contract.py` | **Met** |
| **Synthetic adapter** | `adapters/synthetic_fx.py` and the shipped `registry/sources.json` record (`transport: synthetic`, `provenance_class: synthetic`, `endpoint: null`, `credential_ref: null`, `egress_allowlist: []`) — `tests/test_registry.py`, `test_registry_schema.py`, `test_adapter_determinism.py`, `test_restart_identity.py` | **Met** |
| **Outage handling** | AD-5 §9.2's internal status machine, both outage criteria independently, recovery on one item, `failed_permanent` never retrying, `down`/`stopped` → `outage`, and the state never serialized — `tests/test_status_machine.py`; the breaker opening, cooling down, probing and recovering — `tests/test_a4_breaker.py`; `run_demo.py`'s silence-window scenario | **Met (in process, synthetic)** |
| **Stale handling** | Ingestion derives **no** freshness by design (`cbdc_ingestion/status.py`): a failed adapter stops producing, `/v1/latest` keeps answering **200** with its last-held value, and values **age** through `stale` to `unavailable` in Express, on Express's own clock (AD-4 §7, AD-1 §3.3) — `services/backend/src/observations/freshness.ts`. **Gap found and closed:** nothing tied the shipped record's `freshness_profile` to Express's `PROFILE`, so the two could drift silently. `tests/test_freshness_alignment.py` now asserts they agree | **Met, with the derivation owned by Express** |
| **Polling labelled as polling** | Not applicable to a synthetic source, which does no polling: its record declares `transport: synthetic`. The label is a **3.3-L** obligation for a real source | **N/A to S** |

### 2.2 "Faults handled" — AD-5 §13 obligation A-4

A-4 asks for *every §7.1 class; `Retry-After` present, absent and invalid; the breaker
opening, cooling down and probing; a redirect; an oversized body; a wrong content type; a
truncated stream; a provider that closes immediately on connect*, against a fake provider
that is **test-only and absent from runtime images**.

| A-4 element | Evidence |
|---|---|
| Every §7.1 class | The 19-case catalogue `TRANSPORT_CASES` in `tests/a4_support.py`; `test_a4_faults.py::test_the_catalogue_covers_every_fault_class_the_taxonomy_defines`. Two of the eight are reached where they actually arise, each asserted and reasoned, not skipped: **`item_implausible`** in the pipeline (`test_a4_integration.py`, `test_plausibility.py`), **`internal`** from a transport that raises (`test_a4_faults.py`) |
| `Retry-After` present, absent, invalid | `test_a4_backoff.py` (parsing, override, fallback-and-count, never-shortens), `test_a4_fixture_cases.py` |
| Breaker open, cool down, probe | `test_a4_breaker.py`, 18 tests including the half-open single probe, a failed probe reopening, per-source isolation; `run_fixture_demo.py`'s breaker sequence |
| Redirect, oversized body, wrong content type, truncated stream, immediate close | cases **A4-10, A4-11, A4-08, A4-02, A4-01**; `test_a4_response.py`, `test_a4_integration.py` |
| Fake provider test-only and out of the image | `infra/testing/fake_provider/` and `infra/testing/a4_demo/` are **outside the ingestion build context**; `tests/test_image_packaging.py` asserts existence, the outside-the-context property, the absence of a transport, and by `ast` import node that `cbdc_ingestion/` imports neither; `test_a4_demo.py::test_the_demonstration_opens_no_socket` |

**Verdict: A-4 is exercised** through an in-process transport seam — **simulated, never
against a real connection** (§4).

### 2.3 The nineteen 3.3-A acceptance criteria

`docs/PHASE3_33A_AUTHORIZATION.md` §9's criteria **1–18 plus 5a** each have their named
suite present and passing (§3). **Criterion 10a stays deferred** — the *Unavailable*
display for a withdrawn source's stored values (A-11(b)) needs the observation store
(AD-11, C-5) and the panel behaviour (C-8), both excluded from this scope. **Criterion
11's assertion was replaced, not weakened:** one vacuous test became four tighter ones,
and `test_a_4_is_actually_exercised_by_the_suite` means the exercise cannot be removed
while the suite is green (`docs/PHASE3_A4_INTERFACE.md` §5.1). **Criterion 5's nine
`DIRECT_CLASSIFIER_ONLY` cases remain unreachable through `run_cycle`**, because the
unchanged D-24 strict validator refuses them before the classifier; that limit is
accepted and disclosed, not closed.

**Criteria 17 and 18** rest on CI jobs (`acceptance-stack`, `acceptance-browser`,
`guards`, `regression-gate`, `phase3-acceptance`) reported passing on **PR #42 /
`549907b`**, not on a local run.

## 3. Verification performed for this record

On `feature/phase3-target-b`, Python 3.10.11, from the repository root:

| Command | Result |
|---|---|
| `cd services\ingestion ; python -m pytest -q` | **1489 passed** (1487 at `549907b`, plus the two added here) |
| `python infra\testing\a4_demo\run_demo.py` | **30/30 checks across 6 scenarios**, exit 0 |
| `python infra\testing\a4_demo\run_fixture_demo.py` | **12 fixture cases and the breaker sequence, `RESULT: OK (0 failing)`**, exit 0 |
| `python -m pytest tests/` (Phase 1, criterion 18) | **193 passed, 9 warnings** — the known pandas `pct_change` warnings, unchanged |

**A correction to D-26's D-20 row.** It records the two A-4 demonstrations as *"verified
locally only — no workflow runs them"*. That is no longer accurate: both are executed
**inside the ingestion suite** (`tests/test_a4_demo.py`, `tests/test_a4_fixture_cases.py`,
in process), and `.github/workflows/phase3-observations.yml`'s `ingestion-unit` job runs
that suite with a no-skips assertion. They are **CI-enforced through the suite**. The
standalone CLIs remain a manual convenience. D-26's substantive point stands: **a
mechanical check is not independent human review.**

## 4. What is NOT claimed, and must be carried forward

**The seam is in-process.** Every transport fault above is a **scripted step against a
local fake**, not a real socket. Carried forward verbatim from
`docs/PHASE3_A4_INTERFACE.md` §6:

| Not covered | What it needs |
|---|---|
| TLS handshake failure and timeout | a real transport; **AD-10** |
| DNS resolution failure | a real transport; **AD-10** |
| Socket reset mid-response, real read timeout | a real transport |
| Real mid-flight connection close (ours is a `truncated` flag) | a real transport |
| HTTP redirect **following** (ours asserts the refusal only) | AD-10, egress allowlist |
| Chunked transfer encoding; a body streamed past the limit on the wire | a real transport |
| Real `Retry-After` HTTP-date handling | a trustworthy wall clock; AD-5 §3.5 forbids an adapter reading one |
| Egress allowlist enforcement, **A-9 T-5 per adapter from inside the container** | **AD-10**; A-9 |
| Anything against a real provider | **Gate 3**, which does not exist |

Also outstanding: **criterion 10a / A-11(b)**; **criterion 5's nine direct-classifier-only
cases**; **AD-8 as a whole**, so **official exit criterion 9 is unmet** — the budget is
recorded but **no load test exists and T6 is not instrumented**; and the **unapproved**
documents AD-2, AD-3, AD-4 Part 2's remaining questions (Q1, Q3–Q7), AD-6 Part 2, AD-7,
AD-9, AD-10, AD-11, AD-13, which keep **F-5 provisional**. **Manual observations remain
DISABLED under D-26**; a waiver is never independent confirmation.

**Stress and faults are synthetic.** The timing profile is labelled `SIMULATION_ONLY` and
is **not AD-8**. The data, the rates and the failures are generated.

## 5. The sign-off asked for

| # | Asked of the owner | Status |
|---|---|---|
| 1 | Accept §2 as the comparison of 3.3-S's approved exit criteria against the evidence | **OPEN** |
| 2 | Accept that **A-4 is exercised**, in the **in-process, simulated** sense of §4 and no further | **OPEN** |
| 3 | Accept **§4 as the outstanding set**, carried into 3.3-L and the AD-10 work rather than closed | **OPEN** |
| 4 | **Declare the 3.3-S exit reached**, which `docs/PHASE3_SCOPE.md` §2.2.4 lists as unauthorized until declared | **OPEN** |
| 5 | Note that item 4 **unblocks nothing on its own**: 3.4 depends on 3.3-S *and* on AD-2 and AD-3, which are **approved as documents but start no code**, and **no code milestone may begin before its own required deliverables are approved**. 3.4 stays **not started and not authorized** | **OPEN** |

**Until item 4 is granted, 3.3-S's exit is not reached**, and no document in this
repository may be read as claiming otherwise.
