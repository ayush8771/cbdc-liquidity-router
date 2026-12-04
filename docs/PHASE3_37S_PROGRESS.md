# Phase 3.7-S — implementation progress and evidence so far

**Status: v1.0, 4 December 2026. 3.7-S is NOT reached, and no exit is claimed.** This is the
working record of what the granted 3.7-S scope has produced so far, on branch
`feature/phase3-target-b`. The authorization is `docs/PHASE3_37S_AUTHORIZATION.md` **v1.1
(GRANTED)**, whose §7.1 records the owner's decisions **Q-1 to Q-9** of 4 December 2026. Nothing
here replaces that document's §3 acceptance criteria, §4 exclusions, §8 non-claims or §9
limitations; all of them stand.

**All four capability gates remain CLOSED.** Operation is **synthetic-only** in the private
development environment (D-16). The **D-24 defaults are unchanged**: the generator and
`GET /v1/latest` are still the service default, and every flag this milestone adds is **off in a
default build** — `OBSERVABILITY` off, `CBDC_INGESTION_LOAD_MODE` at the approved 2 events/s,
`OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`, `OBSERVATIONS_ROUTE_STATUS` and `REVIEW_QUEUE` off,
`VITE_T6_PROBE` harness-only, `ppoProjected` disabled and the OpenAPI files **DRAFT**. **No PR,
no `main` merge, no deployment.** **No privilege, role, trigger or schema change was made**, and
**S6 (TLS and HSTS) was not implemented**: Q-3 deferred it to 3.7-L behind Gate 4.

---

## 1. What is implemented, slice by slice

| Slice | State | Where |
|---|---|---|
| **S1 — observability (C-16)** | **Implemented.** AD-8 §7.1's catalogue as real instruments; §7.2 enforced at the declaration and by a surface scan; §7.3's thirteen alerts as rule definitions with their windows and responder actions; a loopback-only metrics surface with `/metrics` and an observation-path `/ready` | `services/backend/src/metrics/`, `src/metrics/port.ts`, `test/unit/metricsSurface.test.ts`, `test/unit/metricsAlerts.test.ts` |
| **S3 — resilience and degradation (AD-9)** | **Implemented as tests.** AD-9 §3.1–§3.3 at their exact boundaries on the frames the real hub writes, with fake clocks; backpressure, coalescing and no-drain destruction; graceful shutdown with all 20 streams blocked | `services/backend/test/unit/degradation.test.ts` |
| **S2 — load and soak (criterion 9)** | **Implemented; one real run recorded below.** The authorized load modes, the driver, and a manually triggered workflow | `services/ingestion/cbdc_ingestion/settings.py`, `generator.py`, `service.py`, `tests/test_load_mode.py`, `e2e/p3_load.py`, `.github/workflows/phase3-load.yml` |
| **S4 — backup, restore and drills (C-17)** | **Implemented and RUN — see §2.5.** A PostgreSQL-consistent dump and restore needing no new role, and drills R-1 to R-6 with R-7 asserted after each | `infra/scripts/db_backup.py`, `e2e/p3_drills.py`, `infra/scripts/tests/test_db_backup.py`, `tests/test_p3_drills.py` |
| **S5 — OIDC security verification** | **Implemented and VERIFIED IN CI: 33 of 33 checks passed** (§2.6). The three review routes on the session-cookie path, closing 3.6-S **L-4** | `infra/testing/oidc_smoke/run_review_checks.py`, `.github/workflows/phase3-oidc-smoke.yml` |
| **S6 — TLS and HSTS** | **NOT implemented.** Q-3 deferred it; **E-7** and limitation **M-7** stay open | — |

### 1.1 How the instruments reach the observation module

The instrument interface lives at `services/backend/src/metrics/port.ts`, deliberately **outside**
`src/observations/`. The observation module reports through that type and imports no registry,
exposition format or surface; nothing on the metrics side imports an observation module back. So
the **AD-6 B-3** graph gains no edge in either direction, the "nothing but `app.ts` and
`server.ts` imports `observations/`" rule is untouched, and with `NO_INSTRUMENTS` — the default —
the D-24 behaviour is byte-for-byte what it was. `test/unit/observationIsolation.test.ts` passes
unchanged.

