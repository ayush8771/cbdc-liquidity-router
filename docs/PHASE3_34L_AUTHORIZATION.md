# Phase 3.4-L authorization — real observation storage, replay and distribution

**Status:** GRANTED, bounded, on the owner's instruction of 5 December 2026.
**AMENDED** the same day, on the owner's further instruction: the replay grant
of `PHASE3_34L_REPLAY_GRANT_PROPOSAL.md` is **approved and applied**, so S3's
blocker is lifted and replay and distribution of the observed family **are**
delivered (§2 S3 below, rewritten), and finding F-1's per-source late horizon is
**fixed** (§2 S6). §3's exclusions are otherwise unchanged, and the exclusion
"no privilege change" is narrowed to exactly the three granted statements.
**Branch:** `feature/phase3-target-b`. **No PR, no `main` merge, no deployment.**

## 0. What this record is, and why it exists

The owner asked for the bounded 3.4-L implementation in conversation, was told
that `docs/PROJECT_HANDOVER.md` and `CLAUDE.md` record 3.4-L as **NOT
authorized, each needing an authorization of its own**, and reaffirmed the
request with the bounds in §2. This file is that authorization, written before
any code, so the grant is on the record rather than in a chat log. It follows
the form of `PHASE3_33L_AUTHORIZATION.md`.

It authorizes **nothing beyond §2**, and §3's exclusions are part of the grant.

## 1. Prerequisites, checked

| Prerequisite | State |
|---|---|
| 3.3-L REACHED | Yes — `PHASE3_33L_EXIT.md` v1.1, X-1 |
| Gate 3 approved for `ecb.fx.reference` | Yes — `PHASE3_GATE3_APPROVAL.md` (EUR/USD, `fx_rate`, `scheduled`, `real`) |
| AD11-D5 provenance isolation for `ObservationEvent` | Yes — 3.3-L S2, two views, `cbdc_obs_reader_observed`, 101/101 live checks |
| A real response captured | Yes — `infra/ecb_fetch/evidence/ecb_single_fetch_20261205T105430Z.json`, EUR/USD `1.0801`, published 2026-12-04 |
| AD-1 component view | AD-1 Part 2 v0.7 covers 3.2–3.7 |

## 2. Scope — the owner's bounds, verbatim in effect

**S1. The trust boundary admits one real source.** `envelope.ts` currently
rejects every non-synthetic envelope with `not_synthetic`. It is extended to
admit **exactly one** real source — the Gate 3-approved `ecb.fx.reference`,
provenance `real`, transport `scheduled` — with all four AD-4 §3.2 markers
required to agree **in both directions**, mirroring the client rule 3.3-L S4
already proved. Every other real source stays rejected.

**S2. Storage.** A validated real observation is stored in `ObservationEvent`
through the existing acceptance path, as `cbdc_app`, which holds `INSERT` and
cannot read the row back. The duplicate lookup for the observed family runs on
`cbdc_obs_reader_observed` (`provenanceAwareLookup`, 3.3-L S2). No new table,
column, constraint, index, trigger or privilege.

**S3. Replay and distribution — DELIVERED (amended).** The observed family is
replayed and distributed on the observed reader's connection through the
existing `createReplayReader` / `createPublisher`, with no new mechanism.

This needed one privilege the observed reader did not hold: the replay reader
records its durable position in `ObservationConsumerPosition`, and
`cbdc_obs_reader_observed` held `SELECT` on one view and nothing else, so the
only role permitted to read the observed family was the only one that could not
record how far it had read. The minimal privilege was derived statement by
statement in `PHASE3_34L_REPLAY_GRANT_PROPOSAL.md`, and the owner **approved it
on 5 December 2026**, accepting its §4 residual. It is applied in
`infra/scripts/db-roles.sql`:

```sql
GRANT SELECT ("consumerId", "positionXid", "updatedAt")
  ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
GRANT INSERT ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
GRANT UPDATE ("positionXid", "updatedAt")
  ON "ObservationConsumerPosition" TO cbdc_obs_reader_observed;
```

**Nothing else is granted:** no `DELETE`, no `TRUNCATE`, no privilege of any
kind on `ObservationEvent`, no `UPDATE` on `"consumerId"`, no sequence, no new
role, no schema change, no migration, no trigger, and `cbdc_retention` is
granted nothing. V-10, V-11 and V-12 of `verify-db-roles.mjs` are unchanged and
still assert the observed reader cannot touch the base table, the synthetic view
or any other table; V-17 asserts the three new grants and their seven limits.

