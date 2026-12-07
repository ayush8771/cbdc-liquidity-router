# Phase 3.6-S — verification record

**Status: v1.0, 4 December 2026. Verification only. NO exit is proposed.** Prepared under **D-26**
(solo governance: no independent human review) on branch `feature/phase3-target-b`.

**All four capability gates remain CLOSED (D-18).** Nothing here authorizes code, a migration, a
privilege change, a role, a schema change, a network change or a deployment. Operation is
**synthetic-only** in the private development environment (D-16), and the **D-24 defaults are
unchanged**.

This record answers the four verification items raised on 4 December 2026, after the 3.6-S
implementation at `a7ea17d` (`docs/PHASE3_36S_AUTHORIZATION.md` v1.1 §9).

**A PROPOSED 3.6-S exit is deliberately NOT prepared.** §2 is an unmet requirement that needs a
narrow owner decision, and §5 lists what else is outstanding. Preparing an exit record now would
misrepresent the state.

---

## 1. The missing `AuditLog` records, reconciled

### 1.1 What was granted, and what was built

The 3.6-S §3 scope — approved as **D-1** — ends its S3 paragraph with: *"Each action also writes an
existing-shape `AuditLog` row (§4 lists the additive action values)"*, and **M-5** listed
`REVIEW_APPROVE`, `REVIEW_REFUSE` and the `ReviewRecord` entity type. **The implementation writes no
such row**, and §9.3 withdrew M-5 citing AD-11 Part A §3.

**The outcome is right; the justification given was the wrong authority, and the conflict was not
flagged for the owner.** That is corrected here.

### 1.2 The two approved documents that govern this

| Source | What it says |
|---|---|
| **`docs/PHASE2_API_CONTRACT.md` §6.2** (v0.4, normative) | The audit rule is a **CLOSED list of three** record types: *"An audit row is written **only together with a persisted record**: a transaction (routed or failed), a comparison or an explanation."* It then states: *"The v0.3 wording 'an audit log entry for every mutating call' **no longer applies**."* |
| **`docs/PHASE3_AD10_THREAT_MODEL.md` §6** (v0.3, APPROVED 3 December 2026) | Case (a) of "Fail-closed decisions" names the exact action in question — *"a review approval or refusal, a reviewer-identity row in the P-10 family"* — and says of it: *"These are security and review records, not routing records; **no `AuditLog` row is involved**, so Q19 is unchanged."* |

A review record is **not** on the contract's closed list. Writing an `AuditLog` row for a review
decision would therefore **extend contract v0.4's audit rule**, which is a contract change; 3.6-S
excludes any change to the contract or the OpenAPI status (**E-x8**), and a contract change needs
its own approval. AD-10 §6 independently forbids it in so many words.

**`AD-11 §3` assigns the audit role to P-5 itself**: "Review records: queue entries, outcomes
(approve or refuse), refusals — Append-only — *Audit of decisions*". So the audit trail exists; it
is just not the Phase 2 table.

### 1.3 Two further reasons the row would have been wrong

1. **`AuditLog.userId` has a `Restrict` foreign key to `User`.** A review decision would then be
   coupled to a Phase 2 table and could be **blocked by it**, which AD-6 §6.1 and B-7 forbid for
   exactly this class of record.
2. **A review decision would appear in the Phase 2 dashboard's audit surface**, mixing a P-5
   decision into the P-1 routing audit that the dashboard and contract §6 describe.

### 1.4 Resolution

- **M-5 stays withdrawn**, now on the correct authority: **contract §6.2's closed list** and
  **AD-10 §6 case (a)**, not AD-11 Part A §3.
- **S3's final sentence is superseded.** It is recorded here as an error in the slice's own scope
  text, discovered on verification; it conflicts with two approved documents and was never
  executable without a contract change.
- **A refusal is still recorded**, as a `SecurityEvent` with action `authz_refused` — a value the
  existing CHECK constraint already permits, so no migration touched `SecurityEvent`.

**Owner action requested: ratify** that S3's `AuditLog` sentence is superseded by contract §6.2 and
AD-10 §6 case (a). This is a ratification of a documentation conflict, not a choice between
options: both approved documents point the same way.

