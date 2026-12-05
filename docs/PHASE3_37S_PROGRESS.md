# Phase 3.7-S — implementation progress and evidence so far

**Status: v1.3, 5 December 2026. 3.7-S is REACHED**, by the owner's conditional approval of 5 December 2026 under **D-26**, on the record `docs/PHASE3_37S_EXIT.md` **v1.1**, whose §7 discharges the grant's four conditions. **All four gates stay CLOSED.** This is the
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
| **S2 — load and soak (criterion 9)** | **Implemented; the sustained soak, the burst, the burst recovery and T1→T6 under load all run and recorded below. One budget does NOT hold (§2.3).** The authorized load modes, the bounded catch-up that reaches the burst rate, the drivers, and a manually triggered workflow with three jobs | `services/ingestion/cbdc_ingestion/settings.py`, `generator.py`, `service.py`, `tests/test_load_mode.py`, `e2e/p3_load.py`, `e2e/p3_t6_latency.py`, `e2e/p3/t6Latency.spec.ts`, `.github/workflows/phase3-load.yml` |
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
| Ingestion | `cd services/ingestion ; python -m pytest -q` | **1569 passed** (1560 before the bounded catch-up; 9 new tests pin it, including that the D-24 bound stays 1) |
| Harness and compose | `cd infra/scripts ; python -m pytest tests -q` | **654 passed** |
| AD-6 B-3 boundaries | `python infra/scripts/check_import_boundaries.py --require-observation-module` | **rules hold** |
| T-7 / T-8 guards | `python e2e/p3_safeguards.py protected` / `text` | **PASS**: 476 changes since `28da68f`, none in a protected path beyond the authorized ones; 149 UI and status files, no forbidden phrase |

### 2.2 The sustained soak — a 300-second window, AD-8 N-1's shape

Re-run on the author's Windows machine **after the bounded catch-up of §2.2a**, Docker Engine
29.9.3, seed `20261125` (the `CBDC_INGESTION_SEED` default), one disposable stack, three SSE
consumers. The figures of the pre-fix run were within a few ms of these, as expected: the
sustained interval of 200 ms was never near the loop's period, so the fix changes nothing here.

```
python e2e/p3_load.py --mode sustained --seconds 300 --sample-seconds 30
```

| Figure | Value | AD-8 budget |
|---|---|---|
| Window and sample size | **300 s**, **7260** update frames, **6002** events produced | ≥ 300 s, ≥ 500 events (**N-1**) |
| Producer rate reached | **19.98 events/s** | 20 events/s (§6.2) |
| Arrival latency (T1 → an SSE client) | p50 **140.1 ms**, p95 **235.5 ms**, p99 **256.2 ms**, max **348.6 ms** | 250 / 1000 / 2000 / 5000 ms (§3.1) |
| §3.2 segments | T1-T2 p95 **4.8 ms**, T3-T4 p95 **241.1 ms** | 50 ms, 300 ms |
| G-1 and G-2 defect counters | `observation_unaccounted_total` **0**, `stream_newest_dropped_total` **0** | zero (**N-13**, **N-14**) |
| G-1 identity on the handoff path | received **6677** = accepted + late + duplicates + conflicts + refused **6677**; **0** position gaps | balances exactly (§6.1a) |
| Assertions | **13 of 13 held** | — |

**This is the right shape for N-1 and it is still not criterion 9's evidence.** It is a **single
host with no competing load — not a production number**; the latency figure is **arrival**
latency, AD-8 §2.3.1's narrower interval, **not T1 to T6**; and the recorded evidence has to come
from the manual workflow with its own commit and host, which has not been dispatched. Everything
is synthetic: *streaming pipeline exercised with synthetic events only; no live source
integrated* (scope §6).

### 2.2a The burst — 97 events/s reached, recovery in 5.6 s, and a budget that does NOT hold

The producer's shortfall is **fixed**. The earlier run reached 77 of AD-8 §6.2's 100 events/s;
the cause was in `generator.due()`, which emitted **at most one event per pair per call** and
counted the rest as skipped ticks. The achievable rate was therefore one event per pair per loop
iteration — four events per loop period — and at the burst interval of 40 ms a loop period
jittering to 50 ms caps the rate at about 80/s whatever the schedule says. The fix is a bounded
catch-up: `FxGenerator(..., max_catchup=N)` emits up to `N` due sequences per pair per call,
ending at the newest, so the rate follows the **schedule** rather than the loop's wake-up period.
**The default is 1, which is the D-24 behaviour byte for byte**, and a load mode uses 16
(`settings.LOAD_CATCHUP`). Work per call stays bounded, overload still drops the **oldest**
sequences, and what is dropped is still counted in `skipped_ticks`. **No target was lowered.**