**AD11-D5 is not weakened.** The isolation property is *which family a role can
read*, and that is untouched: `cbdc_app` still cannot read
`ObservationEventObserved`, and the observed reader still cannot read the
synthetic view or the base table. A position row is an opaque XID, a consumer
id and a timestamp — no subject, rate, source, hash or envelope — which the test
`a position row written by one role cannot be read as the other family's data`
asserts on the live column set.

**ACCEPTED RISK, on the owner's instruction, stated at its worst.** PostgreSQL
column privileges are not row privileges, so `cbdc_app` and
`cbdc_obs_reader_observed` can each read and advance **any** row of
`ObservationConsumerPosition`, not only their own. Rewinding another consumer's
position is harmless — it redelivers. Advancing one **past rows that consumer
never read is loss**: nothing selects them again. `cbdc_app` has held that
capability on this table since 3.7-S, so the grant adds a second role, not a new
risk class.

**The cross-family case is closed in code, not merely accepted.** The table is
keyed on `consumerId` alone and carries no family column, while the rows a pass
can see are decided by the view its privilege allows — so two readers sharing a
consumer id across the two views would have shared one row, and whichever
committed first would have carried the other past unread rows. The adversarial
review of this change found it. `replayStore.ts`'s `positionKeyFor` namespaces
the **observed** family's key, so the two families can never address one row;
the synthetic family keeps the bare consumer id, so every position already
stored and every existing consumer is unchanged. The test *an observed and a
synthetic reader sharing a consumer id own different rows* asserts it live, and
two pre-existing tests that addressed an observed reader's row by its bare
consumer id now name `reader.positionKey` — their assertions are unchanged.

What is **accepted** is the remainder: one role interfering with another
consumer of its **own** family, inside the one private development environment
(D-16). Closing that needs row-level security, which is a larger decision and is
**not authorized here**. It is carried as a limitation of this slice.

What is delivered on the read side: the stored observation is replayed and
delivered to a subscriber accepting `["real"]` on the observed role, the position
is committed and a second pass delivers nothing (idempotent, at-least-once); a
`cbdc_app` publisher pass is proved **not** to see it; an observed replay run
with both families present delivers the observed row only; and a mixed-family
request is proved to be refused rather than half-served.

**S4. The fixture is the only data.** The captured response is used; **no new
provider request is made**, by anything, at any point. The bytes are a
reconstruction **verified against the recorded SHA-256**
(`19ee5c1a…3021`, 133 bytes, CRLF), so they are byte-for-byte what the
provider returned.

**S5. Live fetching stays disabled** until the ledger's concurrency and
persistence risks are controlled. `ECB_FX_ADAPTER` remains **off by default**,
the ingestion service continues to **refuse** a real source outright, and the
only code that can open a provider connection stays in `infra/ecb_fetch/`,
outside every build context.

**S6. Per-source late horizon (amended; finding F-1 fixed).** The acceptance
path's horizon is chosen per `source_id`: `ecb.fx.reference` uses its own
profile's `unavailable_after_ms` (**7 days**, D-G3-11's approved figure) and
every other source keeps `LATE_HORIZON_MS` (24 h), so **no synthetic default
changes**. An explicitly passed `horizonMs` still wins. Without this, a daily
publication fetched after a weekend or a TARGET closing day is 48 h or more old,
the acceptor answers `late_outside_retention` and **stores nothing** — Monday's
rate silently dropped. Both directions are asserted: the three-day-old
publication is stored as `late` on the default path, and refused and stored
nowhere when the 24 h figure is passed explicitly.

**Known mislabel, not fixed here:** `bucketFor`'s coarsest late bucket is
`le_24h`, so a three-day-old publication inside the new horizon is *counted*
under `le_24h`. The counter name is from AD-2's bucket set and renaming or
extending it changes a metric contract, which this slice is not authorized to
do. It affects a counter label only — the event is stored and classified
correctly.

### 2.1 Owner decisions

- **D-1** Proceed with 3.4-L bounded as above, on the captured fixture.
- **D-2** Live fetching stays off; the ledger's no-lock limit (recorded as a
  `shortcut:` in `infra/ecb_fetch/ceiling_ledger.py`) is **not** closed here
  and gates any scheduled or concurrent real fetching.
- **D-3** Provenance isolation is preserved as 3.3-L S2 built it: the boundary
  is the **privilege**, and no code path may read the observed family on
  `cbdc_app`.
- **D-4** Quarantine rules are preserved: see §3.
- **D-5** Everything is behind a flag that is **off by default** (D-24).
- **D-6** *(amendment)* The replay grant is **approved** as derived, and its §4
  cross-role cursor residual is **accepted and documented** rather than closed:
  row-level security is not authorized here.
