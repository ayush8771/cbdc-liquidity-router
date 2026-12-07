# Phase 3.4-S1 — bounded authorization (replay sub-slice)

**Status: v1.0, 3 December 2026 — APPROVED AND AUTHORIZED by the project owner**, on this
branch, for the bounded scope in §3 with the acceptance tests in §4, **subject to the four
corrections in §10, which are normative and override any earlier wording in this document**.
The owner approved **§8 items 1 to 7** and authorized **only** the bounded P-2 migration of §3
item 1 as an exception to **E-12**. Granted under **D-26**: no independent human review. Branch `feature/phase3-target-b`. Prepared under **D-26** (solo governance: no
independent human review) on the approved **AD-2** and **AD-3** documents and the granted
**3.3-S synthetic exit** (`docs/PHASE3_33S_EXIT.md`).

**v0.2 applies the PostgreSQL verification in §9**, which **falsified two claims of v0.1**: the
column type and the per-subject ordering guarantee. The mechanism is corrected, not replaced.

**Boundaries carried forward unchanged.** Private development environment only (D-16),
**synthetic-only**: no provider, credential, transport, egress, network or site. `usage:
display_only` stays on every envelope, the **D-24 generator stays the service default**, no
registry record selects the A-4 adapter, `ppoProjected` stays disabled, the OpenAPI files stay
DRAFT. **All four capability gates remain CLOSED** (D-18). This request passes no gate, starts
no other milestone, and asks for **no new independent reviews**.

---

## 1. What this is, and what it is not

**It is a bounded sub-slice, not the whole of 3.4-S.** `docs/PHASE3_SCOPE.md` §7.1 scopes
milestone 3.4 as "validation, normalization, duplicates, late events, idempotency, replay,
downstream publication", with the synthetic exit *"replay and fault handling shown with
synthetic events, observed and simulated state kept distinct"*. This request covers **durable
acceptance, event-identity idempotency and gap-safe consumer replay** only — the part that
AD2-D8 = AD11-D14 was deferred into (package D-2).

**Not in this request, and still unauthorized 3.4-S work:** normalization, the late-event
buckets and the late-tracking horizon (AD-2 §6), downstream publication, the observed/simulated
distinctness demonstration, and the 3.4-S exit itself. A separate authorization closes those.
Naming it **3.4-S1** follows the 3.2-S1 precedent so the milestone exit is not implied by this
slice passing.

It does **not** choose AD-3's transport mechanism (H-1 to H-6 stay open) and does not make
AD5-Q7's delivery semantics final.

## 2. Recommended gap-safe replay mechanism (corrected)

Of AD-2 §5.3's four candidates, the **in-flight transaction snapshot** is still the
recommendation: it alone needs no write serialization (AD-2 R-1, R-3) and no proven bound on
write duration. Two corrections from §9.

**Storage (AD-11 P-2).** Add one column, **typed `xid8`, not `bigint`**:
`commit_xid xid8 NOT NULL DEFAULT pg_current_xact_id()`. `pg_current_xact_id()` and
`pg_snapshot_xmin()` both return `xid8`; a `bigint` column rejects the default outright and
`xid8` has **no cast to `bigint`** (§9.1). `xid8` is epoch-extended and 64-bit, so there is no
wraparound horizon to manage. B-tree indexing and `<` comparison work normally. Both columns are
storage attributes; **no envelope field changes** (AD-4 untouched, `event_id` derivation and C-1
intact).

**Replay order is `(commit_xid, seq)`, not `seq`.** AD-3 **H-3**'s `bigserial` stays, but **only
as the tiebreak within one transaction**, where `nextval` order is insert order. It must **not**
be the replay order on its own: a sequence value is reserved before the inserting transaction is
assigned an XID, so a writer that reserves a sequence early, or writes elsewhere first, can hold
a **lower sequence with a higher XID**. §9.3 reproduces exactly that — row `seq=4` carries
`commit_xid=960` while `seq=5` carries `959` — and the higher-sequence row was deliverable while
the lower one did not yet exist. Ordering by `seq` across passes is therefore **not** achievable
by any watermark; ordering by `(commit_xid, seq)` is, by construction.

