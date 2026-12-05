# Phase 3.5-L exit record — PROPOSED

**Status: `[PROPOSED — NOT GRANTED. 3.5-L is NOT reached]`. v1.0, 6 December
2026.** Branch `feature/phase3-target-b`. Authorized by
`docs/PHASE3_35L_AUTHORIZATION.md` v1.0; progress and the full test evidence
are in `docs/PHASE3_35L_PROGRESS.md`. Prepared under **D-26**: **no independent
human review of this document exists, and D-20 is NOT satisfied.**

**Nothing here is granted.** An exit needs the owner's decision, recorded in
§8. Until then **3.5-L is in progress**, whatever this record evidences.

**This would be a milestone exit, not a gate.** **Gates 1, 2 and 4 remain
CLOSED.** **Gate 3 is APPROVED for exactly one source** — `ecb.fx.reference`,
EUR/USD, `fx_rate`, `scheduled`, `real` — and **3.5-L widens it by nothing**.

## 1. What 3.5-L delivers

**The first real value the project has ever displayed.** 3.3-L captured one ECB
observation and 3.4-L stored and replayed it, recording in its **L-8** that
*"no production code constructs a replay reader at all"* — so nothing could
reach a screen. 3.5-L closes that, for display only, inside the private
environment (**D-16**).

| Slice | State | Evidence |
|---|---|---|
| **S1** observed latest-state reader | **DONE** | `observedLatest.ts`; 14 tests in `observedDashboard.test.ts` |
| **S2** per-value freshness profile | **DONE** | `freshness.ts`; `streamHub.ts` for the §3.1 delivery sample |
| **S3** precedence and isolation | **DONE** | `service.ts`; live privilege checks in §3 |
| **S4** the client uses a value's own profile | **DONE** | 7 tests in `valueProfile.test.ts` |
| **S5** `OBSERVED_DASHBOARD`, off by default | **DONE** | 4 tests in `config.test.ts` |
| **S6** live verification against PostgreSQL and a browser | **DONE** | §3: 31 checks + 1 browser test, `RESULT: OK` |

## 2. The cursor decision

The display path holds **no durable position**. It re-derives the whole state
each pass from the observed view, ordered by `source_timestamp` (**AD-2 R-4**).
A reader that writes no position cannot be carried past a row it never read and
cannot interfere with 3.4-L's consumer, whose **same-family L-1 interference is
accepted and not closed**. Had the display subscribed through `createPublisher`
instead, the cursor would have advanced on delivery to an **in-memory**
consumer, so a restart would have left the stored real value permanently
undisplayed — loss, not the redelivery that design absorbs. `positionKeyFor`
and every stored position are untouched.

## 3. The live evidence

`bash infra/scripts/observed_dashboard_stack.sh`, 6 December 2026. One private
Compose stack: **real PostgreSQL 18.6 with the migrations and
`infra/scripts/db-roles.sql` applied, the backend as `cbdc_app`, the observed
family read on `cbdc_obs_reader_observed`, every request across the real
Nginx** on host loopback. Overlays: `compose.yaml` + `compose.observations.yaml`
+ `compose.review-test.yaml` + the new test-only `compose.observed-test.yaml`.

**Result: `-- 31 passed, 0 failed`, `RESULT: OK`**, with the browser test
`1 passed`. The measured figure the run printed:

```
[MEASURED] age_ms=102987224 freshness=fresh rate=1.0801 published=2026-12-04T15:00:00.000Z
```

**102 987 224 ms is 1.19 days.** On the ECB profile that is **`fresh`** — its
stale threshold is 1.5 days — and on the synthetic profile it would have been
**`unavailable`**, 3 433 times past its 30-second withdrawal, with **no number
on screen at all**. That one line is the whole case for the per-source profile.
The expectation was **derived from the age in the script**, not written in, so
the same run will read `stale` after 6 December 2026 ~03:00Z and
`unavailable` after 11 December without the assertion becoming false.

What it asserts, in four groups:

1. **The datum and the absence of a request.** The row is the 3.3-L capture,
   from the fixture **3.4-L verified against the recorded body SHA-256
   `19ee5c1a…3021`**; `OBSERVED_DASHBOARD` is confirmed **on** in the running
   container as a positive control, and `ECB_FX_ADAPTER` and `OBSERVED_INGEST`
   are confirmed **unset**, so **nothing in the stack can open a provider
   connection and nothing new is admitted**.
2. **AD11-D5, live:** `cbdc_app` **cannot read** the observed view; the observed
   reader **cannot read** the synthetic view, **cannot UPDATE** and **cannot
   DELETE** an event; it **can** read its own family. The privilege, not a
   predicate, is what withholds each family.
3. **The stream:** the snapshot carries EUR/USD **1.0801**, `provenance_class`
   **real**, source **`ecb.fx.reference`**, transport **scheduled**, basis
   **published**, `usage` **display_only**; the value carries **its own
   profile** (stale at 1.5 days, withdrawn at 7 days, `live_max_age_ms`
   **null** — never Live, **D-4**); its freshness is the one **its own
   thresholds** give it at that age, where the synthetic profile would have
   **withdrawn** it; the stream still advertises the **synthetic** profile; and
   **AED/MXN, GBP/PHP and USD/INR stay synthetic with no per-value profile**.
