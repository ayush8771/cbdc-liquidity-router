# Phase 3.4-S2 — bounded authorization (normalization, late events, publication)

**Status: v1.0, 3 December 2026 — AUTHORIZED by the project owner** for the bounded scope in §2
with the acceptance criteria in §3, on branch `feature/phase3-target-b`. Granted under **D-26**
(solo governance: no independent human review). It continues `docs/PHASE3_34S1_AUTHORIZATION.md`
— recorded as `docs/PHASE3_34S_AUTHORIZATION.md` — which covered durable acceptance, event-identity
idempotency and gap-safe replay only.

**Boundaries carried forward unchanged.** Private development environment only (D-16),
**synthetic-only**: no provider, credential, transport, egress, network or site. `usage:
display_only` stays on every envelope, the **D-24 generator stays the service default**, no
registry record selects the A-4 adapter, `ppoProjected` stays disabled, the OpenAPI files stay
DRAFT. **All four capability gates remain CLOSED** (D-18). This slice passes no gate, starts no
other milestone, asks for no new independent review, and is **not** the 3.4-S exit.

**No migration.** The 3.4-S1 P-2 migration is the only authorized exception to **E-12** and
nothing here adds, alters or drops a table, column, index, role, grant, trigger or function. The
consequence is recorded in §2.5: provenance is read from the stored envelope, not from a column.

---

## 1. What this is, and what it is not

`docs/PHASE3_SCOPE.md` §7.1 scopes milestone 3.4 as "validation, normalization, duplicates, late
events, idempotency, replay, downstream publication", with the synthetic exit *"replay and fault
handling shown with synthetic events, observed and simulated state kept distinct"*. 3.4-S1 took
replay and idempotency. **This slice takes the rest of the implementation**: normalization, late
and corrected events, integration with the S1 replay reader, downstream publication, a
subscribing consumer, and provenance separation.

**It is not the 3.4-S exit.** The exit needs its own evidence record and its own owner grant
(§6). Naming it 3.4-S2 follows the 3.2-S1 and 3.4-S1 precedent so no exit is implied by this
slice passing.

**It does not choose AD-3's transport mechanism.** H-1 to H-6 stay open; see §4.

## 2. Implementation scope

### 2.1 Normalization

One function from a validated AD-4 envelope to the storage shape `NewObservationEvent` that
3.4-S1 defined. It **reuses** `envelope.ts`'s validator (the existing first trust boundary) and
`canonical.ts`'s `payloadSha256`, and adds no second validator and no schema library. It is
**pure**: no clock, no network, no I/O, and it **never repairs or rewrites** an event — the
verdict stays accept or reject, as AD-4 §6 requires. `subject` is the allowlisted pair key,
`sourceId` the envelope's `source.source_id`, `payloadHash` the envelope's own verified
`payload_sha256`, so the storage hash and the envelope hash cannot diverge.

### 2.2 Late-event handling (AD-2 §6, R-5)

Lateness is decided against the subject's current value by `source_timestamp` only, and is
**never** a rejection (AD-2 §6, last row). Buckets, counted per AD-2 **R-17**: `le_1m`, `le_1h`,
`le_24h`. A late event inside the **24 h late-tracking horizon** is **stored and never becomes
current**. Beyond the horizon it is **not stored** and counted `late_outside_retention`: AD-2
§6's "eligible late history" row stores such an event only if the source's Gate 3 terms permit
history for that period, and **no source in this slice has a Gate 3 record** (D-17), so the
refusal is the only available answer. It is a retention-and-permission refusal, not a validation
rejection, and is counted separately from rejections.

**Corrections** (AD-4 §8.1, AD-2 §6 row 3): an event carrying `supersedes` is stored; the
superseded event is **kept unchanged** and is **never current again**; the correction becomes
current **only if** it is the subject's newest by `source_timestamp` (R-4). `supersedes` is
never inferred from a differing value (AD5-Q10 stays open and is not decided here).

### 2.3 Integration with the S1 replay reader

Normalized events are persisted with 3.4-S1's `persistEvent` (idempotent by `event_id`, AD-3
H-2(a), both conflict rules per path under **P-4**) and read back by 3.4-S1's replay reader
unchanged. **No change to `replayStore.ts`'s mechanism**, ordering, window semantics or cursor
guards is in scope.

### 2.4 Downstream publication and a subscribing consumer

An **in-process** publisher that runs replay passes, delivers each window to its subscribers and
advances the cursor **only after every subscriber reports the window durable** — the gap-safe
ordering 3.4-S1 §2 requires. If a subscriber fails or throws, the cursor is **not** advanced and
the window is redelivered on the next pass: at-least-once with an idempotent effect, never
exactly-once (3.4-S1 §10.4). Browsers still never replay (AD-2 **R-10**).

