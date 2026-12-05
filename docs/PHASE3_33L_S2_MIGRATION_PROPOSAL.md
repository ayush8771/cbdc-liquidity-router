# Phase 3.3-L S2 — the exact privilege migration, for owner approval

**Status: `[APPROVED AND APPLIED]`. v1.2, 5 December 2026.** The owner approved **M-1 to M-4**,
including the corrected `DuplicateLookup` design, on **5 December 2026**; §8 records it. The
migration, the roles, the views and the code changes are implemented on
`feature/phase3-target-b`, and the live evidence is `PHASE3_33L_S2_VERIFICATION.md`.
**No broader privilege than §2's was taken.** Branch `feature/phase3-target-b`.
Prepared under **D-26**: no independent human review exists for this document.

**v1.1 corrects v1.0's §3.** The owner ruled on 5 December 2026 that **base-table `SELECT` stays
limited to `"seq"`**, and that the `eventId`/`payloadHash` duplicate check runs **through the
provenance-specific views, on their authorized roles**. v1.0's three-column widening is
**withdrawn**. §3 is rewritten, §4's code change is new and §6 gains the four verifications the
owner named. **S1 is accepted and is not revisited here.**

**Authority.** The owner granted **G-3** on 5 December 2026 *in principle* and ruled under **R-3**
that this migration is **prepared for review and applied only on explicit approval**. It is the
3.3-L form of `PHASE3_34S4_MIGRATION_PROPOSAL.md` **Part C**, which was written and deliberately
left unapplied. **It alters AD-11 Part A, the only database enforcement in effect, and E-12 does
not cover it.**

**Until this is applied and asserted, the standing term of every synthetic milestone holds: real
observed data must not be admitted** (3.4-S L-5, 3.6-S L-2, 3.7-S). S3 onwards are blocked by the
binding order, and the ingestion service **refuses at startup** if the ECB source is selected
(`test_ecb_registry.py::test_starting_the_service_on_the_real_source_refuses_rather_than_substituting`).

---

## 1. What it changes, in one table

| # | Change | Kind |
|---|---|---|
| 1 | Two views over `ObservationEvent`, one per provenance family | **Additive** |
| 2 | `REVOKE SELECT ON "ObservationEvent" FROM cbdc_app`, replaced by `SELECT ("seq")` **and nothing else** | **Narrowing** — this is the part that needs the grant |
| 3 | `GRANT SELECT` on the **synthetic** view to `cbdc_app` only | **Additive** |
| 4 | A new login role `cbdc_obs_reader_observed`, with `SELECT` on the **observed** view and nothing else | **Additive** |
| 5 | Every application read moved from the base table to the views, the duplicate check **routed by provenance class to the role authorized for it** | **Code**, in the same slice |

**Not changed, and asserted afterwards:** `INSERT` on `ObservationEvent` stays with `cbdc_app`
(**P-6 / D-G3-12**: AD11-D11 option (a), the writer unchanged, for 3.3-L only). **No `DELETE`, no
`UPDATE`, no `TRUNCATE` for any role, on any table.** `cbdc_retention` is granted **nothing**. The
3.7-S handoff grants on `ObservationConsumerPosition` and `ObservationHandoffCursor` are untouched.
No table, column, constraint, index, trigger, definer function or schema is created, dropped or
altered. **No Phase 2 table is touched.**

## 2. The SQL, exactly as it would be applied

Migration directory: `services/backend/prisma/migrations/20261205T_phase33l_provenance_isolation/`.