4. **The browser:** `e2e/p3/observedDashboard.spec.ts` in Chromium, signed in
   through the same Nginx: the EUR/USD row reads **REAL** (with `· stale` once
   past 1.5 days) and **never SIMULATED or LIVE**, the rate is **1.0801**,
   source `ecb.fx.reference`, transport `scheduled`, Gate 3's binding **L-C1
   and L-C2 rendered beside the value**, the other three rows **SIMULATED**,
   and no forbidden wording anywhere in the panel.

## 4. CI

Commit **`18ffd37`**: **`tests`, `phase2-docker`, `phase3-oidc-smoke` and
`phase3-observations` all success on attempt 1 — 21 check runs, 19 success, 2
skipped, 0 failures, no rerun.** The documented pre-push
`e2e/p3_browser_acceptance.py --flavours on` run passed **8/8** with the 300 s
soak at its default, on a **D-24 default** stack, which is the evidence that
the default path is unchanged.

## 5. Non-claims

* **No real network fault has been exercised.** TLS handshake failure, DNS
  failure, socket reset, redirect following and **A-9 T-5 egress** stay
  outstanding, as since 3.3-L **N-1**. One real connection has ever been made,
  and none has been made to fail.
* **No capacity or latency evidence** for this path. Nothing here was timed or
  loaded; exit criterion 9's evidence is **3.7-S's** and is not re-established.
* **This is a display path.** It admits nothing, stores nothing and writes
  nothing. `OBSERVED_INGEST` is unchanged and off by default.
* **No privilege, role, schema, migration, trigger or view change.** The reader
  uses the `GRANT SELECT ON "ObservationEventObserved"` that already exists.
* **Gate 1 is CLOSED**, so **`ppoProjected` stays disabled**, pending the
  **D-19 / D-20 human reviews** prepared in
  `docs/PHASE3_GATE1_REVIEW_HANDOFF.md`. Activation would need **its own
  authorization even if Gate 1 passed** (**G1-C**).
* **`fx_rate` quarantine release stays `[OPEN]`** (**AD-12 §6.2**).
* **AD11-D5 is closed for `ObservationEvent` only.**
* The OpenAPI files stay **DRAFT**.

## 6. Limitations — part of any grant

| # | Limitation |
|---|---|
| **L-1** | **The row was inserted with SQL as the owner, not through the acceptance path.** This run therefore proves display, isolation and freshness — **not** that a real envelope would be accepted: that is 3.4-L's evidence, and `OBSERVED_INGEST` was deliberately off here |
| **L-2** | **A pre-3.5-L client faults** on a per-value profile rather than showing a wrong number; both halves must deploy together (**D-16**) |
| **L-3** | **The refresh is a one-minute poll**, not an event. A value stored between passes appears up to a minute later |
| **L-4** | **A held value is lost on restart** until the next pass; the first snapshot after a restart can show the pair Unavailable for up to one pass |
| **L-5** | **Once the observed family holds a pair, that pair never shows a synthetic value again**, and there is **no withdrawal path**. Past 7 days the row reads **Unavailable indefinitely** — reachable **11 December 2026** for the captured rate on an instance left running with the flag on. Deliberate: a silent flip from REAL to SIMULATED would be a false provenance statement |
| **L-6** | **Monitoring cannot see a real value age.** The AD-8 §7.1 surface reports the **synthetic** store's age and freshness for every pair, under `source_id: synthetic.fx`. Changing that is an **AD-2 / AD-8 contract change, not authorized** |
| **L-7** | **The reader's counters are not surfaced**; a persistently failing pass leaves one rate-limited `warn` line every 30 s and no counter |
| **L-8** | **The once-a-minute query is an unindexed scan** of the observed view; adding an index is a **schema change, not authorized** |
| **L-9** | **A second real source is refused, not supported**: `profileFor` throws for an unknown source and the value is withheld |
| **L-10** | **The `e2e` observed spec is not in any CI workflow.** It needs a stack with roles and the observed reader, which no workflow builds; it is run by `infra/scripts/observed_dashboard_stack.sh` on a developer machine |
| **L-11** | **Retention is unenforced** for every table |
| **L-12** | **D-20 is NOT satisfied** and no independent approval is claimed (**D-26**). The suites and the live probes are a mechanical check, and **a mechanical check is not human review** |

## 7. What a grant would and would not mean

It would mean: the observed path is connected to the private dashboard, with
provenance from the envelope, freshness from the source's own profile, and
isolation enforced by privilege — demonstrated live.

It would **not** mean: any gate passes; any real network fault has been
exercised; any capacity is known; PPO is activated; retention exists; or the
work is deployed. **There is no PR, no `main` merge and no deployment.**

## 8. The decision

| Ref | Decision | State |
|---|---|---|
| **X-1** | **3.5-L is REACHED**, strictly within §1 to §4's evidence and subject to §5's non-claims and §6's limitations L-1 to L-12 | ☐ **not decided** |
| **X-2** | `infra/compose.observed-test.yaml`, `infra/scripts/observed_dashboard_stack.sh` and `e2e/p3/observedDashboard.spec.ts` are ratified as test-only artefacts of this milestone | ☐ **not decided** |

Until **X-1** is decided by the owner, this record evidences a milestone that
is **in progress**.