One reference subscribing consumer: idempotent by `event_id`, holding a current value per subject
decided by `source_timestamp` — **not** by replay order (R-4; 3.4-S1 A8).

**No transport.** Publication is a function call inside one process. There is no socket, broker,
HTTP hop, credential or egress, and **nothing in this slice is wired into the running service**:
the D-24 observation path stays in memory and unchanged, and the publisher is exercised only by
its tests.

### 2.5 Provenance separation (AD-2 R-14, AD-4 §3.2)

A subscriber declares the provenance classes it accepts. An **observed-only** subscriber receives
**zero** synthetic events and a synthetic-only subscriber zero observed ones; the two never share
a current-value map, so observed and simulated state is kept distinct at the consumer as well as
in the envelope. Counters are kept per class.

Because **no migration is authorized** (above), provenance is read from the stored envelope's
`provenance_class` and the filter runs in the publisher, not in SQL. The limit is recorded in
code: with no indexed column, an observed-only subscriber still reads synthetic rows from the
database before discarding them. That is correct but not selective, and it is the upgrade path
when a migration is next authorized.
`shortcut: provenance filtered in the publisher, not in SQL, because no column may be added; add an indexed provenance column when a migration is authorized.`

### 2.6 Out of scope, and still unauthorized

Any migration or privilege change; any transport, broker, socket or HTTP publication; the
ingestion-to-backend durable handoff (§4); wiring any of this into the D-24 service path or a
route; quarantine storage and review (AD-11, AD-12); AD-5's semantic deduplication keys; the
observed side of a real provider; load or capacity measurement (**AD-8 §6.2.1**'s escalation and
exit criterion 9 are untouched); the **3.4-S exit record** (§6).

## 3. Acceptance criteria

| # | Test |
|---|---|
| B1 | Normalization of a valid envelope yields the storage shape with `subject`, `sourceId`, the envelope's own `payload_sha256` as `payloadHash` and its `source_timestamp`; everything `envelope.ts` rejects is rejected with the same reason, and nothing is repaired |
| B2 | Normalization is pure: no clock reading reaches any stored or envelope timestamp (the A5 property, at this layer) |
| B3 | Late arrivals are stored, never become current, and are counted in the `le_1m`, `le_1h`, `le_24h` buckets; lateness alone never rejects |
| B4 | A late event beyond the 24 h horizon is **not stored** and is counted `late_outside_retention`, separately from rejections — on the injected clock, never by waiting |
| B5 | A correction (`supersedes`) is stored, the superseded event is unchanged and never current again, and the correction is current only if it is the newest by `source_timestamp` |
| B6 | Normalized events persisted through `persistEvent` are read back by the S1 reader gap-safely, in `(commitXid, seq)` order, with the mechanism unchanged |
| B7 | The publisher advances the cursor only after every subscriber reports the window durable; a failing subscriber leaves the cursor where it was and the window is redelivered — no row is lost, and the second delivery has no second effect |
| B8 | The consumer is idempotent by `event_id`; its current value follows `source_timestamp`, not replay order |
| B9 | An observed-only subscriber receives zero synthetic events and a synthetic-only subscriber zero observed ones (R-14); their current-value state is separate; counters are per class |
| B10 | Publication load leaves routing-side responses, the inference requests behind them and the Phase 2 row counts identical (AD-6 T-1, T-2; the A7 property for this path), and the D-24 default path is unchanged |

All run on synthetic data in the existing suites. The database-backed criteria skip when
`DATABASE_URL` is unset, like the other integration suites. No network.

## 4. The owner mechanism decision this slice reports and does not take

**AD-3 H-1 (handoff position) remains an open owner decision, and it blocks one thing only: the
durable ingestion-to-backend transport.** AD-3 v0.3 H-1 and AD-2 **R-7** record that the D-24
`GET /v1/latest` returns only the latest event per pair and **cannot carry a position or an
acknowledgement**, so a **new, versioned ingestion interface** would be required, and whether
ingestion may hold a durable spool at all conflicts with its no-volume, read-only posture (AD-1
§3.6). AD-2 **X-8** leaves the interface, its version and its acknowledgement semantics open.

**The specific decision needed, before any code touches that transport:** adopt H-1 with a
**durable spool inside ingestion** (which changes AD-1 §3.6's isolation and needs its own
approval), or adopt H-1 with an **accepted, counted loss window** on an in-memory buffer (AD-2
§7 L-1 to L-3), or name another mechanism. Until then the loss window before acceptance stays
open and **no claim of no-loss from the source is available** — only from the acceptance point
onward, which is what 3.4-S1 proved.