**Replay read.** Each pass computes `safe_xid = pg_snapshot_xmin(pg_current_snapshot())` and
delivers exactly the rows with `commit_xid >= position AND commit_xid < safe_xid`, ordered by
`(subject, commit_xid, seq)`; then it stores `position = safe_xid`. **The consumer position is
the watermark XID** — a scalar, not a sequence value and not a set.

**Why no row is skipped, verified in §9.2.** `xmin` is the oldest XID still in flight, so no row
of an uncommitted transaction can satisfy `commit_xid < safe_xid`. In AD-2 §5.3's failure case —
A takes the lower sequence, B the higher, B commits first — A's open transaction pins `xmin` at
or below A's XID, so **B is withheld even though it is committed**; when A commits, `xmin`
advances past both and both are delivered in the same pass. Measured: B withheld
(`deliverable = f`) while A ran, both delivered after. `xmin` is non-decreasing, because a new
transaction always takes a higher XID than any already running, so the delivered XID intervals
are closed, contiguous and monotone, and no row is read past while a lower XID is uncommitted.
Replay latency is bounded by the longest in-flight write transaction, not by a guessed constant.

**Delivery is at-least-once plus idempotence, not exactly-once on the wire (§9.4).** A crash
between delivering a window and persisting `position` redelivers that whole window on restart;
no mechanism in this family avoids it, because delivery and the position write are not one
atomic act across the process boundary. The claim this slice can support, and the only one it
will make:

- the position is persisted **only after** the window is durable downstream, so **no row is
  lost** (gap-safety), and
- every row carries `event_id`, and persistence is idempotent by it (AD-3 **H-2(a)**), so a
  redelivered window has **no second effect** — *effectively once*.
- An in-process consumer that writes to the same database may advance `position` **in its own
  transaction**, which is genuinely exactly-once for that consumer only.

**AD-2 R-9's "exactly once" must be read as effectively-once in this sense, in writing, before
code is written.** It is listed as a blocker in §5, not assumed here.

**Known limit, to be recorded in code:** `xmin` is **global**, so a long-running unrelated
transaction (a Phase 2 session, an idle-in-transaction backend, a prepared transaction) stalls
replay. 3.4-S1 mitigates rather than solves: `statement_timeout` and
`idle_in_transaction_session_timeout` on the observation role, plus a **watermark-stall counter
and age metric**. Upgrade path, out of scope: derive the watermark from
`pg_stat_activity.backend_xmin` restricted to observation-writer backends.
`shortcut: global xmin stalls replay behind unrelated long transactions; narrow to observation-writer backend_xmin if the stall metric fires.`

## 3. Implementation scope

1. The P-2 migration: `commit_xid xid8`, the `(commit_xid, seq)` index, and the durable
   consumer-position table (AD-11 §3 **P-9**) holding an `xid8` watermark, under the AD-11 §9
   roles. **Privileges-first, triggers-additive**, per AD11-D2.
2. The replay reader: position load, watermark pass, `(subject, commit_xid, seq)` ordering,
   position commit after downstream durability, and the "outside window" answer when the
   position predates P-2 retention (AD-2 R-9, AD-11 §8).
3. Idempotent persistence by `event_id` (AD-3 **H-2(a)**), independent of any in-memory
   `dedup_window` (closes X-5 in implementation).
4. Watermark-stall and replay-lag counters; the role timeouts above.
5. **Browsers still never replay** (AD-2 R-10): one snapshot per (re)connection, unchanged.

## 4. Acceptance tests