### 1.5 Evidence that no audit row is written

| Check | Where |
|---|---|
| The review module names no `auditLog`, `AUDIT_ACTIONS`, `AUDIT_ENTITY_TYPES` or review action, in code (comments stripped) | `test/unit/review.test.ts` |
| `AUDIT_ACTIONS` and `AUDIT_ENTITY_TYPES` still hold **exactly** the contract's three values | same |
| A full approve-and-refuse cycle calls only the store's four read/write methods, so no fourth writer exists | same |
| **Against a real database**: after a complete quarantine → queue → approve cycle, `SELECT count(*) FROM "AuditLog"` is **0**, and `... WHERE action LIKE 'REVIEW%'` is **0** | `infra/scripts/review_stack.sh` §5 |

---

## 2. AD10-D14 / AD11-D10 — the non-atomic write. **BLOCKER; a narrow decision is requested**

### 2.1 The assessment, corrected

`docs/PHASE3_36S_AUTHORIZATION.md` §9.5 said case (a) became non-empty *because* **D-3** moved
AD10-D18. **That reasoning was wrong, and the conclusion was too weak.** AD-10 §6's case (a) text
**already names** "a review approval or refusal, a reviewer-identity row in the P-10 family
proposed by AD-11 v0.2". Case (a) therefore covers 3.6-S's review decisions **by AD-10's own
approved wording**, independently of D-3. D-3 did not create the obligation; it was always there
for whichever milestone built the review flow.

### 2.2 What case (a) requires, and what 3.6-S does

| AD-10 §6 case (a) requires | 3.6-S does |
|---|---|
| The security event is written **in the same database transaction** as the privileged mutation, "so both exist or neither does" | **No security event is written on a successful decision at all.** The P-5 insert is a single statement in its own implicit transaction |
| If the durable log is unavailable, the mutation is **refused with 503** and nothing partial remains | Not implemented: there is no such refusal path |
| The stdout fallback is **never** sufficient evidence for case (a) | Not applicable yet |

**The refusal path is already correct and is not the gap.** A 403 writes a `SecurityEvent` outside
any transaction, which is right: a refused request **mutates nothing**, so there is nothing for it
to be atomic with, and AD-10's default rule ("outside every other transaction") applies.

**The gap is precisely: a successful review decision writes no security event, atomically or
otherwise.**

### 2.3 Why this cannot be closed inside the current authorization

AD-10 §6.1 lists four mechanisms, and **AD10-D14 selected option (c), the `SECURITY DEFINER`
function**, jointly with **AD11-D10**. That decision is recorded as *"a forward decision only …
**nothing is implemented (E-5, E-12)**"*.

Implementing (c) needs, under `cbdc_owner`: a non-login role owning the function, a
`SECURITY DEFINER` function with a pinned `search_path` and a fixed typed signature, and an
`EXECUTE` grant to `cbdc_app`. That is **DDL, a new role and a new privilege** — exactly what
**E-12** withholds, and far outside owner decision **D-4**, which authorized `SELECT, INSERT` on
three tables and nothing else.

**There is, however, a mechanism already executable with no new privilege.** AD-10 §6.1's option
**(b) "Direct grant — `cbdc_app` gets INSERT on the security-event table"** is **already in effect**
and has been since Phase 3.2: `infra/scripts/db-roles.sql` carries
`GRANT INSERT ON "SecurityEvent" TO cbdc_app`, and AD-11 Part A §4 records that a separate
`cbdc_security_log` role was deliberately **not** created, leaving AD-10 §5.6's row unimplemented
and noting that reopening it "is part of AD10-D14 / AD11-D10, which stay out of scope".

So atomicity could be achieved today by putting the `SecurityEvent` insert and the P-5 insert in one
Prisma `$transaction` on the existing role — **no DDL, no new role, no new grant**. But that is
option (b) where the owner selected option (c), so it is a **deviation from an approved decision**
and is not mine to take.

### 2.4 The narrow owner decision requested

