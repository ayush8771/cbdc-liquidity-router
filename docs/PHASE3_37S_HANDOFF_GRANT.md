# Phase 3.7-S — authorization and derivation of the `cbdc_app` handoff grants

**Status: GRANTED by the project owner, 5 December 2026**, on branch `feature/phase3-target-b`.
This records one authorization and its complete derivation. It authorizes **no other privilege,
no role, no schema change, no trigger, no policy and no milestone**, and **no gate passes**: all
four stay **CLOSED**. Operation stays **synthetic-only** in the private environment (**D-16**,
**D-17**), and the **D-24 defaults are unchanged**.

## 1. What the owner authorized

> "I authorize minimal `cbdc_app` grants for `ObservationEvent`, `ObservationConsumerPosition` and
> `ObservationHandoffCursor`. Inspect actual queries and grant only required operations. No
> DELETE, broad privileges, new roles or schema changes. Record the authorization and preserve
> AD11-D5's unresolved provenance-isolation limitation."

Three tables, the operations the code actually performs and nothing else.

## 2. Why it was needed — a demonstrated failure, not a prediction

Acceptance item **A-10** asks for one Compose run with every 3.4-S, 3.5-S and 3.6-S feature on at
once, which **3.4-S limitation L-7** records as never done. The first attempt, with the backend on
the review overlay's **`cbdc_app`** connection and `OBSERVATIONS_HANDOFF=on`, **did not boot**:

```
P2010 / 42501  ERROR: permission denied for table ObservationHandoffCursor
   at Object.load  (dist/observations/replayStore.js:141)
   at Object.start (dist/observations/handoffClient.js:100)
   at Object.start (dist/observations/handoffRunner.js:65)
```

The backend exits **1** at start-up. So the **durable handoff and the pilot's role split were
mutually exclusive**, which is exactly the gap **3.5-S's exit record** disclosed — "the same
privilege gap stays open for 3.4-S's P-2 and P-4 tables" — now **demonstrated** by running it.

## 3. The derivation, statement by statement

Every privilege below comes from a statement in `services/backend/src/observations/replayStore.ts`.
Nothing is granted that no statement needs.

| Table | Statement | Needs |
|---|---|---|
| `ObservationEvent` | `INSERT ... ON CONFLICT ("eventId") DO NOTHING RETURNING "seq"` | **INSERT**, and **SELECT** for the `RETURNING` |
| `ObservationEvent` | `SELECT "payloadHash" ... WHERE "eventId" = $1` | **SELECT** |
| `ObservationEvent` | `SELECT min("insertedAt")`, and the replay window's row scan | **SELECT** |
| `ObservationEvent` | `seq` is `BIGSERIAL` (`@default(autoincrement())`) | **USAGE** on `ObservationEvent_seq_seq` — line 49 of `db-roles.sql` revokes every sequence, so it is named explicitly rather than by a blanket `ALL SEQUENCES` grant |
| `ObservationConsumerPosition` | `INSERT ... ON CONFLICT ("consumerId") DO NOTHING` | **INSERT** |
| `ObservationConsumerPosition` | `SELECT "positionXid" ... FOR UPDATE NOWAIT` | **SELECT**, and **UPDATE** (PostgreSQL requires it for a row lock) |
| `ObservationConsumerPosition` | `UPDATE SET "positionXid", "updatedAt"` | **UPDATE** on those two columns |
| `ObservationHandoffCursor` | `SELECT "position", "instanceId"` | **SELECT** |
| `ObservationHandoffCursor` | `INSERT ... ON CONFLICT ("sourceId") DO UPDATE SET "position", "instanceId", "updatedAt"` | **INSERT** and **UPDATE** on those three columns |
| `ObservationHandoffCursor` | `UPDATE SET "position", "instanceId", "updatedAt"` | **UPDATE** on those three columns |

The resulting block, in `infra/scripts/db-roles.sql`:

```sql
GRANT SELECT, INSERT ON "ObservationEvent" TO cbdc_app;
GRANT USAGE ON SEQUENCE "ObservationEvent_seq_seq" TO cbdc_app;
GRANT SELECT, INSERT ON "ObservationConsumerPosition", "ObservationHandoffCursor" TO cbdc_app;
GRANT UPDATE ("positionXid", "updatedAt") ON "ObservationConsumerPosition" TO cbdc_app;
GRANT UPDATE ("position", "instanceId", "updatedAt") ON "ObservationHandoffCursor" TO cbdc_app;
```

## 4. What is deliberately NOT granted

- **No DELETE and no TRUNCATE** on any of the three. Nothing in the handoff path removes a row,
  and **`cbdc_retention` is given nothing here**, so **no role in the system can delete an
  observation event** or move a cursor back by deleting it. Retention of P-2 stays **DEFERRED**,
  exactly as owner decision **D-5** leaves it for the review tables.
- **No UPDATE at all on `ObservationEvent`**: it stays **append-only by privilege**, like
  `QuarantinedEvent`, `ReviewRecord` and `ReviewerIdentity`.
- **The UPDATE on the two cursors is COLUMN-SCOPED**, in the style `db-roles.sql` already uses for
  `engineResponse`. `consumerId` and `sourceId` — the identities the compare-and-set depends on —
  **cannot be rewritten by the application**, so a position can advance but an identity cannot be
  forged.
- **No new role, no schema change, no migration, no trigger, no policy, no view, and no widening
  of any existing grant.** Only privileges on three existing tables and one existing sequence.
- **No blanket `ALL TABLES` or `ALL SEQUENCES` grant.**

## 5. The limitation this does NOT close — AD11-D5

**AD11-D5's table-or-schema plus role separation of synthetic from observed data is still NOT
implemented, and this grant does not change that.** Synthetic rows stay held apart from observed
data **by query and by a CHECK constraint, not by privilege**, exactly as **3.4-S exit L-5** and
**3.6-S L-2** record. `cbdc_app` now has the same access to a synthetic row as it would to an
observed one, so the grant **neither creates nor closes** that isolation. **Real observed data must
not be admitted on this path** (D-16, D-17). The decision stays open and is unaffected by this
authorization.

## 6. What it unblocks, and what stays unmet

It unblocks **A-10 under `cbdc_app`**, which is the configuration the pilot would use. It does not
make any other criterion met: **official exit criterion 9 is not claimed here**, `AD-11 Part A`
stays the only database enforcement in effect, **Gate 2 stays CLOSED and no knowledge is written**,
and the `ContextClaim` grant of 3.5-S is unchanged.
