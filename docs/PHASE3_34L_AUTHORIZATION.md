# Phase 3.4-L authorization — real observation storage, replay and distribution

**Status:** GRANTED, bounded, on the owner's instruction of 5 December 2026.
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

**S3. Replay and distribution — BLOCKED, not delivered.** The intent was to
replay and distribute the observed family on the observed reader's connection
through the existing `createReplayReader` / `createPublisher`. It cannot be
done under §3's exclusion 2: the replay reader records its durable position in
`ObservationConsumerPosition`, and `cbdc_obs_reader_observed` holds `SELECT` on
one view and **nothing else**, while `cbdc_app` — which can write that table —
cannot read the observed view at all, which is the isolation itself.

The minimal privilege is derived statement by statement in
`PHASE3_34L_REPLAY_GRANT_PROPOSAL.md` and is **PROPOSED, not applied**. The
refusal is **asserted live** in `observedStorage.test.ts`
(`permission denied for table ObservationConsumerPosition`), so the limitation
fails the suite the day a grant changes it rather than rotting.

What *is* delivered on the read side: the stored observation is read back
through `ObservationEventObserved` on the observed role, a `cbdc_app` publisher
pass is proved **not** to see it, and a mixed-family request is proved to be
refused rather than half-served.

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

## 3. Exclusions — part of the grant

1. **No `fx_rate` quarantine release.** AD-12 §6.2 leaves it **[OPEN]**. An
   envelope whose `validation.status` is not `validated` is **refused and not
   stored**, exactly as 3.3-L R-2 left it. No release workflow, no second
   reviewer, no change to the 3.6-S intake, which validates `announcement` and
   `bank_holiday` only and **never `fx_rate`**.
2. **No privilege, role, schema, migration, trigger or definer function.**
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

## 4.1 Findings this slice records and does not fix

**F-1 The late horizon does not fit a daily publication.** The acceptance path's
`LATE_HORIZON_MS` is **24 hours**, tuned for the D-24 synthetic stream at about
2 events/s. A daily reference rate is routinely older: fetched the next morning
it is ~17 h, and after a weekend or a TARGET closing run it is **48 h or more**,
at which point the acceptor returns `late_outside_retention` and **stores
nothing**. The ECB profile's own figures say otherwise —
`ECB_PROFILE.unavailable_after_ms` is **7 days**. The integration test therefore
passes an explicit `horizonMs` from that profile. Wiring a **per-source** horizon
in the service is a tuning decision, not a defect fix, and is **not** done here;
`profileFor` still has no production caller. **An observed source enabled in a
service without this wiring would silently drop Monday's publication.**

**F-2 Observed replay privilege** — see §2 S3 and the grant proposal.

## 5. Flag

`OBSERVED_INGEST` — **off by default**. Absent, the acceptance path admits
synthetic envelopes only and behaves exactly as 3.4-S approved.
