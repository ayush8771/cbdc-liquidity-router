# Phase 3.4-S — PROPOSED synthetic exit record

**Status: v1.1, 3 December 2026 — GRANTED by the project owner. Milestone 3.4-S is REACHED.**
The grant is recorded in §7 and was given on this record and on the **passing CI at `9eb5a57`**.
**It is a milestone exit, not a gate: all four capability gates remain CLOSED (D-18), §3's
non-claims and §4's limitations L-1 to L-7 are part of the grant, and milestone 3.5 is NOT
authorized** (§8). The body below is the record as proposed and is **unchanged** apart from this
status block and §7, so what was granted is exactly what was read.
Prepared under **D-26** (solo governance: no independent human review) on branch
`feature/phase3-target-b`, for the owner's decision. **No gate moves, all four capability gates
remain CLOSED (D-18), and nothing in this document asserts readiness for a provider, a
deployment or a gate.**

**What is proposed:** that milestone **3.4's synthetic scope** — `docs/PHASE3_SCOPE.md` §7.1,
*"validation, normalization, duplicates, late events, idempotency, replay, downstream
publication"*, exiting on *"replay and fault handling shown with synthetic events, observed and
simulated state kept distinct"* — is **implemented and evidenced** as §2 records, subject to the
limitations in §4 and the owner's two ratified decisions in §1.

**Boundaries, unchanged.** Private development environment only (D-16); **synthetic-only**: no
provider, credential, egress, internet route or site. `usage: display_only` on every envelope;
the **D-24 generator and `GET /v1/latest` remain the service default and are unchanged**; the
spool and `/v2/events` exist only when `CBDC_INGESTION_SPOOL_DIR` is set and the backend half
only when `OBSERVATIONS_HANDOFF=on`, both empty by default; `ppoProjected` disabled; the OpenAPI
files stay DRAFT.

---

## 1. The owner's decisions this record relies on (3 December 2026)

| Decision | What was approved | Where it is implemented |
|---|---|---|
| **AD-3 H-1** | The **durable** option: a bounded persistent ingestion spool, a versioned private handoff, acknowledgement only after durable acceptance, idempotent retry | `docs/PHASE3_34S3_AUTHORIZATION.md` §1; `spool.py`, `/v2/events`, `handoffClient.ts` |
| **AD-1 §3.6 [P-6]** | The **narrow** amendment: exactly one named volume at the spool path; every other isolation clause unchanged | `docs/PHASE3_AD1_COMPONENT_VIEW.md` §3.6; `infra/compose.observations.yaml` |
| **S-2** | **Bounded spool-full refusal before acceptance, explicitly counted.** A durably accepted, unacknowledged event is **never** discarded | `spool.py` raises `SpoolFull`, counts `rejected_full`; the service counts `handoff_rejected` |
| **S-5** | For the **private synthetic-only** phase: **SQL-level provenance filtering is acceptable with a documented limitation.** Database **privilege** isolation stays **incomplete**; **Part C is NOT authorized**; **no real observed-data access** | Migration Part B (column, CHECK, index) and the reader's SQL filter; the limitation is §4 L-3 |

**S-5's limitation, stated where it belongs and not only here:** `docs/PHASE3_34S4_MIGRATION_PROPOSAL.md`
Part C is written out in full and deliberately unapplied. **AD-11 Part A's privileges are
untouched**, and an observed-only consumer's guarantee is enforced by the **query**, not by a
grant. This is acceptable only while every row is synthetic, which the envelope validator
enforces (it accepts `provenance_class: "synthetic"` alone). **Real observed data must not be
admitted on this path.**

## 2. Requirement-to-evidence map

Every item ran on **synthetic** data, with no provider and no network beyond host loopback
inside a test. Details and command lines: `docs/PHASE3_34S_EVIDENCE.md`.

