# Phase 3.3-S — exit record

**Status:** **APPROVED — the Phase 3.3-S synthetic exit is reached**, granted by the project
owner on **3 December 2026**, subject to two conditions, both of which were checked and hold
(§5.1). **This is a milestone exit, NOT a gate:** it passes no gate, activates no capability,
authorizes no code and starts no milestone.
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

Also outstanding: **criterion 10a / A-11(b)** and **criterion 5's nine
direct-classifier-only cases**.

**Corrected, 3 December 2026 — the document statuses below supersede this record's first
draft.** That draft carried `docs/PHASE3_A4_INTERFACE.md` §1's list of unapproved documents
forward verbatim. It was accurate when that document was written and is **outdated now**:
the owner approved the **consolidated milestone 3.1 architecture package** on **3 December
2026** (`docs/PHASE3_3_1_APPROVAL_PACKAGE.md` §11, scope §2.2.7, under **D-26**). The
correct statuses are:

| Was claimed in the first draft | Correct status |
|---|---|
| AD-2, AD-3, AD-6 Part 2, AD-7, AD-9, AD-10, AD-11, AD-13 **unapproved** | **Approved documents** as of 3 December 2026, with the policy decisions **P-1 to P-11** |
| **AD-4 Part 2** unapproved, **Q1 and Q3–Q7 undecided** | **Approved as a document** (v0.3). The **C-1 derivation is unchanged** and its **residual risk stays open** |
| **AD-8 as a whole** unapproved, **F-5 provisional** | **AD-8 is approved as a whole**, **AD8-Q1 to Q10 decided**, and **AD8-Q4 and Q8 — both required before 3.4 — are settled** and moot under **AD2-D3**'s lower §6.2 capacity envelope. F-5's targets are **no longer provisional for want of AD-8's approval** |
| **Official exit criterion 9 unmet** | **Unchanged and still unmet** — AD-8 records the budget, but **no load test exists and T6 is not instrumented** (**E-3**) |

**What that approval did not do, and this record does not either:** they are **architecture
decision records only**. **No code, migration, privilege change, role, schema, trigger,
network change or deployment is authorized, no milestone is started, and no gate passes.**
**AD-6 is approved as a design decision and is NOT enforced on either half**; **AD-11 Part
A** is preserved unchanged and its role subset is the **only database enforcement in
effect**. **Still open and preserved:** the **gap-safe replay mechanism** (**AD2-D8** =
**AD11-D14**, deferred under **D-2** to AD-3 implementation, with AD-2 §5.3's
concurrent-writer test as acceptance), **B-4**, **AD10-D8** (TLS), **AD-12 §3.3's load
modes**, **AD5-Q6**, the unmet evidence **E-1 to E-14**, and the **unresolved independent
reviews of five approved documents**. **Manual observations remain DISABLED under D-26**,
**`confirmed: false` is not implemented**, and a waiver is never independent confirmation.

**Stress and faults are synthetic.** The timing profile is labelled `SIMULATION_ONLY` and
is **not AD-8**. The data, the rates and the failures are generated.

## 5. The exit decision

**Granted by the project owner on 3 December 2026.** Approved under **D-26**: no independent
human review.

| # | What the owner accepted | Status |
|---|---|---|
| 1 | §2 as the comparison of 3.3-S's approved exit criteria against the evidence | **ACCEPTED** |
| 2 | That **A-4 is exercised**, in the **in-process, simulated** sense of §4 and **no further** | **ACCEPTED** |
| 3 | **§4 as the outstanding set**, carried into 3.3-L and the AD-10 work rather than closed | **ACCEPTED** |
| 4 | **The 3.3-S exit is reached** | **GRANTED** |
| 5 | That item 4 **unblocks nothing on its own** (§6) | **ACCEPTED** |

### 5.1 The two conditions, and the check of each

The grant was made subject to two conditions. Both were checked before this record was
changed, and both hold.

