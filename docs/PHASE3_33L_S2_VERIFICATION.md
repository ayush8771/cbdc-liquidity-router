# Phase 3.3-L S2 — live verification against real PostgreSQL

**Status: v1.0, 5 December 2026.** Branch `feature/phase3-target-b`. Prepared under **D-26**: no
independent human review exists for this document. Evidence for owner approval **M-1 to M-4** of
`PHASE3_33L_S2_MIGRATION_PROPOSAL.md` v1.2.

## 1. What was run, and where

A **scratch PostgreSQL 16 container** on host loopback (`127.0.0.1:55433`), created for this check
and holding nothing else. Nothing was applied to any existing stack, and no published port was
added to any Compose service.

```
docker run -d --name cbdc-33l-pg ... -p 127.0.0.1:55433:5432 postgres:16-alpine
npx prisma migrate deploy                     # 9 migrations, including 20261205090000
node scripts/apply-db-roles.mjs               # 28 role statements, four password FILES
node scripts/verify-db-roles.mjs              # V-1 to V-16
node --import tsx --test test/integration/provenanceIsolation.test.ts   # R-A to R-D
```

The four role passwords and the three connection strings were throwaway values in files under the
session's scratch directory. **No credential is in this repository, in any image, in any
environment variable of a committed file, or in this document.**

## 2. Result

| Check | Result |
|---|---|
| `prisma migrate deploy` | **9 migrations applied**, the ninth `20261205090000_phase33l_provenance_views` |
| `apply-db-roles.mjs` | **28 role statements applied** in one transaction |
| **V-1 to V-16**, `verify-db-roles.mjs` | **101/101 privilege checks as specified. RESULT: OK** |
| **R-A to R-D**, `provenanceIsolation.test.ts` | **14 tests, 14 passed, 0 failed** |
| Backend unit suite, no database | **2 328 passed, 0 failed** |
| Backend integration suite, this database | **52 passed, 0 failed** (51 before this slice, plus B9a) |

Both halves of the boundary were asserted from **their own connections**: `cbdc_app` and
`cbdc_obs_reader_observed`. Every negative was asserted on its own, and every base-table data
column was asserted separately for both roles.

### 2.1 The four behaviours the owner named

| # | Behaviour | Evidence |
|---|---|---|
| **R-A** | **Same-event retries remain idempotent** | A synthetic retry and a **real** retry each return `duplicate` with one row and no second write; the real one is classified on the observed reader's connection. Holds under **both** conflict rules |
| **R-B** | **Different-payload conflicts are detected** | Same `event_id`, different `payloadHash`, same family → `conflict`, the first row kept and **byte-identical** afterwards, for synthetic and for real. Under the `event_id` rule the same input is a `duplicate` **by that rule's definition**, asserted explicitly rather than left ambiguous |
| **R-C** | **Cross-provenance collisions cannot be misclassified as duplicates** | Four cases — synthetic-then-real and real-then-synthetic, each under both rules — all `conflict`. The **premise is asserted too**: the row is there, it is in the other family, it is visible to its own family's lookup and `undefined` to the other's. `assumed` reads with the synthetic family and `derived` with the observed one |
| **R-D** | **Neither role reads the other family's event data or metadata** | `cbdc_app`: the observed view denied, and **each** of the nine base-table data columns denied on its own; its own view returns **zero** rows for an observed event. `cbdc_obs_reader_observed`: the synthetic view denied, the base table denied including `"seq"`, and every write denied. Plus the fail-closed case and the mixed-family refusal |

## 3. The one genuine finding, and the change it forced

**`ON CONFLICT ("eventId") DO NOTHING` was DENIED to `cbdc_app`.** The first verification run
failed on V-6 with `42501`, and the cause was isolated statement by statement against the live
database:

| Statement | As `cbdc_app` |
|---|---|
| `INSERT … ` (no conflict clause) | **allowed** |
| `INSERT … RETURNING "seq"` | **allowed** |
| `INSERT … ON CONFLICT ("eventId") DO NOTHING` | **DENIED** |
| `INSERT … ON CONFLICT DO NOTHING` | **allowed** |

**PostgreSQL requires `SELECT` on the columns named in a conflict target.** So the writer's upsert
cannot name `"eventId"` while base-table `SELECT` is `("seq")` alone — which is exactly what the
owner ruled. The proposal's §3 did not anticipate this, and v1.1 was wrong on it.

**Resolved without widening the grant**, as the ruling requires: the statement drops the inference
clause and uses target-less `ON CONFLICT DO NOTHING`.

**Why that is safe here, and the guard that keeps it safe.** Target-less `DO NOTHING` ignores a
violation of **any** unique index on the table. `ObservationEvent` has exactly two —
`ObservationEvent_pkey` on `"seq"`, always taken from the sequence and never supplied by this path,
and `ObservationEvent_eventId_key`. So in this path it can only fire on `eventId`. A third unique
constraint added later would silently widen what the statement swallows, so
**`verify-db-roles.mjs` now asserts that index set live** (check `V-6a`), and the check fails
rather than passing quietly. A violation it did swallow would still be reported as a **`conflict`**
with nothing stored, never as a success.

## 3.1 The second finding: "every class" is no longer readable

**One existing test failed for the right reason**, and it is worth recording because it is the
design working rather than a defect. `B9` built **one** publisher whose subscribers filtered by
class, so a single reader saw every class and the publisher's own filter decided who got what.
Under AD11-D5 the two families are read by **different roles through different views**, so one
reader reads **one** family and "every class" is not expressible. `createReplayReader` refuses a
mixed class list at construction, which is what the test hit.

**B9 now builds one publisher per family** and asserts the same property — the observed subscriber
sees zero synthetic events and the reverse — except that the separation is now a **privilege, not a
predicate** (P-3). **B9a** was added for the refusal itself.

**A subscriber that names no class is not refused.** It reads the family its connection may read —
the synthetic one for `cbdc_app` — because the privilege is what decides that. An observed
subscriber must name its classes **and** run on the observed reader's connection. Nine existing
3.4-S handoff and replay tests use unscoped subscribers and are unchanged by this.

## 4. What this verification does **not** establish

| # | Non-claim |
|---|---|
| **N-1** | **No capacity or latency evidence.** Nothing here was timed or loaded (X-8) |
| **N-2** | **The `real` rows are test fixtures**, written by the owner connection. No adapter, no network and no ECB request exists; S3 is not implemented |
| **N-3** | **AD11-D5 is closed for `ObservationEvent` only.** `ContextClaim`, the three 3.6-S review tables and the two cursor tables are still held apart by query and a CHECK constraint, not by privilege |
| **N-4** | **AD11-D11 stays open** (P-6): `cbdc_app` is both the writer and the synthetic reader. Option (c) remains the approved future design |
| **N-5** | **Retention stays unenforced**: no role gained a deletion privilege (X-7) |
| **N-6** | **N-7 of the proposal holds**: a duplicate racing an **uncommitted** first write may be reported as `conflict`. Nothing is stored twice either way |
| **N-7** | **This was verified on a scratch container, not on a deployed stack.** The CI stack now carries the fourth secret and the observed connection string, so `phase3-oidc-smoke` asserts the same checks there |
| **N-8** | **No independent review.** D-26; **D-20 is not satisfied** |
