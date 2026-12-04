# Phase 3.5-S — PROPOSED synthetic exit record

**Status: PROPOSED, 4 December 2026. NOT APPROVED, NOT GRANTED.** Prepared on branch
`feature/phase3-target-b` for the project owner's decision. **3.5-S is NOT reached until the owner
grants it.** Nothing in this document approves anything, passes a gate, approves a provider, enables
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
| `p3_context_claim_role.py` | **8 passed, 0 failed** |
| `p3_t6_latency.py` | both phases passed, exit 0 |

**CI has not yet run on the commit this record describes.** The owner should not grant on this
record until it has.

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