| # | Test | Source |
|---|---|---|
| A1 | **Concurrent-writer fixture**: lower sequence commits last, consumer replaying throughout; both rows delivered, each once in that pass, in `(commit_xid, seq)` order; a skip fails the test | AD-2 **§5.3**, the approved acceptance |
| A1b | **Sequence/XID inversion fixture** (§9.3): a row with the lower `seq` and the higher `commit_xid`; delivered, never skipped, and the ordering assertion is on `(commit_xid, seq)` — a test asserting `seq` order must fail | §9.3 |
| A2 | Consumer stopped inside the 24 h window: no gap, **no row withheld permanently**; stopped 25 h: explicit "outside window", then resync — both on the injected clock, never by waiting | AD-2 **R-9**, §5.4 |
| A3 | Redelivery of the same `event_id` is a no-op; same id with different immutable content is **rejected and counted**, first kept. **Written twice, once per path** (§7) | AD-3 **H-2(a)**, AD-4 §2 |
| A3b | **Crash between delivery and position persistence**: the window is redelivered on restart and the consumer's state is unchanged by the second delivery; no row is lost | §2, §9.4 |
| A4 | Retention boundary: a position older than P-2's retention reports "outside window", synthetic P-2 at 30 days | AD-11 §8, AD2-D2 |
| A5 | Injected clock is **not** the source of any envelope timestamp; `event_id` derivation unchanged | AD-2 §5.4, AD-12 v0.3 §3 |
| A6 | Watermark stall is **detected and counted**, not silently absorbed; an idle-in-transaction backend reproduces it | §2 limit |
| A7 | AD-6 non-interference **T-1, T-2**: observation replay load does not affect routing or Phase 2 records | AD-3 **H-7**, AD-6 |
| A8 | Current value is still decided by `source_timestamp` under the out-of-order and tie fixtures — replay order and current-value order are **separate** | AD-2 **R-4**, AD-4 §5 |

All run on synthetic data in the existing suites, with no network.

## 5. Actual start blockers (before any code)

| Blocker | Why it blocks |
|---|---|
| **This authorization**, with scope, exclusions and acceptance criteria approved | Every bounded slice so far needed one (D-24, 3.3-A, 3.3-S, 3.2-S1) |
| **AD2-D8 = AD11-D14 mechanism decided** | Both records say "open — no recommendation"; §2 is a recommendation, not a decision |
| **Migration authorized** | **E-12**: AD-11's schema, roles, grants, triggers and definer functions are all **proposals**; no migration or privilege change is authorized |
| **One minor revision each to AD-2 (R-4, R-9) and AD-11 (§3, §4)** | Three points of approved text are wrong for this mechanism: the position is a **watermark XID**, not a committed sequence value; the replay order is **`(commit_xid, seq)`**, and R-4's "no sequence value skipped" is unachievable as literally written (§9.3); and R-9's "exactly once" is **effectively-once** (§9.4). The mechanism must not be smuggled in against unrevised text |

Already satisfied, and **not** blockers: **D-22**'s component-view condition (AD-1 Part 2 v0.7
approved, 33A §135); **AD-2 and AD-3 approved as documents**; the **3.3-S exit**; **AD8-Q4** and
**AD8-Q8**.

## 6. Not start blockers

**Inside this sub-slice:** the migration's mechanics, the reader, the stall metric, the ten
tests above.

**3.4-S work outside it:** normalization, late events, downstream publication, the
observed/simulated distinctness demonstration, the 3.4-S exit (§1).

**Later gate or exit requirements:** **E-3** T6 render instrumentation and therefore **exit
criterion 9**, **N-1** and **N-4**; **B-4**; **AD10-D8** TLS (**P-9**: direction decided,
satisfaction is 3.7 work); **AD-12 §3.3 load modes**; **AD5-Q6**; **E-1 to E-14** generally; the
**unresolved independent reviews** of five approved documents (**P-10**, and **D-26** means no
new review is possible); every **live-transport** item — TLS, DNS, socket reset, redirect
following, **A-9 T-5** egress; **AD-3's** mechanism choice H-1 to H-6; **3.3-L** and **Gate 3**.
Manual observations stay **DISABLED** under D-26; a waiver is never independent confirmation.

## 7. AD5-Q11(b) reconciled with approved P-4

**Q11(b) is answered and is not an open item here.** The 3.3-A record deferred it *"until AD-7 or
a slice revision next opens AD-1 §3.4"*; the 3.1 package opened AD-7, which made it due, and the
owner decided it on **3 December 2026** as **P-4**: *neither narrow the general payload-hash
conflict rule nor widen the slice's `event_id`-inequality rule — **keep both rules, per path**,
as Q11(a) resolved; **AD-1 §3.4 is not reopened** and no approved text changes.*