### 1.2 Which §7.1 metrics are wired, and which are declared only

**A-1 asks that the metrics exist.** They all do, with their HELP and TYPE lines. Which of them
can actually move in 3.7-S is a different question, and it is answered here so that no reader
mistakes an absent series for a measured zero:

| Wired and moving | Declared only, and why |
|---|---|
| `observation_events_total`, `observation_quarantine_total`, `observation_segment_latency_ms` (T1-T2, T3-T4), `observation_source_delay_ms`, `observation_delivery_latency_ms`, `observation_source_status`, `observation_value_age_ms`, `observation_freshness_state`, `stream_connections`, `stream_reconnects_total`, `stream_rejections_total`, `stream_backpressure_events_total`, `stream_coalesced_updates_total`, `stream_destroyed_no_drain_total` | `observation_breaker_state` — the AD-5 §7.4 breaker is in the **ingestion adapter path**, which is off by default and publishes no status field (AD-8 §5.1). `observation_buffer_*`, `observation_restart_gap_marker` — **AD-2's producer buffer is not implemented** (X-4, X-11). `observation_adapter_faults_total` — the adapter path again. `stream_connect_duration_ms` — the connect interval is measured by the T6 probe, not in the server. `stream_newest_dropped_total` and `observation_unaccounted_total` are **defect counters that must stay zero**, and did |

`observation_delivery_latency_ms` is **T1 to the wire (T5)**, stated in its own help text.
**T5 to T6 is the browser's** and is measured only by `e2e/p3_t6_latency.py`. The two are never
added together, and no figure here is presented as an end-to-end T1-to-T6 number.

---

## 2. Measured so far

### 2.1 Test counts, on this machine

Commit **`597eed9`**, branch `feature/phase3-target-b`. CI on that commit: **17 success, 3
skipped, 0 failures** across `tests`, `phase2-docker`, `phase3-oidc-smoke` and
`phase3-observations` — A-11's CI condition, on this commit, for the workflows that run on a
push. The manual `phase3-load` workflow is **not** among them and **has never been dispatched**.

| Suite | Command | Result |
|---|---|---|
| Backend unit | `node --import tsx --test test/unit/*.test.ts` | **2321 passed**, 0 failed, 0 skipped (2300 before this milestone) |
| Ingestion | `cd services/ingestion ; python -m pytest -q` | **1560 passed** |
| Harness and compose | `cd infra/scripts ; python -m pytest tests -q` | **627 passed** before S4; `test_db_backup.py` (11) and `test_p3_drills.py` (17) pass |
| AD-6 B-3 boundaries | `python infra/scripts/check_import_boundaries.py --require-observation-module` | **rules hold** |
| T-7 / T-8 guards | `python e2e/p3_safeguards.py protected` / `text` | **PASS**: 475 changes since `28da68f`, none in a protected path beyond the authorized ones; 149 UI and status files, no forbidden phrase |

### 2.2 The sustained soak — a 300-second window, AD-8 N-1's shape

Run on the author's Windows machine, Docker Engine as installed there, seed `20261125` (the
`CBDC_INGESTION_SEED` default), one disposable stack, three SSE consumers:

```
python e2e/p3_load.py --mode sustained --seconds 300 --sample-seconds 30
```

| Figure | Value | AD-8 budget |
|---|---|---|
| Window and sample size | **300 s**, **7260** update frames, **5998** events produced | ≥ 300 s, ≥ 500 events (**N-1**) |
| Producer rate reached | **19.97 events/s** | 20 events/s (§6.2) |
| Arrival latency (T1 → an SSE client) | p50 **143.2 ms**, p95 **238.4 ms**, p99 **263.5 ms**, max **454.7 ms** | 250 / 1000 / 2000 / 5000 ms (§3.1) |
| §3.2 segments | T1-T2 p95 **4.7 ms**, T3-T4 p95 **243.7 ms** | 50 ms, 300 ms |
| G-1 and G-2 defect counters | `observation_unaccounted_total` **0**, `stream_newest_dropped_total` **0** | zero (**N-13**, **N-14**) |
| G-1 identity on the handoff path | received **6729** = accepted + late + duplicates + conflicts + refused **6729**; **0** position gaps | balances exactly (§6.1a) |
| Assertions | **13 of 13 held** | — |

