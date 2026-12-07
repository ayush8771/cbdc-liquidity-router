# Phase 3.4-L — minimal privilege proposal for observed-family replay

**Status: GRANTED and APPLIED.** The owner approved §2.1's three statements on
5 December 2026, accepting §4's residual, and amended the 3.4-L authorization
accordingly (`PHASE3_34L_AUTHORIZATION.md` §2 S3 and §6). The statements are in
`infra/scripts/db-roles.sql`, asserted live as V-17 by
`services/backend/scripts/verify-db-roles.mjs` (**107/107**), and the blocker
test they unblocked is replaced by a real observed replay.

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

It was asserted, not asserted-as-prose: `observedStorage.test.ts`'s test
`DOCUMENTED LIMIT: observed replay is blocked by privilege` was written to fail
the day a grant made it pass. The grant was made, that test failed as designed,
and it is now the real replay test §5 item 2 specifies.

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

**Residual, stated plainly and corrected on review:** both roles can `SELECT`
and `UPDATE` **any** row of `ObservationConsumerPosition`, not only their own,
because PostgreSQL column privileges are not row privileges. Rewinding another
consumer's position merely redelivers; advancing one **past rows that consumer
never read is loss** — the original wording ("stall or rewind … an availability
concern") understated it, and the adversarial review of the implementation said
so. `cbdc_app` has held this capability here since 3.7-S, so the grant adds a
second role, not a new risk class.

The **cross-family** case — two readers sharing a consumer id across the two
views, where one commit carries the other past unread rows of the other family —
is the one this grant made reachable, and it is **closed in code**:
`replayStore.ts`'s `positionKeyFor` namespaces the observed family's key, the
synthetic family keeps the bare consumer id, and a test asserts the two rows are
distinct. What remains accepted is interference between two consumers of the
**same** family inside one private environment. Closing that needs row-level
security, which is a larger decision and is **not** proposed here.

The three granted columns are the whole table today, so the column list is not a
narrowing but a ratchet: a fourth column added later would be unreadable, which
fails a query rather than leaking, and `observedStorage.test.ts` asserts the
column set so the drift is caught.

## 5. Verification, as carried out

All three were done against a live PostgreSQL 18 with the migrations and
`db-roles.sql` applied, on the captured fixture and with **no provider
request**: `verify-db-roles.mjs` **107/107, RESULT: OK** (V-17, seven checks,
including `FOR UPDATE NOWAIT` in the form `read()` issues it — a column-scoped
`UPDATE` does satisfy it, which this measured rather than assumed), and
`observedStorage.test.ts` **15/15**.


1. `verify-db-roles.mjs` extended to assert the three grants and the absence
   of `DELETE`, `TRUNCATE` and any `ObservationEvent` privilege.
2. `observedStorage.test.ts`'s `DOCUMENTED LIMIT` test replaced by a real
   observed replay: register, read the captured row through
   `ObservationEventObserved`, deliver it to a subscriber accepting `["real"]`,
   commit the position, and assert a second pass delivers nothing.
3. An assertion that a `cbdc_app` publisher still never sees the observed row.
