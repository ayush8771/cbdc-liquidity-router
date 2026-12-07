# Phase 3.5-S — PROPOSED implementation authorization (synthetic-only)

**Status: v1.0, 3 December 2026 — FINALIZED. The owner approved Q-1, Q-2 and Q-3 and the bounded
3.5-S direction. S-1 to S-5 are implemented with focused tests on `feature/phase3-target-b`; no PR,
merge or deployment.** **Q-4 is confirmed as a rule and NOT yet satisfied by evidence**: the T6
harness and its measurement script exist, the measurement has **not been run**, so **no latency
figure is claimed and exit criterion 9 stays UNMET** (§7.4). **Q-5 is answered by dependency, not by
preference: T-9 cannot be implemented without a migration and an AD-11 storage authorization**, the
exact decision §8 puts to the owner; **S-6 is therefore not implemented** and AD6-Q3's expiry stays
open. §7 records the verification of AD-7 §§5, 7, 8 and AD-9 §3 against this scope.
Prepared under **D-26** (solo governance, no independent human review) on branch
`feature/phase3-target-b`, for the owner's decision. **All four capability gates remain
CLOSED (D-18).** Nothing here passes a gate, approves a provider, enables egress or asserts
deployment readiness. Private development environment only (D-16).

---

## 1. AD-8's status, reconciled

`docs/PHASE3_34S_EXIT.md` §8 rows 2 and 3 were written before the consolidated 3.1 package was
granted and are **superseded**:

- **AD-8 is APPROVED AS A WHOLE DOCUMENT**, owner, 3 December 2026, recorded at commit `16df16f`
  through `docs/PHASE3_3_1_APPROVAL_PACKAGE.md` §11 (§3.7), with **AD8-Q1 to Q5 and Q7 to Q10**
  decided and **AD8-Q6** unchanged. It supersedes the 26 November partial approval.
  **F-5's targets are therefore no longer provisional as numbers**, and §3's segment budgets need
  **no re-measurement before 3.5** (AD2-D3 took the lower §6.2 envelope, so §6.2.1's escalation
  never triggers).
- What **remains** pending is **measurement, not approval**: **Gap 1a / E-3** — T6 is not
  instrumented, so §3.1's end-to-end p95, §3.2's T5→T6 segment and §3.4's reconnect-to-render and
  first-snapshot figures are unmeasured — and **E-4/E-9**, no load test exists, so **official exit
  criterion 9 stays UNMET**. Approving AD-8 recorded the budget; it did not meet the criterion.

So the 3.5-S prerequisite set reduces to: **3.4-S reached** (granted), **AD-6 Part 2, AD-7, AD-8,
AD-9 approved** (all granted on 3 December 2026), plus the two items §3 below keeps as start
prerequisites: **this authorization** and the **AD6-Q3 question**, which §5 Q-5 resolves only if
needed.

## 2. Approved inputs this slice builds on

