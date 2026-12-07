# Phase 3.4-L exit record — GRANTED

**Status: `[GRANTED — 3.4-L REACHED]`. v1.1, 5 December 2026.** The owner
granted **X-1** on **5 December 2026**, **strictly within this record's
documented scope and its §7 limitations**: the grant covers what §1 to §6
evidence and nothing beyond it. Branch `feature/phase3-target-b`. Evidence
commit **`536c1c4`**. Prepared under **D-26**: **no independent human review
exists for this document, and D-20 is NOT satisfied.**

**This is a milestone exit, not a gate.** **Gates 1, 2 and 4 remain CLOSED**,
and Gate 3 remains approved for the one source.

**What 3.4-L delivers:** the real observation captured in 3.3-L is **stored,
replayed and distributed** inside the private environment, on a connection that
can read the observed family and on no other. It is the first time real data
travels the project's own observation path. **No provider request was made by
anything in this milestone** — the single 3.3-L response is the only data, used
from a fixture verified against its recorded SHA-256.

## 1. The authorized work

| Slice | State | Evidence |
|---|---|---|
| **S1** trust boundary admits one real source | **DONE** | `envelope.ts` `isApprovedObservedFxSource`; all four AD-4 §3.2 markers must agree in both directions |
| **S2** storage as `cbdc_app`, duplicate lookup on the observed role | **DONE** | `observedStorage.test.ts`; `provenanceAwareLookup` |
| **S3** replay and distribution on the observed role | **DONE** — was BLOCKED, the blocker is the grant below | `observedStorage.test.ts`, 16 tests |
| **S4** the fixture is the only data | **DONE** | `test/helpers/ecbFixture.ts`, 133 CRLF bytes verified against `19ee5c1a…3021` |
| **S5** live fetching stays disabled | **PRESERVED** | `ECB_FX_ADAPTER` off by default; the only code that can open a connection stays in `infra/ecb_fetch/`, outside every build context |
| **S6** per-source late horizon (**F-1 fixed**) | **DONE** | `lateHorizonFor` in `acceptance.ts`; asserted in both directions |

The authorization and its amendment are `docs/PHASE3_34L_AUTHORIZATION.md`
(**D-1 to D-7**). The privilege grant is derived statement by statement in
`docs/PHASE3_34L_REPLAY_GRANT_PROPOSAL.md`, which the owner **granted on 5
December 2026**, accepting its residual.

## 2. The privilege grant, in full

Three statements, in `infra/scripts/db-roles.sql`, for
`cbdc_obs_reader_observed`:

```sql
GRANT SELECT ("consumerId", "positionXid", "updatedAt")
  ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
GRANT INSERT ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
GRANT UPDATE ("positionXid", "updatedAt")
  ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
```

**Why it was needed, demonstrated rather than described:** the only role
permitted to read the observed family was the only role that could not record
how far it had read. Before the grant the attempt failed with
`permission denied for table ObservationConsumerPosition`, and that refusal was
asserted live so it could not rot.

**Nothing else is granted.** No `DELETE`, no `TRUNCATE`, no privilege of any
kind on `ObservationEvent`, no `UPDATE` on `"consumerId"`, no sequence, no new
role, no schema change, no migration, no trigger; `cbdc_retention` is granted
nothing. V-10, V-11 and V-12 are unchanged and still assert the observed reader
cannot touch the base table, the synthetic view, or any other table.

**AD11-D5 is not weakened.** The isolation property is *which family a role can
read*, and it is untouched: `cbdc_app` still cannot read
`ObservationEventObserved`, and the observed reader still cannot read the
synthetic view or the base table. A position row is a consumer id, an opaque XID
and a timestamp — no subject, rate, source, hash or envelope.

## 3. The acceptance criteria

| # | Criterion | State |
|---|---|---|
| 1 | a real `ecb.fx.reference` envelope validates, normalizes and stores as `cbdc_app` | **MET** |
| 2 | any one of the four markers disagreeing is rejected, and so is every other real `source_id` | **MET** |
| 3 | the stored row is unreadable on `cbdc_app` and readable on the observed role, asserted live | **MET** |
| 4 | a replay on the observed connection delivers it; a replay on `cbdc_app` does not see it | **MET** |
| 5 | a mixed-family replay request is refused, not half-served | **MET** |
| 6 | a non-`validated` real envelope is refused, stored nowhere, no release path exists | **MET** |
| 7 | the figure is byte-identical end to end: `1.0801`, unrounded, unscaled, uninverted, never crossed | **MET**, on the stored row and on the delivered row |
| 8 | D-24 defaults unchanged with the flag absent; the ingestion service still refuses a real source; no provider request by any test | **MET** |

## 4. The defect this milestone found and fixed

The adversarial review of the grant found a **latent event-loss path the grant
itself created**, and it is the most important thing in this record.

`ObservationConsumerPosition` is keyed on `consumerId` alone and carries no
family column, while the rows a replay pass can see are decided by the view its
privilege allows. Two readers sharing one consumer id across the two views would
therefore have shared **one** row meaning **two different unread sets**:
whichever committed first would have carried the other **past rows it never
read**. Nothing selects those rows again — that is **loss**, not the redelivery
the module's at-least-once design absorbs. `FOR UPDATE NOWAIT` does not prevent
it, and neither does the compare-and-set, which enforces only equality with the
expected value.

**Fixed in code, not accepted:** `positionKeyFor` in `replayStore.ts` namespaces
the **observed** family's durable key. The synthetic family keeps the bare
consumer id, so every position already stored and every existing consumer is
unchanged. Within one family a shared consumer id remains the designed
behaviour: same view, same rows, redelivery at worst. The test *an observed and
a synthetic reader sharing a consumer id own different rows* asserts it live.

