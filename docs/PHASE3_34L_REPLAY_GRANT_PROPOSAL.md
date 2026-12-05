# Phase 3.4-L — minimal privilege proposal for observed-family replay

**Status: PROPOSED. Not applied. Needs the owner's grant.**
Nothing in the 3.4-L commit applies any statement in this file.

## 1. The blocker, demonstrated rather than described

3.4-L stores a real observation and proves AD11-D5 isolation live. It does
**not** replay or distribute the observed family, because it cannot:

- `createReplayReader` records its durable position in
  `ObservationConsumerPosition` — `register()` inserts it
  (`replayStore.ts`), `read()` takes it `FOR UPDATE NOWAIT`, and
  `commitPosition()` updates it by compare-and-set.
- `cbdc_obs_reader_observed` holds **`SELECT` on `ObservationEventObserved`
  and nothing else** (`infra/scripts/db-roles.sql`), by design: 3.3-L S2 gave
  it one view and no other object.
- `cbdc_app` **cannot read the observed view at all** — that is the isolation,
  and it must not be weakened.

So the only role permitted to read the observed family is the only role that
cannot record where it has read to. This is the same class of gap 3.5-S
disclosed for the handoff tables and the owner closed for `cbdc_app` in
`PHASE3_37S_HANDOFF_GRANT.md`.

It is asserted, not asserted-as-prose: `observedStorage.test.ts`'s test
`DOCUMENTED LIMIT: observed replay is blocked by privilege` fails the day a
grant makes it pass, so the limitation cannot rot silently.

```
ERROR: permission denied for table ObservationConsumerPosition
```

## 2. Derivation, statement by statement

Every statement the observed reader would execute, and the least privilege it
needs. Nothing here is rounded up to a table-level grant.

| Statement in `replayStore.ts` | Object | Needs |
|---|---|---|
| `register()`: `INSERT … ON CONFLICT ("consumerId") DO NOTHING` | `ObservationConsumerPosition` | `INSERT`; `SELECT ("consumerId")` for the conflict target |
| `read()`: `SELECT "positionXid", "updatedAt" … WHERE "consumerId" = $1 FOR UPDATE NOWAIT` | `ObservationConsumerPosition` | `SELECT ("consumerId", "positionXid", "updatedAt")`; `FOR UPDATE` needs `UPDATE` on the row |
| `commitPosition()`: `UPDATE … SET "positionXid", "updatedAt" WHERE "consumerId" = $1 AND "positionXid" = $2` | `ObservationConsumerPosition` | `UPDATE ("positionXid", "updatedAt")` only |
| the window scan | `ObservationEventObserved` | already granted (3.3-L S2) |

Unlike `ObservationEvent`, `ON CONFLICT ("consumerId")` **can** keep its
inference clause here, because the column-scoped `SELECT` includes
`"consumerId"`. The target-less workaround 3.3-L S2 needed is not required.

### 2.1 The proposed statements

```sql
-- Phase 3.4-L: observed-family replay position. NOT APPLIED.
GRANT SELECT ("consumerId", "positionXid", "updatedAt")
  ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
GRANT INSERT ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
GRANT UPDATE ("positionXid", "updatedAt")
  ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
```

## 3. What it does NOT grant

- **No `DELETE`, no `TRUNCATE`**, on any table.
- **No privilege on `ObservationEvent`**, not even `SELECT ("seq")`: the
  observed reader keeps reading through its view only.
- **No `UPDATE` on `"consumerId"`**, so a reader cannot rename a position or
  take over another consumer's.
- **No sequence `USAGE`**: this table has no sequence.
- **No `INSERT` into `ObservationEvent`**: the observed reader stays read-only
  with respect to observations, so this does not create a second writer.
- **`cbdc_retention` is granted nothing**, as in every prior grant.
- **No new role, no schema change, no migration, no trigger.**

## 4. Why this does not weaken AD11-D5

The isolation property is *which family a role can read*. This touches only
*where a reader records its progress*. After it:

- `cbdc_app` still cannot read `ObservationEventObserved`;
- `cbdc_obs_reader_observed` still cannot read the synthetic view or the base
  table;
- the two families remain separated by privilege, for `ObservationEvent`.

The one new fact is that both roles can write their **own** consumer position
rows in a shared table. Positions are opaque XIDs and a consumer id; they
carry no observation data — no subject, rate, timestamp, source, hash or
envelope. A position row therefore leaks nothing across the boundary.

**Residual, stated plainly:** both roles can `SELECT` and `UPDATE` **any**
row of `ObservationConsumerPosition`, not only their own, because PostgreSQL
column privileges are not row privileges. One role could stall or rewind the
other's replay position. That is an availability concern inside one private
environment, not a provenance leak. Closing it needs row-level security, which
is a larger decision and is **not** proposed here.

## 5. Verification, if granted

1. `verify-db-roles.mjs` extended to assert the three grants and the absence
   of `DELETE`, `TRUNCATE` and any `ObservationEvent` privilege.
2. `observedStorage.test.ts`'s `DOCUMENTED LIMIT` test replaced by a real
   observed replay: register, read the captured row through
   `ObservationEventObserved`, deliver it to a subscriber accepting `["real"]`,
   commit the position, and assert a second pass delivers nothing.
3. An assertion that a `cbdc_app` publisher still never sees the observed row.
