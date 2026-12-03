# Phase 3.4-S3 — bounded authorization (AD-3 H-1 durable handoff)

**Status: v1.0, 3 December 2026 — AUTHORIZED by the project owner** for the bounded scope in §3
with the acceptance criteria in §4, on branch `feature/phase3-target-b`. Granted under **D-26**
(solo governance: no independent human review). It continues 3.4-S1 (durable acceptance,
idempotency, gap-safe replay) and 3.4-S2 (normalization, late events, publication) —
`docs/PHASE3_34S_AUTHORIZATION.md` and `docs/PHASE3_34S2_AUTHORIZATION.md`.

**Boundaries carried forward unchanged.** Private development environment only (D-16),
**synthetic-only**: no provider, credential, egress, internet route or site. `usage:
display_only` stays on every envelope, the **D-24 generator and `GET /v1/latest` stay the service
default and are unchanged**, no registry record selects the A-4 adapter, `ppoProjected` stays
disabled, the OpenAPI files stay DRAFT. **All four capability gates remain CLOSED** (D-18). This
slice passes no gate and is **not** the 3.4-S exit.

**No migration and no privilege change.** §6 reports the exact DDL that SQL-level provenance
isolation would need. **It is reported, not implemented**, because **E-12** stands and the only
authorized exception remains 3.4-S1's P-2 migration.

---

## 1. The AD-3 H-1 decision (owner, 3 December 2026)

**Decided: the durable option, not the accepted-loss buffer.** AD-3 v0.3 H-1 left the choice
`[OPEN: spool or accepted loss window]`. The owner decides:

1. **A bounded, persistent spool inside ingestion.** Validated envelopes are appended to durable
   local storage before they are offered to the backend, so an ingestion crash or restart loses
   **no unacknowledged entry** — which is the loss AD-2 §7 **L-3** records as unquantifiable
   under an in-memory buffer.
2. **A versioned, private backend handoff.** A **new** endpoint carries an opaque position;
   `GET /v1/latest` is untouched and stays the default, so D-24 is preserved exactly (AD-2
   **R-7**, AD-3 H-1, AD2-**X-8**).
3. **Acknowledgement only after durable acceptance.** The backend acknowledges a position only
   once the events up to it are **committed** in P-2 (AD-3 **H-5**). Nothing is discarded from
   the spool before that acknowledgement.
4. **Idempotent retry after a crash on either side.** Redelivery repeats the same `event_id` and
   the same timestamps, and persistence is idempotent by `event_id` (AD-3 **H-2(a)**), so a
   repeated window has no second effect — *effectively once*, never exactly-once.

**What this does not decide.** H-3 to H-6 are unchanged and already implemented as 3.4-S1 and
3.4-S2 implemented them. **AD-3's streaming mechanism for browser delivery is still open**: this
is the ingestion-to-backend handoff only, SSE from Express to the browser is unchanged, and
browsers still never replay (AD-2 **R-10**). **AD5-Q7 stays provisional** everywhere except the
synthetic paths 3.4-S1 §10.3 named, to which this path is added on the same terms.

## 2. The narrow AD-1 §3.6 amendment

AD-1 §3.6 **[P-6]** reads: *"No published port, `env_file`, secret or volume; non-root, read-only
root filesystem, `cap_drop: [ALL]`, `no-new-privileges`, process and memory limits."* A durable
spool needs somewhere to write, so **one clause changes and nothing else**:

| | Before | After |
|---|---|---|
| Volumes | none | **exactly one** named volume, mounted at a **single** path, the spool directory, `rw`; no bind mount of a host path, no other mount |
| Root filesystem | `read_only: true` | `read_only: true`, **unchanged** — the spool mount is the only writable path |
| Published port | none | none, **unchanged** |
| `env_file`, secret, credential | none | none, **unchanged**; the spool setting is a plain path, never a credential |
| Network | `observations`, `internal: true` | **unchanged**; the spool is local storage, not a route |
| `cap_drop: [ALL]`, `no-new-privileges`, non-root, limits | set | **unchanged**; the volume is owned by the non-root user |

**Everything else in §3.6, AD-6 **B-5** and the T-5 ingestion-side evidence is preserved**:
ingestion still holds **no database credential and no route to PostgreSQL**, and this amendment
grants it none. Its storage is a private file area, not a database. **AD-11 §'s "no direct
ingestion database access" is untouched.**

