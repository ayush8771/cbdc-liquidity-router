# Phase 3.5-S — synthetic exit record

**Status: v1.1, 4 December 2026 — GRANTED by the project owner. Milestone 3.5-S is REACHED.**
The grant is recorded in §8 and was given on this record and on the **passing CI at `ae8dd95`** of
branch `feature/phase3-target-b`, including the **successful rerun** of `phase3-observations`
(§4). **It is a milestone exit, not a gate:** all four capability gates remain **CLOSED** (D-18),
**official exit criterion 9 remains UNMET**, operation is **synthetic-only**, the **D-24 defaults
are unchanged**, and **every §6 non-claim is part of the grant**. **Milestone 3.6 is NOT
authorized** (§9). The body below is the record as proposed and is unchanged apart from this status
block, §4's CI evidence (which the grant was conditional on) and the new §8 and §9, so what was
granted is substantially what was read.
Prepared under **D-26** (solo governance: no independent human review) on branch
`feature/phase3-target-b`. Nothing in this document passes a gate, approves a provider, enables
egress, admits real observed data or asserts deployment readiness.

**All four capability gates remain CLOSED (D-18).** D-24 defaults are unchanged. `ppoProjected`
stays **disabled**. The OpenAPI files stay **DRAFT** (`docs/PHASE2_API_CONTRACT.md` v0.4 normative).
Private development environment only (D-16), under **D-26** (solo governance, no independent human
review).

**What this would be, if granted: a milestone exit, not a gate.** Exactly as for 3.3-S and 3.4-S.
Operation is **synthetic-only**. No provider, credential, transport, egress, DNS, TLS or internet
route is involved, and **no real network fault has been exercised**.

---

## 1. Authority and scope

- `docs/PHASE3_35S_AUTHORIZATION.md` — the 3.5-S slices and the §6 exit requirements.
- `docs/PHASE3_35S2_AUTHORIZATION.md` **v1.1** — slice 3.5-S2, including §9's two owner grants of
  4 December 2026 (the fifth change, and `GRANT INSERT` on `ContextClaim`) and §9.3's three extra
  exit requirements.
- `docs/PHASE3_AD8_BUDGETS.md` §2.2, §2.3.1, §2.4, §3.1, §3.2, §3.4 — the budgets and the method.
- `docs/PHASE3_AD9_FALLBACK_DEGRADATION.md` §4.3 — O-10.
- `docs/PHASE3_AD6_ENGINE_BOUNDARY.md` §8 — T-7, T-8, T-9.

## 2. The §6 exit requirements, one by one

| # | Requirement | State | Evidence |
|---|---|---|---|
| 1 | Scope §7.1's 3.5 **S** criterion: latency budget met, fallback exercised on synthetic events, every displayed value labelled | **MET** | rows 2 and 4 below; fallback by the `@on` fault tests and `faultScenarios.test.ts`, green in CI |
| 2 | S-5's measured figures against AD-8 §3.1, §3.2 and §3.4, **with the sample stated** | **MET** | `docs/phase3-evidence/t6_latency_20261204_full/` — §3 below |
| 3 | AD6-Q2 independence in **both** directions; no refusal traceable to an observation | **MET** | AD-6 T-1, T-2, T-9 and the `@off` baseline, green in CI; `observationIsolation.test.ts`, `isolation.test.ts` |
| 4 | Forbidden-wording and label checks pass **as tests**, with **O-10's label clause** verified | **MET** | `wording.test.ts`; `o10Labels.test.tsx` — all three `Freshness` states on screen at once, every Label cell non-empty, plus a compile-time exhaustiveness check |
| 5 | D-24 defaults unchanged; `ppoProjected` disabled; OpenAPI DRAFT; no privilege or schema change | **MET as amended — read this** | D-24 defaults, `ppoProjected` and DRAFT all hold. The clause "no privilege or schema change" does **not**: 3.5-S2 adds one **additive** migration and, under the owner's grant of 4 December, one `GRANT INSERT`. Both are **authorized and disclosed**, never silent. See §5 |
| 6 | Stated non-claims | **MET** | §6 |

### 2.1 The three requirements 3.5-S2 §9.3 added