```sql
-- Phase 3.3-L S2. AD11-D5 provenance isolation by privilege, not by predicate.
-- Owner grant G-3 of 5 December 2026; applied only on explicit approval (R-3).

-- 1. One view per provenance family. `security_invoker` is NOT set, so the view
--    runs with its owner's privileges: that is the whole mechanism — a grantee
--    reads the view without any privilege on the base table.
CREATE VIEW "ObservationEventObserved" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('real', 'derived');
CREATE VIEW "ObservationEventSynthetic" AS
  SELECT * FROM "ObservationEvent" WHERE "provenanceClass" IN ('synthetic', 'assumed');

-- 2. cbdc_app loses whole-table SELECT. `"seq"` is the ONLY base-table column
--    it may read, and it exists for `INSERT ... RETURNING "seq"` alone (§3).
REVOKE SELECT ON "ObservationEvent" FROM cbdc_app;
GRANT SELECT ("seq") ON "ObservationEvent" TO cbdc_app;

-- 3. The synthetic family, and NOT the observed one.
GRANT SELECT ON "ObservationEventSynthetic" TO cbdc_app;

-- 4. The observed reader: read-only, one view, no base-table privilege at all.
CREATE ROLE cbdc_obs_reader_observed LOGIN PASSWORD NULL;
GRANT USAGE  ON SCHEMA public TO cbdc_obs_reader_observed;
GRANT SELECT ON "ObservationEventObserved" TO cbdc_obs_reader_observed;
```

**The password is not in this file and not in any file.** The role is created with no password and
the secret is set out of band (§5), so **no credential enters source control** — R-4, AD-10.

**`SELECT *` freezes the column list at creation time.** A later column added to
`ObservationEvent` would be invisible to both views until they are recreated. Recorded here as a
known limit rather than discovered later; the alternative, an explicit column list, has the same
property and is noisier to review.

**Rollback** (if the owner withdraws approval after application):

```sql
REVOKE SELECT ON "ObservationEventObserved" FROM cbdc_obs_reader_observed;
REVOKE USAGE  ON SCHEMA public FROM cbdc_obs_reader_observed;
DROP ROLE cbdc_obs_reader_observed;
REVOKE SELECT ON "ObservationEventSynthetic" FROM cbdc_app;
REVOKE SELECT ("seq") ON "ObservationEvent" FROM cbdc_app;
GRANT  SELECT ON "ObservationEvent" TO cbdc_app;   -- the pre-3.3-L state
DROP VIEW "ObservationEventSynthetic";
DROP VIEW "ObservationEventObserved";
```

Rollback restores privileges exactly. **No data is created, moved or destroyed by either
direction**, which is why no backup step is listed: there is nothing to restore.

## 3. The duplicate check, corrected (owner ruling of 5 December 2026)

**`SELECT ("seq")` only, and the check goes through the views.** v1.0 proposed widening the column
grant to `"eventId"` and `"payloadHash"`; that is **withdrawn**.

**What `SELECT ("seq")` actually permits, which is less than it looks.** A PostgreSQL column
privilege covers every place the column is *referenced*, the `WHERE` clause included. So
`SELECT "seq" FROM "ObservationEvent" WHERE "eventId" = $1` is **denied** — it references
`"eventId"`. `cbdc_app` therefore has **no filtered base-table query at all**: the grant serves
`INSERT … RETURNING "seq"` and nothing else. That is a stronger boundary than v1.0's, not a
weaker one.

**The check is routed by the event's own provenance class, to the role authorized for that
family:**

| The event being persisted | Reads | As |
|---|---|---|
| `synthetic`, `assumed` | `"ObservationEventSynthetic"` | `cbdc_app`, its existing connection |
| `real`, `derived` | `"ObservationEventObserved"` | `cbdc_obs_reader_observed`, the read-only connection (§5) |

Both read exactly `SELECT "payloadHash" FROM <view> WHERE "eventId" = $1::uuid`.

**Why this classifies correctly, case by case.** The `ON CONFLICT ("eventId") DO NOTHING` insert
returning no row **proves a row with that `eventId` exists**; the view read then establishes
**which family it is in**. Those two facts together are enough:

| Case | View read | Classified | Why it is right |
|---|---|---|---|
| Same event retried, same family | the row, same hash | **`duplicate`** | Idempotent, as today |
| Same `eventId`, different payload, same family | the row, different hash | **`conflict`** | The payload-hash rule, as today |
| Same `eventId`, **other family** | **no row** | **`conflict`** | Existence is established by the conflict, the family by the view: a row invisible to the authorized reader of its own family is in the other one. **A cross-provenance collision can therefore never be read as a duplicate** |
| No row and no conflict | — | unreachable | The insert would have stored |