| Input | What it fixes for 3.5-S |
|---|---|
| **AD-7** (AD7-D1 to D8) | **SSE** transport; session-cookie auth; the **minor `1.1`** message set with `route_status` (D-3); **D-7 (a) explicit version negotiation** — the client states accepted versions, the server sends `1.1` types only to a client that accepts them; **D-8 (a)** terminal `route_status` keyed on record `id`, produced by response-observing middleware composed in `app.ts` into `src/observations/`; **D-5** backpressure bounds; **D-6** limits 3 streams per user, 20 total |
| **AD-8** | §3.1 end-to-end p95 ≤ 1000 ms (p50 250, p99 2000, hard ceiling 5000, late-not-dropped); §3.2 segments incl. **T5→T6 ≤ 250 ms**; §3.4 reconnect p95 ≤ 5000 ms, first snapshot p95 ≤ 500 ms; **AD8-Q9 — a harness-only hook**, so **no timing path in the production bundle**; §6.2 envelope 20 events/s sustained, 100 burst; synthetic freshness: `live_max_age_ms` null (**never Live**), stale 6,000 ms, unavailable 30,000 ms |
| **AD-9** | The fallback order as corrected by **AD9-C1**: last known good value labelled **stale** only while its age is under 30 s; **no synthetic snapshot and no carried-forward substitute** for an unavailable observation; **refusal never comes from an observation**; fresh/stale/withdrawn changes announced to assistive technology (O-4 to O-8, O-10 — O-10's label clause unverified until a test exists) |
| **AD-6 / AD-6 Part 2** | **D-9, D-15**: every observed field is display or context only; **AD6-Q2 failure independence** — an observation outage never blocks or alters simulation-based routing, and an inference failure never hides observations; forbidden wording ("live routing", "real-time optimal route"); **AD-6 is APPROVED AS A DESIGN DECISION AND IS NOT ENFORCED on either half** — no role, schema or network enforcement is created by this slice, and **AD-11 Part A's role subset stays the only database enforcement** |
| **3.4-S** | The spool and `/v2/events` handoff, gated on `CBDC_INGESTION_SPOOL_DIR` and `OBSERVATIONS_HANDOFF=on`, both empty by default, with limitations **L-1 to L-7** carried forward unchanged |

## 3. Start prerequisites (all must hold before the first line of code)

| # | Prerequisite | State |
|---|---|---|
| 1 | 3.4-S REACHED | **Met** (`PHASE3_34S_EXIT.md` §7) |
| 2 | AD-6 Part 2, AD-7, AD-8 (whole), AD-9 approved documents | **Met**, 3 December 2026, `16df16f` |
| 3 | This bounded authorization, approved with §4's scope, exclusions and acceptance criteria | **Open — the decision asked for** |
| 4 | §5's owner decisions Q-1 to Q-4, and Q-5 only if §4 S-6 is included | **Open** |

**Not prerequisites, and not closed by 3.5-S:** Gate 1 (`ppo_projected`), Gate 3 (a provider),
Gate 4 (exposure), **B-4** / AD10-D8 TLS, AD-12 §3.3 load modes, **E-1** the unresolved independent
reviews, **E-4** criterion 9's load tests, AD-11's context storage unless Q-5 selects it.

## 4. Scope — six slices, synthetic-only

Each slice is implemented, tested and reviewed in order; each keeps the D-24 defaults intact and is
off by default behind the existing flags.

| Slice | In scope |
|---|---|
| **S-1 Real-time inference path** | The dashboard's routing results served from the **Phase 2 engine pool** on **baselines only**, driven by the 3.4-S event path rather than a poll. Routing stays **simulation-based (D-15)**; no observed value reaches an engine request, cache key or input log |
| **S-2 Push dashboard updates** | SSE `1.1` with **AD7-D7(a)** negotiation and terminal **`route_status`** (AD7-D8(a) middleware); reconnect and resync per AD-7; backpressure per AD-7 §7; limits 3/20 |
| **S-3 Fallback and degradation** | AD-9's corrected order: stale labelling under 30 s, then **Unavailable** — no substitute value; **AD6-Q2 independence** demonstrated in both directions; the assistive-technology announcements of O-4 to O-8 |
| **S-4 Provenance labels** | Every displayed value carries its label and freshness state (AD-4 §8); the observation panel's context sentence; the forbidden wording absent, checked by a test |
| **S-5 T6 measurement (E-3)** | The **AD8-Q9 harness-only** render hook — a test build or test-only flag, **absent from the production bundle** — and a measured report of §3.1's end-to-end p95, §3.2's **T5→T6**, and §3.4's reconnect-to-render and first-snapshot figures, under the §6.2 envelope on one host |
| **S-6 Displayed context (T-9)** | **Included only if Q-5 selects it.** A separate context record per AD-6 §6.1, captured by **AD7-D4**'s separate endpoint, stored under AD-11 — which needs a migration and an authorization AD-11 does not yet carry |

### Exclusions (explicit)

No provider, credential, transport, egress, DNS, TLS or internet route. `usage: display_only` on
every envelope; **no real observed data** admitted on the 3.4-S path (S-5 of the 3.4-S exit).
`ppoProjected` stays **disabled**; the OpenAPI files stay **DRAFT** and **contract v0.4 is not
edited in place**. No fifth FX pair (**AD4P2-Q7**). No database role, privilege, trigger or schema
change, and **no migration Part C**. No load test, no soak beyond §3.1's 300 s / 500-event window,
no capacity claim. No deployment, no `main` merge, no gate movement. No dev-auth deletion (**P-3**).
No history view (**AD9-C2**). **O-11** stays undecided.

## 5. Owner decisions needed to begin coding

| # | Decision | Recommendation |
|---|---|---|
| **Q-1** | Approve §4's scope, exclusions and acceptance criteria as the bounded 3.5-S authorization | **APPROVED** |
| **Q-2** | Confirm §1's reconciliation: **AD-8 is approved as a whole at `16df16f`**, and `PHASE3_34S_EXIT.md` §8 rows 2 and 3 are superseded, with **E-3, E-4, E-9 and criterion 9 still open as measurement** | **CONFIRMED** |
| **Q-3** | Authorize the **AD8-Q9 harness-only T6 hook** (S-5) as code, in a test build or behind a test-only flag, with **no timing path in the production bundle** | **AUTHORIZED** |
| **Q-4** | Confirm that a **measured latency report under the §6.2 envelope on one host** satisfies 3.5-S's "latency budget met", and that **exit criterion 9 remains UNMET** (no load test) — i.e. 3.5-S is again a milestone exit, not a gate | **Confirmed as the rule; the measurement has not been run** (§7.4). No figure is claimed |
| **Q-5** | **AD6-Q3 / T-9** — superseded by §8, which states the blocking dependency rather than a preference | **See §8: a new owner decision is required** |

## 6. Exit requirements (checked at the exit record, not at the start)

1. Scope §7.1's 3.5 **S** criterion: *latency budget met and fallback exercised on synthetic
   events, with every displayed value labelled* — evidenced per slice.
2. S-5's measured figures against AD-8 §3.1, §3.2 (T5→T6) and §3.4, with the sample stated.
3. AD6-Q2 independence shown in both directions; no refusal traceable to an observation.
4. The forbidden-wording and label checks pass as tests, with **O-10's label clause** then verified.
5. D-24 defaults unchanged; `ppoProjected` disabled; OpenAPI DRAFT; no privilege or schema change.
6. Stated non-claims: **criterion 9 unmet**, no load or capacity evidence, no real network fault,
   no provider, **all four gates CLOSED**, and 3.6, 3.7, 3.3-L, 3.4-L, 3.5-L not authorized.

---

## 7. Verification against the approved documents (3 December 2026)

Read in full for this section: AD-7 §5 (with §5.1, §5.2, §5.3), §7 and §8; AD-9 §3 (with §3.1 to
§3.6); AD-6 §6.1. Three corrections to §2 and §4 follow, and they are the reason S-3 and S-4 needed
no new display code.

### 7.1 AD-7 §5 and §7 — as implemented

| Requirement | Where it holds |
|---|---|
| Terminal statuses only, from a request the **same user** submitted; **never created by an observation** | The producer is mounted only on the two v0.4 `POST`s; the hub addresses a status by the submitting user id |
| `completed` on a `201`; `failed` only for a **persisted** failure carrying `error.details.transactionId`; a `422`, `409`, `401` or `403` produces **nothing**; a failed comparison produces nothing | `producer.ts`, and the §5.3 field table, tested case by case |
| Content limited to `request_kind`, the correlation key, `status`, `at` and the error `code` — no amount, corridor, allocation, policy, engine field or `requestId` | `streamHub.ts` `buildMessage`; a test asserts the absent keys. Under §5.1(a) the record id **is** the correlation key, so it appears once, as `record_id` |
| Recipients: the submitting user's streams only | `publishRouteStatus`, tested with a second user |
| Coalescing newest per key; a terminal status never replaced by a non-terminal one | All statuses are terminal under (a); the pending map keeps the newest per key |
| `stream_seq` assigned **at write**, so a coalesced-away status consumes no number | Unchanged `writeNow` path; a test checks consecutiveness |
| §7 bound: ≤ 20 pending statuses, dropping the **oldest terminal** when every entry is terminal, counted, never blocking | `queueStatus` with `routeStatusDrops()`; tested at 25 published |
| Authorization checked **at every send against in-memory state, with no database read** | The send path reads only the connection's user and its 1.1 flag; session revocation keeps its existing `closeSession` and heartbeat backstop |
| AD7-D7(a) negotiation | `X-Observations-Protocol-Accept: 1.0, 1.1` from the client, `acceptsMinorProtocol` on the server. **The header name was provisional in AD-7 and is fixed here.** A D-24 client that does not send it receives **1.0 only** |
| §5.2 module boundary and flags | The port imports nothing; `app.ts` and `server.ts` compose both halves; the existing AD-6 B-3 import test passes unchanged. **Off unless `OBSERVATIONS_ROUTE_STATUS=on`**, which also requires `OBSERVATIONS_URL` |
| §5.3 isolation | A throwing port, a full port and no port at all give byte-identical v0.4 responses and identical persisted records (AD-6 T-1 shape), tested |

**Not implemented, and excluded:** `session_ended` (AD-7 §5.3's advisory message), option (b)
pre-response progress, and any `X-Request-Id` correlation — §8.1's identifier rule forbids the last.

### 7.2 AD-9 §3 — no new display code was needed, and none was written

AD-9 §3 states plainly that the fresh / stale / unavailable behaviour **is what the merged D-24
frontend already implements** and that **AD-9 does not change it**: fresh ≤ 6 s shown
**SIMULATED**; stale > 6 s and ≤ 30 s shown **SIMULATED · stale** with its age; **> 30 s withdrawn,
no number**; ages from `source_timestamp`, evaluated by Express and advanced in the browser on the
monotonic clock only; a resumption drops displayed values; **no fabricated or carried-forward
substitute** (AD9-C1); and refusal never comes from an observation. **S-3 and S-4 are therefore
satisfied by existing, tested behaviour**, and the correct scope-respecting action was to add no
display code. §6's exit evidence for them is the existing panel and fault suites, not new work.

### 7.3 AD-6 §6.1 and AD6-Q2 — routing independence preserved

Nothing in this slice reaches an engine request, a `decision_id`, a `clientReference`, a cache key
or an engine input log. The status path is **downstream of a finalized response**, it cannot alter,
delay or fail one, and the client's status store is separate from the observation store and is read
by one indicator only (AD-6 B-8). The independence test in §7.1's last row is the evidence.

### 7.4 AD-8 §3.2 — what the T6 work measures, and what it does not

The hook is behind `VITE_T6_PROBE`, read through `import.meta.env`, so a default build contains no
timing path (AD8-Q9); a test asserts it is inert when the flag is unset, and the web image's new
build argument defaults to `off`. `e2e/p3_t6_latency.py` builds one disposable stack with the flag
on and measures **T5 → T6 only** — message decoded to the commit that showed it, on one monotonic
clock — against §3.2's **p95 ≤ 250 ms**. It deliberately does **not** compute §3.1's T1-to-T6
figure: `emitted_at`-to-arrival is measured separately by `e2e/p3_stream_probe.py`, and the two are
reported side by side rather than added into a single claim. **The script has not been run**, so
**no latency number is claimed**, §3.1, §3.4 and the first-snapshot figure stay unmeasured, and
**E-3 is not yet met**. A known limit is recorded in the code: the render stamp is a passive effect,
so it is a lower bound on T6 by about one frame.

## 8. The one owner decision still required: T-9 / AD6-Q3

**AD6-Q3 is already decided** (AD-6 §6.1: displayed context is recorded separately from engine
inputs and decision ids), and its slice exemption expires at 3.5. It is **not deferred here by
preference**. It is blocked, and the block is in the approved documents themselves:

| What T-9 needs | Status |
|---|---|
| AD-7 §8's capture endpoint `POST /api/rt/v1/context-claims` | Not implemented, and AD-7 calls its name provisional |
| **Storage under AD-11 P-6, with a database uniqueness constraint on (`request_kind`, `record_id`)** | **Needs a migration.** AD-11's observation-side storage is unimplemented, migration Part C is deliberately unapplied, and the 3.4-S grant's **S-5** keeps privilege isolation incomplete |
| AD-10 v0.2 §5.1 Origin + CSRF protection on `/api/rt` state-changing requests, plus a 30/min per-user limit | AD-7 §8.1 states the endpoint is **"not enabled before its protection set is complete"** |
| AD-6 §6.1's detail (what a context record holds) | Marked **Proposed**, not approved |
| The T-9 test itself — identical engine requests, responses and `decision_id` with the claim present, absent or failing | Its "absent" half holds today; the other halves need the capture to exist |

**DECIDED, 4 December 2026 — the owner authorized the bounded 3.5-S2 slice**, including the AD-11
P-6 storage migration and the AD-7 §8 context endpoint, on the two standing conditions that the
**AD-10 security controls and the existing database privileges are preserved**. The scope,
authority, closed schema, check order and exit requirements are recorded in
**`docs/PHASE3_35S2_AUTHORIZATION.md`**, and the implementation is on this branch. The second
option below — carrying T-9 past 3.5-S as a disclosed departure — was **not** taken, so AD6-Q3's
expiry is no longer open as a *capability*; what remains open is that **no browser sender is
wired**, so displayed context is capturable but not yet captured (see that record's §8 and the
3.5-S exit assessment). The original request is kept below for the record.

**Decision requested, exactly:** authorize a **3.5-S-2 slice** for displayed context — AD-7 §8's
endpoint, the AD-11 P-6 table **with its migration**, and AD-6 §6.1's proposed detail confirmed —
**or** record an explicit amendment that T-9 and AD6-Q3's recording requirement are **carried past
3.5-S**, with the exemption's expiry noted as unmet. Without one of those two, 3.5-S exits with
**displayed context unrecorded**, which is a departure from AD-6 Part 2 §4.2 item 2 and must be
disclosed in the exit record.

## 9. What is implemented on this branch

| Slice | Files |
|---|---|
| S-1, S-2 | `services/backend/src/routeStatus/{port,producer}.ts`; `observations/{constants,route,streamHub}.ts`; `app.ts`, `server.ts`, `config/config.ts` (`OBSERVATIONS_ROUTE_STATUS`, off by default); `services/web/src/features/routeStatus/{store.ts,RouteStatusIndicator.tsx}`, `features/observations/{validate,observationController,useObservationStream,ObservationPanel}`, `auth/AuthProvider.tsx` (negotiation header) |
| S-3, S-4 | No new code — §7.2 |
| S-5 | `services/web/src/features/observations/t6Probe.ts`, `services/web/Dockerfile` (`ARG VITE_T6_PROBE=off`), `e2e/p3/t6Latency.spec.ts`, `e2e/p3_t6_latency.py` |
| Tests | `services/backend/test/unit/routeStatus.test.ts` (7), `services/web/test/observations/routeStatus.test.ts` (10); two existing expectations extended for the new config field and the new header |

---

## 9. Progress and remaining blockers as at 4 December 2026 — **NO exit is proposed**

Work on branch `feature/phase3-target-b`. **3.5-S is NOT reached and no exit record is prepared**:
§6's requirements are not all met, and the gaps below are the reason. Recorded here so they are not
re-derived. **All four capability gates remain CLOSED**; D-24 defaults are unchanged;
`ppoProjected` stays disabled; the OpenAPI files stay **DRAFT**.

### 9.1 Closed since v1.0

| § 6 req | State | Evidence |
|---|---|---|
| 2, partly — S-5's **§3.2** T5→T6 figure | **MET** | p95 **1.3 ms** against ≤ 250 ms, 626/626 rendered over 300 s. `docs/phase3-evidence/t6_latency_20261204_141500/` |
| 2, partly — S-5's **§3.1** T1→T6 | **Measured as a LOWER BOUND only** | p95 **517.9 ms** against ≤ 1000 ms, 605 samples. Composed as *age at receipt + (render − arrival)*, so it omits server-to-browser transit. Roughly 2× headroom on a lower bound is **not** enough to call §3.1 met |
| 2, partly — S-5's **§3.4** first snapshot | **Inside budget, n = 1** | **64.8 ms** against ≤ 500 ms. A soak opens one connection, so this is not a p95 |
| 4 — forbidden-wording and label checks as tests, **O-10's label clause** | **MET for displayed observation values** | `services/web/test/observations/wording.test.ts` and the new `o10Labels.test.tsx`: all three `Freshness` states on screen at once, every Label cell non-empty, and a compile-time exhaustiveness check so a new `Freshness` member cannot ship unlabelled |
| 5 — D-24 defaults, `ppoProjected`, DRAFT OpenAPI | **MET**; **§5's "no privilege change" is now FALSE by grant** | `PHASE3_35S2_AUTHORIZATION.md` §9.2 grants one `GRANT INSERT`. Disclosed, not silent |

Also closed: the **AD-6 T-7/T-8 CI failure**. Two distinct causes, both genuine, neither a guard
defect, and **T-7 was not weakened or bypassed**:

1. **T-7** — commit `cd0c080` wrote Phase 3 T6 evidence into **`outputs/`**, a protected Phase 1
   artefact tree. Fixed by moving it to `docs/phase3-evidence/`, which restores `outputs/` to the
   Phase 2 baseline, so **no T-7 exception was added**.
2. **T-8** — `RouteStatusIndicator.tsx` carried the phrase "live routing" inside a *disclaimer*.
   The guard already supports a disclaimer form; the comment did not use it. Fixed by rewording to
   `must never be described as "live data" or "live routing"`. **No phrase, rule or scope changed.**

### 9.2 Remaining blockers — each needs work or a decision

1. **Reconnect-to-render (AD-8 §3.4) is UNMEASURED.** The probe now records it, but the t6 stack
   cannot force a recoverable backend-side disconnect: `p3_stack.py` offers `up`, `smoke`, `down`,
   `run` and `fault`, and `fault` steers the fake *ingestion*, which yields an `outage` status
   without dropping the browser's stream. **Needs a scoped backend-restart command in the harness.**
   **N-4**'s other obligation — the real client's reconnect from *each* recoverable cause — is also
   open.
2. **First snapshot needs more than one connection** before "p95" means anything.
3. **Exit criterion 9 stays UNMET.** T6 is now instrumented, which was the stated blocker (**E-3**),
   but **no load test exists** and AD-8 §6.2's envelope (20 events/s sustained, 100 burst) has never
   been driven; the measured rate was about 2 events/s. **AD-8 §6.2.1's escalation is untouched.**
4. **The browser capture path is not exercised end to end.** `PHASE3_35S2_AUTHORIZATION.md` §9.3
   requirements **6, 7 and 8** are all unmet: no run against a real stack with `CONTEXT_CLAIMS=on`,
   the `cbdc_app` INSERT path **not verified as that role** against real Postgres, and **AD-6 T-9
   not shown in the browser**. Unit coverage exists; that is not the same evidence.
5. **O-10's other reading is still not enforced.** AD-9 §4.3's clause that a *routing* value without
   a provenance label must be refused is recorded there as **PROPOSED, needs review**, and adopting
   it "would be a new requirement and may need an approved change". **Nothing here adopts it.**
6. **3.4-S's P-2 and P-4 tables have the same ungranted-privilege gap** found for `ContextClaim`.
   §9.2's grant deliberately does **not** touch them. Open.
7. Unchanged standing items: **E-1 to E-14**, **B-4**, **AD10-D8** (TLS), **AD-12 §3.3** load modes,
   **AD5-Q6**, the unresolved independent reviews, and **no real network fault** exercised.