| Requirement | Evidence | Where |
|---|---|---|
| Validation at the trust boundary | The existing AD-4 validator is the only one; normalization adds none and repairs nothing | B1; `test_envelope*.py` |
| Normalization | Storage shape, the envelope's own `payload_sha256`, `supersedes` carried not inferred, purity under any clock | B1, B2 |
| Duplicates and idempotency (AD-3 H-2(a)) | Same `event_id` a no-op; differing content a conflict; both rules per path (P-4) | A3, A3b, C11 |
| Late events (AD-2 §6, R-5) | Stored, never current, counted by bucket; beyond the horizon refused **before** any write; corrections never restore a superseded event | B3, B4, B5 |
| Gap-safe replay (AD-2 R-4, R-9; AD2-D8 = AD11-D14) | Withholding behind an open lower-XID writer; sequence/XID inversion; window on an injected clock; retention; stall counter; replay order vs current value; cursor concurrency | A1, A1b, A2, A4, A5, A6, A8 |
| Downstream publication | One window per pass; the cursor advances only when **every** subscriber is durable; a failure redelivers | B6, B7 |
| A subscribing consumer | Idempotent by `event_id`; current value by `source_timestamp` | B8 |
| **Observed and simulated kept distinct** (R-14) | A stored `provenanceClass` with a CHECK; the window narrowed **in SQL**; observed-only sees zero synthetic rows and the reverse | B9; `observationCursor.test.ts` |
| Durable acceptance before acknowledgement (H-5) | A persistent, fsynced spool; a torn trailing record discarded; acknowledgement only after commit | C1–C6 |
| **Bounded refusal, never silent loss** (S-2) | Both bounds refuse the new append and keep everything spooled; the refusal is counted; a full spool does not stop the service | `test_c3_*`, `test_s3_a_full_spool_is_degraded_too` |
| Missing offsets detected | A hole in the kept window counted on load; a page with an internal hole refused; an acknowledged prefix correctly **not** a gap | `test_a_missing_position_*`, `observationCursor.test.ts` |
| Durable consumer cursor | Loaded at start, written by compare-and-set **after** acceptance; a crash between the two redelivers; a rival advance refused | `observationCursor.test.ts` (Part A) |
| **Fault handling** F-1 to F-4 (AD-2 §7) | Consumer restart; storage failure; store restart; lost acknowledgement — each its own test and counter | C8, C9, C10, C11 |
| **Degraded handoff state** (S-3; L-1, AD-5 §9.2) | An unacknowledged backlog or a full spool puts the handoff in the **internal** `degraded` state, on its own axis, asserted absent from the published set and from every wire body | `test_s3_*` |
| Outage and recovery | An ingestion restart keeps unacknowledged entries; a real container destroyed and replaced keeps the spool; the composed runner recovers across a producer restart | §5 test, `test_spool_volume_recovery.py`, S-4 test |
| **Integrated pipeline** (S-4) | `OBSERVATIONS_HANDOFF=on` composes the runner in `server.ts`; the real ingestion process drives generation → spool → handoff → acceptance → replay → subscriber, with one row per `event_id` | S-4 test, `observationHandoffRunner.test.ts` |
| **Machine-readable contract** (S-6) | `contracts/events/handoff-page.v1.schema.json`, 19 shared fixtures, the Python checker's semantic rules, and the **same** fixtures judged by the real backend client — both languages agree | `check_event_contracts.py`, `observationConformance.test.ts`, `test_s6_*` |
| R-17 counters | One report across the handoff, acceptance, publication and the consumer; occupancy, refusals, backlog age and `handoff_state` at the producer | C12 |
| Non-interference (AD-6 T-1, T-2; H-7) | Routing responses, inference requests and Phase 2 row counts identical under replay and publication load | A7, B10 |
| Isolation (AD-6 B-3, B-5) | The import inventory; no credential, no database route; the spool is the one writable path, asserted in the boundary suite and in a real container | `observationIsolation.test.ts`, `test_boundary.py`, `test_spool_volume_recovery.py` |
| Mandatory, non-skippable CI | A real PostgreSQL and a real Python import with `CBDC_REQUIRE_E2E=1`, so a missing prerequisite **fails**; migrate + drift; both JUnit no-skip checks; the container volume test | job `phase34-handoff-e2e`; `test_phase3_workflow.py` |

