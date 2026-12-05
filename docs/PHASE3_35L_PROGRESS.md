# Phase 3.5-L progress — IMPLEMENTED, NOT EXITED

**Status: `[IN PROGRESS — 3.5-L is NOT reached]`. v1.0, 6 December 2026.**
Branch `feature/phase3-target-b`. Authorized by
`docs/PHASE3_35L_AUTHORIZATION.md` v1.0. Prepared under **D-26**: **no
independent human review exists, and D-20 is NOT satisfied.**

**Gates 1, 2 and 4 remain CLOSED. Gate 3 is APPROVED, and has been since 5
December 2026, for exactly one source** — `ecb.fx.reference`, EUR/USD,
`fx_rate`, `scheduled`, `real` (`docs/PHASE3_GATE3_APPROVAL.md`), which is what
makes the value this milestone displays admissible at all.

*(Correction: v1.0 of this record said "all four capability gates remain
CLOSED". That was wrong. Gate 3 is not closed, and writing that it was would
have implied the displayed value had no gate behind it. 3.5-L **passes no
gate** and **widens Gate 3 by nothing**: the approved source list is still one
entry, in code, and a second real source would need its own Gate 3 decision.)*

**No provider request was made by
anything in this milestone.** An exit needs the owner's grant on an exit
record; this document is the evidence it would be granted on.

## 1. What was built