**This is the right shape for N-1 and it is still not criterion 9's evidence.** It is a **single
host with no competing load — not a production number**; the latency figure is **arrival**
latency, AD-8 §2.3.1's narrower interval, **not T1 to T6**; and the recorded evidence has to come
from the manual workflow with its own commit and host, which has not been dispatched. Everything
is synthetic: *streaming pipeline exercised with synthetic events only; no live source
integrated* (scope §6).

### 2.2a The burst — and a capacity finding that does not pass

```
python e2e/p3_load.py --mode peak_a --seconds 10 --sample-seconds 5
```

| Figure | Value |
|---|---|
| Producer rate reached | **77.18 events/s** over 10 s (795 events) — against the mode's **100 events/s** |
| Arrival latency during the burst | p50 **65.5 ms**, p95 **122.5 ms**, p99 **355.6 ms**, max **365.6 ms**, over 312 frames |
| §3.2 segments | T1-T2 p95 **4.8 ms**, T3-T4 p95 **220.6 ms** |
| Defect counters | both **0**; the handoff identity balances at **2995 = 2995**, 0 position gaps |
| Assertions | **11 of 13**, and the two failures are the point |

**The generator does not reach AD-8 §6.2's 100 events/s on this host: it reached 77.** The
latency budgets held comfortably *at the rate it did reach*, and nothing was lost or unaccounted,
so this is a **producer capacity finding, not a pipeline failure**. It is reported as a failing
assertion deliberately: the envelope is what AD-8 commits to testing against, and a run that
missed it by 23% must not be recorded as having met it. **Criterion 9's burst half is therefore
UNMET**, and what to do about it — a faster producer, several producers, or an owner decision to
record 77/s as the measured ceiling of this generator on one host — is the owner's call.

The second failure was an assertion of mine, not a finding: N-1's "≥ 500 frames" is a
**sustained** criterion and a 10-second burst cannot deliver 500 frames through a path that polls
every 500 ms. The driver now applies it to the sustained mode only and, for a burst, asserts
§3.1's budgets over whatever sample the window gives. **N-3's other half — recovery within 10 s
of the burst's end — is NOT MEASURED**, and the driver now says so in its own output: a load mode
is fixed for the life of a stack, so this driver never observes the transition out of the burst.

### 2.4 The first load run — a 40-second sustained window, kept as the earlier record

Run on the author's Windows machine, Docker Engine as installed there, commit at the time of the
run, seed `20261125` (the `CBDC_INGESTION_SEED` default), one disposable stack:

```
python e2e/p3_load.py --mode sustained --seconds 40 --sample-seconds 10
```

| Figure | Value |
|---|---|
| Producer rate reached | **19.88 events/s** over 40 s (801 events), against the mode's 20/s |
| Arrival latency (T1 → an SSE client) | p50 **132.3 ms**, p95 **230.4 ms**, p99 **238.1 ms**, max **278.8 ms**, over **1032** update frames |
| AD-8 §3.2 segments | T1-T2 p95 **4.8 ms** (budget 50), T3-T4 p95 **240.2 ms** (budget 300) |
| G-1 defect counter | `observation_unaccounted_total` **0** |
| G-2 defect counter | `stream_newest_dropped_total` **0** |
| G-1 identity on the handoff path | received **1616** = accepted + late + duplicates + conflicts + refused **1616**; **0** position gaps |
| Assertions | **13 of 13 held** |

**What this is not.** It is **40 seconds, not AD-8 N-1's ≥ 300 s window**, so **official exit
criterion 9 is not met by it**. It is a **single host with no competing load — not a production
number**. The latency figure is **arrival** latency, AD-8 §2.3.1's narrower interval, **not T1 to
T6**. And it is **synthetic throughout**: *streaming pipeline exercised with synthetic events
only; no live source integrated* (scope §6).

### 2.5 The drills — R-1 to R-7, run for the first time in this project