## 3. What this exit does NOT claim

- **Not exactly-once.** Delivery is **at-least-once with an idempotent effect**; a crash between
  acceptance and the cursor write redelivers, and **A3b**, **C11** and the cursor tests assert it.
- **No loss claim before the acceptance point.** A refused append is counted pre-acceptance loss
  (AD-2 §7 **L-4**), which is the approved **S-2** contract — not an absence of loss.
- **No privilege-level provenance isolation** (**S-5**, §4 L-3).
- **No real network fault exercised.** A-4's faults are in-process and simulated, as
  `docs/PHASE3_33S_EXIT.md` records; TLS, DNS, socket reset, redirect following and **A-9 T-5**
  egress remain outstanding.
- **No capacity or latency evidence.** **T6** is not instrumented, so **exit criterion 9** is
  unmet and **AD-8 §6.2.1**'s escalation is untouched.
- **No gate passes, and no milestone after 3.4 is started or authorized.**

## 4. Limitations

| # | Limitation |
|---|---|
| **L-1** | Everything is **synthetic**: one generator, four currency pairs, one `source_id`, fixed seeds. No provider data has been seen. |
| **L-2** | **Pre-acceptance loss remains possible** by design: a full spool refuses new events (S-2). The bound is storage, not a durability guarantee from the source. |
| **L-3** | **Provenance isolation is by query, not by privilege** (S-5). An observed-only consumer's guarantee depends on the reader's `WHERE` clause and on every stored row being synthetic. Part C is unapplied and **real observed data must not be admitted**. |
| **L-4** | **One PostgreSQL version** (18.6), one host, no concurrency beyond two writers, no load. Subtransactions, prepared transactions, logical replication and hot standby are unprobed; a prepared transaction pinning `xmin` stalls replay and is mitigated by timeouts and a counter, not solved. |
| **L-5** | The **container-level** evidence is the ingestion image alone with its volume. **The full Compose overlay with `CBDC_INGESTION_SPOOL_DIR` and `OBSERVATIONS_HANDOFF=on` has NOT been run, and nothing in this record claims it was.** What is verified in a real container is: the spool surviving the container being destroyed and replaced, the read-only root filesystem with the spool as the only writable path, `/v2/events` absent without the setting, and the merged Compose configuration's invariants. The composed runner is verified **in process**, against the real ingestion component as a child process, not inside the overlay. |
| **L-6** | The degraded handoff state is **internal**; nothing publishes it, so an operator sees it only in logs and metrics. |
| **L-7** | **D-26**: no independent review of this record or of the five approved documents it depends on (**P-10**). |

## 5. Remaining work, and what it is NOT

**Genuinely remaining inside the synthetic scope:** only the owner's decision on this record.
Every §2 row is implemented and measured at the commit this document is committed in.

**Explicitly later-gate work, not a 3.4-S blocker:** capacity and latency (R-1 to R-3, R-11 to
R-13, T6, exit criterion 9, AD-8's escalation); live transport (TLS, DNS, socket reset, redirect,
A-9 T-5); AD-6 **B-4**'s inference side and **AD10-D8**; AD-12 §3.3 load modes; AD-5's semantic
deduplication keys, **AD5-Q10**, and **AD5-Q7** off the synthetic paths; AD-3's **browser-side**
streaming mechanism; Gate 3 and a real provider; the **P-10** reviews. None of these can be
closed by synthetic work, and none is proposed as closed here.

## 6. The decision requested

**Grant or refuse the 3.4-S synthetic exit** on this record, with §3's non-claims and §4's
limitations as part of the grant. **Until then 3.4-S is NOT reached**, and milestone 3.5 and
beyond stay **not started and not authorized**.