> **Decision D-6 (requested).** For Phase 3.6-S only, and in the private synthetic environment
> (D-16), may a review decision satisfy AD-10 §6 case (a)'s atomicity by writing its
> `SecurityEvent` in the **same Prisma `$transaction`** as the P-5 insert, using `cbdc_app`'s
> **existing** `INSERT` privilege on `SecurityEvent` — that is, mechanism **(b)** of AD-10 §6.1 —
> given that **AD10-D14 selected (c)**, whose DDL, role and grant are unauthorized under **E-12**?

Three ways to answer, with what each costs:

| Option | Effect | Cost |
|---|---|---|
| **(i) Grant D-6 as written** | Case (a) is satisfied for review decisions with **no new privilege and no DDL**. Needs a small code change (one `$transaction`, a 503 path when the event cannot be written) and a test. | Records a **deviation from AD10-D14**: separation stays "weakened most", which is already the de facto Phase 3.2 state. AD10-D14's (c) remains the target for a later milestone. |
| **(ii) Authorize option (c) now** | Implements the decision as taken. | A new migration, a non-login role, a `SECURITY DEFINER` function and an `EXECUTE` grant — a privilege and schema change needing its own authorization and its own review. Larger than 3.6-S. |
| **(iii) Accept the gap as a disclosed limitation** | No code change. 3.6-S records that its review decisions **do not** satisfy AD-10 §6 case (a). | **3.6-S cannot claim case (a)**, and any later exit must carry the limitation. Defensible only because operation is synthetic-only in a private environment and no decision has external consequence. |

**Nothing is implemented pending this decision.** No code was changed for item 2.

---

## 3. The review workflow through private Compose and Nginx, on real `cbdc_app`

**Result: 38 checks, 38 passed, 0 failed.** `RESULT: OK`.

Driven by **`infra/scripts/review_stack.sh`** with the test-only overlay
**`infra/compose.review-test.yaml`**.

### 3.1 What the run actually exercises

- **Real Nginx.** Every request goes to `http://127.0.0.1:8099/api/...`, the one published port.
  The run asserts the backend's own port **4000 is not reachable from the host** (AD-1 §7.4).
- **Real `cbdc_app`.** The overlay points the backend's `DATABASE_URL` at the `cbdc_app`
  connection, so every review read and write runs under the AD-11 Part A split. A missing `GRANT`,
  a forbidden `UPDATE`, or a `create` where `createMany` is required would fail here — the class of
  gap the 3.5-S2 `ContextClaim` grant closed, which passed on the owner role and failed on
  `cbdc_app`.
- **Real role resolution.** The `reviewer` role is read from the seeded `User` row (D-27 **R8**),
  which the run asserts via `GET /api/v1/auth/me`.
- **The real S1 generator.** The item under review is produced by
  `python -m cbdc_ingestion.announcements --seed 20261204 --count 2 --start-ms 1764800000000`, not
  by a fixture written for the test.

### 3.2 What it verified

| Group | Checks |
|---|---|
| Proxy and isolation | health through Nginx; the reviewer authenticates; the role comes from `User`; **port 4000 unpublished** |
| D-2 | a reviewer's intake is **403**; the analyst's is **201**; a redelivery is **409** |
| Queue | viewer **403**; submitter **403**; reviewer **200**; the queued item is the generated one; still `REVIEW_REQUIRED`; the envelope comes back `display_only`; the reviewer reference is an opaque UUID leaking no user id |
| Decision | non-reviewer **403**; no cited reason **422**; approval **201** with a new superseding event and `display_only; no knowledge-layer write`; a second decision **409**; the item leaves the queue |
| Read from the database | P-4 one row, `synthetic`, `submittedBy = u-analyst-1`; P-5 one `approved` row; P-10 one enrolment; **no email in P-5**; **`AuditLog` count 0** |
| Privileges, from `cbdc_app` inside the stack | `UPDATE "ReviewRecord"` → *permission denied*; `DELETE "QuarantinedEvent"` → *permission denied* |
| Phase 2 unaffected | `GET /transactions` 200; `GET /dashboard/summary` 200; the queue still needs authentication |

