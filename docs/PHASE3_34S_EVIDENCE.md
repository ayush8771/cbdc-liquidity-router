# Phase 3.4-S — evidence register, and what still blocks the synthetic exit

**Status: v1.0, 3 December 2026.** Prepared under **D-26** on branch
`feature/phase3-target-b`. **This is not an exit claim and no gate moves.** It records what is
implemented and measured for milestone 3.4's synthetic scope, and separates what genuinely blocks
the **3.4-S synthetic exit** from what belongs to a **later gate**.

`docs/PHASE3_SCOPE.md` §7.1 scopes milestone 3.4 as *"validation, normalization, duplicates, late
events, idempotency, replay, downstream publication"*, with the synthetic exit *"replay and fault
handling shown with synthetic events, observed and simulated state kept distinct"*.

All evidence below is **synthetic**, in a **private** environment, with **no provider,
credential, egress or network beyond host loopback inside a test**. `usage: display_only` is on
every envelope, the **D-24 generator and `GET /v1/latest` remain the service default and
unchanged**, the spool and `/v2/events` are **off unless configured**, `ppoProjected` stays
disabled, and **all four capability gates remain CLOSED**.

---

## 1. Evidence register

| §7.1 item | Proven by | Where |
|---|---|---|
| **Validation** | The existing AD-4 validator is the single trust boundary; normalization adds none and repairs nothing | `test/unit/observationNormalize.test.ts` (B1), `services/ingestion/tests/test_envelope*.py` |
| **Normalization** | Storage shape, the envelope's own `payload_sha256`, `supersedes` carried not inferred, purity under any clock | B1, B2 |
| **Duplicates and idempotency** | Same `event_id` is a no-op; different content conflicts under the payload-hash rule; both rules kept per path (P-4) | A3, A3b (`observationReplay.test.ts`), C11 (`observationHandoff.test.ts`) |
| **Late events** | Stored, never current, counted by bucket; beyond the horizon refused **before** any write; corrections never restore a superseded event | B3, B4, B5 (`observationPublication.test.ts`) |
| **Replay, gap-safe** | Withholding behind an open lower-XID writer; sequence/XID inversion; window boundary on an injected clock; retention; stall counter; replay order vs current value; cursor concurrency | A1, A1b, A2, A4, A5, A6, A8 + cursor concurrency |
| **Downstream publication** | One window per pass; the cursor advances only when **every** subscriber is durable; a failure redelivers | B6, B7 |
| **A subscribing consumer** | Idempotent by `event_id`; current value by `source_timestamp`, not replay order | B8 |
| **Observed and simulated kept distinct** | A stored `provenanceClass` column with a CHECK; the replay window narrowed **in SQL**; an observed-only subscriber sees zero synthetic rows and the reverse | B9, `observationCursor.test.ts` (Part B) |
| **Durable acceptance before acknowledgement** | A persistent spool; acknowledgement only after the events are committed; backpressure instead of discarding anything accepted | C1–C6, `test_handoff_spool.py` |
| **End to end, synthetic** | The **real** ingestion component as a child process: generation → spool → handoff → acceptance → gap-safe replay → subscriber current values | C7 |
| **Fault handling** | **F-1** consumer restart, **F-2** storage failure, **F-3** store restart, **F-4** lost acknowledgement — each its own test and counter | C8, C9, C10, C11 |
| **Outage and recovery** | An ingestion restart keeps unacknowledged entries and delivery resumes; a real container destroyed and replaced keeps the spool | §5 test, `infra/scripts/tests/test_spool_volume_recovery.py` |
| **Missing offsets detected** | A hole in the kept window is counted on load; a page whose `positions` are not contiguous is refused and nothing in it is accepted | `test_handoff_spool.py`, `observationCursor.test.ts` |
| **Durable consumer position** | Loaded at start, written by compare-and-set **after** acceptance; a crash between the two redelivers; a second worker's advance is refused | `observationCursor.test.ts` (Part A) |
| **R-17 counters** | One report across the handoff, acceptance, publication and the consumer; spool occupancy, refusals and backlog age at the producer | C12, `test_handoff_spool.py` |
| **Non-interference (AD-6 T-1, T-2)** | Routing responses, the inference requests behind them and Phase 2 row counts identical under replay and under publication load | A7, B10 |
| **Isolation (AD-6 B-3, B-5)** | The import-boundary inventory; ingestion holds no credential and no database route; the one writable path is the spool, asserted in the boundary suite and in a real container | `observationIsolation.test.ts`, `test_boundary.py`, `test_spool_volume_recovery.py` |
| **Mandatory, not skippable** | CI runs the end-to-end suites against a real PostgreSQL and a real Python import with `CBDC_REQUIRE_E2E=1`, so a missing prerequisite **fails**; both JUnit reports are checked for skips | `.github/workflows/phase3-observations.yml` job `phase34-handoff-e2e`, `test_phase3_workflow.py` |