| # | Requirement | State | Evidence |
|---|---|---|---|
| 6 | The browser sends a claim the server **accepts**, and none with the flag unset | **MET** | `t9-capture.json`: 1 claim, **204**, 4 items; `contextCapture.test.tsx` asserts the default-off build sends nothing |
| 7 | The `cbdc_app` INSERT path verified **as that role** against real Postgres, **including the 409** | **MET** | `role-checks.txt`: `INSERT 0 1`; duplicate → `duplicate key value violates unique constraint "ContextClaim_requestKind_recordId_key"`; **409 through the endpoint** against a `cbdc_app`-backed server |
| 8 | **AD-6 T-9** in the browser: identical whether the claim was recorded, absent or failing | **MET** | with the claim path aborted, a second identical transaction gave the **same result region** apart from its id, no claim reached the server, no error surfaced |

## 3. The measured figures

`python e2e/p3_t6_latency.py`, exit 0. Soak 300 s, 620 messages, 620 rendered.

| Figure | AD-8 | Measured | Budget | Samples |
|---|---|---|---|---|
| T5→T6 p95 | §3.2 | **0.9 ms** | ≤ 250 ms | 620 |
| **T1→T6 p95** | **§3.1** | **478.7 ms** | ≤ 1000 ms | **599** |
| **Reconnect-to-render p95** | **§3.4** | **1031.1 ms** | ≤ 5000 ms | **8** |
| First snapshot to arrival p95 | §3.4 | **53.4 ms** | ≤ 500 ms | 9 |
| Clock agreement p50 / max | §2.4 | 3.2 / 37.5 ms | — | 620 |

**T1→T6 is a measurement, not a bound.** It follows AD-8 §2.4's correlated-marker method: T1 is the
event's `retrieved_at`, T6 the paint, paired on the **single host** of F-6. The older composed lower
bound is reported beside it at 475.5 ms; the 3.2 ms between them is the clock-agreement p50, which
is precisely the transit the bound omits. The two are **never merged into one claim** (§2.3.1).

**Reconnect is a real recoverable disconnect** — a backend restart — timed from where AD-8 starts
it, the backend reachable **through the edge proxy**, polled at 50 ms. No excluded case is involved.
Over three runs the p95 was 1031 / 1382 / 1576 ms. This answers the first half of **N-4**: the
**real client**, with its own backoff and timeouts.

**Gap 1a is closed.** T6 is instrumented, behind the harness-only `VITE_T6_PROBE` flag (AD8-Q9), so
no timing path exists in a default build.

## 4. Tests and CI

| Suite | Result |
|---|---|
| Backend | **2203 passed, 0 failed** (`node scripts/run-tests.mjs`) |
| Web | **1813 passed, 0 failed** (`npx vitest run --no-file-parallelism`) |
| AD-6 T-7 / T-8 | **PASS** locally and in CI at `7eb6d0e`; T-7 435 changes, none in a protected path |
| `phase3-observations`, `tests`, `phase2-docker`, `phase3-oidc-smoke` | all green at `7eb6d0e` (12/12 jobs) |
| **CI at `ae8dd95` — the commit this record describes** | **all four workflows green**: `tests` (run `47317976411`), `phase2-docker` (`47317976439`), `phase3-oidc-smoke` (`47317976302`) and `phase3-observations` (`47317976322`, **attempt 2**). **21 check runs: 20 success, 1 skipped** (`inference image`, skipped by the changed-areas filter), **0 failures** |
| **The rerun** | On attempt 1 of `phase3-observations` at `ae8dd95`, 11 of 12 jobs passed and **`Phase 3.4 durable handoff end to end (ingestion -> backend -> replay -> subscriber)`** failed. Attempt 2, rerun on the same commit, passed **12/12**, that job included (completed 2026-12-04T11:08:29Z). The rerun changed no code: `ae8dd95` is the same tree |
| `p3_context_claim_role.py` | **8 passed, 0 failed** |
| `p3_t6_latency.py` | both phases passed, exit 0 |

**CI has run on the commit this record describes, and passed.** The two rows above are the
evidence the grant was made conditional on. The attempt-1 failure of the handoff end-to-end job is
disclosed rather than hidden: it passed on rerun at the same tree, and **a job that needed a rerun
is not evidence of stability** — see §6.

## 5. Four real defects this evidence found

Recorded because they are the reason the evidence is worth having: all four were invisible to unit
tests and surfaced only against a live stack or a real role.