### 3.3 Limits of this run, stated

- **It is not OIDC.** The base Compose stack is `AUTH_MODE=dev` with bearer tokens
  (`ALLOW_DEV_AUTH`, D-28) — the preserved Phase 2 / D-24 regression stack. The OIDC pilot overlay
  needs a browser login for a session cookie. The privilege split, the proxy path and the role check
  are the same code either way, but **the OIDC session path for these three routes is still
  unexercised end to end**.
- **No TLS** (AD10-D8 deferred), nothing published beyond host loopback, and no capacity or latency
  measurement: **exit criterion 9 stays UNMET**.
- The overlay sets `REVIEW_QUEUE=on` **for the run only**. The feature being off by default is a
  property of `src/config/config.ts`, not of the overlay, and `test/unit/review.test.ts` asserts it.
- One defect was found and fixed in the harness itself, not in the product: the first run generated
  48-hex-character dev tokens where `src/auth/devAuth.ts` requires exactly 64, so every request was
  a 401 before any handler ran.

---

## 4. The recurring `A1b` replay-test failure — **cause established, no test weakened**

### 4.1 The failure

`test/integration/observationReplay.test.ts`, test **"A1b: delivers a row whose seq is lower but
whose commitXid is higher"**, in CI job `phase34-handoff-e2e`. It has now failed on **attempt 1 and
passed on attempt 2** at two different commits — `ae8dd95` (recorded in `docs/PHASE3_35S_EXIT.md`
§4) and `a7ea17d`. The failing assertion is always the same:

```
AssertionError: the higher-seq row is deliverable on its own
+ actual 'empty'   - expected 'delivered'
```

### 4.2 The mechanism

`src/observations/replayStore.ts` delivers a row only when

```
"commitXid" < pg_snapshot_xmin(pg_current_snapshot())
```

`xmin` is the oldest transaction id **still running anywhere in the cluster**. So **any** backend
holding a real XID below a row's commit XID withholds that row.

A1b constructs its inversion by having writer A call
`nextval('"ObservationEvent_seq_seq"')` inside an open transaction and then park, so A takes the
**lower `seq`** while B commits with the **higher `seq`** and a **lower commit XID**. The test's own
comment states the premise:

> *"Writer A reserves a sequence value before it has an XID, so it ends up with the lower seq and
> the higher commitXid."*

**That premise is false in general: `nextval` sometimes assigns a real XID.**

### 4.3 Measured, both ways

`services/backend/scripts/a1b-probe.mjs` replays A1b's exact sequence and prints the ids. Three
consecutive runs against one disposable PostgreSQL 18:

| Run | `reserved` seq | A's XID after `nextval` alone | B deliverable? | A1b |
|---|---|---|---|---|
| 1 | 1 | **783** | **NO** — A pins xmin at 783, below B's 784 | **FAILS** |
| 2 | 3 | `NONE` | YES | passes |
| 3 | 5 | `NONE` | YES | passes |

A direct probe confirms the database behaviour, with a control:

- `BEGIN; SELECT 1;` → `pg_current_xact_id_if_assigned()` = **NONE**
- `BEGIN; SELECT nextval('s');` → `pg_current_xact_id_if_assigned()` = **755**

**Why it is intermittent, not constant.** PostgreSQL WAL-logs a sequence only when `nextval`
advances past its logged range (`SEQ_LOG_VALS`, 32 values) or after a checkpoint. **That WAL-logged
`nextval` assigns an XID; the cached ones in between do not.** Run 1 above was the first `nextval`
on a fresh sequence, so it logged and took an XID. Whether A1b's `nextval` lands on a logging
boundary depends on how many events the earlier tests in the file inserted and on checkpoint
timing — so the same committed test flips between pass and fail with no code change.

`infra/scripts/a1b_diagnose.sh` corroborates it from the other side: **0 failures in 20 runs** on an
idle cluster, and **3 failures in 3 runs** with one unrelated backend holding a single XID open
(`A1B_HOLD_XID=on`), failing on exactly the CI assertion with exactly the CI symptom.

### 4.4 What this is, and what it is not