Two runs on the author's machine, each on its own disposable fault stack, every figure from the
loopback-only metrics surface or the database itself. **R-7 (AD-6 T-1 routing non-interference)
was asserted after every drill and held every time**: the same `decision_id`
(`sha256:28e418083db07a51c…`) and a field-for-field identical API decision, stored `/v1/route`
response and stored `/v1/compare` response.

| Drill | Result |
|---|---|
| **R-1** ingestion restarted under load | **PASS.** `ok` again within 30 s; all four subjects fresh again, so no subject stalled; **0 conflicts** — the C-1 failure mode checked by name; G-1 nothing unaccounted. One assertion of mine was wrong and is corrected (below) |
| **R-2** backend restarted with open streams | **PASS.** Listening again in **1.4 s** (objective 15 s); a reopened stream got **exactly one** snapshot, first; the new stream was counted, so no slot leaked from the dead process |
| **R-3** provider outage and recovery | **PASS.** Fresh → `outage` → every value **stale past 6 s with its age still advancing** → **withdrawn past 30 s, no number and no age** → recovery on **one successful item per subject**. And the one that matters: **opening a new stream during the outage refreshed nothing** |
| **R-4** clock moved backwards | **PASS, with its limitation in its own output.** The container clock is **not** moved; late events are injected instead. 48 events counted **late**, **no negative age ever served**, G-1 holds |
| **R-5** database loss, then restore | **PASS after a correction this drill found** (below). A consistent 44,788-byte dump as the container's superuser with **no new role**; the public schema dropped, every table gone; then **every Phase 2 record back row for row** (`User` 5, `TransactionRequest` 2, `RoutingDecision` 2, `Comparison` 2, `AuditLog` 4), the pre-backup routing decision readable again, and the observation loss **reported, not implied** |
| **R-6** graceful shutdown under full load | **PASS.** With three streams open, `compose stop -t 10` left the backend **exit code 0** in **0.7 s** of the 10 s grace period whose margin is zero, and it started again afterwards |
| **R-7** routing non-interference throughout | **PASS after every drill above**, as the table's preamble records |

Totals: **34 passed, 1 failed** on the R-1…R-4 run, **21 passed, 0 failed** on the R-5…R-6 run,
with the single failure and one earlier error both corrected as follows.

#### 2.5.1 Two things the drills found, which is why they are run rather than described

**A restore is not finished when `pg_restore` exits.** On R-5's first run the next request
answered **500**: the application's pooled connections still referenced the relations that had
been dropped. The drill now **restarts the backend** after the restore and asserts that it
answers and reports ready — the operational step that completes the recovery. A second
consequence is recorded rather than worked around: the dump is taken `--no-privileges`, so a
restore does **not** bring back the AD-11 Part A grants. On this stack the backend connects as the
owner and recovers with a restart alone; **on the pilot stack, where it connects as `cbdc_app`,
the recovery procedure must also re-run `apply-db-roles.mjs`** before the application works
again. That is a procedure note, not a privilege change, and none was made here.

**My duplicate-storm criterion was wrong, and the system was right.** R-1 measured **15
duplicates** against an absolute bound of 8 that I had guessed. A restart re-serves the newest
event per pair and Express counts every re-delivery of an unchanged event as a duplicate, so
duplicates are **expected** here and an absolute count says nothing. The criterion is now a
**rate**: Express polls every 500 ms and `/v1/latest` carries at most one event per pair, so the
schedule's own ceiling is **8 duplicates a second**, and the measured 15 over about 30 s is a
sixth of it. The threshold was not loosened to make a test pass; the wrong quantity was replaced
with the right one.

### 2.6 S5 on the OIDC session-cookie path — 33 of 33, and 3.6-S L-4 closed

Commit **`597eed9`** of `feature/phase3-target-b`, CI run **47398928513**
(`phase3-oidc-smoke`), against a disposable `AUTH_MODE=oidc` stack with the backend connected as
**`cbdc_app`** and `REVIEW_QUEUE=on`:

| What it shows | Result |
|---|---|
| **Q-6 / R8** — the role comes from the **seeded `User` row**, never from an IdP claim | `GET /auth/me` returned `reviewer` for `u-reviewer-1`; the realm user carries no role, group or claim of authority |
| Contract v0.5 §4, live on a cookie path for the first time | an intake with **no `X-Requested-With` is 403**; a **cross-origin** intake is 403 |
| **D-2** — a reviewer may never be the submitter | the reviewer's own intake is **403**, structurally, with no waiver path |
| The flow | submitter intake **201**, redelivery **409**, submitter refused the queue **403**, reviewer queue **200** with the generated item, decision by a non-reviewer **403**, decision with no cited reason **422**, approval **201**, second decision **409**, item gone from the queue |
| **P-10** | the reviewer reference is an **opaque** id that carries no user identifier; the decision stores the same one |
| Gate 2 | the approval's effect is `display_only; no knowledge-layer write (Gate 2 is closed)` |
| The session is the only authority | after logout the queue is **401** |

**33 of 33 checks passed, so 3.6-S limitation L-4 is closed.** CI on that commit: **17 success,
3 skipped, 0 failures** across `tests`, `phase2-docker`, `phase3-oidc-smoke` and
`phase3-observations`.

#### 2.6.1 What it took, and what that says

The first three CI attempts failed, each on something real:

1. **`REVIEW_QUEUE=on` could not be enabled on that stack at all** — limitation **P-8**, a defect
   in approved 3.4-S to 3.6-S code that no earlier run could have exposed.
2. **The reviewer had no seeded `User` row**, so the callback refused the login with
   `login_refused_unmapped_subject`. That is the **Q-6 property working**: the authority comes
   from the row, and without it there is no login, whatever the IdP says.
3. **The shared edge rate limiter refused the setup calls with 429**, because the step before this
   one deliberately floods the `cbdc_auth` zone. It is **waited out**, never raised or bypassed.

One unrelated flake is recorded rather than passed over: on commit `b672e14` the browser
acceptance test "leaving the dashboard closes the stream, and returning opens exactly one" failed
its **5-second** poll for the old stream's slot to be released, on a runner also executing a
300-second soak. It passed on the commit before and the commit after, with no change to the hub
between them, so it reads as load-dependent timing in the test rather than a regression — stated
here as an observation, not a diagnosis.

### 2.7 A finding worth recording: the poll path has its own ceiling

At 20 events/s produced, the SSE consumers received about **26 update frames a second across
three streams**, roughly **8.6/s per stream**. That is not a defect and not a loss: the D-24
display path polls `GET /v1/latest` every 500 ms and that endpoint carries **at most one current
event per pair**, so the *display* path cannot exceed about **8 events/s per consumer** whatever
the producer does. Everything above that is **G-2 coalescing**, which is counted
(`stream_coalesced_updates_total`) and is expected, not loss.

**So AD-8 §6.2's 20/s envelope is carried by the durable handoff path, not by the poll path**, and
that is where the per-event accounting identity is asserted. A reader of criterion 9's evidence
has to know which path a throughput figure belongs to; this one says so.

---

## 3. What remains before a 3.7-S exit could even be proposed

| # | Outstanding | Why it is not done here |
|---|---|---|
| **1** | **The ≥ 300 s soak and the burst, recorded from the manual workflow** (A-3, N-1, N-2, N-3) | Q-8 put them in `phase3-load.yml`, which is `workflow_dispatch` only and has **not been dispatched**. The soak has been run **on the author's machine** with the right shape (§2.2), but the recorded evidence needs its own commit and host. **Official exit criterion 9 stays UNMET** |
| **1a** | **The burst rate itself** (§2.2a) | The generator reached **77 events/s**, not AD-8 §6.2's **100**. A producer change or an owner decision is needed; neither is authorized here |
| **1b** | **N-3's recovery-after-the-burst half** | A load mode is fixed per stack, so no run observes the transition out of the burst. It is reported as NOT MEASURED |
| **2** | **The drills recorded from the manual workflow** (A-6, N-10) | They have now been **run on the author's machine** (§2.5) — R-1 to R-6 with R-7 after each — but the drills job of `phase3-load.yml` is manual and has **not been dispatched**, so the recorded evidence with its own commit and host does not exist yet |
| **3** | **§6.3's connection storm and slow client** (A-4, N-7) | Asserted at unit level in `degradation.test.ts` (the 20-stream limit, no eviction, no-drain destruction); **not yet driven against a real stack** |
| **4** | **§3.4's reconnect p95 from each recoverable cause** (A-5, N-4) | 3.5-S met it only partly — the restart cause, not each recoverable cause — and that is unchanged |
| **5** | **A-10: one Compose run with every 3.4-S / 3.5-S / 3.6-S feature on at once** | Not run. 3.4-S **L-7** recorded it as never done, and it still is |
| **6** | **A-2's alert firing on a live stack** (N-9) | The rules and their negative controls are unit-tested, which is what Q-4 asks for; nothing has fired against a running stack |
| **7** | ~~S5 verified in CI~~ | **DONE**: 33 of 33 checks on commit `597eed9`, run 47398928513 (§2.6). **3.6-S L-4 is closed** |
| **8** | **The 3.7-S exit record itself** | A-11 needs CI green on the branch, and the exit record needs every figure with its window, sample size, rate, host and commit |