- **D-7** *(amendment)* The ECB late horizon is wired **per source** at 7 days;
  every other source keeps the 24 h default, which is unchanged.

## 3. Exclusions — part of the grant

1. **No `fx_rate` quarantine release.** AD-12 §6.2 leaves it **[OPEN]**. An
   envelope whose `validation.status` is not `validated` is **refused and not
   stored**, exactly as 3.3-L R-2 left it. No release workflow, no second
   reviewer, no change to the 3.6-S intake, which validates `announcement` and
   `bank_holiday` only and **never `fx_rate`**.
2. **No privilege, role, schema, migration, trigger or definer function** —
   amended to exactly the **three** granted statements of §2 S3 and nothing
   else. No role, schema, migration, trigger or definer function, and no
   privilege on any other object.
3. **No second real source**, and no `derived` or `assumed` class (3.3-L X-2).
4. **No display of a real value.** 3.3-L S4 built the labelling capability;
   this slice does not put a real value on a dashboard, and `ppoProjected`
   stays disabled and the OpenAPI files stay DRAFT.
5. **No network, no egress, no transport, no credential** in the backend or the
   ingestion package.
6. **Gates 1, 2 and 4 stay CLOSED.** Gate 3 stays approved for one source.
   Nothing is exposed beyond host loopback.
7. **No capacity or latency claim.** Exit criterion 9's evidence is 3.7-S's and
   is not re-established here.
8. **No retention**, which stays unenforced.

## 4. Acceptance criteria

1. A real `ecb.fx.reference` envelope carrying the captured figure validates,
   normalizes and stores, as `cbdc_app`.
2. The same envelope with any one of the four markers disagreeing is
   **rejected**, and so is every other real `source_id`.
3. The stored row is **unreadable** on `cbdc_app` and readable on
   `cbdc_obs_reader_observed` — asserted live, not by predicate.
4. A replay on the observed connection delivers it; a replay on `cbdc_app`
   does not see it at all.
5. A mixed-family replay request is **refused**, not half-served.
6. A non-`validated` real envelope is refused, stored nowhere, and no release
   path exists.
7. The figure is byte-identical end to end: `1.0801`, unrounded, unscaled,
   uninverted, never crossed.
8. D-24 defaults unchanged with the flag absent; the ingestion service still
   refuses a real source; no provider request is made by any test.

## 4.1 Findings

**F-1 FIXED (amended). The late horizon does not fit a daily publication.** The acceptance path's
`LATE_HORIZON_MS` is **24 hours**, tuned for the D-24 synthetic stream at about
2 events/s. A daily reference rate is routinely older: fetched the next morning
it is ~17 h, and after a weekend or a TARGET closing run it is **48 h or more**,
at which point the acceptor returns `late_outside_retention` and **stores
nothing**. The ECB profile's own figures say otherwise —
`ECB_PROFILE.unavailable_after_ms` is **7 days**. The integration test therefore
**would** silently drop Monday's publication. The amendment wires the horizon
per source in `acceptance.ts` (`lateHorizonFor`), so the tests no longer pass a
horizon at all and the default path is what they exercise. See §2 S6.

**F-2 FIXED (amended). Observed replay privilege** — the grant is approved and
applied; see §2 S3, which also records the accepted residual.

## 5. Flag

`OBSERVED_INGEST` — **off by default**. Absent, the acceptance path admits
synthetic envelopes only and behaves exactly as 3.4-S approved.

## 6. Verification of the amendment

Against a live PostgreSQL 18 with the migrations and `db-roles.sql` applied, on
the captured fixture, **no provider request made by anything**:

- `node scripts/verify-db-roles.mjs` (cbdc_app and the observed reader):
  **107/107 privilege checks as specified, RESULT: OK**, V-17 included.
  `FOR UPDATE NOWAIT` in the exact form `read()` issues it is **allowed** under
  the column-scoped `UPDATE` — measured, not assumed.
- `node --import tsx --test test/integration/observedStorage.test.ts`:
  **15 pass, 0 fail**.
- `node scripts/run-tests.mjs`: **2369 pass / 0 fail / 0 skipped** (unit) and
  **67 pass / 0 fail / 0 skipped** (integration).

Still true after the amendment: Gates 1, 2 and 4 **CLOSED**, Gate 3 approved for
one source, `OBSERVED_INGEST` and `ECB_FX_ADAPTER` **off by default**, no
network or credential in the backend, and **no PR, no `main` merge, no
deployment**.