**The `event_id` conflict rule becomes class-aware too.** Today it returns `duplicate` on a
collision **without any read**, which under mixed provenance would call a cross-family collision a
duplicate — exactly what the owner's third requirement forbids. It now takes the same lookup and
ignores only the hash comparison: a row **in its own family** is a duplicate; **no row** is a
conflict. The rule's meaning on its own path — one `event_id` is one event — is unchanged.

**A lookup that fails is never a duplicate.** If the observed connection is absent or errors, the
error propagates; the event is not stored (the insert already did nothing) and is not reported as
a duplicate. With `OBSERVED_READER_DATABASE_URL` unset the real path does not start at all (§5
rule 2).

**Nothing is stored twice in any case.** `ON CONFLICT DO NOTHING` means the first row for an
`eventId` is kept and never overwritten, whatever the classification.
## 4. The minimal code change (P-4)

| Site | Today | After |
|---|---|---|
| `replayStore.ts:75` | `INSERT … RETURNING "seq"` | **Unchanged.** `SELECT ("seq")` covers the `RETURNING` |
| `replayStore.ts:93` | `SELECT "payloadHash" FROM "ObservationEvent" WHERE "eventId" = $1` | **Replaced** by the injected lookup below: the same statement against the class's **view**, on that family's role |
| `replayStore.ts:199` | `min("insertedAt") FROM "ObservationEvent"` | `"ObservationEventSynthetic"`, or `"ObservationEventObserved"` on the observed connection |
| `replayStore.ts:218` | the replay row read | Same |

**One new injected function, and one branch in `persistEvent`.** No new module, no class, no
client pooling of its own:

```ts
/** Looks up a stored event's payload hash **within its own provenance family**,
 *  on the role authorized for that family (§3). `undefined` means "not in this
 *  family", which — the insert having already conflicted — means the other one. */
export type DuplicateLookup =
  (eventId: string, provenanceClass: string) => Promise<string | undefined>;
```

```ts
// replayStore.ts, replacing the base-table read at :93
const existing = await lookup(event.eventId, event.provenanceClass ?? "synthetic");
if (existing === undefined) return { kind: "conflict" };   // other family, or gone
if (conflictRule === "event_id") return { kind: "duplicate" };
return existing === event.payloadHash ? { kind: "duplicate" } : { kind: "conflict" };
```

The `conflictRule === "event_id"` early return currently sits **before** the read; it moves
**after** it, which is the whole of the class-awareness fix.

```ts
// the wiring, once: the only place that knows about two connections
const lookup: DuplicateLookup = async (eventId, provenanceClass) => {
  const observed = provenanceClass === "real" || provenanceClass === "derived";
  const conn = observed ? requireObservedReader() : sql;   // fail closed (§5 rule 2)
  const view = observed ? "ObservationEventObserved" : "ObservationEventSynthetic";
  const rows = await conn.$queryRawUnsafe<{ payloadHash: string }>(
    `SELECT "payloadHash" FROM "${view}" WHERE "eventId" = $1::uuid`, eventId);
  return rows[0]?.payloadHash;
};
```

`persistEvent` takes `lookup` as a parameter; `acceptance.ts:80` passes the one the wiring built.
**Those are the only call sites** (`grep -rn persistEvent services/backend/src`), so the signature
change reaches two files.

**Verified**: `RETURNING` appears on `ObservationEvent` in exactly one place and names `"seq"`
only, so no write path needs another column. `scripts/a1b-probe.mjs` runs as a privileged role on
a throwaway database; it is a harness outside this boundary and is not changed.

**The class filter is no longer a predicate the caller chooses.** An observed-only query returns
zero synthetic rows **because the privilege makes the others unreadable** (P-3), not because a
`WHERE` clause was passed correctly.

## 5. The second credential (R-4)