**Scope of the amendment:** it is the minimum that makes the owner's decision possible. If
implementation shows that a broader change is needed — a credential, a route, a second mount, a
published port, a capability, a writable root filesystem, or any Phase 2 reach — **the work stops
and returns to the owner** (the owner's instruction, and §7 records that none was needed).

**Outside Docker** the component runs on host loopback (`python -m cbdc_ingestion`), where the
spool is an ordinary directory and no Compose change applies. The overlay change is a single
volume in `infra/compose.observations.yaml` **when and if** the overlay is next used for this
path; it is not required for this slice's evidence and is not made here.

## 3. Implementation scope

1. **`spool.py`** in ingestion: an append-only, crash-safe, bounded durable spool with an opaque
   monotonic position. Three independent bounds (AD-2 **R-7**), the first reached applies: **count
   12,000**, **bytes 32 MiB**, **entry age 10 min**. Exhaustion and expiry **discard the oldest
   and are counted** per AD-2 §7 **L-1**/**L-2** — never silent. A torn trailing record from a
   crash mid-write is discarded on load, and never half-served.
2. **`GET /v2/events`** on the existing private endpoint: `after` and `limit`, returning a page of
   spooled envelopes with `position.after` and `position.next`. **Acknowledgement is the next
   request's `after`**, and only then may the spool discard. **Off unless configured**
   (`CBDC_INGESTION_SPOOL_DIR` empty by default → the path answers `404`, exactly as today).
3. **`handoffClient.ts`** in the backend: fetch a page, normalize and accept each envelope through
   3.4-S2's acceptor (so it is committed in P-2), then acknowledge by sending the new `after`.
   On a backend restart it resumes from the oldest unacknowledged position and lets
   `event_id` idempotency absorb the repeats (§6 records the durable-cursor upgrade).
4. **Counters for AD-2 R-17** on both sides, and a single report of them.
5. **No change** to `/v1/latest`, the generator, the store, `replayStore.ts`, the D-24 poller, the
   stream, any route, any migration or any privilege.

**Out of scope and still unauthorized:** any migration or privilege change (§6); a real provider,
credential, egress or TLS; the browser-side streaming mechanism; AD-5's semantic keys; load or
capacity measurement (**AD-8 §6.2.1**'s escalation and exit criterion 9 stay untouched); wiring
the handoff into the running service's default path; the **3.4-S exit record**.

## 4. Acceptance criteria

| # | Test |
|---|---|
| C1 | A spooled entry survives a process restart: a new spool over the same directory serves the same unacknowledged entries, in position order |
| C2 | A torn trailing record (a crash mid-write) is discarded on load; every complete record before it is served |
| C3 | Each of the three bounds — count, bytes, age — discards the **oldest** and is **counted** (`spool_discarded_exhausted`, `spool_discarded_expired`); the age bound runs on an injected clock, never by waiting |
| C4 | Acknowledgement discards only entries at or below the acknowledged position; an unacknowledged entry is never discarded by acknowledgement |
| C5 | `GET /v2/events` is absent (404) with no spool configured, and `/v1/latest` is byte-identical with and without the spool — D-24 preserved |
| C6 | `GET /v2/events` refuses a bad `after` or `limit` with the existing error envelope, serves `limit` at most, and reports `position.next` |
| C7 | End to end: synthetic generation → spool → handoff → normalization and acceptance → gap-safe replay → subscriber delivery, with the subscriber holding the generated events' current values |
| C8 | **F-1** backend or consumer restart: no accepted event is lost, and the redelivery has no second effect |
| C9 | **F-2** a database failure during acceptance: the position is **not** acknowledged, the spool keeps the entries, and the next pass redelivers them |
| C10 | **F-3** store restart with its storage intact: committed events survive and replay continues from the stored position |
| C11 | **F-4** an acknowledgement lost after the commit: the redelivered page is a no-op, and the counters say so |
| C12 | **R-17 counter evidence**: one report covering accepted, rejected by reason, quarantined, late by bucket, corrections, redelivered, conflicts, spool occupancy, expiries and exhaustion losses, and consumer lag; each named fault moves its own counter |

All run on synthetic data, with no network beyond host loopback inside the test, and no provider.
The database-backed criteria skip when `DATABASE_URL` is unset.

## 5. Outage and recovery behaviour required

| Event | Required outcome |
|---|---|
| Backend stops polling | The spool grows to its bounds, then discards the oldest **with a count**; the source's internal state is `degraded` (AD-5 §9.2) and **not** a published status |
| Ingestion restarts | Unacknowledged entries are still there; acknowledged ones are gone |
| Backend restarts | Resumes from the oldest unacknowledged position; repeats are duplicates, not conflicts |
| Database unavailable | Nothing is acknowledged; routing is unaffected (AD6-Q2, AD-3 **H-7**(a)) |
| Both restart | No accepted event is lost; no exactly-once claim is made |

## 6. SQL-level provenance isolation — the exact change, reported and NOT implemented

3.4-S2 filters provenance in the publisher because no column exists. The observed-only guarantee
(AD-2 **R-14**) is therefore enforced in application code, and an observed-only subscriber still
reads synthetic rows from the database before discarding them. **Making it a database-level
guarantee needs a migration and a privilege change, neither of which is authorized.** The exact
change, for the owner to approve or refuse:

```sql
-- 1. The column, derived from the envelope at write time, NOT NULL.
ALTER TABLE "ObservationEvent"
  ADD COLUMN "provenanceClass" text NOT NULL DEFAULT 'synthetic';
ALTER TABLE "ObservationEvent"
  ADD CONSTRAINT "ObservationEvent_provenanceClass_check"
  CHECK ("provenanceClass" IN ('real', 'derived', 'synthetic', 'assumed'));
-- 2. The index the selective replay scan needs.
CREATE INDEX "ObservationEvent_provenance_commitXid_seq_idx"
  ON "ObservationEvent" ("provenanceClass", "commitXid", "seq");
-- 3. Read isolation, if the owner wants it enforced by privilege and not only by
--    the query: one view per class and a role that may read only it.
CREATE VIEW "ObservationEventObserved" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('real', 'derived');
REVOKE SELECT ON "ObservationEvent" FROM cbdc_observations_observed_reader;
GRANT SELECT ON "ObservationEventObserved" TO cbdc_observations_observed_reader;
```

**What each part costs.** Part 1 is additive and backfills to `'synthetic'`, which is true of
every existing row (the validator accepts synthetic provenance only). Part 2 is additive. **Part 3
is a privilege change** and touches AD-11 §9's roles, where **AD-11 Part A is the only database
enforcement in effect** and is preserved unchanged — so part 3 is a change to approved,
in-effect role text and needs its own decision, not just an E-12 exception. The replay reader's
`WHERE` clause would gain `AND "provenanceClass" = ANY($3)`, which is one line.

**Until this is approved**, the 3.4-S2 behaviour stands and is correct but not selective, and the
`shortcut:` comment in `publisher.ts` records it.