Consequence for this slice: AD-3 **H-2(a)**'s conflict comparison is **per path** — the
registry-selected adapter path keeps `event_id`-inequality, the D-24 generator path keeps the
general rule — so **test A3 is written twice, once per path**, and neither rule is unified away.
`docs/PHASE3_33S_EXIT.md` §6's row listing Q11(b) as "**Due** under P-4" was correct when written
and is **superseded by P-4 on the same day**; that signed record is left unedited, and this
section is the correction.

## 8. Owner decisions needed before coding

1. **AD2-D8 = AD11-D14:** adopt §2's XID-watermark mechanism, with `commit_xid xid8`, the
   position as a watermark XID and replay order `(commit_xid, seq)` — or name another §5.3
   candidate.
2. **Accept the delivery semantics of §2:** at-least-once with idempotent effect
   (*effectively-once*), exactly-once only for an in-database consumer that advances the position
   in its own transaction.
3. **Authorize the P-2 migration** in §3 item 1 as a bounded exception to **E-12**,
   privileges-first and triggers-additive. Nothing else in AD-11's schema is requested.
4. **Authorize one minor revision each to AD-2 and AD-11** for the three wording points in §5
   row 4.
5. **Accept §2's global-`xmin` stall limit** with the timeouts and the stall metric, or require
   the `backend_xmin` narrowing now.
6. **Confirm the boundary:** this is **3.4-S1**, not the 3.4-S exit (§1), and it does not choose
   AD-3's transport mechanism or make AD5-Q7 final.
7. **Approve §3's scope, §4's ten acceptance criteria and §6's exclusions.**

Items 1 to 4 are the ones without which no line can be written.

## 9. Verification against real PostgreSQL

Run on **3 December 2026** against the project's running dev container
(`cbdc-router-postgres-1`, **PostgreSQL 18.6**), in a throwaway `xidprobe` database that was
dropped afterwards. **No project schema, data or service was touched**, and this was a design
probe, not implementation.

### 9.1 Type compatibility — v0.1 was wrong

`pg_current_xact_id()` and `pg_snapshot_xmin(pg_current_snapshot())` are both **`xid8`**.
`CREATE TABLE … (commit_xid bigint NOT NULL DEFAULT pg_current_xact_id())` fails with *"column
is of type bigint but default expression is of type xid8"*, and `pg_current_xact_id()::bigint`
fails with *"cannot cast type xid8 to bigint"*. An `xid8` column, a B-tree index on
`(commit_xid, seq)` and `commit_xid < pg_snapshot_xmin(…)` all work. **§2 now specifies `xid8`.**

### 9.2 Concurrent writers, lower sequence committing last — the claim holds

Writer A inserted (`seq=2`, `commit_xid=957`) and stayed open; writer B then inserted and
committed (`seq=3`, `commit_xid=958`). A reader during A's transaction saw `safe_xid = 957` and
B as **not deliverable** — committed, but correctly withheld. After A committed, `safe_xid`
became `959` and **both rows were deliverable, in order**. This is AD-2 §5.3's fixture, and the
watermark passes it.

### 9.3 Sequence reserved before XID assignment — v0.1's ordering claim was wrong

Writer A reserved `nextval = 4`, then waited; writer B inserted and committed as `seq=5`,
`commit_xid=959`; A then inserted `seq=4` and committed, taking `commit_xid=960`. Result: the
**lower sequence carries the higher XID**, and `seq=5` was **deliverable while `seq=4` did not
yet exist**, so a consumer that advanced its position past `959` necessarily receives `seq=4`
afterwards. Nothing is skipped — gap-safety survives — but **per-subject `seq` ordering across
passes is impossible for any watermark scheme**. v0.1 claimed it. §2 now orders by
`(commit_xid, seq)` and §5 requires AD-2 R-4's wording to be revised accordingly; **A1b** is the
regression test.

### 9.4 Crash between delivery and position persistence