| # | Rule |
|---|---|
| 1 | `OBSERVED_READER_DATABASE_URL`, a **local, git-ignored** environment secret. Never in source control, never in an image, never in a document, never logged |
| 2 | **Fail closed**: if the observed path is configured and the variable is absent or empty, the backend **refuses to start**. It never falls back to `cbdc_app` — a fallback would silently restore the boundary it exists to remove |
| 3 | The role is created **without a password** (§2); the secret is set out of band with `ALTER ROLE … PASSWORD`, by the operator, and appears in no artefact of this repository |
| 4 | `.gitignore` and `.dockerignore` are asserted to cover the file that holds it, by the test in §6 |

## 6. Verification plan — what `verify-db-roles.mjs` asserts live

Run as the live check, after application, exactly as 3.7-S's grant was verified. **Every negative
is asserted, not assumed** (P-2).

| # | Assertion | Expected |
|---|---|---|
| **V-1** | `cbdc_app`: `SELECT * FROM "ObservationEvent"` | **DENIED** — permission denied for column(s) |
| **V-2** | `cbdc_app`: `SELECT "subject"`, `"envelope"`, `"sourceTimestamp"`, `"insertedAt"`, `"provenanceClass"`, `"commitXid"`, `"sourceId"`, `"eventId"`, `"payloadHash"` from the base table, **each column on its own** | **DENIED**, one by one |
| **V-3** | `cbdc_app`: `SELECT "seq" FROM "ObservationEvent"` | **ALLOWED**; and `SELECT "seq" … WHERE "eventId" = $1` is **DENIED**, because the predicate references a column it may not read (§3) |
| **V-4** | `cbdc_app`: `SELECT * FROM "ObservationEventObserved"` | **DENIED** |
| **V-5** | `cbdc_app`: `SELECT * FROM "ObservationEventSynthetic"` | **ALLOWED** |
| **V-6** | `cbdc_app`: `INSERT INTO "ObservationEvent" … RETURNING "seq"` | **ALLOWED** — P-6, the writer is unchanged |
| **V-7** | `cbdc_app`: `UPDATE`, `DELETE`, `TRUNCATE` on `ObservationEvent` | **DENIED**, each separately |
| **V-8** | `cbdc_obs_reader_observed`: `SELECT * FROM "ObservationEventObserved"` | **ALLOWED** |
| **V-9** | `cbdc_obs_reader_observed`: `SELECT * FROM "ObservationEventSynthetic"` | **DENIED** |
| **V-10** | `cbdc_obs_reader_observed`: any `SELECT` on `"ObservationEvent"`, including `"seq"` | **DENIED** |
| **V-11** | `cbdc_obs_reader_observed`: `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` anywhere | **DENIED**, each separately |
| **V-12** | `cbdc_obs_reader_observed`: `SELECT` on `ObservationConsumerPosition`, `ObservationHandoffCursor`, `ContextClaim` and the three 3.6-S review tables | **DENIED**, each separately |
| **V-13** | `cbdc_retention` | **granted nothing**, unchanged |
| **V-14** | **P-3, end to end**: a real row and a synthetic row inserted, then the observed connection reads the observed view | **exactly the real row, zero synthetic rows** |
| **V-15** | The same, reversed: `cbdc_app` reads the synthetic view | **exactly the synthetic row, zero real rows** |
| **V-16** | The 3.7-S handoff grants | unchanged: `SELECT, INSERT` on the two cursor tables, the column-scoped cursor `UPDATE`, `USAGE` on the sequence |

### 6.1 The four behaviours the owner named

Each is a test, run against a database with the migration applied, with a **synthetic** row and a
**real** row present. The first three exercise `persistEvent` end to end; the fourth is pure
privilege.