- **It is a test-design defect, not a product defect.** Withholding a row while an older
  transaction is still running is precisely the gap-safety property AD2-D8 / AD11-D14 require: the
  reader must never deliver past a row that could still commit beneath it. The reader behaved
  correctly in every failing run.
- **It is not a 3.6-S regression.** It predates this slice, it is in the observation replay path,
  and 3.6-S touched no file under `src/observations/` and added no relation, foreign key or trigger
  to `ObservationEvent`. It failed the same way at `ae8dd95`, before 3.6-S existed.
- **No test was weakened, skipped, retried or marked flaky.** `observationReplay.test.ts` is
  **unmodified**; the two diagnostic scripts run the suite exactly as committed.

### 4.5 Proposed fix — **not applied; it needs owner approval**

A1b is approved Phase 3.4-S test code, so changing it is outside this slice. The options:

| Option | Assessment |
|---|---|
| **(a) Assert the precondition the test claims to construct.** After `nextval`, read `pg_current_xact_id_if_assigned()`; if an XID was assigned, the inversion cannot be built that way, so roll back and retry with the next sequence value. | **Recommended.** Deterministic, and strictly **stronger**: the test would then verify the scenario it asserts rather than assuming it. Weakens nothing. |
| (b) Burn one `nextval` in a committed transaction immediately before, so A's call falls inside the cached range. | Works in practice, but leans on `SEQ_LOG_VALS` being 32 — an implementation detail with no guarantee. |
| (c) Run the replay suite on a cluster with nothing else connected. | Necessary hygiene, but **not sufficient**: run 1 above was an idle cluster. |
| (d) Retry the first read until xmin passes B. | **Rejected: it weakens the test.** It would stop proving that the higher-`seq` row is deliverable *while* the inversion is pending, which is the property A1b exists for. |

Until a fix is approved, **`phase34-handoff-e2e` must be treated as needing a rerun**, and a rerun
pass must be reported as such — never as a first-attempt pass.

---

## 5. Why no exit is proposed

| # | Outstanding | Needs |
|---|---|---|
| 1 | **AD-10 §6 case (a) is unmet** for review decisions (§2) | Owner decision **D-6**, then either a code change or a recorded limitation |
| 2 | S3's `AuditLog` sentence conflicts with contract §6.2 and AD-10 §6 (§1) | Owner **ratification** |
| 3 | `A1b` makes `phase34-handoff-e2e` need a rerun (§4) | Owner approval of the §4.5 fix |
| 4 | The **OIDC session path** for the three review routes is unexercised end to end (§3.3) | An OIDC run, or a recorded limitation |
| 5 | **Exit criterion 9** stays UNMET; no load test, no capacity evidence; AD-8 §6.2's envelope never driven | Out of 3.6-S scope |
| 6 | **AD11-D5** privilege-level provenance separation unimplemented; synthetic and observed distinct by query and CHECK, not by privilege (3.4-S exit **L-5**) | Out of 3.6-S scope; disclosed |
| 7 | The **second-reviewer** rule and the **quarantined-FX release** workflow stay `[OPEN]` in AD-12 §6.2 | Out of 3.6-S scope |
| 8 | **Retention** unenforced (owner decision **D-5**) | Deferred by decision |
| 9 | Under **D-26**, every approval here is solo and unconfirmed; a waiver is never independent confirmation, and `confirmed: false` is unimplemented (**E-14**) | Standing |

Items 1 to 4 are the ones that block a 3.6-S exit record. Items 5 to 9 are disclosed limitations
that an exit would carry, as 3.3-S, 3.4-S and 3.5-S did.

**All four capability gates remain CLOSED. No gate passes, no knowledge is written, no provider,
credential, transport or egress is involved, and milestones 3.7, 3.3-L, 3.4-L, 3.5-L and 3.6-L stay
unauthorized. The work stays on `feature/phase3-target-b`: no PR, no `main` merge, no deployment.**

---

## 6. Commands run for this verification, and their outcomes

Every figure is measured on 4 December 2026, not projected.