---

## 7. The owner's grant (3 December 2026)

**The project owner granted the Phase 3.4-S synthetic exit on 3 December 2026**, under **D-26**
(solo governance: no independent human review), on this record and on the **passing CI at commit
`9eb5a57`** of branch `feature/phase3-target-b` — `tests` (Phase 1), `phase2-docker` (Phase 2) and
all twelve `phase3-observations` jobs green, including the mandatory `phase34-handoff-e2e` job and
the AD-6 **T-7** guard and regression gate.

**Milestone 3.4-S is REACHED.** What that means, and only that:

| Preserved by the grant | |
|---|---|
| **Limitations L-1 to L-7 (§4)** | All seven stand, unaltered, as part of the grant — including **L-2** (pre-acceptance refusal is counted loss, the approved **S-2** contract), **L-3** (provenance isolation by query, **not** by privilege; Part C unapplied; **real observed data must not be admitted**) and **L-5** (**the full Compose overlay with the handoff on has NOT been run**) |
| **Synthetic-only operation** | No provider, credential, egress, internet route or site. Private development environment only (D-16) |
| **D-24 defaults unchanged** | The generator and `GET /v1/latest` remain the service default; the spool exists only with `CBDC_INGESTION_SPOOL_DIR`, the backend half only with `OBSERVATIONS_HANDOFF=on`, both empty by default; `ppoProjected` disabled; the OpenAPI files DRAFT |
| **All four capability gates CLOSED** | D-18 unchanged. This exit passes no gate and lowers no exit criterion |
| **No production, live-data, performance or full-Compose claim** | §3's non-claims are part of the grant: no exactly-once, no pre-acceptance no-loss claim, no privilege-level isolation, no real network fault, **no capacity or latency evidence** (T6 uninstrumented, official exit criterion 9 **unmet**, AD-8 §6.2.1's escalation untouched), and no overlay run |

## 8. Milestone 3.5 is NOT authorized

The grant covers **3.4-S and nothing after it**. **3.5, 3.6, 3.7 and 3.3-L remain not started and
not authorized**, and **3.4-L** needs 3.3-L and a Gate 3-approved source. The minimum
prerequisites for a **3.5-S** start, from `docs/PHASE3_SCOPE.md` §7.1's dependency column and its
blocking list, are:

| # | Prerequisite for 3.5-S |
|---|---|
| 1 | **3.4-S reached** — satisfied by this record |
| 2 | **The 3.1 deliverables 3.5 depends on, approved**: **AD-6 Part 2**, **AD-7**, **AD-8** and **AD-9**. AD-6 Part 2 and AD-9 are approved documents under the 3.1 package (D-26); **AD-8 is only PARTIALLY approved** (synthetic rows), so **F-5's targets stay provisional** |
| 3 | **AD-8 approved as a whole, with its §3 segment budgets re-measured** — 3.5-S's own exit is *"latency budget met and fallback exercised"*, which cannot be judged against a partially approved budget document |
| 4 | **T6 render instrumentation** (**E-3**), without which event-to-display latency is not measurable at all and **official exit criterion 9** stays unmet |
| 5 | **A bounded owner authorization of its own**, in the form every slice so far has needed (D-24, 3.3-A, 3.3-S, 3.2-S1, 3.4-S1 to 3.4-S4), with scope, exclusions and acceptance criteria recorded **before** any code |
| 6 | **AD6-Q3** answered if displayed context is to be recorded (the D-24 slice stored nothing; `docs/PHASE3_SCOPE.md` §6 carries the requirement forward to 3.5) |

**Not prerequisites for 3.5-S, and not closed by it:** Gate 1 (`ppo_projected` activation, which
3.5-**L** may use), Gate 3 (a real provider), Gate 4 (exposure), AD-6 **B-4**'s inference side,
**AD10-D8** TLS, AD-12 §3.3 load modes, and the **P-10** independent reviews.