**Condition 1 — correct the outdated AD approval statuses.** **HOLDS, and is corrected.**
The first draft's §4 closing paragraph listed AD-2, AD-3, AD-4 Part 2, AD-6 Part 2, AD-7,
AD-8, AD-9, AD-10, AD-11 and AD-13 as unapproved, carried verbatim from
`docs/PHASE3_A4_INTERFACE.md` §1, which predates the **3 December 2026** consolidated 3.1
approval. §4's correction table now states each document's real status, and separates what
that approval did change (document status) from what it did not (**no code, no milestone,
no gate**). The one status that did **not** change is the one that matters most here:
**official exit criterion 9 is still unmet.**

**Condition 2 — identify the existing test proving the synthetic adapter feeds the
envelope.** **HOLDS.** The test is:

> `services/ingestion/tests/test_adapter_integration.py::test_the_adapter_path_conforms_to_the_UNCHANGED_approved_contracts`

It is pre-existing — part of the bounded 3.3-A work, not added for this exit — and it is
the direct evidence for the exit's words *"synthetic adapter feeding the envelope"*. It:

- starts `IngestionService` with the **registry-selected** source (`sources=(synthetic.fx,)`)
  on a `ManualClock`, advances it and calls `tick()`, so the envelopes come through the
  **real service path**, not a hand-built fixture;
- validates the whole `/v1/latest` body against the **unchanged**
  `contracts/events/ingestion-latest.v1.schema.json`, resolved against the **unchanged**
  `contracts/events/event-envelope.v1.schema.json`, with `jsonschema`;
- asserts the wrapper's `source_id` is `{"const": "synthetic.fx"}` — the constraint that
  made the adapter path fit the approved contracts without moving one;
- passes every event through `cbdc_ingestion.validation.validate_fx_envelope`, the
  component's own **unchanged strict** validator;
- **cannot pass vacuously:** `assert body["events"]` requires the adapter to have actually
  produced envelopes.

Supporting it, also pre-existing: `test_the_adapter_path_publishes_under_the_shared_source_id`,
`test_the_adapter_reproduces_the_generator_s_values_for_the_same_seed`,
`test_the_adapter_preserves_decimal_strings_with_their_trailing_zeros`,
`test_the_adapter_emits_no_bridge_state_value` and `test_schema_conformance.py`.

**No test was re-run for this revision**, as the owner directed. §3 records the results
measured at `f721ffe`, which this docs-only change does not affect.

## 6. What this exit does not unblock

**Milestone 3.4 is NOT started and NOT authorized**, and this exit does not start it. 3.4
depends on 3.3-S **and** on 3.1's AD-2 and AD-3 **and**, under **D-22**, on the approved
AD-1 component view. AD-2 and AD-3 are **approved documents that authorize no code**, and
**no code milestone (3.2–3.7) may begin before the AD-1 component view and that milestone's
own required deliverables are approved.** Its own prerequisites, still open:

| Prerequisite for 3.4 | Status |
|---|---|
| **3.3-S exit** | **Met by this record** |
| **AD8-Q4 and AD8-Q8**, both "required before 3.4" | **Settled** 3 December 2026, and moot under AD2-D3's lower envelope |
| **Gap-safe replay mechanism** (**AD2-D8** = **AD11-D14**) | **OPEN.** The *requirement* is approved; the **mechanism is deferred under D-2** to AD-3 implementation, with **AD-2 §5.3's concurrent-writer test** as acceptance. 3.4 is the milestone that implements replay, so this is its first blocker |
| **An owner authorization for 3.4 itself**, naming its scope, exclusions and acceptance criteria | **Does not exist.** Every bounded slice so far (D-24, 3.3-A, 3.3-S Target A, 3.2-S1) needed one |
| **E-3 — T6 render instrumentation** | **Does not exist**, so §3.1's end-to-end p95, §3.2's T5→T6 segment and §3.4's reconnect-to-render p95 are unmeasured, **N-1 and N-4 are blocked**, and **official exit criterion 9 stays unmet** |
| **AD5-Q11(b)** (narrow the general `event_id`-inequality rule or widen the slice's) | **Due** under **P-4**, because the package opened AD-7 |
| **B-4**, **AD10-D8** (TLS), **AD-12 §3.3 load modes**, **AD5-Q6**, **E-1 to E-14**, the **unresolved independent reviews** of five approved documents | **OPEN** |

**All four capability gates remain CLOSED** (D-18). **3.3-L stays blocked on Gate 3**, which
does not exist. **No real network fault has been exercised, and none is claimed.**