| Command | Result |
|---|---|
| `bash infra/scripts/review_stack.sh` | **38 passed, 0 failed. RESULT: OK** — the review flow through Nginx with the backend on `cbdc_app` (§3) |
| `PGPORT_OVERRIDE=... bash scripts/verify-36s-privileges.sh` | **43/43 privilege checks as specified, RESULT: OK**, twice in a row |
| `bash infra/scripts/a1b_diagnose.sh 20` | **20 passed, 0 failed** — no A1b failure on an idle cluster |
| `A1B_HOLD_XID=on bash infra/scripts/a1b_diagnose.sh 3` | **reproduced 3/3**, on exactly the CI assertion (§4.3) |
| `cd services/backend && DATABASE_URL=... node scripts/a1b-probe.mjs` | XID assigned on the WAL-logging `nextval` and `NONE` otherwise (§4.3) |
| `cd services\backend ; npm test` | **2252 passed, 0 failed** (44 of them the review suite) |
| `cd services\backend ; npx tsc -p tsconfig.json --noEmit` | clean |
| `cd services\ingestion ; python -m pytest -q` | **1535 passed** |
| `python -m pytest tests/` | **193 passed, 9 warnings** (the known `pct_change` FutureWarnings) |
| `python infra\testing\a4_demo\run_demo.py` | **30/30 checks across 6 scenarios** |
| `python infra\testing\a4_demo\run_fixture_demo.py` | 12 fixture cases and the breaker sequence, **RESULT: OK (0 failing)** |

### 6.1 What was added for this verification

| File | Purpose |
|---|---|
| `infra/compose.review-test.yaml` | **TEST-ONLY** overlay: a one-shot `db-roles` service, the backend on `cbdc_app`, `REVIEW_QUEUE=on`. Never part of the default stack |
| `infra/scripts/review_stack.sh` | Drives the 38 checks of §3 through the published Nginx port; tears the stack and its volume down on exit |
| `infra/scripts/a1b_diagnose.sh` | Measures the A1b failure rate, with an `A1B_HOLD_XID` mode that proves the cause. Runs the suite **as committed** |
| `services/backend/scripts/a1b-probe.mjs` | Replays A1b's exact sequence and prints the transaction ids and snapshot xmin |
| `test/unit/review.test.ts` | Three added tests locking in the no-`AuditLog` behaviour (§1.5) |

**No product code and no existing test was changed by this verification.** `observationReplay.test.ts`
is untouched.

---

## 7. Resolutions, 4 December 2026 — all four items granted

The owner answered every item in §1 to §4. **Each is now implemented and measured**, and the
PROPOSED exit record is `docs/PHASE3_36S_EXIT.md`.

| Item | Granted as | State |
|---|---|---|
| §1 `AuditLog` | **D-7**: P-5 is the review audit; no Phase 2 `AuditLog` entry. S3's sentence and M-5 **superseded** | **Ratified**, and locked in by three tests plus a live-database check |
| §2 case (a) | **D-6 option (i)**, synthetic 3.6-S only: one Prisma `$transaction`, existing privileges, roll back and 503 on a logging failure, **option (c) preserved as the future design** | **Implemented**; 8 focused tests and 11 live checks |
| §3 A1b | **Authorized** as a test-only correction, preconditions verified, no weakened assertion and no failure-hiding retry | **Corrected**; 15/15 runs, and it now names its own precondition when the environment breaks it |
| §4 OIDC | **Recorded as a Phase 3.7 limitation** | **Recorded** here, in the exit record **L-4**, and in `docs/PHASE3_SCOPE.md` §7.1's 3.7 row |

### 7.1 D-6 required one migration that the grant did not foresee — disclosed

D-6 authorized atomicity "using the existing Prisma transaction and privileges". **The privileges
are indeed unchanged**: `cbdc_app` has held `INSERT` on `SecurityEvent` since Phase 3.2.

**But AD11-D8's `SecurityEvent_action_check` set had no value for any case (a) mutation.** It holds
login, logout, session and refusal values only, so the fail-closed write AD-10 §6 case (a) requires
was **unexecutable** without widening it. `20261204200000_phase36s_review_security_events` widens
that one CHECK with `review_approved`, `review_refused` and `reviewer_enrolled`.