```
python e2e/p3_load.py --mode peak_a --seconds 10 --sample-seconds 5
```

| Figure | Value | Budget |
|---|---|---|
| Producer rate reached | **97.09 events/s** — 1 000 events over a 10.3 s window, the schedule's exact count | 100 events/s (§6.2) |
| **N-3 recovery after the burst** | **recovered after 5.56 s** | within 10 s (**N-3**) |
| Arrival latency during the burst (3 programmatic SSE clients) | p50 **38.0 ms**, p95 **378.1 ms**, p99 **421.9 ms**, max **426.3 ms**, over 351 frames | 250 / 1000 / 2000 / 5000 ms (§3.1) |
| §3.2 segments | T1-T2 p95 **4.8 ms**, T3-T4 p95 **96.4 ms** | 50 ms, 300 ms |
| Defect counters | `observation_unaccounted_total` **0**, `stream_newest_dropped_total` **0** | zero (**N-13**, **N-14**) |
| G-1 identity on the handoff path | received **3400** = accepted + late + duplicates + conflicts + refused **3400**; **0** position gaps | balances exactly (§6.1a) |
| Assertions | **14 of 14 held** | — |

**How the burst's end is produced, and why that is disclosed.** A load mode is fixed for the life
of a process, so the driver ends the burst the only way this stack allows: it re-creates the
**ingestion service alone** with `CBDC_INGESTION_LOAD_MODE=off`, the approved D-24 rate, and then
polls until all three recovery conditions hold at once — the observation path reports `ok`, the
durable handoff has **no lag left** (the burst's backlog is drained), and update frames are
arriving again inside §3.1's p95. The streams stay **open** across the whole interval, so the
figure is one a client would experience. This is a **producer reconfiguration, not an in-process
rate change**, and the spool is a named volume, so the backlog the burst left behind genuinely
survives the re-creation and draining it is genuinely measured. It is recorded as limitation
**P-9**.

### 2.3 T1 to T6 under load — the sustained window holds, **the burst does not**

3.5-S measured T1 to T6 on an **idle** stack at the D-24 2 events/s. A render budget that only
holds when nothing is happening is not evidence for criterion 9, so `e2e/p3_t6_latency.py` now
takes `--load-mode` and builds its stack with the same four pass-throughs the load driver sets,
including the durable handoff that carries the rate. T1 is `retrieved_at` and T6 the paint, paired
through AD-8 §2.4's correlated marker on the single host of F-6: a **subtraction, not an
estimate**. The composed lower bound is reported beside it and never merged with it.

```
python e2e/p3_t6_latency.py --only soak --load-mode sustained --soak-seconds 300
python e2e/p3_t6_latency.py --only soak --load-mode peak_a   --soak-seconds 10
```

| Load mode | T1 → T6 measured | T5 → T6 | Verdict against §3.1's 1000 ms p95 |
|---|---|---|---|
| **sustained**, 20/s, 300 s | **p50 141.4 ms, p95 236.5 ms, p99 257.0 ms, max 334.0 ms**, over **2 416** samples | p95 **1.0 ms** | **HOLDS.** 2 416 ≥ N-1's 500 samples |
| **peak_a**, 100/s, 10 s, run 1 | **p50 671.4 ms, p95 1226.5 ms, p99 1318.5 ms, max 1318.5 ms**, over **69** samples | p95 **1.5 ms** | **DOES NOT HOLD: p95 1226.5 ms against 1000 ms** |
| **peak_a**, 100/s, 10 s, run 2 | **p50 772.1 ms, p95 1297.5 ms, max 1553.3 ms**, over **65** samples | p95 **1.4 ms** | **DOES NOT HOLD: p95 1297.5 ms** |

**This is a real breach of AD-8 §3.1 under the authorized burst, and it is recorded as a failing
assertion rather than smoothed over.** Four things about it:

1. **It reproduced on two independent runs**, each on its own disposable stack (1226.5 ms and
   1297.5 ms), and the **independent composed lower bound agrees** on both (1224.5 ms, 1295.3 ms).
   It is therefore not a clock artefact or a single outlier.
2. **The browser's own render is not the cause.** T5 → T6 is p95 **1.4–1.5 ms** under the burst,
   against §3.2's 250 ms. The delay is upstream of the paint: the event a browser is shown is
   already about 0.7 s old when it reaches T5.
3. **The programmatic SSE clients did not see it** — arrival latency p95 was 378.1 ms in the same
   burst mode (§2.2a). The two figures measure different consumers over different samples and are
   not comparable, which is exactly why the browser figure had to be measured instead of inferred
   from the arrival figure. **3.5-S's idle 478.7 ms T1→T6 says nothing about the burst.**
4. **It is now diagnosed and fixed. The figures above are the BEFORE.** §2.3a has the cause, the
   measurements that found it, the one-file fix and the after figures. It stays recorded as
   limitation **P-10**, now closed, and criterion 9 remains **UNMET** for the reasons in item 1 of
   §3 — the recorded evidence must still come from `phase3-load.yml`.

N-1's "at least 500 delivered events" is a **sustained** criterion: a 10 s window cannot deliver
500 frames through a display path that polls every 500 ms (§2.7), so the spec asserts a burst
minimum of 50 and **records which minimum it asserted** in its own report
(`min_samples_asserted`). The budget assertion itself was **not** relaxed.

### 2.3a The cause of the burst breach, and the fix — T1 → T6 p95 128.6 ms

Reproduced first, on the author's machine at commit `2e52095`, worse than the recorded runs:
**p95 2501.0 ms** over 84 samples, with the independent composed lower bound agreeing at
**2489.9 ms** and T5 → T6 at **1.2 ms**. Then traced by segment rather than guessed at:

| Measurement | Figure | What it ruled in or out |
|---|---|---|
| T5 → T6 (browser) | p95 **1.2 ms** against 250 ms | **Not** the render. The delay is upstream of the paint |
| T1-T2 p95 **4.8 ms**, T3-T4 p95 **164.3 ms** | inside §3.2's 50 ms and 300 ms | **Not** envelope assembly and **not** ingestion-to-Express transport |
| Age of **ingestion's own current value**, sampled from `GET /v1/latest` inside the Docker network while the burst ran | **0.3 s to 2.0 s**, in stalls that hit all four pairs together and then cleared | **The producer itself was behind its own schedule.** Express was serving the freshest value ingestion had; that value was already seconds old |
| `HandoffSpool.acknowledge()`, timed at the backlog a burst builds (3 200 entries, 3 MB) | **170 ms per pass** | The stall's source, and it **grows with the backlog** |
| `HandoffSpool.append()`, per event | mean **4.9 ms**, of which `fsync` is **3.9 ms** | The loop had little slack to absorb a 170 ms stall |

**The cause.** `acknowledge()` rewrote the **whole spool file** — write plus `fsync` — on every
handoff pass, and it did so holding the one lock `append()` needs for **every** event. The handoff
runner acknowledges once a second, so the generator loop was blocked for O(backlog) once a second;
at 100 events/s the backlog grows, so the stall grows with it. The generator timestamps an event
with its **scheduled** moment, so a blocked loop does not make events look fresher — it makes the
newest value ingestion holds genuinely old, and that age is what the browser was shown. This is
why §2.3's item 3 held: the programmatic clients' `emitted_at`-to-arrival interval **starts after**
the part that was slow.

**The fix, in one file.** `acknowledge()` no longer rewrites the file every pass. The
acknowledgement is written durably **first** and `_load` already skips every position at or below
it, so the acknowledged prefix left in the file is dead weight that is never served; it is
compacted only once the dead bytes exceed **both** `COMPACT_MIN_BYTES` (1 MiB) and the kept window,
which bounds the file at about twice the kept window and takes the cost off the producer's lock.
**Nothing else changed**: `write` + `flush` + `fsync` per append stands (AD-3 **H-5**), the count
and byte bounds still govern the **kept window** — which is what a crash would redeliver — and no
counter, position, page, contract, route, approved default or D-24 behaviour moved. Measured:
`acknowledge()` **170 ms → 16.8 ms mean** over 20 passes, one 82.9 ms compaction among them, and a
reload returns exactly the same kept window. Two tests were added for it, including that a
restart over a non-compacted file serves the right window.

```
python e2e/p3_t6_latency.py --only soak --load-mode peak_a   --soak-seconds 10
python e2e/p3_t6_latency.py --only soak --load-mode sustained --soak-seconds 300
python e2e/p3_load.py --mode peak_a   --seconds 10 --sample-seconds 5
python e2e/p3_load.py --mode sustained --seconds 40 --sample-seconds 10
```

| Figure | Before | After | Budget |
|---|---|---|---|
| **T1 → T6 p95, `peak_a`** | **2501.0 ms** (84 samples) | **128.6 ms** (84 samples; p50 58.5, p99 262.3, max 262.3) | **1000 ms (§3.1) — HOLDS** |
| T1 → T6 lower bound p95, `peak_a` | 2489.9 ms | **118.8 ms** | 1000 ms |
| T5 → T6 p95, `peak_a` | 1.2 ms | 1.2 ms | 250 ms |
| T1 → T6 p95, `sustained`, 300 s | — | **249.4 ms** over **2 385** samples (p50 148.5, p99 404.8, max 1613) | 1000 ms — **HOLDS**, and ≥ N-1's 500 samples |
| Producer rate reached, `peak_a` | 97.09 /s | **103.77 /s** (1 100 events over 11 s) | 100 /s (§6.2) |
| **N-3 recovery after the burst** | 5.56 s | **4.27 s** | within 10 s — **HOLDS** |
| Arrival latency p95, 3 SSE clients, `peak_a` | 378.1 ms | **209.4 ms** over 363 frames (p50 38.0, p99 415.0, max 470.1) | 1000 ms |
| Age of ingestion's own current value under the burst | 0.3–2.0 s | **15–65 ms** | — |
| `peak_a` assertions | 13 of 14 | **14 of 14** | — |
| `sustained` 40 s window, re-run as a regression check | 19.88 /s, arrival p95 230.4 ms, 13 of 13 | **20.15 /s, arrival p95 234.8 ms over 1 056 frames, 13 of 13** | unchanged |

`observation_unaccounted_total` **0** and `stream_newest_dropped_total` **0** (**N-13**, **N-14**);
the G-1 identity balances exactly on the handoff path — received **4200** = accepted + late +
duplicates + conflicts + refused **4200**, **0** position gaps. The `services/ingestion` suite is
**1569 passed**. Every figure here is from **one developer machine with no competing load — not a
production number**, and the "before" column is from that same machine, which is why its 2501 ms is
worse than the 1226.5 ms recorded in §2.3. **The fix must stand on CI and on a recorded
`phase3-load.yml` run, not on this comparison.**

**What this does NOT fix, and it is arithmetic, not a measurement gap.** The backend drains at most
**100 events per pass** (`DEFAULT_PAGE_LIMIT`) and runs **one pass per second**
(`DEFAULT_HANDOFF_INTERVAL_MS`), so against AD-8 §6.2's authorized **100 events/s** burst there is
**zero drain headroom**: the spool backlog grows for as long as the burst lasts and would reach the
12 000-entry bound after roughly two minutes, at which point appends are refused and counted as
**S-2** pre-acceptance loss. §6.2 authorizes the burst "for up to 10 s", so nothing in the
authorized envelope reaches it, and **neither constant was changed** — but a longer burst, or
`peak_b`, would need that headroom first. Recorded as **P-12**.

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

## 2a. The acceptance items completed on 5 December 2026

Recorded in full, with every figure, in **`docs/PHASE3_37S_EXIT.md` (PROPOSED)**. In brief, all on
commit **`e6582bd`**:

| # | Result |
|---|---|
| **A-3** | **`phase3-load.yml` DISPATCHED for the first time**, run **47485192798**: all three jobs green. Sustained 20.00 events/s over 300 s, arrival p95 **221.6 ms** over 7 248 frames, **T1 → T6 p95 217.4 ms over 2 416 samples**; burst **99.01 events/s**, **recovery 1.77 s**, T1 → T6 p95 **48.0 ms**; segments and both defect counters clean; 13/13 and 14/14 |
| **A-6** | the `drills` job green on the same run: R-1 to R-6 with R-7 after each |
| **A-4** | **32 checks, 0 failures**: 40 concurrent attempts, the 20-stream ceiling, **no eviction**, slots back in 0.4 s; a non-reading client **destroyed after 237.8 s**, never before the 10 s drain timeout, **C-2 fired**, the neighbour untouched, **no leak** |
| **A-5** | reconnect-to-render on the **real client to the paint**, per recoverable cause: p95 **14.7 / 18.5 / 7.8 / 17.2 ms**, all ten samples p95 **18.5 ms** of 5 000; the 429 (client **waited 5 010 ms**), the hidden tab and a permanent 401 (**0 attempts in 15 s**) measured and **not counted** |
| **A-2** | **33 checks** against the shipped `dist/metrics/alerts.js`: nothing fires healthy, **S-1**, **C-1** and **C-2** FIRE on real conditions, S-1 clears, L-1/L-2/F-1 hold, G-1 and G-2 never fire. **Q-1, Q-2, S-2, S-3 and B-1 are recorded as UNREACHABLE with their reasons, not as passes** |
| **A-10** | **70 passed, 0 failed** with every 3.4-S/3.5-S/3.6-S feature on at once, backend as **`cbdc_app`**, through real Nginx. **3.4-S L-7 is closed.** It needed the owner's minimal handoff grants of 5 December 2026 (`docs/PHASE3_37S_HANDOFF_GRANT.md`) — before them the backend exited 1 with `permission denied for table ObservationHandoffCursor` |

**P-12 and AD11-D5 are preserved as limitations**, and the A-2 gap is a limitation, not a pass.

---

## 3. What remains before a 3.7-S exit could even be proposed

| # | Outstanding | Why it is not done here |
|---|---|---|
| **1** | **The ≥ 300 s soak and the burst, recorded from the manual workflow** (A-3, N-1, N-2, N-3) | Q-8 put them in `phase3-load.yml`, which is `workflow_dispatch` only and has **not been dispatched**. The soak has been run **on the author's machine** with the right shape (§2.2), but the recorded evidence needs its own commit and host. **Official exit criterion 9 stays UNMET** |
| ~~**1a**~~ | ~~The burst rate itself~~ | **DONE**: the bounded catch-up reaches **97.09 events/s** of AD-8 §6.2's 100, the schedule's exact event count (§2.2a) |
| ~~**1b**~~ | ~~N-3's recovery-after-the-burst half~~ | **DONE**: **recovered after 5.56 s** of the 10 s objective, with the streams open throughout (§2.2a). The burst's end is a producer re-creation, disclosed as **P-9** |
| ~~**1c**~~ | ~~T1 → T6 under the burst exceeds AD-8 §3.1's p95~~ | **DONE**: diagnosed to the spool's per-pass whole-file rewrite blocking the producer's lock, fixed by amortizing it, and now **p95 128.6 ms** against 1000 ms, with the sustained 300 s window at 249.4 ms over 2 385 samples and `peak_a` at **14 of 14** assertions (§2.3a). It is **no longer** a reason criterion 9 cannot be claimed; item **1** still is |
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
| **P-1** | **The load mode is an environment setting of the ingestion service, not a test-only tool.** AD-12 §3.3 says load generation "lives with the fault tooling, outside every runtime image". It is in the service because the only path that carries per-event throughput — the durable spool and handoff — runs there, and driving it from outside would mean reimplementing the spool. The mode is **off by default**, refuses `peak_b` by name, and logs a warning when it is on. **The owner APPROVED this narrow placement exception on 5 December 2026**, strictly off by default; it changes no approved default |
| **P-2** | **Drill R-4 does not move a clock.** The container's clock cannot be changed without a privilege this stack deliberately withholds, so late events are injected instead. The drill says so in its own output |
| **P-3** | **`observation_breaker_state` is declared and never set**, and so are AD-2's buffer metrics. §1.2 lists every such metric |
| **P-4** | **The metrics surface has no authentication.** It is a second listener on the container's own loopback, not published and not proxied, so a scrape must come from inside the container; it answers two paths, takes no parameter and changes no state. Publishing it would be **Gate 4** |
| **P-5** | **The handoff counters are reported on `/ready`, not as §7.1 metrics**, because the same event also arrives on the poll path and adding it to `observation_events_total` would double-count it |
| **P-8** | **The three Phase 3 flags could not be enabled on the OIDC pilot stack at all** until this milestone: `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS` and `REVIEW_QUEUE` each required the **inline** `DATABASE_URL`, while that stack blanks it and passes `DATABASE_URL_FILE` so no credential reaches `docker inspect` (AD10-D9). The backend exited 1 with "REVIEW_QUEUE=on requires DATABASE_URL". They now check the **resolved** value. The correction only widens what is accepted, and a flag with no database in either form is still refused — both halves are asserted. **Found by S5's first CI run**, which is the only place the secret-file form is used |
| **P-7** | ~~The burst mode reached 77 of AD-8 §6.2's 100 events/s.~~ **Closed**: the bounded catch-up reaches **97.09 events/s** (§2.2a). What remains of it: `max_catchup` is **16** on a load mode, so a loop period above 16 burst intervals (640 ms) would still drop the oldest sequences and count them. Nothing observed came near that |
| **P-9** | **The burst's end is a producer re-creation, not an in-process rate change.** A load mode is fixed for the life of a process, so `e2e/p3_load.py` re-creates the ingestion service alone on the D-24 rate to end the burst. The streams stay open and the spool's named volume keeps the backlog, so the drain is real; but the interval includes the producer's own restart, and a figure of 5.56 s must be read with that in it |
| **P-10** | ~~T1 → T6 exceeds AD-8 §3.1's 1000 ms p95 under the 100 events/s burst.~~ **Closed, and diagnosed rather than relaxed** (§2.3a): the spool's acknowledgement rewrote the whole file under the producer's lock once a second, O(backlog), which left ingestion's own newest value 0.3–2.0 s old. Amortizing the compaction gives **p95 128.6 ms**. What remains of it: the figures are from one developer machine, and the **recorded** evidence still has to come from `phase3-load.yml`, so **criterion 9 stays UNMET** — for item 1 of §3, no longer for this |
| **P-12** | **There is no drain headroom at the authorized burst rate.** The handoff drains ≤ 100 events per pass at one pass per second, against §6.2's 100 events/s, so the spool backlog grows throughout a burst and would hit the 12 000-entry bound after roughly two minutes, refusing appends as **S-2** pre-acceptance loss. §6.2's burst is "up to 10 s" and nothing authorized comes near it; **neither constant was changed** (§2.3a). A longer burst or `peak_b` would need this addressed first |
| **P-11** | **One earlier T6 run was voided by the host, not by the system**: a 300 s sustained run reported p99 17 533 ms with a matching 17 291 ms clock-agreement spike and `net::ERR_NETWORK_IO_SUSPENDED` — Windows suspended network I/O mid-run. The run was **discarded and repeated with sleep inhibited**; only the repeat is reported. A figure from a host that went to sleep is not a measurement |
| **P-6** | **R-5's restore loses the observations accepted after the dump**, by construction. Observations have **no recovery-point objective** in v1 (AD-8 §8.1); the drill reports the loss rather than implying it |

---

## 4. Non-claims

- **3.7-S is not reached**, and **official exit criterion 9 is not met.** The sustained soak, the
  burst, the burst recovery and T1→T6 under load have all now been run, and since §2.3a's fix
  **every measured budget holds** — T1 → T6 p95 **128.6 ms** under the burst and **249.4 ms** over
  a 300 s sustained window, against AD-8 §3.1's 1000 ms, with `peak_a` at 14 of 14. **Criterion 9
  is still NOT claimed**: these figures come from one developer machine with no competing load, and
  the recorded evidence has to come from `phase3-load.yml`, which **has never been dispatched**
  (§3 item 1). **No threshold was relaxed to reach them** — the §3.1 budget assertion is the same
  one that failed.
- **Official exit criterion 5 is not claimed**: its exposed-pilot half is **3.7-L** behind
  **Gate 4**, which needs **E-8**, an external security review that **D-26 §1.1** says solo
  approval cannot substitute for.
- **No gate passes.** All four stay **CLOSED**.
- **No measurement here is a production number**, and no figure from the synthetic path says
  anything about routing quality.
- **No real network fault has been exercised**; the live-transport set — TLS handshake failure,
  DNS failure, socket reset, redirect following, A-9 T-5 egress — stays outstanding.
- **No knowledge is written. Gate 2 stays CLOSED**, and ScrapeGraphAI and C-13 stay unapproved.