**This slice is unaffected and proceeds**, because its publication is **in-process and downstream
of the acceptance point**: the transport H-1 governs is upstream of it. H-2 to H-6 are likewise
untouched — H-2(a) is implemented as 3.4-S1 did it, H-3's sequence is unchanged, H-4's window is
unchanged, H-5 holds (persist before any delivery), and H-6's separation is exactly §2.5 and B10.

## 5. Not start blockers

E-3's T6 instrumentation and exit criterion 9; N-1, N-4, B-4; AD10-D8 (TLS); AD-12 §3.3 load
modes; AD5-Q6; AD5-Q10; E-1 to E-14 generally; the unresolved independent reviews of five
approved documents (P-10, and D-26 means no new review is possible); every live-transport item —
TLS, DNS, socket reset, redirect following, A-9 T-5 egress; AD-3's mechanism choice H-1 to H-6
(§4); 3.3-L and Gate 3. Manual observations stay **DISABLED** under D-26; a waiver is never
independent confirmation.

## 6. What would remain for the 3.4-S exit

The exit is **not claimed by this slice**. After it, what remains is: an **end-to-end synthetic
run** from generated envelope through normalization, acceptance, replay and publication to a
subscribing consumer, with replay and fault handling shown together and observed and simulated
state demonstrably distinct; the fault cases of AD-2 §7 **F-1 to F-4** exercised against that
path; the counters of **R-17** shown to move on each; and an evidence record with the owner's
grant. Live-transport faults stay out of it — A-4's faults are in-process and simulated, as
`docs/PHASE3_33S_EXIT.md` records — so the exit, if granted, is a **synthetic** exit and passes
no gate.

---

## 7. Implementation record (3 December 2026)

**Implemented on `feature/phase3-target-b` and complete for this sub-slice.**

| What | Where |
|---|---|
| Normalization | `services/backend/src/observations/normalize.ts` |
| Acceptance: late buckets, the horizon refusal, corrections | `services/backend/src/observations/acceptance.ts` |
| In-process publication and the reference subscribing consumer | `services/backend/src/observations/publisher.ts` |
| B1, B2 | `services/backend/test/unit/observationNormalize.test.ts` |
| B3 to B10 | `services/backend/test/integration/observationPublication.test.ts` |
| AD-6 B-3 inventory extended | `services/backend/test/unit/observationIsolation.test.ts` |

**No migration, no schema change, no role, grant, trigger or function.** `replayStore.ts` is
unchanged, and so is every Phase 2 and D-24 file apart from the test inventory and the test
runner.

**Measured.** `npm test` in `services/backend`, Node 20, against **PostgreSQL 18.6** in a
throwaway container database created for the run and removed afterwards (the project's dev stack
was not used): **2138 unit tests and 19 integration tests pass, 0 failed**. With `DATABASE_URL`
unset the unit pass alone passes and the integration pass is skipped, as before.
`npx tsc -p tsconfig.json --noEmit` is clean. No Python suite was run: no Python changed.

**One infrastructure fix was needed.** The integration files share one database and truncate each
other's observation tables when the runner executes them in parallel, which made 3.4-S1's A8
ordering assertion fail intermittently once a second database-backed suite existed. `scripts/
run-tests.mjs` now runs `test/integration/` in a second **serial** pass. This is a test-harness
change; no product behaviour depends on it.

**Three claims that the implementation settled, rather than the design:**

1. **The horizon refusal must precede the write**, not follow it, or a refused event is stored and
   then disowned. `accept()` classifies before calling `persistEvent`, so `late_outside_retention`
   leaves the store untouched (B4 asserts the row count).
2. **A superseded event loses current status immediately**, even when the correction that
   supersedes it is itself older than the current value and therefore late. Deferring that to
   "the correction becomes current" would leave a corrected value live (B5).
3. **Provenance separation could not be tested through normalization.** `envelope.ts` accepts
   only `provenance_class: "synthetic"` in this slice, so B9 stores an observed-labelled row
   directly and exercises the publisher's filter, which is where the separation actually lives.
   The test says so in a comment rather than implying a path that does not exist.

**Not wired in.** The D-24 observation path remains in-memory and unchanged, the generator stays
the service default, no registry record selects anything, no route, stream or service composes
these modules, and `ppoProjected` stays disabled. They are exercised only by their tests.
**Nothing here passes a gate.**

**3.4-S is NOT claimed.** §6's end-to-end run, the §7 **F-1 to F-4** fault cases against that
path, the **R-17** counter evidence and an owner-granted exit record are all outstanding.
