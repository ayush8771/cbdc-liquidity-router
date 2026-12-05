# Phase 3.5-L authorization — bounded, GRANTED

**Status: `[GRANTED]`. v1.0, 6 December 2026.** Branch `feature/phase3-target-b`.
Granted by the project owner on **6 December 2026**. Prepared under **D-26**:
**no independent human review of this document exists, and D-20 is NOT
satisfied.**

**This is a milestone authorization, not a gate.** **Gates 1, 2 and 4 remain
CLOSED.** Gate 3 remains approved for the one source, `ecb.fx.reference`, and
**3.5-L makes no provider request of any kind.**

## 1. What is authorized

3.4-L stored, replayed and distributed the single captured real observation,
and its **L-8** recorded the gap: *"distribution is in-process … no production
code constructs a replay reader at all."* No real value could reach a screen.

3.5-L closes exactly that gap, for display only, inside the private development
environment (**D-16**):

| Slice | Scope |
|---|---|
| **S1** | A read-only **observed latest-state reader**: the current event per pair of the observed family, read on `cbdc_obs_reader_observed`'s connection, from the observed view and nothing else |
| **S2** | **Per-value freshness**: every value is judged against **its own source's** profile (3.3-L S4's `profileFor`), and the profile is sent beside the value when it is not the stream's |
| **S3** | **Precedence and isolation on the stream**: the observed family takes its own pair; the two families never share a map; the label stays the envelope's own `provenance_class` (3.3-L S4, W-1) |
| **S4** | The client uses a value's own profile for the recomputation **and** for the ageing it does afterwards; a malformed per-value profile is a **fault**, never a fallback |
| **S5** | One new flag, `OBSERVED_DASHBOARD`, **off by default** |

## 2. Exclusions — not authorized

1. **No provider request.** No fetch, no transport, no credential, no egress.
   The only data is what 3.3-L already captured and 3.4-L already stored.
2. **No privilege, role, schema, migration, trigger or view change.** The
   reader uses the `SELECT` on `"ObservationEventObserved"` that `db-roles.sql`
   already grants, and writes nothing anywhere.
3. **No durable cursor on the display path** (see §3).
4. **No exposure.** Host loopback and the private environment only; serving
   anything beyond it is **Gate 4**, which is CLOSED.
5. **No knowledge write** (Gate 2 CLOSED), no `ppoProjected` (Gate 1 CLOSED),
   no OpenAPI promotion out of DRAFT.
6. **No admission of new real events.** `OBSERVED_INGEST` is a separate flag
   and 3.5-L does not turn it on, imply it, or widen the trust boundary.
7. **No second source.** `APPROVED_OBSERVED_SOURCES` is unchanged, and a source
   with no profile of its own is **refused, not defaulted**.

## 3. The cursor decision — how event loss is prevented

A display needs the **current** value, not an at-least-once stream. The
authorized design therefore holds **no durable position at all**: each pass
re-derives the whole state from the view, ordered by `source_timestamp`
(**AD-2 R-4**).

This is deliberate, and it is what makes the loss class impossible rather than
managed. Had the display subscribed through `createPublisher`, the cursor would
have advanced on delivery to an **in-memory** consumer, so a restart would have
left the stored real value permanently undisplayed — loss, not redelivery — and
it would have shared `ObservationConsumerPosition` with 3.4-L's reader, whose
**L-1 same-family interference is accepted and not closed**. A reader that
writes no position cannot be carried past a row, cannot interfere with another
consumer, and cannot be interfered with. `positionKeyFor` is untouched.

## 4. Acceptance criteria

1. `OBSERVED_DASHBOARD` absent or `off` leaves the D-24 path **byte-for-byte**
   unchanged: no observed read, no per-value profile field, no behaviour change.
2. The flag is refused without `OBSERVED_READER_DATABASE_URL` and without
   `OBSERVATIONS_URL`.
3. The reader issues **one** statement, against the observed view, naming no
   base table, no synthetic view and no provenance predicate; it never writes.
4. The captured observation becomes the current EUR/USD value, labelled from
   the envelope as `real`, carrying the ECB profile.
5. A row that is not a validated observed value of its own allowlisted pair is
   **withheld and counted**, never relabelled or repaired (**AD-4 §6**).
6. An older publication never displaces a newer held one.
7. A failed pass keeps the held values and does not throw.
8. An ECB value is `fresh` a day after publication and `stale` past 1.5 days,
   on both halves, and **can never be Live** (`live_max_age_ms: null`, **D-4**).
9. A source with no profile is shown Unavailable, not judged against another's.
10. The three other pairs stay synthetic, with no profile field.

## 5. Known limitation accepted with the grant

**A pre-3.5-L client faults on a per-value profile it does not understand.** The
field is additive to protocol 1.0 and unknown fields are ignored, but such a
client recomputes an observed value's freshness against the **stream's**
profile, disagrees with the server, and treats that as a protocol fault — so it
would drop the connection rather than show a wrong number. Both halves ship
together in the private environment (**D-16**), and the alternative,
negotiating a protocol 1.2, is more machinery than the one private deployment
needs. Recorded rather than hidden.