Not a database behaviour but a property of the design, and the reason v0.1's "exactly-once" is
withdrawn: delivery and the `position` write are separate acts, so a crash between them
redelivers the window. Persisting the position only after downstream durability makes the
failure a **redelivery, never a loss**; `event_id` idempotency (AD-3 H-2(a)) makes the
redelivery harmless. Stated as **effectively-once** in §2, tested by **A3b**, and §5 requires
R-9's wording to match.

### 9.5 Limits of this verification

One PostgreSQL version (18.6), one host, hand-timed two-session fixtures, no concurrency beyond
two writers, no load, and **no code written**. Subtransactions, prepared transactions, logical
replication and hot standby were **not** probed; prepared transactions pinning `xmin` are
flagged in §2's limit on reasoning, not on evidence.

---

## 10. The four approved corrections (normative)

### 10.1 The 24 h replay window is not the 30-day retention

Two independent bounds, and the implementation keeps them apart:

| | Replay window | Retention |
|---|---|---|
| Value | **24 h** (AD-2 **R-9**; AD2-D2's floor) | **30 days** for synthetic P-2 (AD-11 §8) |
| What it bounds | What a consumer may **rely on** receiving | How long the rows **exist** |
| Enforced by | The replay reader, on `inserted_at` | `cbdc_retention` deletion, not in this slice |
| Invariant | window ≤ retention, always | — |

**Expiry semantics, durable and clock-testable.** A row's age is `now() − inserted_at`, where
`inserted_at` is the **acceptance** time in the row, and `now()` is the reader's **injected
clock** (AD-2 §5.4). A pass is **`outside_window`** on either of two triggers, both read from
stored values: (a) an undelivered row above the consumer's position has
`inserted_at < now() − 24 h`, or (b) the position row's own `updated_at` is itself older than
24 h. Trigger (b) is not redundant — it is the case that survives **retention having deleted the
rows**, where (a) would find nothing and wrongly report the consumer caught up. On either
trigger the consumer is told so and resyncs from current state, and **its position is not
advanced**. A consumer inside the window receives every undelivered row.

**Rows between the window and retention still exist and are still not replayed.** Being inside
retention is not a replay entitlement: the guarantee is the window. That is deliberate, so the
answer never depends on whether a retention job has run yet.

No test waits on wall-clock time: every window and retention boundary case is produced by moving
the injected clock, and the injected clock is **never** the source of an envelope timestamp
(A5).

### 10.2 Snapshot-consistent reads and safe cursor advancement

**One snapshot.** `pg_snapshot_xmin(pg_current_snapshot())` and the row scan run in **one
`REPEATABLE READ` read-only transaction**, so the watermark and the rows it admits come from the
same snapshot. Computing them in separate statements would let a row commit between the two and
be admitted by a watermark that did not account for it.

**No open transaction during delivery.** The read transaction commits before downstream
delivery, so a slow consumer never pins `xmin` and never stalls its own replay.

**Cursor advancement is guarded twice:**

1. **`SELECT … FOR UPDATE NOWAIT` on the position row inside the read transaction.** A second
   concurrent pass for the same consumer does not read a window: it returns `busy`. This guard
   covers the read only — it is released when the read transaction commits, before delivery,
   because holding a transaction open across delivery would pin `xmin` and stall the reader's own
   replay. **A session-level advisory lock is deliberately not used:** the client pools
   connections, so a session lock taken in one query is not reliably held by the next.
2. **A compare-and-set on the position row:** `UPDATE … SET position_xid = $new WHERE
   consumer_id = $id AND position_xid = $expected`. Zero rows updated means another pass moved
   it; the pass reports the conflict and does **not** retry or force the value. **This is the
   guard that carries the correctness**: the cursor can never move backwards or skip a window.

**What this permits, stated rather than hidden:** two passes whose reads do not overlap in time
can deliver the same window twice, and exactly one of them advances the cursor. That is
at-least-once delivery with an idempotent effect (§10.4), which is the approved semantics, not a
defect.

Two consumers with different `consumer_id`s are fully independent and replay concurrently.

### 10.3 AD5-Q7 reconciled with the approved at-least-once decision

AD5-Q7 (delivery semantics) was approved **as provisional**, on the basis that **AD-2 states and
AD-3 chooses**. Both now have. AD-2's R-9 revision states **at-least-once delivery with an
idempotent effect**, and AD-3's implementation choice for this path is the §2 watermark reader.
Therefore:

- **Q7 is resolved for the 3.4-S1 synthetic replay path only**, as at-least-once with
  effectively-once effect through `event_id` idempotency (AD-3 **H-2(a)**);
- **Q7 stays provisional everywhere else** — any live transport, 3.3-L, and AD-3's open
  mechanism choice H-1 to H-6. Resolving it for one path is not resolving the document's
  question;
- nothing in AD-5 is reopened and no approved AD-5 text changes.

### 10.4 Exactly-once wording

**No part of this slice claims exactly-once delivery.** The claim is: **no row is lost**
(gap-safety), **every row is delivered at least once**, and **redelivery has no second effect**
because persistence is idempotent by `event_id` — *effectively once*. A crash between delivering
a window and persisting the position redelivers that window; **A3b** asserts it. The only
genuinely exactly-once case is an in-database consumer that advances the position in its own
transaction, and this slice does not ship one. AD-2 R-9's "exactly once" and AD-11 §4's wording
are revised to match (§5 row 4), and §4's test wording above is corrected in the same sense.

---

## 11. Implementation record (3 December 2026)

**Implemented on `feature/phase3-target-b` and complete for this sub-slice.** Commits:
the approval and the AD-2/AD-11 revisions, the migration and reader, the acceptance tests.

| What | Where |
|---|---|
| Bounded P-2 migration | `services/backend/prisma/migrations/20261203120000_phase34s1_observation_replay/migration.sql` |
| Schema models (`xid8` as `Unsupported`, raw SQL only) | `services/backend/prisma/schema.prisma` |
| Persistence and replay reader | `services/backend/src/observations/replayStore.ts` |
| Acceptance tests | `services/backend/test/integration/observationReplay.test.ts` |
| Drift and boundary guards extended | `test/unit/migration.test.ts`, `test/unit/observationIsolation.test.ts` |

**Measured (corrected 3 December 2026):** the first record claimed "all ten acceptance tests
pass". That count was the nine tests A1, A1b, A2, A3, A3b, A4, A5, A6, A8 plus a cursor-concurrency
test — **A7 had no focused test**. A7 is now written as a focused test of the *replay* path
(`test/integration/observationReplay.test.ts`, the "A7" describe block): routing-side responses,
the inference requests behind them and the Phase 2 row counts are identical while a replay load
of persisted events and reader passes runs. **All ten acceptance criteria, A1 to A8, plus cursor
concurrency — 11 tests — now pass** against **PostgreSQL 18.6**, and the whole
backend suite is **2143 passed, 0 failed, 0 skipped** with `DATABASE_URL` set to a throwaway
database (created and removed for the run; the project's dev stack was not used). `npm run
typecheck` is clean. No Python suite was run: no Python changed.

**Two design claims were corrected by the implementation**, and §10.1 and §10.2 carry the
corrected text:

1. **`outside_window` needs a second trigger.** The row-age trigger alone reports a consumer
   "caught up" once retention has **deleted** the rows it never received. The position row's own
   age is now also a trigger (A4 is the test).
2. **No session-level advisory lock.** The client pools connections, so a session lock is not
   reliably held across a pass. The guards are `FOR UPDATE NOWAIT` during the read and the
   compare-and-set on the advance, and the consequence — two non-overlapping passes may deliver
   one window twice — is stated rather than hidden.

**Not wired in.** The D-24 observation path remains in-memory and unchanged, the generator stays
the service default, no registry record selects anything, and no route, stream or consumer reads
this module yet. It is exercised only by its tests. **Nothing here passes a gate.**

### 11.1 What remains for the complete 3.4-S exit

Normalization, the late-event buckets and the late-tracking horizon (AD-2 §6), downstream
publication, the observed/simulated distinctness demonstration, a consumer that actually
subscribes, and the 3.4-S exit record itself. Each needs its own owner authorization; this one
covers §3 only.