**That is a SCHEMA change, not a privilege change, and it is disclosed as one.** It is a strict
**superset** — every Phase 3.2 value survives, which a test asserts value by value — and it creates
no role, grant, trigger, view, definer function or schema. AD-11 Part A stays the only database
enforcement in effect.

**This also records a gap in AD-10 itself**, for whoever next revises it: §6's "Events" row and
AD11-D8's action set do not list the case (a) mutations that §6 case (a) requires events for. The
three values added here are the minimum that makes case (a) executable, and AD-10's own catalogue
should absorb them.

### 7.2 What the atomic path does, exactly

- **Fail closed, on three mutations.** A `review_approved`, a `review_refused` and a
  `reviewer_enrolled` event is each written **inside the same transaction** as the row it records,
  through `createMany` (never `create`, which needs the SELECT that `INSERT`-only denies).
- **A logging failure rolls the mutation back** and the route answers **503 with `Retry-After: 5`**
  — not 500: the request was well formed and authorized, and retrying is the correct action. The
  refusal goes to the stdout fallback, which AD-10 §6 states is never sufficient evidence for
  case (a) — which is precisely why the mutation must not stand.
- **A duplicate writes no event.** A 409 changed nothing, and case (a) pairs an event with a change.
- **An authorization refusal stays fail OPEN and outside every transaction**, which is AD-10 §6's
  default: a refusal mutates nothing, so there is nothing to be atomic with, and a logging fault
  must not alter the verdict. A test asserts a throwing logger still yields 403.
- **Reading an existing P-10 mapping writes nothing.** Only the enrolment itself is a mutation.

### 7.3 The A1b correction, and why it is stronger rather than weaker

The premise in the old comment — "writer A reserves a sequence value before it has an XID" — was
false, so the test parked a transaction that sometimes held an XID and the reader **correctly**
withheld the row.

The correction moves the reservation into a **committed statement of its own**, so no transaction is
in flight during the first read, and writer A fills the reserved gap **after** the position has
advanced past writer B. The inversion is still built and still asserted.

**Both original assertions stand verbatim, and two preconditions are now asserted** rather than
assumed: that no in-flight XID pins the watermark, and that the reservation really sits below the
committed row's `seq`.

**No retry, no tolerance window, no skip.** Measured:

| Condition | Before | After |
|---|---|---|
| Idle cluster, 15 runs | intermittent | **15/15 pass** |
| One unrelated XID held open | 3/3 fail on a bare `empty` | **5/5 fail on the NAMED precondition** |

The second row is the point: an environment that pins the watermark still fails the test — it is
not tolerated — but it now fails saying *which* precondition broke, instead of leaving a bare
`empty` to be rediscovered.

### 7.4 Measured, after the resolutions

| Command | Result |
|---|---|
| `bash infra/scripts/review_stack.sh` | **49 passed, 0 failed. RESULT: OK** (38 before, plus 11 case (a) checks) |
| `cd services\backend ; npm test` | **2261 passed, 0 failed** |
| `cd services\backend ; npx tsc -p tsconfig.json --noEmit` | clean |
| `PGPORT_OVERRIDE=... bash scripts/verify-36s-privileges.sh` | **43/43, RESULT: OK**, twice |
| `bash infra/scripts/a1b_diagnose.sh 15` | **15 passed, 0 failed** |
| `A1B_HOLD_XID=on bash infra/scripts/a1b_diagnose.sh 5` | fails 5/5 on the named precondition, as intended |
| `cd services\ingestion ; python -m pytest -q` | **1535 passed** |
| `python -m pytest tests/` | **193 passed, 9 warnings** |
| `python infra\testing\a4_demo\run_demo.py` | **30/30 across 6 scenarios** |
| `python infra\testing\a4_demo\run_fixture_demo.py` | **RESULT: OK (0 failing)** |

**§5's blockers 1 to 4 are closed. The PROPOSED exit record is `docs/PHASE3_36S_EXIT.md`.**