| # | Requirement | Test |
|---|---|---|
| **R-A** | **Same-event retries remain idempotent** | Persist a synthetic event, persist the identical event again → `duplicate`, `seq` unchanged, one row. Repeat for a **real** event, whose lookup runs on `cbdc_obs_reader_observed` → `duplicate`. Also under **both** conflict rules |
| **R-B** | **Different-payload conflicts are detected** | Same `eventId`, different `payloadHash`, same family → **`conflict`**, never `duplicate`, and **no second row stored**. Run for synthetic and for real, under the `payload_hash` rule; under the `event_id` rule the same input is a `duplicate` **by that rule's definition**, which the test asserts explicitly rather than leaving ambiguous |
| **R-C** | **Cross-provenance collisions cannot be misclassified as duplicates** | Store a synthetic event, then persist a **real** event with the **same `eventId`** → **`conflict`** (the observed view shows no row). Then the reverse: a real row first, a synthetic event second → **`conflict`**. Asserted under **both** conflict rules, which is why the `event_id` early return moved after the lookup. **Four cases, each on its own** |
| **R-D** | **Neither role can read the other family's event data or metadata** | V-1, V-2, V-4, V-9, V-10 above, plus: for **every** column of `ObservationEvent` except `"seq"`, `cbdc_app` is denied on the base table **and** denied through `"ObservationEventObserved"`; and `cbdc_obs_reader_observed` is denied on the base table for **every** column including `"seq"`, and denied on `"ObservationEventSynthetic"`. Asserted column by column, from `information_schema.columns`, so a column added later is covered without editing the test |

**R-C's inference is asserted, not assumed.** The test also checks the premise it rests on: the
insert really did conflict (no row returned) and the row really is in the other family, read with
a privileged test connection — so a future change that made the lookup return `undefined` for a
*missing* row would fail the test rather than silently keep classifying it as a conflict.

**Also asserted, in the test suite rather than live:** the backend refuses to start without
`OBSERVED_READER_DATABASE_URL` when the observed path is configured (§5 rule 2); the ignore files
cover the secret (§5 rule 4); and no source file contains a connection string.

**V-14 and V-15 are the only assertions that insert a `real` row**, and they do so on the test
database, as part of applying and verifying this migration — not through the ECB adapter, which
does not exist.

## 7. What this does **not** do

| # | Non-claim |
|---|---|
| **N-1** | **It does not close AD11-D11.** Failure isolation is a different concern from provenance separation; `cbdc_app` remains **both** the writer and the synthetic reader, disclosed under **P-6**, with option (c) kept as the approved future design |
| **N-2** | **It grants no deletion privilege**, so **retention stays unenforced** for every table (X-7, 3.6-S L-3) |
| **N-3** | **It admits no real data by itself.** The ECB adapter does not exist; S3 follows this, and only after application and V-1 to V-16 pass |
| **N-4** | **It is not reviewed independently.** D-26; **D-20 is not satisfied** |
| **N-5** | **No capacity or latency evidence** is produced or claimed (X-8) |
| **N-6** | It does not change the 3.6-S review tables, `ContextClaim`, or any Phase 2 table |
| **N-7** | **A duplicate racing an uncommitted first write may be reported as `conflict`, not `duplicate`.** The lookup for a real event runs on a second connection, which cannot see another transaction's uncommitted row; the same is true today within one connection against another writer. **Nothing is stored twice** either way — `ON CONFLICT DO NOTHING` holds — so at-least-once delivery with an idempotent **effect** (3.4-S L-1) is unaffected. Recorded rather than fixed: the fix is a serialized writer, which is AD11-D11's concern and stays open (**N-1**) |

## 8. Approval requested

| # | To be granted | Owner decision |
|---|---|---|
| **M-1** | **Apply §2's migration** as written | ☑ **APPROVED** 5 Dec 2026 |
| **M-2** | **§3's corrected duplicate check**: base-table `SELECT ("seq")` only, the lookup routed through the provenance views on their authorized roles, and the `event_id` rule made class-aware | ☑ **APPROVED** |
| **M-3** | **§4's code change**, in the same slice: the injected `DuplicateLookup`, two files | ☑ **APPROVED** |
| **M-4** | **§5's credential handling** | ☑ **APPROVED** |

**§8 is complete. Applied under that approval, and no further privilege, role, view, schema or
contract change was made.**
