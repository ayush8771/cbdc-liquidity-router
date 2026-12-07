# Phase 3.7-S — synthetic exit record

**Status: v1.1, 5 December 2026. 3.7-S is REACHED**, by the project owner's **conditional approval
of 5 December 2026**, granted under **D-26** (no independent human review) and subject to four
conditions, each of which is discharged in this version:

1. **N-3's measured 99.01 events/s is reconciled against the 100/s requirement from the recorded
   timing evidence**, in **§1.1.1**, without relabelling anything. **It is not a failed threshold
   — and the burst rate is not claimed as a measured 100.00 events/s either.**
2. **A-2's five unexercised alerts are explicit synthetic-exit limitations, not passes** (§1.5,
   **L-A2**).
3. **P-12 and AD11-D5 stay unresolved limitations** (§4).
4. **The Gate 4 claim is corrected**: Gate 4 governs **exposure beyond the private development
   environment** (**D-6**, **D-16**) — it does not govern every private live milestone (§5).

Branch `feature/phase3-target-b`, implementation commit **`e6582bd`**. The authorization is
`docs/PHASE3_37S_AUTHORIZATION.md` **v1.1 (GRANTED)**, whose §7.1 records owner decisions **Q-1 to
Q-9**; the working record of how every figure was obtained, including each correction along the
way, is `docs/PHASE3_37S_PROGRESS.md`.

**This is a milestone exit, not a gate.** **All four capability gates stay CLOSED.** Operation is
**synthetic-only** in the private development environment (**D-16**, **D-17**): *streaming pipeline
exercised with synthetic events only; no live source integrated*. The **D-24 defaults are
unchanged** — the generator and `GET /v1/latest` are still the service default, and every flag this
milestone touches is **off in a default build**: `OBSERVABILITY`, `CBDC_INGESTION_LOAD_MODE` (at the
approved 2 events/s), `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`, `OBSERVATIONS_ROUTE_STATUS`,
`REVIEW_QUEUE`, with `VITE_T6_PROBE` harness-only, `ppoProjected` **disabled** and the OpenAPI files
**DRAFT**. **No PR, no `main` merge, no deployment.** **S6 (TLS and HSTS) is NOT implemented**:
**Q-3** deferred it to 3.7-L.

---

## 1. The evidence, criterion by criterion

Every figure below names its window, sample size, rate, host and commit, as **AD-8 §9** requires.

### 1.1 A-3 — official exit criterion 9, recorded from the manual workflow

**`phase3-load.yml` was dispatched for the first time**: run **47485192798**, commit **`e6582bd`**,
on a **GitHub-hosted `ubuntu-latest` runner**. All three jobs — `load`, `t6-under-load`,
`drills` — concluded **success**.