## 2. True 3.4-S synthetic-exit blockers

These are **inside** the synthetic scope. Until each is closed, 3.4-S cannot be claimed.

| # | Blocker | What closing it needs |
|---|---|---|
| **S-1** | **The exit record and the owner's grant.** No evidence package has been assembled as a 3.4-S exit, and no grant exists | A record in the form of `docs/PHASE3_33S_EXIT.md`, then the owner's decision |
| **S-2** | **The pre-acceptance loss contract is unratified.** A full spool now refuses the new append and counts it (`rejected_full`, `handoff_rejected`) instead of discarding something already accepted. That refusal is still **loss before the acceptance point** (AD-2 §7 **L-4**) | An **owner decision**: accept this counted refusal as the contract, or require an unbounded spool or a generator that blocks. Code is complete either way |
| **S-3** | **No internal `degraded` source state for a stalled handoff.** AD-2 §7 **L-1** and AD-5 §9.2 expect the source to enter the **internal** `degraded` state while the consumer is not acknowledging. Only the counters exist today: `oldest_age_ms`, `stale_unacknowledged`, `rejected_full` | Map the spool backlog onto the existing internal status (`status.py`), with a test. It must stay **internal**: `starting`, `ok`, `outage` are the only published values |
| **S-4** | **The handoff is not composed into the running service.** Nothing wires `handoffClient.ts` into the backend's lifecycle, so the end-to-end path exists only under test | A composition change in `app.ts`/`server.ts` behind an off-by-default setting, with the D-24 poller untouched — a small slice of its own |
| **S-5** | **Provenance isolation is enforced by query, not by privilege.** Part B of `docs/PHASE3_34S4_MIGRATION_PROPOSAL.md` is applied; **Part C** (per-class views, a reader role, `REVOKE`/`GRANT`) is not | An **owner decision**: apply Part C, which alters **AD-11 Part A**, or record that query-level enforcement is the standard for the private synthetic phase |
| **S-6** | **`/v2/events` has no machine contract.** `contracts/events/` carries schemas and fixtures for the D-24 messages; the handoff page shape is checked only by the two suites | A schema and fixtures under `contracts/events/`, judged by the existing checker on both languages (AD-1 §3.7 **P-8**) |

## 3. Later gate requirements — NOT synthetic-exit blockers

Each of these is outside the synthetic scope, and none of them can be closed by synthetic work.
They are listed so that they are not mistaken for 3.4-S blockers.

| Item | Where it belongs |
|---|---|
| **Capacity and latency**: AD-2 **R-1 to R-3**, **R-11 to R-13**; **T6** render instrumentation is absent, so **exit criterion 9** is unmet and **AD-8 §6.2.1**'s escalation is untouched | Gate work; AD-8 re-approval |
| **Live transport**: TLS, DNS, socket reset, redirect following, **A-9 T-5** egress. A-4's faults remain **in-process and simulated** | 3.3-L and Gate 3 |
| **AD-6 B-4's inference side** (**T-13**, AD-10 §3.6 probes) and **AD10-D8** TLS | AD-10; Gate 4 |
| **AD-12 §3.3 load modes** | Deferred by its own approval |
| **AD-5's semantic deduplication keys** (X-3), **AD5-Q10**; **AD5-Q7** off the synthetic paths | AD-5's approval |
| **AD-3's browser-side streaming mechanism** (H-1 decided the handoff only) | AD-3's remaining choice |
| **A real provider, Gate 3 terms, retention by provider** | Gate 3 |
| **The unresolved independent reviews of five approved documents** (**P-10**); **D-26** means no new review is possible | Governance |

## 4. Measured, at this commit

| Suite | Command | Result |
|---|---|---|
| Ingestion | `cd services\ingestion ; python -m pytest -q` | **1507 passed** |
| Infra scripts | `cd infra\scripts ; python -m pytest -q tests\` | **619 passed** (includes the real-container spool recovery and the compose invariants) |
| Backend | `npm test` in `services\backend`, `DATABASE_URL` set | **2140 unit + integration suites**, see §5 of the commit log |
| Typecheck | `npx tsc -p tsconfig.json --noEmit` | clean |

The database-backed suites ran against **PostgreSQL 18.6** in a throwaway container database,
created for the run and removed afterwards. The project's dev stack was not used. No Python
Phase 1 suite was run: no Phase 1 code changed.
