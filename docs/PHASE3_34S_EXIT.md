# Phase 3.4-S — PROPOSED synthetic exit record

**Status: v1.0, 3 December 2026 — PROPOSED. NOT GRANTED. The exit is NOT reached.**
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