### 3.1 Limitations this work carries, in addition to the authorization's §9

| # | Limitation |
|---|---|
| **P-1** | **The load mode is an environment setting of the ingestion service, not a test-only tool.** AD-12 §3.3 says load generation "lives with the fault tooling, outside every runtime image". It is in the service because the only path that carries per-event throughput — the durable spool and handoff — runs there, and driving it from outside would mean reimplementing the spool. The mode is **off by default**, refuses `peak_b` by name, and logs a warning when it is on. **Recorded here as a deviation from AD-12 §3.3's placement, for the owner's awareness**; it changes no approved default |
| **P-2** | **Drill R-4 does not move a clock.** The container's clock cannot be changed without a privilege this stack deliberately withholds, so late events are injected instead. The drill says so in its own output |
| **P-3** | **`observation_breaker_state` is declared and never set**, and so are AD-2's buffer metrics. §1.2 lists every such metric |
| **P-4** | **The metrics surface has no authentication.** It is a second listener on the container's own loopback, not published and not proxied, so a scrape must come from inside the container; it answers two paths, takes no parameter and changes no state. Publishing it would be **Gate 4** |
| **P-5** | **The handoff counters are reported on `/ready`, not as §7.1 metrics**, because the same event also arrives on the poll path and adding it to `observation_events_total` would double-count it |
| **P-8** | **The three Phase 3 flags could not be enabled on the OIDC pilot stack at all** until this milestone: `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS` and `REVIEW_QUEUE` each required the **inline** `DATABASE_URL`, while that stack blanks it and passes `DATABASE_URL_FILE` so no credential reaches `docker inspect` (AD10-D9). The backend exited 1 with "REVIEW_QUEUE=on requires DATABASE_URL". They now check the **resolved** value. The correction only widens what is accepted, and a flag with no database in either form is still refused — both halves are asserted. **Found by S5's first CI run**, which is the only place the secret-file form is used |
| **P-7** | **The burst mode reached 77 of AD-8 §6.2's 100 events/s** on the author's host (§2.2a). The shortfall is the producer's, not the pipeline's, and it is recorded as a failing assertion rather than smoothed over |
| **P-6** | **R-5's restore loses the observations accepted after the dump**, by construction. Observations have **no recovery-point objective** in v1 (AD-8 §8.1); the drill reports the loss rather than implying it |

---

## 4. Non-claims

- **3.7-S is not reached**, and **official exit criterion 9 is not met**.
- **Official exit criterion 5 is not claimed**: its exposed-pilot half is **3.7-L** behind
  **Gate 4**, which needs **E-8**, an external security review that **D-26 §1.1** says solo
  approval cannot substitute for.
- **No gate passes.** All four stay **CLOSED**.
- **No measurement here is a production number**, and no figure from the synthetic path says
  anything about routing quality.
- **No real network fault has been exercised**; the live-transport set — TLS handshake failure,
  DNS failure, socket reset, redirect following, A-9 T-5 egress — stays outstanding.
- **No knowledge is written. Gate 2 stays CLOSED**, and ScrapeGraphAI and C-13 stay unapproved.