1. **A genuine duplicate claim returned 500 instead of 409.** `GRANT INSERT` only forced the store
   from `create` to `createMany`, and `createMany` does not report the unique violation in the
   `P2002` shape `create` does, so the error-metadata check did not recognise it. Fixed by removing
   the error sniffing: `skipDuplicates: true` and the returned **count** decide the duplicate.
2. **`cbdc_app` held no privilege at all on `ContextClaim`.** `db-roles.sql` revokes everything and
   names no Phase 3 table, so the endpoint would have failed with *permission denied* on the OIDC
   role path while working on the owner-role dev path. Closed by the owner's grant. **The same gap
   is still open for 3.4-S's P-2 and P-4 tables.**
3. **Two test fixtures were clock-dependent.** A hardcoded `2026-12-04T09:00:00Z` record against
   AD-7 §8.1 step 6's five-minute window meant six tests passed only within five minutes of that
   instant and returned 422 at any other hour — CI would have failed on an unchanged commit.
4. **Two harness defects**: `--grep @t6` also matched `@t6reconnect`; and reports were written into
   Playwright's own `outputDir`, which it clears each run, so one phase deleted the other's report.

## 6. Non-claims — part of this proposal

- **Official exit criterion 9 remains UNMET.** Gap 1a is closed and the §3 budgets are measured, but
  **no load test exists** and AD-8 §6.2's envelope — **20 events/s sustained, 100 burst** — has never
  been driven. The observed rate was about **2 events/s**, the generator's own interval. **AD-8
  §6.2.1's escalation is untouched; E-4 and E-9 stay open.** Granting 3.5-S would **not** meet it,
  exactly as 3.3-S and 3.4-S did not.
- **No capacity evidence. No real network fault.** The live-transport set — TLS, DNS, socket reset,
  redirect following, A-9 T-5 egress — stays outstanding.
- **Displayed context is not recorded for every routed transaction.** Capture exists only while a
  dashboard is open, because `ObservationsSection` is mounted only there. Held to be correct — the
  claim is about what was *displayed* — but it is a real limit, and the rows claimed are those on
  screen at **completion**, not at submission. A claim is a claim, never proof (AD-7 §8).
- **`OBSERVATIONS_ROUTE_STATUS=on` is required** alongside `CONTEXT_CLAIMS=on` for capture to happen
  at all. Both are **off by default** and were set only in a disposable stack's own env file.
- **N-4 is only partly met**: the restart cause is measured, not *each* recoverable cause.
- **First snapshot rests on 9 samples**; T6 is late by up to about one frame, so every figure ending
  at T6 is a lower bound on that account.
- **Single host, single machine, no competing load.** Not production numbers.
- **Still open and unchanged:** **E-1 to E-14**, **B-4**, **AD10-D8** (TLS), **AD-12 §3.3** load
  modes, **AD5-Q6**, the unresolved independent reviews of five approved documents, and **AD-9
  §4.3's other reading of O-10** — that a *routing* value without a label must be refused — which
  stays **PROPOSED** and is **not adopted here**.
- **Manual observations remain DISABLED under D-26; a waiver is never independent confirmation; and
  `confirmed: false` is not implemented.**
- **3.5-L, 3.6, 3.7, 3.3-L and 3.4-L are NOT authorized.** No milestone after this one is started.
  **No `main` merge, no PR, no deployment.**

## 7. What the owner is being asked

To decide **only** whether **3.5-S is REACHED** as a bounded synthetic milestone exit, on this
evidence and subject to §6's non-claims. Nothing else. If granted, the grant should be recorded here
with its date and conditions, as `docs/PHASE3_33S_EXIT.md` and `docs/PHASE3_34S_EXIT.md` do.

---

## 8. The owner's grant (4 December 2026)

**The project owner granted the bounded Phase 3.5-S synthetic exit on 4 December 2026**, under
**D-26** (solo governance: no independent human review), on this record and **conditional on
confirming that the required CI checks passed at `ae8dd95`, including the successful rerun**. That
condition was **checked and holds** (§4): all four workflows green, 20 success and 1 skipped across
21 check runs, with `phase3-observations` green 12/12 on attempt 2.

**Milestone 3.5-S is REACHED.** What that means, and only that:

| Preserved by the grant | |
|---|---|
| **Every §6 non-claim** | All of them stand, unaltered, as part of the grant — including **official exit criterion 9 UNMET** (no load test exists, AD-8 §6.2's 20/s sustained and 100 burst envelope has never been driven, the observed rate was about 2 events/s, **AD-8 §6.2.1's escalation untouched, E-4 and E-9 open**), **no capacity evidence**, **no real network fault**, displayed context captured **only while a dashboard is open**, **N-4 only partly met**, first snapshot on **9 samples**, and **single host, single machine — not production numbers** |
| **The disclosed §5 amendment to §6 requirement 5** | 3.5-S2's one **additive** migration and the owner's `GRANT INSERT` on `ContextClaim` are **authorized and disclosed**; **no other privilege or schema change** is covered, and **the same privilege gap stays open for 3.4-S's P-2 and P-4 tables** |
| **Synthetic-only operation** | No provider, credential, transport, egress, DNS, TLS or internet route. Private development environment only (D-16). **No real observed data is admitted** |
| **D-24 defaults unchanged** | The generator and `GET /v1/latest` remain the service default; `CONTEXT_CLAIMS` and `OBSERVATIONS_ROUTE_STATUS` are **both off by default** and were set only in a disposable stack's env file; `VITE_T6_PROBE` is harness-only, so **no timing path exists in a default build**; `ppoProjected` **disabled**; the OpenAPI files **DRAFT** (`docs/PHASE2_API_CONTRACT.md` v0.4 normative) |
| **All four capability gates CLOSED** | D-18 unchanged. This exit **passes no gate and lowers no exit criterion** |
| **Still open and unchanged** | **E-1 to E-14**, **B-4**, **AD10-D8** (TLS), **AD-12 §3.3** load modes, **AD5-Q6**, the unresolved independent reviews of five approved documents, and **AD-9 §4.3's other reading of O-10**, which stays **PROPOSED** and is not adopted. **Manual observations remain DISABLED under D-26, a waiver is never independent confirmation, and `confirmed: false` is not implemented** |
| **No merge, no PR, no deployment** | The work stays on `feature/phase3-target-b`; **`main` is still at the Phase 2 state** |

## 9. Milestone 3.6 is NOT authorized

The grant covers **3.5-S and nothing after it**. **3.6, 3.7, 3.5-L, 3.3-L and 3.4-L remain not
started and not authorized.** The minimum prerequisites for a **3.6-S** start, from
`docs/PHASE3_SCOPE.md` §7.1's dependency column and the start rules in §2.3, §6 and §7, are:

| # | Prerequisite for 3.6-S |
|---|---|
| 1 | **3.4-S reached** — satisfied (`docs/PHASE3_34S_EXIT.md`). 3.6 depends on 3.4-S, **not** on 3.5-S |
| 2 | **AD-12 approved for 3.6's content.** AD-12 **v0.4 Part A** and **Part B** are approved documents, but **§3.3's load modes stay deferred**; any 3.6 work that depends on them needs that deferral closed first |
| 3 | **An approved AD-1 component view for 3.6's components** (D-22, F-1): the §4 placement is confirmed, but **the final AD-1 is a wave-4 deliverable and is not written** (AD-1 Part 2 §13) |
| 4 | **A bounded owner authorization of its own**, in the form every slice so far has needed (D-24, 3.3-A, 3.3-S, 3.2-S1, 3.4-S1 to 3.4-S4, 3.5-S, 3.5-S2), with scope, exclusions and acceptance criteria recorded **before any code** |
| 5 | **No automatic knowledge write**, by 3.6-S's own exit wording: the review flow must work end to end on **synthetic items only**. Knowledge-layer writes are **Gate 2**, each source's ingestion is **Gate 3**, and **both gates are CLOSED** |
| 6 | **ScrapeGraphAI stays unapproved** unless and until the owner approves it; it is evaluated in 3.6 *if approved*, and it is **not approved** |

**Not prerequisites for 3.6-S, and not closed by it:** criterion 9's load tests, Gate 1
(`ppo_projected`), Gate 2, Gate 3, Gate 4, **B-4**, **AD10-D8** TLS, and the **P-10** independent
reviews. **Phase 1 knowledge population is a Gate 2 requirement, not a 3.6-S one** — it remains
deferred (`docs/STAGE1E_MEMORY.md`).