Two pre-existing tests addressed an observed reader's row by its bare consumer
id and now name `reader.positionKey`. **Their assertions are unchanged**, and no
test was removed, relaxed or skipped.

## 5. Tests and verification

All against a live **PostgreSQL 18** with the migrations and `db-roles.sql`
applied, on the captured fixture, **no provider request made by anything**:

| What | Result |
|---|---|
| `node scripts/verify-db-roles.mjs` (cbdc_app + the observed reader) | **107/107 privilege checks as specified, RESULT: OK** |
| V-17, the grant's own seven checks | SELECT, INSERT, UPDATE and **`FOR UPDATE NOWAIT` in the form `read()` issues it** allowed; `consumerId` UPDATE, DELETE and TRUNCATE denied |
| `observedStorage.test.ts` | **16 pass, 0 fail** |
| `node scripts/run-tests.mjs` | **2370 unit** and **68 integration** pass, **0 fail, 0 skipped** |
| `services/ingestion` | **1695 passed** |
| `check_import_boundaries.py` | AD-6 B-3 import rules hold |
| `tsc --noEmit` | clean |

**A column-scoped `UPDATE` does satisfy `SELECT … FOR UPDATE`** — measured here,
not assumed from the grant.

## 6. CI

Commit **`536c1c4`**: **21 check runs, 19 success, 2 skipped, 0 failures**, on
**attempt 1**, with no rerun. `tests`, `phase2-docker`, `phase3-oidc-smoke` and
`phase3-observations` all success.

## 7. What is **not** claimed, and the accepted limitations

These are limitations **of the proposed grant**, not work promised later in this
milestone.

| # | Limitation |
|---|---|
| **L-1** | **Same-family cursor interference is accepted, not closed.** PostgreSQL column privileges are not row privileges, so each role can read and advance **any** row of `ObservationConsumerPosition`. Rewinding redelivers; advancing past unread rows is loss. The **cross-family** case is closed by `positionKeyFor` (§4); what remains is one consumer of a family interfering with another of the **same** family, inside the one private environment (D-16). Closing it needs row-level security, which is **not authorized** |
| **L-2** | **`cbdc_app` already held this capability** on this table from 3.7-S, so the grant adds a second role, not a new risk class — and it does **not** make the capability safe |
| **L-3** | **AD11-D5 is closed for `ObservationEvent` only.** `ContextClaim`, the three 3.6-S review tables and the two cursor tables are still held apart by query and a CHECK constraint, **not by privilege** |
| **L-4** | **No real value has been displayed.** 3.3-L S4 built the labelling capability; no dashboard carries a real value, `ppoProjected` stays disabled and the OpenAPI files stay **DRAFT** |
| **L-5** | **`fx_rate` quarantine release stays `[OPEN]`** (AD-12 §6.2). A non-`validated` real envelope is refused and stored nowhere; there is **no release workflow and no second-reviewer rule** |
| **L-6** | **No real network fault has been exercised.** The live-transport set — TLS handshake failure, DNS failure, socket reset, redirect following, **A-9 T-5 egress** — stays outstanding, and **S6 TLS/HSTS is not implemented** |
| **L-7** | **No capacity or latency evidence** for this path. Nothing here was timed or loaded; exit criterion 9's evidence is 3.7-S's and is not re-established |
| **L-8** | **Distribution is in-process.** `createPublisher` is a function call — no socket, broker, HTTP hop, credential or egress — and **it is not wired into the running service**. No production code constructs a replay reader at all |
| **L-9** | **Delivery is at-least-once with an idempotent effect, never exactly-once.** A crash between delivery and position persistence redelivers that window |
| **L-10** | **The `le_24h` late bucket is now a mislabel** for a publication inside the new 7-day horizon. The bucket names are AD-2's metric contract, and changing them is **not authorized**; it affects a counter label only — the event is stored and classified correctly |
| **L-11** | **The late horizon is keyed on one literal `source_id`.** A second real source would silently inherit the 24 h default until it is given a horizon of its own |
| **L-12** | **`positionKeyFor` changes the durable key for observed readers.** A position row written by an earlier build would be orphaned and that consumer would restart at the current watermark. Harmless here only because no production code creates one |
| **L-13** | **Retention is unenforced** for every table, and no role gained a deletion privilege |
| **L-14** | **`verify-db-roles.mjs` leaves a permanent row** (`verify-obs-position`) in `ObservationConsumerPosition`: no role in the system holds `DELETE` there. Re-runs are idempotent, and this follows the file's existing practice |
| **L-15** | **D-20 is NOT satisfied** and no independent approval is claimed (**D-26**). The suites and the live probes are a mechanical check, and **a mechanical check is not human review** |

## 8. Grant

| # | To be granted | Owner decision |
|---|---|---|
| **X-1** | **Phase 3.4-L exit REACHED**, on §1 to §6's evidence and subject to §7's limitations | ☑ **GRANTED** 5 December 2026 |

**What the grant does not extend to:** it is **not** a gate. **Gates 1, 2 and 4
stay CLOSED**; Gate 3 stays approved for this **one** source; the **D-24
defaults are unchanged** — the generator and `GET /v1/latest` are still the
service default, and `OBSERVED_INGEST`, `ECB_FX_ADAPTER`, `OBSERVATIONS_HANDOFF`,
`CONTEXT_CLAIMS`, `OBSERVATIONS_ROUTE_STATUS`, `REVIEW_QUEUE`, `OBSERVABILITY`
and `CBDC_INGESTION_LOAD_MODE` are all **off by default**, with `VITE_T6_PROBE`
harness-only. **No knowledge is written**; ScrapeGraphAI and C-13 stay
unapproved. **3.5-L, 3.6-L and 3.7-L remain NOT authorized**, each needing an
authorization of its own. **No PR, no `main` merge, no deployment.**