| Slice | State | Where |
|---|---|---|
| **S1** observed latest-state reader | **DONE** | `services/backend/src/observations/observedLatest.ts` |
| **S2** per-value freshness profile | **DONE** | `freshness.ts` (`evaluateValue`); `streamHub.ts` keeps the §3.1 delivery sample to this pipeline's own events |
| **S3** precedence and isolation | **DONE** | `service.ts` (the hub's `lookup`) |
| **S4** the client uses a value's own profile | **DONE** | `services/web/src/features/observations/{validate,freshness,types,observationController}.ts` |
| **S5** `OBSERVED_DASHBOARD`, off by default | **DONE** | `config/config.ts`, `server.ts` |

**No privilege, role, schema, migration, trigger or view change was made**, and
no SQL file was touched. The reader uses the `GRANT SELECT ON
"ObservationEventObserved"` that `infra/scripts/db-roles.sql` line 204 already
holds, and `verify-db-roles.mjs` is unchanged.

## 2. Measured evidence

Commands run from the repository root on 6 December 2026, Node 20:

```powershell
cd services\backend ; node scripts\run-tests.mjs ; cd ..\..
cd services\web ; npm test ; cd ..\..
```

* **Backend: 2388 pass, 0 fail.** The 14 new tests are
  `test/unit/observedDashboard.test.ts`; 4 more are in `config.test.ts`.
  **The integration pass was SKIPPED — `DATABASE_URL` is unset** (§4, L-6).
* **Web: the whole suite is 1 831 pass, 4 fail over 1 835 tests**, measured on
  the complete `npm test`. **The same tree's baseline, with this work stashed,
  is 1 833 pass, 2 fail over 1 835** — the two `controller.test.ts`
  131,072-byte malformed-UTF-8 cases, which fail **without** this change too.
  The extra two failures of the first run were **timeouts in
  `signIn.test.tsx` and `newTransactionLive.test.tsx`**, neither of which
  touches observation code, and both passed on the baseline run and on a
  re-run; this machine is slow enough that the suite's own timeouts are
  intermittent. **Counts to use: 1 835 tests, 2 reproducible pre-existing
  failures, no failure attributable to this work.** The narrower
  `npm test -- test/observations` run is **476 pass, 1 fail** of 477, the one
  failure again a `controller.test.ts` UTF-8 case. The 7 new tests are
  `test/observations/valueProfile.test.ts`.

  *(Correction: an earlier version of this record said "the observation suites
  are 475 pass, 2 fail". That was one narrowed run, reported as if it were the
  whole suite, and the flaky timeouts were not separated from the reproducible
  failures. The figures above replace it.)*
* `npx tsc --noEmit` is clean on both halves.
* **The documented pre-push browser acceptance run passed: `python e2e\p3_browser_acceptance.py --flavours on`, "on: passed", 8/8 Chromium tests** against one disposable Compose stack, including the **300 s soak** (one connection, always SIMULATED and fresh, no routing call) and the fresh/stale/unavailable/recovery test. `--soak-seconds` was left at its default 300. That stack runs with the **D-24 defaults**, so it is evidence that **nothing in the default path changed**; it does not exercise `OBSERVED_DASHBOARD=on`.

* **The live verification against PostgreSQL and a real browser passed:
  `bash infra/scripts/observed_dashboard_stack.sh` → `-- 31 passed, 0 failed`,
  `RESULT: OK`**, including the Chromium test (`1 passed`). Measured:
  `age_ms=102987224 freshness=fresh rate=1.0801
  published=2026-12-04T15:00:00.000Z` — 1.19 days, `fresh` on the ECB profile
  and `unavailable` on the synthetic one. The proposed exit record
  `docs/PHASE3_35L_EXIT.md` §3 carries the detail. **L-6 of v1.0 is therefore
  closed**: the reader's statement now runs against a real PostgreSQL 18.6 with
  the migrations and `db-roles.sql` applied, on the observed role.

Each acceptance criterion of §4 of the authorization has at least one test:

| Criterion | Test |
|---|---|
| 1, 10 | "a synthetic value is unchanged and carries no profile field"; "the other three stay synthetic" |
| 2 | `config.test.ts`: refused without the reader and without the stream |
| 3 | "reads the observed view only, and never writes" (asserts the statement names the view, no base table, no `provenanceClass`, and that a write throws) |
| 4 | "holds the captured observation as the current EUR/USD value"; "the observed value takes its pair" |
| 5 | "withholds a row that is not a validated observed value of its own pair"; "an envelope whose subject disagrees with its payload is withheld" |
| 6 | "an older publication never displaces a newer held one (AD-2 R-4)" |
| 7 | "a failed pass keeps the held value and does not throw" |
| 8 | "an observed value is judged against the ECB profile and carries it"; "stays fresh for a day and a half, not six seconds" |
| 9 | "a source with no profile is withheld, never judged against another's" |

## 2.1 What the adversarial review found, and what was done

An adversarial pass was run over the diff on 6 December 2026. **One defect was
real and is fixed in code; two findings are recorded as limitations because
fixing them would change a metric contract that is not authorized.**

| # | Finding | Outcome |
|---|---|---|
| **1** | **The AD-8 §3.1 delivery histogram was poisoned.** `streamHub.recordDelivery` measures `retrieved_at` → the write to the socket, using the hub's `lookup` — which now answers with the observed event for its pair. The synthetic poller still publishes an `update` for EUR/USD, so every such frame recorded a **published rate's age, hours or days**, into `observation_delivery_latency_ms`: exit criterion 9's own §3.1 evidence, and enough to hold alerts **L-1** and **L-2** permanently true. It would not have failed a test | **FIXED**: the sample is skipped unless the value's `source_id` is this pipeline's. Regression test: "an observed value contributes no delivery sample" |
| **2** | The metrics surface's `observation_value_age_ms` / `observation_freshness_state` still report the **synthetic** store's state for a pair the dashboard shows as real, under the fixed `source_id: synthetic.fx` label | **Recorded as L-11, not changed.** The surface describes the synthetic pipeline and is labelled as such, so the figure is consistent with its label; the blind spot is real and disclosed |
| **3** | Observed precedence is a one-way door, and the pair can go permanently Unavailable | Already **L-8**, now with the date it becomes reachable |
| **4** | The reader's counters and failures are not surfaced anywhere | **Recorded as L-12** |
| **5** | The once-a-minute query is an unindexed scan of the observed view | **Recorded as L-13.** Adding an index is a schema change and is **not authorized** |

Cleared by the same pass, each checked against the source: no SQL
interpolation (the view name is a module constant); SELECT-only on a connection
that exists only with the reader URL; the flag cannot be enabled implicitly; a
hostile per-value profile can only widen thresholds and the client faults
rather than falling back; `eventIsShowable` still pins `real` → `scheduled` →
`ecb.fx.reference`; the two families never share a map; the timer is `unref`'d
and stopped on shutdown; a failing pass cannot take the process down; no
provider request exists on this path.

## 3. Non-claims

* **No real network fault has been exercised.** The live-transport set — TLS
  handshake failure, DNS failure, socket reset, redirect following, **A-9 T-5
  egress** — stays outstanding, as it has since 3.3-L **N-1**.
* **No capacity or latency evidence** for this path: nothing here was timed or
  loaded, and **official exit criterion 9's evidence is 3.7-S's**, not
  re-established.
* **This is a display path only.** It admits nothing, stores nothing, and
  writes nothing. `OBSERVED_INGEST` is unchanged and off by default.
* **`fx_rate` quarantine release stays `[OPEN]`** (**AD-12 §6.2**). A
  non-`validated` real envelope is withheld here as it is everywhere else, and
  there is still no release workflow and no second-reviewer rule.
* **AD11-D5 is still closed for `ObservationEvent` only.** Every other table
  is held apart by query and a CHECK constraint, not by privilege.
* **Gate 1 is CLOSED**, so `ppoProjected` stays **disabled**; the OpenAPI files
  stay **DRAFT**.

## 4. Limitations

| # | Limitation |
|---|---|
| **L-1** | **A pre-3.5-L client faults on the per-value profile** rather than showing a wrong number: it recomputes against the stream profile and treats the disagreement as a protocol fault. Both halves ship together (**D-16**); accepted with the grant (authorization §5) |
| **L-2** | **No real value has yet been displayed in a browser.** The precedence, labelling and freshness are proved by tests on both halves; no end-to-end browser run against a live database was performed |
| **L-3** | **The refresh is a one-minute poll**, not an event. A value stored between passes appears up to a minute later. ECB publishes once a working day, so this is far inside the source's own cadence — but it is a poll, not a subscription |
| **L-4** | **A value held in memory is lost on restart** until the next pass. It is re-read from the store, so nothing is permanently lost, but the first snapshot after a restart can show the pair Unavailable for up to one pass |
| **L-5** | **The second real source problem is refused, not solved.** `profileFor` throws for an unknown source and the value is withheld; a second source needs its own profile and its own approval |
| **L-6** | **The Node integration pass was not run locally** (`DATABASE_URL` unset, so `test/integration/` was skipped, `observedStorage.test.ts` included). **CI's `phase3-observations` ran it and passed on `18ffd37`**, and the new reader's statement is now proved against a real PostgreSQL by `infra/scripts/observed_dashboard_stack.sh`, so what remains is only that the Node integration suite itself was not run on this machine |
| **L-7** | **The stream-level source indicator still describes the synthetic poller only.** Every message declares `source: { source_id: "synthetic.fx", status }`, and the panel's header and its outage notice come from that, so an observed value's own availability is **not** reflected there — only in its row, from its own envelope. Consistent with **3.3-L N-5**: AD-9 still has no display state for "closed, not failing" |
| **L-8** | **Once the observed family holds a pair, that pair never shows a synthetic value again** in that process, and there is **no withdrawal path**: nothing removes an event from the map. After `ECB_PROFILE.unavailable_after_ms` (7 days) the held value evaluates to Unavailable and the `??` still never falls through, so the row reads **Unavailable indefinitely** while the other three stream normally. With the single captured rate (`source_timestamp` 2026-12-04T15:00:00Z) that is reachable on **11 December 2026** on any instance left running with the flag on. It is deliberate — a silent flip from REAL to SIMULATED on one row would be a false provenance statement — and it is recorded rather than discovered later |
| **L-9** | **Retention is unenforced** for every table, and no role gained a deletion privilege |
| **L-11** | **Monitoring cannot see a real value age.** The AD-8 §7.1 surface reports the **synthetic** store's age and freshness for every pair, under `source_id: synthetic.fx`, so a displayed real value that has aged into `stale` or `unavailable` on its own profile is invisible to the alerts — including §7.3's "fraction fresh". Changing what those metrics mean is an **AD-2 / AD-8 contract change and is not authorized** |
| **L-12** | **The reader's counters are not surfaced.** `counters()` is exported and read by tests only; a persistently failing pass leaves the panel showing the synthetic value with one rate-limited `warn` line every 30 s, no counter and no readiness effect |
| **L-13** | **The once-a-minute query is an unindexed scan** of the observed view: `ObservationEvent`'s indexes do not cover `("subject", "sourceTimestamp")`. Harmless at this volume — the table holds one real row — and adding an index is a **schema change, not authorized** |
| **L-14** | **D-20 is NOT satisfied** and no independent approval is claimed (**D-26**). The suites are a mechanical check, and **a mechanical check is not human review** |