| Criterion | Measured | Budget | Verdict |
|---|---|---|---|
| **N-1** producer rate, sustained | **20.00 events/s** over **300 s** (6 001 events) | 20/s (§6.2) | **MET** |
| **N-1** §2.3.1 arrival latency | p95 **221.6 ms**, p99 **241.0 ms**, over **7 248** update frames | 1000 / 2000 ms | **MET** |
| **N-1** §3.1 **T1 → T6**, sustained | p50 **126.6 ms**, p95 **217.4 ms**, p99 **239.0 ms**, max **308.2 ms**, over **2 416** samples | p95 ≤ 1000 ms, ≥ 500 events | **MET**, and the sample size is N-1's own minimum |
| **N-2** §3.2 segments, sustained | T1-T2 p95 **4.8 ms**, T3-T4 p95 **237.9 ms** | 50 / 300 ms | **MET** |
| **N-2** §3.2 T5 → T6, sustained | p95 **0.5 ms** over 2 437 messages | 250 ms | **MET** |
| **N-3** burst rate | **99.01 events/s** over 10 s (1 000 events, the schedule's exact count) | 100/s for up to 10 s | **MET** |
| **N-3** recovery after the burst | **recovered after 1.77 s** | within 10 s | **MET** |
| **N-3** §3.1 during the burst | arrival p95 **43.5 ms**, p99 **60.7 ms**, max **537.7 ms**, over 303 frames | 1000 / 2000 / 5000 ms | **MET** |
| **N-3** §3.1 **T1 → T6**, burst | p50 **27.4 ms**, p95 **48.0 ms**, max **49.6 ms**, over **96** samples | 1000 ms | **MET** |
| **N-13**, **N-14** | `observation_unaccounted_total` **0**, `stream_newest_dropped_total` **0**, in both windows | zero | **MET** |
| Assertions | **13 of 13** sustained, **14 of 14** burst | — | — |

#### 1.1.1 N-3's burst rate, reconciled — 99.01 events/s against a 100 events/s envelope

**The owner's first condition. Stated exactly, with nothing relabelled.**

| Recorded quantity | Value | Source |
|---|---|---|
| Configured load rate | **100.0 events/s** | `configured_rate_per_s` in `report-peak-a.json` |
| Generator schedule | 4 pairs at a **40 ms** pair interval = **100 events/s by construction** | `settings.LOAD_MODES["peak_a"] = 40` |
| Events emitted in the window | **1 000** | the spool frontier, `position + lag`, differenced across the window |
| The schedule's own 10 s count | **1 000** = 100 events/s × 10 s | arithmetic |
| Measurement window | **10.1 s** | `window_s` |
| Measured rate | **1 000 ÷ 10.1 = 99.01 events/s** | the reported figure |
| Lost anywhere | **none**: lag **0**, position gaps **0**, refused pages **0**, refused events **0**, conflicts **0**, duplicates **0**, accepted **2 600** = received **2 600** over 26 pages and 26 acknowledgements | the same report's `handoff` block |

**What this is.** The producer emitted the authorized schedule's **exact 10 s event count**, and
nothing was dropped, skipped, refused or lost between producer and consumer. The 99.01 figure is
**1 000 events divided by a window 0.1 s longer than the burst** — a **0.99% division artifact of
the sampling boundary**, not a shortfall in events produced. The same driver on a different host
produced **103.77 events/s** (1 100 events over an 11 s window) and, before the producer fix,
**97.09**; the three figures bracket 100 because each divides an exact schedule count by its own
window, which is the behaviour of the measurement, not of the producer.

**What this is NOT, and must not be read as.** It is **not** a measured 100.00 events/s, and this
record does not claim one. **It is also not a failed threshold**: the thing **N-3 asserts** is that
**§3.1's budgets hold during a 100 events/s, 10 s burst and that the system recovers within 10 s of
its end**. The rate is the **load condition**, applied at the configured 100.0 events/s; the
asserted budgets held with large margin — **arrival p95 43.5 ms** of 1 000 ms, **T1 → T6 p95
48.0 ms** of 1 000 ms, **recovery 1.77 s** of 10 s, **both defect counters zero**.

**The tolerance is disclosed rather than relied upon.** `e2e/p3_load.py`'s producer-rate check
passes at **`rate >= 0.85 * target`**, a deliberate 15% band, so that a real capacity shortfall is
reported as a failure instead of being smoothed — which is exactly how the earlier **77 events/s**
shortfall was caught. **99.01 is within 1% of the envelope and would not have needed that band**,
and the reconciliation above rests on the event count, not on the band.

**One labelling defect is recorded rather than fixed here, because this approval is docs-only.**
The check prints `producer reached 100.0 events/s` — the **target** — with the measured rate only
in its detail text. A reader could mistake the label for a measurement of 100/s. The label should
state the measured rate and its relation to the target. Recorded as **L-N3** in §4, to be corrected
in the next code change to that driver; **no figure in this record depends on the label**.

**Verdict: N-3 is genuinely satisfied.**

The burst's T1 → T6 is the figure that **failed** before this milestone's performance work —
p95 2501 ms locally, 1226.5 ms and 1297.5 ms on the earlier recorded runs — and the fix was a
diagnosis, not a relaxed threshold: `HandoffSpool.acknowledge()` rewrote the whole spool file
under the producer's lock on every pass. **The §3.1 assertion that passes is the same one that
failed** (commit `04d53fc`; `docs/PHASE3_37S_PROGRESS.md` §2.3a).

**So A-3 is MET and official exit criterion 9 is MET** — with §6 below stating exactly what that
does and does not mean.

### 1.2 A-6 — the drills

The `drills` job concluded **success** on the same run and commit: **R-1 to R-6 with R-7 after
each**, including **R-6 graceful shutdown under load with exit code 0** and **R-5's destroy and
restore**. The local runs and the two defects they found are recorded in
`docs/PHASE3_37S_PROGRESS.md` §2.5. **R-4 does not move a container clock** — the privilege is
withheld deliberately — and injects late events instead; the drill says so in its own output
(limitation **P-2**).

### 1.3 A-4 — §6.3 under a storm and a slow client (**N-7**)

One disposable stack, `e2e/p3_stream_probe.py --only storm,slowclient`, **32 checks, 0 failures**.

| What | Measured |
|---|---|
| Concurrent storm | **40 simultaneous** authenticated attempts through Nginx, settled in 49 ms |
| The ceiling | **20 streams**, never exceeded; 17 accepted beside 3 incumbents |
| Refusals | every one a **429**, never a 5xx and never a dropped connection; the application's carry **`Retry-After: 5`** |
| **No eviction** | all three incumbents stayed open, kept their frames and were **still receiving** afterwards |
| **No leak** | every slot released, `stream_connections` back to baseline in **0.4 s**, and a new stream opened again |
| Slow client | a non-reading client was **destroyed after 237.8 s**, **never before** the 10 000 ms drain timeout, with the write counted as **backpressure** and EOF reached once its backlog drained |
| Only its own | the healthy neighbour stayed open and kept receiving throughout |
| Alert | **C-2 backpressure FIRED** on the destruction |

**The storm crosses two limiters, and that is now reported rather than conflated**: Nginx's own
`limit_req zone=cbdc_api burst=40 nodelay` with `limit_req_status 429` refuses attempts past the
burst **at the edge**, before the backend sees them, and sends **no `Retry-After`**. Both
behaviours are correct; an earlier assertion that lumped them failed on one refusal of 23.

**The slow client's fill time is arithmetic, not a timeout.** Both containers report
`net.ipv4.tcp_wmem` max **4194304**, so about **8 MB** of send buffer must fill between Express,
Nginx and the socket before a write can fail. The fake provider changes a pair every 2 s (~3 KB/s)
and would need some **45 minutes**; the real generator on a load mode fills the display path's own
8 frames a second (~12 KB/s) and needs about **11**. Hence `--load-mode` for that phase. **A-4 is
MET.**

### 1.4 A-5 — §3.4 reconnect from **each** recoverable cause (**N-4**)

`e2e/p3/reconnect.spec.ts` (`@t6causes`), the **real client** — its own backoff, header timeout,
single-connection rule and state machine — measured **to the paint (T6)**. This is the obligation
3.5-S left "**only partly met**: the restart cause, not each recoverable cause".

| Cause (AD-1 §3.3.2) | samples | p50 | p95 | Budget |
|---|---|---|---|---|
| network error / dropped stream | 3 | — | **14.7 ms** | 5000 ms |
| 5xx, no `Retry-After` | 3 | — | **18.5 ms** | 5000 ms |
| **one** protocol fault | 2 | — | **7.8 ms** | 5000 ms |
| `offline` → `online` | 2 | — | **17.2 ms** | 5000 ms |
| **all recoverable** | **10** | 12.4 ms | **18.5 ms** | 5000 ms |
| first snapshot to arrival | 13 | — | **33.4 ms** | 500 ms |

**The excluded states are measured and NOT counted**, which is what makes the exclusion evidence
rather than an omission: the **429** case, where the client **held off 5 010 ms** honouring
`Retry-After: 5` — the 32.6 ms interval starts *after* that wait, which is precisely why counting a
deliberate wait as latency would punish correct behaviour; the **hidden tab** (5.7 ms); and a
**permanent 401** with **zero further attempts in 15 s** across `online` and `visibilitychange`, as
AD-1 §3.3.2 demands.

**Start point.** AD-8 §3.4 starts at "the moment the backend is reachable through the edge proxy".
For a cause injected at the browser's network layer the exact analogue is the moment the cause is
**lifted** — the harness faults one attempt and passes the next through — and that moment is
timestamped on the host clock, so every sample is a subtraction. **A real backend restart is a
different injection point**, measured separately by `@t6reconnect`, and the two are **never
merged**. **A-5 is MET**, with that distinction stated in the report itself.

### 1.5 A-2 — the §7.3 alerts on a live stack (**N-9**)

33 checks, evaluating **`dist/metrics/alerts.js` — the module the product ships** — over
expositions scraped from a running stack, with every fault one of the fake provider's named
scenarios.

| Rule | Live result |
|---|---|
| healthy baseline | **nothing fires** (the excluded state) |
| **S-1** source outage | **FIRES**, over the rule's **own 60 s window**, on a real `http:503`; **clears on recovery**, with nothing left firing |
| **F-1** freshness | **condition holds** while no value is fresh |
| **L-1**, **L-2** latency | **conditions hold** on 10 s-old events — **289 of 423** samples slow (**68.3%**), so the lifetime p95 genuinely crosses |
| **C-1** stream capacity | **FIRES** on a real `STREAM_LIMIT` refusal |
| **C-2** backpressure | **FIRES** on the real no-drain destruction (§1.3) |
| **G-1**, **G-2** | **never fired, in any phase** (**N-13**, **N-14**) |

**Five conditions are RECORDED AS UNREACHABLE, not as passes.** This is the part of A-2 that is
**not** met, and it is stated as a limitation:

| Rule | Why it cannot be driven here |
|---|---|
| **Q-1** quarantine rate | `quarantined` needs an envelope whose **own** `validation.status` is quarantined, and no fx scenario emits one. A wrong hash is counted **`rejected`** — asserted, **40 new** — which Q-1 deliberately does not count |
| **Q-2** conflict loop | needs an **event-id conflict**, which the fake provider has no scenario for |
| **S-2**, **S-3**, **B-1** | need the **adapter path**, which is off in 3.7-S (progress §1.2) |

Each was asserted **silent** in every phase, so their absence is a checked property rather than
missing evidence. **The owner's second condition: these five are explicit limitations of this
synthetic exit, recorded as L-A2 in §4, and are NOT passes.** Five of the thirteen §7.3 rules have
therefore never fired anywhere but in unit tests, so a real misconfiguration on those paths is
**unproven**. **Window coverage is also partial by construction**: Q-1's 15 minutes, F-1's
24 hours and L-1/L-2's 5 minutes cannot be covered by a test, so for those the **condition** is
asserted live and the **window semantics** stay where they are already covered, in
`metricsAlerts.test.ts`. **A-2 is therefore MET for the eight rules that can move, and the five that cannot are carried as
limitation L-A2 — not as passes.**

### 1.6 A-10 — every feature on at once, and the privilege gap it exposed

**`CBDC_ALL_FEATURES=1 bash infra/scripts/review_stack.sh`: 70 passed, 0 failed, `RESULT: OK`**,
through **real Nginx** on host loopback, with the backend connected as **`cbdc_app`** and
`OBSERVATIONS_HANDOFF`, `CBDC_INGESTION_SPOOL_DIR`, `OBSERVABILITY`, `CONTEXT_CLAIMS`,
`OBSERVATIONS_ROUTE_STATUS` and `REVIEW_QUEUE` all on. **This closes 3.4-S limitation L-7**, open
since 3.4-S.

**It did not boot the first time, and that is the finding.** With the handoff on, `cbdc_app` exited
**1** at start-up:

```
P2010 / 42501  ERROR: permission denied for table ObservationHandoffCursor
   at handoffRunner.start() -> handoffClient.start() -> replayStore.load()
```

So the durable handoff and the pilot's role split were **mutually exclusive** — the gap 3.5-S's
exit record disclosed for "3.4-S's P-2 and P-4 tables", **demonstrated rather than predicted**. The
owner authorized **minimal grants** on 5 December 2026; the derivation, statement by statement, is
`docs/PHASE3_37S_HANDOFF_GRANT.md`, and `services/backend/scripts/verify-db-roles.mjs` now asserts
them **live**: SELECT and INSERT allowed, **DELETE denied on all three**, **no UPDATE at all** on
`ObservationEvent`, column UPDATE allowed on `positionXid` and `position` but **denied** on
`consumerId` and `sourceId`, and the sequence USAGE present. **No DELETE, no new role, no schema
change, no migration, no trigger and no widening of any existing grant.**

What the run shows with everything on at once: the handoff **committed observation events and
advanced its cursor** on `cbdc_app`, all **synthetic**; a context claim **stored (204)** with its
duplicate **409** by the P-6 index, one row, `browser_claim`; the 1.1 stream received **its own
`route_status`** frame; the review queue still answered the reviewer and **no `AuditLog` row** was
written; the metrics surface answered on **container loopback** and was **unreachable from the
host**; `observation_unaccounted_total` **0**; and Phase 2's `POST /api/v1/transactions` (201),
`GET /transactions` and `/dashboard/summary` were **unaffected**. **A-10 is MET.**

### 1.7 A-1, A-7, A-8, A-9, A-11

| # | Evidence |
|---|---|
| **A-1** | §7.1's catalogue exists with bounded cardinality and §7.2's prohibitions hold under a surface scan (`metricsSurface.test.ts`); which metrics can move in 3.7-S and which are declared only is tabulated in progress §1.2, so no absent series is mistaken for a measured zero |
| **A-7** | **AD-6 T-1 routing non-interference held after every drill** — the same `decision_id` and a field-for-field identical decision — and A-10 exercised routing with every feature on |
| **A-8** | no provider datum anywhere: every load and fault input is the generator's own or hand-written (**D-17**) |
| **A-9** | **33 of 33** on the OIDC session-cookie path, CI run 47398928513; **3.6-S L-4 closed** (progress §2.6) |
| **A-11** | CI on `e6582bd`: `tests`, `phase2-docker`, `phase3-oidc-smoke` and `phase3-observations` all green — **23 check runs, 21 success, 2 skipped, 0 failures**, no mandatory job skipped. **Disclosed: `phase3-observations` needed a rerun.** Attempt 1's "Browser acceptance" job failed on a **pre-existing** test of `observations.spec.ts` ("returning opens exactly one"), which polls at most 5 s for a stream slot to be released; `off` and `preview` passed and 5 of the 6 panel-on tests passed. The same job passed on the previous commit `04d53fc` and on **attempt 2** of this one, and nothing in this commit touches that spec, `e2e/p3/streams.ts` or the slot accounting. It is recorded as a **flake on a loaded runner**, not as a fix |

---

## 2. What was changed in the implementation, and what was not

Only three pieces of product code were touched in this milestone's later work, and each has its
own authorization or derivation:

1. **`services/ingestion/cbdc_ingestion/spool.py`** — the amortized compaction that fixed the
   burst T1 → T6 breach (`04d53fc`). The acknowledgement is still written durably **first** and
   `write` + `flush` + `fsync` per append stands (**AD-3 H-5**); the count and byte bounds still
   govern the **kept window**.
2. **`infra/scripts/db-roles.sql`** — the five authorized grant statements of §1.6.
3. **`services/backend/scripts/verify-db-roles.mjs`** — the live assertions that those grants are
   sufficient **and still narrow**.

Everything else is harness and documentation. **No route, contract, OpenAPI file, approved default,
D-24 behaviour, role, trigger, policy, migration or schema was changed.**

---

## 3. Three harness errors the system found, not the reverse

Recorded because each was a case of correct behaviour failing a wrong assertion, and fixing the
assertion is what made the evidence honest:

1. **Faulting every retry** drove the client into its **permanent three-protocol-fault state**
   (AD-1 §3.3.3). The client was right; the harness now faults **one** attempt per cause, which is
   also what "a single protocol fault" means.
2. **The 429's exclusion** was asserted on the interval **after** the wait and measured 11.4 ms.
   Correct — that interval starts once a client may succeed. The exclusion is now evidenced by the
   **wait the client took** (`waited_ms` 5 010).
3. **A storm's refusals** were asserted to carry `Retry-After: 5` uniformly, and one of 23 came
   from **Nginx's own limiter**, which sends none. Both limiters are right; the refusals are now
   classified.

---

## 4. Limitations carried into any grant

All of `docs/PHASE3_37S_AUTHORIZATION.md` §9 and `docs/PHASE3_37S_PROGRESS.md` §3.1 stand. The ones
that matter most to a reader of this record:

| # | Limitation |
|---|---|
| **P-12** | **There is no drain headroom at the authorized burst rate.** The handoff drains ≤ 100 events per pass at one pass per second against §6.2's 100 events/s, so the spool backlog grows throughout a burst and would reach the 12 000-entry bound after roughly two minutes, refusing appends as **S-2** pre-acceptance loss. §6.2's burst is "up to 10 s" and nothing authorized comes near it; **neither constant was changed**. A longer burst, or `peak_b`, needs this addressed first |
| **AD11-D5** | **Provenance isolation by privilege is still NOT implemented, and the new grants do not close it.** Synthetic and observed data stay apart **by query and a CHECK constraint, not by privilege**, exactly as 3.4-S **L-5** and 3.6-S **L-2** record. `cbdc_app` now has the same access to a synthetic row as it would to an observed one. **Real observed data must not be admitted on this path** |
| **L-A2** | **Five of the thirteen §7.3 alerts were never exercised**: **Q-1** (needs an envelope whose own `validation.status` is quarantined, which no fx scenario emits — a wrong hash is counted `rejected`), **Q-2** (needs an event-id conflict the fake provider cannot produce), and **S-2**, **S-3**, **B-1** (need the adapter path, which is off). Each was asserted **silent**, which is not the same as having fired. They are **explicit limitations of this synthetic exit, not passes** — a real misconfiguration on those paths is unproven. Three windows — Q-1's 15 minutes, F-1's 24 hours, L-1/L-2's 5 minutes — also cannot be covered by any test, so for those the **condition** is asserted live and the **window semantics** rest on `metricsAlerts.test.ts` |
| **L-N3** | **A labelling defect in `e2e/p3_load.py`**: the producer-rate check prints `producer reached <target> events/s` and puts the measured rate only in its detail, so the label could be misread as a measurement of the target. The check also passes within a deliberate **15%** band. §1.1.1's reconciliation rests on the **event count**, not on the label or the band, and **no figure in this record depends on either**. To be corrected in the next code change to that driver; this approval is docs-only |
| **P-9** | The burst's end is a **producer re-creation**, not an in-process rate change, so the 1.77 s recovery includes the producer's own restart |
| **P-1** | The load mode lives in the ingestion service, not in test-only tooling — the owner-approved narrow placement exception, **off by default** |
| **P-2** | **R-4 does not move a clock**; late events are injected instead |
| **P-3** | `observation_breaker_state` and AD-2's buffer metrics are **declared and never set** |
| **P-4** | The metrics surface has **no authentication**; it is container-loopback only, and **publishing it beyond the private environment is a Gate 4 matter** (**D-6**, **D-16**) |
| **L-slow** | The slow-client destruction needs **minutes** at the display path's own byte rate (§1.3). The figure is a fill time; a shorter window measures nothing, and an earlier 480 s run reported exactly that |
| **S6** | **TLS and HSTS are not implemented** (**Q-3**): **E-7** and **M-7** stay open, as a **3.7-L** deliverable needing **3.7-L's own authorization**. Private implementation is not a Gate 4 matter; **serving them on an exposed endpoint is** (§7.1, **D-6**, **D-16**) |

---

## 5. Non-claims

- **No gate passes.** All four stay **CLOSED**. Nothing here is Gate 4 evidence, and nothing is
  published beyond host loopback and a private Compose network. **Gate 2 is CLOSED and no knowledge is written**;
  **ScrapeGraphAI and C-13 stay unapproved**.
- **No figure here is a production number.** Every one comes from a **single host with no
  competing load** — the CI figures from one GitHub-hosted runner, the rest from one developer
  machine — and the two are never merged.
- **Everything is synthetic.** No provider, credential, transport, egress or real datum is
  involved, and **no live source is integrated**.
- **No real network fault has been exercised.** The live-transport set — TLS handshake failure,
  DNS failure, socket reset, redirect following, **A-9 T-5 egress** — stays outstanding.
- **T1 → T6 is a measurement, not a bound**, and is never merged with the composed lower bound,
  which is reported beside it (sustained 216.4 ms, burst 46.5 ms) and **under-reports** by
  omitting server-to-browser transit.
- **A claim is a claim, never proof** (AD-7 §8), and **displayed context is captured only while a
  dashboard is open**.
- **`ppoProjected` stays disabled, the OpenAPI files stay DRAFT**, and nothing here says anything
  about routing quality.
- **No PR, no `main` merge, no deployment**, and `main` remains at the Phase 2 state.

---

## 6. What "criterion 9 is MET" does and does not mean

It means the §3.1 percentiles and the hard ceiling were met at **20 events/s over 300 s with
7 248 frames and 2 416 render samples**, the §3.2 segments were met and attributable, and §3.1 held
through a **100 events/s, 10 s burst** that recovered in **1.77 s** — all from the **manually
triggered workflow**, on a **named commit and host**, which is what the criterion asks for and what
no earlier milestone had.

It does **not** mean the system is ready for anything beyond the private synthetic environment.
**E-4 and E-9 are closed by this run; E-7 (TLS) is not, and E-1, E-2, E-5, E-6, E-8 and E-10 to
E-14 are untouched.** The rate limits are now load-tested **at the edge only as a side effect** of
§1.3's storm, not as a rate-limit study. **AD-8 §6.2.1's escalation is untouched.** And P-12 means
the authorized envelope is the *only* envelope the handoff has been shown to survive.

---

## 7. The four conditions of the grant, and how each was discharged

1. **CI green on `e6582bd`** for `tests`, `phase2-docker`, `phase3-oidc-smoke` and
   `phase3-observations` — **21 success, 2 skipped, 0 failures of 23 check runs** — with no
   mandatory job skipped, and with §1.7's **disclosed rerun** of `phase3-observations` accepted as
   a flake in a pre-existing test rather than as evidence of a defect in this commit (**A-11**).
2. **`phase3-load.yml` run 47485192798 green on `e6582bd`**, all three jobs (**A-3**, **A-6**).
3. That **L-A2** (§1.5), **P-12** and **AD11-D5**'s unresolved isolation are accepted as
   **limitations carried forward**, not as met criteria.

All four were discharged in this version, and **the owner granted the exit on 5 December 2026**.

### 7.1 What the grant covers, and what Gate 4 actually governs

**3.7-S is REACHED, and nothing else is.** Milestone **3.7-L** is **NOT authorized**, nor are
**3.3-L**, **3.4-L**, **3.5-L** or **3.6-L**. **Each needs an authorization of its own before any
code** — that is the binding constraint on all of them.

**The Gate 4 statement in v1.0 was wrong and is corrected here.** **D-6** defines Gate 4
(production security) as blocking **"exposure beyond the private development environment"**, and
**D-16** enumerates what that means: **shared staging hosts, LAN access, tunnels, public demo URLs,
and any other exposure beyond a developer's machine or a private Compose network**. So:

- **Gate 4 does NOT govern every private live milestone.** Work that stays on host loopback or a
  private Compose network — including exercising a **real TLS handshake, a DNS failure, a socket
  reset or redirect following against a local endpoint** — needs **its own authorization**, not
  Gate 4. Saying otherwise would have made a routine private milestone look permanently blocked.
- **Gate 4 DOES govern exposure**, and therefore the parts of the `-L` work that publish anything
  beyond the private environment: a shared or exposed pilot deployment, a LAN or tunnelled
  endpoint, a public URL, and **publishing the metrics surface** (**P-4**).
- **Official exit criterion 5's exposed-pilot half** remains behind Gate 4 for that reason, and
  Gate 4's evidence list still needs **E-8**, the **external security review** that **D-26 §1.1**
  says solo approval cannot substitute for.

**TLS and HSTS (S6)**, deferred by **Q-3**, are a 3.7-L deliverable. They are **not** behind Gate 4
merely for being TLS: implementing and testing them **privately** needs 3.7-L's own authorization,
while **serving them on anything exposed** is what Gate 4 blocks. **E-7** and **M-7** stay open
either way.
